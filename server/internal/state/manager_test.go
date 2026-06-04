package state

import (
	"context"
	"testing"

	"blitzorch/internal/models"
)

func TestUpdateNodeStatusPublishesFailureOutput(t *testing.T) {
	sm := NewManager(nil, nil)

	instance, err := models.NewWorkflowInstance(&models.WorkflowRuntime{
		ID: "wf-1",
		Nodes: map[string]*models.NodeRuntime{
			"fetch_hn_top5": {
				NodeID:   "fetch_hn_top5",
				NodeType: "python",
			},
		},
	}, "inst-1", "user-1", nil)
	if err != nil {
		t.Fatalf("failed to build instance: %v", err)
	}

	sm.instances["inst-1"] = instance
	ch := sm.SubscribeEvents("inst-1")
	defer sm.UnsubscribeEvents("inst-1", ch)

	failureOutput := map[string]interface{}{
		"error": map[string]interface{}{
			"type":      "TypeError",
			"message":   "main() takes 0 positional arguments but 1 was given",
			"traceback": "Traceback...",
		},
		"stderr": "Traceback...",
	}

	err = sm.UpdateNodeStatus(
		context.Background(),
		"inst-1",
		"fetch_hn_top5",
		models.NodeStatusFailed,
		"main() takes 0 positional arguments but 1 was given",
		failureOutput,
	)
	if err != nil {
		t.Fatalf("UpdateNodeStatus failed: %v", err)
	}

	nodeEvent := <-ch
	if nodeEvent.Type != EventNodeStatusChanged {
		t.Fatalf("expected node event, got %s", nodeEvent.Type)
	}
	if nodeEvent.Output == nil {
		t.Fatal("expected failure output on node event")
	}

	errorOutput, ok := nodeEvent.Output["error"].(map[string]interface{})
	if !ok {
		t.Fatalf("expected structured error output, got %#v", nodeEvent.Output["error"])
	}
	if errorOutput["message"] != "main() takes 0 positional arguments but 1 was given" {
		t.Fatalf("expected error message in output, got %#v", errorOutput["message"])
	}

	node := instance.Nodes["fetch_hn_top5"]
	if node.Output == nil {
		t.Fatal("expected failed node output to be stored on instance")
	}
}
