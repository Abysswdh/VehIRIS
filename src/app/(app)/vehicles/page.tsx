import type { Metadata } from "next";
import { VehiclesView } from "@/components/views/VehiclesView";
import { getVehiclesWithStats } from "@/lib/supabase/queries";

export const metadata: Metadata = {
  title: "Fleet Vehicles",
  description: "Manage rental fleet vehicles, license plates, and inspection history.",
};

export default async function VehiclesPage() {
  const vehicles = await getVehiclesWithStats();
  return <VehiclesView initialVehicles={vehicles} />;
}
