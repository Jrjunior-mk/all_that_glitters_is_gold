# TWENDE GREEN — Intelligent Real-Time Waste Management & Plastic Recycling Platform

TWENDE GREEN is a full-stack circular economy operations platform built with **Next.js (App Router, TypeScript)**, **Tailwind CSS**, **Recharts**, **Leaflet (OpenStreetMap)**, **jsPDF**, **XLSX**, and **SQLite (`node:sqlite`)** (with PostgreSQL/Supabase migration schema included at `docs/postgres-schema.sql`).

Configured with Kenyan defaults: **KES** currency, **Africa/Nairobi** timezone, **kg / tonnes**, and **DD/MM/YYYY** date formatting.

## Core Capabilities

1. **Role-Based Authentication & Isolation (RBAC)**:
   - `SUPER_ADMIN`, `COLLECTION_AGENCY`, `RECYCLING_COMPANY`, `ENVIRONMENTAL_ORG`, `CUSTOMER`, `VOLUNTEER`.
2. **Complete 8-Stage Recycling Lifecycle**:
   - Waste Collection (`Gross - Tare = Net Weight`) → Verification & Atomic Inventory Credit → Receiving → Sorting → Shredding → Cleaning → Press Moulding (Recycled Boards) → Finished Furniture Manufacturing → Sales, Invoices & Payments.
3. **18-Module Operations Dashboard**:
   - Real-time SSE updates, 15 KPI cards, 10 interactive Recharts analytics charts, GPS truck & hub map, configurable carbon estimation engine, community events & volunteers, PDF/Excel exports, audit trails, and IoT weighbridge API (`/api/iot/weighbridge`).

## Sample Demonstration Accounts

All sample accounts use password `Twende@2026` (clearly labelled as sample data inside the application):

- `admin@twendegreen.co.ke` (Super Administrator)
- `agency@twendegreen.co.ke` (Waste Collection Agency)
- `recycling@twendegreen.co.ke` (Recycling Company)
- `environment@twendegreen.co.ke` (Environmental Organization)
- `customer@twendegreen.co.ke` (Customer)
- `volunteer@twendegreen.co.ke` (Community Volunteer)

## Local Development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).
