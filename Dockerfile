FROM python:3.13-slim-bookworm

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 UV_LINK_MODE=copy UV_NO_CACHE=1 \
    RIM_DATA=/data HF_HUB_DISABLE_TELEMETRY=1 PATH=/app/.venv/bin:$PATH

WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN pip install --no-cache-dir --root-user-action=ignore uv==0.11.32 \
    && uv sync --frozen --no-dev --extra speech \
    && pip uninstall -y --root-user-action=ignore uv

COPY library library
COPY rim rim
COPY web web
RUN python -m compileall -q rim \
    && useradd --uid 1000 --home-dir /data --shell /usr/sbin/nologin rim \
    && mkdir /data && chown rim:rim /data

USER rim
VOLUME /data
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
    CMD ["python", "-c", "import os, urllib.request as r; r.urlopen('http://127.0.0.1:' + os.environ.get('RIM_PORT', '8000') + '/api/health', timeout=4)"]
CMD ["python", "-m", "rim"]
