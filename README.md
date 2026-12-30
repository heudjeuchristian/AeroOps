# AeroOps — Airport Management System

Full-stack airport operations workspace built with React, TypeScript, Tailwind CSS, Express, Zod, Server-Sent Events (SSE), and the `@google/genai` SDK.

## Workspace Views

- **Runway & Weather Strip + Airport Clock** — Persistent control strip showing active arrival/departure runways, wind, visibility, ceiling, condition (`VFR`/`MVFR`/`IFR`/`LIFR`), Ground Delay Program status, and interactive UTC date/time clock stepping (`-15m`, `+15m`, `+30m`, custom `YYYY-MM-DD` date, or `HH:MM`). Live conditions are passed directly into the AI Ops Copilot.
- **Overview** — On-time performance, active gate utilization, turnaround completion rate, baggage exception rate, upcoming movements, and the dispatch attention queue (including open incidents, unassigned gates, overdue tasks, critical connections, and baggage exceptions).
- **Flight Board (FIDS)** — Live search, terminal/direction/status filters, multi-day UTC schedule sorting, linked incident warnings, inline status updates, multi-select **Bulk Delay / GDP** tool, full-screen **Display mode**, create/edit/delete flight modal with live gate compatibility checks and concurrent-edit warnings, and CSV export.
- **Gate Matrix** — Multi-day timeline allocation (`12–18h`, `08–20h`, `00–24h` presets + date picker) across 14 gates in Terminals A–C, drag-and-drop and click-to-assign controls, unassigned flight holding strip, open incident warnings on linked gates, interactive per-gate **Maintenance** toggles with affected-flight warnings, and server-side overlap rejection across midnight boundaries.
- **Turnarounds** — Per-flight ordered ground checklists with team owners, due/completion timestamps (only incomplete tasks cascade on flight reschedules), multi-day overdue filtering and highlighting, and status cycling (`Pending` → `In Progress` → `Completed`).
- **Baggage & Manifest** — Tag/passenger/flight lookup, create new baggage tags (duplicate tag rejection), full routing scan history, scan event status updates with exception reasons, CSV export, and validated passenger manifest count editing.
- **IRROPS & Connection Risk** — Tracks inbound→outbound transfer banks (passengers, bags, available vs. minimum connect minutes), flags `Missed` / `Critical` / `Tight` / `Safe` risks, CSV export, and supports **Hold +25m**, **Expedite bags**, and **Rebook** actions.
- **Incidents & NOTAMs** — Full CRUD log for non-flight operational events (Runway, Terminal, Baggage System, Security, Weather, Airspace) with optional Terminal/Gate/Flight linking surfaced on Gate Matrix, Flight Board, Attention Queue, Shift Handover brief, and AI Ops Copilot context.
- **Crew & GSE** — Displays shift leads, headcount, and open turnaround workload per ground team, detects wide-body turnaround peaks using epoch timestamps, and manages GSE assignments with maintenance and overlap guards.
- **Analytics & SLA** — Network on-time KPIs, hourly gate utilization chart across operational gates, terminal punctuality breakdown, turnaround SLA by ground team, and airline reliability table.
- **Quick Search (`Cmd/Ctrl+K`)** — Keyboard-accessible jump palette across flights, gates, baggage tags, passengers, and incidents.
- **Audit Log & Rollback** — Timestamped change history across all actions with category filters, role attribution, CSV export, and one-click **Undo** rollback for recent mutations.
- **Shift Handover Brief** — Printable, Markdown-copyable summary modal covering weather, offline gates, unassigned/delayed flights, connection risks, overdue tasks, baggage exceptions, and open incidents.
- **AI Ops Copilot** — Slide-over drawer calling `/api/copilot/plan` to draft structured JSON diff proposals incorporating live weather, runways, gates, connection risks, and open incidents, with explicit **Apply** / **Reject** controls.

## Real-Time Multi-Desk Sync & Desk Roles

- **Live SSE Sync** — `/api/events` broadcasts state revisions and active desk counts in real time across open browser tabs with automatic reconnection.
- **Desk Role Access Control** — Switch between `Duty Supervisor`, `Gate Controller`, `Ramp Lead`, `Baggage Agent`, and `Viewer (Read-Only)` in the sidebar. Permissions are enforced on the server via the `X-AeroOps-Role` header and mirrored in UI controls.

