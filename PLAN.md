# SupaCity: build plan (Builder Day London, 10.12.2026)

Written during the build. Timer started about 18:55 UTC and ends about 20:25 UTC.

**Idea:** a live 3D city of everyone in the room. One sentence makes one tower. Likes add floors. Everything updates live on every screen.

## Rules we follow

- [x] Solo. Repo created after the start (18:57 UTC) and public.
- [x] Small, frequent commits: one per change.
- [x] Live public URL: https://supacity.online
- [x] Uses Supabase for real, not just the client.
- [x] Title, description and icon set before submitting (the preview video is fixed at submission).
- [ ] Submit on the London page: URL, repo, Supabase project "Supacity".

## Supabase features

| Feature | Status | Where |
|---|---|---|
| Postgres (store data) | ✅ done | `buildings`, `likes`, RLS, `design_building` + `check_text` triggers, `like_building` RPC |
| Auth | ✅ done | anonymous sign-ins for every phone |
| Realtime | ✅ done | Postgres Changes (towers rise), Presence (fireflies), Broadcast (fireworks) |
| Edge Functions (backend logic) | ✅ done | `embed`: turns the sentence into an embedding with built-in `gte-small` |
| Vector (embedding search) | ✅ done | `pgvector` column + `closest_builder()` RPC → "Closest builder: …" |
| Storage (files, media) | ✅ done | public bucket `signs` (1 MB, jpeg/png/webp), write only `<uid>/`, `set_sign()` RPC → image sign above your tower |

## Steps

1. ✅ **Edge Function + Vector: closest builder** (done 19:27 UTC; embeddings hidden from clients with column grants; tested: similar sentences match at 0.91)
   - Migration: `create extension vector`, `buildings.embedding vector(384)`, RPC `closest_builder(target uuid)` returning nickname + pitch of the nearest tower (cosine distance), `security definer`, only for `authenticated`.
   - Edge Function `embed` (JWT required): takes the caller's tower, embeds `pitch` with `Supabase.ai.Session('gte-small')`, saves the embedding with the service role. Only for the caller's own tower.
   - Client: after "Raise my tower", call `embed`. In the tower card show "Closest builder: name, 'pitch'".
   - Check: two test users with similar sentences find each other. Commit and deploy.
2. ✅ **Storage: tower sign** (done 19:31 UTC; bucket is public-read so the projector needs no signed URLs; tested: own folder ok, other folder / non-image / foreign path blocked)
   - Private bucket `signs`, 1 MB, images only, path `<uid>/sign.*`. RLS: write only your own folder, everyone signed in reads.
   - Client: upload in the form. The city shows the image above the tower through a signed URL.
   - Risk: images are not moderated. Skip if under 25 min are left.
3. ✅ **Polish for the vote** (done 19:38 UTC)
   - Golden crown on the tallest tower; `✈ Flythrough` on the projector (`/?screen`) broadcasts a 14-second camera tour to every screen.
   - Domain `supacity.online` added to Vercel, DNS set at Fasthosts (A `76.76.21.21`, CNAME `www`); waiting for the registry to publish it.
4. **Before minute 90**
   - Run `node scripts/e2e.mjs`, check the site in a browser, update README with the new features, final deploy.

## Pitch (3 minutes)

1. Projector `/?screen`: the room scans the QR code.
2. Phones send one sentence, towers rise live.
3. Likes add floors and fireworks. Fireflies are the people online.
6. "Closest builder" connects people with similar ideas (Edge Function + Vector).
7. Supabase features list from README.

## After the event: SupaCity Connect (10.12.2026, evening)

Lesson from the vote: no loop, nobody knew what to do. Pivot to a useful loop: meet the right people in the room.

- [x] `looking_for` + embeddings over "building + looking for"
- [x] `recommendations()`: 3 nearest people not met yet
- [x] meet codes (owner-only table) + QR deep link `/?meet=CODE` + `connect()`
- [x] bridges between towers, floors = base + likes + people met, crown for the tallest
- [x] chat: room + DMs, RLS, moderation, unread badges
- [x] detailed buildings (windows, floors, roofs), `?demo` showcase
- [ ] test with 3 strangers: do they understand it in 5 seconds?
- [ ] host "10-minute networking round" with a timer and a ranking
- [ ] export "people I met" after the event

## SupaCity Universe (11.12.2026)

Decision: SupaCity grows through organisers, not attendees. Nobody googles "app to meet people in this room";
organisers search "networking app for meetups / hackathon icebreaker". So every event gets its own planet
and its own public page, and every event advertises the product on the big screen.

- `/` universe: 3D planets of all events (size = people, ring = meetings) + "Create a planet for your event".
- `/e/<slug>` one event's city. Towers, likes, meet codes, recommendations, signs and chat are per planet;
  one person can have a tower on many planets.
- SEO/GEO: `/e/<slug>` is server-rendered by `api/event.ts` (title, description, who is here, JSON-LD Event);
  `sitemap.xml` (api/sitemap.ts) lists every planet; `robots.txt`, `llms.txt`, `og.png`, JSON-LD SoftwareApplication.
- Projector shows "Make a planet for your event: supacity.online" (the growth loop).
- Test: `node scripts/e2e-universe.mjs` (16 checks), then delete the printed IDS users and SLUGS events.
  Older e2e scripts predate planets (no event_id) and need updating before reuse.

Next: submit the sitemap in Google Search Console (founder, needs their Google account);
find 2-3 organisers to run it at real meetups; public "after the event" planet snapshot to share.
