# Private-Event Karaoke App

A minimal, polished private-event karaoke application with three synchronized interfaces:
- **Operator Dashboard** (`/`) — laptop control center
- **Audience Display** (`/display`) — cinematic projector view
- **Guest Song Request Page** (`/request`) — mobile-first QR request form

---

## Setup Instructions

### 1. Install Dependencies
```bash
npm install
```

### 2. Create & Configure Supabase
1. Create a new project at [supabase.com](https://supabase.com).
2. Open the **SQL Editor** in your Supabase dashboard and run the entire contents of [`supabase/schema.sql`](./supabase/schema.sql).
   - This creates `event_state`, `queue_items`, and `guest_requests`, seeds the singleton `event_state` row (`id = 1`), configures RLS policies, and enables **Supabase Realtime** on all three tables.
3. Go to **Project Settings → API** and copy your **Project URL** and **anon public key**.

### 3. Configure Environment Variables
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```
Fill in:
- `VITE_SUPABASE_URL` — your Supabase Project URL
- `VITE_SUPABASE_ANON_KEY` — your Supabase anon public key
- `VITE_YOUTUBE_API_KEY` *(optional)* — YouTube Data API v3 key for automatic Smart Karaoke Lookup on incoming guest requests. Without it, the operator dashboard provides a manual YouTube URL paste + pre-filled YouTube search fallback.

### 4. Run Locally
```bash
npm run dev
```
- Open `/` on the operator laptop.
- Click **Open Audience Display** (or navigate to `/display`) and drag that window to the extended HDMI projector.
- Click **Show QR Code** so guests can scan and open `/request` on their phones (ensure your dev server is exposed on LAN with `npm run dev -- --host` if guests are on the same Wi-Fi, or deploy to a public host).
