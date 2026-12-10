import { createClient } from '@supabase/supabase-js'

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
)

export type Building = {
  id: string
  owner_id: string
  nickname: string
  pitch: string
  shape: 'tower' | 'spire' | 'twist' | 'block' | 'dome'
  base_floors: number
  color: string
  likes: number
  x: number
  z: number
  created_at: string
}

export async function ensureSession() {
  const { data } = await supabase.auth.getSession()
  if (data.session) return data.session.user
  const { data: anon, error } = await supabase.auth.signInAnonymously()
  if (error) throw error
  return anon.user!
}

export async function loadCity(): Promise<Building[]> {
  const { data, error } = await supabase.from('buildings').select('*').order('created_at')
  if (error) throw error
  return data as Building[]
}

/** Live city: inserts and like updates. Returns unsubscribe. */
export function onCity(handler: (b: Building) => void) {
  const ch = supabase
    .channel('city-db')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'buildings' }, (p) => {
      if (p.new && 'id' in p.new) handler(p.new as Building)
    })
    .subscribe()
  return () => void supabase.removeChannel(ch)
}

export type Cheer = { building_id: string; color: string }

/** Presence (people online) + broadcast (cheers → fireworks). */
export function joinCity(
  me: { nickname: string; color: string },
  onCount: (n: number) => void,
  onCheer: (c: Cheer) => void,
) {
  const ch = supabase.channel('city-live', {
    config: { presence: { key: crypto.randomUUID() }, broadcast: { self: true } },
  })
  ch.on('presence', { event: 'sync' }, () => onCount(Object.keys(ch.presenceState()).length))
    .on('broadcast', { event: 'cheer' }, ({ payload }) => onCheer(payload as Cheer))
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') await ch.track(me)
    })
  return {
    cheer: (c: Cheer) => ch.send({ type: 'broadcast', event: 'cheer', payload: c }),
    leave: () => void supabase.removeChannel(ch),
  }
}
