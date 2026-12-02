export const MAX_INSPECTION_PHOTOS = 8;

export type MaskPoint = [number, number];
export type Mask = MaskPoint[][];

export interface Detection {
  photo_id: string;
  damage_type: "scratch" | "dent";
  confidence: number;
  bbox: { x: number; y: number; w: number; h: number };
  mask: Mask;
}

export interface AnalyzedPhoto {
  id: string;
  width: number;
  height: number;
}

export interface AiResult {
  photos: AnalyzedPhoto[];
  detections: Detection[];
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function parseAiResult(value: unknown, photoIds: Set<string>): AiResult {
  if (!record(value) || !Array.isArray(value.photos) || !Array.isArray(value.detections)) {
    throw new Error("Invalid AI response");
  }

  const sizes = new Map<string, AnalyzedPhoto>();
  for (const photo of value.photos) {
    if (!record(photo) || typeof photo.id !== "string" || !photoIds.has(photo.id)
      || sizes.has(photo.id) || !finite(photo.width) || !finite(photo.height)
      || !Number.isInteger(photo.width) || !Number.isInteger(photo.height)
      || photo.width < 1 || photo.height < 1 || photo.width * photo.height > 25_000_000) {
      throw new Error("Invalid analyzed photo");
    }
    sizes.set(photo.id, { id: photo.id, width: photo.width, height: photo.height });
  }

  if (sizes.size !== photoIds.size || value.detections.length > 30 * sizes.size) {
    throw new Error("Incomplete or oversized AI response");
  }

  const detections = value.detections.map((d): Detection => {
    if (!record(d) || typeof d.photo_id !== "string" || !sizes.has(d.photo_id)
      || (d.damage_type !== "scratch" && d.damage_type !== "dent")
      || !finite(d.confidence) || d.confidence <= 0.25 || d.confidence > 1
      || !record(d.bbox) || !Array.isArray(d.mask) || d.mask.length > 8) {
      throw new Error("Invalid detection");
    }
    const { x, y, w, h } = d.bbox;
    const photo = sizes.get(d.photo_id)!;
    if (!finite(x) || !finite(y) || !finite(w) || !finite(h)
      || x < 0 || y < 0 || w <= 0 || h <= 0
      || x + w > photo.width + 1e-3 || y + h > photo.height + 1e-3) {
      throw new Error("Invalid box");
    }
    const mask: Mask = d.mask.map((ring) => {
      if (!Array.isArray(ring) || ring.length < 3 || ring.length > 64) {
        throw new Error("Invalid mask ring");
      }
      return ring.map((point): MaskPoint => {
        if (!Array.isArray(point) || point.length !== 2
          || !point.every((v) => finite(v) && v >= 0 && v <= 1)) {
          throw new Error("Invalid mask point");
        }
        return [point[0], point[1]];
      });
    });
    return { photo_id: d.photo_id, damage_type: d.damage_type,
      confidence: d.confidence, bbox: { x, y, w, h }, mask };
  });
  return { photos: [...sizes.values()], detections };
}
