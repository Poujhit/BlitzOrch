package executor

import "testing"

func TestSummarizeTaskErrorPrefersStructuredMessage(t *testing.T) {
	errMsg := summarizeTaskError(map[string]interface{}{
		"type":      "TypeError",
		"message":   "main() takes 0 positional arguments but 1 was given",
		"traceback": "Traceback...",
	}, "execution failed")

	if errMsg != "main() takes 0 positional arguments but 1 was given" {
		t.Fatalf("expected structured error message, got %q", errMsg)
	}
}

func TestBuildTaskFailureOutputIncludesWorkerDetails(t *testing.T) {
	output := buildTaskFailureOutput(&NATSTaskResult{
		TaskID:          "fetch_hn_top5",
		InstanceID:      "instance-1",
		Type:            "python",
		Error:           map[string]interface{}{"message": "boom"},
		Stdout:          "printed",
		Stderr:          "trace",
		ExecutionTimeMS: 42,
	})

	if output == nil {
		t.Fatal("expected failure output")
	}
	if output["task_id"] != "fetch_hn_top5" {
		t.Fatalf("expected task_id in output, got %#v", output["task_id"])
	}
	if output["instance_id"] != "instance-1" {
		t.Fatalf("expected instance_id in output, got %#v", output["instance_id"])
	}
	if output["type"] != "python" {
		t.Fatalf("expected type in output, got %#v", output["type"])
	}
	if output["stdout"] != "printed" {
		t.Fatalf("expected stdout in output, got %#v", output["stdout"])
	}
	if output["stderr"] != "trace" {
		t.Fatalf("expected stderr in output, got %#v", output["stderr"])
	}
	if output["execution_time_ms"] != 42 {
		t.Fatalf("expected execution_time_ms in output, got %#v", output["execution_time_ms"])
	}
}
