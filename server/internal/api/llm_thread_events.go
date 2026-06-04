package api

import (
	"fmt"
	"strings"

	"blitzorch/internal/models"
)

const assistantMemorySummaryMaxChars = 1200

func normalizePersistedThreadEvents(raw []map[string]interface{}) []models.PersistedThreadEvent {
	if len(raw) == 0 {
		return nil
	}

	events := make([]models.PersistedThreadEvent, 0, len(raw))
	for _, event := range raw {
		eventType, _ := event["type"].(string)
		if strings.TrimSpace(eventType) == "" {
			continue
		}
		events = append(events, models.PersistedThreadEvent{
			Type:    eventType,
			Content: event["content"],
		})
	}

	return events
}

func buildAssistantMemorySummary(content string, events []map[string]interface{}) string {
	lines := make([]string, 0, len(events)+1)

	if excerpt := clipWithEllipsis(strings.TrimSpace(content), 320); excerpt != "" {
		lines = append(lines, excerpt)
	}

	callOrder := make([]string, 0)
	callMap := make(map[string]map[string]interface{})
	resultMap := make(map[string]map[string]interface{})

	for _, event := range events {
		eventType, _ := event["type"].(string)
		contentMap, _ := event["content"].(map[string]interface{})
		switch eventType {
		case "tool_call":
			callID, _ := contentMap["id"].(string)
			if callID == "" {
				continue
			}
			callOrder = append(callOrder, callID)
			callMap[callID] = contentMap
		case "tool_result":
			callID, _ := contentMap["tool_call_id"].(string)
			if callID == "" {
				continue
			}
			resultMap[callID] = contentMap
		case "ask_user":
			question, _ := contentMap["question"].(string)
			if question != "" {
				lines = append(lines, "Asked user: "+clipWithEllipsis(question, 220))
			}
		}
	}

	for _, callID := range callOrder {
		line := summarizeToolEvent(callMap[callID], resultMap[callID])
		if line != "" {
			lines = append(lines, line)
		}
	}

	if len(lines) == 0 {
		return ""
	}

	return clipWithEllipsis(strings.Join(lines, "\n"), assistantMemorySummaryMaxChars)
}

func summarizeToolEvent(call map[string]interface{}, result map[string]interface{}) string {
	toolName, _ := call["tool"].(string)
	args, _ := call["arguments"].(map[string]interface{})
	errorText, _ := result["error"].(string)
	output := result["output"]

	if strings.TrimSpace(errorText) != "" {
		return fmt.Sprintf("%s failed: %s", toolName, clipWithEllipsis(errorText, 200))
	}

	switch toolName {
	case "list_workflows":
		return summarizeNameList("Checked saved workflows", output)
	case "get_workflow_definition":
		outputMap, _ := output.(map[string]interface{})
		name, _ := outputMap["name"].(string)
		workflowID, _ := outputMap["workflow_id"].(string)
		switch {
		case name != "" && workflowID != "":
			return fmt.Sprintf("Opened saved workflow %q (%s)", clipWithEllipsis(name, 80), workflowID)
		case name != "":
			return fmt.Sprintf("Opened saved workflow %q", clipWithEllipsis(name, 80))
		case workflowID != "":
			return fmt.Sprintf("Opened saved workflow %s", workflowID)
		default:
			return "Opened a saved workflow definition"
		}
	case "list_library_assets":
		return summarizeNameList("Checked saved library assets", output)
	case "get_library_asset":
		outputMap, _ := output.(map[string]interface{})
		name, _ := outputMap["name"].(string)
		assetType, _ := outputMap["asset_type"].(string)
		nodeType, _ := outputMap["node_type"].(string)
		return strings.TrimSpace(fmt.Sprintf("Opened library asset %q (%s %s)", name, assetType, nodeType))
	case "list_node_types":
		return summarizeNodeTypes(output)
	case "preview_workflow":
		return summarizeWorkflowPreviewToolOutput(output)
	case "save_workflow":
		return summarizeSaveWorkflowToolOutput(output)
	case "update_workflow":
		return summarizeSaveWorkflowToolOutput(output)
	case "run_workflow":
		return summarizeRunWorkflowToolOutput(output)
	case "handoff_to_composer":
		return summarizeComposerHandoffOutput(output)
	case "web_search":
		query, _ := args["query"].(string)
		return summarizeSearchResults(query, output)
	case "fetch_webpage", "read_webpage":
		return summarizeFetchedPage(output)
	case "execute_http":
		urlValue, _ := args["url"].(string)
		method, _ := args["method"].(string)
		if method == "" {
			method = "GET"
		}
		return fmt.Sprintf("Used execute_http %s %s", method, clipWithEllipsis(urlValue, 120))
	case "execute_transform":
		expression, _ := args["expression"].(string)
		return fmt.Sprintf("Used execute_transform with %s", clipWithEllipsis(expression, 120))
	case "execute_python":
		functionName, _ := args["function_name"].(string)
		if functionName == "" {
			functionName = "main"
		}
		return fmt.Sprintf("Ran execute_python function %s", functionName)
	case "generate_and_run_python_node":
		return "Generated and ran Python code"
	case "execute_conditional":
		return "Evaluated a conditional branch"
	case "execute_delay":
		return "Waited before continuing"
	default:
		return ""
	}
}

