from fastapi import FastAPI, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from pathlib import Path
import time

app = FastAPI()

# allow requests from Expo / mobile devices
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOAD_DIR = Path("uploads")
UPLOAD_DIR.mkdir(exist_ok=True)

@app.post("/upload")
async def upload_csv(file: UploadFile = File(...)):
    # basic validation
    if file.content_type not in ("text/comma-separated-values", "application/octet-stream"):
        return {"ok": False, "error": f"Unsupported type {file.content_type}"}

    # save file
    suffix = Path(file.filename or "imu.csv").suffix or ".csv"
    out = UPLOAD_DIR / f"{int(time.time()*1000)}{suffix}"
    out = UPLOAD_DIR / "newest.csv"

    with out.open("wb") as f:
        while chunk := await file.read(1024 * 1024):
            f.write(chunk)

    return {
        "ok": True,
        "filename": out.name,
        "size_bytes": out.stat().st_size,
    }

@app.get("/")
def root():
    return {"status": "ready", "endpoint": "POST /upload"}