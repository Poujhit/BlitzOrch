#!/usr/bin/env python3
"""
Task executor for BlitzOrch Python worker.
Extracted from the original worker_runner.py — handles user code execution
in an isolated namespace with stdout/stderr capture.
"""

import json
import os
import sys
import time
import traceback
from contextlib import redirect_stdout, redirect_stderr
from io import StringIO


def execute_task(task_data: dict) -> dict:
    """
    Execute a Python task and return the result.

    Args:
        task_data: Dict with keys: task_id, instance_id, user_code,
                   function_name, inputs, io_path (optional), timeout_seconds

    Returns:
        Dict with keys: task_id, instance_id, status, output/error,
                        stdout, stderr, execution_time_ms
    """
    task_id = task_data.get("task_id", "unknown")
    instance_id = task_data.get("instance_id", "")
    user_code = task_data.get("user_code", "")
    function_name = task_data.get("function_name", "main")
    inputs = task_data.get("inputs", {})
    io_path = task_data.get("io_path", "/tmp/blitzorch")

    # Validate
    if not user_code or not function_name:
        return {
            "task_id": task_id,
            "instance_id": instance_id,
            "status": "ERROR",
            "error": "Missing required fields: user_code, function_name",
        }

    start_time = time.time()

    try:
        result = _execute_user_code(user_code, function_name, inputs, io_path)
        result["task_id"] = task_id
        result["instance_id"] = instance_id
        return result
    except Exception as e:
        execution_time = int((time.time() - start_time) * 1000)
        return {
            "task_id": task_id,
            "instance_id": instance_id,
            "status": "ERROR",
            "error": f"Task handling error: {str(e)}",
            "execution_time_ms": execution_time,
        }


def _execute_user_code(
    user_code: str,
    function_name: str,
    inputs: dict,
    io_path: str,
) -> dict:
    """Execute user code in an isolated namespace with stdout/stderr capture."""
    start_time = time.time()

    # Ensure io_path exists
    os.makedirs(io_path, exist_ok=True)

    # Ensure /packages is in sys.path for PVC-mounted dependencies
    packages_dir = os.environ.get("PYTHONPATH_EXTRA", "/packages")
    if os.path.isdir(packages_dir) and packages_dir not in sys.path:
        sys.path.insert(0, packages_dir)

    # Modules that user code must NOT access
    BLOCKED_MODULES = frozenset({
        "nats",             # Worker's NATS client
        "nats.aio",
        "nats.aio.client",
        "subprocess",       # Arbitrary command execution
        "socket",           # Raw network access
        "shutil",           # Filesystem destruction (rmtree etc.)
        "signal",           # Process signal manipulation
        "ctypes",           # Bypass Python safety
        "multiprocessing",  # Fork bombs / resource exhaustion
    })

    _original_import = __builtins__.__import__ if hasattr(__builtins__, "__import__") else __import__

    def _restricted_import(name, *args, **kwargs):
        top_level = name.split(".")[0]
        if name in BLOCKED_MODULES or top_level in BLOCKED_MODULES:
            raise ImportError(
                f"Module '{name}' is not available in BlitzOrch workers. "
                f"Blocked for security reasons."
            )
        return _original_import(name, *args, **kwargs)

    try:
        # Build safe builtins with restricted import
        if isinstance(__builtins__, dict):
            safe_builtins = dict(__builtins__)
        else:
            safe_builtins = {k: getattr(__builtins__, k) for k in dir(__builtins__)}
        safe_builtins["__import__"] = _restricted_import

        # Create isolated namespace
        namespace = {
            "__builtins__": safe_builtins,
            "__name__": "__main__",
            "__file__": os.path.join(io_path, "user_code.py"),
            "os": os,
            "json": json,
            "time": time,
            "print": print,
        }

        # Capture stdout and stderr
        stdout_capture = StringIO()
        stderr_capture = StringIO()

        # Set working directory to sandbox
        original_cwd = os.getcwd()
        os.chdir(io_path)

        try:
            # Execute user code — defines the function
            with redirect_stdout(stdout_capture), redirect_stderr(stderr_capture):
                exec(user_code, namespace)

            # Check if function exists
            if function_name not in namespace:
                return {
                    "status": "ERROR",
                    "error": f"Function '{function_name}' not found in user code",
                    "execution_time_ms": int((time.time() - start_time) * 1000),
                }

            user_function = namespace[function_name]

            # Call the function with inputs
            if isinstance(inputs, dict):
                result = user_function(inputs)
            else:
                return {
                    "status": "ERROR",
                    "error": f"Invalid inputs type: expected dict, got {type(inputs).__name__}",
                    "execution_time_ms": int((time.time() - start_time) * 1000),
                }

            execution_time = int((time.time() - start_time) * 1000)

            return {
                "status": "SUCCESS",
                "output": result,
                "stdout": stdout_capture.getvalue(),
                "stderr": stderr_capture.getvalue(),
                "execution_time_ms": execution_time,
            }

        finally:
            os.chdir(original_cwd)

    except Exception as e:
        execution_time = int((time.time() - start_time) * 1000)
        error_details = {
            "type": type(e).__name__,
            "message": str(e),
            "traceback": traceback.format_exc(),
        }
        return {
            "status": "ERROR",
            "error": error_details,
            "execution_time_ms": execution_time,
        }
