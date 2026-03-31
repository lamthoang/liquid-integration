import json
from openai import AsyncOpenAI
from .config import get_oauth_token, get_workspace_host, get_serving_endpoint


def get_llm_client() -> AsyncOpenAI:
    host = get_workspace_host()
    token = get_oauth_token()
    return AsyncOpenAI(api_key=token, base_url=f"{host}/serving-endpoints")


class FunctionCall:
    def __init__(self, func_dict: dict):
        self.name = func_dict.get("name", "")
        self.arguments = func_dict.get("arguments", "{}")

    @property
    def parsed_arguments(self) -> dict:
        if isinstance(self.arguments, str):
            return json.loads(self.arguments)
        return self.arguments


class ToolCall:
    def __init__(self, tc_dict: dict):
        self.id = tc_dict.get("id", "")
        self.type = tc_dict.get("type", "function")
        self.function = FunctionCall(tc_dict.get("function", {}))


def normalize_tool_calls(raw_tool_calls) -> list[ToolCall]:
    """Databricks endpoints may return tool_calls as raw dicts."""
    if not raw_tool_calls:
        return []
    result = []
    for tc in raw_tool_calls:
        if isinstance(tc, dict):
            result.append(ToolCall(tc))
        else:
            result.append(ToolCall({
                "id": tc.id,
                "type": tc.type,
                "function": {
                    "name": tc.function.name,
                    "arguments": tc.function.arguments,
                },
            }))
    return result


async def chat_completion(messages: list, tools: list | None = None):
    client = get_llm_client()
    model = get_serving_endpoint()
    kwargs = dict(
        model=model,
        messages=messages,
        max_tokens=8192,
        temperature=0,
    )
    if tools:
        kwargs["tools"] = tools
        kwargs["tool_choice"] = "auto"
    response = await client.chat.completions.create(**kwargs)
    return response.choices[0].message
