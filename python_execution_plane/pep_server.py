import asyncio
import concurrent.futures
import json
import logging
import os
import shlex
import subprocess
import sys
import tempfile
import traceback
from pathlib import Path
from typing import Dict, Any, Tuple, Optional, List  # For type hints

import grpc
import pep_pb2
import pep_pb2_grpc
import resource  # For setting resource limits on Unix-like systems

# --- Configuration ---
PEP_MAX_WORKERS_SUBPROCESS = int(os.getenv("PEP_MAX_WORKERS_SUBPROCESS", "4"))
# Default to local dir for easy testing
ALLOWED_BASE_IO_PATH_STR = os.getenv(
    "PEP_ALLOWED_BASE_IO_PATH", "./pep_io_tasks")
# Resolve to absolute path
ALLOWED_BASE_IO_PATH = Path(ALLOWED_BASE_IO_PATH_STR).resolve()
DEFAULT_EXECUTION_TIMEOUT_SECONDS = int(
    os.getenv("PEP_DEFAULT_EXECUTION_TIMEOUT_SECONDS", "300"))
LOG_LEVEL_STR = os.getenv("PEP_LOG_LEVEL", "INFO").upper()

# Setup logging
log_level = getattr(logging, LOG_LEVEL_STR, logging.INFO)
logging.basicConfig(
    level=log_level, format='%(asctime)s - PEP - %(levelname)s - %(module)s - %(message)s')
logger = logging.getLogger(__name__)

process_pool = concurrent.futures.ProcessPoolExecutor(
    max_workers=PEP_MAX_WORKERS_SUBPROCESS)

# --- Resource Limit Constants (Examples) ---
# These should ideally be configurable per task type or globally
DEFAULT_SUBPROCESS_CPU_LIMIT_SECONDS = 280  # Slightly less than total timeout
DEFAULT_SUBPROCESS_MEM_LIMIT_BYTES = 512 * 1024 * 1024  # 512 MB


def set_subprocess_resource_limits():
    """Attempt to set resource limits for the child process."""
    try:
        # CPU time limit (soft, hard)
        resource.setrlimit(
            resource.RLIMIT_CPU, (DEFAULT_SUBPROCESS_CPU_LIMIT_SECONDS, DEFAULT_SUBPROCESS_CPU_LIMIT_SECONDS))
        # Virtual memory limit (soft, hard) - RLIMIT_AS is usually what you want
        resource.setrlimit(
            resource.RLIMIT_AS, (DEFAULT_SUBPROCESS_MEM_LIMIT_BYTES, DEFAULT_SUBPROCESS_MEM_LIMIT_BYTES))
        logger.debug("Successfully set resource limits for subprocess.")
    except ValueError as e:
        logger.warning(
            f"Could not set resource limits (ValueError): {e}. This might be due to permissions or invalid limit values.")
    except resource.error as e:  # Catch specific resource.error
        logger.warning(
            f"Could not set resource limits (resource.error): {e}. Check system ulimit settings.")
    except Exception as e:
        logger.warning(
            f"An unexpected error occurred while setting resource limits: {e}")


def _generate_safe_path_component(component: str) -> str:
    """Sanitizes a string to be used as a safe path component."""
    if not component:  # Handle empty strings
        return "_"
    # Allow alphanumeric, underscore, hyphen. Replace others with underscore.
    # Max length
    return "".join(c if c.isalnum() or c in ['_', '-'] else '_' for c in component)[:50]


def _get_task_io_path(base_path: Path, user_id: str, workflow_id: str, task_id: str) -> Path:
    """Constructs and validates the task-specific I/O path."""
    safe_user_id = _generate_safe_path_component(user_id)
    safe_workflow_id = _generate_safe_path_component(workflow_id)
    safe_task_id = _generate_safe_path_component(task_id)

    path_suffix = Path(safe_user_id) / safe_workflow_id / safe_task_id
    task_specific_io_path = (base_path / path_suffix).resolve()

    # Security check: Ensure the resolved path is still within the allowed base path
    if not str(task_specific_io_path).startswith(str(base_path)):
        # This indicates a potential path traversal attempt if sanitization failed or inputs were tricky
        raise PermissionError(
            f"Path traversal attempt detected. Target path: {task_specific_io_path}")
    return task_specific_io_path


