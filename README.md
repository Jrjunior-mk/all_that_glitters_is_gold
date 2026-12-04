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

## Service Requests (Customers & Collection Agencies → Recycling Companies)

A new **Requests** module (`/dashboard/requests`) lets customers and collection agencies ask recycling companies for help, and lets recycling companies answer.

| Who | Can do |
| --- | --- |
| Customer | Raise a **Waste Pickup**, **Plastic Availability**, or **Recycled Product Enquiry** request |
| Collection Agency | Raise a **Delivery Slot Booking** or **Plastic Availability** request |
| Recycling Company | See open requests, **accept** (confirm a date + reply), **decline** (reason required), reply in the thread, and mark accepted requests **completed** |
| Requester | Track status, read replies, reply back, or cancel while the request is open |

How it behaves:

- A request is broadcast to every recycling company. The first to accept wins (atomic compare-and-set, so two companies cannot both accept).
- A decline only hides the request from that company. The request becomes **Declined** once every active recycling company has declined; until then it stays open for the others.
- Recycling companies never see each other's questions, quotes or decline reasons; only the requester sees all replies.
- Replies, acceptances and declines create **private notifications** (`notifications.target_user_id`) for the other side, and push a live refresh over the existing SSE stream.
- Existing databases upgrade automatically (new tables + the `target_user_id` column are added on first start) and get three sample requests.

Try it with the sample accounts: log in as `customer@…` and submit a pickup request, then as `recycling@…` to accept or decline it, then back as the customer to read the reply.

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
