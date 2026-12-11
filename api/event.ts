// Server-rendered shell for /e/<slug>: real title, description and content for search engines and link previews.

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

type Ev = { id: string; slug: string; name: string; about: string | null; created_at: string }
type Tower = { nickname: string; pitch: string; looking_for: string | null }

async function handler(req: Request) {
  const url = new URL(req.url)
  const slug = (url.searchParams.get('slug') ?? '').toLowerCase()
  const base = process.env.VITE_SUPABASE_URL!
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY!
  const headers = { apikey: key, Authorization: `Bearer ${key}` }

  const shell = await fetch(new URL('/index.html', url)).then((r) => r.text())
  if (!/^[a-z0-9-]{3,60}$/.test(slug)) return new Response(shell, { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } })

  const events: Ev[] = await fetch(`${base}/rest/v1/events?slug=eq.${slug}&select=id,slug,name,about,created_at`, { headers }).then((r) => r.json())
  const ev = events[0]
  if (!ev) return new Response(shell, { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } })

  const towers: Tower[] = await fetch(
    `${base}/rest/v1/buildings?event_id=eq.${ev.id}&select=nickname,pitch,looking_for&order=created_at.asc&limit=60`, { headers },
  ).then((r) => r.json()).catch(() => [])

  const page = `https://supacity.online/e/${ev.slug}`
  const title = `${ev.name} · networking on SupaCity`
  const desc = `${ev.about ? ev.about + ' ' : ''}${towers.length} people at ${ev.name} on SupaCity: see who builds what, who they want to meet, and find your people.`
  const ld = {
    '@context': 'https://schema.org', '@type': 'Event', name: ev.name, url: page,
    description: ev.about ?? `Networking planet for ${ev.name}`, startDate: ev.created_at,
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    organizer: { '@type': 'Organization', name: 'SupaCity', url: 'https://supacity.online/' },
  }
  const content = `<main style="max-width:720px;margin:40px auto;font-family:system-ui,sans-serif;color:#fff;background:#05060f;padding:24px">
<p><a href="/">SupaCity universe</a></p>
<h1>${esc(ev.name)}</h1>
${ev.about ? `<p>${esc(ev.about)}</p>` : ''}
<p>${towers.length} people on this planet. Raise your tower, say who you want to meet, and SupaCity suggests 3 people to find.</p>
<h2>Who is here</h2>
<ul>${towers.map((t) => `<li><b>${esc(t.nickname)}</b>: ${esc(t.pitch)}${t.looking_for ? ` (looking for ${esc(t.looking_for)})` : ''}</li>`).join('')}</ul>
</main>`

  const html = shell
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${esc(desc)}" />`)
    .replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${page}" />`)
    .replace(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${esc(title)}" />`)
    .replace(/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${esc(desc)}" />`)
    .replace(/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${page}" />`)
    .replace('</head>', `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script></head>`)
    .replace(/<div id="root">[\s\S]*?<\/div>\s*<script/, `<div id="root">${content}</div>\n    <script`)

  return new Response(html, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, s-maxage=60, stale-while-revalidate=600' },
  })
}

export default { fetch: handler }
