import { useEffect, useMemo, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { floorsOf, signUrl, uploadSign, type Building } from './supabase'
import type { Message, Rec } from './social'

/** Me: my tower, my sign (the ad space), my meet QR. */
export function MePanel({ mine, userId, code, onError, eventId, slug }: {
  mine: Building; userId: string; code: string | null; onError: (m: string) => void; eventId: string; slug: string
}) {
  const [busy, setBusy] = useState(false)
  const meetUrl = code ? `${location.origin}/e/${slug}?meet=${code}` : ''
  return (
    <div className="sheet">
      <p className="lead">
        Your tower: <b style={{ color: mine.color }}>{mine.shape}</b>, {floorsOf(mine)} floors
        {mine.links ? <> · 🤝 met <b>{mine.links}</b></> : null}
      </p>
      <p className="hint">"{mine.pitch}"{mine.looking_for && <> · looking for: <i>{mine.looking_for}</i></>}</p>
      <label className="upload">
        {busy ? 'Uploading…' : mine.sign_path ? '🖼 Change your sign' : '🖼 Hang a sign: your logo or product, shown on the big screen'}
        <input type="file" accept="image/*" hidden disabled={busy} onChange={async (e) => {
          const f = e.target.files?.[0]
          if (!f) return
          setBusy(true)
          try { await uploadSign(f, userId, eventId) } catch (err) { onError(String((err as Error).message ?? err)) }
          setBusy(false); e.target.value = ''
        }} />
      </label>
      {code && (
        <div className="meetqr">
          <QRCodeSVG value={meetUrl} size={132} bgColor="#ffffff" fgColor="#05060f" marginSize={2} />
          <div>
            <b>Met someone?</b>
            <p className="hint">Let them scan this with their phone camera. You both get a floor, +2 likes, and a bridge between your towers.</p>
            <p className="code">{code}</p>
          </div>
        </div>
      )}
    </div>
  )
}

/** Meet: three people worth finding, and the people I already met. */
export function MeetPanel({ recs, met, onConnect, onChat, loading }: {
  recs: Rec[]; met: Building[]; loading: boolean
  onConnect: (code: string) => Promise<void>; onChat: (userId: string) => void
}) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <div className="sheet">
      <p className="lead">🧭 Find these people in the room</p>
      {loading && <p className="hint">Matching you by meaning…</p>}
      {!loading && recs.length === 0 && <p className="hint">No suggestions yet: more people need to join. Share the QR on the big screen!</p>}
      {recs.map((r) => (
        <div key={r.id} className="rec" style={{ borderColor: r.color }}>
          {r.sign_path && <img src={signUrl(r.sign_path)} alt="" />}
          <div className="rec-body">
            <b style={{ color: r.color }}>{r.nickname}</b> <span className="match">{Math.round(r.similarity * 100)}% match</span>
            <p>"{r.pitch}"</p>
            {r.looking_for && <p className="hint">Looking for: {r.looking_for}</p>}
          </div>
          <button className="ghost" onClick={() => onChat(r.id)}>💬</button>
        </div>
      ))}
      <form className="row" onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        await onConnect(code)
        setBusy(false); setCode('')
      }}>
        <input placeholder="Met them? Enter their code" value={code} maxLength={5}
          onChange={(e) => setCode(e.target.value.toUpperCase())} />
        <button disabled={busy || code.length < 5}>🤝</button>
      </form>
      <p className="hint">…or just scan their QR with your camera.</p>
      {met.length > 0 && (
        <>
          <p className="lead">People you met ({met.length})</p>
          {met.map((b) => (
            <div key={b.id} className="met">
              <span style={{ color: b.color }}>●</span> <b>{b.nickname}</b> <span className="hint">"{b.pitch}"</span>
              <button className="ghost" onClick={() => onChat(b.id)}>💬</button>
            </div>
          ))}
        </>
      )}
    </div>
  )
}

/** Chat: the room channel plus one thread per person. `peer` is a building id or 'room'. */
export function ChatPanel({ messages, me, byOwner, byId, peer, setPeer, onSend, canSend, unread }: {
  messages: Message[]; me?: string; byOwner: Record<string, Building>; byId: Record<string, Building>
  peer: string; setPeer: (p: string) => void; onSend: (body: string, recipient: string | null) => Promise<void>
  canSend: boolean; unread: Record<string, number>
}) {
  const [text, setText] = useState('')
  const end = useRef<HTMLDivElement>(null)
  const peerOwner = peer === 'room' ? null : byId[peer]?.owner_id ?? null

  // threads: everyone I have a DM with
  const threads = useMemo(() => {
    const ids = new Set<string>()
    for (const m of messages) {
      if (!m.recipient) continue
      const other = m.sender === me ? m.recipient : m.sender
      const b = byOwner[other]
      if (b) ids.add(b.id)
    }
    if (peer !== 'room') ids.add(peer)
    return [...ids].map((id) => byId[id]).filter(Boolean)
  }, [messages, me, byOwner, byId, peer])

  const shown = messages.filter((m) => peer === 'room'
    ? m.recipient === null
    : (m.sender === me && m.recipient === peerOwner) || (m.sender === peerOwner && m.recipient === me))

  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [shown.length, peer])

  return (
    <div className="sheet chat">
      <div className="threads">
        <button className={peer === 'room' ? 'tab on' : 'tab'} onClick={() => setPeer('room')}>
          🏙 Room{unread.room ? <span className="badge">{unread.room}</span> : null}
        </button>
        {threads.map((b) => (
          <button key={b.id} className={peer === b.id ? 'tab on' : 'tab'} onClick={() => setPeer(b.id)}>
            <span style={{ color: b.color }}>●</span> {b.nickname}
            {unread[b.owner_id] ? <span className="badge">{unread[b.owner_id]}</span> : null}
          </button>
        ))}
      </div>
      <div className="msgs">
        {shown.length === 0 && <p className="hint">{peer === 'room' ? 'Say hi to the room 👋' : 'Start the conversation: where are you in the room?'}</p>}
        {shown.map((m) => {
          const b = byOwner[m.sender]
          return (
            <div key={m.id} className={m.sender === me ? 'msg mine' : 'msg'}>
              {m.sender !== me && <b style={{ color: b?.color }}>{b?.nickname ?? 'someone'}</b>}
              <span>{m.body}</span>
            </div>
          )
        })}
        <div ref={end} />
      </div>
      {canSend ? (
        <form className="row" onSubmit={async (e) => {
          e.preventDefault()
          const body = text.trim()
          if (!body) return
          setText('')
          await onSend(body, peerOwner)
        }}>
          <input placeholder={peer === 'room' ? 'Message the room' : `Message ${byId[peer]?.nickname ?? ''}`}
            value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
          <button>➤</button>
        </form>
      ) : <p className="hint">Raise your tower to chat.</p>}
    </div>
  )
}