def _execute_code_in_subprocess(
    python_code_str: str,
    function_name: str,
    resolved_inputs_json_str: str,
    task_io_path: Path,
    timeout_seconds: int
) -> Tuple[Optional[str], Optional[str], Optional[str], int]:
    user_script_file: Optional[tempfile._TemporaryFileWrapper] = None
    runner_script_file: Optional[tempfile._TemporaryFileWrapper] = None

    try:
        task_io_path.mkdir(parents=True, exist_ok=True)

        user_script_file = tempfile.NamedTemporaryFile(
            mode="w", suffix=".py", delete=False, encoding='utf-8', dir=str(task_io_path), prefix="user_code_"
        )
        user_script_file.write(python_code_str)
        # Close to ensure content is flushed and file can be read by subprocess
        user_script_file.close()

        runner_script_content = f"""
import json
import sys
import os
import importlib.util
import traceback

# Set CWD to the task's dedicated I/O path for sandboxing file operations
# This path is passed as sys.argv[4]
TASK_IO_PATH = sys.argv[4]
os.chdir(TASK_IO_PATH)

# Optional: Further restrict by removing potentially dangerous built-ins or modules
# This is a weak sandbox and can be bypassed. Not a replacement for containerization.
# del sys.modules['os'] # Example - this would likely break many things

def execute_user_function():
    user_script_path_abs = sys.argv[1] # Absolute path to user's script
    func_name = sys.argv[2]
    inputs_json_str = sys.argv[3]
    
    inputs_dict = json.loads(inputs_json_str)

    module_name = os.path.splitext(os.path.basename(user_script_path_abs))[0]
    spec = importlib.util.spec_from_file_location(module_name, user_script_path_abs)
    if spec is None or spec.loader is None:
        print(json.dumps({{"error": f"Could not create module spec for {{user_script_path_abs}}", "type": "ImportError"}}), file=sys.stderr)
        sys.exit(1)
        
    user_module = importlib.util.module_from_spec(spec)
    sys.modules[module_name] = user_module 
    spec.loader.exec_module(user_module)
    
    target_function = getattr(user_module, func_name)
    result = target_function(inputs_dict) 
    
    print(json.dumps({{"output": result}}), flush=True) # Ensure output is flushed

if __name__ == "__main__":
    try:
        execute_user_function()
    except SystemExit: # Allow user code to sys.exit()
        raise
    except Exception as e:
        error_info = {{
            "error": str(e), 
            "type": type(e).__name__,
            "traceback": traceback.format_exc()
        }}
        print(json.dumps(error_info), file=sys.stderr, flush=True) # Ensure error is flushed
        sys.exit(1)
        """
        runner_script_file = tempfile.NamedTemporaryFile(
            mode="w", suffix=".py", delete=False, encoding='utf-8', dir=str(task_io_path), prefix="runner_"
        )
        runner_script_file.write(runner_script_content)
        runner_script_file.close()

        command = [
            sys.executable,
            runner_script_file.name,  # Absolute path to runner script
            user_script_file.name,   # Absolute path to user script
            function_name,
            resolved_inputs_json_str,
            str(task_io_path),       # Pass the I/O path for chdir
        ]

        logger.debug(
            f"Executing command in {task_io_path}: {' '.join(shlex.quote(c) for c in command)}")

        process = subprocess.Popen(
            command,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            # Set CWD for Popen itself, though runner script also chdirs
            cwd=str(task_io_path),
            preexec_fn=set_subprocess_resource_limits  # Attempt to set resource limits
        )

        stdout_data, stderr_data = process.communicate(timeout=timeout_seconds)

        if process.returncode == 0:
            try:
                output_json = json.loads(stdout_data)
                # The Python func returns a dict, which is json.dumps'd by runner.
                # The gRPC spec says OutputJsonStr should be a string. So, re-dump.
                return json.dumps(output_json.get("output")), None, stdout_data, stderr_data, pep_pb2.Status.COMPLETED
            except json.JSONDecodeError as e:
                err_msg = f"Failed to parse JSON output from script: {e}. Stdout: {stdout_data[:500]}"
                return None, err_msg, stdout_data, stderr_data, pep_pb2.Status.FAILED
        else:
            # Attempt to parse structured error from stderr
            try:
                error_json = json.loads(stderr_data)
                err_msg = f"Script error ({error_json.get('type', 'UnknownError')}): {error_json.get('error','N/A')}. Traceback: {error_json.get('traceback','N/A')[:1000]}"
                return None, err_msg, stdout_data, stderr_data, pep_pb2.Status.FAILED
            except json.JSONDecodeError:  # Fallback if stderr is not JSON
                err_msg = f"Script exited with code {process.returncode}. Stderr: {stderr_data[:1000]}"
                return None, err_msg, stdout_data, stderr_data, pep_pb2.Status.FAILED

    except subprocess.TimeoutExpired:
        logger.warning(
            f"Task execution timed out after {timeout_seconds} seconds. Killing subprocess.")
        if process and process.poll() is None:  # Check if process is still running
            process.kill()  # Ensure the subprocess is killed
            process.communicate()  # Wait for termination and drain pipes
        return None, f"Task execution timed out after {timeout_seconds} seconds", "", "Timeout occurred", pep_pb2.Status.TIMEOUT
    except PermissionError as e:  # Catch our custom path traversal error
        logger.error(f"Security error during task setup: {e}")
        return None, f"Security error: {e}", "", "", pep_pb2.Status.FAILED
    except Exception as e:
        logger.error(
            f"Internal PEP error during task subprocess execution: {e}\n{traceback.format_exc()}")
        return None, f"Internal PEP error: {e}", "", "", pep_pb2.Status.FAILED
    finally:
        for f_obj in [user_script_file, runner_script_file]:
            if f_obj and f_obj.name and os.path.exists(f_obj.name):
                try:
                    os.remove(f_obj.name)
                except OSError as e_remove:
                    logger.error(
                        f"Error deleting temp file {f_obj.name}: {e_remove}")


