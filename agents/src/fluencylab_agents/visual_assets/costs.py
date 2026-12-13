from __future__ import annotations

from fluencylab_agents.visual_assets.models import CostCapExceeded


class CostLedger:
    def __init__(self, limit_usd: float) -> None:
        if limit_usd < 0:
            raise ValueError("max cost must be zero or positive")
        self.limit_usd = limit_usd
        self.spent_usd = 0.0

    def charge(self, amount_usd: float, label: str) -> None:
        if amount_usd < 0:
            raise ValueError("cost must be zero or positive")
        next_total = self.spent_usd + amount_usd
        if next_total > self.limit_usd:
            raise CostCapExceeded(
                f"stopping before {label}: ${next_total:.4f} would exceed ${self.limit_usd:.2f}"
            )
        self.spent_usd = next_total
