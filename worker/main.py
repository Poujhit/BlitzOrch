#!/usr/bin/env python3
"""
BlitzOrch Python Worker — NATS-based task executor.

Subscribes to NATS subjects for Python task execution and dependency installation.
Runs as a standalone service in K8s, scaled independently from the Go orchestrator.

Environment variables:
  NATS_URL          — NATS server URL (default: nats://nats:4222)
  NATS_SUBJECT      — Task subject to subscribe to (default: blitzorch.tasks.python.default)
  WORKER_QUEUE      — Consumer group name (default: python-workers)
  PACKAGES_DIR      — PVC-mounted packages directory (default: /packages)
"""

import asyncio
import json
import logging
import os
import sys
from concurrent.futures import ProcessPoolExecutor

import nats

from task_executor import execute_task

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    stream=sys.stderr,
)
logger = logging.getLogger("blitzorch-worker")

# Config from env
NATS_URL = os.environ.get("NATS_URL", "nats://localhost:4222")
NATS_SUBJECT = os.environ.get("NATS_SUBJECT", "blitzorch.tasks.python.default")
WORKER_QUEUE = os.environ.get("WORKER_QUEUE", "python-workers")
PACKAGES_DIR = os.environ.get("PACKAGES_DIR", "/packages")
DEPS_SUBJECT = "blitzorch.deps.install"
MAX_TASK_WORKERS = int(os.environ.get("MAX_TASK_WORKERS", "4"))

# Process pool for user code execution — each task runs in a
# separate process so it cannot access the NATS connection or
# any worker state (true memory isolation).
task_pool = ProcessPoolExecutor(max_workers=MAX_TASK_WORKERS)


async def handle_task(msg):
    """Handle a Python task execution request."""
    try:
        data = json.loads(msg.data.decode())
        task_id = data.get("task_id", "unknown")
        logger.info(f"Received task: {task_id}")

        # Run user code in a separate PROCESS for:
        #  - Memory isolation (can't access NATS conn, worker globals)
        #  - Crash isolation (segfault in user code won't kill worker)
        #  - True parallelism (no GIL)
        loop = asyncio.get_event_loop()
        result = await loop.run_in_executor(task_pool, execute_task, data)

        logger.info(f"Task {task_id} completed: {result.get('status')}")
        await msg.respond(json.dumps(result).encode())

    except Exception as e:
        logger.error(f"Error handling task: {e}")
        error_result = {
            "status": "ERROR",
            "error": f"Worker error: {str(e)}",
        }
        await msg.respond(json.dumps(error_result).encode())


async def handle_install(msg):
    """Handle a dependency installation request."""
    try:
        data = json.loads(msg.data.decode())
        packages = data.get("packages", [])

        if not packages:
            await msg.respond(json.dumps({
                "status": "ERROR",
                "error": "No packages specified",
            }).encode())
            return

        logger.info(f"Installing packages: {packages}")

        # pip install into the shared PVC directory (async — doesn't block event loop)
        cmd = [
            sys.executable, "-m", "pip", "install",
            f"--target={PACKAGES_DIR}",
            "--no-cache-dir",
            *packages,
        ]

        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )

        try:
            stdout, stderr = await asyncio.wait_for(
                proc.communicate(), timeout=300  # 5 min timeout
            )
        except asyncio.TimeoutError:
            proc.kill()
            await proc.communicate()
            logger.error("pip install timed out")
            await msg.respond(json.dumps({
                "status": "ERROR",
                "error": "pip install timed out after 300 seconds",
            }).encode())
            return

        if proc.returncode == 0:
            logger.info(f"Successfully installed: {packages}")
            await msg.respond(json.dumps({
                "status": "SUCCESS",
                "installed": packages,
            }).encode())
        else:
            error_text = stderr.decode() if stderr else "Unknown error"
            logger.error(f"pip install failed: {error_text}")
            await msg.respond(json.dumps({
                "status": "ERROR",
                "error": error_text,
            }).encode())

    except Exception as e:
        logger.error(f"Error handling install: {e}")
        await msg.respond(json.dumps({
            "status": "ERROR",
            "error": f"Install error: {str(e)}",
        }).encode())


async def main():
    logger.info(f"Connecting to NATS at {NATS_URL}")
    logger.info(f"Task subject: {NATS_SUBJECT}")
    logger.info(f"Packages dir: {PACKAGES_DIR}")

    # Ensure packages dir exists and is in PYTHONPATH
    os.makedirs(PACKAGES_DIR, exist_ok=True)
    if PACKAGES_DIR not in sys.path:
        sys.path.insert(0, PACKAGES_DIR)

    # Connect to NATS
    nc = await nats.connect(
        NATS_URL,
        reconnect_time_wait=2,
        max_reconnect_attempts=-1,  # Reconnect forever
    )
    logger.info("Connected to NATS")

    # Subscribe to task execution subject (with consumer group for load balancing)
    task_sub = await nc.subscribe(
        NATS_SUBJECT,
        queue=WORKER_QUEUE,
        cb=handle_task,
    )
    logger.info(f"Subscribed to {NATS_SUBJECT} (queue: {WORKER_QUEUE})")

    # Subscribe to dependency install subject
    deps_sub = await nc.subscribe(
        DEPS_SUBJECT,
        queue=WORKER_QUEUE,
        cb=handle_install,
    )
    logger.info(f"Subscribed to {DEPS_SUBJECT} (queue: {WORKER_QUEUE})")

    # Keep running until interrupted
    logger.info("Worker ready, waiting for tasks...")
    try:
        while True:
            await asyncio.sleep(1)
    except asyncio.CancelledError:
        pass
    finally:
        logger.info("Shutting down...")
        await task_sub.unsubscribe()
        await deps_sub.unsubscribe()
        await nc.drain()
        logger.info("Worker shutdown complete")


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        logger.info("Worker interrupted")
