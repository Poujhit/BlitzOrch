#!/usr/bin/env python3
"""
Long-running Python worker process for BlitzOrch execution coordinator.
Receives tasks via stdin and returns results via stdout in JSON format.
"""

import sys
import json
import traceback
import os
import time
import signal
from contextlib import redirect_stdout, redirect_stderr
from io import StringIO


def debug_log(msg):
    """Log debug messages to stderr for debugging"""
    print(f"[WORKER-{os.environ.get('WORKER_ID', 'unknown')}] {msg}",
          file=sys.stderr, flush=True)


class WorkerRunner:
    def __init__(self):
        self.worker_id = os.environ.get('WORKER_ID', 'unknown')
        self.running = True
        self.current_task = None

        debug_log(f"Worker {self.worker_id} initializing...")

        # Set up signal handlers for graceful shutdown
        signal.signal(signal.SIGTERM, self._signal_handler)
        signal.signal(signal.SIGINT, self._signal_handler)

        # Send startup message
        self._send_response({
            "type": "STARTUP",
            "worker_id": self.worker_id,
            "status": "READY",
            "timestamp": time.time()
        })

        debug_log(f"Worker {self.worker_id} ready")

    def _signal_handler(self, signum, frame):
        """Handle shutdown signals gracefully"""
        self.running = False
        self._send_response({
            "type": "SHUTDOWN",
            "worker_id": self.worker_id,
            "signal": signum
        })
        sys.exit(0)

    def _send_response(self, response):
        """Send JSON response to stdout"""
        try:
            json_response = json.dumps(response)
            print(json_response, flush=True)
        except Exception as e:
            # Fallback error response
            error_response = {
                "type": "ERROR",
                "error": f"Failed to send response: {str(e)}"
            }
            print(json.dumps(error_response), flush=True)

    def _execute_user_code(self, user_code, function_name, inputs, io_path):
        """Execute user code in isolated namespace with timeout"""
        start_time = time.time()
        # Ensure user site-packages directory is in sys.path for Docker environments
        # this is because, the user packages are installed in non root user manner so it is in /app/.local/lib/python{version}/site-packages
        if os.getenv('DOCKER_MODE', '').lower() in ('true', '1'):
            # Dynamically construct path based on current Python version
            python_version = f"{sys.version_info.major}.{sys.version_info.minor}"
            user_site_packages = f'/app/.local/lib/python{python_version}/site-packages'
            if os.path.exists(user_site_packages) and user_site_packages not in sys.path:
                sys.path.insert(0, user_site_packages)
                debug_log(
                    f"Worker {self.worker_id} Docker mode: Added user site-packages to sys.path: {user_site_packages}")

        try:
            # Create isolated namespace
            namespace = {
                '__builtins__': __builtins__,
                '__name__': '__main__',
                '__file__': os.path.join(io_path, 'user_code.py'),
                'os': os,  # Allow os module for file operations in sandbox
                'json': json,  # Allow json module
                'time': time,  # Allow time module
                'print': print,  # Allow print for user debugging
            }

            # Capture stdout and stderr
            stdout_capture = StringIO()
            stderr_capture = StringIO()

            # Set working directory to sandbox
            original_cwd = os.getcwd()
            os.chdir(io_path)

            try:
                # Execute user code with output capture - The function doesn't exist until the code is executed
                with redirect_stdout(stdout_capture), redirect_stderr(stderr_capture):
                    exec(user_code, namespace)

                # Check if function exists
                if function_name not in namespace:
                    debug_log(
                        f"Worker {self.worker_id} ERROR: Function '{function_name}' not found")
                    return {
                        "status": "ERROR",
                        "error": f"Function '{function_name}' not found in user code",
                        "execution_time_ms": int((time.time() - start_time) * 1000)
                    }

                # Get the function
                user_function = namespace[function_name]

                # Inputs should always be a dict
                if isinstance(inputs, dict):
                    result = user_function(inputs)
                else:
                    debug_log(
                        f"Worker {self.worker_id} ERROR: inputs is not a dict, got {type(inputs)}")
                    return {
                        "status": "ERROR",
                        "error": f"Invalid inputs type: expected dict, got {type(inputs).__name__}",
                        "execution_time_ms": int((time.time() - start_time) * 1000)
                    }

                execution_time = int((time.time() - start_time) * 1000)

                # Get captured output
                stdout_output = stdout_capture.getvalue()
                stderr_output = stderr_capture.getvalue()

                return {
                    "status": "SUCCESS",
                    "output": result,
                    "stdout": stdout_output,
                    "stderr": stderr_output,
                    "execution_time_ms": execution_time
                }

            finally:
                # Restore working directory
                os.chdir(original_cwd)

        except Exception as e:
            execution_time = int((time.time() - start_time) * 1000)
            debug_log(
                f"Worker {self.worker_id} EXCEPTION: {type(e).__name__}: {str(e)}")

            error_details = {
                "type": type(e).__name__,
                "message": str(e),
                "traceback": traceback.format_exc()
            }

            return {
                "status": "ERROR",
                "error": error_details,
                "execution_time_ms": execution_time
            }

    def _handle_ping(self):
        """Handle health check ping"""
        return {
            "type": "PONG",
            "worker_id": self.worker_id,
            "status": "READY" if self.current_task is None else "BUSY",
            "timestamp": time.time()
        }

    def _handle_task(self, task_data):
        """Handle task execution"""
        debug_log(
            f"Worker {self.worker_id} executing task {task_data.get('task_id', 'unknown')}")

        try:
            # Extract task parameters
            task_id = task_data.get("task_id")
            instance_id = task_data.get("instance_id")
            user_code = task_data.get("user_code")
            function_name = task_data.get("function_name")
            inputs = task_data.get("inputs", {})
            io_path = task_data.get("io_path")
            # timeout_seconds = task_data.get("timeout_seconds", 300)

            # Validate required fields
            if not all([task_id, user_code, function_name, io_path]):
                debug_log(
                    f"Worker {self.worker_id} task {task_id} missing required parameters")
                return {
                    "task_id": task_id,
                    "status": "ERROR",
                    "error": "Missing required task parameters"
                }

            # Set current task for monitoring
            self.current_task = task_id

            # Execute the task
            result = self._execute_user_code(
                user_code, function_name, inputs, io_path)
            result["task_id"] = task_id
            result["instance_id"] = instance_id

            debug_log(
                f"Worker {self.worker_id} completed task {task_id}: {result.get('status')}")
            return result

        except Exception as e:
            debug_log(
                f"Worker {self.worker_id} task {task_data.get('task_id')} failed: {str(e)}")
            return {
                "task_id": task_data.get("task_id"),
                "status": "ERROR",
                "error": f"Task handling error: {str(e)}"
            }
        finally:
            self.current_task = None

    def run(self):
        """Main worker loop"""
        debug_log(f"Worker {self.worker_id} starting main loop")

        while self.running:
            try:
                # Read line from stdin
                line = sys.stdin.readline()
                if not line:
                    # EOF reached, exit gracefully
                    debug_log(f"Worker {self.worker_id} received EOF, exiting")
                    break

                line = line.strip()
                if not line:
                    continue

                # Parse JSON message
                try:
                    message = json.loads(line)
                except json.JSONDecodeError as e:
                    debug_log(
                        f"Worker {self.worker_id} invalid JSON: {str(e)}")
                    self._send_response({
                        "type": "ERROR",
                        "error": f"Invalid JSON: {str(e)}"
                    })
                    continue

                message_type = message.get("type", "TASK")

                if message_type == "PING":
                    response = self._handle_ping()
                elif message_type == "TASK":
                    response = self._handle_task(message)
                elif message_type == "SHUTDOWN":
                    debug_log(
                        f"Worker {self.worker_id} received shutdown signal")
                    self.running = False
                    response = {
                        "type": "SHUTDOWN_ACK",
                        "worker_id": self.worker_id
                    }
                else:
                    debug_log(
                        f"Worker {self.worker_id} unknown message type: {message_type}")
                    response = {
                        "type": "ERROR",
                        "error": f"Unknown message type: {message_type}"
                    }

                self._send_response(response)

                if message_type == "SHUTDOWN":
                    break

            except KeyboardInterrupt:
                debug_log(f"Worker {self.worker_id} interrupted")
                break
            except Exception as e:
                debug_log(f"Worker {self.worker_id} main loop error: {str(e)}")
                self._send_response({
                    "type": "ERROR",
                    "error": f"Worker error: {str(e)}"
                })

        # Send final shutdown message
        debug_log(f"Worker {self.worker_id} exiting")
        self._send_response({
            "type": "WORKER_EXIT",
            "worker_id": self.worker_id
        })


if __name__ == "__main__":
    worker = WorkerRunner()
    worker.run()
