import { useEffect, useMemo, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { City, type Burst } from './City'
import { closestTo, embedMine, uploadSign, ensureSession, joinCity, loadCity, onCity, supabase, type Building, type Cheer, type Closest } from './supabase'
import './App.css'

const params = new URLSearchParams(location.search)
const projector = params.has('screen')

/** `?demo`: a local-only showcase city (nothing is written to the database). */
const DEMO: Building[] = params.has('demo')
  ? Array.from({ length: 30 }, (_, n) => {
      const shapes = ['tower', 'spire', 'twist', 'block', 'dome'] as const
      const colors = ['#3ecf8e', '#7c5cff', '#ff6b9a', '#ffb347', '#4cc9f0', '#f72585', '#b8f35a', '#ffd166']
      const k = n + 40 // outer ring, clear of real towers
      const ang = k * 2.399963, r = 2.2 * Math.sqrt(k + 1)
      return {
        id: `demo-${n}`, owner_id: `demo-${n}`, nickname: `Builder ${n + 1}`, pitch: 'Demo tower',
        shape: shapes[(n * 7) % 5], base_floors: 4 + ((n * 13) % 14), color: colors[(n * 5) % 8],
        likes: (n * 3) % 5, x: r * Math.cos(ang), z: r * Math.sin(ang), created_at: '', sign_path: null,
      }
    })
  : []

export default function App() {
  const [userId, setUserId] = useState<string>()
  const [city, setCity] = useState<Record<string, Building>>({})
  const [online, setOnline] = useState(0)
  const [bursts, setBursts] = useState<Burst[]>([])
  const [picked, setPicked] = useState<Building>()
  const [nickname, setNickname] = useState(localStorage.getItem('nick') ?? '')
  const [pitch, setPitch] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [tour, setTour] = useState<number>()
  const [closest, setClosest] = useState<Closest | null>()
  const live = useRef<ReturnType<typeof joinCity>>(null)
  const cityRef = useRef(city)
  cityRef.current = city

  const buildings = useMemo(() => [...DEMO, ...Object.values(city)], [city])
  const mine = buildings.find((b) => b.owner_id === userId)
  const likes = buildings.reduce((s, b) => s + b.likes, 0)
  const tallest = buildings.reduce<Building | undefined>(
    (t, b) => (!t || b.base_floors + b.likes > t.base_floors + t.likes ? b : t), undefined)

  useEffect(() => {
    let stop = () => {}
    let cancelled = false
    ensureSession()
      .then(async (u) => {
        if (cancelled) return
        setUserId(u.id)
        const all = await loadCity()
        if (cancelled) return
        setCity(Object.fromEntries(all.map((b) => [b.id, b])))
        const off = onCity((b) => setCity((c) => ({ ...c, [b.id]: b })))
        live.current = joinCity(
          { nickname: localStorage.getItem('nick') || 'guest', color: '#fff' },
          setOnline,
          (c: Cheer) => {
            const b = cityRef.current[c.building_id]
            if (!b) return
            const y = (b.base_floors + b.likes) * 0.35 + 1.5
            const f = { id: Math.random(), x: b.x, z: b.z, y, color: c.color, t0: performance.now() }
            setBursts((bs) => [...bs.slice(-12), f])
            setTimeout(() => setBursts((bs) => bs.filter((x) => x.id !== f.id)), 2200)
          },
          () => setTour(performance.now()),
        )
        stop = () => { off(); live.current?.leave() }
      })
      .catch((e) => setMsg(String(e.message ?? e)))
    return () => { cancelled = true; stop() }
  }, [])

  async function build(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setMsg('')
    localStorage.setItem('nick', nickname)
    const { error } = await supabase.from('buildings').insert({ nickname: nickname.trim(), pitch: pitch.trim() })
    setBusy(false)
    if (error) setMsg(error.code === '23505' ? 'You already have a tower.' : error.message)
    else {
      setPitch('')
      embedMine().then(setClosest).catch(() => setClosest(null))
    }
  }

  useEffect(() => {
    setClosest(undefined)
    const id = picked?.id ?? mine?.id
    if (id) closestTo(id).then(setClosest).catch(() => setClosest(null))
  }, [picked?.id, mine?.id])

  const closestCard = closest && (
    <p className="muted">🧭 Closest builder: <b>{closest.nickname}</b>, "{closest.pitch}"</p>
  )

  async function like(b: Building) {
    setMsg('')
    const { error } = await supabase.rpc('like_building', { target: b.id })
    if (error) setMsg(error.message.includes('duplicate') ? 'Already liked this one.' : error.message)
    else live.current?.cheer({ building_id: b.id, color: b.color })
  }

  const url = location.origin

  return (
    <div className="app">
      <City
        buildings={buildings}
        me={userId}
        selected={picked?.id}
        onPick={setPicked}
        online={online}
        bursts={bursts}
        tour={tour}
        onTourDone={() => setTour(undefined)}
      />

      <header className="hud top">
        <h1>SupaCity</h1>
        <p>A live city of everyone in the room. One sentence → one tower.</p>
        <div className="stats">
          <span><b>{buildings.length}</b> towers</span>
          <span><b>{likes}</b> likes</span>
          <span><b>{online}</b> online</span>
          {tallest && <span>👑 Tallest: <b>{tallest.nickname}</b></span>}
        </div>
      </header>

      {projector ? (
        <aside className="hud qr">
          <QRCodeSVG value={url} size={180} bgColor="transparent" fgColor="#fff" />
          <p>Scan → tell the city what you're building tonight</p>
          <button disabled={!!tour} onClick={() => live.current?.tour()}>✈ Flythrough</button>
        </aside>
      ) : (
        <section className="hud panel">
          {picked && (
            <div className="card">
              <button className="x" onClick={() => setPicked(undefined)}>×</button>
              <h3 style={{ color: picked.color }}>{picked.nickname}</h3>
              <p>"{picked.pitch}"</p>
              <p className="muted">{picked.shape} · {picked.base_floors + (city[picked.id]?.likes ?? picked.likes)} floors</p>
              {closestCard}
              {picked.owner_id !== userId && <button onClick={() => like(picked)}>♥ Like = +1 floor & fireworks</button>}
            </div>
          )}
          {!mine ? (
            <form onSubmit={build}>
              <input placeholder="Your name" maxLength={20} required value={nickname}
                onChange={(e) => setNickname(e.target.value)} />
              <input placeholder="What are you building tonight?" maxLength={140} required value={pitch}
                onChange={(e) => setPitch(e.target.value)} />
              <button disabled={busy}>{busy ? 'Raising…' : 'Raise my tower'}</button>
            </form>
          ) : (
            <>
              <p className="muted">Your tower: <b style={{ color: mine.color }}>{mine.shape}</b>, {mine.base_floors + mine.likes} floors. Tap other towers to like them (3 likes).</p>
              <label className="upload">
                {busy ? 'Uploading…' : mine.sign_path ? '🖼 Change your sign' : '🖼 Hang a sign: your logo or a picture'}
                <input type="file" accept="image/*" hidden disabled={busy} onChange={async (e) => {
                  const f = e.target.files?.[0]
                  if (!f || !userId) return
                  setBusy(true); setMsg('')
                  try { await uploadSign(f, userId) } catch (err) { setMsg(String((err as Error).message ?? err)) }
                  setBusy(false); e.target.value = ''
                }} />
              </label>
            </>
          )}
          {mine && !picked && closestCard}
          {msg && <p className="err">{msg}</p>}
        </section>
      )}
    </div>
  )
}