func summarizeNameList(prefix string, output interface{}) string {
	items, ok := output.([]interface{})
	if !ok {
		return prefix
	}

	names := make([]string, 0, 3)
	for _, item := range items {
		itemMap, _ := item.(map[string]interface{})
		name, _ := itemMap["name"].(string)
		if name != "" {
			names = append(names, name)
		}
		if len(names) == 3 {
			break
		}
	}

	if len(names) == 0 {
		return prefix
	}

	return fmt.Sprintf("%s: %s", prefix, strings.Join(names, ", "))
}

func summarizeSearchResults(query string, output interface{}) string {
	outputMap, _ := output.(map[string]interface{})
	results, _ := outputMap["results"].([]interface{})
	titles := make([]string, 0, 3)
	for _, item := range results {
		itemMap, _ := item.(map[string]interface{})
		title, _ := itemMap["title"].(string)
		if title != "" {
			titles = append(titles, clipWithEllipsis(title, 80))
		}
		if len(titles) == 3 {
			break
		}
	}

	base := "Searched the web"
	if strings.TrimSpace(query) != "" {
		base += " for " + strconvQuote(clipWithEllipsis(query, 120))
	}
	if len(titles) == 0 {
		return base
	}

	return base + ": " + strings.Join(titles, "; ")
}

func summarizeFetchedPage(output interface{}) string {
	outputMap, _ := output.(map[string]interface{})
	title, _ := outputMap["title"].(string)
	urlValue, _ := outputMap["url"].(string)
	summary, _ := outputMap["summary"].(string)

	switch {
	case title != "" && summary != "":
		return fmt.Sprintf("Read webpage %q: %s", clipWithEllipsis(title, 100), clipWithEllipsis(summary, 180))
	case title != "":
		return fmt.Sprintf("Read webpage %q", clipWithEllipsis(title, 100))
	case urlValue != "":
		return fmt.Sprintf("Read webpage %s", clipWithEllipsis(urlValue, 140))
	default:
		return "Read a webpage"
	}
}

func summarizeNodeTypes(output interface{}) string {
	outputMap, _ := output.(map[string]interface{})
	items, _ := outputMap["node_types"].([]interface{})
	types := make([]string, 0, 4)
	for _, item := range items {
		itemMap, _ := item.(map[string]interface{})
		typeName, _ := itemMap["type"].(string)
		if typeName != "" {
			types = append(types, typeName)
		}
		if len(types) == 4 {
			break
		}
	}

	if len(types) == 0 {
		return "Checked built-in node types"
	}

	return fmt.Sprintf("Checked built-in node types: %s", strings.Join(types, ", "))
}

func summarizeWorkflowPreviewToolOutput(output interface{}) string {
	outputMap, _ := output.(map[string]interface{})
	status, _ := outputMap["status"].(string)
	name, _ := outputMap["workflow_name"].(string)
	if status != "created" {
		return "Prepared a workflow preview"
	}
	if name != "" {
		return fmt.Sprintf("Prepared workflow preview %q", clipWithEllipsis(name, 80))
	}
	if workflowID, _ := outputMap["workflow_id"].(string); workflowID != "" {
		return fmt.Sprintf("Prepared workflow preview %s", workflowID)
	}
	return "Prepared a workflow preview"
}

func summarizeSaveWorkflowToolOutput(output interface{}) string {
	outputMap, _ := output.(map[string]interface{})
	name, _ := outputMap["workflow_name"].(string)
	action, _ := outputMap["action"].(string)
	if name == "" {
		name, _ = outputMap["workflow_id"].(string)
	}
	if action == "" {
		action = "saved"
	}
	if name != "" {
		verb := action
		if len(verb) > 0 {
			verb = strings.ToUpper(verb[:1]) + verb[1:]
		}
		return fmt.Sprintf("%s workflow %q", verb, clipWithEllipsis(name, 80))
	}
	return "Saved workflow"
}

func summarizeRunWorkflowToolOutput(output interface{}) string {
	outputMap, _ := output.(map[string]interface{})
	workflowID, _ := outputMap["workflow_id"].(string)
	status, _ := outputMap["status"].(string)
	instanceID, _ := outputMap["instance_id"].(string)
	switch {
	case workflowID != "" && status != "":
		return fmt.Sprintf("Ran workflow %s (%s)", workflowID, status)
	case workflowID != "" && instanceID != "":
		return fmt.Sprintf("Ran workflow %s (run %s)", workflowID, instanceID)
	case workflowID != "":
		return fmt.Sprintf("Ran workflow %s", workflowID)
	default:
		return "Ran a workflow"
	}
}

func summarizeComposerHandoffOutput(output interface{}) string {
	outputMap, _ := output.(map[string]interface{})
	status, _ := outputMap["status"].(string)
	title, _ := outputMap["title"].(string)
	if status != "created" {
		return "Prepared a composer handoff"
	}
	if title != "" {
		return fmt.Sprintf("Created composer handoff %q", clipWithEllipsis(title, 80))
	}
	return "Created a composer handoff"
}

func strconvQuote(value string) string {
	return `"` + strings.ReplaceAll(value, `"`, `'`) + `"`
}
