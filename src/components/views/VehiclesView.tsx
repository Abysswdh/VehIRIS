"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { CarFront, Check, Download, FileDown, Loader2, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { toast } from "@/components/ui/Toaster";
import { useUserProfile } from "@/components/providers/ProfileProvider";
import { fmt, useI18n } from "@/lib/i18n";
import { formatShortDate } from "@/lib/mock-data";
import { createClient } from "@/lib/supabase/client";
import type { VehicleWithStats } from "@/lib/supabase/queries";

export function VehiclesView({ initialVehicles }: { initialVehicles: VehicleWithStats[] }) {
  const { t, locale } = useI18n();
  const { profile } = useUserProfile();
  const router = useRouter();
  const [vehicles, setVehicles] = useState(initialVehicles);
  const [query, setQuery] = useState("");
  const [model, setModel] = useState("");
  const [plate, setPlate] = useState("");
  const [adding, setAdding] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editModel, setEditModel] = useState("");
  const [editPlate, setEditPlate] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = vehicles.filter((v) => {
    const q = query.trim().toLowerCase();
    return !q || v.model.toLowerCase().includes(q) || v.plate.toLowerCase().includes(q);
  });

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    const cleanModel = model.trim();
    const cleanPlate = plate.trim().toUpperCase();
    if (!cleanModel || !cleanPlate) {
      toast(t.vehicles.errRequired, "error");
      return;
    }

    setAdding(true);
    const { data, error } = await createClient()
      .from("vehicles")
      .insert({ model: cleanModel, plate: cleanPlate })
      .select("id, model, plate")
      .single();
    setAdding(false);

    if (error) {
      toast(error.code === "23505" ? t.vehicles.errDuplicate : error.message, "error");
      return;
    }

    setVehicles((prev) => [
      { ...data, inspectionCount: 0, lastInspectionCode: null, lastInspectedAt: null },
      ...prev,
    ]);
    setModel("");
    setPlate("");
    toast(t.vehicles.added);
    router.refresh();
  };

  const startEdit = (v: VehicleWithStats) => {
    setEditingId(v.id);
    setEditModel(v.model);
    setEditPlate(v.plate);
  };

  const handleSaveEdit = async (id: string) => {
    const cleanModel = editModel.trim();
    const cleanPlate = editPlate.trim().toUpperCase();
    if (!cleanModel || !cleanPlate) {
      toast(t.vehicles.errRequired, "error");
      return;
    }

    setBusyId(id);
    const { error } = await createClient()
      .from("vehicles")
      .update({ model: cleanModel, plate: cleanPlate })
      .eq("id", id);
    setBusyId(null);

    if (error) {
      toast(error.code === "23505" ? t.vehicles.errDuplicate : error.message, "error");
      return;
    }

    setVehicles((prev) =>
      prev.map((v) => (v.id === id ? { ...v, model: cleanModel, plate: cleanPlate } : v)),
    );
    setEditingId(null);
    toast(t.common.saved);
    router.refresh();
  };

  const handleDelete = async (v: VehicleWithStats) => {
    if (v.inspectionCount > 0) {
      toast(t.vehicles.errHasInspections, "error");
      return;
    }
    setBusyId(v.id);
    const { error } = await createClient().from("vehicles").delete().eq("id", v.id);
    setBusyId(null);

    if (error) {
      toast(error.code === "23503" ? t.vehicles.errHasInspections : error.message, "error");
      return;
    }

    setVehicles((prev) => prev.filter((item) => item.id !== v.id));
    toast(t.vehicles.deleted);
    router.refresh();
  };

  const exportCsv = () => {
    const header = ["Model", "License Plate", "Inspections", "Last Inspection"];
    const lines = filtered.map((v) =>
      [v.model, v.plate, v.inspectionCount, v.lastInspectionCode ?? "-"].join(","),
    );
    const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `VehIRIS_Fleet-Vehicles_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast(t.vehicles.exported);
  };

  const exportPdf = () => {
    const prevTitle = document.title;
    document.title = `VehIRIS_Fleet-Vehicles_${new Date().toISOString().slice(0, 10)}`;
    const restore = () => {
      document.title = prevTitle;
      window.removeEventListener("afterprint", restore);
    };
    window.addEventListener("afterprint", restore);
    window.print();
  };

  return (
    <>
      {/* Print-only white header */}
      <div className="mb-5 hidden border-b-2 border-brand-600 pb-4 print:block">
        <div className="flex items-start justify-between gap-6">
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo-mark.png" alt="VehIRIS" className="h-7 w-auto" />
            <p className="mt-1 text-xs text-slate-600">{t.common.fullTagline}</p>
            <p className="text-xs text-slate-500">{profile.company}</p>
          </div>
          <div className="text-right">
            <p className="text-sm font-bold text-slate-900">{t.vehicles.pdfReportTitle}</p>
            <p className="mt-0.5 text-xs text-slate-500">{fmt(t.vehicles.count, { n: filtered.length })}</p>
          </div>
        </div>
      </div>

      <div className="print:hidden">
        <PageHeader title={t.vehicles.title} subtitle={t.vehicles.sub} />
      </div>

      {/* Add vehicle form */}
      <form onSubmit={handleAdd} className="card animate-slide-up p-5 sm:p-6 print:hidden">
        <h2 className="text-base font-bold text-slate-900">{t.vehicles.addTitle}</h2>
        <p className="mt-1 text-xs text-slate-500">{t.vehicles.addSub}</p>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto]">
          <input
            id="vehicle-model"
            type="text"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder={t.vehicles.modelPh}
            disabled={adding}
            className="field"
          />
          <input
            id="vehicle-plate"
            type="text"
            value={plate}
            onChange={(e) => setPlate(e.target.value)}
            placeholder={t.vehicles.platePh}
            disabled={adding}
            className="field uppercase"
          />
          <button type="submit" disabled={adding} className="btn-primary h-[46px] px-5">
            {adding ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" strokeWidth={2.5} />}
            {t.vehicles.addBtn}
          </button>
        </div>
      </form>

      {/* Fleet table */}
      <section className="card mt-5 animate-slide-up p-5 sm:p-6" style={{ animationDelay: "80ms" }}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{t.vehicles.fleetTitle}</h2>
            <p className="mt-0.5 text-xs text-slate-500">{fmt(t.vehicles.count, { n: vehicles.length })}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.vehicles.searchPh}
                className="field border-transparent bg-canvas pl-10"
              />
            </div>
            <button type="button" onClick={exportCsv} className="btn-outline h-[46px] px-4">
              <Download className="size-4" /> {t.vehicles.exportCsv}
            </button>
            <button type="button" onClick={exportPdf} className="btn-outline h-[46px] px-4">
              <FileDown className="size-4" /> {t.vehicles.exportPdf}
            </button>
          </div>
        </div>

        <div className="scroll-thin mt-5 overflow-x-auto">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <span className="grid size-12 place-items-center rounded-2xl bg-slate-100 text-slate-400">
                <CarFront className="size-6" />
              </span>
              <p className="mt-3 text-sm text-slate-500">
                {vehicles.length === 0 ? t.vehicles.emptyFleet : t.vehicles.emptySearch}
              </p>
            </div>
          ) : (
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="bg-slate-50 text-left text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                  <th className="rounded-l-xl px-4 py-3">{t.vehicles.colModel}</th>
                  <th className="px-4 py-3">{t.vehicles.colPlate}</th>
                  <th className="px-4 py-3">{t.vehicles.colInspections}</th>
                  <th className="px-4 py-3">{t.vehicles.colLastCheck}</th>
                  <th className="rounded-r-xl px-4 py-3 text-right print:hidden"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((v) => {
                  const isEditing = editingId === v.id;
                  const isBusy = busyId === v.id;
                  return (
                    <tr key={v.id} className="transition-colors hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editModel}
                            onChange={(e) => setEditModel(e.target.value)}
                            className="field py-1.5 text-sm"
                          />
                        ) : (
                          v.model
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-slate-700">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editPlate}
                            onChange={(e) => setEditPlate(e.target.value)}
                            className="field py-1.5 font-mono text-sm uppercase"
                          />
                        ) : (
                          v.plate
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600 tabular-nums">
                        {v.inspectionCount > 0 ? (
                          <Link href={`/inspections?q=${encodeURIComponent(v.plate)}`} className="font-semibold text-brand-600 hover:underline">
                            {v.inspectionCount}
                          </Link>
                        ) : (
                          0
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {v.lastInspectionCode && v.lastInspectedAt ? (
                          <Link href={`/inspections/${v.lastInspectionCode}`} className="hover:text-brand-600 hover:underline">
                            {v.lastInspectionCode} · {formatShortDate(v.lastInspectedAt, locale)}
                          </Link>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td className="px-4 py-3 text-right print:hidden">
                        <div className="inline-flex items-center gap-1.5">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleSaveEdit(v.id)}
                                aria-label={t.common.saveChanges}
                                className="rounded-lg bg-emerald-50 p-2 text-emerald-700 hover:bg-emerald-100"
                              >
                                {isBusy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setEditingId(null)}
                                aria-label={t.common.cancel}
                                className="rounded-lg bg-slate-100 p-2 text-slate-600 hover:bg-slate-200"
                              >
                                <X className="size-4" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => startEdit(v)}
                                aria-label={t.vehicles.edit}
                                className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                              >
                                <Pencil className="size-4" />
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDelete(v)}
                                aria-label={t.vehicles.delete}
                                className="rounded-lg p-2 text-slate-400 transition hover:bg-brand-50 hover:text-brand-600 disabled:opacity-40"
                              >
                                {isBusy ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </>
  );
}
