"""Phase 2: images, PDFs and audio. Fixtures are generated in code (Pillow PNG, fpdf2 PDF)."""

from __future__ import annotations

import io
from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient
from fpdf import FPDF
from PIL import Image, ImageDraw

from quotelens_ai.config import Settings
from quotelens_ai.errors import AIError
from quotelens_ai.extraction.extract import extract
from quotelens_ai.extraction.gemini_client import LLMError
from quotelens_ai.extraction.prompts import build_parts
from quotelens_ai.extraction.sources import SourceRegistry, letter_id, split_messages
from quotelens_ai.models import ExtractedBatch

from .conftest import REAL_GEMINI_KEY, SAMPLE_B, FakeLLM, live_settings, raw_field, raw_quote


def make_png(text: str) -> bytes:
    img = Image.new("RGB", (520, 120), "white")
    ImageDraw.Draw(img).text((12, 40), text, fill="black")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def make_pdf(pages: list[str]) -> bytes:
    pdf = FPDF()
    pdf.set_font("Helvetica", size=12)
    for body in pages:
        pdf.add_page()
        for line in body.split("\n"):
            pdf.cell(0, 10, line, new_x="LMARGIN", new_y="NEXT")
    return bytes(pdf.output())


# ------------------------------------------------------------ source registry


def test_letter_ids() -> None:
    assert [letter_id(i) for i in (0, 1, 25, 26, 27)] == ["A", "B", "Z", "AA", "AB"]


def test_registry_assigns_ids_across_text_and_files() -> None:
    reg = SourceRegistry()
    reg.add_pasted_text("Rate 63/kg\n\nPP dana 56 rs kg")
    reg.add_file("quote.png", "image/png", make_png("Rate 61/kg"))
    reg.add_file("offer.pdf", "application/pdf", make_pdf(["Shree Polymers", "Rate 59/kg. Freight 3/kg"]))
    reg.add_file("voice.wav", "audio/x-wav", b"RIFF....WAVE")
    infos = reg.infos()
    assert [i.source_id for i in infos] == ["src-A", "src-B", "src-C", "src-D", "src-E"]
    assert [i.kind for i in infos] == ["text", "text", "image", "pdf", "audio"]
    assert infos[4].mime == "audio/wav", "browser alias normalised"
    assert infos[2].text_preview is None
    assert infos[3].text_preview is not None and "Rate 59/kg" in infos[3].text_preview


def test_mime_with_parameters_and_alias() -> None:
    reg = SourceRegistry()
    reg.add_file("a.txt", "text/plain; charset=utf-8", b"Rate 61/kg")
    reg.add_file("b.jpg", "image/jpg", make_png("x"))
    assert [s.mime for s in reg.sources] == ["text/plain", "image/jpeg"]


@pytest.mark.parametrize(
    "mime", ["image/gif", "application/zip", "video/mp4", "", "application/octet-stream"]
)
def test_rejected_mimes(mime: str) -> None:
    with pytest.raises(AIError) as exc:
        SourceRegistry().add_file("f", mime, b"data")
    assert exc.value.status_code == 415


def test_total_upload_limit() -> None:
    reg = SourceRegistry()
    chunk = b"0" * (9 * 1024 * 1024)
    reg.add_file("a.png", "image/png", chunk)
    reg.add_file("b.png", "image/png", chunk)
    with pytest.raises(AIError) as exc:
        reg.add_file("c.png", "image/png", chunk)
    assert exc.value.status_code == 413 and exc.value.code == "payload_too_large"


def test_split_messages_whatsapp_export() -> None:
    text = "[13/12/26, 10:42 am] Raju Traders: PP 58/kg\n[13/12/26, 10:44 am] Sharma Polymers: Rate 57/kg"
    msgs = split_messages(text)
    assert [s for _, s in msgs] == ["Raju Traders", "Sharma Polymers"]
    assert msgs[0][0].startswith("[13/12/26, 10:42 am] Raju Traders:"), "label kept so the name is verifiable"


def test_split_messages_does_not_mistake_fields_for_senders() -> None:
    assert [s for _, s in split_messages("Rate: 63/kg\nFreight: 2/kg")] == [None]
    assert [s for _, s in split_messages("PP dana: 56 rs kg")] == [None]


# ------------------------------------------------------------ PDFs


def test_pdf_text_layer_is_parsed_with_page_locator() -> None:
    reg = SourceRegistry()
    reg.add_file("offer.pdf", "application/pdf", make_pdf(["Quotation", "Rate 59/kg\nFreight 3/kg"]))
    batch = extract(reg, [], Settings(ai_mode="mock"))
    q = batch.quotes[0]
    assert q.price.value == 59 and q.freight.value == 3
    assert q.price.source is not None and q.price.source.locator == "page 2"


def test_broken_pdf_is_kept_as_image_like_source() -> None:
    reg = SourceRegistry()
    reg.add_file("scan.pdf", "application/pdf", b"%PDF-1.4 not really a pdf")
    assert reg.sources[0].text is None
    assert any("no text layer" in w for w in reg.warnings)


# ------------------------------------------------------------ images and audio


