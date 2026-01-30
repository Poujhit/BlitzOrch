import json
import sys
import os
import importlib.util
import traceback
from io import StringIO
import contextlib


def restrict_file_access(task_io_path):
    """Monkey patch file operations to restrict access to task I/O path only"""
    original_open = open

    def restricted_open(file, *args, **kwargs):
        # Convert to absolute path
        if not os.path.isabs(file):
            file = os.path.abspath(file)

        # Ensure the file is within the allowed directory
        if not file.startswith(os.path.abspath(task_io_path)):
            raise PermissionError(
                f"Access denied: File operations restricted to {task_io_path}")

        return original_open(file, *args, **kwargs)

    # Replace built-in open function
    import builtins
    builtins.open = restricted_open


def execute_user_function():
    try:
        user_script_path = sys.argv[1]
        func_name = sys.argv[2]
        inputs_json_str = sys.argv[3]
        task_io_path = sys.argv[4]

        # Validate that task_io_path exists and is a directory
        if not os.path.isdir(task_io_path):
            error_info = {
                "error": f"Task I/O path does not exist: {task_io_path}",
                "type": "FileSystemError"
            }
            print(json.dumps(error_info), file=sys.stderr)
            sys.exit(1)

        # Change to task I/O directory for sandboxing
        os.chdir(task_io_path)

        # Apply file access restrictions
        restrict_file_access(task_io_path)

        # Parse inputs
        try:
            inputs_dict = json.loads(inputs_json_str)
        except json.JSONDecodeError as e:
            error_info = {
                "error": f"Invalid JSON inputs: {str(e)}",
                "type": "JSONDecodeError"
            }
            print(json.dumps(error_info), file=sys.stderr)
            sys.exit(1)

        # Validate user script path is within sandbox
        user_script_abs = os.path.abspath(user_script_path)
        task_io_abs = os.path.abspath(task_io_path)
        if not user_script_abs.startswith(task_io_abs):
            error_info = {
                "error": f"User script outside sandbox: {user_script_path}",
                "type": "SecurityError"
            }
            print(json.dumps(error_info), file=sys.stderr)
            sys.exit(1)

        # Load user module
        module_name = os.path.splitext(os.path.basename(user_script_path))[0]
        spec = importlib.util.spec_from_file_location(
            module_name, user_script_path)
        if spec is None or spec.loader is None:
            error_info = {
                "error": f"Could not create module spec for {user_script_path}",
                "type": "ImportError"
            }
            print(json.dumps(error_info), file=sys.stderr)
            sys.exit(1)

        user_module = importlib.util.module_from_spec(spec)
        sys.modules[module_name] = user_module

        # Capture stdout/stderr from user code
        captured_stdout = StringIO()
        captured_stderr = StringIO()

        with contextlib.redirect_stdout(captured_stdout), contextlib.redirect_stderr(captured_stderr):
            spec.loader.exec_module(user_module)

            # Check if function exists
            if not hasattr(user_module, func_name):
                error_info = {
                    "error": f"Function '{func_name}' not found in user code",
                    "type": "AttributeError"
                }
                print(json.dumps(error_info), file=sys.stderr)
                sys.exit(1)

            target_function = getattr(user_module, func_name)

            # Validate it's callable
            if not callable(target_function):
                error_info = {
                    "error": f"'{func_name}' is not a callable function",
                    "type": "TypeError"
                }
                print(json.dumps(error_info), file=sys.stderr)
                sys.exit(1)

            result = target_function(inputs_dict)

        # Log captured output to stderr (for logging)
        user_stdout = captured_stdout.getvalue()
        user_stderr = captured_stderr.getvalue()

        if user_stdout.strip():
            print(f"USER CODE STDOUT:\n{user_stdout}", file=sys.stderr)
        if user_stderr.strip():
            print(f"USER CODE STDERR:\n{user_stderr}", file=sys.stderr)

        # Output result as JSON to stdout
        print(json.dumps({"output": result}), flush=True)

    except Exception as e:
        error_info = {
            "error": str(e),
            "type": type(e).__name__,
            "traceback": traceback.format_exc()
        }
        print(json.dumps(error_info), file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    execute_user_function()
