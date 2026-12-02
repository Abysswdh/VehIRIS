import os
import secrets
from contextlib import asynccontextmanager
from io import BytesIO
from pathlib import Path
from threading import Lock
from typing import Annotated
from uuid import UUID

import cv2
import httpx
import numpy as np
from fastapi import FastAPI, Header, HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError
from pydantic import BaseModel, Field, HttpUrl
from ultralytics import YOLO

CLASSES = {0: "scratch", 1: "dent"}
MAX_BYTES = 10 * 1024 * 1024
MAX_PIXELS = 25_000_000
MAX_MASK_SIDE = 1600
MAX_PHOTOS = 8
MAX_DETECTIONS = 30
SIGNED_PATH = "/storage/v1/object/sign/inspection-photos/"
model_lock = Lock()


class Photo(BaseModel):
    id: UUID
    url: HttpUrl


class Inspection(BaseModel):
    inspectionId: UUID
    photos: list[Photo] = Field(min_length=1, max_length=MAX_PHOTOS)


@asynccontextmanager
async def lifespan(app: FastAPI):
    token = os.environ.get("AI_SERVICE_TOKEN", "")
    if not token:
        raise RuntimeError("Set AI_SERVICE_TOKEN before starting the service.")
    origin = httpx.URL(os.environ["SUPABASE_URL"])
    if origin.scheme not in ("http", "https") or not origin.host or origin.userinfo:
        raise RuntimeError("Set SUPABASE_URL to the project's HTTP(S) origin.")
    weight = Path(os.environ.get("MODEL_PATH", "models/vehiris_yolo11s_seg.pt"))
    if not weight.is_file():
        raise RuntimeError("Set MODEL_PATH to the trained VehIRIS checkpoint.")
    model = YOLO(str(weight))
    if model.task != "segment" or model.names != CLASSES:
        raise RuntimeError("Expected the VehIRIS scratch/dent segmentation checkpoint.")
    app.state.model = model
    app.state.device = os.environ.get("MODEL_DEVICE", "cpu")
    app.state.token = token
    app.state.origin = (origin.scheme, origin.host, origin.port)
    yield


app = FastAPI(title="VehIRIS inference", lifespan=lifespan)


@app.get("/health")
def health():
    return {"status": "ready"}


def read_photo(client: httpx.Client, photo: Photo) -> Image.Image:
    url = httpx.URL(str(photo.url))
    if (url.scheme, url.host, url.port) != app.state.origin or url.userinfo:
        raise HTTPException(400, "Unexpected photo origin")
    if not url.path.startswith(SIGNED_PATH) or not url.params.get("token"):
        raise HTTPException(400, "Expected a signed inspection photo URL")

    try:
        with client.stream("GET", url) as response:
            response.raise_for_status()
            data = bytearray()
            for chunk in response.iter_bytes(chunk_size=64 * 1024):
                data.extend(chunk)
                if len(data) > MAX_BYTES:
                    raise HTTPException(413, "Photo exceeds 10 MiB")
    except httpx.HTTPError:
        raise HTTPException(502, "Could not read the inspection photo") from None

    try:
        with Image.open(BytesIO(data)) as image:
            if image.format not in {"JPEG", "PNG"}:
                raise HTTPException(415, "Expected a JPEG or PNG photo")
            if image.width * image.height > MAX_PIXELS:
                raise HTTPException(413, "Photo exceeds 25 megapixels")
            return ImageOps.exif_transpose(image).convert("RGB")
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise HTTPException(422, "Invalid photo") from None


def mask_rings(mask: np.ndarray, width: int, height: int) -> list[list[list[float]]]:
    contours, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
    rings = []
    for contour in sorted(contours, key=cv2.contourArea, reverse=True)[:8]:
        points = cv2.approxPolyDP(contour, 0.001 * cv2.arcLength(contour, True), True).reshape(-1, 2)
        if len(points) < 3:
            continue
        if len(points) > 64:
            points = points[np.linspace(0, len(points), 64, endpoint=False, dtype=int)]
        rings.append([[round(float(x) / width, 6), round(float(y) / height, 6)] for x, y in points])
    return rings


def infer(image: Image.Image, photo_id: str) -> list[dict]:
    width, height = image.size
    if max(width, height) > MAX_MASK_SIDE:
        image = image.copy()
        image.thumbnail((MAX_MASK_SIDE, MAX_MASK_SIDE), Image.Resampling.BILINEAR)
    iw, ih = image.size
    result = app.state.model.predict(
        source=image, imgsz=800, conf=0.05, iou=0.7, max_det=300,
        retina_masks=True, agnostic_nms=False, device=app.state.device, verbose=False,
    )[0]
    if result.boxes is None or len(result.boxes) == 0 or result.masks is None:
        return []
    scores = result.boxes.conf.cpu().numpy()
    keep = np.flatnonzero(scores > 0.25)
    keep = keep[np.argsort(-scores[keep], kind="stable")][:MAX_DETECTIONS]
    if not len(keep):
        return []
    masks = result.masks.data[keep.tolist()].cpu().numpy()
    if masks.shape[1:] != (ih, iw):
        raise RuntimeError("Model mask resolution does not match the photo.")
    boxes = result.boxes.xyxy.cpu().numpy()[keep]
    ids = result.boxes.cls.cpu().numpy().astype(int)[keep]

    detections = []
    for cls, score, (x1, y1, x2, y2), mask in zip(ids, scores[keep], boxes, masks):
        if cls not in CLASSES:
            continue
        x1, x2 = [float(np.clip(x, 0, iw)) * width / iw for x in (x1, x2)]
        y1, y2 = [float(np.clip(y, 0, ih)) * height / ih for y in (y1, y2)]
        if x2 <= x1 or y2 <= y1:
            continue
        detections.append({
            "photo_id": photo_id,
            "damage_type": CLASSES[cls],
            "confidence": float(score),
            "bbox": {"x": x1, "y": y1, "w": x2 - x1, "h": y2 - y1},
            "mask": mask_rings(mask, iw, ih),
        })
    return detections


@app.post("/analyze")
def analyze(inspection: Inspection, authorization: Annotated[str | None, Header()] = None):
    if not secrets.compare_digest(
        (authorization or "").encode(), f"Bearer {app.state.token}".encode()
    ):
        raise HTTPException(401, "Unauthorized")
    if len({p.id for p in inspection.photos}) != len(inspection.photos):
        raise HTTPException(422, "Duplicate photo IDs")
    if not model_lock.acquire(blocking=False):
        raise HTTPException(503, "Analysis is busy; try again later")
    try:
        photos, detections = [], []
        with httpx.Client(timeout=httpx.Timeout(10, connect=5), follow_redirects=False, trust_env=False) as client:
            for photo in inspection.photos:
                image = read_photo(client, photo)
                photo_id = str(photo.id)
                photos.append({"id": photo_id, "width": image.width, "height": image.height})
                detections.extend(infer(image, photo_id))
        return {"photos": photos, "detections": detections}
    finally:
        model_lock.release()
