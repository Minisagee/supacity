# SupaCity

**A live 3D city of everyone in the room.** Type your name and one sentence about what you're building tonight: a tower rises in the city. Its shape, height and colour come from your sentence. Tap someone else's tower to like it: it grows a floor and fireworks go off on every screen. Fireflies are the people online right now. You can hang an image sign above your tower. Your card shows the **closest builder**: the person whose idea is nearest to yours by meaning.

Live: https://supacity-delta.vercel.app · Projector mode with QR: https://supacity-delta.vercel.app/?screen

Built solo at Supabase Builder Day London, 10 December 2026.

## Supabase features

| Feature | Used for |
|---|---|
| **Auth: anonymous sign-ins** | Every phone gets an identity with no sign-up |
| **Database + RLS** | `buildings` and `likes`; reads for signed-in users, inserts only for your own row, no direct updates |
| **Triggers** | `design_building` turns the sentence into shape, floors, colour and a golden-angle spiral slot; `check_text` keeps the big screen friendly |
| **RPC (security definer)** | `like_building`: 3 likes per person, not your own tower, once per tower |
| **Realtime: Postgres Changes** | New towers rise and likes add floors live |
| **Realtime: Presence** | Fireflies = people online |
| **Realtime: Broadcast** | Likes fire fireworks on every screen |
| **Edge Functions** | `embed`: embeds your sentence with Supabase's built-in `gte-small` model (no external AI key) |
| **Vector (pgvector)** | `closest_builder()` finds the person in the room whose idea is closest to yours: "Closest builder: …" |
| **Storage** | Bucket `signs`: hang your logo or a picture above your tower; the browser shrinks it to 256 px, policies allow writing only into your own folder, `set_sign()` attaches it |
| **Column-level grants** | Clients read every tower column except the embedding |

## Stack

Vite, React, TypeScript, three.js with @react-three/fiber and drei, supabase-js, Vercel.

## Run locally

```bash
cp .env.example .env.local   # fill VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY
npm install
npx supabase db push         # applies supabase/migrations
npm run dev
node scripts/e2e.mjs         # checks auth, RLS, likes (creates test towers)
node scripts/e2e-vector.mjs  # checks embed + closest builder (creates test towers)
node scripts/e2e-storage.mjs # checks sign upload policies (creates a test tower)
```
