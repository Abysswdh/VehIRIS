"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import clsx from "clsx";
import { ArrowLeft, Check, CheckCircle2, FileDown, Loader2, X } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pill, StatusPill, useTypeLabel } from "@/components/ui/Badges";
import { toast } from "@/components/ui/Toaster";
import { useUserProfile } from "@/components/providers/ProfileProvider";
import { fmt, useI18n } from "@/lib/i18n";
import { formatShortDate } from "@/lib/mock-data";
import { createClient } from "@/lib/supabase/client";
import type { DetailFinding, InspectionDetail, ReviewStatus } from "@/lib/supabase/queries";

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

  const findingList = (items: DetailFinding[]) => (
    <ul className="mt-3 divide-y divide-line">
      {items.map((f) => (
        <li key={f.id} className={clsx("flex items-center gap-3 py-2 text-sm", f.reviewStatus === "dismissed" && "opacity-50")}>
          <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: COLORS[f.damageType] }} />
          <span className="font-medium text-slate-800">{damageLabel(f.damageType)}</span>
          {f.confidence !== null && <span className="text-slate-500">{Math.round(f.confidence * 100)}%</span>}
          <span className="ml-auto flex items-center gap-2">
            {f.reviewStatus === "flagged" && !locked ? (
              <span className="flex gap-1.5 print:hidden">
                <button
                  type="button"
                  disabled={busy === f.id}
                  onClick={() => review(f.id, "confirmed")}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                >
                  <Check className="size-3.5" /> {t.detail.confirm}
                </button>
                <button
                  type="button"
                  disabled={busy === f.id}
                  onClick={() => review(f.id, "dismissed")}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-200"
                >
                  <X className="size-3.5" /> {t.detail.dismiss}
                </button>
              </span>
            ) : null}
            <Pill tone={f.reviewStatus === "confirmed" ? "red" : f.reviewStatus === "dismissed" ? "slate" : "amber"} className={clsx(f.reviewStatus === "flagged" && !locked && "hidden print:inline-flex")}>
              {t.detail[f.reviewStatus]}
            </Pill>
          </span>
        </li>
      ))}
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
                      {f.confidence !== null ? `${Math.round(f.confidence * 100)}%` : "-"}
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
                <button type="button" onClick={complete} disabled={busy === "complete"} className="btn-primary h-11 px-5">
                  {busy === "complete" ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
                  {t.detail.complete}
                </button>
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

      <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
        <span style={{ color: COLORS.scratch }}>■ {t.dashboard.scratch}</span>
        <span style={{ color: COLORS.dent }}>■ {t.dashboard.dent}</span>
      </div>

      {/* Photos with AI overlays */}
      {data.photos.length === 0 ? (
        <p className="card mt-3 p-6 text-sm text-slate-500">{t.detail.noPhotos}</p>
      ) : (
        <div className="mt-3 grid gap-5 lg:grid-cols-2 print:grid-cols-2">
          {data.photos.map((p) => {
            const items = findings.filter((f) => f.photoId === p.id);
            return (
              <section key={p.id} className="card min-w-0 p-4 print:break-inside-avoid">
                <p className="mb-2 truncate text-sm font-semibold text-slate-900">{p.name}</p>
                <PhotoOverlay url={p.url} name={p.name} findings={items} />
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

function PhotoOverlay({ url, name, findings }: { url: string; name: string; findings: DetailFinding[] }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  return (
    <div className="relative overflow-hidden rounded-lg bg-slate-100">
      {/* Plain <img> so the overlay matches the natural aspect ratio and prints reliably. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt={name}
        className="block h-auto w-full"
        onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
      />
      <svg aria-hidden="true" viewBox="0 0 1 1" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
        {findings
          .filter((f) => f.reviewStatus !== "dismissed")
          .map((f) => {
            const color = COLORS[f.damageType];
            const path = f.mask.map((ring) => `M ${ring.map(([x, y]) => `${x} ${y}`).join(" L ")} Z`).join(" ");
            if (path) {
              return (
                <path key={f.id} d={path} fill={color} fillRule="evenodd" fillOpacity={0.45}
                  stroke={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
              );
            }
            if (f.bbox && size) {
              return (
                <rect key={f.id} x={f.bbox.x / size.w} y={f.bbox.y / size.h} width={f.bbox.w / size.w} height={f.bbox.h / size.h}
                  fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" />
              );
            }
            return null;
          })}
      </svg>
    </div>
  );
}
