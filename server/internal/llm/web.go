package llm

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"html"
	"io"
	"mime"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"blitzorch/internal/config"
)

const (
	defaultWebSearchProvider  = "tavily"
	defaultTavilyBaseURL      = "https://api.tavily.com"
	defaultBraveBaseURL       = "https://api.search.brave.com"
	defaultPageFetchTimeout   = 15 * time.Second
	defaultPageReadLimitBytes = 1024 * 1024
	defaultPageContentChars   = 6000
	defaultPageSummaryChars   = 700
	defaultSearchMaxResults   = 5
	maxSearchResults          = 10
)

type WebService struct {
	searchProvider string
	searchAPIKey   string
	searchBaseURL  string
	fetchUserAgent string
	httpClient     *http.Client
}

type webSearchResult struct {
	Title   string `json:"title"`
	URL     string `json:"url"`
	Snippet string `json:"snippet"`
}

func NewWebService(cfg *config.Config) *WebService {
	searchProvider := defaultWebSearchProvider
	searchBaseURL := ""
	searchAPIKey := ""
	fetchUserAgent := "BlitzOrch/1.0 (+https://blitzorch.local)"

	if cfg != nil {
		if provider := strings.TrimSpace(strings.ToLower(cfg.WebSearchProvider)); provider != "" {
			searchProvider = provider
		}
		searchBaseURL = strings.TrimSpace(cfg.WebSearchBaseURL)
		searchAPIKey = strings.TrimSpace(cfg.WebSearchAPIKey)
		if agent := strings.TrimSpace(cfg.WebFetchUserAgent); agent != "" {
			fetchUserAgent = agent
		}
	}

	return &WebService{
		searchProvider: searchProvider,
		searchAPIKey:   searchAPIKey,
		searchBaseURL:  searchBaseURL,
		fetchUserAgent: fetchUserAgent,
		httpClient: &http.Client{
			Timeout: defaultPageFetchTimeout,
		},
	}
}

func (s *WebService) Search(ctx context.Context, query string, maxResults int) (map[string]interface{}, error) {
	query = strings.TrimSpace(query)
	if query == "" {
		return nil, fmt.Errorf("query is required")
	}

	maxResults = clampSearchResults(maxResults)
	if s == nil {
		return nil, fmt.Errorf("web search service is unavailable")
	}
	if s.searchAPIKey == "" {
		return nil, fmt.Errorf("web_search is not configured: set ORCHESTRATOR_WEB_SEARCH_API_KEY")
	}

	switch s.searchProvider {
	case "", "tavily":
		return s.searchTavily(ctx, query, maxResults)
	case "brave":
		return s.searchBrave(ctx, query, maxResults)
	default:
		return nil, fmt.Errorf("unsupported web search provider %q", s.searchProvider)
	}
}

