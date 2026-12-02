<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./public/brand/logo-mark-white.png" />
    <source media="(prefers-color-scheme: light)" srcset="./public/brand/logo-mark.png" />
    <img alt="VehIRIS" src="./public/brand/logo-mark.png" height="56" />
  </picture>
</p>

<p align="center">
  <strong>Vehicle Image Recognition and Inspection System</strong>
</p>

<p align="center">
  Version 1.0.0 · Universitas Bina Nusantara Malang (Group 1 · School of Computer Science)
</p>

---

## Overview

**VehIRIS** is an AI-assisted vehicle inspection platform built to help rental operations detect exterior scratches and dents, verify findings through a Human-in-the-Loop (HITL) workflow, and generate digital inspection reports.

### Key Features

- **Operations Dashboard** — Live KPIs (fleet size, monthly additions, inspections today, pending reviews, detected damage, completed reports), 7-day / 4-week activity chart, scratch vs. dent breakdown, recent inspections, and live header notifications.
- **New Inspection & Photo Upload** — Select a registered fleet vehicle, record pre-rental or return details, upload up to 8 vehicle photos to private Supabase Storage, and trigger YOLO11 segmentation analysis.
- **HITL Inspection Review (`/inspections/[code]`)** — View saved photos with numbered AI polygon overlays, toggle between **AI Overlay** and **Original** photo, confirm/dismiss/reclassify findings, trace missed scratches or dents with **freehand lasso manual annotation**, complete reports, and export branded PDFs.
- **Fleet Management (`/vehicles`) & Inspection History (`/inspections`)** — Add/edit/delete rental vehicles, search and filter inspections by month or status, and export both History and Fleet lists to **CSV** or **PDF**.
- **Inspector Auth & Profile Settings** — Supabase Auth email/password login, Next.js 16 `proxy.ts` route protection, password updates, notification & workspace preferences, English / Indonesian (`EN` / `ID`) localization, and an in-app **About** page.
- **Pluggable YOLO11 AI Backend** — FastAPI + Ultralytics YOLO11 segmentation service (`ai-service/`) connected via `AI_SERVICE_URL` and `AI_SERVICE_TOKEN` (runs locally or hosted on Hugging Face Spaces).

---

## Tech Stack

- **Framework:** Next.js 16 (App Router, Turbopack), React 19, TypeScript
- **Styling:** Tailwind CSS v4, Lucide Icons
- **Backend & Database:** Supabase (PostgreSQL, Row-Level Security, Auth, Private Storage)
- **AI Inference:** Python 3.12, FastAPI, Ultralytics YOLO11 Segmentation (`vehiris_yolo11s_seg.pt`)

---

## Getting Started

### 1. Install Dependencies

```bash
npm install
```

### 2. Set Up Supabase

1. Create a project in [Supabase](https://supabase.com/dashboard).
2. Open **SQL Editor → New query**, paste and run [`supabase/schema.sql`](./supabase/schema.sql).
3. *(Optional)* Run [`supabase/seed.sql`](./supabase/seed.sql) to populate sample data, or [`supabase/cleanup.sql`](./supabase/cleanup.sql) to reset tables for a fresh simulation.
4. Go to **Authentication → Users → Add user** and create an inspector account (check **Auto Confirm User**).

### 3. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your Supabase project credentials (found in **Project Settings → API**):

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here

# Optional: external AI damage-detection service
# AI_SERVICE_URL=http://127.0.0.1:8000
# AI_SERVICE_TOKEN=replace-with-a-long-random-token
```

### 4. Run Locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and sign in with your Supabase inspector account.

---

## Connecting the AI Service (Optional)

If `AI_SERVICE_URL` is unset, inspectors can still save an inspection and its photos. The UI reports that AI is not connected.

When configured, the authenticated Next.js route signs the private photo URLs and calls the Python service. The Python service runs the trained CarDD YOLO11 segmentation checkpoint to detect scratches and dents and returns bounding boxes, confidence scores, and normalized mask polygons stored in `damage_findings.bbox`.

See **[AI service setup](ai-service/README.md)** for local and hosted setup instructions.

---

## Deploying to Vercel

1. Push this repository to GitHub (`.env.local` is gitignored and will not be committed).
2. Import the repository at [vercel.com/new](https://vercel.com/new).
3. In **Project Settings → Environment Variables**, add:
   - `NEXT_PUBLIC_SUPABASE_URL` *(Config)*
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` *(Config)*
   - `AI_SERVICE_URL` *(Secret, optional)*
   - `AI_SERVICE_TOKEN` *(Secret, optional)*
4. Click **Deploy**.

---

## Development Team

| Name | GitHub |
|---|---|
| Putra Abyasa Wedha | [@Abysswdh](https://github.com/Abysswdh) |
| Stella Olivia Setiadi | [@stellaollie](https://github.com/stellaollie) |
| Arga Surya Dharma | [@argasurya02](https://github.com/argasurya02) |
| Ricky Satria Ardana | [@RickySAT](https://github.com/RickySAT) |
| Eoghan David Candra | [@DDDDAVED](https://github.com/DDDDAVED) |

---

<p align="center">
  <img alt="BINUS University School of Computer Science" src="./public/brand/binus-socs.png" height="64" />
</p>

<p align="center">
  <strong>Universitas Bina Nusantara Malang</strong><br />
  Group 1 · School of Computer Science<br />
  <sub>© 2026 VehIRIS. All rights reserved.</sub>
</p>