def test_mock_mode_image_only_returns_fixture_with_warning() -> None:
    reg = SourceRegistry()
    reg.add_file("quote.png", "image/png", make_png("Rate 61/kg"))
    batch = extract(reg, [], Settings(ai_mode="mock"))
    assert [q.quote_id for q in batch.quotes] == ["A", "B", "C"]
    assert any("Offline mode cannot read images" in w for w in batch.warnings)


def test_mock_mode_mixed_upload_reads_text_and_flags_image() -> None:
    reg = SourceRegistry()
    reg.add_pasted_text(SAMPLE_B)
    reg.add_file("quote.png", "image/png", make_png("Rate 61/kg"))
    batch = extract(reg, [], Settings(ai_mode="mock"))
    assert len(batch.quotes) == 1 and batch.quotes[0].price.value == 56
    assert any("src-B (quote.png): not read in offline mode" in w for w in batch.warnings)


def test_live_image_snippet_checked_against_model_transcript(
    fake_llm: Callable[[list[Any]], FakeLLM],
) -> None:
    transcript = "Shree Polymers\nPP Homo 61/kg\nTransport 2/kg"
    q = raw_quote(
        supplier_name=raw_field("Shree Polymers", "src-A", "Shree Polymers", 0.8, "line 1"),
        price=raw_field(61, "src-A", "PP Homo 61/kg", 0.9, "line 2"),
        price_unit=raw_field("kg", "src-A", "PP Homo 61/kg", 0.9, "line 2"),
        freight=raw_field(3, "src-A", "Transport 3/kg", 0.9, "line 3"),  # not what the transcript says
        freight_basis=raw_field("per_kg", "src-A", "Transport 3/kg", 0.9, "line 3"),
    )
    fake = fake_llm([{"transcripts": [{"source_id": "src-A", "transcript": transcript}], "quotes": [q]}])
    reg = SourceRegistry()
    reg.add_file("whatsapp.png", "image/png", make_png("PP Homo 61/kg"))
    batch = extract(reg, ["en"], live_settings())
    got = batch.quotes[0]
    assert got.price.value == 61 and got.price.source is not None and got.price.source.locator == "line 2"
    assert got.supplier_name.value == "Shree Polymers"
    assert got.freight.source is None and got.freight.needs_review
    assert batch.sources[0].text_preview is not None and "PP Homo 61/kg" in batch.sources[0].text_preview
    sent = fake.calls[0]["parts"]
    assert any(p.data is not None and p.mime == "image/png" for p in sent), "image bytes go to the model"


def test_live_audio_locator_default(fake_llm: Callable[[list[Any]], FakeLLM]) -> None:
    q = raw_quote(
        price=raw_field(58, "src-A", "58 rupaye kilo", 0.6),
        price_unit=raw_field("kg", "src-A", "58 rupaye kilo", 0.6),
    )
    fake_llm([{"transcripts": [], "quotes": [q]}])
    reg = SourceRegistry()
    reg.add_file("note.ogg", "audio/ogg", b"OggS....")
    got = extract(reg, [], live_settings()).quotes[0]
    assert got.price.source is not None and got.price.source.locator == "heard in audio"
    assert got.price.needs_review


def test_live_failure_with_binary_sources_is_502(fake_llm: Callable[[list[Any]], FakeLLM]) -> None:
    fake_llm([LLMError("HTTP 503")])
    reg = SourceRegistry()
    reg.add_file("quote.png", "image/png", make_png("Rate 61/kg"))
    with pytest.raises(AIError) as exc:
        extract(reg, [], live_settings())
    assert exc.value.status_code == 502 and exc.value.code == "extraction_failed"


def test_prompt_parts_include_pdf_text_layer() -> None:
    reg = SourceRegistry()
    reg.add_file("offer.pdf", "application/pdf", make_pdf(["Rate 59/kg"]))
    parts = build_parts(reg.sources, ["hi"])
    assert any(p.mime == "application/pdf" for p in parts)
    assert any(p.text and "pdf_text_layer" in p.text for p in parts)
    assert "Expected languages: hi" in (parts[0].text or "")


def test_multi_file_upload_in_one_call(client: TestClient) -> None:
    r = client.post(
        "/api/extract",
        data={"pasted_text": "Rate 63/kg. Freight 2/kg", "hint_languages": "en,hi"},
        files=[
            ("files", ("offer.pdf", make_pdf(["Rate 59/kg"]), "application/pdf")),
            ("files[]", ("quote.png", make_png("Rate 61/kg"), "image/png")),
        ],
    )
    assert r.status_code == 200, r.text
    batch = ExtractedBatch.model_validate(r.json())
    # pasted text first, then "files[]" parts, then "files" parts
    assert [s.kind for s in batch.sources] == ["text", "image", "pdf"]
    assert sorted(q.price.value or 0 for q in batch.quotes) == [59, 63]


@pytest.mark.live
@pytest.mark.skipif(not REAL_GEMINI_KEY, reason="GEMINI_API_KEY not set")
def test_live_gemini_reads_png() -> None:
    reg = SourceRegistry()
    reg.add_file("quote.png", "image/png", make_png("Raju Traders: PP 61/kg, freight 2/kg"))
    batch = extract(reg, [], Settings(ai_mode="live", gemini_api_key=REAL_GEMINI_KEY))
    assert batch.quotes and batch.quotes[0].price.value == 61
