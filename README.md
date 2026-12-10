<p align="center">
  <img src="docs/banner.svg" alt="SupaCity — a live 3D city of everyone in the room" width="100%">
</p>

<p align="center">
  <a href="https://supacity-delta.vercel.app"><img alt="Live demo" src="https://img.shields.io/badge/live-supacity--delta.vercel.app-3ecf8e?style=for-the-badge&logo=vercel&logoColor=white"></a>
  <a href="https://supacity-delta.vercel.app/?screen"><img alt="Projector mode" src="https://img.shields.io/badge/projector-%3Fscreen-7c5cff?style=for-the-badge"></a>
</p>

<p align="center">
  <img alt="Supabase" src="https://img.shields.io/badge/Supabase-3ECF8E?logo=supabase&logoColor=white">
  <img alt="React" src="https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white">
  <img alt="three.js" src="https://img.shields.io/badge/three.js-000000?logo=threedotjs&logoColor=white">
  <img alt="Vite" src="https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white">
  <img alt="Vercel" src="https://img.shields.io/badge/Vercel-000000?logo=vercel&logoColor=white">
  <img alt="License MIT" src="https://img.shields.io/badge/license-MIT-blue">
</p>

<p align="center"><b>Built solo in 90 minutes at Supabase Builder Day London · 10 December 2026</b></p>

---

## What it is

**SupaCity is a live 3D city of everyone in the room.** Scan the QR code on the big screen, type your name and one sentence about what you're building tonight, and a tower rises in the city.

- 🏙️ **One sentence → one tower.** Its shape, height and colour come from your sentence.
- 👍 **Likes add floors.** Tap someone else's tower: it grows a floor and fireworks go off on every screen.
- ✨ **Fireflies are people.** Every glowing dot is someone online right now.
- 🧭 **Closest builder.** Your card shows the person whose idea is nearest to yours by meaning, so you know who to talk to.
- 🪧 **Signs.** Hang your logo or a picture above your tower.
- 👑 **Crown and flythrough.** The tallest tower wears a golden crown; one button flies the camera through the city on every screen.

## How it works

```mermaid
flowchart LR
  P[📱 Phone] -- anonymous sign-in --> A[Supabase Auth]
  P -- insert tower --> DB[(Postgres + RLS)]
  DB -- design_building trigger --> DB
  P -- invoke --> E[Edge Function: embed<br/>gte-small]
  E -- embedding --> V[(pgvector)]
  P -- closest_builder RPC --> V
  P -- upload sign --> S[Storage: signs]
  DB -- Postgres Changes --> C[🖥️ Projector city]
  P -- Broadcast: fireworks, flythrough --> C
  P -- Presence: fireflies --> C
```

## Supabase features

| Feature | Used for |
|---|---|
| **Auth: anonymous sign-ins** | Every phone gets an identity with no sign-up |
| **Database + RLS** | `buildings` and `likes`; reads for signed-in users, inserts only for your own row, no direct updates |
| **Triggers** | `design_building` turns the sentence into shape, floors, colour and a golden-angle spiral slot; `check_text` keeps the big screen friendly |
| **RPC (security definer)** | `like_building`: 3 likes per person, not your own tower, once per tower |
| **Realtime: Postgres Changes** | New towers rise and likes add floors live |
| **Realtime: Presence** | Fireflies = people online |
| **Realtime: Broadcast** | Likes fire fireworks on every screen; the projector button starts the flythrough everywhere |
| **Edge Functions** | `embed`: embeds your sentence with Supabase's built-in `gte-small` model (no external AI key) |
| **Vector (pgvector)** | `closest_builder()` finds the person in the room whose idea is closest to yours |
| **Storage** | Bucket `signs`: the browser shrinks the image to 256 px, policies allow writing only into your own folder, `set_sign()` attaches it |
| **Column-level grants** | Clients read every tower column except the embedding |

## Security

- Row Level Security on every table; clients can insert only their own tower and cannot update any row directly.
- Likes go through one `security definer` RPC that enforces the rules server side.
- Embeddings are written only by the Edge Function with the service role and are hidden from clients by column grants.
- Storage writes are limited to `<your uid>/` and to images.
- Names and sentences are checked before they reach the projector.
- The browser only ever sees the publishable key.

## Run locally

```bash
cp .env.example .env.local   # fill VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY
npm install
npx supabase db push         # applies supabase/migrations
npx supabase functions deploy embed
npm run dev
```

Open `http://localhost:5173` on a phone-sized window and `http://localhost:5173/?screen` for the projector.

### End-to-end checks

```bash
node scripts/e2e.mjs         # auth, RLS, likes (creates test towers)
node scripts/e2e-vector.mjs  # embed + closest builder (creates test towers)
node scripts/e2e-storage.mjs # sign upload policies (creates a test tower)
```

## Project structure

```
src/
  App.tsx          phone flow and projector overlay (QR, stats, flythrough)
  City.tsx         three.js city: towers, crown, fireflies, fireworks
  supabase.ts      client and data calls
supabase/
  migrations/      schema, RLS, triggers, RPCs, vector, storage
  functions/embed  Edge Function: sentence → gte-small embedding
scripts/           end-to-end checks
docs/              logo and banner
```

## Stack

Vite · React · TypeScript · three.js with @react-three/fiber and drei · supabase-js · Vercel

## License

[MIT](LICENSE)

<p align="center"><img src="docs/logo.svg" width="64" alt="SupaCity logo"></p>
