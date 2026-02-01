package executor

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"blitzorch/internal/logging"
	"blitzorch/internal/models"

	"github.com/oliveagle/jsonpath"
)

// HTTPNodeHandler executes an HTTP request node.
type HTTPNodeHandler struct{}

func (h *HTTPNodeHandler) Execute(ctx context.Context, req *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus) {
	// Extract config
	url, _ := req.Config["url"].(string)
	method, _ := req.Config["method"].(string)
	if url == "" {
		return nil, fmt.Errorf("url is required"), models.NodeStatusFailed
	}
	if method == "" {
		method = "GET"
	}

	var bodyReader io.Reader
	if bodyVal, ok := req.Config["body"]; ok && bodyVal != nil {
		// Can be string or map
		if bodyStr, ok := bodyVal.(string); ok {
			bodyReader = bytes.NewBufferString(bodyStr)
		} else {
			// Marshal map to json
			jsonBytes, err := json.Marshal(bodyVal)
			if err != nil {
				return nil, fmt.Errorf("failed to marshal body: %w", err), models.NodeStatusFailed
			}
			bodyReader = bytes.NewBuffer(jsonBytes)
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

	httpReq, err := http.NewRequestWithContext(reqCtx, method, url, bodyReader)
	if err != nil {
		return nil, fmt.Errorf("failed to create request: %w", err), models.NodeStatusFailed
	}

	// Headers
	if headers, ok := req.Config["headers"]; ok {
		if hMap, ok := headers.(map[string]interface{}); ok {
			for k, v := range hMap {
				httpReq.Header.Set(k, fmt.Sprint(v))
			}
		}
	}

	client := &http.Client{}
	resp, err := client.Do(httpReq)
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
		// No expression, return inputs as is
		return req.ResolvedInputs, nil, models.NodeStatusCompleted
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
	Executor *PythonExecutor
}

func (h *ConditionalNodeHandler) Execute(ctx context.Context, req *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus) {
	condition, _ := req.Config["condition"].(string)
	if condition == "" {
		return nil, fmt.Errorf("condition is empty"), models.NodeStatusFailed
	}

	if h.Executor == nil {
		return nil, fmt.Errorf("python executor not initialized for condition handler"), models.NodeStatusFailed
	}

	// 1. Prepare Python execution request
	pythonCode := wrapConditionInFunction(condition)

	evalReq := *req
	evalReq.NodeID = req.NodeID + "_eval"
	evalReq.NodeType = "python"
	evalReq.PythonCode = pythonCode
	evalReq.FunctionName = "evaluate_condition"

	// 2. Execute using worker pool
	output, err, status := h.Executor.ExecuteWithWorkerPool(ctx, &evalReq)
	if err != nil {
		return nil, fmt.Errorf("condition evaluation failed: %w", err), status
	}

	// 3. Parse result
	boolResult := parseBooleanResult(output)

	// 4. Construct Output (n8n-style pass-through)
	branchName := "false"
	if boolResult {
		branchName = "true"
	}

	result := map[string]interface{}{
		"_branch":           branchName,
		"_condition_result": boolResult,
	}

	// Pass through all original inputs
	if req.ResolvedInputs != nil {
		for k, v := range req.ResolvedInputs {
			result[k] = v
		}
	}

	return result, nil, models.NodeStatusCompleted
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

// PythonNodeHandler executes a Python node.
type PythonNodeHandler struct {
	Executor *PythonExecutor
}

func (h *PythonNodeHandler) Execute(ctx context.Context, req *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus) {
	if h.Executor == nil {
		return nil, fmt.Errorf("python executor not initialized"), models.NodeStatusFailed
	}
	return h.Executor.ExecuteWithWorkerPool(ctx, req)
}
