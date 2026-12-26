"""OpenAI-compatible chat and Anthropic Messages bridge. Provider endpoints and credentials stay server-side."""

import asyncio
import json
from dataclasses import dataclass, field
from urllib.parse import urlsplit

import httpx
from cryptography.fernet import Fernet, InvalidToken
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import DEMO, Config, valid_provider
from .db import require, session
from .models import Model, Profile
from .protocols import Decoder, GatewayError, Meter
from .schemas import AddConnection, Connection, Probe, SaveConnection

router = APIRouter()
DEMO_MODEL = {
    "id": DEMO,
    "name": "本地演示",
    "protocol": "openai",
    "model": "demo",
    "api_base": "",
    "has_key": False,
    "price_input": None,
    "price_output": None,
    "send_usage": False,
}


def public_model(row: Model):
    return {
        **{
            k: getattr(row, k)
            for k in (
                "id",
                "name",
                "model",
                "api_base",
                "protocol",
                "price_input",
                "price_output",
                "send_usage",
            )
        },
        "has_key": row.key_ciphertext is not None,
    }


def validate_base(value: str, config: Config):
    base = value.strip().rstrip("/")
    if base not in config.providers:
        raise HTTPException(422, "未授权的接口地址，请在服务端 YUNYU_PROVIDERS 中添加完整的 API 地址。")
    if not valid_provider(base):
        raise HTTPException(422, "请填写有效的 HTTPS 地址。仅本机服务允许使用 HTTP。")
    return base


def decrypt(row: Model, cipher: Fernet) -> str:
    if not row.key_ciphertext:
        return ""
    try:
        return cipher.decrypt(row.key_ciphertext).decode()
    except InvalidToken as e:
        raise HTTPException(409, "密钥无法解密，请检查工作区密钥或重新配置 API Key。") from e


@dataclass(frozen=True)
class Target:
    api_base: str
    model: str
    api_key: str = field(repr=False)
    send_usage: bool
    protocol: str

    @property
    def anthropic(self):
        return self.protocol == "anthropic"

    @property
    def endpoint(self):
        return self.api_base + ("/messages" if self.anthropic else "/chat/completions")

    def payload(self, messages, temperature, tokens, streaming):
        data = {"model": self.model, "stream": streaming}
        if self.anthropic:
            system = "\n".join(m["content"] for m in messages if m["role"] == "system")
            if system:
                data["system"] = system
            data["messages"] = [m for m in messages if m["role"] != "system"]
            data["max_tokens"] = tokens
        else:
            data["messages"] = messages
            if self.protocol == "openai_reasoning":
                data["max_completion_tokens"] = tokens
            else:
                data["max_tokens"] = tokens
                if temperature is not None:
                    data["temperature"] = temperature
            if streaming and self.send_usage:
                data["stream_options"] = {"include_usage": True}
        return data

    @property
    def headers(self):
        if self.anthropic:
            headers = {"anthropic-version": "2023-06-01"}
            if self.api_key:
                headers["x-api-key"] = self.api_key
            return headers
        return {"Authorization": "Bearer " + self.api_key} if self.api_key else {}

    @classmethod
    def from_record(cls, row, state):
        return cls(
            validate_base(row.api_base, state.config),
            row.model,
            decrypt(row, state.cipher),
            row.send_usage,
            row.protocol,
        )


def target_for(body: Connection, row: Model | None, state, discover=False) -> Target:
    base = validate_base(body.api_base, state.config)
    if not body.model.strip() and not discover:
        raise HTTPException(422, "请填写模型 ID。")
    key = body.api_key.strip()
    if not key and row and row.key_ciphertext:
        if base != row.api_base:
            raise HTTPException(422, "更换接口地址后请重新填写密钥。")
        key = decrypt(row, state.cipher)
    if (
        (not key and urlsplit(base).scheme == "https")
        or (key and not key.isascii())
        or any(ord(c) < 33 or ord(c) == 127 for c in key)
    ):
        raise HTTPException(422, "请填写有效的 API Key。")
    return Target(base, body.model.strip(), key, body.send_usage, body.protocol)


def failure(status):
    message = {
        400: "模型不接受当前请求。请检查模型 ID、上下文、输出长度及用量统计选项。",
        401: "密钥无效或已过期。",
        402: "供应商余额不足。",
        403: "访问被拒绝，请检查模型权限及网络白名单。",
        404: "接口或模型不存在，请检查地址和模型 ID。",
        413: "内容过长，请减少文档或输入内容。",
        429: "达到供应商的速率或用量限制，请稍后再试。",
    }.get(status, "模型服务暂时不可用，请检查供应商状态与接口设置。")
    return f"{message}（HTTP {status}）"


