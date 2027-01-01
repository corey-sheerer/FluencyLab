"""Token cost estimation table and helper for resource creator turns."""

from __future__ import annotations

from dataclasses import dataclass

from fluencylab_agents.resource_creators.contracts import TokenUsage


@dataclass(frozen=True, slots=True)
class ModelPricing:
    """Per-million-token USD pricing for a Gemini model."""

    input_per_million_usd: float
    output_per_million_usd: float


MODEL_PRICING_USD_PER_MILLION: dict[str, ModelPricing] = {
    "gemini-2.5-flash": ModelPricing(input_per_million_usd=0.30, output_per_million_usd=2.50),
    "gemini-2.5-flash-lite": ModelPricing(input_per_million_usd=0.10, output_per_million_usd=0.40),
    "gemini-2.5-pro": ModelPricing(input_per_million_usd=1.25, output_per_million_usd=10.00),
    "gemini-2.0-flash": ModelPricing(input_per_million_usd=0.15, output_per_million_usd=0.60),
    "gemini-3.8-flash": ModelPricing(input_per_million_usd=0.30, output_per_million_usd=2.50),
}


def estimate_token_cost(model: str, input_tokens: int, output_tokens: int) -> TokenUsage:
    """Compute a TokenUsage payload from token counts, defaulting unknown models to 0.0 USD."""
    if input_tokens < 0 or output_tokens < 0:
        raise ValueError("Token counts must be non-negative.")

    pricing = MODEL_PRICING_USD_PER_MILLION.get(model)
    if pricing is None:
        estimated_cost_usd = 0.0
    else:
        raw_cost = (
            input_tokens * pricing.input_per_million_usd
            + output_tokens * pricing.output_per_million_usd
        ) / 1_000_000.0
        estimated_cost_usd = round(raw_cost, 8)

    return TokenUsage(
        model=model,
        input_tokens=input_tokens,
        output_tokens=output_tokens,
        estimated_cost_usd=estimated_cost_usd,
    )
