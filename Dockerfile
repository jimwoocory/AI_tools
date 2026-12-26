FROM node:24-bookworm-slim AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN --mount=type=secret,id=ca_bundle \
    if [ -f /run/secrets/ca_bundle ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca_bundle; fi && \
    npm ci --no-fund --no-audit
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim-bookworm AS deps
WORKDIR /app/backend
RUN --mount=type=secret,id=ca_bundle \
    if [ -f /run/secrets/ca_bundle ]; then export PIP_CERT=/run/secrets/ca_bundle; fi && \
    python -m pip install --no-cache-dir uv==0.13.9
COPY backend/pyproject.toml backend/uv.lock ./
RUN --mount=type=secret,id=ca_bundle \
    if [ -f /run/secrets/ca_bundle ]; then export SSL_CERT_FILE=/run/secrets/ca_bundle; fi && \
    uv sync --frozen --no-dev --no-cache --no-install-project

FROM python:3.12-slim-bookworm AS runtime
WORKDIR /app/backend
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PATH=/app/backend/.venv/bin:$PATH
COPY --from=deps /app/backend/.venv ./.venv
COPY backend/app/ ./app/
COPY backend/migrations/ ./migrations/
COPY --from=web /web/dist /app/frontend/dist
RUN chmod -R a+rX ./app ./migrations /app/frontend/dist && useradd -u 10001 --create-home yunyu && install -d -m 700 -o yunyu -g yunyu /app/data
USER yunyu
EXPOSE 3000
HEALTHCHECK --interval=20s --timeout=4s --start-period=15s CMD python -c "import urllib.request as u; u.urlopen('http://127.0.0.1:3000/api/health',timeout=3)"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "3000", "--no-access-log"]
