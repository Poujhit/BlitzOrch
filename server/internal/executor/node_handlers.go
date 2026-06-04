package executor

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"blitzorch/internal/logging"
	"blitzorch/internal/models"

	"github.com/oliveagle/jsonpath"
)

// resolveValue recursively resolves $ expressions in a config value using resolvedInputs.
// If a string starts with '$', it is treated as a JSONPath expression against resolvedInputs.
// Maps and slices are walked recursively.
func resolveValue(val interface{}, inputs map[string]interface{}) interface{} {
	if val == nil || inputs == nil {
		return val
	}
	switch v := val.(type) {
	case string:
		if strings.HasPrefix(v, "$") {
			expr := v
			if !strings.HasPrefix(expr, "$.") {
				expr = "$." + expr[1:]
			}
			result, err := jsonpath.JsonPathLookup(inputs, expr)
			if err == nil {
				return result
			}
		}
		return v
	case map[string]interface{}:
		resolved := make(map[string]interface{}, len(v))
		for k, item := range v {
			resolved[k] = resolveValue(item, inputs)
		}
		return resolved
	case []interface{}:
		resolved := make([]interface{}, len(v))
		for i, item := range v {
			resolved[i] = resolveValue(item, inputs)
		}
		return resolved
	default:
		return v
	}
}

// HTTPNodeHandler executes an HTTP request node.
// It uses a shared http.Client with connection pooling for performance.
type HTTPNodeHandler struct {
	client *http.Client
}

// NewHTTPNodeHandler creates an HTTPNodeHandler with a shared, pooled http.Client.
func NewHTTPNodeHandler() *HTTPNodeHandler {
	return &HTTPNodeHandler{
		client: &http.Client{
			Transport: &http.Transport{
				MaxIdleConns:        100,
				MaxIdleConnsPerHost: 10,
				IdleConnTimeout:     90 * time.Second,
			},
		},
	}
}

func (h *HTTPNodeHandler) Execute(ctx context.Context, req *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus) {
	// Extract config
	endpointURL, _ := req.Config["url"].(string)
	method, _ := req.Config["method"].(string)
	if endpointURL == "" {
		return nil, fmt.Errorf("url is required"), models.NodeStatusFailed
	}
	if method == "" {
		method = "GET"
	}

	inputs := req.ResolvedInputs

	// Resolve body — supports $ expressions referencing resolvedInputs
	var bodyReader io.Reader
	if bodyVal, ok := req.Config["body"]; ok && bodyVal != nil {
		bodyVal = resolveValue(bodyVal, inputs)
		if bodyStr, ok := bodyVal.(string); ok {
			bodyReader = bytes.NewBufferString(bodyStr)
		} else {
			jsonBytes, err := json.Marshal(bodyVal)
			if err != nil {
				return nil, fmt.Errorf("failed to marshal body: %w", err), models.NodeStatusFailed
			}
			bodyReader = bytes.NewBuffer(jsonBytes)
		}
	}

	// Resolve params — append as query string to URL, supports $ expressions
	if paramsVal, ok := req.Config["params"]; ok && paramsVal != nil {
		paramsVal = resolveValue(paramsVal, inputs)
		if pMap, ok := paramsVal.(map[string]interface{}); ok && len(pMap) > 0 {
			parsedURL, err := url.Parse(endpointURL)
			if err != nil {
				return nil, fmt.Errorf("invalid url: %w", err), models.NodeStatusFailed
			}
			q := parsedURL.Query()
			for k, v := range pMap {
				q.Set(k, fmt.Sprint(v))
			}
			parsedURL.RawQuery = q.Encode()
			endpointURL = parsedURL.String()
		}
	}

	timeoutMs := 30000.0
	if t, ok := req.Config["timeout"]; ok {
		if tv, ok := t.(float64); ok {
			timeoutMs = tv
		}
	}

	reqCtx, cancel := context.WithTimeout(ctx, time.Duration(timeoutMs)*time.Millisecond)
	defer cancel()

	httpReq, err := http.NewRequestWithContext(reqCtx, method, endpointURL, bodyReader)
	if err != nil {
		return nil, fmt.Errorf("failed to create request: %w", err), models.NodeStatusFailed
	}

	// Resolve and apply headers — supports $ expressions
	if headersVal, ok := req.Config["headers"]; ok && headersVal != nil {
		headersVal = resolveValue(headersVal, inputs)
		if hMap, ok := headersVal.(map[string]interface{}); ok {
			for k, v := range hMap {
				httpReq.Header.Set(k, fmt.Sprint(v))
			}
		}
	}

	resp, err := h.client.Do(httpReq)
	if err != nil {
		return nil, fmt.Errorf("request failed: %w", err), models.NodeStatusFailed
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("failed to read response body: %w", err), models.NodeStatusFailed
	}

	// Try to unmarshal JSON body
	var resultBody interface{}
	if err := json.Unmarshal(respBody, &resultBody); err != nil {
		resultBody = string(respBody)
	}

	output := map[string]interface{}{
		"status":  resp.StatusCode,
		"body":    resultBody,
		"headers": resp.Header,
	}

	if resp.StatusCode >= 400 {
		return output, fmt.Errorf("HTTP %d", resp.StatusCode), models.NodeStatusFailed
	}

	return output, nil, models.NodeStatusCompleted
}

