import { supabase } from './supabase'

export type Rec = {
  id: string; nickname: string; pitch: string; looking_for: string | null
  color: string; sign_path: string | null; similarity: number
}
export type Connection = { a: string; b: string; created_at: string }
export type Message = { id: number; sender: string; recipient: string | null; body: string; created_at: string }

/** Three people to find in the room: nearest by meaning (pgvector), not met yet. */
export async function recommendations(ev: string): Promise<Rec[]> {
  const { data, error } = await supabase.rpc('recommendations', { ev })
  if (error) throw error
  return data ?? []
}

/** Likes I can still give: 3 to start, +2 for every person I met. */
export async function likesLeft(ev: string): Promise<number> {
  const { data, error } = await supabase.rpc('likes_left', { ev })
  if (error) throw error
  return data ?? 0
}

/** My secret meet code: shown only to me, as a QR others scan. */
export async function myMeetCode(ev: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('my_meet_code', { ev })
  if (error) throw error
  return data
}

/** We met: connect with the owner of this code (both towers gain a floor). */
export async function connect(code: string): Promise<{ id: string; nickname: string; slug: string }> {
  const { data, error } = await supabase.rpc('connect', { code })
  if (error) throw error
  return data[0]
}

export async function loadConnections(): Promise<Connection[]> {
  const { data, error } = await supabase.from('connections').select('a,b,created_at')
  if (error) throw error
  return data
}

export async function loadMessages(ev: string): Promise<Message[]> {
  const { data, error } = await supabase
    .from('messages').select('id,sender,recipient,body,created_at').eq('event_id', ev)
    .order('created_at', { ascending: false }).limit(300)
  if (error) throw error
  return data.reverse()
}

export async function sendMessage(body: string, recipient: string | null, ev: string) {
  const { error } = await supabase.from('messages').insert({ body, recipient, event_id: ev })
  if (error) throw error
}

/** New bridges and new messages, live. RLS decides which messages reach me. */
export function onSocial(ev: string, onConn: (c: Connection) => void, onMsg: (m: Message) => void) {
  const ch = supabase
    .channel(`social-db:${ev}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'connections' }, (p) => onConn(p.new as Connection))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `event_id=eq.${ev}` }, (p) => onMsg(p.new as Message))
    .subscribe()
  return () => void supabase.removeChannel(ch)
}

// ---- Universe: one planet per event -------------------------------------------

export type Planet = {
  id: string; slug: string; name: string; about: string | null; color: string
  px: number; py: number; pz: number; people: number; meetings: number; created_at: string
}

export async function universe(): Promise<Planet[]> {
  const { data, error } = await supabase.rpc('universe')
  if (error) throw error
  return data ?? []
}

export async function eventBySlug(slug: string): Promise<Planet | null> {
  const all = await universe()
  return all.find((p) => p.slug === slug) ?? null
}

/** Create a planet for my event; returns its slug. */
export async function createEvent(name: string, about: string): Promise<string> {
  const { data, error } = await supabase.rpc('create_event', { name, about: about || null })
  if (error) throw error
  return data
}

/** Which planet a scanned meet code belongs to. */
export async function meetEvent(code: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('meet_event', { code })
  if (error) throw error
  return data
}