class PythonExecutionServiceImpl(pep_pb2_grpc.PythonExecutionServiceServicer):
    async def ExecuteTask(self, request: pep_pb2.ExecutePythonTaskRequest, context: grpc.aio.ServicerContext) -> pep_pb2.ExecutePythonTaskResponse:
        task_id = request.task_id
        instance_id = request.instance_id
        logger.info(
            f"PEP: Received ExecuteTask for task {task_id}, instance {instance_id}, func {request.function_name}")

        try:
            task_io_path = _get_task_io_path(
                ALLOWED_BASE_IO_PATH, request.user_id, request.workflow_id, task_id)
        except PermissionError as e:  # Path traversal or other security issue in path construction
            logger.error(
                f"PEP: Path construction security error for task {task_id}: {e}")
            return pep_pb2.ExecutePythonTaskResponse(
                task_id=task_id, instance_id=instance_id, status=pep_pb2.Status.FAILED,
                error_message=str(e)
            )
        except Exception as e:
            logger.error(
                f"PEP: Error creating task I/O path for task {task_id}: {e}")
            return pep_pb2.ExecutePythonTaskResponse(
                task_id=task_id, instance_id=instance_id, status=pep_pb2.Status.FAILED,
                error_message=f"Internal PEP error creating I/O path: {e}"
            )

        timeout = request.execution_timeout_seconds
        if timeout <= 0:
            timeout = DEFAULT_EXECUTION_TIMEOUT_SECONDS

        loop = asyncio.get_running_loop()

        try:
            output_json_str, error_msg, stdout_log, stderr_log, status_enum = await loop.run_in_executor(
                process_pool,
                _execute_code_in_subprocess,
                request.python_code,
                request.function_name,
                request.resolved_inputs_json_str,
                task_io_path,
                timeout
            )
        except concurrent.futures.TimeoutError:
            logger.error(
                f"PEP: Timeout waiting for subprocess pool slot for task {task_id}")
            return pep_pb2.ExecutePythonTaskResponse(
                task_id=task_id, instance_id=instance_id, status=pep_pb2.Status.TIMEOUT,
                error_message=f"PEP task slot acquisition timed out for task {task_id}"
            )
        except Exception as e:
            logger.error(
                f"PEP: Error submitting task {task_id} to subprocess pool: {e}\n{traceback.format_exc()}")
            return pep_pb2.ExecutePythonTaskResponse(
                task_id=task_id, instance_id=instance_id, status=pep_pb2.Status.FAILED,
                error_message=f"PEP internal error submitting task: {e}"
            )

        return pep_pb2.ExecutePythonTaskResponse(
            task_id=task_id, instance_id=instance_id, status=status_enum,
            output_json_str=output_json_str if output_json_str is not None else "",
            error_message=error_msg if error_msg is not None else "",
            stdout_log=stdout_log if stdout_log is not None else "",
            stderr_log=stderr_log if stderr_log is not None else ""
        )


