import asyncio
import hashlib
import secrets
import time
from collections import deque
from contextlib import asynccontextmanager
from urllib.parse import urlsplit

from cryptography.fernet import InvalidToken
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.datastructures import Headers, MutableHeaders
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.requests import HTTPConnection

from . import documents, export, gateway, runs, workspace
from .config import MAX_FILE_SIZE, Config, valid_provider
from .db import database, exclusive_workspace

COOKIE = "yunyu_session"


def signature(state):
    return hashlib.sha256(("login:" + state.config.password).encode()).digest()


def logged_in(connection):
    state = connection.app.state
    if not state.config.password:
        return True
    try:
        token = connection.cookies.get(COOKIE, "").encode()
        return secrets.compare_digest(state.cipher.decrypt(token, ttl=604800), signature(state))
    except InvalidToken:
        return False


class Boundary:
    """Single origin, JSON-only mutations (except uploads), and no active user HTML."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        path, headers = scope["path"], Headers(scope=scope)
        api = path.startswith("/api/")

        async def safe_send(message):
            if message["type"] == "http.response.start":
                out = MutableHeaders(scope=message)
                out["X-Content-Type-Options"] = "nosniff"
                out["Referrer-Policy"] = "no-referrer"
                out["Content-Security-Policy"] = (
                    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
                    "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
                )
                if api:
                    out["Cache-Control"] = "no-store"
            await send(message)

        async def reject(code, text):
            return await JSONResponse({"detail": text}, status_code=code)(scope, receive, safe_send)

        if api:
            if scope["method"] not in ("GET", "HEAD"):
                host = headers.get("host")
                try:
                    origin = urlsplit(headers.get("origin", ""))
                except ValueError:
                    return await reject(403, "无效来源。")
                if (
                    headers.get("x-yunyu") != "1"
                    or ("origin" in headers and origin.netloc != host)
                    or headers.get("sec-fetch-site") == "cross-site"
                ):
                    return await reject(403, "此操作仅允许来自当前工作台。")
                size = headers.get("content-length", "0")
                maximum = MAX_FILE_SIZE + 65536 if path == "/api/documents" else 2_000_000
                if not size.isdigit() or len(size) > 12 or int(size) > maximum:
                    return await reject(413, "请求过大，请缩小文件或减少文字。")
                if headers.get("transfer-encoding"):
                    return await reject(411, "请提供请求长度。")
            if path not in ("/api/session", "/api/login", "/api/health") and not logged_in(
                HTTPConnection(scope)
            ):
                return await reject(401, "请登录个人空间。")
        return await self.app(scope, receive, safe_send)


class Password(BaseModel):
    password: str = Field(max_length=512, repr=False)


def create_app(config: Config | None = None):
    config = config or Config()

    @asynccontextmanager
    async def lifespan(app):
        if not config.password and set(config.allowed_hosts) - {"localhost", "127.0.0.1", "testserver"}:
            raise RuntimeError("配置其他主机时必须设置 YUNYU_PASSWORD。")
        if len(config.password) > 512:
            raise RuntimeError("工作区密码最长为 512 个字符。")
        if not all(valid_provider(base) for base in config.providers):
            raise RuntimeError("请检查 YUNYU_PROVIDERS。只允许不含凭据或查询串的 HTTPS 或本机地址。")
        with exclusive_workspace(config):
            app.state.config = config
            app.state.cipher = config.cipher()
            engine, app.state.factory = database(config)
            app.state.jobs = {}
            app.state.failures = deque()
            try:
                yield
            finally:
                jobs = list(app.state.jobs.values())
                for task in jobs:
                    task.cancel()
                await asyncio.gather(*jobs, return_exceptions=True)
                engine.dispose()

    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(Boundary)
    app.add_middleware(
        TrustedHostMiddleware, allowed_hosts=list(config.allowed_hosts), www_redirect=False
    )

    @app.exception_handler(RequestValidationError)
    async def validation(_, exc):
        # Never echo rejected input (API keys, passwords, private text).
        return JSONResponse({"detail": "参数缺失或格式不正确，请检查输入及长度限制。"}, status_code=422)

    @app.get("/api/health")
    def health():
        return {"ok": True, "app": "yunyu"}

    @app.get("/api/session")
    def info(request: Request):
        return {"authenticated": logged_in(request), "secured": bool(config.password)}

    @app.post("/api/login")
    async def login(payload: Password, request: Request, response: Response):
        failures = app.state.failures
        ts = time.monotonic()
        while failures and ts - failures[0] > 60:
            failures.popleft()
        if len(failures) >= 8:
            raise HTTPException(429, "尝试过于频繁，请一分钟后重试。")
        if not secrets.compare_digest(payload.password.encode(), config.password.encode()):
            failures.append(ts)
            raise HTTPException(401, "密码错误，请重试。")
        failures.clear()
        token = app.state.cipher.encrypt(signature(app.state)).decode()
        response.set_cookie(
            COOKIE,
            token,
            httponly=True,
            samesite="strict",
            max_age=604800,
            secure=request.url.scheme == "https",
        )
        return {"ok": True}

    @app.post("/api/logout")
    def logout(response: Response):
        response.delete_cookie(COOKIE)
        return {"ok": True}

    for router in (workspace.router, documents.router, gateway.router, runs.router, export.router):
        app.include_router(router, prefix="/api")

    @app.get("/api/{path:path}")
    def unknown_api(path: str):
        raise HTTPException(404, "接口不存在。")

    if (config.web / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=config.web / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def web(path: str):
        if not (config.web / "index.html").is_file():
            raise HTTPException(503, "请先构建前端，或使用 Vite 开发服务器。")
        filename = path if path in ("logo.svg", "islands.webp") else "index.html"
        return FileResponse(config.web / filename, headers={"Cache-Control": "no-cache"})

    return app


app = create_app()
