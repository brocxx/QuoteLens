"""Source registry: validates uploads, assigns `src-A`, `src-B`... and keeps the readable text.

Pasted text is split into one source per message: blank lines separate messages, and a
WhatsApp sender label ("[10:42] Raju Traders: ...") at the start of a line starts a new one.
Text sources keep their full text so snippets can be verified (rule E2). PDFs with a text
layer get their text extracted locally with pypdf for the same purpose.
"""

from __future__ import annotations

import io
import logging
import re
from dataclasses import dataclass, field

from quotelens_ai.errors import AIError
from quotelens_ai.models import SourceInfo, SourceKind

logger = logging.getLogger("quotelens_ai")

MAX_FILE_BYTES = 10 * 1024 * 1024
MAX_TOTAL_BYTES = 20 * 1024 * 1024  # Gemini inline request limit; see ASSUMPTIONS.md
PREVIEW_CHARS = 280

ALLOWED_MIME: dict[str, SourceKind] = {
    "image/png": "image",
    "image/jpeg": "image",
    "image/webp": "image",
    "application/pdf": "pdf",
    "audio/mpeg": "audio",
    "audio/wav": "audio",
    "audio/mp4": "audio",
    "audio/ogg": "audio",
    "audio/webm": "audio",
    "text/plain": "text",
}

# Spellings browsers and OSes actually send for the same formats.
MIME_ALIASES = {
    "image/jpg": "image/jpeg",
    "image/pjpeg": "image/jpeg",
    "audio/x-wav": "audio/wav",
    "audio/wave": "audio/wav",
    "audio/vnd.wave": "audio/wav",
    "audio/mp3": "audio/mpeg",
    "audio/x-m4a": "audio/mp4",
    "audio/m4a": "audio/mp4",
}

# "[10:42] Raju Traders: text", "[13/12/26, 10:42 am] Raju Traders: text", "Raju Traders: text"
# (the last form only when the label is short and starts with a capital letter).
SENDER_RE = re.compile(
    r"^\s*(?:\[(?P<stamp>[^\]]{1,40})\]\s*)?(?P<name>[A-Zऀ-ॿಀ-೿][^:\n]{0,40}?)\s*:\s+(?=\S)"
)
_NOT_A_NAME = {
    "rate", "price", "freight", "gst", "payment", "note", "transport", "terms", "sir", "bhada", "pp",
    "hdpe", "ldpe", "granules", "dana", "material", "grade", "qty", "quantity", "delivery", "total",
}  # fmt: skip


def letter_id(index: int) -> str:
    """0 -> A, 25 -> Z, 26 -> AA."""
    out = ""
    n = index
    while True:
        out = chr(ord("A") + n % 26) + out
        n = n // 26 - 1
        if n < 0:
            return out


def normalize_mime(raw: str | None) -> str:
    mime = (raw or "").split(";")[0].strip().lower()
    return MIME_ALIASES.get(mime, mime)


@dataclass
class Source:
    source_id: str
    filename: str
    mime: str
    kind: SourceKind
    data: bytes = b""
    text: str | None = None  # full readable text (text sources, PDF text layer, or model transcript)
    sender: str | None = None  # WhatsApp sender label, when present
    transcript_from_model: bool = False

    def info(self) -> SourceInfo:
        preview = None
        if self.text:
            flat = re.sub(r"\s+", " ", self.text).strip()
            preview = flat if len(flat) <= PREVIEW_CHARS else flat[: PREVIEW_CHARS - 1].rstrip() + "…"
        return SourceInfo(
            source_id=self.source_id,
            filename=self.filename,
            mime=self.mime,
            kind=self.kind,
            text_preview=preview,
        )


