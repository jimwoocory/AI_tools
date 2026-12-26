from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

from .config import DEMO, MAX_TEXT

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Short = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=32)]
Key = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,64}$")]


class Payload(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Settings(Payload):
    name: Short | None = None
    default_model: Key | None = None
    temperature: float | None = Field(None, ge=0, le=2)
    max_tokens: int | None = Field(None, ge=32, le=32768)
    system_prompt: str | None = Field(None, max_length=5000)
    daily_limit: int | None = Field(None, ge=0, le=100000)
    favorite_tools: list[Key] | None = Field(None, max_length=200)


class Connection(Payload):
    protocol: Literal["openai", "openai_reasoning", "anthropic"] = "openai"
    name: Name
    model: str = Field(max_length=200)
    api_base: str = Field(min_length=1, max_length=500)
    api_key: str = Field("", max_length=2048, repr=False)
    price_input: float | None = Field(None, ge=0, le=100000)
    price_output: float | None = Field(None, ge=0, le=100000)
    send_usage: bool = True


class SaveConnection(Connection):
    make_default: bool = False


class AddConnection(SaveConnection):
    copy_from: Key | None = None


class Probe(Connection):
    existing_id: Key | None = None
    action: Literal["test", "discover"] = "test"


class ToolInput(Payload):
    name: Short
    description: str = Field(max_length=100)
    template: str = Field(min_length=1, max_length=12000)


class PromptInput(Payload):
    title: Name
    category: Short
    body: str = Field(min_length=1, max_length=12000)
    favorite: bool = False


class ExpectedModel(Payload):
    api_base: str = Field(max_length=500)
    model: str = Field(max_length=200)
    protocol: str = Field(max_length=32)


class Input(Payload):
    expected_models: dict[Key, ExpectedModel] | None = Field(None, max_length=2)
    id: str = Field(pattern=r"^[a-z0-9-]{16,48}$")
    text: str = Field("", max_length=MAX_TEXT)
    file_ids: list[Key] = Field(default_factory=list, max_length=3)
    source_id: Key | None = None

    @field_validator("file_ids")
    @classmethod
    def distinct(cls, value):
        if len(set(value)) != len(value):
            raise ValueError("不可重复引用同一个文件")
        return value


class Excerpt(Payload):
    file_id: Key
    start: int = Field(ge=0, lt=MAX_TEXT)
    end: int = Field(gt=0, le=MAX_TEXT)


class RetrievalInput(Payload):
    file_ids: list[Key] = Field(min_length=1, max_length=3)
    question: str = Field(min_length=1, max_length=2000)


class Start(Input):
    excerpts: list[Excerpt] | None = Field(default=None, min_length=1, max_length=8)
    conversation_id: Key | None = None
    tool_id: Key | None = None
    params: dict[str, str] = Field(default_factory=dict, max_length=8)
    model_id: Key = DEMO
    replaces_id: Key | None = None


class Compare(Input):
    model_ids: tuple[Key, Key]


class EditConversation(Payload):
    title: Name | None = None
    pinned: bool | None = None


class Favorite(Payload):
    favorite: bool


class Draft(Payload):
    name: Name
    text: str = Field(min_length=1, max_length=MAX_TEXT)
    source_id: Key | None = None


class WordExport(Draft):
    plain: bool = False
