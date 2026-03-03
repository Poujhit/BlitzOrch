# Worker Dockerfile — Python NATS-based task executor
FROM python:3.12-slim

WORKDIR /app

# Install pip dependencies (cached layer)
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy worker source
COPY . .

# Default env vars (overridden by K8s deployment)
ENV NATS_URL=nats://nats:4222
ENV NATS_SUBJECT=blitzorch.tasks.python.default
ENV WORKER_QUEUE=python-workers
ENV PACKAGES_DIR=/packages
ENV PYTHONPATH=/packages

# Create packages directory for PVC mount point
RUN mkdir -p /packages /tmp/blitzorch

CMD ["python", "main.py"]
