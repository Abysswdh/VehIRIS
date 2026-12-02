import { createClient } from "@/lib/supabase/server";
import type { Inspection, InspectionStatus, InspectionType } from "@/lib/mock-data";
import type { Mask } from "@/lib/damage-analysis";

export interface InspectionRecord extends Inspection {
  dbId: string;
}

export interface DashboardData {
  stats: {
    totalVehicles: number;
    vehiclesThisMonth: number;
    inspectionsToday: number;
    pendingReviews: number;
    damageDetected: number;
    affectedVehicles: number;
    reportsGenerated: number;
    reportsThisWeek: number;
  };
  activity: {
    week: { key: "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun"; value: number }[];
    month: { key: "w1" | "w2" | "w3" | "w4"; value: number }[];
  };
  damageBreakdown: {
    scratch: number;
    dent: number;
  };
  recentInspections: InspectionRecord[];
}

export interface HistoryData {
  inspections: InspectionRecord[];
  totals: {
    total: number;
    completed: number;
    pending: number;
    damage: number;
  };
}

interface RawInspectionRow {
  id: string;
  code: string;
  inspected_at: string;
  type: InspectionType;
  status: InspectionStatus;
  vehicles: { model: string; plate: string } | { model: string; plate: string }[] | null;
  damage_findings: { id: string; damage_type: string; review_status: string }[] | null;
}

