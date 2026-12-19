---
trigger: glob
globs: "**/agents/**/*, **/vertex/**/*"
description: "google-genai Vertex client, typed Pydantic tools, structured tool errors, 429/503 retries, typed streaming chunks, and deterministic tool-calling tests"
---

# 1. Tooling, SDK & Quality Gates
- **SDK:** Use the unified `google-genai` SDK only (`from google import genai` and `from google.genai import types`). Every generation call passes `config=types.GenerateContentConfig(...)`.
- **Auth:** `genai.Client(vertexai=True, project=project, location=location)` with Application Default Credentials. `project` and `location` come from `GCP_PROJECT_ID` and `GCP_REGION`.
- **Quality Gates (Must pass before completing any task):**
  - `uv run ruff check .`
  - `uv run ruff format --check .`
  - `uv run mypy --strict src`
  - `uv run pytest -v`
- Run those commands from `agents/`. A change under `services/api/**/vertex/**` also runs the `services/api` Python or Go gates in rules 20 and 21.

---

# 2. Mandatory Directory Layout
Tool code, prompt text, and eval fixtures are separate. `services/api` receives typed stream chunks and never imports the raw GenAI response type into a router or handler.

```text
agents/
├── pyproject.toml
├── src/
│   └── fluencylab_agents/
│       ├── client.py                 # genai.Client, GenerateContentConfig, 429/503 retry
│       ├── streaming.py              # StreamChunk models consumed by services/api
│       ├── errors.py                 # ToolFailure / ToolSuccess JSON models
│       └── tools/
│           ├── registry.py           # tool name -> typed handler
│           └── <tool_name>.py        # Pydantic args schema + deterministic function
├── prompts/
│   └── <agent_name>/
│       └── system.md                 # versioned prompt text (loaded by path)
└── evals/
    ├── fixtures/                     # frozen function-call JSON, no live model output
    └── test_tool_dispatch.py         # exact tool name, args, and JSON result
```

```text
services/api/src/services/vertex_client.py          # maps SDK chunks -> StreamChunk
services/api/internal/platform/vertex/              # Go adapter, same StreamChunk JSON
```

### Boundary Rules (Strictly Enforced)
1. **Prompts stay on disk.** `client.py` reads `agents/prompts/<agent>/system.md`. Prompt prose in Python or Go string literals is forbidden.
2. **Tools are pure.** A tool module imports Pydantic and its own client ports. It does not import FastAPI, `net/http`, or Terraform.
3. **SDK types stop at the adapter.** Routers, handlers, and domain services accept `StreamChunk` only. `types.GenerateContentResponse` does not cross that boundary.
4. **One registry.** Tool dispatch goes through `tools/registry.py`. Call sites do not branch on tool name.

---

# 3. GenerateContentConfig & Typed Pydantic Tools
- Build one config per call with `types.GenerateContentConfig`. Set `system_instruction` from the prompt file, `tools` from the registry, `temperature=0`, and `candidate_count=1` on every tool-calling path.
- Each tool declares a Pydantic v2 args model: `ConfigDict(strict=True, extra="forbid")`, `Field(...)` constraints, and a docstring on the handler that states the contract the model sees.
- Validate tool arguments with that model before any I/O. Extra keys, wrong types, and empty strings fail as a `ToolFailure`, not a traceback.
- Tools return `ToolSuccess | ToolFailure`. Both are Pydantic models serialized with `model_dump(mode="json")`.

---

# 4. Structured Errors, Retries & Typed Streaming
- **Tool errors are JSON, not exceptions.** Catch upstream failures inside the tool and return `ToolFailure(ok=False, error_code=..., detail=..., retryable=...)`. An uncaught exception leaving a tool is a defect.
- **Retry only transient statuses.** Retry `429` and `503` up to 3 attempts with exponential backoff and jitter. Honor `Retry-After` when present. `400`, `401`, `403`, and `404` fail on the first response.
- **Streaming contract for `services/api`.** The adapter yields a discriminated `StreamChunk` (`text`, `tool_call`, `tool_result`, `error`, `done`). Each variant is a Pydantic model with `extra="forbid"`. Token text, tool name, validated args, and error codes are fields, not an untyped dict.

---

# 5. Banned Anti-Patterns
- `vertexai.language_models`, `vertexai.preview`, and `google.cloud.aiplatform` generation imports.
- API keys, `GOOGLE_API_KEY`, or service-account JSON paths passed into `genai.Client`.
- Inline system prompts and untyped `dict[str, Any]` tool payloads.
- Raising from a tool to "fail" the agent loop.
- Retrying non-transient 4xx responses, or an unbounded retry loop.
- Leaking `GenerateContentResponse` or raw chunk objects into `services/api` routes or handlers.
- Unit tests that call a live model, score output with an LLM judge, or assert on free-form prose.

---

