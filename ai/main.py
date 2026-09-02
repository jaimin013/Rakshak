"""
SAKSHYA OCR sidecar.

One endpoint, one job: bytes in, page text out. It holds no credentials, sees
no case metadata and cannot reach the database. That containment is deliberate
— OCR runs over hostile input (invariant 8), so it gets the smallest blast
radius the architecture allows.

Engine order: Surya (strong on Indic scripts, including handwriting) with
Tesseract as the fallback when Surya is unavailable or the model weights are
not present. `OCR_ENGINE` pins one explicitly for reproducible demos.
"""

from __future__ import annotations

import io
import logging
import os
from typing import Literal

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("sakshya.ocr")

ENGINE_PREFERENCE = os.getenv("OCR_ENGINE", "auto")
MAX_BYTES = int(os.getenv("OCR_MAX_BYTES", str(64 * 1024 * 1024)))

app = FastAPI(title="SAKSHYA OCR", version="0.1.0")


class Page(BaseModel):
    page_no: int
    content: str
    lang: str


class OcrResponse(BaseModel):
    engine: Literal["surya", "tesseract", "pdf-text"]
    pages: list[Page]


class Health(BaseModel):
    status: Literal["ok", "degraded"]
    engines: dict[str, bool]
    preference: str


def _surya_available() -> bool:
    try:
        import surya  # noqa: F401
        return True
    except Exception:
        return False


def _tesseract_available() -> bool:
    try:
        import pytesseract
        pytesseract.get_tesseract_version()
        return True
    except Exception:
        return False


@app.get("/health", response_model=Health)
def health() -> Health:
    engines = {"surya": _surya_available(), "tesseract": _tesseract_available()}
    return Health(
        status="ok" if any(engines.values()) else "degraded",
        engines=engines,
        preference=ENGINE_PREFERENCE,
    )


def _pages_from_pdf(data: bytes) -> list[Page] | None:
    """Embedded text layer, when the PDF has one. Faster and exact — no OCR guess."""
    try:
        import pypdf
    except Exception:
        return None
    try:
        reader = pypdf.PdfReader(io.BytesIO(data))
    except Exception:
        return None
    pages: list[Page] = []
    for i, page in enumerate(reader.pages, start=1):
        text = (page.extract_text() or "").strip()
        if text:
            pages.append(Page(page_no=i, content=text, lang="unknown"))
    return pages or None


def _images_from(data: bytes, content_type: str) -> list["object"]:
    from PIL import Image

    if content_type == "application/pdf":
        from pdf2image import convert_from_bytes
        return list(convert_from_bytes(data, dpi=200))
    return [Image.open(io.BytesIO(data)).convert("RGB")]


def _ocr_surya(images: list[object], languages: list[str]) -> list[Page]:
    from surya.recognition import RecognitionPredictor
    from surya.detection import DetectionPredictor

    recognition = RecognitionPredictor()
    detection = DetectionPredictor()
    results = recognition(images, [languages] * len(images), detection)

    pages: list[Page] = []
    for i, result in enumerate(results, start=1):
        text = "\n".join(line.text for line in result.text_lines)
        pages.append(Page(page_no=i, content=text, lang=",".join(languages)))
    return pages


def _ocr_tesseract(images: list[object], languages: list[str]) -> list[Page]:
    import pytesseract

    lang = "+".join(languages) or "eng"
    pages: list[Page] = []
    for i, image in enumerate(images, start=1):
        text = pytesseract.image_to_string(image, lang=lang)
        pages.append(Page(page_no=i, content=text.strip(), lang=lang))
    return pages


@app.post("/ocr", response_model=OcrResponse)
async def ocr(
    file: UploadFile = File(...),
    languages: str = Form("eng"),
) -> OcrResponse:
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="empty file")
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail=f"file exceeds {MAX_BYTES} bytes")

    content_type = file.content_type or "application/octet-stream"
    langs = [part.strip() for part in languages.split(",") if part.strip()] or ["eng"]

    if content_type == "application/pdf":
        embedded = _pages_from_pdf(data)
        if embedded:
            return OcrResponse(engine="pdf-text", pages=embedded)

    try:
        images = _images_from(data, content_type)
    except Exception as exc:
        raise HTTPException(status_code=415, detail=f"cannot rasterise: {exc}") from exc

    prefer_surya = ENGINE_PREFERENCE in ("auto", "surya") and _surya_available()
    if prefer_surya:
        try:
            return OcrResponse(engine="surya", pages=_ocr_surya(images, langs))
        except Exception as exc:
            log.warning("surya failed, falling back to tesseract: %s", exc)

    if ENGINE_PREFERENCE in ("auto", "tesseract") and _tesseract_available():
        return OcrResponse(engine="tesseract", pages=_ocr_tesseract(images, langs))

    raise HTTPException(status_code=503, detail="no OCR engine available")
