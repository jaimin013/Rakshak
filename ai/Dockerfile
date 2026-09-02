FROM python:3.12-slim

# Tesseract with the language packs the demo corpus needs: English, Hindi,
# Gujarati. Poppler rasterises PDF pages for the image path.
RUN apt-get update && apt-get install -y --no-install-recommends \
      tesseract-ocr tesseract-ocr-eng tesseract-ocr-hin tesseract-ocr-guj \
      poppler-utils \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /srv
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Surya is optional and large. Install it into the image with:
#   docker compose build --build-arg WITH_SURYA=1 ai
ARG WITH_SURYA=0
RUN if [ "$WITH_SURYA" = "1" ]; then pip install --no-cache-dir surya-ocr==0.6.13; fi

COPY main.py .
EXPOSE 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