@dataclass
class SourceRegistry:
    sources: list[Source] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    _total_bytes: int = 0

    def _next_id(self) -> str:
        return f"src-{letter_id(len(self.sources))}"

    def get(self, source_id: str) -> Source | None:
        for s in self.sources:
            if s.source_id == source_id:
                return s
        return None

    def add_pasted_text(self, text: str) -> None:
        for message, sender in split_messages(text):
            n = sum(1 for s in self.sources if s.filename.startswith("pasted-text-")) + 1
            self.sources.append(
                Source(
                    source_id=self._next_id(),
                    filename=f"pasted-text-{n}",
                    mime="text/plain",
                    kind="text",
                    text=message,
                    sender=sender,
                )
            )

    def add_file(self, filename: str, raw_mime: str | None, data: bytes) -> None:
        mime = normalize_mime(raw_mime)
        kind = ALLOWED_MIME.get(mime)
        if kind is None:
            raise AIError(
                415,
                "unsupported_media_type",
                f"File type '{mime or 'unknown'}' is not supported. Use PNG, JPEG, WebP, PDF, "
                "MP3, WAV, M4A, OGG, WebM or plain text.",
                {"filename": filename, "mime": mime},
            )
        if len(data) > MAX_FILE_BYTES:
            raise AIError(
                413,
                "file_too_large",
                "Each file must be 10 MB or smaller.",
                {"filename": filename, "bytes": len(data), "limit_bytes": MAX_FILE_BYTES},
            )
        self._total_bytes += len(data)
        if self._total_bytes > MAX_TOTAL_BYTES:
            raise AIError(
                413,
                "payload_too_large",
                "All files together must be 20 MB or smaller. Upload fewer files at once.",
                {"limit_bytes": MAX_TOTAL_BYTES},
            )
        if kind == "text":
            text = decode_text(data)
            if not text.strip():
                self.warnings.append(f"{filename}: the text file is empty.")
                return
            for message, sender in split_messages(text):
                self.sources.append(
                    Source(self._next_id(), filename, mime, "text", data=b"", text=message, sender=sender)
                )
            return
        src = Source(self._next_id(), filename, mime, kind, data=data)
        if kind == "pdf":
            src.text = pdf_text(data)
            if src.text is None:
                self.warnings.append(
                    f"{src.source_id} ({filename}): no text layer found, the PDF is read as an image."
                )
        self.sources.append(src)

    def infos(self) -> list[SourceInfo]:
        return [s.info() for s in self.sources]


def decode_text(data: bytes) -> str:
    for enc in ("utf-8-sig", "utf-16"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    return data.decode("latin-1")


def pdf_text(data: bytes) -> str | None:
    """Text layer of a PDF via pypdf, with 'page N' markers. None if there is none."""
    try:
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(data))
        pages: list[str] = []
        for i, page in enumerate(reader.pages, start=1):
            txt = (page.extract_text() or "").strip()
            if txt:
                pages.append(f"[page {i}]\n{txt}")
        joined = "\n".join(pages).strip()
        return joined or None
    except Exception:  # damaged or encrypted PDF: let the model read it as an image
        logger.warning("Could not read the PDF text layer; continuing without it.")
        return None


def _sender_of(line: str) -> tuple[str, str] | None:
    m = SENDER_RE.match(line)
    if not m:
        return None
    name = m.group("name").strip()
    words = name.split()
    if not words or any(w.casefold().strip(".,") in _NOT_A_NAME for w in words):
        return None
    if not m.group("stamp"):
        # Without a WhatsApp timestamp, only accept a Title Case label of 1-4 words, e.g. "Raju Traders".
        if len(words) > 4 or any(ch.isdigit() for ch in name):
            return None
        if not all(w[0].isupper() or not w[0].isascii() for w in words):
            return None
    return name, line[m.end() :]


def label_end(message: str) -> int:
    """Offset where the message body starts (after a sender label), 0 if there is none."""
    first = message.split("\n", 1)[0]
    return len(first) - len(labelled[1]) if (labelled := _sender_of(first)) else 0


def split_messages(text: str) -> list[tuple[str, str | None]]:
    """Split a paste into (message_text, sender) pairs. Message text is kept verbatim."""
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    blocks = [b for b in re.split(r"\n\s*\n", text) if b.strip()]
    out: list[tuple[str, str | None]] = []
    for block in blocks:
        current: list[str] = []
        sender: str | None = None
        for line in block.split("\n"):
            labelled = _sender_of(line)
            if labelled:
                if current and "".join(current).strip():
                    out.append(("\n".join(current).strip(), sender))
                sender = labelled[0]
                current = [line]  # keep the label: the sender name is then verifiable as a snippet
            else:
                current.append(line)
        if current and "\n".join(current).strip():
            out.append(("\n".join(current).strip(), sender))
    return out