## REST API Endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/events` | Server-Sent Events stream for live multi-desk sync and presence |
| `GET` | `/api/health` | Service status, connected desk count, and `GEMINI_API_KEY` flag |
| `GET` | `/api/state` | Full authoritative airport state |
| `POST` | `/api/reset` | Restore initial seed dataset (`system:reset` role permission) |
| `GET/POST/PATCH/DELETE` | `/api/flights`, `/api/flights/:id` | Flight CRUD with gate compatibility and overlap checks |
| `POST` | `/api/flights/bulk-delay` | Atomically shift multiple flights across midnight with overlap validation and task cascade |
| `POST` | `/api/flights/:id/gate` | Assign/unassign gate with server-side conflict rejection |
| `PATCH` | `/api/gates/:id/maintenance` | Toggle gate between `Operational` and `Maintenance` |
| `PATCH` | `/api/clock` | Advance or set simulated airport UTC clock |
| `PATCH` | `/api/weather` | Update active runways, wind, visibility, condition, and GDP status |
| `GET/PATCH` | `/api/turnarounds`, `/api/turnarounds/:id` | Turnaround checklist reads and status toggles |
| `GET/POST/PATCH` | `/api/baggage`, `/api/baggage/:id` | Baggage lookup, check-in tag creation, and routing event recording |
| `GET/PATCH` | `/api/manifests`, `/api/manifests/:flightId` | Passenger manifest summaries and validated headcount updates |
| `GET/POST/PATCH/DELETE` | `/api/incidents`, `/api/incidents/:id` | Operational incidents & NOTAM log CRUD with optional resource links |
| `GET/PATCH` | `/api/connections`, `/api/connections/:id` | IRROPS connection banks and recovery actions |
| `GET/PATCH` | `/api/equipment`, `/api/equipment/:id` | Crew shift list and GSE assignment/status mutations with maintenance/overlap checks |
| `GET/POST` | `/api/audit`, `/api/audit/:id/undo` | Audit history and snapshot rollback |
| `POST` | `/api/copilot/plan` | Generate a structured `OpsChangeProposal` using Gemini (`gemini-helium`) |
| `POST` | `/api/copilot/proposals/:id/apply` | Atomically validate and apply a pending proposal |
| `POST` | `/api/copilot/proposals/:id/reject` | Mark a pending proposal as rejected |

## Environment Variables

Configure these in `.env` (or AI Studio **Settings > Secrets**):

- `GEMINI_API_KEY` — Required for `/api/copilot/plan`. Kept strictly on the server.
- `PORT` — HTTP server port (defaults to `3000`).

## Scripts

- `npm run dev` — Starts Express server with Vite middleware on port `3000` via `tsx server.ts`.
- `npm run build` — Builds client bundle (`dist/`) and bundles server entry (`dist/server.js`).
- `npm start` — Runs the production server (`node dist/server.js`).
- `npm run lint` — Runs TypeScript type-checking (`tsc --noEmit`).
- `npm test` — Runs domain unit tests (`tests/ops.test.ts`) and Express API integration tests (`tests/api.test.ts`) via Node's built-in test runner and `tsx`.

## Deploying to Vercel

- The repository includes `vercel.json`, `server/vercel.ts`, and `api/index.js` so Vercel serves the built Vite frontend from `dist/` and routes all `/api/*` requests to the Express serverless function (`build/api.js`, generated during `npm run build`).
- Add `GEMINI_API_KEY` under **Project Settings → Environment Variables** in Vercel to enable the AI Ops Copilot.
- On Vercel serverless, state is stored in `/tmp/aeroops-data/aeroops-store.json`, which is ephemeral across cold starts and separate function instances (a persistent cloud database can be plugged in later).

## Known Limitations

- Data is persisted to a single local JSON file (`data/aeroops-store.json`, or `/tmp/aeroops-data/aeroops-store.json` on Vercel) with atomic writes rather than a cloud database (planned for a future release).
- Live multi-desk SSE sync runs on persistent Node.js servers; serverless hosts like Vercel fall back cleanly to single-desk mode without SSE timeouts.
- Desk roles enforce permission boundaries for workflow separation and API checks using the simulator switcher (`X-AeroOps-Role`), without external sign-in/authentication accounts yet.
- Undo snapshots are retained for the 20 most recent reversible mutations to keep state compact.
- Flights, gate timelines, turnaround overdue checks, and connections use multi-day UTC epoch math (`YYYY-MM-DD` + `HH:MM`); turnaround due time labels remain formatted as `HH:MM` UTC.