// TransformNodeHandler executes a transformation node using JSONPath.
type TransformNodeHandler struct{}

func (h *TransformNodeHandler) Execute(_ context.Context, req *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus) {
	expression, _ := req.Config["expression"].(string)
	outputKey, _ := req.Config["output_key"].(string)
	if outputKey == "" {
		outputKey = "result"
	}

	if expression == "" {
		// return as is in the output_key
		return map[string]interface{}{
			outputKey: req.ResolvedInputs,
		}, nil, models.NodeStatusCompleted
	}

	var result interface{}
	var err error

	// If inputs is nil, we can't transform much
	if req.ResolvedInputs == nil {
		return nil, fmt.Errorf("no inputs to transform"), models.NodeStatusFailed
	}

	// Expression usually starts with $
	if !strings.HasPrefix(expression, "$") {
		expression = "$." + expression
	}

	fmt.Println("Expression: ", expression)
	fmt.Println("Inputs: ", req.ResolvedInputs)

	// Inputs is map[string]interface{}. jsonpath expects interface{}
	result, err = jsonpath.JsonPathLookup(req.ResolvedInputs, expression)
	if err != nil {
		return nil, fmt.Errorf("transformation failed: %w", err), models.NodeStatusFailed
	}

	return map[string]interface{}{
		outputKey: result,
	}, nil, models.NodeStatusCompleted
}

// ConditionalNodeHandler executes a conditional node by evaluating a Python expression.
type ConditionalNodeHandler struct {
	NATSClient *NATSClient
}

func (h *ConditionalNodeHandler) Execute(ctx context.Context, req *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus) {
	condition, _ := req.Config["condition"].(string)
	if condition == "" {
		return nil, fmt.Errorf("condition is empty"), models.NodeStatusFailed
	}

	if h.NATSClient == nil || !h.NATSClient.IsConnected() {
		return nil, fmt.Errorf("NATS client not available for condition handler"), models.NodeStatusFailed
	}

	// 1. Prepare Python execution request
	pythonCode := wrapConditionInFunction(condition)

	natsReq := &NATSTaskRequest{
		TaskID:         req.NodeID + "_eval",
		InstanceID:     req.InstanceID,
		UserCode:       pythonCode,
		FunctionName:   "evaluate_condition",
		Inputs:         req.ResolvedInputs,
		TimeoutSeconds: 60,
		Type:           "python",
		ResourceTier:   "default",
	}

	// 2. Execute via NATS
	result, err := h.NATSClient.ExecuteTask(ctx, natsReq)
	if err != nil {
		return nil, fmt.Errorf("condition evaluation failed: %w", err), models.NodeStatusFailed
	}

	var output interface{}
	if result.Status == "SUCCESS" {
		output = result.Output
	} else {
		errMsg := "condition evaluation failed"
		if e, ok := result.Error.(string); ok {
			errMsg = e
		}
		return nil, errors.New(errMsg), models.NodeStatusFailed
	}

	// 3. Parse result
	boolResult := parseBooleanResult(output)

	// 4. Construct Output (n8n-style pass-through)
	branchName := "false"
	if boolResult {
		branchName = "true"
	}

	condResult := map[string]interface{}{
		"_branch":           branchName,
		"_condition_result": boolResult,
	}

	// Pass through all original inputs
	if req.ResolvedInputs != nil {
		for k, v := range req.ResolvedInputs {
			condResult[k] = v
		}
	}

	return condResult, nil, models.NodeStatusCompleted
}