async def serve():
    if not ALLOWED_BASE_IO_PATH.exists():
        logger.info(
            f"Base I/O path {ALLOWED_BASE_IO_PATH} does not exist. Creating it.")
        try:
            ALLOWED_BASE_IO_PATH.mkdir(parents=True, exist_ok=True)
        except Exception as e:
            logger.fatal(
                f"Could not create base I/O path {ALLOWED_BASE_IO_PATH}: {e}")
            sys.exit(1)

    server = grpc.aio.server()  # No explicit executor needed here for async gRPC server
    pep_pb2_grpc.add_PythonExecutionServiceServicer_to_server(
        PythonExecutionServiceImpl(), server)

    listen_addr = os.getenv(
        "PEP_LISTEN_ADDR", "unix:///tmp/orchestrator_pep.sock")

    if listen_addr.startswith("unix://"):
        socket_path_str = listen_addr[len("unix://"):]
        socket_path = Path(socket_path_str)
        if socket_path.exists():
            logger.info(
                f"Removing existing UDS socket file: {socket_path_str}")
            try:
                socket_path.unlink()
            except OSError as e:
                logger.error(
                    f"Error removing UDS socket {socket_path_str}: {e}")
                # Potentially exit if critical, or try to proceed

    # In production, use add_secure_port with SSL/TLS credentials
    server.add_insecure_port(listen_addr)
    logger.info(
        f"Python Execution Plane (PEP) gRPC server starting on {listen_addr}...")
    logger.info(
        f"PEP configured with {PEP_MAX_WORKERS_SUBPROCESS} max concurrent subprocesses.")
    logger.info(f"PEP task I/O base path: {ALLOWED_BASE_IO_PATH}")
    await server.start()

    try:
        await server.wait_for_termination()
    except KeyboardInterrupt:
        logger.info("PEP server shutting down on KeyboardInterrupt...")
    finally:
        logger.info("PEP shutting down process pool...")
        # Cancel pending futures on shutdown
        process_pool.shutdown(wait=True, cancel_futures=True)
        logger.info("PEP stopping gRPC server...")
        await server.stop(grace=5)  # Allow 5 seconds for graceful stop
        logger.info("PEP server stopped.")

if __name__ == "__main__":
    asyncio.run(serve())