/** Formats a Postgres timestamptz ISO string into local "YYYY-MM-DDTHH:MM" (Asia/Jakarta, UTC+7). */
function toLocalIso(timestamptz: string): string {
  const d = new Date(timestamptz);
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

function mapInspection(row: RawInspectionRow): InspectionRecord {
  const vehicleObj = Array.isArray(row.vehicles) ? row.vehicles[0] : row.vehicles;
  const activeFindings = (row.damage_findings ?? []).filter((f) => f.review_status !== "dismissed");
  return {
    dbId: row.id,
    id: row.code,
    vehicle: vehicleObj?.model ?? "Unknown Vehicle",
    plate: vehicleObj?.plate ?? "-",
    date: toLocalIso(row.inspected_at),
    type: row.type,
    findings: activeFindings.length,
    status: row.status,
  };
}

export interface VehicleRecord {
  id: string;
  model: string;
  plate: string;
}

export interface VehicleWithStats extends VehicleRecord {
  inspectionCount: number;
  lastInspectionCode: string | null;
  lastInspectedAt: string | null;
}

export async function getVehicles(): Promise<VehicleRecord[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("vehicles")
    .select("id, model, plate")
    .order("model", { ascending: true });

  if (error || !data) return [];
  return data;
}

export async function getVehiclesWithStats(): Promise<VehicleWithStats[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("vehicles")
    .select("id, model, plate, inspections(code, inspected_at)")
    .order("created_at", { ascending: false });

  if (error || !data) return [];
  type RawRow = {
    id: string;
    model: string;
    plate: string;
    inspections: { code: string; inspected_at: string }[] | null;
  };
  return (data as unknown as RawRow[]).map((v) => {
    const sorted = [...(v.inspections ?? [])].sort((a, b) => b.inspected_at.localeCompare(a.inspected_at));
    return {
      id: v.id,
      model: v.model,
      plate: v.plate,
      inspectionCount: sorted.length,
      lastInspectionCode: sorted[0]?.code ?? null,
      lastInspectedAt: sorted[0] ? toLocalIso(sorted[0].inspected_at) : null,
    };
  });
}

export type ReviewStatus = "flagged" | "confirmed" | "dismissed";

export interface DetailFinding {
  id: string;
  photoId: string | null;
  damageType: "scratch" | "dent" | "other";
  confidence: number | null;
  bbox: { x: number; y: number; w: number; h: number } | null;
  mask: Mask;
  reviewStatus: ReviewStatus;
}

export interface InspectionDetail {
  dbId: string;
  code: string;
  vehicle: string;
  plate: string;
  date: string;
  type: InspectionType;
  status: InspectionStatus;
  inspectorName: string | null;
  photos: { id: string; name: string; url: string; storagePath: string }[];
  findings: DetailFinding[];
}

interface RawDetailRow {
  id: string;
  code: string;
  inspected_at: string;
  type: InspectionType;
  status: InspectionStatus;
  vehicles: { model: string; plate: string } | null;
  profiles: { full_name: string } | null;
  inspection_photos: { id: string; storage_path: string; original_name: string; uploaded_at: string }[] | null;
  damage_findings:
    | {
        id: string;
        photo_id: string | null;
        damage_type: DetailFinding["damageType"];
        confidence: number | null;
        bbox: { x?: unknown; y?: unknown; w?: unknown; h?: unknown; mask?: unknown } | null;
        review_status: ReviewStatus;
      }[]
    | null;
}

export async function getInspectionDetail(code: string): Promise<InspectionDetail | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("inspections")
    .select(
      "id, code, inspected_at, type, status, vehicles(model, plate), profiles(full_name), " +
        "inspection_photos(id, storage_path, original_name, uploaded_at), " +
        "damage_findings(id, photo_id, damage_type, confidence, bbox, review_status)",
    )
    .eq("code", code)
    .maybeSingle();

  if (error || !data) return null;
  const row = data as unknown as RawDetailRow;

  const photoRows = [...(row.inspection_photos ?? [])].sort((a, b) => a.uploaded_at.localeCompare(b.uploaded_at));
  const urlByPath = new Map<string, string>();
  if (photoRows.length) {
    const { data: signed } = await supabase.storage
      .from("inspection-photos")
      .createSignedUrls(photoRows.map((p) => p.storage_path), 3600);
    for (const s of signed ?? []) {
      if (s.path && s.signedUrl) urlByPath.set(s.path, s.signedUrl);
    }
  }

  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

  return {
    dbId: row.id,
    code: row.code,
    vehicle: row.vehicles?.model ?? "Unknown Vehicle",
    plate: row.vehicles?.plate ?? "-",
    date: toLocalIso(row.inspected_at),
    type: row.type,
    status: row.status,
    inspectorName: row.profiles?.full_name ?? null,
    photos: photoRows
      .filter((p) => urlByPath.has(p.storage_path))
      .map((p) => ({
        id: p.id,
        name: p.original_name,
        url: urlByPath.get(p.storage_path)!,
        storagePath: p.storage_path,
      })),
    findings: (row.damage_findings ?? [])
      .map((f) => {
        const b = f.bbox;
        const x = num(b?.x), y = num(b?.y), w = num(b?.w), h = num(b?.h);
        return {
          id: f.id,
          photoId: f.photo_id,
          damageType: f.damage_type,
          confidence: f.confidence,
          bbox: x !== null && y !== null && w !== null && h !== null ? { x, y, w, h } : null,
          mask: Array.isArray(b?.mask) ? (b.mask as Mask) : [],
          reviewStatus: f.review_status,
        };
      })
      .sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0)),
  };
}

export async function getInspections(): Promise<InspectionRecord[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("inspections")
    .select("id, code, inspected_at, type, status, vehicles(model, plate), damage_findings(id, damage_type, review_status)")
    .order("inspected_at", { ascending: false });

  if (error || !data) return [];
  return (data as unknown as RawInspectionRow[]).map(mapInspection);
}

export async function getHistoryData(): Promise<HistoryData> {
  const inspections = await getInspections();
  const total = inspections.length;
  const completed = inspections.filter((i) => i.status === "completed").length;
  const pending = inspections.filter((i) => i.status === "pending").length;
  const damage = inspections.filter((i) => i.findings > 0).length;

  return {
    inspections,
    totals: { total, completed, pending, damage },
  };
}