# 6. Deterministic Tool-Calling Tests
Tests lock the dispatcher, the schema, and the retry policy. They do not grade a model.
- **Fixtures:** `agents/evals/fixtures/<tool>_call.json` holds a recorded function-call name and args.
- **Dispatch:** Assert the registry selects that exact tool, Pydantic accepts valid args, and the handler returns the expected `ToolSuccess` or `ToolFailure` JSON (`error_code` included).
- **Schema rejection:** An extra field or wrong type returns `ToolFailure` and does not call the upstream port.
- **Retries:** A fake transport that returns `429` then success is retried; a fake `400` is not retried.
- **Banned test styles:** `llm_judge`, model-graded rubrics, `deepeval` conversational asserts, snapshot tests of generated prose, and any test that needs network access to Vertex.

---

# 7. Canonical Reference Slice (Follow This Exact Pattern)

```python
# agents/src/fluencylab_agents/errors.py
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field

class ToolFailure(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ok: Literal[False] = False
    error_code: str = Field(min_length=1)
    detail: str
    retryable: bool = False

class LookupVocabData(BaseModel):
    model_config = ConfigDict(extra="forbid")
    lemma: str
    gloss: str

class ToolSuccess(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ok: Literal[True] = True
    data: LookupVocabData

ToolResult = ToolSuccess | ToolFailure
```

```python
# agents/src/fluencylab_agents/tools/lookup_vocab.py
from pydantic import BaseModel, ConfigDict, Field
from fluencylab_agents.errors import LookupVocabData, ToolFailure, ToolResult, ToolSuccess

class LookupVocabArgs(BaseModel):
    """Look up a single lemma in the dialect glossary."""
    model_config = ConfigDict(strict=True, extra="forbid")
    lemma: str = Field(min_length=1, max_length=80)
    dialect: str = Field(pattern=r"^[a-z]{2}-[A-Z0-9]{2,3}$")

def lookup_vocab(args: LookupVocabArgs, glossary: dict[str, str]) -> ToolResult:
    gloss = glossary.get(args.lemma)
    if gloss is None:
        return ToolFailure(error_code="VOCAB_NOT_FOUND", detail=f"{args.lemma} is not in the glossary")
    return ToolSuccess(data=LookupVocabData(lemma=args.lemma, gloss=gloss))
```

```python
# agents/src/fluencylab_agents/client.py
import random
import time
from pathlib import Path
from google import genai
from google.genai import errors, types

RETRYABLE = {429, 503}

def build_config(prompt_path: Path, tools: list[types.Tool]) -> types.GenerateContentConfig:
    return types.GenerateContentConfig(
        system_instruction=prompt_path.read_text(encoding="utf-8"),
        tools=tools,
        temperature=0,
        candidate_count=1,
    )

def generate_with_retry(
    client: genai.Client,
    model: str,
    contents: str,
    config: types.GenerateContentConfig,
) -> types.GenerateContentResponse:
    delay = 0.3
    for attempt in range(3):
        try:
            return client.models.generate_content(model=model, contents=contents, config=config)
        except errors.APIError as exc:
            if exc.code not in RETRYABLE or attempt == 2:
                raise
            time.sleep(delay + random.uniform(0, delay / 3))
            delay *= 3
    raise RuntimeError("retry loop exited without a result")
```

```python
# agents/src/fluencylab_agents/streaming.py
from typing import Literal
from pydantic import BaseModel, ConfigDict

class TextChunk(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["text"] = "text"
    text: str

class ToolCallChunk(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["tool_call"] = "tool_call"
    tool_name: str
    args_json: str

class ToolResultChunk(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["tool_result"] = "tool_result"
    tool_name: str
    result_json: str

class ErrorChunk(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["error"] = "error"
    error_code: str
    detail: str
    retryable: bool

class DoneChunk(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["done"] = "done"

StreamChunk = TextChunk | ToolCallChunk | ToolResultChunk | ErrorChunk | DoneChunk
```

```python
# agents/evals/test_tool_dispatch.py
import json
from pathlib import Path
import pytest
from pydantic import ValidationError
from fluencylab_agents.tools.lookup_vocab import LookupVocabArgs, lookup_vocab

FIXTURE = Path(__file__).parent / "fixtures" / "lookup_vocab_call.json"

def test_fixture_dispatches_typed_success() -> None:
    call = json.loads(FIXTURE.read_text(encoding="utf-8"))
    args = LookupVocabArgs.model_validate(call["args"])
    result = lookup_vocab(args, {"hola": "hello"})
    assert result.model_dump(mode="json") == {
        "ok": True,
        "data": {"lemma": "hola", "gloss": "hello"},
    }

def test_unknown_lemma_returns_structured_error() -> None:
    result = lookup_vocab(LookupVocabArgs(lemma="xyz", dialect="es-419"), {})
    body = result.model_dump(mode="json")
    assert body["ok"] is False
    assert body["error_code"] == "VOCAB_NOT_FOUND"

def test_extra_arg_is_rejected() -> None:
    with pytest.raises(ValidationError):
        LookupVocabArgs.model_validate({"lemma": "hola", "dialect": "es-419", "extra": 1})
```
