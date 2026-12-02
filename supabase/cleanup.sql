-- VehIRIS Seed & Demo Cleanup Script
-- Run in Supabase Dashboard -> SQL Editor to start with a completely clean workspace.
-- Keeps auth.users and public.profiles intact.

truncate table
  public.damage_findings,
  public.inspection_photos,
  public.inspections,
  public.vehicles
restart identity cascade;

-- Reset human-readable inspection codes so your fresh simulation starts at VH-1001.
alter sequence public.inspection_code_seq restart with 1001;

-- Note: To also delete old uploaded image files, go to:
-- Supabase Dashboard -> Storage -> inspection-photos -> "..." menu -> Empty bucket.
