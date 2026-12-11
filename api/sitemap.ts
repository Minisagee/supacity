// sitemap.xml: the universe plus every event planet.

async function handler(_req: Request) {
  const base = process.env.VITE_SUPABASE_URL!
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY!
  const events: { slug: string; created_at: string }[] = await fetch(
    `${base}/rest/v1/events?select=slug,created_at&order=created_at.desc&limit=5000`,
    { headers: { apikey: key, Authorization: `Bearer ${key}` } },
  ).then((r) => r.json()).catch(() => [])
  const urls = [
    `<url><loc>https://supacity.online/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>`,
    ...events.map((e) => `<url><loc>https://supacity.online/e/${e.slug}</loc><lastmod>${e.created_at.slice(0, 10)}</lastmod><changefreq>daily</changefreq></url>`),
  ]
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`, {
    headers: { 'content-type': 'application/xml', 'cache-control': 'public, s-maxage=300' },
  })
}

export default { fetch: handler }
