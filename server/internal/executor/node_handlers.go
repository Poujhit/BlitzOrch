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

// handleHTTPNode executes an HTTP request node.
func (ec *Manager) handleHTTPNode(ctx context.Context, req *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus) {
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

// handleTransformNode executes a transformation node using JSONPath.
func (ec *Manager) handleTransformNode(_ context.Context, req *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus) {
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

// handleConditionalNode executes a conditional node by evaluating a Python expression.
func (ec *Manager) handleConditionalNode(ctx context.Context, req *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus) {
	condition, _ := req.Config["condition"].(string)
	if condition == "" {
		return nil, fmt.Errorf("condition is empty"), models.NodeStatusFailed
	}

	// Construct a python execution request
	pythonCode := fmt.Sprintf(`
def evaluate_condition(inputs):
    return %s
`, condition)

	evalReq := *req
	evalReq.NodeID = req.NodeID + "_eval"
	evalReq.NodeType = "python"
	evalReq.PythonCode = pythonCode
	evalReq.FunctionName = "evaluate_condition"

	// Execute using direct executor
	output, err, status := ec.directExecutor.ExecuteDirectly(ctx, &evalReq)
	if err != nil {
		return nil, fmt.Errorf("condition evaluation failed: %w", err), status
	}

	// Output should be checkable as boolean
	boolResult := false
	if val, ok := output.(bool); ok {
		boolResult = val
	} else {
		// Try to parse string/int
		s := fmt.Sprint(output)
		if s == "True" || s == "true" || s == "1" {
			boolResult = true
		}
	}

	return map[string]interface{}{
		"result": boolResult,
	}, nil, models.NodeStatusCompleted
}

// handleDelayNode executes a delay node.
func (ec *Manager) handleDelayNode(ctx context.Context, req *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus) {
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