// wrapConditionInFunction wraps a condition expression in a Python function.
func wrapConditionInFunction(condition string) string {
	return fmt.Sprintf(`
def evaluate_condition(inputs):
    return %s
`, condition)
}

// parseBooleanResult attempts to interpret various types as a boolean.
func parseBooleanResult(output interface{}) bool {
	if val, ok := output.(bool); ok {
		return val
	}

	// Handle string/number representations
	s := fmt.Sprint(output)
	s = strings.ToLower(strings.TrimSpace(s))
	return s == "true" || s == "1" || s == "yes" || s == "on"
}

func summarizeTaskError(raw interface{}, fallback string) string {
	switch errVal := raw.(type) {
	case string:
		if trimmed := strings.TrimSpace(errVal); trimmed != "" {
			return trimmed
		}
	case map[string]interface{}:
		if msg, ok := errVal["message"].(string); ok {
			if trimmed := strings.TrimSpace(msg); trimmed != "" {
				return trimmed
			}
		}
		if encoded, err := json.Marshal(errVal); err == nil {
			return string(encoded)
		}
	case nil:
		// Fall through to the fallback.
	default:
		if text := strings.TrimSpace(fmt.Sprint(errVal)); text != "" && text != "<nil>" {
			return text
		}
	}

	return fallback
}

func buildTaskFailureOutput(result *NATSTaskResult) map[string]interface{} {
	if result == nil {
		return nil
	}

	output := make(map[string]interface{})
	if result.Error != nil {
		output["error"] = result.Error
	}
	if strings.TrimSpace(result.Stdout) != "" {
		output["stdout"] = result.Stdout
	}
	if strings.TrimSpace(result.Stderr) != "" {
		output["stderr"] = result.Stderr
	}
	if result.ExecutionTimeMS > 0 {
		output["execution_time_ms"] = result.ExecutionTimeMS
	}
	if result.TaskID != "" {
		output["task_id"] = result.TaskID
	}
	if result.InstanceID != "" {
		output["instance_id"] = result.InstanceID
	}
	if result.Type != "" {
		output["type"] = result.Type
	}

	if len(output) == 0 {
		return nil
	}

	return output
}

// DelayNodeHandler executes a delay node.
type DelayNodeHandler struct{}

func (h *DelayNodeHandler) Execute(ctx context.Context, req *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus) {
	durationMs := 1000 // Default 1 second
	if d, ok := req.Config["duration_ms"]; ok {
		if dv, ok := d.(float64); ok {
			durationMs = int(dv)
		}
	}
	logging.Info(fmt.Sprintf("Delaying node '%s' for %d ms", req.NodeID, durationMs))
	select {
	case <-time.After(time.Duration(durationMs) * time.Millisecond):
		return map[string]interface{}{"delayed_ms": durationMs}, nil, models.NodeStatusCompleted
	case <-ctx.Done():
		return nil, ctx.Err(), models.NodeStatusTimeout
	}
}

// PythonNodeHandler executes a Python node via NATS.
type PythonNodeHandler struct {
	NATSClient *NATSClient
}

func (h *PythonNodeHandler) Execute(ctx context.Context, req *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus) {
	if h.NATSClient == nil || !h.NATSClient.IsConnected() {
		return nil, fmt.Errorf("NATS client not available for Python execution"), models.NodeStatusFailed
	}

	natsReq := &NATSTaskRequest{
		TaskID:         req.NodeID,
		InstanceID:     req.InstanceID,
		UserCode:       req.PythonCode,
		FunctionName:   req.FunctionName,
		Inputs:         req.ResolvedInputs,
		TimeoutSeconds: 300, // 5 min default
		Type:           "python",
		ResourceTier:   "default", // TODO: read from node config
	}

	result, err := h.NATSClient.ExecuteTask(ctx, natsReq)
	if err != nil {
		if ctx.Err() == context.DeadlineExceeded {
			return nil, err, models.NodeStatusTimeout
		}
		return nil, err, models.NodeStatusFailed
	}

	if result.Status == "SUCCESS" {
		return result.Output, nil, models.NodeStatusCompleted
	}

	errMsg := summarizeTaskError(result.Error, "execution failed")
	return buildTaskFailureOutput(result), errors.New(errMsg), models.NodeStatusFailed
}