def http_error(error):
    if isinstance(error, (httpx.TimeoutException, TimeoutError)):
        return "模型服务响应超时，已停止等待。"
    return "无法连接模型服务，请检查接口地址、网络授权与代理设置。"


async def probe(target: Target, action: str):
    try:
        async with httpx.AsyncClient(headers=target.headers, timeout=18) as client:
            if action == "discover":
                response = await client.get(target.api_base + "/models")
            else:
                response = await client.post(
                    target.endpoint,
                    json=target.payload([{"role": "user", "content": "Reply OK"}], None, 8, False),
                )
            if not response.is_success:
                raise HTTPException(502, failure(response.status_code))
            body = response.json()
            if action == "discover":
                return {
                    "models": sorted({d["id"] for d in body["data"] if isinstance(d.get("id"), str)})
                }
            if not body["content" if target.anthropic else "choices"]:
                raise ValueError
            return {"ok": True}
    except (TimeoutError, httpx.HTTPError) as e:
        raise HTTPException(502, http_error(e)) from None
    except (ValueError, AttributeError, KeyError, TypeError):
        raise HTTPException(502, "接口返回格式异常，请检查所选协议和服务地址。") from None


async def stream(target: Target, messages: list, temperature: float, max_tokens: int, meter: Meter):
    data = target.payload(messages, temperature, max_tokens, True)
    decoder = Decoder(meter, target.anthropic)
    try:
        async with (
            asyncio.timeout(300),
            httpx.AsyncClient(headers=target.headers, timeout=httpx.Timeout(90, connect=12)) as client,
            client.stream("POST", target.endpoint, json=data) as response,
        ):
            if not response.is_success:
                raise GatewayError(failure(response.status_code))
            async for line in response.aiter_lines():
                if not line.startswith("data:"):
                    continue
                payload = line[5:].strip()
                if not payload:
                    continue
                if payload == "[DONE]" and not target.anthropic:
                    decoder.finished = True
                    break
                chunk = decoder.read(json.loads(payload))
                if chunk:
                    yield chunk
                if decoder.finished and target.anthropic:
                    break
            decoder.validate()
    except (TimeoutError, httpx.HTTPError) as e:
        raise GatewayError(http_error(e)) from None
    except (ValueError, AttributeError, TypeError, KeyError):
        raise GatewayError("无法解析模型返回的数据，请检查接口兼容性。") from None


def save_model(body: SaveConnection, db: Session, state, row: Model | None = None):
    # Reuse credentials only on the original allowlisted base. The new model owns
    # its own encrypted copy so that later key edits or deletions stay independent.
    source = row
    if isinstance(body, AddConnection) and body.copy_from:
        source = require(db, Model, body.copy_from)
        if body.api_key or body.api_base != source.api_base:
            raise HTTPException(422, "复用连接时不能更换接口地址或指定其他密钥。")
    target = target_for(body, source, state)
    if db.scalar(select(Model).where(Model.name == body.name, Model.id != (row.id if row else ""))) or (
        body.name == DEMO_MODEL["name"]
    ):
        raise HTTPException(409, "显示名称已被使用，请换一个名称。")
    row = row or Model()
    row.name = body.name
    row.model = target.model
    row.api_base = target.api_base
    row.protocol = target.protocol
    row.price_input, row.price_output = body.price_input, body.price_output
    row.send_usage = body.send_usage
    row.key_ciphertext = state.cipher.encrypt(target.api_key.encode()) if target.api_key else None
    db.add(row)
    if body.make_default:
        db.flush()
        require(db, Profile, 1).default_model = row.id
    db.commit()
    return public_model(row)


@router.post("/models")
def add_model(body: AddConnection, request: Request, db: Session = Depends(session)):
    return save_model(body, db, request.app.state)


@router.post("/models/probe")
async def check_model(body: Probe, request: Request, db: Session = Depends(session)):
    row = require(db, Model, body.existing_id) if body.existing_id else None
    target = target_for(body, row, request.app.state, body.action == "discover")
    db.close()
    return await probe(target, body.action)


@router.put("/models/{key}")
def edit_model(key: str, body: SaveConnection, request: Request, db: Session = Depends(session)):
    return save_model(body, db, request.app.state, require(db, Model, key))


@router.delete("/models/{key}")
def delete_model(key: str, db: Session = Depends(session)):
    row = require(db, Model, key)
    profile = require(db, Profile, 1)
    if profile.default_model == key:
        profile.default_model = DEMO
    db.delete(row)
    db.commit()
    return {"ok": True}
