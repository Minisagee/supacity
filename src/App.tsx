import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { City, type Burst } from './City'
import { embedMine, ensureSession, floorsOf, joinCity, loadCity, onCity, supabase, type Building, type Cheer } from './supabase'
import { connect, likesLeft, loadConnections, loadMessages, myMeetCode, onSocial, recommendations, sendMessage, type Connection, type Message, type Rec } from './social'
import { ChatPanel, MeetPanel, MePanel } from './Panels'
import { Guide } from './Guide'
import './App.css'

const params = new URLSearchParams(location.search)
const projector = params.has('screen')

// `?meet=CODE` arrives when someone scans your QR with their camera: keep it until they have a tower.
const meetParam = params.get('meet')
if (meetParam) {
  localStorage.setItem('pendingMeet', meetParam.toUpperCase())
  history.replaceState(null, '', location.pathname + (projector ? '?screen' : ''))
}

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
        looking_for: null, links: 0,
      }
    })
  : []

type Tab = 'me' | 'meet' | 'chat'

export default function App() {
  const [userId, setUserId] = useState<string>()
  const [city, setCity] = useState<Record<string, Building>>({})
  const [links, setLinks] = useState<Connection[]>([])
  const [messages, setMessages] = useState<Message[]>([])
  const [online, setOnline] = useState(0)
  const [bursts, setBursts] = useState<Burst[]>([])
  const [picked, setPicked] = useState<Building>()
  const [nickname, setNickname] = useState(localStorage.getItem('nick') ?? '')
  const [pitch, setPitch] = useState('')
  const [lookingFor, setLookingFor] = useState('')
  const [msg, setMsg] = useState('')
  const [toast, setToast] = useState('')
  const [busy, setBusy] = useState(false)
  const [tour, setTour] = useState<number>()
  const [tab, setTab] = useState<Tab>('meet')
  const [open, setOpen] = useState(true)
  const [peer, setPeer] = useState('room')
  const [recs, setRecs] = useState<Rec[]>([])
  const [recsLoading, setRecsLoading] = useState(false)
  const [code, setCode] = useState<string | null>(null)
  const [unread, setUnread] = useState<Record<string, number>>({})
  const [likes, setLikes] = useState<number>()
  const [outOfLikes, setOutOfLikes] = useState(false)
  const [hud, setHud] = useState(localStorage.getItem('hud') !== 'off')
  const [guide, setGuide] = useState(!projector && !localStorage.getItem('guided'))
  const live = useRef<ReturnType<typeof joinCity>>(null)
  const cityRef = useRef(city)
  cityRef.current = city
  const view = useRef({ tab, peer, open, userId })
  view.current = { tab, peer, open, userId }

  const buildings = useMemo(() => [...DEMO, ...Object.values(city)], [city])
  const byId = useMemo(() => Object.fromEntries(buildings.map((b) => [b.id, b])), [buildings])
  const byOwner = useMemo(() => Object.fromEntries(buildings.map((b) => [b.owner_id, b])), [buildings])
  const mine = buildings.find((b) => b.owner_id === userId)
  const met = useMemo(() => mine
    ? links.filter((l) => l.a === mine.id || l.b === mine.id).map((l) => byId[l.a === mine.id ? l.b : l.a]).filter(Boolean)
    : [], [links, mine, byId])
  const tallest = buildings.reduce<Building | undefined>((t, b) => (!t || floorsOf(b) > floorsOf(t) ? b : t), undefined)
  const unreadTotal = Object.values(unread).reduce((s, n) => s + n, 0)

  const flash = useCallback((t: string) => { setToast(t); setTimeout(() => setToast(''), 3500) }, [])

  const fireworks = useCallback((buildingId: string, color: string) => {
    const b = cityRef.current[buildingId]
    if (!b) return
    const y = floorsOf(b) * 0.35 + 1.5
    const f = { id: Math.random(), x: b.x, z: b.z, y, color, t0: performance.now() }
    setBursts((bs) => [...bs.slice(-12), f])
    setTimeout(() => setBursts((bs) => bs.filter((x) => x.id !== f.id)), 2200)
  }, [])

  useEffect(() => {
    let stop = () => {}
    let cancelled = false
    ensureSession()
      .then(async (u) => {
        if (cancelled) return
        setUserId(u.id)
        const [all, conns, msgs] = await Promise.all([loadCity(), loadConnections(), loadMessages()])
        if (cancelled) return
        setCity(Object.fromEntries(all.map((b) => [b.id, b])))
        setLinks(conns)
        setMessages(msgs)
        const offCity = onCity((b) => setCity((c) => ({ ...c, [b.id]: b })))
        const offSocial = onSocial(
          (c) => setLinks((ls) => (ls.some((l) => l.a === c.a && l.b === c.b) ? ls : [...ls, c])),
          (m) => {
            setMessages((ms) => (ms.some((x) => x.id === m.id) ? ms : [...ms, m]))
            const v = view.current
            if (m.sender === v.userId) return
            const key = m.recipient ? m.sender : 'room'
            const viewing = v.open && v.tab === 'chat' &&
              (key === 'room' ? v.peer === 'room' : cityRef.current[v.peer]?.owner_id === key)
            if (!viewing) setUnread((u) => ({ ...u, [key]: (u[key] ?? 0) + 1 }))
          },
        )
        live.current = joinCity(
          { nickname: localStorage.getItem('nick') || 'guest', color: '#fff' },
          setOnline,
          (c: Cheer) => fireworks(c.building_id, c.color),
          () => setTour(performance.now()),
        )
        stop = () => { offCity(); offSocial(); live.current?.leave() }
      })
      .catch((e) => setMsg(String(e.message ?? e)))
    return () => { cancelled = true; stop() }
  }, [fireworks])

  const refreshRecs = useCallback(() => {
    setRecsLoading(true)
    recommendations().then(setRecs).catch(() => setRecs([])).finally(() => setRecsLoading(false))
  }, [])

  const doConnect = useCallback(async (c: string) => {
    setMsg('')
    try {
      const other = await connect(c)
      const me = Object.values(cityRef.current).find((b) => b.owner_id === view.current.userId)
      if (me) live.current?.cheer({ building_id: me.id, color: me.color })
      const ob = cityRef.current[other.id]
      if (ob) live.current?.cheer({ building_id: ob.id, color: ob.color })
      flash(`🤝 You met ${other.nickname}! +2 likes and a bridge between your towers.`)
      refreshRecs()
      likesLeft().then(setLikes).catch(() => {})
      setOutOfLikes(false)
    } catch (err) {
      setMsg(String((err as Error).message ?? err))
    }
  }, [flash, refreshRecs])

  // once I have a tower: my code, my suggestions, and any QR I scanned before joining
  const myId = mine?.id
  useEffect(() => {
    if (!myId || myId.startsWith('demo')) return
    myMeetCode().then(setCode).catch(() => {})
    likesLeft().then(setLikes).catch(() => {})
    refreshRecs()
    const pending = localStorage.getItem('pendingMeet')
    if (pending) { localStorage.removeItem('pendingMeet'); void doConnect(pending) }
  }, [myId, refreshRecs, doConnect])

  async function build(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setMsg('')
    localStorage.setItem('nick', nickname)
    const { error } = await supabase.from('buildings')
      .insert({ nickname: nickname.trim(), pitch: pitch.trim(), looking_for: lookingFor.trim() || null })
    setBusy(false)
    if (error) { setMsg(error.code === '23505' ? 'You already have a tower.' : error.message); return }
    setPitch(''); setLookingFor('')
    setTab('meet'); setOpen(true)
    setRecsLoading(true)
    embedMine().then(refreshRecs).catch(() => setRecsLoading(false))
  }

  async function like(b: Building) {
    setMsg(''); setOutOfLikes(false)
    const { error } = await supabase.rpc('like_building', { target: b.id })
    if (error?.message.includes('out of likes')) setOutOfLikes(true)
    else if (error) setMsg(error.message.includes('duplicate') ? 'You already liked this tower.' : error.message)
    else {
      live.current?.cheer({ building_id: b.id, color: b.color })
      setLikes((n) => (n === undefined ? n : Math.max(0, n - 1)))
    }
    likesLeft().then(setLikes).catch(() => {})
  }

  function openChat(buildingId: string) {
    setPeer(buildingId); setTab('chat'); setOpen(true); setPicked(undefined)
    const owner = byId[buildingId]?.owner_id
    if (owner) setUnread((u) => ({ ...u, [owner]: 0 }))
  }

  async function send(body: string, recipient: string | null) {
    try { await sendMessage(body, recipient) } catch (err) { setMsg(String((err as Error).message ?? err)) }
  }

  function choosePeer(p: string) {
    setPeer(p)
    const key = p === 'room' ? 'room' : byId[p]?.owner_id
    if (key) setUnread((u) => ({ ...u, [key]: 0 }))
  }

  return (
    <div className="app">
      <City
        buildings={buildings}
        me={userId}
        selected={picked?.id}
        onPick={(b) => { setPicked(b); setHud(true); localStorage.setItem('hud', 'on') }}
        online={online}
        bursts={bursts}
        tour={tour}
        onTourDone={() => setTour(undefined)}
        links={links}
      />

      <button className="hudtoggle" onClick={() => {
        const next = !hud
        setHud(next); localStorage.setItem('hud', next ? 'on' : 'off')
      }} aria-label={hud ? 'Hide menu' : 'Show menu'}>
        {hud ? '▾ Hide' : <>☰ Menu{unreadTotal ? <span className="badge">{unreadTotal}</span> : null}</>}
      </button>

      {hud && <header className="hud top">
        <h1>SupaCity</h1>
        <p>Meet the right people in this room. Your tower grows with every person you meet.</p>
        <div className="stats">
          <span><b>{buildings.length}</b> people</span>
          <span><b>{links.length}</b> 🤝 meetings</span>
          <span><b>{online}</b> online</span>
          {tallest && <span>👑 <b>{tallest.nickname}</b></span>}
        </div>
      </header>}

      {toast && <div className="toast">{toast}</div>}

      {!projector && <button className="helpbtn" onClick={() => setGuide(true)} aria-label="How it works">?</button>}
      {guide && <Guide onClose={() => { setGuide(false); localStorage.setItem('guided', '1') }} />}

      {projector ? (
        <aside className="hud qr">
          <QRCodeSVG value={location.origin} size={180} bgColor="transparent" fgColor="#fff" />
          <p>Scan → raise your tower → find the 3 people you should meet</p>
          <button disabled={!!tour} onClick={() => live.current?.tour()}>✈ Flythrough</button>
        </aside>
      ) : hud && (
        <section className="hud panel">
          {picked && (
            <div className="card">
              <button className="x" onClick={() => { setPicked(undefined); setOutOfLikes(false) }}>×</button>
              <h3 style={{ color: picked.color }}>{picked.nickname}</h3>
              <p>"{picked.pitch}"</p>
              {picked.looking_for && <p className="hint">Looking for: {picked.looking_for}</p>}
              <p className="hint">{floorsOf(byId[picked.id] ?? picked)} floors · 🤝 met {(byId[picked.id] ?? picked).links ?? 0}</p>
              {picked.owner_id !== userId && mine && (
                <div className="row">
                  <button onClick={() => openChat(picked.id)}>💬 Message</button>
                  <button className="ghost" onClick={() => like(picked)}>
                    ♥ Like{likes !== undefined ? ` (${likes} left)` : ''}
                  </button>
                </div>
              )}
              {outOfLikes && (
                <div className="nudge">
                  <span>Out of likes. Meet someone in the room to earn <b>2 more</b> 🤝</span>
                  <button onClick={() => { setPicked(undefined); setOutOfLikes(false); setTab('meet'); setOpen(true) }}>Find people</button>
                </div>
              )}
            </div>
          )}

          {!mine ? (
            <form onSubmit={build} className="sheet">
              <p className="lead">Find the people you should meet tonight</p>
              <p className="hint">1. Say what you build and who you're looking for. 2. Get 3 people to find. 3. Meet them: scan each other's QR, and your towers grow and connect.</p>
              <input placeholder="Your name" maxLength={20} required value={nickname}
                onChange={(e) => setNickname(e.target.value)} />
              <input placeholder="What are you building?" maxLength={140} required value={pitch}
                onChange={(e) => setPitch(e.target.value)} />
              <input placeholder="Who do you want to meet? (co-founder, designer, investor…)" maxLength={140} value={lookingFor}
                onChange={(e) => setLookingFor(e.target.value)} />
              <button disabled={busy}>{busy ? 'Raising…' : 'Raise my tower & find my people'}</button>
            </form>
          ) : (
            <>
              <nav className="tabs">
                <button className={tab === 'meet' && open ? 'on' : ''} onClick={() => { setTab('meet'); setOpen(tab !== 'meet' || !open) }}>🤝 Meet</button>
                <button className={tab === 'chat' && open ? 'on' : ''} onClick={() => { setTab('chat'); setOpen(tab !== 'chat' || !open); choosePeer(peer) }}>
                  💬 Chat{unreadTotal ? <span className="badge">{unreadTotal}</span> : null}
                </button>
                <button className={tab === 'me' && open ? 'on' : ''} onClick={() => { setTab('me'); setOpen(tab !== 'me' || !open) }}>🏙 Me</button>
              </nav>
              {open && tab === 'meet' && (
                <MeetPanel recs={recs} met={met} loading={recsLoading} onConnect={doConnect} onChat={openChat} />
              )}
              {open && tab === 'chat' && (
                <ChatPanel messages={messages} me={userId} byOwner={byOwner} byId={byId}
                  peer={peer} setPeer={choosePeer} onSend={send} canSend={!!mine} unread={unread} />
              )}
              {open && tab === 'me' && userId && (
                <MePanel mine={mine} userId={userId} code={code} onError={setMsg} />
              )}
            </>
          )}
          {msg && <p className="err" onClick={() => setMsg('')}>{msg}</p>}
        </section>
      )}
    </div>
  )
}
