"""Request models for the GreenGate API."""

from __future__ import annotations

from pydantic import BaseModel, Field, field_validator

from .data import LENGTHS, TASKS


class WorkloadLine(BaseModel):
    """One AI use case of the company, e.g. 'WhatsApp support chatbot'."""

    name: str = Field("Usage IA", max_length=80)
    task: str = "general"
    requests_per_month: int = Field(10_000, gt=0, le=10_000_000_000)
    length: str = "Short"
    input_tokens: int = Field(500, ge=0, le=1_000_000, description="Prompt tokens per request (cost only)")
    quality_floor: float = Field(0.9, ge=0.5, le=1.0, description="Share of the current model's quality to keep")
    max_p95_s: float | None = Field(None, gt=0, description="Max P95 wait before the first chunk, in seconds")
    current_model: str | None = Field(None, description="Model used today; default = best model for the task")

    @field_validator("task")
    @classmethod
    def _task(cls, v: str) -> str:
        if v not in TASKS:
            raise ValueError(f"unknown task {v!r}; expected one of {sorted(TASKS)}")
        return v

    @field_validator("length")
    @classmethod
    def _length(cls, v: str) -> str:
        if v not in LENGTHS:
            raise ValueError(f"unknown length {v!r}; expected one of {list(LENGTHS)}")
        return v


class Preferences(BaseModel):
    weight_cost: float = Field(0.5, ge=0, le=1)
    weight_carbon: float = Field(0.5, ge=0, le=1)
    weight_water: float = Field(0.0, ge=0, le=1)
    risk_aware: bool = Field(True, description="Optimize mean + 1.645·std (95% upper bound) instead of the mean")
    usd_to_tnd: float = Field(3.0, gt=0, description="Exchange rate, editable (external data)")
    success_fee: float = Field(0.2, ge=0, le=1, description="GreenGate share of the cost savings")


class Scenario(BaseModel):
    company: str = Field("Mon entreprise", max_length=80)
    lines: list[WorkloadLine] = Field(..., min_length=1, max_length=20)
    preferences: Preferences = Preferences()
