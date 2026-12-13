"""QuoteLens AI layer: extraction, reply parsing, bounded drafting and explanation.

The LLM only reads documents into fields and writes short text. All arithmetic and ranking
stays in the deterministic engine; every number this package emits is checked in code.
"""

from quotelens_ai.api import AI_VERSION, dev_app, router

__version__ = AI_VERSION

__all__ = ["__version__", "dev_app", "router"]
