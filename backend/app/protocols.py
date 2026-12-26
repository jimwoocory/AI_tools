"""Text-only model protocols. Keep upstream errors and non-text blocks private."""

from dataclasses import dataclass


class GatewayError(Exception):
    """Safe to display. Never pass through an upstream payload or the original exception."""


@dataclass
class Meter:
    input_tokens: int | None = None
    output_tokens: int | None = None

    def parse(self, raw: dict):
        for field_name, token_key in (
            ("input_tokens", "prompt_tokens"),
            ("output_tokens", "completion_tokens"),
        ):
            count = raw.get(token_key, raw.get(field_name))
            if type(count) is int and 0 <= count < 10**10:
                setattr(self, field_name, count)


@dataclass
class Decoder:
    meter: Meter
    anthropic: bool
    finished: bool = False
    incomplete: str = ""

    def read(self, frame: dict) -> str:
        if frame.get("error") or frame.get("type") == "error":
            raise GatewayError("模型服务中断了这次请求，请稍后重试。")
        if self.anthropic:
            return self._messages(frame)
        self.meter.parse(frame.get("usage") or {})
        for choice in frame.get("choices") or []:
            if choice.get("index", 0) != 0:
                continue
            self._finish(choice.get("finish_reason"))
            chunk = (choice.get("delta") or {}).get("content")
            return chunk if isinstance(chunk, str) else ""
        return ""

    def _finish(self, reason):
        if reason in ("max_tokens", "length", "model_context_window_exceeded"):
            self.incomplete = "输出已达到长度限制。"
        elif reason in ("content_filter", "refusal", "tool_use", "tool_calls"):
            self.incomplete = "模型未能输出完整内容。"
        if reason and not self.anthropic:
            self.finished = True

    def _messages(self, frame: dict) -> str:
        match frame.get("type"):
            case "message_start":
                self.meter.parse(frame["message"].get("usage") or {})
            case "content_block_start" | "content_block_delta":
                block = frame.get("content_block") or frame.get("delta") or {}
                text = block.get("text")
                if block.get("type") in ("text", "text_delta") and isinstance(text, str):
                    return text
            case "message_delta":
                self.meter.parse(frame.get("usage") or {})
                self._finish((frame.get("delta") or {}).get("stop_reason"))
            case "message_stop":
                self.finished = True
        return ""

    def validate(self):
        if self.incomplete:
            raise GatewayError(self.incomplete)
        if not self.finished:
            raise GatewayError("没有收到完整的流式响应，请检查服务是否支持流式对话。")
