"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type PointerEvent } from "react";
import clsx from "clsx";
import { ArrowLeft, Check, CheckCircle2, Eye, EyeOff, FileDown, Loader2, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pill, StatusPill, useTypeLabel } from "@/components/ui/Badges";
import { toast } from "@/components/ui/Toaster";
import { useUserProfile } from "@/components/providers/ProfileProvider";
import { fmt, useI18n } from "@/lib/i18n";
import { formatShortDate } from "@/lib/mock-data";
import { createClient } from "@/lib/supabase/client";
import type { DetailFinding, InspectionDetail, ReviewStatus } from "@/lib/supabase/queries";
import type { Mask, MaskPoint } from "@/lib/damage-analysis";

const COLORS: Record<DetailFinding["damageType"], string> = {
  scratch: "#f97316",
  dent: "#10b981",
  other: "#64748b",
};

export function InspectionDetailView({ data }: { data: InspectionDetail }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const { profile } = useUserProfile();
  const typeLabel = useTypeLabel();
  const [findings, setFindings] = useState(data.findings);
  const [status, setStatus] = useState(data.status);
  const [busy, setBusy] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [showOverlay, setShowOverlay] = useState(true);
  const [drawPhotoId, setDrawPhotoId] = useState<string | null>(null);
  const [drawType, setDrawType] = useState<"scratch" | "dent">("scratch");
  const [pendingMark, setPendingMark] = useState<{
    photoId: string;
    bbox: { x: number; y: number; w: number; h: number };
    mask: Mask;
  } | null>(null);

  const locked = status === "completed";
  const pending = findings.filter((f) => f.reviewStatus === "flagged").length;
  const confirmed = findings.filter((f) => f.reviewStatus === "confirmed");
  const confirmedScratches = confirmed.filter((f) => f.damageType === "scratch").length;
  const confirmedDents = confirmed.filter((f) => f.damageType === "dent").length;
  const photoNameById = new Map(data.photos.map((p) => [p.id, p.name]));
  const damageLabel = (type: DetailFinding["damageType"]) =>
    type === "scratch" ? t.dashboard.scratch : type === "dent" ? t.dashboard.dent : t.detail.other;

  const review = async (id: string, next: ReviewStatus) => {
    setBusy(id);
    const { error } = await createClient()
      .from("damage_findings")
      .update({ review_status: next, reviewed_by: profile.id, reviewed_at: new Date().toISOString() })
      .eq("id", id);
    setBusy(null);
    if (error) return toast(error.message, "error");
    setFindings((prev) => prev.map((f) => (f.id === id ? { ...f, reviewStatus: next } : f)));
  };

  const changeDamageType = async (id: string, nextType: "scratch" | "dent") => {
    setBusy(id);
    const { error } = await createClient()
      .from("damage_findings")
      .update({ damage_type: nextType })
      .eq("id", id);
    setBusy(null);
    if (error) return toast(error.message, "error");
    setFindings((prev) => prev.map((f) => (f.id === id ? { ...f, damageType: nextType } : f)));
  };

  const savePendingMark = async () => {
    if (!pendingMark) return;
    const { photoId, bbox, mask } = pendingMark;
    setBusy("add-manual");
    const { data: created, error } = await createClient()
      .from("damage_findings")
      .insert({
        inspection_id: data.dbId,
        photo_id: photoId,
        damage_type: drawType,
        confidence: null,
        bbox: { ...bbox, mask },
        review_status: "confirmed",
        reviewed_by: profile.id,
        reviewed_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    setBusy(null);
    if (error || !created) {
      toast(error?.message ?? "Could not add finding", "error");
      return;
    }
    const next: DetailFinding = {
      id: created.id,
      photoId,
      damageType: drawType,
      confidence: null,
      bbox,
      mask,
      reviewStatus: "confirmed",
    };
    setFindings((prev) => [...prev, next]);
    setActiveId(created.id);
    setPendingMark(null);
    setDrawPhotoId(null);
    toast(t.detail.manualAdded);
    router.refresh();
  };

  const deleteManualFinding = async (id: string) => {
    setBusy(id);
    const { error } = await createClient().from("damage_findings").delete().eq("id", id);
    setBusy(null);
    if (error) return toast(error.message, "error");
    setFindings((prev) => prev.filter((f) => f.id !== id));
    setActiveId((prev) => (prev === id ? null : prev));
    toast(t.detail.manualRemoved);
    router.refresh();
  };

  const exportPdf = () => {
    const prevTitle = document.title;
    const safePlate = data.plate.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "");
    const datePart = data.date.slice(0, 10);
    document.title = `VehIRIS_${data.code}_${safePlate}_${datePart}`;
    const restore = () => {
      document.title = prevTitle;
      window.removeEventListener("afterprint", restore);
    };
    window.addEventListener("afterprint", restore);
    window.print();
  };

  const complete = async () => {
    if (pending > 0) return toast(t.detail.reviewFirst, "error");
    setBusy("complete");
    const { error } = await createClient().from("inspections").update({ status: "completed" }).eq("id", data.dbId);
    setBusy(null);
    if (error) return toast(error.message, "error");
    setStatus("completed");
    toast(t.detail.completedToast);
    router.refresh();
  };

  const removeInspection = async () => {
    if (locked || !window.confirm(t.detail.deleteConfirm)) return;
    setBusy("delete");
    const supabase = createClient();
    const paths = data.photos.map((p) => p.storagePath).filter(Boolean);
    if (paths.length) {
      await supabase.storage.from("inspection-photos").remove(paths);
    }
    const { error } = await supabase.from("inspections").delete().eq("id", data.dbId);
    setBusy(null);
    if (error) return toast(error.message, "error");
    toast(t.detail.deletedToast);
    router.push("/inspections");
    router.refresh();
  };

  const findingList = (items: DetailFinding[]) => (
    <ul className="mt-3 divide-y divide-line">
      {items.map((f, idx) => {
        const isActive = activeId === f.id;
        return (
          <li
            key={f.id}
            onMouseEnter={() => setActiveId(f.id)}
            onMouseLeave={() => setActiveId((prev) => (prev === f.id ? null : prev))}
            onClick={() => setActiveId((prev) => (prev === f.id ? null : f.id))}
            className={clsx(
              "flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg px-2 py-2.5 text-sm transition-colors",
              isActive && "bg-slate-50",
              f.reviewStatus === "dismissed" && "opacity-60",
            )}
          >
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white"
                style={{ background: COLORS[f.damageType] }}
              >
                {idx + 1}
              </span>
              {!locked && (f.damageType === "scratch" || f.damageType === "dent") ? (
                <button
                  type="button"
                  disabled={busy === f.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    changeDamageType(f.id, f.damageType === "scratch" ? "dent" : "scratch");
                  }}
                  title="Switch Scratch / Dent"
                  className="rounded-md border border-line bg-white px-2 py-0.5 text-xs font-semibold text-slate-800 transition hover:border-slate-300 hover:bg-slate-50"
                >
                  {damageLabel(f.damageType)}
                </button>
              ) : (
                <span className="font-semibold text-slate-800">{damageLabel(f.damageType)}</span>
              )}
              {f.confidence !== null ? (
                <span className="text-xs font-medium text-slate-500 tabular-nums">{Math.round(f.confidence * 100)}%</span>
              ) : (
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">{t.detail.manual}</span>
              )}
              {locked && (
                <Pill tone={f.reviewStatus === "confirmed" ? "red" : f.reviewStatus === "dismissed" ? "slate" : "amber"}>
                  {t.detail[f.reviewStatus]}
                </Pill>
              )}
            </div>

            {!locked && (
              <div className="flex shrink-0 items-center gap-1.5 print:hidden" onClick={(e) => e.stopPropagation()}>
                {f.confidence === null ? (
                  <button
                    type="button"
                    disabled={busy === f.id}
                    onClick={() => deleteManualFinding(f.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:bg-brand-50 hover:text-brand-600"
                  >
                    <Trash2 className="size-3.5" /> {t.detail.deleteBtn}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={busy === f.id}
                      onClick={() => review(f.id, f.reviewStatus === "confirmed" ? "flagged" : "confirmed")}
                      className={clsx(
                        "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition",
                        f.reviewStatus === "confirmed"
                          ? "bg-emerald-600 text-white shadow-sm"
                          : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100",
                      )}
                    >
                      <Check className="size-3.5" /> {t.detail.confirm}
                    </button>
                    <button
                      type="button"
                      disabled={busy === f.id}
                      onClick={() => review(f.id, f.reviewStatus === "dismissed" ? "flagged" : "dismissed")}
                      className={clsx(
                        "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition",
                        f.reviewStatus === "dismissed"
                          ? "bg-slate-700 text-white shadow-sm"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200",
                      )}
                    >
                      <X className="size-3.5" /> {t.detail.dismiss}
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Print-only status badge when not locked */}
            {!locked && (
              <span className="hidden print:inline-flex">
                <Pill tone={f.reviewStatus === "confirmed" ? "red" : f.reviewStatus === "dismissed" ? "slate" : "amber"}>
                  {t.detail[f.reviewStatus]}
                </Pill>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );

  const unlinked = findings.filter((f) => !f.photoId || !data.photos.some((p) => p.id === f.photoId));

  return (
    <>
      <Link href="/inspections" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-brand-600 print:hidden">
        <ArrowLeft className="size-4" /> {t.detail.back}
      </Link>

      {/* Print-only branded VehIRIS report header & metadata */}
      <div className="hidden print:block">
        <div className="overflow-hidden rounded-2xl border border-ink-900">
          <div className="h-1.5 bg-brand-600" />
          <div className="flex items-center justify-between gap-6 bg-ink-900 px-6 py-5 text-white">
            <div>
              {/* Plain <img> (eager) so the logo loads before print even inside hidden print:block */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/logo-mark-white.png" alt="VehIRIS" className="h-8 w-auto" />
              <p className="mt-1.5 text-xs font-medium text-slate-300">
                {t.common.fullTagline}
              </p>
              <p className="mt-0.5 text-xs text-slate-400">{profile.company}</p>
            </div>
            <div className="text-right">
              <p className="text-xs font-semibold text-brand-400">
                {t.detail.pdfEyebrow}
              </p>
              <p className="mt-1 text-2xl font-extrabold tracking-tight text-white">{data.code}</p>
              <div className="mt-1.5 flex items-center justify-end gap-2">
                <StatusPill status={status} />
                <span className="text-[11px] text-slate-400">
                  {formatShortDate(data.date, locale)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Vehicle & Inspection metadata cards */}
        <div className="mt-4 grid grid-cols-2 gap-4">
          <div className="rounded-xl border border-line border-l-4 border-l-brand-600 bg-white p-4">
            <p className="text-xs font-bold text-brand-600">
              {t.detail.pdfVehicleInfo}
            </p>
            <dl className="mt-2.5 space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">{t.detail.pdfModel}</dt>
                <dd className="font-bold text-slate-900">{data.vehicle}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">{t.detail.pdfPlate}</dt>
                <dd className="font-mono font-bold text-slate-900">{data.plate}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">{t.history.colType}</dt>
                <dd className="font-semibold text-slate-800">{typeLabel(data.type)}</dd>
              </div>
            </dl>
          </div>

          <div className="rounded-xl border border-line border-l-4 border-l-ink-900 bg-white p-4">
            <p className="text-xs font-bold text-slate-700">
              {t.detail.pdfInspectionInfo}
            </p>
            <dl className="mt-2.5 space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">{t.common.inspector}</dt>
                <dd className="font-bold text-slate-900">{data.inspectorName ?? profile.fullName}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">{t.detail.pdfCompany}</dt>
                <dd className="font-semibold text-slate-800">{profile.company}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">{t.detail.pdfPhotosAnalyzed}</dt>
                <dd className="font-semibold text-slate-800">{data.photos.length}</dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Print KPI strip */}
        <div className="mt-4 grid grid-cols-4 gap-3">
          {[
            [t.detail.confirmedDamage, String(confirmed.length), confirmed.length > 0 ? "text-brand-600" : "text-emerald-600"],
            [t.dashboard.scratch, String(confirmedScratches), "text-orange-600"],
            [t.dashboard.dent, String(confirmedDents), "text-emerald-600"],
            [t.detail.reviewed, fmt(t.detail.reviewedOf, { n: findings.length - pending, total: findings.length }), "text-slate-900"],
          ].map(([label, val, tone]) => (
            <div key={label} className="rounded-xl border border-line bg-slate-50 px-3.5 py-2.5">
              <p className="text-xs font-medium text-slate-500">{label}</p>
              <p className={clsx("mt-0.5 text-lg font-extrabold tabular-nums", tone)}>{val}</p>
            </div>
          ))}
        </div>

        {/* Structured Findings Summary Table */}
        <div className="mt-4 break-inside-avoid rounded-xl border border-line bg-white p-4">
          <p className="text-sm font-bold text-slate-900">
            {t.detail.pdfFindingsSummary}
          </p>
          {findings.length === 0 ? (
            <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
              {t.detail.pdfNoConfirmed}
            </p>
          ) : (
            <table className="mt-2.5 w-full text-xs">
              <thead>
                <tr className="border-b border-line bg-slate-50 text-left text-xs font-semibold text-slate-600">
                  <th className="px-2.5 py-2">#</th>
                  <th className="px-2.5 py-2">{t.detail.pdfPhoto}</th>
                  <th className="px-2.5 py-2">{t.detail.pdfDamageType}</th>
                  <th className="px-2.5 py-2">{t.detail.pdfConfidence}</th>
                  <th className="px-2.5 py-2 text-right">{t.detail.pdfDecision}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {findings.map((f, idx) => (
                  <tr key={f.id} className={clsx(f.reviewStatus === "dismissed" && "opacity-50")}>
                    <td className="px-2.5 py-2 font-semibold text-slate-500">{idx + 1}</td>
                    <td className="px-2.5 py-2 font-medium text-slate-700">
                      {(f.photoId && photoNameById.get(f.photoId)) ?? "-"}
                    </td>
                    <td className="px-2.5 py-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                        <span className="size-2 rounded-[2px]" style={{ background: COLORS[f.damageType] }} />
                        {damageLabel(f.damageType)}
                      </span>
                    </td>
                    <td className="px-2.5 py-2 tabular-nums text-slate-600">
                      {f.confidence !== null ? `${Math.round(f.confidence * 100)}%` : t.detail.manual}
                    </td>
                    <td className="px-2.5 py-2 text-right">
                      <Pill tone={f.reviewStatus === "confirmed" ? "red" : f.reviewStatus === "dismissed" ? "slate" : "amber"}>
                        {t.detail[f.reviewStatus]}
                      </Pill>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <h2 className="mt-5 text-sm font-bold text-slate-900">
          {t.detail.pdfEvidenceTitle}
        </h2>
      </div>

      {/* On-screen header & summary (hidden when printing) */}
      <div className="print:hidden">
        <PageHeader
          title={data.code}
          subtitle={`${data.vehicle} • ${data.plate}`}
          action={
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={exportPdf} className="btn-outline h-11 px-5">
                <FileDown className="size-4" /> {t.detail.exportPdf}
              </button>
              {!locked && (
                <>
                  <button
                    type="button"
                    onClick={removeInspection}
                    disabled={busy === "delete"}
                    className="btn-outline h-11 px-4 text-brand-600 hover:border-brand-200 hover:bg-brand-50"
                  >
                    {busy === "delete" ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                    {t.detail.deleteBtn}
                  </button>
                  <button type="button" onClick={complete} disabled={busy === "complete"} className="btn-primary h-11 px-5">
                    {busy === "complete" ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
                    {t.detail.complete}
                  </button>
                </>
              )}
            </div>
          }
        />

        {/* Summary */}
        <section className="card grid grid-cols-2 gap-x-6 gap-y-4 p-5 sm:grid-cols-3 lg:grid-cols-6 sm:p-6">
          {[
            [t.history.colDate, formatShortDate(data.date, locale)],
            [t.history.colType, typeLabel(data.type)],
            [t.common.inspector, data.inspectorName ?? "-"],
            [t.detail.reviewed, fmt(t.detail.reviewedOf, { n: findings.length - pending, total: findings.length })],
            [t.detail.confirmedDamage, String(confirmed.length)],
          ].map(([label, value]) => (
            <div key={label}>
              <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">{label}</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">{value}</p>
            </div>
          ))}
          <div>
            <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">{t.history.colStatus}</p>
            <StatusPill status={status} className="mt-1" />
          </div>
        </section>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
          <span style={{ color: COLORS.scratch }}>■ {t.dashboard.scratch}</span>
          <span style={{ color: COLORS.dent }}>■ {t.dashboard.dent}</span>
        </div>

        {/* Overlay vs Original photo toggle (works on both pending and completed history) */}
        {data.photos.length > 0 && (
          <div className="inline-flex rounded-xl border border-line bg-white p-1 text-xs font-semibold shadow-sm print:hidden">
            <button
              type="button"
              onClick={() => setShowOverlay(true)}
              className={clsx(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition",
                showOverlay ? "bg-ink-900 text-white" : "text-slate-600 hover:text-slate-900",
              )}
            >
              <Eye className="size-3.5" /> {t.detail.viewOverlay}
            </button>
            <button
              type="button"
              onClick={() => setShowOverlay(false)}
              className={clsx(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition",
                !showOverlay ? "bg-ink-900 text-white" : "text-slate-600 hover:text-slate-900",
              )}
            >
              <EyeOff className="size-3.5" /> {t.detail.viewOriginal}
            </button>
          </div>
        )}
      </div>

      {/* Photos with AI overlays */}
      {data.photos.length === 0 ? (
        <p className="card mt-3 p-6 text-sm text-slate-500">{t.detail.noPhotos}</p>
      ) : (
        <div className="mt-3 grid gap-5 lg:grid-cols-2 print:grid-cols-2">
          {data.photos.map((p) => {
            const items = findings.filter((f) => f.photoId === p.id);
            const isDrawing = drawPhotoId === p.id;
            const photoDraft = pendingMark?.photoId === p.id ? pendingMark : null;
            return (
              <section key={p.id} className="card min-w-0 p-4 print:break-inside-avoid">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-semibold text-slate-900">{p.name}</p>
                  {!locked && (
                    <button
                      type="button"
                      disabled={busy === "add-manual"}
                      onClick={() => {
                        if (isDrawing) {
                          setDrawPhotoId(null);
                          setPendingMark(null);
                        } else {
                          setShowOverlay(true);
                          setPendingMark(null);
                          setDrawPhotoId(p.id);
                        }
                      }}
                      className={clsx(
                        "inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition print:hidden",
                        isDrawing
                          ? "bg-slate-100 text-slate-700 hover:bg-slate-200"
                          : "bg-brand-50 text-brand-600 hover:bg-brand-100",
                      )}
                    >
                      {isDrawing ? <X className="size-3.5" /> : <Plus className="size-3.5" />}
                      {isDrawing ? t.common.cancel : t.detail.addFinding}
                    </button>
                  )}
                </div>

                {isDrawing && !locked && (
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-200 bg-brand-50/50 px-3 py-2 text-xs print:hidden">
                    <div className="flex items-center gap-1.5">
                      {(["scratch", "dent"] as const).map((kind) => (
                        <button
                          key={kind}
                          type="button"
                          onClick={() => setDrawType(kind)}
                          className={clsx(
                            "rounded-lg px-2.5 py-1 font-semibold transition",
                            drawType === kind
                              ? kind === "scratch"
                                ? "bg-orange-500 text-white"
                                : "bg-emerald-600 text-white"
                              : "bg-white text-slate-600 hover:bg-slate-100",
                          )}
                        >
                          {kind === "scratch" ? t.dashboard.scratch : t.dashboard.dent}
                        </button>
                      ))}
                    </div>

                    {photoDraft ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy === "add-manual"}
                          onClick={() => setPendingMark(null)}
                          className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-semibold text-slate-600 hover:bg-slate-100"
                        >
                          <RotateCcw className="size-3.5" /> {t.detail.redraw}
                        </button>
                        <button
                          type="button"
                          disabled={busy === "add-manual"}
                          onClick={savePendingMark}
                          className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-3 py-1 font-semibold text-white hover:bg-brand-700"
                        >
                          {busy === "add-manual" ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                          {t.detail.saveFinding}
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] font-medium text-slate-600">{t.detail.drawHint}</span>
                    )}
                  </div>
                )}

                <PhotoOverlay
                  url={p.url}
                  name={p.name}
                  findings={items}
                  activeId={activeId}
                  showOverlay={showOverlay}
                  onSelect={(id) => setActiveId((prev) => (prev === id ? null : id))}
                  drawingType={isDrawing && !locked && !photoDraft ? drawType : null}
                  pendingMask={photoDraft ? { type: drawType, mask: photoDraft.mask } : null}
                  onDrawComplete={(bbox, mask) => setPendingMark({ photoId: p.id, bbox, mask })}
                />
                {items.length ? findingList(items) : <p className="mt-3 text-sm text-slate-500">{t.detail.noFindings}</p>}
              </section>
            );
          })}
        </div>
      )}

      {unlinked.length > 0 && (
        <section className="card mt-5 p-5 print:break-inside-avoid">
          <h2 className="text-base font-bold text-slate-900">{t.detail.otherFindings}</h2>
          {findingList(unlinked)}
        </section>
      )}

      {/* Print-only signature & HITL disclaimer footer */}
      <footer className="mt-8 hidden break-inside-avoid border-t-2 border-brand-600 pt-5 print:block">
        <div className="grid grid-cols-2 gap-10">
          <div>
            <p className="text-xs font-semibold text-slate-600">{t.detail.pdfSignInspector}</p>
            <div className="mt-10 border-b border-slate-300" />
            <div className="mt-1.5 flex justify-between text-xs text-slate-600">
              <span className="font-semibold text-slate-800">{data.inspectorName ?? profile.fullName}</span>
              <span>{t.detail.pdfSignDate}: {formatShortDate(data.date, locale).split(",")[0]}</span>
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-600">{t.detail.pdfSignCustomer}</p>
            <div className="mt-10 border-b border-slate-300" />
            <div className="mt-1.5 flex justify-between text-xs text-slate-500">
              <span>{data.vehicle} ({data.plate})</span>
              <span>{t.detail.pdfSignDate}: ____ / ____ / ________</span>
            </div>
          </div>
        </div>
        <div className="mt-6 flex items-center justify-between border-t border-line pt-3 text-[10px] text-slate-400">
          <span>{t.detail.pdfDisclaimer}</span>
          <span className="font-mono font-semibold text-slate-500">{data.code}</span>
        </div>
      </footer>
    </>
  );
}

function findingCenter(f: DetailFinding, size: { w: number; h: number } | null): [number, number] | null {
  if (f.mask.length > 0 && f.mask[0].length > 0) {
    let minX = 1, maxX = 0, minY = 1, maxY = 0;
    for (const [x, y] of f.mask[0]) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return [(minX + maxX) / 2, (minY + maxY) / 2];
  }
  if (f.bbox && size && size.w > 0 && size.h > 0) {
    return [(f.bbox.x + f.bbox.w / 2) / size.w, (f.bbox.y + f.bbox.h / 2) / size.h];
  }
  return null;
}

function simplifyRing(points: MaskPoint[], maxPoints = 64): MaskPoint[] {
  if (points.length <= maxPoints) return points;
  const out: MaskPoint[] = [];
  for (let i = 0; i < maxPoints; i++) {
    const idx = Math.floor((i * points.length) / maxPoints);
    out.push(points[idx]);
  }
  return out;
}

function PhotoOverlay({
  url,
  name,
  findings,
  activeId,
  showOverlay,
  onSelect,
  drawingType,
  pendingMask,
  onDrawComplete,
}: {
  url: string;
  name: string;
  findings: DetailFinding[];
  activeId: string | null;
  showOverlay: boolean;
  onSelect: (id: string) => void;
  drawingType: "scratch" | "dent" | null;
  pendingMask: { type: "scratch" | "dent"; mask: Mask } | null;
  onDrawComplete: (bbox: { x: number; y: number; w: number; h: number }, mask: Mask) => void;
}) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [stroke, setStroke] = useState<MaskPoint[]>([]);
  const drawingRef = useRef(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const hasActiveInPhoto = Boolean(activeId && findings.some((f) => f.id === activeId));

  const relPoint = (e: PointerEvent<HTMLDivElement>): MaskPoint | null => {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    const x = Math.round(Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)) * 1e5) / 1e5;
    const y = Math.round(Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)) * 1e5) / 1e5;
    return [x, y];
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!drawingType) return;
    const pt = relPoint(e);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    setStroke([pt]);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drawingType || !drawingRef.current) return;
    const pt = relPoint(e);
    if (!pt) return;
    setStroke((prev) => {
      const last = prev[prev.length - 1];
      // Skip micro-movements (< 0.4% of image) to keep the outline smooth.
      if (last && Math.hypot(pt[0] - last[0], pt[1] - last[1]) < 0.004) return prev;
      return [...prev, pt];
    });
  };

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!drawingType || !drawingRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    drawingRef.current = false;
    const points = stroke;
    setStroke([]);

    if (points.length < 3 || !size) return;
    let minX = 1, maxX = 0, minY = 1, maxY = 0;
    for (const [x, y] of points) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    if (maxX - minX < 0.015 || maxY - minY < 0.015) return;

    const ring = simplifyRing(points, 64);
    onDrawComplete(
      {
        x: Math.round(minX * size.w),
        y: Math.round(minY * size.h),
        w: Math.round((maxX - minX) * size.w),
        h: Math.round((maxY - minY) * size.h),
      },
      [ring],
    );
  };

  return (
    <div
      ref={boxRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      className={clsx(
        "relative overflow-hidden rounded-lg bg-slate-100",
        drawingType && "cursor-crosshair touch-none select-none ring-2 ring-brand-500",
      )}
    >
      {/* Plain <img> so the overlay matches the natural aspect ratio and prints reliably. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt={name}
        draggable={false}
        className="block h-auto w-full select-none"
        onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
      />
      <svg
        aria-hidden="true"
        viewBox="0 0 1 1"
        preserveAspectRatio="none"
        className={clsx(
          "pointer-events-none absolute inset-0 h-full w-full",
          !showOverlay && "hidden print:block",
        )}
      >
        {findings
          .filter((f) => f.reviewStatus !== "dismissed" || f.id === activeId)
          .map((f) => {
            const color = COLORS[f.damageType];
            const isActive = f.id === activeId;
            const fillOpacity = isActive ? 0.62 : hasActiveInPhoto ? 0.16 : 0.42;
            const strokeWidth = isActive ? 3 : 1.5;
            const path = f.mask.map((ring) => `M ${ring.map(([x, y]) => `${x} ${y}`).join(" L ")} Z`).join(" ");
            if (path) {
              return (
                <path
                  key={f.id}
                  d={path}
                  fill={color}
                  fillRule="evenodd"
                  fillOpacity={fillOpacity}
                  stroke={isActive ? "#ffffff" : color}
                  strokeWidth={strokeWidth}
                  vectorEffect="non-scaling-stroke"
                />
              );
            }
            if (f.bbox && size) {
              return (
                <rect
                  key={f.id}
                  x={f.bbox.x / size.w}
                  y={f.bbox.y / size.h}
                  width={f.bbox.w / size.w}
                  height={f.bbox.h / size.h}
                  fill={color}
                  fillOpacity={isActive ? 0.4 : hasActiveInPhoto ? 0.1 : 0.25}
                  stroke={isActive ? "#ffffff" : color}
                  strokeWidth={isActive ? 3 : 2}
                  vectorEffect="non-scaling-stroke"
                />
              );
            }
            return null;
          })}

        {/* Pending traced polygon awaiting Save / Redraw */}
        {pendingMask && (
          <path
            d={pendingMask.mask.map((ring) => `M ${ring.map(([x, y]) => `${x} ${y}`).join(" L ")} Z`).join(" ")}
            fill={COLORS[pendingMask.type]}
            fillOpacity={0.45}
            stroke="#ffffff"
            strokeWidth={2.5}
            vectorEffect="non-scaling-stroke"
          />
        )}

        {/* Live freehand lasso preview while drawing */}
        {stroke.length >= 2 && drawingType && (
          <path
            d={`M ${stroke.map(([x, y]) => `${x} ${y}`).join(" L ")} Z`}
            fill={COLORS[drawingType]}
            fillOpacity={0.3}
            stroke={COLORS[drawingType]}
            strokeWidth={2}
            strokeDasharray="6 4"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>

      {/* Numbered pins matching the list rows below */}
      {showOverlay &&
        !drawingType &&
        !pendingMask &&
        findings.map((f, idx) => {
          if (f.reviewStatus === "dismissed" && f.id !== activeId) return null;
          const center = findingCenter(f, size);
          if (!center) return null;
          const isActive = f.id === activeId;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => onSelect(f.id)}
              style={{
                left: `${center[0] * 100}%`,
                top: `${center[1] * 100}%`,
                background: COLORS[f.damageType],
              }}
              className={clsx(
                "absolute -translate-x-1/2 -translate-y-1/2 grid size-6 place-items-center rounded-full text-[11px] font-bold text-white shadow-md ring-2 ring-white transition-transform",
                isActive ? "z-10 scale-125" : hasActiveInPhoto ? "opacity-50" : "hover:scale-110",
              )}
            >
              {idx + 1}
            </button>
          );
        })}
    </div>
  );
}
