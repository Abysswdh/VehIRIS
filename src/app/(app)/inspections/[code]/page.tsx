import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InspectionDetailView } from "@/components/views/InspectionDetailView";
import { getInspectionDetail } from "@/lib/supabase/queries";

type Props = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  return { title: decodeURIComponent(code) };
}

export default async function InspectionDetailPage({ params }: Props) {
  const code = decodeURIComponent((await params).code);
  if (!/^VH-\d+$/.test(code)) notFound();

  const data = await getInspectionDetail(code);
  if (!data) notFound();

  return <InspectionDetailView data={data} />;
}
