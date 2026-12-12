# 💧 JalDristhi (जलदृष्टि)

**Report. Prioritize. Repair. Verify.**

A mobile-friendly, low-bandwidth bilingual (**English / हिंदी**) rural water-point monitoring, voice-enabled complaint triage, repair verification, and water-quality tracking web application built around a simulated village dataset (**Rampur**).

![React](https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react)
![Leaflet](https://img.shields.io/badge/Leaflet-1.9.4-199900?style=flat-square&logo=leaflet)
![Gemini](https://img.shields.io/badge/Google%20Gemini-%40google%2Fgenai-4285F4?style=flat-square&logo=google)
![Hackathon Prototype](https://img.shields.io/badge/Status-Hackathon%20Prototype-1565C0?style=flat-square)
![Demo Data](https://img.shields.io/badge/Dataset-Rampur%20Demo%20Data-f97316?style=flat-square)

> **[Insert Project Banner / App Screenshot Here]**
>
> **Live Demo:** `[Insert Live Demo Link Here]` · **Demo Video:** `[Insert Demo Video Link Here]`

---

## Table of Contents

1. [The Problem](#-the-problem)
2. [Our Solution](#-our-solution)
3. [End-to-End Workflow](#-end-to-end-workflow)
4. [How the Key Systems Work](#-how-the-key-systems-work)
5. [AI Integration (Gemini)](#-ai-integration-gemini)
6. [Tech Stack & Architecture](#-tech-stack--architecture)
7. [User Roles and Demo Accounts](#-user-roles-and-demo-accounts)
8. [Analytics, Overdue Alerts & Reports](#-analytics-overdue-alerts--reports)
9. [Showcase Case Study (HP-004)](#-showcase-case-study-hp-004)
10. [Seed Data Overview](#-seed-data-overview)
11. [Project Structure](#-project-structure)
12. [Running Locally](#-running-locally)
13. [Limitations](#-limitations)
14. [Future Scope](#-future-scope)
15. [Demo & Screenshots](#-demo--screenshots)
16. [Team & Acknowledgements](#-team--acknowledgements)

---

## 🚰 The Problem

In many rural communities, shared hand pumps, borewells, community taps, and public wells fail silently or stay broken for weeks because of simple coordination gaps:

- **Lost or informal complaints:** Verbal complaints to local representatives lack tracking IDs, timelines, or proof of resolution.
- **Duplicate queue clutter:** When one busy hand pump breaks, multiple villagers report the same failure separately, creating noise instead of highlighting community impact.
- **No transparent prioritization:** Critical sources with no nearby alternative water often sit in the same queue as minor tap drips.
- **Premature closure:** Repairs are sometimes marked "completed" on paper even when the pump still does not deliver water.
- **Missing maintenance & quality records:** Without per-source repair history and scheduled water-quality tracking, repeat failures go unnoticed.

---

## 💡 Our Solution

> **"JalDristhi doesn't just collect complaints. It identifies the most urgent water problems, reduces duplicate and misleading reports, connects communities with responsible authorities, and tracks every repair until the issue is actually resolved."**

Key capabilities implemented in this prototype:

- **Mobile-First Water Blue & Warm Orange UI:** Built with clear `Outfit` + `Plus Jakarta Sans` + `Noto Sans Devanagari` typography, high-contrast water-blue (`#1565C0`) and orange (`#F97316`) actions, and `44px+` touch targets designed for smartphone users in villages.
- **Interactive Village Water Map & QR Pages:** All 12 Rampur water points appear on a Leaflet OpenStreetMap view (`#/map`) with status pins, filters, and scannable QR pages (`#/wp/:id`) showing total complaints, repair history, and quality status.
- **Accessible Community Reporting + Bilingual Voice Assistant:** Villagers (`community` role) can submit complaints in Hindi, Hinglish, or English using a 1-tap compressed Voice Complaint Assistant, or via large problem icons (`#/report`). Volunteers (`Jal Mitra`) can also file on behalf of villagers.
- **Low-Network Rural Efficiency:** Compresses uploaded photos (`480px` max, JPEG `0.58`), records `16 kbps` Opus voice clips, caches Firestore locally (`persistentLocalCache`), enforces `10–22s` request timeouts, skips heavy server TTS on `2g`/`saveData` connections, and saves offline submissions safely to IndexedDB.
- **Rule-Based Duplicate Linking:** Automatically detects similar active reports within 14 days on the same water point and offers **Support Existing** instead of creating clutter.
- **Transparent Priority Engine:** Deterministic rules classify every water point into `CRITICAL`, `HIGH`, `MEDIUM`, or `LOW`, explicitly flag missing field data, and log any Admin overrides in an audit trail.
- **Community-Gated Closure:** Technicians submit completion reports and parts replaced, moving tickets to `Awaiting Community Verification`. Only community confirmation marks a repair `Resolved`; marking `Still Not Working` moves it to `Reopened`.
- **Analytics, Overdue Deadlines & Water Quality:** Gram Panchayat Admin, PHED, and BWMU can track monthly complaint vs. resolution trends across 5+ months of predefined demo history, overdue repairs, pending water-quality tests, and export CSV reports (`#/analytics`).

---

## 🔄 End-to-End Workflow

### Process Flowchart

```mermaid
flowchart TD
    A[Villager or Jal Mitra Reports Issue<br/>Voice / Icon Form / Offline Queue] --> B{Similar Active Report<br/>Within 14 Days?}
    B -->|Yes - Support Existing| C[Add SupportingReport<br/>Increment independentReportCount]
    B -->|No / Submit Separate| D[Evidence Check<br/>SHA-256 Hash + 150m GPS Check]
    D -->|Flagged| E[Under Verification<br/>Admin Manual Review]
    D -->|Clean| F[Submitted / Verified Queue]
    E --> F
    C --> G[Rule-Based Priority Engine<br/>CRITICAL / HIGH / MEDIUM / LOW]
    F --> G
    G --> H[Gram Panchayat Admin Assigns<br/>PHED or BWMU + Target Date]
    H --> I[Department Authority Accepts<br/>& Dispatches Worker]
    I --> J[Repair In Progress<br/>Completion Report + Parts + Photo]
    J --> K[Awaiting Community Verification]
    K -->|Verified Working| L[Resolved<br/>Water Point Updated]
    K -->|Still Not Working| M[Reopened<br/>Escalates in Priority & History]
    M --> H
    L --> N[Permanent Repair History &<br/>Monthly Analytics]
```

### Complaint Status State Machine

Every transition is enforced centrally by `transitionComplaintStatus` in `src/utils/workflow.ts` and appends an immutable entry to `auditLog`:

```mermaid
stateDiagram-v2
    [*] --> Submitted
    Submitted --> Under_Verification: Admin review / flagged evidence
    Submitted --> Verified: Admin verifies
    Submitted --> Rejected: Reason required
    Submitted --> Duplicate: Linked to original ID

    Under_Verification --> Verified: Evidence cleared
    Under_Verification --> Rejected: Invalid evidence + reason
    Under_Verification --> Duplicate: Linked to original ID

    Verified --> Assigned: Dept + Target Date set
    Verified --> Rejected: Reason required
    Verified --> Duplicate: Linked to original ID

    Assigned --> Accepted: Authority accepts job
    Assigned --> Assigned: Reassign dept / target date
    Assigned --> Rejected: Reason required
    Assigned --> Duplicate: Linked to original ID

    Accepted --> In_Progress: Worker starts repair
    Accepted --> Rejected: Reason required

    In_Progress --> Awaiting_Community_Verification: Completion report required

    Awaiting_Community_Verification --> Resolved: Community marks Working
    Awaiting_Community_Verification --> Reopened: Community marks Still Not Working

    Reopened --> Assigned: Re-assign department
    Reopened --> Under_Verification: Re-check evidence
    Reopened --> Verified: Mark ready for dispatch
    Reopened --> Rejected: Reason required
    Reopened --> Duplicate: Linked to original ID

    Resolved --> [*]
    Rejected --> [*]
    Duplicate --> [*]
```

### Plain-Language Step-by-Step Flow

1. **Report:** A villager (or `Jal Mitra` volunteer) picks a water point, speaks or selects the problem type, optionally attaches a photo/GPS, and submits. If offline, the complaint enters the IndexedDB queue.
2. **Duplicate Check:** Before saving, `findDuplicateCandidates` checks if an unresolved issue for the same water point already exists within 14 days so the villager can add a **Supporting Report** instead of duplicating work.
3. **Evidence Review:** `evaluateSuspiciousFlags` checks photo SHA-256 hashes, GPS distance from the water point (`> 150 m`), and optional AI photo notes. Flagged complaints are never deleted automatically — they go to `Under Verification` for Admin review.
4. **Prioritization:** `assessWaterPointPriority` ranks every water point from `CRITICAL` to `LOW` using deterministic rules.
5. **Assignment & Repair:** Gram Panchayat Admin assigns `PHED` or `BWMU` with a target completion date. The assigned department accepts the job, names a technician, records work in progress, and logs parts replaced + completion notes.
6. **Community Verification:** The complaint pauses at `Awaiting Community Verification` until a community member or volunteer verifies whether water is working (`Resolved`) or broken (`Reopened`).
7. **Permanent History:** Completed and failed attempts remain stored inside `repairHistory` on each complaint and water-point detail page (`#/wp/:id`).

---

## ⚙️ How the Key Systems Work

### 1. Smart Repair Priority Engine (`src/utils/priorityEngine.ts`)

The priority engine is **100% deterministic, rule-based, and explainable** (not AI). Ordered rules run per water point — **first matching level wins**:

| Priority Level | Exact Trigger Rules (First Match Wins) | Factors Considered |
| :--- | :--- | :--- |
| **CRITICAL** | Water point is `not_working` AND `alternativeSource === 'none'`; **OR** latest verified quality test has `seriousFail === true`; **OR** `not_working` with `activeReportCount >= 3` and `alternativeSource !== 'available'` | Disruption status, verified alternative water access, verified lab quality failure, active independent reports |
| **HIGH** | Water point is `not_working`; **OR** `breakdowns90d >= 3` (complaints + failed repair attempts in last 90 days); **OR** `activeReportCount >= 2`; **OR** at least one active complaint is overdue past `targetDate` | Breakdown status, 90-day repeat failures/reopenings, community report count, missed repair deadlines |
| **MEDIUM** | Status is `under_maintenance` or `quality_concern`; **OR** active complaint category is `Leakage`, `Low Supply`, `Mechanical Failure`, or `Broken Tap` | Partial disruption, leakage, mechanical issues, pending quality observation |
| **LOW** | Operational water flow with minor (`Other`) or no active complaints | Routine preventive monitoring |

- **Handling Unknown Data:** If `alternativeSource === 'unknown'`, `peopleServed === null`, or no verified quality test was recorded within 180 days, the engine adds explicit `"Unknown - needs verification"` / `"Test due"` entries to `missingInfo` and **never treats unknown fields as confirmed**.
- **Admin Priority Override:** Gram Panchayat Admin can override priority on an active complaint with a mandatory written reason; the override and timestamp are recorded in both `priorityOverride` and `auditLog`.

### 2. Duplicate Complaint Detection (`src/utils/duplicateDetection.ts`)

- **Rules:** Checks existing complaints on the **same `waterPointId`** that are unresolved (not `Resolved`, `Rejected`, or `Duplicate`), created within the **last 14 days**, belonging to the same category or category group (`supply_failure`, `leak_tap`, `quality`, `other`), and sharing normalized English/Hindi/Hinglish keywords (or same category for short descriptions).
- **User Choice:** When a match appears, the reporter chooses either **Support Existing** (creates a `SupportingReport` and increments `independentReportCount`, while preventing the same user from voting twice) or **Submit Separate**.
- **Why Duplicates Are Kept/Counted:** Separate supporting reports preserve community demand signals for priority scoring without clogging repair queues. Admins can also manually mark redundant tickets as `Duplicate` linked to the original ID.

### 3. Evidence Verification (`src/utils/evidence.ts`)

- **Low-Bandwidth Client Image Processing & Hashing:** Photos are resized in browser `<canvas>` (`maxDim = 480px`, JPEG quality `0.58`) to reduce mobile upload size, then hashed using the Web Crypto API (`crypto.subtle.digest('SHA-256', ...)`).
- **Automated Checks:**
  - Flags an exact repeated `photoHash` matching any existing complaint.
  - Computes Haversine distance between attached GPS coordinates and the registered water point; flags distances **`> 150 meters`**.
  - Notes advisory AI photo mismatches if triggered.
- **Manual Review & Limitations:** Flagged submissions move to `Under Verification` for Gram Panchayat Admin to inspect, request more information, verify, or reject (with required reason). Hashes only detect byte-identical re-uploads after resizing and cannot verify photo capture date, tampering, or real-world authenticity.

### 4. Deadline Reminders & Escalation (`src/context/JalMitraContext.tsx`)

- **Central Demo Clock:** `currentTime` (`Date.now() + state.clockOffsetMs`) drives all SLA checks. From **Demo Controls** in the top bar, anyone can advance time by **+1 Day** or **+3 Days** or reset the clock.
- **Alerts & Escalation:**
  - Active complaints within 24 hours of `targetDate` emit a `deadline_reminder` notification for the assigned authority and Admin.
  - Once `currentTime > targetDate`, `isComplaintOverdue` becomes `true`, raising an `overdue_escalation` notification to Admin and the assigned department, displaying red **Deadline Alert** badges across the Queue, Water Point page, and Analytics Overdue Maintenance panel, and lifting water-point priority to at least `HIGH`.

### 5. Community Repair Verification (`src/utils/workflow.ts`)

- Field workers cannot jump directly from `In Progress` to `Resolved`. Submitting a completion report moves the complaint to **`Awaiting Community Verification`** and appends an entry to `repairHistory`.
- A Community Member or `Jal Mitra` volunteer inspects the water point and clicks either:
  - **Verified Working** → marks complaint `Resolved` and restores water point status to `working` (unless another active issue remains).
  - **Still Not Working** → marks complaint `Reopened`, marks that repair attempt `Still Not Working`, clears active worker assignment for re-dispatch, and increments 90-day repeat-failure counters.

### 6. Water Quality Monitoring (`src/pages/QualityPage.tsx`)

- **Tracked Parameters:** `pH`, `TDS (mg/L)`, `Turbidity (NTU)`, `Fluoride (mg/L)`, and `Bacterial Result` (`Pass`, `Fail`, `Pending`).
- **Status Types:** `Verified Test Result`, `Requires Further Testing`, `Community Quality Concern`, `Test Due`.
- **Role Control:** Only **PHED Authority** (`canVerifyWaterQuality: true`) and **Gram Panchayat Admin** can submit `Verified Test Result` or `Requires Further Testing` entries. Community members, volunteers, and BWMU can only log **`Community Quality Concern`** observations — complaints never count as verified contamination and never automatically mark a source as lab-failed without an authorized test.
- **Pending & 180-Day Cycle (`getWaterPointQualityPendingInfo`):** Highlights water points with no test recorded, failed re-tests, open community concerns, explicit `Test Due` records, or last verified test older than 180 days.

### 7. Low-Network Efficiency & Offline Reporting (`src/utils/offlineQueue.ts`, `src/firebase.ts`, `src/services/aiClient.ts`)

- **Instant Local Save + Non-Blocking Cloud Sync:** When submitting online (`ReportPage.tsx`), `JalMitraContext` updates local state and `localStorage` immediately and bounds Firestore cloud writes (`Promise.race` at `2.5s`) so weak or disconnected networks never leave the **Submit** button stuck on `"Submitting..."`. On success, the form clears, shows **`✓ Submitted!`**, and displays a direct **`View in My Reports →`** button.
- **IndexedDB Queue:** When offline (`!navigator.onLine` or **Simulate Offline** is toggled on), submitted complaints save into browser IndexedDB (`jalmitra_offline_db` → `pending_complaints`) with a unique `submissionId` and trackable sync states (`Saved Offline`, `Waiting to Sync`, `Syncing`, `Synced`, `Sync Failed - Retry`).
- **Low-Data Safeguards:**
  - Resizes photos to `480px` (`0.58` JPEG) and caps voice recordings to compressed `16 kbps` Opus (`audio/webm;codecs=opus`) / `audio/mp4`.
  - Enables Firestore `persistentLocalCache()` (`src/firebase.ts`) to avoid re-downloading village documents on repeat visits.
  - Wraps all `/api/ai/*` calls with `AbortController` timeouts (`12s` advisory helpers, `10s` TTS, `22s` voice STT/NLU) and skips server TTS calls on `navigator.connection.saveData` or `2g` / `slow-2g` networks.
- **Duplicate Prevention on Sync:** Before committing queued submissions back into state or Firestore, `syncOfflineQueue` checks `submissionId` to avoid creating duplicate records on retry.
- **Map Tile Note:** Cached local data works offline, while live **OpenStreetMap** raster tiles in Leaflet require internet connectivity.

### 8. In-App Notifications (`src/context/JalMitraContext.tsx`)

Notifications are **in-app only** (visible in the top-bar bell drawer, filtered by user role, department, or user ID) and fire on:
- `new_complaint` / `suspicious_report`
- `duplicate` (supporting report added or admin-linked duplicate)
- `assignment`, `acceptance`, `repair_start`, `completion`
- `verification` (resolved or more info requested) and `reopening`
- `deadline_reminder` (within 24h) and `overdue_escalation` (past target date)
- `quality_test_needed` (community concern logged or serious lab threshold fail)

---

## 🤖 AI Integration (Gemini)

All Gemini calls run **server-side** in `server.ts` using `@google/genai` so API keys never reach the browser.

| Feature | What Gemini Does | Where It Appears in the App | Human Control |
| :--- | :--- | :--- | :--- |
| **Photo Check** (`/api/ai/photo-check`, `gemini-4-hydrogen`) | Checks if an uploaded image looks like a water point, summarizes visible damage, and compares it against the text description | Report Form (`#/report`) -> Evidence section | Advisory badge only; suspicious mismatches route to manual Admin review |
| **Suggest Category** (`/api/ai/suggest-category`, `gemini-4-hydrogen`) | Suggests one of the 8 complaint categories and advisory severity from English/Hindi/Hinglish text | Report Form (`#/report`) -> **"Suggest Category"** button | Reporter confirms or overrides category before submitting |
| **Semantic Duplicate Hint** (`/api/ai/duplicate-hint`, `gemini-4-hydrogen`) | Compares a new complaint description semantically against open issues on the same pump (even across Hindi/English) | Report Form (`#/report`) -> Duplicate modal | Reporter decides **Support Existing** vs **Submit Separate** |
| **Translate & Summarize** (`/api/ai/translate-summarize`, `gemini-4-hydrogen`) | Translates complaint text between English and Hindi (Devanagari) and creates a 1-line supervisor summary | Complaint cards in Queue (`#/queue`) | Original text always stays visible alongside AI translation |
| **Voice Complaint Speech + NLU** (`/api/ai/voice-complaint`) | Normalized audio (`ffmpeg` `highpass` + `loudnorm`) goes through a 3-tier Hindi/Hinglish/English pipeline (`gemini-3.5-transcribe` → `gemini-3.5-flash-lite` → direct `gemini-4-hydrogen` audio+NLU fallback) to transcribe speech and map it to a Rampur water point & category | Report Form (`#/report`) — **Community Members only** | Reads back detected pump & issue; requires villager confirmation (`Yes, Submit` or spoken confirmation) |
| **Voice Assistant Read-Back** (`/api/ai/tts`, `gemini-3.8-flash-lite-tts` on `v1beta`) | Generates slow, clear Hindi/English audio responses for villagers (skipped on `2g`/`saveData`) | Report Form (`#/report`) — Voice Assistant | Mute toggle and visual confirmation buttons always available |

### What AI Does NOT Do

- **Never sets priority levels** — Priority (`CRITICAL` / `HIGH` / `MEDIUM` / `LOW`) is computed strictly by `priorityEngine.ts`.
- **Never rejects or deletes complaints** — Only Gram Panchayat Admin can reject complaints, and a written reason is mandatory.
- **Never creates water-quality results** — Only PHED / Admin users can log verified water-quality tests.
- **Never accuses anyone of dishonesty** — Photo and GPS flags are neutral review prompts.
- **Cannot prove a photo is authentic** — Visual AI checks cannot verify when or where a photo was taken.

### Fallback Behavior

- If `GEMINI_API_KEY` is missing, the network fails, or a Gemini endpoint returns an error, every feature falls back cleanly to manual controls (icon buttons, manual category pickers, rule-based duplicate checks, and original complaint text).
- For voice input, the primary **Tap Here & Speak** button uses compressed **`MediaRecorder` (`16 kbps` Opus) + passive `AnalyserNode` mic meter** and sends audio reliably through the 3-tier server pipeline (avoiding browser/iframe `SpeechRecognition` dropouts), while **Live Browser Mic** and **1-Tap Quick-Say Sample Phrases** remain available as secondary options.
- If Gemini TTS hits its daily free-tier limit (`429`), offline mode is active, or the device is on a slow `2g`/`saveData` connection, voice playback automatically switches to browser `window.speechSynthesis`.

> **"AI assists, rules decide, humans verify."**

---

## 🛠️ Tech Stack & Architecture

### Technologies Used

| Technology | Category | What We Use It For |
| :--- | :--- | :--- |
| **React 19** & **TypeScript 7** | Frontend Framework | Hash-routed SPA UI, role views, state hooks, strict typing |
| **Vite 8** | Build Tool | Fast development bundling and production build (`dist/`) |
| **Tailwind CSS 4** (`@tailwindcss/vite`) | Styling | Utility-first responsive layout and accessible contrast styling |
| **Leaflet 1.9.4** + **OpenStreetMap** | Mapping | Interactive Rampur village map (`#/map`) with color-coded markers |
| **Recharts 3.11** | Data Visualization | Monthly complaints vs. resolution bar chart and status breakdown charts (`#/analytics`) |
| **QRCode (`qrcode` 1.5.4)** | Utilities | Generates scannable QR codes linking directly to `#/wp/:id` |
| **Lucide React** & **Motion** | Icons & UI Motion | Clear iconography for low-literacy forms and transitions |
| **IndexedDB** (`jalmitra_offline_db`) | Offline Storage | Persists offline complaint submissions with sync state and retry safety |
| **`localStorage`** (`jaldristhi_store_v2`) | Client Persistence | Persists village state (`version: 2`), portal session (`jaldristhi_portal_uid`), and demo clock offset |
| **Web Crypto API** | Browser Cryptography | Computes SHA-256 hashes of resized `480px` complaint images (`crypto.subtle.digest`) |
| **MediaRecorder & Web Audio API** | Compressed Voice Capture | Records `16 kbps` Opus (`audio/webm`) / `audio/mp4` audio + live `AnalyserNode` meter, with `SpeechRecognition` & `speechSynthesis` fallbacks |
| **Express 4** + **`tsx`** + **`ffmpeg`** | Backend Server | Serves the Vite app, `/api/ai/*` proxy routes, and audio normalization (`highpass=f=70,loudnorm=I=-16:TP=-1.5:LRA=11`) |
| **Google Gemini (`@google/genai` 3.9)** | AI Services | Multimodal photo check, 3-tier Hindi/English STT + NLU (`gemini-3.5-transcribe` / `3.5-flash-lite` / `4-hydrogen`), translations & TTS |
| **Firebase 13 (Auth + Firestore)** | Optional Cloud Sync | Optional Google Sign-In and Firestore `persistentLocalCache()` live sync (`src/services/firestoreSync.ts`) |

### System Architecture

```mermaid
flowchart LR
    subgraph Browser["Browser SPA (React + TypeScript)"]
        UI["UI Pages<br/>Map / Report + Voice / Queue / Quality / Analytics / Login"]
        Store["JalMitraContext<br/>Unified State + Demo Clock + Auth"]
        Logic["Deterministic Rule Modules<br/>priorityEngine.ts · duplicateDetection.ts · workflow.ts · evidence.ts"]
        LocalDB["Local Persistence<br/>localStorage + IndexedDB (offlineQueue.ts)"]
        UI <--> Store
        Store <--> Logic
        Store <--> LocalDB
    end

    subgraph Server["Node.js + Express (server.ts :3000)"]
        API["/api/ai/* Proxy Routes<br/>+ ffmpeg Audio Normalization"]
    end

    subgraph External["External Services"]
        OSM["OpenStreetMap Tiles<br/>(Leaflet)"]
        Gemini["Google Gemini API<br/>(@google/genai)"]
        Firestore["Cloud Firestore + Google Auth<br/>(Optional Live Sync)"]
    end

    UI -->|Map Tiles| OSM
    UI -->|AI & Voice Requests| API
    API -->|Server-side Key| Gemini
    Store <-->|Optional Sync via Sign-In| Firestore
```

---

## 👥 User Roles and Demo Accounts

All protected portals (`#/report`, `#/queue`, `#/analytics`) require signing in on **`#/login`** (`Map`, `Water Points`, and `Water Quality` can be browsed read-only before login).

| Role | What They Can Do | Demo Account (ID / Password) |
| :--- | :--- | :--- |
| **Community Member** *(Villager)* | Report issues via **Hindi/English Voice Assistant** or icon form, support duplicates, verify repairs (`Working` / `Still Not Working`), log community quality concerns, track status progression (`#/queue`, `#/wp/:id`) | `ravi@rampur` / `ravi123` *(Ravi Kumar)*<br>`sunita@rampur` / `sunita123` *(Sunita Devi)* |
| **Village Volunteer** *(`Jal Mitra`)* | Submit complaints on behalf of villagers, register new water points on `#/map`, verify repairs, log quality concerns | `meena@rampur` / `mitra123` *(Meena)* |
| **Gram Panchayat Admin** *(Supervisor)* | Verify/flag evidence, mark duplicates, reject with reason, override priority with reason, assign `PHED` / `BWMU` with target date, view **Analytics & Monthly Reports (`#/analytics`)**, monitor overdue escalations, add verified quality tests | `admin@rampur` / `admin@2026` *(Gram Panchayat Admin)* |
| **Department Authority (`PHED`)** | Accept assigned jobs, dispatch workers, submit completion reports & photos, log **Verified Water Quality Lab Tests**, view **Analytics & Monthly Reports (`#/analytics`)** | `phed@rampur` / `phed@2026` *(Suresh Verma - PHED)* |
| **Department Authority (`BWMU`)** | Accept assigned mechanical/tap/pipe jobs, assign field workers, submit completion reports & photos, view **Analytics & Monthly Reports (`#/analytics`)** *(cannot mark verified lab quality tests)* | `bwmu@rampur` / `bwmu@2026` *(Anita Sharma - BWMU)* |

- **Who Sees Analytics & Monthly Reports (`#/analytics`):** Restricted to **Gram Panchayat Admin**, **PHED**, and **BWMU** in navigation.
- **Who Sees Complaint Status Progression & Deadline Alerts:** Visible across **all portals** (`#/queue` and `#/wp/:id`) via the 5-stage visual stepper (`Submitted → Verified → Assigned → In Progress → Resolved`) plus Reopened/Duplicate/Rejected states and red `Deadline Alert` badges.
- **Demo Controls (Top Bar):** Includes **Demo Clock (`+1 Day`, `+3 Days`, `Reset Clock`)**, **Simulate Offline** toggle, and **Reset Demo Data** (clears `localStorage` & IndexedDB back to fresh Rampur seed state).
- **Optional Cloud Firestore Sync:** On `#/login`, signing in with Google connects `cloudConnected` Firestore listeners (`subscribeVillageCollections`) so complaints filed in one portal appear live across devices; **Upload Sample Village Data to Cloud / Reset Cloud Sample Data** populates Firestore.

---

## 📊 Analytics, Overdue Alerts & Reports

Available to **Gram Panchayat Admin**, **PHED**, and **BWMU** on `#/analytics`, with per-point visibility on `#/wp/:id` and `#/quality`:

- **Monthly Complaints & Resolution Chart:** Interactive 3-series Recharts `BarChart` comparing **Total Complaints Came**, **Resolved**, and **Open / Pending** by calendar month, paired with a Monthly History Summary Table (Total, Resolved, Open, and Resolution %).
- **Maintenance Overdue Panel & Deadline Alerts:** Highlights active repairs past `targetDate` with exact `days overdue`, assigned department (`PHED` / `BWMU`), worker name, and 1-click links to the complaint/water point.
- **Water Quality Tests Pending Panel:** Lists water points missing a verified test within 180 days, marked `Test Due`, awaiting re-test after failed lab thresholds, or holding an open `Community Quality Concern`.
- **Per-Water-Point Summary (`#/analytics` & `#/wp/:id`):** Displays Total Complaints, Resolved Complaints, Maintenance Repairs Logged (`repairHistory`), Latest Water Quality status, Computed/Effective Priority, and explicit **Priority Factors**.
- **Downloadable CSV Reports:** One-click export of **`jaldristhi-rampur-complaints-<window>.csv`** (full filtered complaint log with repair counts and overdue flags) and **`jaldristhi-rampur-monthly-report-<window>.csv`** (monthly totals, status counts, and priority summary).

---

## 📍 Showcase Case Study: HP-004

**`HP-004` — Harijan Basti Hand Pump (Ward 2)** demonstrates JalDristhi's core mechanisms in the default seed state:

1. **Repeat Breakdown History:** Contains two resolved historical repairs (`JAL-2026-0001` from 62 days ago and `JAL-2026-0002` from 31 days ago) plus an active **Reopened** complaint (`JAL-2026-0003`) after Sunita Devi reported the cylinder fix failed again (`Still Not Working`).
2. **Duplicate Protection in Action:** A second complaint (`JAL-2026-0004`) by Ravi Kumar is linked as `Duplicate` of `JAL-2026-0003`, alongside supporting report `SUP-001` by Meena, bringing `independentReportCount` to `3`.
3. **Why It Ranks `CRITICAL`:** `HP-004` is `not_working`, its `alternativeSource` is verified as `'none'`, it has `3` active independent reports, 3 breakdowns in 90 days, and `JAL-2026-0003` is past its `targetDate` (overdue).

---

## 📦 Seed Data Overview

Exact initial counts created by `createSeedState()` (`version: 2`) in `src/data/seedData.ts`, loaded automatically on first visit so Analytics & Monthly Reports work out of the box:

| Entity | Count | Details in Initial Rampur Dataset |
| :--- | :--- | :--- |
| **Water Points** | **12** | `HP-001`..`HP-012` across Wards 1–4 (4 Hand Pumps, 3 Borewells, 3 Community Taps, 2 Public Wells) |
| **Complaints** | **24** | `JAL-2026-0001`..`JAL-2026-0024` spanning **5+ months** (`142 days` ago to `6 hours` ago): **12 Resolved**, **4 Overdue Active**, **2 Under Verification** (suspicious photo hash / 740m GPS distance), **1 Reopened**, **1 Duplicate**, **1 Rejected**, **1 Awaiting Community Verification**, **2 Assigned**, **1 Accepted**, **1 In Progress**, **1 Submitted**, **1 Verified** |
| **Supporting Reports** | **3** | `SUP-001`..`SUP-003` supporting `JAL-2026-0003`, `0005`, `0007` |
| **Water Quality Records** | **9** | `WQ-001`..`WQ-009`: 5 `Verified Test Result` (Pass), 1 `Requires Further Testing` (`HP-005` bacterial fail), 1 `Community Quality Concern` (`HP-010`), 2 `Test Due` (`HP-006`, `HP-007`). Together with 3 untested points (`HP-009`, `011`, `012`), **7 of 12** water points are flagged pending/due testing |
| **Notifications** | **5** | `NOTIF-001`..`NOTIF-005` covering reopening, suspicious hash, verification ready, overdue escalation, and quality test needed |
| **Departments & Demo Users** | **2 Depts / 6 Users** | `PHED` (`2` workers) & `BWMU` (`2` workers); 2 Community, 1 Volunteer, 1 Admin, 2 Authority accounts |

---

## 📁 Project Structure

```text
/
├── server.ts                          # Express backend, Vite dev middleware, /api/ai/* & ffmpeg
├── firestore.rules                    # Firestore security rules for optional Cloud Sync
├── firebase-applet-config.json        # Firebase project configuration
├── package.json                       # Dependencies & npm scripts
├── README.md                          # Project documentation
└── src/
    ├── App.tsx                        # Hash router (#/, #/login, #/map, #/report, #/queue, #/quality, #/analytics, #/wp/:id)
    ├── firebase.ts                    # Firebase App, Auth, and Firestore setup
    ├── context/
    │   └── JalMitraContext.tsx        # Central state store, demo clock, auth, IndexedDB/localStorage & Firestore sync
    ├── data/
    │   └── seedData.ts                # 12 Rampur water points, 24 multi-month complaints, 9 quality records, 6 users
    ├── i18n/
    │   └── translations.ts            # Bilingual English & Hindi (Devanagari) strings
    ├── types/
    │   └── jalmitra.ts                # TypeScript domain models & union types
    ├── services/
    │   ├── aiClient.ts                # Client wrapper for /api/ai/* endpoints
    │   └── firestoreSync.ts           # Firestore listeners, seeding & cloud mutations
    ├── utils/
    │   ├── priorityEngine.ts          # Deterministic CRITICAL/HIGH/MEDIUM/LOW rules + quality pending helper
    │   ├── duplicateDetection.ts      # 14-day category-group & bilingual synonym duplicate detector
    │   ├── workflow.ts                # Centralized status transitions & immutable audit log writer
    │   ├── evidence.ts                # Image resize (<canvas>), Web Crypto SHA-256, Haversine GPS distance
    │   └── offlineQueue.ts            # IndexedDB pending complaint store
    ├── components/
    │   ├── AppShell.tsx               # Sidebar/mobile nav, role-gated Analytics, language switcher, Demo Controls, Bell drawer
    │   ├── VillagerVoiceAssistant.tsx # Community-only Hindi/English speech recognition + Gemini NLU & playback
    │   ├── StatusVisuals.tsx          # Priority badges, 5-stage workflow stepper, quality tags, overdue badges
    │   ├── QrCodeBox.tsx              # QR code generator for individual water points
    │   └── ErrorBoundary.tsx          # React error fallback wrapper
    └── pages/
        ├── LandingPage.tsx            # Village overview & quick links
        ├── LoginPage.tsx              # Password portal login & optional Google Cloud Firestore sync
        ├── MapPage.tsx                # Leaflet OpenStreetMap water-point map & point registration
        ├── ReportPage.tsx             # Community Voice Assistant + icon complaint form + duplicate modal
        ├── WaterPointPage.tsx         # Point details, per-point complaint/maintenance counts, QR code, repair history
        ├── QueuePage.tsx              # Role-scoped complaint workspace with status stepper, admin triage & field repairs
        ├── QualityPage.tsx            # Pending quality tests banner, community concerns & PHED verified lab logs
        └── AnalyticsPage.tsx          # Monthly trends chart, overdue repairs, pending tests, point summary & CSV downloads
```

---

## 💻 Running Locally

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env` (or set in your environment) and add your Gemini API key for AI & server voice helpers:
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   ```

3. **Start the development server (runs on port `3000`)**
   ```bash
   npm run dev
   ```

4. **Type-check & build for production**
   ```bash
   npm run lint
   npm run build
   npm start
   ```

---

## ⚠️ Limitations

- **Prototype Authentication:** Demo accounts (`ravi@rampur`, `admin@rampur`, etc.) use predefined client-side credentials in `src/data/seedData.ts` for fast hackathon switching; production deployment should replace these with full Firebase Auth user claims and server-validated RBAC.
- **Simulated Quality Thresholds:** Sample thresholds in `JalMitraContext.tsx` (`bacterialResult === 'Fail'`, `fluoride > 1.5`, `pH < 6.0 || > 9.0`, `turbidity > 10`) are prototype checks and not certified BIS/WHO regulatory evaluations.
- **Free-Tier Voice & Speech Constraints:**
  - Server-side `gemini-3.8-flash-lite-tts` is capped at 10 requests/day on the free tier (`429`), after which the assistant automatically falls back to browser `window.speechSynthesis` (and skips server TTS automatically on `2g` / `saveData`).
  - Voice transcription sends compressed `16 kbps` audio clips to `/api/ai/voice-complaint` (`gemini-3.5-transcribe` → `gemini-3.5-flash-lite` → `gemini-4-hydrogen`); very noisy environments or missing mic permission can fall back to the 1-tap sample phrases or problem icons below.
- **Offline Map Tiles:** Complaint creation works offline via IndexedDB, while OpenStreetMap map tiles in Leaflet require internet access.
- **Single-Village Scope:** Seeded strictly with fictional **Rampur** data across 12 water points; multi-village district hierarchy is not yet implemented.
- **Evidence Limits:** SHA-256 hashing detects identical re-uploaded images only and cannot detect cropped duplicates, EXIF date manipulation, or fake real-world photos.

---

## 🚀 Future Scope

- Real district/block hierarchy and production Firebase Authentication with role claims
- Offline Service Worker tile caching for rural low-bandwidth PWA usage
- SMS / IVR telephony bridge for feature-phone villagers without smartphones
- Automated lab LIMS integration for scheduled PHED field testing kits

---

## 📸 Demo & Screenshots

- **Map & Water Point QR View (`#/map`, `#/wp/HP-004`):** `[Insert Screenshot Placeholder]`
- **Community Hindi/English Voice Assistant (`#/report`):** `[Insert Screenshot Placeholder]`
- **Gram Panchayat Admin Queue & Overdue Alerts (`#/queue`):** `[Insert Screenshot Placeholder]`
- **Monthly Analytics & Downloadable CSV Reports (`#/analytics`):** `[Insert Screenshot Placeholder]`

---

## 🙌 Team & Acknowledgements

- **Team Name:** `[Insert Team Name]`
- **Team Members:** `[Insert Member Name 1 — Role]`, `[Insert Member Name 2 — Role]`
- **Live Demo:** `[Insert Live Demo Link]`
- **Video Walkthrough:** `[Insert Demo Video Link]`
- **License:** `[Insert License, e.g., MIT]`
