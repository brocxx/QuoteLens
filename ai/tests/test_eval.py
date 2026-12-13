"""The evaluation harness runs offline and its labelled set meets the brief (>= 25, 5 adversarial)."""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path

import pytest

EVAL = Path(__file__).resolve().parents[1] / "eval"


def test_samples_meet_the_brief() -> None:
    samples = [json.loads(x) for x in (EVAL / "samples.jsonl").read_text(encoding="utf-8").splitlines() if x]
    assert len(samples) >= 25
    assert len({s["id"] for s in samples}) == len(samples)
    assert sum("adversarial" in s["tags"] for s in samples) >= 5
    assert {s["lang"] for s in samples} >= {"en", "hinglish", "hi", "kn"}
    assert all(s["verified_by_native"] is False for s in samples if s["lang"] == "kn")


def test_run_eval_offline(capsys: pytest.CaptureFixture[str]) -> None:
    spec = importlib.util.spec_from_file_location("run_eval", EVAL / "run_eval.py")
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    assert module.main(["--mode", "mock"]) == 0
    out = capsys.readouterr().out
    assert "Field accuracy" in out and "Guardrail catch rate" in out