export async function getDashboardData(): Promise<DashboardData> {
  const supabase = await createClient();

  const [vehiclesRes, inspectionsRes, findingsRes] = await Promise.all([
    supabase.from("vehicles").select("id, created_at"),
    supabase
      .from("inspections")
      .select("id, code, vehicle_id, inspected_at, type, status, vehicles(model, plate), damage_findings(id, damage_type, review_status)")
      .order("inspected_at", { ascending: false }),
    supabase
      .from("damage_findings")
      .select("inspection_id, damage_type, review_status")
      .neq("review_status", "dismissed"),
  ]);

  const vehicleRows = vehiclesRes.data ?? [];
  const rows = (inspectionsRes.data ?? []) as unknown as (RawInspectionRow & { vehicle_id: string })[];
  const inspections = rows.map(mapInspection);
  const findings = findingsRes.data ?? [];

  const nowIso = toLocalIso(new Date().toISOString());
  const todayPrefix = nowIso.slice(0, 10);
  const monthPrefix = nowIso.slice(0, 7);
  const weekAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;

  const vehiclesThisMonth = vehicleRows.filter((v) => toLocalIso(v.created_at).startsWith(monthPrefix)).length;
  const inspectionsToday = inspections.filter((i) => i.date.startsWith(todayPrefix)).length;
  const pendingReviews = inspections.filter((i) => i.status === "pending").length;
  const reportsGenerated = inspections.filter((i) => i.status === "completed").length;
  const reportsThisWeek = rows.filter(
    (r) => r.status === "completed" && new Date(r.inspected_at).getTime() >= weekAgoMs,
  ).length;

  const vehicleByInspection = new Map(rows.map((r) => [r.id, r.vehicle_id]));
  const affectedVehicles = new Set(
    findings.map((f) => vehicleByInspection.get(f.inspection_id)).filter(Boolean),
  ).size;

  // Weekly activity (mon..sun) over the 7-day window ending at the latest inspection date (or today).
  const dayKeys = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
  const weekOrder = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
  const weekCounts = Object.fromEntries(weekOrder.map((k) => [k, 0])) as Record<(typeof weekOrder)[number], number>;

  const anchorMs = rows.length > 0 ? Math.max(Date.now(), new Date(rows[0].inspected_at).getTime()) : Date.now();
  const latestMs = rows.length > 0 ? new Date(rows[0].inspected_at).getTime() : anchorMs;
  const weekWindowEnd = latestMs;
  const dayMs = 24 * 60 * 60 * 1000;

  const monthBuckets = [0, 0, 0, 0];

  for (const r of rows) {
    const t = new Date(r.inspected_at).getTime();
    const diffDays = (weekWindowEnd - t) / dayMs;
    if (diffDays >= 0 && diffDays < 7) {
      const localDate = toLocalIso(r.inspected_at).slice(0, 10);
      const dayIdx = new Date(`${localDate}T12:00:00Z`).getUTCDay();
      weekCounts[dayKeys[dayIdx]] += 1;
    }
    if (diffDays >= 0 && diffDays < 28) {
      // w4 is most recent 7 days, w1 is oldest 7 days
      const bucket = 3 - Math.floor(diffDays / 7);
      monthBuckets[bucket] += 1;
    }
  }

  const scratchCount = findings.filter((f) => f.damage_type === "scratch").length;
  const dentCount = findings.filter((f) => f.damage_type === "dent").length;
  const breakdownTotal = scratchCount + dentCount;
  const scratchPct = breakdownTotal > 0 ? Math.round((scratchCount / breakdownTotal) * 100) : 0;
  const dentPct = breakdownTotal > 0 ? 100 - scratchPct : 0;

  return {
    stats: {
      totalVehicles: vehicleRows.length,
      vehiclesThisMonth,
      inspectionsToday,
      pendingReviews,
      damageDetected: findings.length,
      affectedVehicles,
      reportsGenerated,
      reportsThisWeek,
    },
    activity: {
      week: weekOrder.map((key) => ({ key, value: weekCounts[key] })),
      month: (["w1", "w2", "w3", "w4"] as const).map((key, idx) => ({ key, value: monthBuckets[idx] })),
    },
    damageBreakdown: {
      scratch: scratchPct,
      dent: dentPct,
    },
    recentInspections: inspections.slice(0, 5),
  };
}
