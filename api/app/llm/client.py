"""Claude API calls. The API key is read from the environment on the server only.

Common rule: on a timeout or an answer that fails validation, retry once; if that
fails too, return None and let the caller fall back to the rule-based result.
"""

import logging
from collections.abc import Callable

from app.config import get_settings
from app.llm.prompts import Prompt
from app.llm.validate import ValidationFailed, extract_json

log = logging.getLogger(__name__)

# A function that sends a prompt and returns the model's text. Swappable in tests.
TextCaller = Callable[[Prompt], str]

TIMEOUT_SECONDS = 10.0


def anthropic_caller() -> TextCaller | None:
    """Real caller, or None when no API key is configured (rule-only mode)."""
    settings = get_settings()
    if not settings.anthropic_api_key:
        return None
    import anthropic  # imported lazily so tests never need the network client

    client = anthropic.Anthropic(api_key=settings.anthropic_api_key, timeout=TIMEOUT_SECONDS)

    def call(prompt: Prompt) -> str:
        message = client.messages.create(
            model=settings.llm_model,
            max_tokens=1500,
            temperature=0.3,
            system=prompt.system,
            messages=[{"role": "user", "content": prompt.user}],
        )
        return "".join(b.text for b in message.content if b.type == "text")

    return call


def call_json[T](
    caller: TextCaller | None, prompt: Prompt, validate: Callable[[object], T]
) -> T | None:
    """Ask the model for JSON and return the validated value, or None after two failures."""
    if caller is None:
        return None
    for attempt in (1, 2):
        try:
            return validate(extract_json(caller(prompt)))
        except ValidationFailed as exc:
            log.warning("llm answer rejected (attempt %d): %s", attempt, exc)
        except Exception as exc:  # network, timeout, API errors
            log.warning("llm call failed (attempt %d): %s", attempt, exc)
    return None
