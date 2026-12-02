import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AppShell, type HeaderNotification } from "@/components/layout/AppShell";
import { ProfileProvider, type AuthenticatedProfile } from "@/components/providers/ProfileProvider";
import { createClient } from "@/lib/supabase/server";
import type { Preferences } from "@/lib/app-state";

const defaultPreferences: Preferences = {
  emailNotifications: true,
  notifyDamage: true,
  notifyReview: true,
  weeklySummary: false,
  compactTables: false,
};

export const instant = false;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const [{ data: row }, { data: recent }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, display_name, email, role, company, preferences")
      .eq("id", user.id)
      .single(),
    supabase
      .from("inspections")
      .select("code, status, inspected_at, damage_findings(review_status)")
      .order("inspected_at", { ascending: false })
      .limit(5),
  ]);

  const fallbackName = (user.email ?? "Inspector").split("@")[0];
  const initialProfile: AuthenticatedProfile = {
    id: user.id,
    fullName: row?.full_name || fallbackName,
    displayName: row?.display_name || fallbackName,
    email: row?.email || user.email || "",
    role: row?.role || "Vehicle Inspector",
    company: row?.company || "VehIRIS Rental Operations",
    preferences: {
      ...defaultPreferences,
      ...((row?.preferences as Partial<Preferences> | null) ?? {}),
    },
  };

  type RawNotif = {
    code: string;
    status: "pending" | "completed";
    inspected_at: string;
    damage_findings: { review_status: string }[] | null;
  };
  const notifications: HeaderNotification[] = ((recent ?? []) as unknown as RawNotif[]).map((item) => {
    const flagged = (item.damage_findings ?? []).filter((f) => f.review_status === "flagged").length;
    const kind = item.status === "completed" ? "completed" : flagged > 0 ? "flagged" : "pending";
    return {
      code: item.code,
      kind,
      count: flagged,
      date: item.inspected_at,
    };
  });

  return (
    <ProfileProvider initialProfile={initialProfile}>
      <AppShell notifications={notifications}>{children}</AppShell>
    </ProfileProvider>
  );
}
