import { useCallback, useEffect, useState } from 'react'
import { EventCity } from './EventCity'
import { Universe } from './Universe'
import { ensureSession, supabase } from './supabase'
import { meetEvent, universe, type Planet } from './social'

// `?meet=CODE` arrives when someone scans a QR with their camera: keep it until they have a tower.
const first = new URLSearchParams(location.search).get('meet')
if (first) {
  localStorage.setItem('pendingMeet', first.toUpperCase())
  const q = new URLSearchParams(location.search); q.delete('meet')
  history.replaceState(null, '', location.pathname + (q.size ? `?${q}` : ''))
}

const slugOf = (path: string) => path.match(/^\/e\/([a-z0-9-]+)/)?.[1] ?? null

/** Tiny router: `/` is the universe, `/e/<slug>` is one event's planet. */
export default function App() {
  const [path, setPath] = useState(location.pathname + location.search)
  const [planets, setPlanets] = useState<Planet[]>()
  const [error, setError] = useState('')

  const go = useCallback((to: string) => {
    history.pushState(null, '', to)
    setPath(to)
    window.scrollTo(0, 0)
  }, [])

  useEffect(() => {
    const onPop = () => setPath(location.pathname + location.search)
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [])

  // planets list: fresh on every navigation, plus live inserts
  useEffect(() => {
    let alive = true
    ensureSession()
      .then(() => universe())
      .then((p) => { if (alive) setPlanets(p) })
      .catch((e) => setError(String(e.message ?? e)))
    return () => { alive = false }
  }, [path])

  useEffect(() => {
    const ch = supabase.channel('universe-db')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'events' }, () => {
        universe().then(setPlanets).catch(() => {})
      })
      .subscribe()
    return () => { void supabase.removeChannel(ch) }
  }, [])

  // a meet QR opened on the universe page: jump to that code's planet
  useEffect(() => {
    const code = localStorage.getItem('pendingMeet')
    if (!code || slugOf(path)) return
    meetEvent(code).then((slug) => {
      if (slug) go(`/e/${slug}`)
      else localStorage.removeItem('pendingMeet')
    }).catch(() => {})
  }, [path, go])

  // keep the tab title meaningful for people and search engines
  const slug = slugOf(path)
  const planet = slug ? planets?.find((p) => p.slug === slug) : undefined
  useEffect(() => {
    document.title = planet ? `${planet.name} · SupaCity` : 'SupaCity · networking app for meetups and events'
  }, [planet])

  if (error) return <p className="err fatal">{error}</p>
  if (!planets) return <p className="loading">Loading the universe…</p>
  if (slug) {
    if (!planet) return (
      <div className="loading">
        <p>This planet does not exist (yet).</p>
        <button onClick={() => go('/')}>🌌 Back to the universe</button>
      </div>
    )
    return <EventCity key={planet.id} planet={planet} go={go} />
  }
  return <Universe planets={planets} go={go} />
}
