"use client";

import { useState, type FormEvent } from "react";
import clsx from "clsx";
import { Bell, Check, ExternalLink, Info, LayoutGrid, Loader2, Lock, ShieldCheck, UserRound } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { Toggle } from "@/components/ui/Toggle";
import { toast } from "@/components/ui/Toaster";
import { useI18n } from "@/lib/i18n";
import { initials, type Preferences } from "@/lib/app-state";
import { createClient } from "@/lib/supabase/client";
import { useUserProfile } from "@/components/providers/ProfileProvider";

const TEAM_MEMBERS = [
  { name: "Putra Abyasa Wedha", handle: "Abysswdh", url: "https://github.com/Abysswdh" },
  { name: "Stella Olivia Setiadi", handle: "stellaollie", url: "https://github.com/stellaollie" },
  { name: "Arga Surya Dharma", handle: "argasurya02", url: "https://github.com/argasurya02" },
  { name: "Ricky Satria Ardana", handle: "RickySAT", url: "https://github.com/RickySAT" },
  { name: "Eoghan David Candra", handle: "DDDDAVED", url: "https://github.com/DDDDAVED" },
] as const;

export function ProfileView() {
  const { t } = useI18n();
  const { profile, saveProfile, savePreferences } = useUserProfile();
  const prefs = profile.preferences;
  const [tab, setTab] = useState<"personal" | "security" | "notifications" | "preferences" | "about">("personal");
  const [saving, setSaving] = useState(false);
  const [updatingPw, setUpdatingPw] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const tabs = [
    { key: "personal", label: t.profile.tabPersonal, icon: UserRound },
    { key: "security", label: t.profile.tabSecurity, icon: Lock },
    { key: "notifications", label: t.profile.tabNotifications, icon: Bell },
    { key: "preferences", label: t.profile.tabPreferences, icon: LayoutGrid },
    { key: "about", label: t.profile.tabAbout, icon: Info },
  ] as const;

  const onSaveProfile = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    const f = new FormData(e.currentTarget);
    const fullName = String(f.get("fullName") || profile.fullName).trim();
    const err = await saveProfile({
      fullName,
      displayName: fullName.split(/\s+/)[0] || profile.displayName,
      role: String(f.get("role") || profile.role).trim(),
      company: String(f.get("company") || profile.company).trim(),
    });
    setSaving(false);
    if (err) toast(err, "error");
    else toast(t.common.saved);
  };

  const onUpdatePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) return toast(t.profile.passwordShort, "error");
    if (newPassword !== confirmPassword) return toast(t.profile.passwordMismatch, "error");

    setUpdatingPw(true);
    const { error } = await createClient().auth.updateUser({ password: newPassword });
    setUpdatingPw(false);
    if (error) return toast(error.message, "error");

    setNewPassword("");
    setConfirmPassword("");
    toast(t.profile.passwordUpdated);
  };

  const togglePref = async (key: keyof Preferences, value: boolean) => {
    const err = await savePreferences({ ...prefs, [key]: value });
    if (err) toast(err, "error");
  };

  return (
    <>
      <PageHeader title={t.profile.title} subtitle={t.profile.sub} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
        {/* Profile sidebar card */}
        <aside className="card h-fit animate-slide-up p-6">
          <div className="flex flex-col items-center text-center">
            <span className="grid size-24 place-items-center rounded-full bg-brand-50 text-3xl font-bold text-brand-600 ring-8 ring-brand-50/50">
              {initials(profile.fullName)}
            </span>
            <p className="mt-4 text-lg font-bold text-slate-900">{profile.fullName.split(" ").slice(0, 2).join(" ")}</p>
            <p className="text-xs text-slate-500">{profile.role || t.common.vehicleInspector}</p>
          </div>
          <div className="my-5 h-px bg-line" />
          <nav className="space-y-1">
            {tabs.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={clsx(
                  "flex w-full items-center gap-3 rounded-xl px-4 py-2.5 text-sm transition",
                  tab === key ? "bg-brand-50 font-semibold text-brand-600" : "text-slate-500 hover:bg-slate-50 hover:text-slate-800",
                )}
              >
                <Icon className="size-4" /> {label}
              </button>
            ))}
          </nav>
          <div className="my-5 h-px bg-line" />
          <div className="flex items-start gap-3 px-1">
            <ShieldCheck className="mt-0.5 size-5 text-emerald-600" />
            <div>
              <p className="text-xs text-slate-500">{t.profile.accountStatus}</p>
              <span className="mt-1.5 inline-block rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">{t.profile.verified}</span>
            </div>
          </div>
        </aside>

        {/* Active tab panel */}
        <div className="flex flex-col gap-5">
          {tab === "personal" && (
            <form key={profile.email + profile.fullName} onSubmit={onSaveProfile} className="card animate-slide-up p-5 sm:p-6">
              <h2 className="text-lg font-bold text-slate-900">{t.profile.personal}</h2>
              <p className="mt-1 text-xs text-slate-500">{t.profile.personalSub}</p>
              <div className="my-5 h-px bg-line" />
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                {[
                  { name: "fullName", label: t.profile.fullName, value: profile.fullName },
                  { name: "email", label: t.profile.email, value: profile.email, type: "email", disabled: true },
                  { name: "role", label: t.profile.role, value: profile.role },
                  { name: "company", label: t.profile.company, value: profile.company },
                ].map((f) => (
                  <div key={f.name}>
                    <label htmlFor={`profile-${f.name}`} className="field-label">{f.label}</label>
                    <input
                      id={`profile-${f.name}`}
                      name={f.name}
                      type={f.type ?? "text"}
                      defaultValue={f.value}
                      disabled={f.disabled}
                      className={clsx("field", f.disabled && "cursor-not-allowed bg-slate-50 text-slate-500")}
                    />
                  </div>
                ))}
              </div>
              <div className="mt-7 flex justify-end">
                <button id="save-profile" type="submit" disabled={saving} className="btn-primary h-11 px-6">
                  {saving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" strokeWidth={2.5} />}
                  {t.common.saveChanges}
                </button>
              </div>
            </form>
          )}

          {tab === "security" && (
            <form onSubmit={onUpdatePassword} className="card animate-slide-up p-5 sm:p-6">
              <h2 className="text-lg font-bold text-slate-900">{t.profile.security}</h2>
              <p className="mt-1 text-xs text-slate-500">{t.profile.securitySub}</p>
              <div className="my-5 h-px bg-line" />
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="new-password" className="field-label">{t.profile.newPassword}</label>
                  <input
                    id="new-password"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    minLength={8}
                    required
                    placeholder="••••••••"
                    className="field"
                  />
                </div>
                <div>
                  <label htmlFor="confirm-password" className="field-label">{t.profile.confirmPassword}</label>
                  <input
                    id="confirm-password"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    minLength={8}
                    required
                    placeholder="••••••••"
                    className="field"
                  />
                </div>
              </div>
              <div className="mt-7 flex justify-end">
                <button type="submit" disabled={updatingPw} className="btn-primary h-11 px-6">
                  {updatingPw ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />}
                  {t.profile.updatePassword}
                </button>
              </div>
            </form>
          )}

          {tab === "notifications" && (
            <section className="card animate-slide-up p-5 sm:p-6">
              <h2 className="text-lg font-bold text-slate-900">{t.profile.notifTitle}</h2>
              <p className="mt-1 text-xs text-slate-500">{t.profile.notifSub}</p>
              <div className="my-5 h-px bg-line" />
              <div className="divide-y divide-line">
                {(
                  [
                    { key: "emailNotifications", title: t.profile.emailNotif, sub: t.profile.emailNotifSub },
                    { key: "notifyDamage", title: t.profile.notifDamage, sub: t.profile.notifDamageSub },
                    { key: "notifyReview", title: t.profile.notifReview, sub: t.profile.notifReviewSub },
                    { key: "weeklySummary", title: t.profile.notifWeekly, sub: t.profile.notifWeeklySub },
                  ] as const
                ).map((item) => (
                  <div key={item.key} className="flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                      <p className="mt-0.5 text-xs text-slate-500">{item.sub}</p>
                    </div>
                    <Toggle
                      id={`pref-${item.key}`}
                      label={item.title}
                      checked={prefs[item.key]}
                      onChange={(v) => togglePref(item.key, v)}
                    />
                  </div>
                ))}
              </div>
            </section>
          )}

          {tab === "preferences" && (
            <section className="card animate-slide-up p-5 sm:p-6">
              <h2 className="text-lg font-bold text-slate-900">{t.profile.prefsTitle}</h2>
              <p className="mt-1 text-xs text-slate-500">{t.profile.prefsSub}</p>
              <div className="my-5 h-px bg-line" />
              <div className="divide-y divide-line">
                <div className="flex items-center justify-between gap-4 pb-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{t.common.language}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{t.profile.languageSub}</p>
                  </div>
                  <LanguageSwitcher />
                </div>
                <div className="flex items-center justify-between gap-4 pt-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{t.profile.compact}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{t.profile.compactSub}</p>
                  </div>
                  <Toggle
                    id="pref-compactTables"
                    label={t.profile.compact}
                    checked={prefs.compactTables}
                    onChange={(v) => togglePref("compactTables", v)}
                  />
                </div>
              </div>
            </section>
          )}
          {tab === "about" && (
            <section className="card animate-slide-up p-6 sm:p-8">
              {/* Centered VehIRIS logo + full title */}
              <div className="flex flex-col items-center text-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/logo-mark.png" alt="VehIRIS" className="h-11 w-auto" />
                <p className="mt-2.5 text-sm font-semibold text-slate-700">
                  {t.common.fullTagline}
                </p>
                <span className="mt-2 inline-flex items-center rounded-full bg-slate-100 px-3 py-0.5 text-xs font-semibold text-slate-600">
                  {t.profile.aboutVersion} 1.0.0
                </span>
                <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-500">
                  {t.profile.aboutDesc}
                </p>
              </div>

              <div className="my-6 h-px bg-line" />

              {/* Team members + GitHub links */}
              <div>
                <h2 className="text-sm font-bold text-slate-900">{t.profile.aboutTeam}</h2>
                <ul className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {TEAM_MEMBERS.map((m) => (
                    <li key={m.handle}>
                      <a
                        href={m.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-3 rounded-xl border border-line bg-slate-50/60 px-4 py-3 transition hover:border-brand-200 hover:bg-brand-50/40"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">{m.name}</p>
                          <p className="truncate text-xs text-slate-500">github.com/{m.handle}</p>
                        </div>
                        <ExternalLink className="size-4 shrink-0 text-slate-400" />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="my-6 h-px bg-line" />

              {/* BINUS Malang + Copyright */}
              <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
                <div className="flex items-center gap-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/brand/binus-socs.png" alt="BINUS University School of Computer Science" className="h-20 w-auto" />
                  <div>
                    <p className="text-sm font-bold text-slate-900">{t.profile.aboutInstitution}</p>
                    <p className="text-xs text-slate-500">{t.profile.aboutGroup}</p>
                  </div>
                </div>
                <p className="text-xs text-slate-400">{t.profile.aboutCopyright}</p>
              </div>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
