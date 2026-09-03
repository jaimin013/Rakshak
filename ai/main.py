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
from fastapi.responses import StreamingResponse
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


@app.post("/render")
async def render(
    file: UploadFile = File(...),
    page: int = Form(1),
    watermark: str = Form(""),
    width: int = Form(1400),
):
    """
    Renders one page as a watermarked image.

    This is what makes VIEW a different action from DOWNLOAD. A viewer receives
    a rasterised page carrying their own name and the time they opened it; only
    a download hands over the original bytes. If both returned the same file,
    counting views would measure nothing — every "view" would be a silent
    copy indistinguishable from any other.

    The watermark text is supplied by the caller and simply drawn. This service
    holds no credentials and knows nothing about who may see what; it renders
    what it is given, and the application decides whether to ask.
    """
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="empty file")
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail=f"file exceeds {MAX_BYTES} bytes")

    content_type = file.content_type or "application/octet-stream"

    try:
        images = _images_from(data, content_type)
    except Exception as exc:
        raise HTTPException(status_code=415, detail=f"cannot rasterise: {exc}") from exc

    if page < 1 or page > len(images):
        raise HTTPException(status_code=404, detail=f"page {page} of {len(images)}")

    image = images[page - 1]

    if image.width != width:
        ratio = width / image.width
        image = image.resize((width, int(image.height * ratio)))

    if watermark:
        image = _apply_watermark(image, watermark)

    buffer = io.BytesIO()
    image.convert("RGB").save(buffer, format="PNG", optimize=True)
    buffer.seek(0)

    return StreamingResponse(
        buffer,
        media_type="image/png",
        headers={"X-Page-Count": str(len(images))},
    )


def _apply_watermark(image, text: str):
    """
    A diagonal tiled watermark plus a footer line.

    Tiled rather than a single mark, because one mark in a corner is trivially
    cropped out of a screenshot. Drawn at low opacity so the document remains
    legible — an unreadable page would push people to download instead, which
    defeats the purpose of offering a view at all.
    """
    from PIL import Image, ImageDraw, ImageFont

    overlay = Image.new("RGBA", image.size, (255, 255, 255, 0))
    draw = ImageDraw.Draw(overlay)

    try:
        font = ImageFont.truetype(
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", max(18, image.width // 60)
        )
        small = ImageFont.truetype(
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", max(13, image.width // 95)
        )
    except Exception:
        font = ImageFont.load_default()
        small = font

    # Spaced by the mark's own measured width, not by a fraction of the page.
    # A fixed fraction lets long names overlap into each other, which renders
    # as a smear rather than as a legible attribution — and an illegible
    # watermark identifies nobody.
    try:
        box = draw.textbbox((0, 0), text, font=font)
        text_w, text_h = box[2] - box[0], box[3] - box[1]
    except Exception:
        text_w, text_h = image.width // 2, 40

    step_x = text_w + max(120, image.width // 12)
    step_y = text_h + max(150, image.height // 9)

    for x in range(-step_x, image.width + step_x, step_x):
        for y in range(-step_y, image.height + step_y, step_y):
            draw.text((x, y), text, font=font, fill=(90, 90, 120, 42))

    tile = overlay.rotate(30, resample=Image.BICUBIC, expand=False)

    footer = Image.new("RGBA", image.size, (255, 255, 255, 0))
    fdraw = ImageDraw.Draw(footer)
    bar_height = max(30, image.height // 45)
    fdraw.rectangle(
        [(0, image.height - bar_height), (image.width, image.height)],
        fill=(20, 24, 40, 200),
    )
    fdraw.text(
        (14, image.height - bar_height + bar_height // 5),
        text,
        font=small,
        fill=(255, 255, 255, 235),
    )

    return Image.alpha_composite(
        Image.alpha_composite(image.convert("RGBA"), tile), footer
    )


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
