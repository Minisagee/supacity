import { supabase } from './supabase'

export type Rec = {
  id: string; nickname: string; pitch: string; looking_for: string | null
  color: string; sign_path: string | null; similarity: number
}
export type Connection = { a: string; b: string; created_at: string }
export type Message = { id: number; sender: string; recipient: string | null; body: string; created_at: string }

/** Three people to find in the room: nearest by meaning (pgvector), not met yet. */
export async function recommendations(): Promise<Rec[]> {
  const { data, error } = await supabase.rpc('recommendations')
  if (error) throw error
  return data ?? []
}

/** Likes I can still give: 3 to start, +2 for every person I met. */
export async function likesLeft(): Promise<number> {
  const { data, error } = await supabase.rpc('likes_left')
  if (error) throw error
  return data ?? 0
}

/** My secret meet code: shown only to me, as a QR others scan. */
export async function myMeetCode(): Promise<string | null> {
  const { data, error } = await supabase.rpc('my_meet_code')
  if (error) throw error
  return data
}

/** We met: connect with the owner of this code (both towers gain a floor). */
export async function connect(code: string): Promise<{ id: string; nickname: string }> {
  const { data, error } = await supabase.rpc('connect', { code })
  if (error) throw error
  return data[0]
}

export async function loadConnections(): Promise<Connection[]> {
  const { data, error } = await supabase.from('connections').select('a,b,created_at')
  if (error) throw error
  return data
}

export async function loadMessages(): Promise<Message[]> {
  const { data, error } = await supabase
    .from('messages').select('id,sender,recipient,body,created_at')
    .order('created_at', { ascending: false }).limit(300)
  if (error) throw error
  return data.reverse()
}

export async function sendMessage(body: string, recipient: string | null) {
  const { error } = await supabase.from('messages').insert({ body, recipient })
  if (error) throw error
}

/** New bridges and new messages, live. RLS decides which messages reach me. */
export function onSocial(onConn: (c: Connection) => void, onMsg: (m: Message) => void) {
  const ch = supabase
    .channel('social-db')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'connections' }, (p) => onConn(p.new as Connection))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (p) => onMsg(p.new as Message))
    .subscribe()
  return () => void supabase.removeChannel(ch)
}