func (s *WebService) ReadPage(ctx context.Context, rawURL string) (map[string]interface{}, error) {
	rawURL = strings.TrimSpace(rawURL)
	if rawURL == "" {
		return nil, fmt.Errorf("url is required")
	}
	if s == nil {
		return nil, fmt.Errorf("web fetch service is unavailable")
	}

	parsedURL, err := url.Parse(rawURL)
	if err != nil {
		return nil, fmt.Errorf("invalid url: %w", err)
	}
	if parsedURL.Scheme != "http" && parsedURL.Scheme != "https" {
		return nil, fmt.Errorf("unsupported url scheme %q", parsedURL.Scheme)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, fmt.Errorf("failed to create webpage request: %w", err)
	}
	req.Header.Set("User-Agent", s.fetchUserAgent)
	req.Header.Set("Accept", "text/html,text/plain,application/json;q=0.9,*/*;q=0.8")

	resp, err := s.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("failed to fetch webpage: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, defaultPageReadLimitBytes))
	if err != nil {
		return nil, fmt.Errorf("failed to read webpage: %w", err)
	}

	contentType, _, _ := mime.ParseMediaType(resp.Header.Get("Content-Type"))
	extracted := extractWebpageText(contentType, body)
	title := extractPageTitle(contentType, body)
	finalURL := rawURL
	if resp.Request != nil && resp.Request.URL != nil {
		finalURL = resp.Request.URL.String()
	}

	content, truncated := clipText(extracted, defaultPageContentChars)
	summary := buildTextSummary(extracted, defaultPageSummaryChars)
	if summary == "" {
		summary = title
	}

	return map[string]interface{}{
		"url":           finalURL,
		"requested_url": rawURL,
		"title":         title,
		"status_code":   resp.StatusCode,
		"content_type":  contentType,
		"summary":       summary,
		"content":       content,
		"excerpt":       buildTextSummary(extracted, 320),
		"truncated":     truncated,
	}, nil
}

func (s *WebService) searchTavily(ctx context.Context, query string, maxResults int) (map[string]interface{}, error) {
	baseURL := s.searchBaseURL
	if baseURL == "" {
		baseURL = defaultTavilyBaseURL
	}

	payload := map[string]interface{}{
		"query":               query,
		"max_results":         maxResults,
		"search_depth":        "basic",
		"topic":               "general",
		"include_answer":      false,
		"include_raw_content": false,
	}

	body, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("failed to encode tavily request: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(baseURL, "/")+"/search", bytes.NewReader(body))
	if err != nil {
		return nil, fmt.Errorf("failed to create tavily request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+s.searchAPIKey)

	resp, err := s.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("tavily search failed: %w", err)
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("failed to read tavily response: %w", err)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("tavily search failed with status %d: %s", resp.StatusCode, strings.TrimSpace(string(respBody)))
	}

	var parsed struct {
		Results []struct {
			Title   string `json:"title"`
			URL     string `json:"url"`
			Content string `json:"content"`
		} `json:"results"`
	}
	if err := json.Unmarshal(respBody, &parsed); err != nil {
		return nil, fmt.Errorf("failed to decode tavily response: %w", err)
	}

	results := make([]webSearchResult, 0, len(parsed.Results))
	for _, item := range parsed.Results {
		title, _ := clipText(strings.TrimSpace(item.Title), 180)
		snippet, _ := clipText(strings.TrimSpace(item.Content), 320)
		results = append(results, webSearchResult{
			Title:   title,
			URL:     strings.TrimSpace(item.URL),
			Snippet: snippet,
		})
	}

	return buildSearchOutput("tavily", query, results), nil
}

func (s *WebService) searchBrave(ctx context.Context, query string, maxResults int) (map[string]interface{}, error) {
	baseURL := s.searchBaseURL
	if baseURL == "" {
		baseURL = defaultBraveBaseURL
	}

	endpoint := fmt.Sprintf("%s/res/v1/web/search?q=%s&count=%d", strings.TrimRight(baseURL, "/"), url.QueryEscape(query), maxResults)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, fmt.Errorf("failed to create brave request: %w", err)
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("X-Subscription-Token", s.searchAPIKey)

	resp, err := s.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("brave search failed: %w", err)
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("failed to read brave response: %w", err)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("brave search failed with status %d: %s", resp.StatusCode, strings.TrimSpace(string(respBody)))
	}

	var parsed struct {
		Web struct {
			Results []struct {
				Title       string `json:"title"`
				URL         string `json:"url"`
				Description string `json:"description"`
			} `json:"results"`
		} `json:"web"`
	}
	if err := json.Unmarshal(respBody, &parsed); err != nil {
		return nil, fmt.Errorf("failed to decode brave response: %w", err)
	}

	results := make([]webSearchResult, 0, len(parsed.Web.Results))
	for _, item := range parsed.Web.Results {
		title, _ := clipText(strings.TrimSpace(item.Title), 180)
		snippet, _ := clipText(strings.TrimSpace(item.Description), 320)
		results = append(results, webSearchResult{
			Title:   title,
			URL:     strings.TrimSpace(item.URL),
			Snippet: snippet,
		})
	}

	return buildSearchOutput("brave", query, results), nil
}

func buildSearchOutput(provider string, query string, results []webSearchResult) map[string]interface{} {
	return map[string]interface{}{
		"provider":     provider,
		"query":        query,
		"result_count": len(results),
		"results":      results,
	}
}

func clampSearchResults(value int) int {
	if value <= 0 {
		return defaultSearchMaxResults
	}
	if value > maxSearchResults {
		return maxSearchResults
	}
	return value
}

func extractWebpageText(contentType string, body []byte) string {
	switch {
	case strings.Contains(contentType, "application/json"):
		return normalizeWhitespace(string(body))
	case strings.Contains(contentType, "text/plain"):
		return normalizeWhitespace(string(body))
	default:
		return extractHTMLText(string(body))
	}
}

func extractPageTitle(contentType string, body []byte) string {
	if !strings.Contains(contentType, "html") {
		return ""
	}

	matches := titleTagPattern.FindStringSubmatch(string(body))
	if len(matches) < 2 {
		return ""
	}

	return normalizeWhitespace(html.UnescapeString(matches[1]))
}

func extractHTMLText(raw string) string {
	cleaned := htmlCommentPattern.ReplaceAllString(raw, " ")
	cleaned = scriptTagPattern.ReplaceAllString(cleaned, " ")
	cleaned = styleTagPattern.ReplaceAllString(cleaned, " ")
	cleaned = noscriptTagPattern.ReplaceAllString(cleaned, " ")
	cleaned = blockBreakPattern.ReplaceAllString(cleaned, "\n")
	cleaned = allHTMLTagsPattern.ReplaceAllString(cleaned, " ")
	cleaned = html.UnescapeString(cleaned)
	return normalizeWhitespace(cleaned)
}

func normalizeWhitespace(raw string) string {
	raw = strings.ReplaceAll(raw, "\r\n", "\n")
	raw = strings.ReplaceAll(raw, "\r", "\n")
	lines := strings.Split(raw, "\n")
	normalized := make([]string, 0, len(lines))
	blankPending := false
	for _, line := range lines {
		line = inlineWhitespacePattern.ReplaceAllString(strings.TrimSpace(line), " ")
		if line == "" {
			if len(normalized) > 0 {
				blankPending = true
			}
			continue
		}
		if blankPending {
			normalized = append(normalized, "")
			blankPending = false
		}
		normalized = append(normalized, line)
	}

	return strings.TrimSpace(strings.Join(normalized, "\n"))
}

func buildTextSummary(text string, maxChars int) string {
	text = strings.TrimSpace(text)
	if text == "" {
		return ""
	}

	paragraphs := strings.Split(text, "\n")
	summaryParts := make([]string, 0, 3)
	length := 0
	for _, paragraph := range paragraphs {
		paragraph = strings.TrimSpace(paragraph)
		if paragraph == "" {
			continue
		}
		if len(summaryParts) == 3 {
			break
		}
		nextLength := length + len(paragraph)
		if nextLength > maxChars && len(summaryParts) > 0 {
			break
		}
		summaryParts = append(summaryParts, paragraph)
		length += len(paragraph)
	}
	if len(summaryParts) == 0 {
		summaryParts = append(summaryParts, text)
	}

	summary, _ := clipText(strings.Join(summaryParts, "\n\n"), maxChars)
	return summary
}

func clipText(text string, maxChars int) (string, bool) {
	text = strings.TrimSpace(text)
	if maxChars <= 0 || len(text) <= maxChars {
		return text, false
	}

	return strings.TrimSpace(text[:maxChars]) + "...", true
}

var (
	titleTagPattern         = regexp.MustCompile(`(?is)<title[^>]*>(.*?)</title>`)
	htmlCommentPattern      = regexp.MustCompile(`(?s)<!--.*?-->`)
	scriptTagPattern        = regexp.MustCompile(`(?is)<script[^>]*>.*?</script>`)
	styleTagPattern         = regexp.MustCompile(`(?is)<style[^>]*>.*?</style>`)
	noscriptTagPattern      = regexp.MustCompile(`(?is)<noscript[^>]*>.*?</noscript>`)
	blockBreakPattern       = regexp.MustCompile(`(?is)</?(p|div|br|li|section|article|main|header|footer|aside|h[1-6]|tr|td|th)[^>]*>`)
	allHTMLTagsPattern      = regexp.MustCompile(`(?s)<[^>]+>`)
	inlineWhitespacePattern = regexp.MustCompile(`[ \t\f\v]+`)
)
