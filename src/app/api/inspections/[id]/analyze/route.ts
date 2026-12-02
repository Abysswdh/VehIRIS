import { NextResponse } from "next/server";
import { MAX_INSPECTION_PHOTOS, parseAiResult } from "@/lib/damage-analysis";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id: inspectionId } = await context.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(inspectionId)) {
    return NextResponse.json({ error: "Invalid inspection ID" }, { status: 400 });
  }

  const aiServiceUrl = process.env.AI_SERVICE_URL;
  if (!aiServiceUrl) {
    return NextResponse.json({ mode: "stub", inspectionId, findingsCount: 0 });
  }
  const token = process.env.AI_SERVICE_TOKEN;
  if (!token) {
    return NextResponse.json({ error: "AI service is not configured" }, { status: 503 });
  }

  const { data: inspection, error: inspectionErr } = await supabase
    .from("inspections")
    .select("id")
    .eq("id", inspectionId)
    .eq("inspector_id", user.id)
    .maybeSingle();
  if (inspectionErr) {
    return NextResponse.json({ error: "Could not load inspection" }, { status: 500 });
  }
  if (!inspection) {
    return NextResponse.json({ error: "Inspection not found" }, { status: 404 });
  }

  const { data: photos, error: photosErr } = await supabase
    .from("inspection_photos")
    .select("id, storage_path")
    .eq("inspection_id", inspectionId)
    .limit(MAX_INSPECTION_PHOTOS + 1);

  if (photosErr) {
    return NextResponse.json({ error: "Could not load inspection photos" }, { status: 500 });
  }
  if (!photos?.length || photos.length > MAX_INSPECTION_PHOTOS) {
    return NextResponse.json({ error: "Invalid number of inspection photos" }, { status: 400 });
  }

  try {
    const signedPhotos = await Promise.all(
      photos.map(async (p) => {
        if (!p.storage_path.startsWith(inspectionId + "/")) {
          throw new Error("Unexpected photo storage path");
        }
        const { data, error } = await supabase.storage
          .from("inspection-photos")
          .createSignedUrl(p.storage_path, 300);
        if (error || !data?.signedUrl) throw new Error("Could not sign photo");
        return { id: p.id, url: data.signedUrl };
      }),
    );

    const res = await fetch(`${aiServiceUrl.replace(/\/$/, "")}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ inspectionId, photos: signedPhotos }),
      signal: AbortSignal.timeout(45_000),
      cache: "no-store",
    });
    if (!res.ok) {
      return NextResponse.json({ error: "AI analysis failed" }, { status: 502 });
    }

    const result = parseAiResult(await res.json(), new Set(photos.map((p) => p.id)));
    if (result.detections.length) {
      const { error } = await supabase.from("damage_findings").insert(
        result.detections.map((d) => ({
          inspection_id: inspectionId,
          photo_id: d.photo_id,
          damage_type: d.damage_type,
          confidence: d.confidence,
          bbox: { ...d.bbox, mask: d.mask },
          review_status: "flagged",
        })),
      );
      if (error) {
        return NextResponse.json({ error: "Could not save AI findings" }, { status: 500 });
      }
    }

    return NextResponse.json({
      mode: "ai", inspectionId, findingsCount: result.detections.length, ...result,
    });
  } catch {
    return NextResponse.json({ error: "AI service unavailable or returned invalid data" }, { status: 502 });
  }
}
