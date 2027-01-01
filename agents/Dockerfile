# Multi-stage build for the FluencyLab Vertex AI Agent Runtime on Cloud Run.
# Uses pinned Python 3.11-slim and pinned uv with non-root runtime.
FROM python:3.11-slim AS builder

COPY --from=ghcr.io/astral-sh/uv:0.9.3 /uv /uvx /bin/

WORKDIR /app

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy

COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-install-project --no-dev

COPY src ./src
RUN uv sync --frozen --no-dev --no-editable


FROM python:3.11-slim AS runtime

RUN groupadd --gid 10001 appuser && \
    useradd --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin appuser

WORKDIR /app

COPY --from=builder --chown=10001:10001 /app/.venv /app/.venv
COPY --chown=10001:10001 prompts /app/prompts

ENV PATH="/app/.venv/bin:$PATH" \
    PROMPTS_DIR=/app/prompts \
    PYTHONUNBUFFERED=1 \
    PORT=8080

USER 10001

EXPOSE 8080

CMD ["sh", "-c", "exec uvicorn fluencylab_agents.server:app --host 0.0.0.0 --port ${PORT:-8080}"]
