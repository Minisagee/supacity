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
  sign_path: string | null
  looking_for: string | null
  links: number
  event_id?: string
}

/** Floors on screen: base + likes + people met. */
export const floorsOf = (b: Building) => b.base_floors + b.likes + (b.links ?? 0)

const COLS = 'id,owner_id,nickname,pitch,shape,base_floors,color,likes,x,z,created_at,sign_path,looking_for,links,event_id'

export type Closest = { id: string; nickname: string; pitch: string; similarity: number }

/** Edge Function `embed`: gte-small embedding of my sentence, then the nearest builder (pgvector). */
export async function embedMine(eventId: string): Promise<Closest | null> {
  const { data, error } = await supabase.functions.invoke('embed', { method: 'POST', body: { event_id: eventId } })
  if (error) throw error
  return data.closest
}

export async function closestTo(id: string): Promise<Closest | null> {
  const { data, error } = await supabase.rpc('closest_builder', { target: id })
  if (error) throw error
  return data?.[0] ?? null
}

/** Storage: shrink the image in the browser, upload to signs/<uid>/, attach it to my tower. */
export async function uploadSign(file: File, userId: string, eventId: string) {
  const bitmap = await createImageBitmap(file)
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const s = Math.min(bitmap.width, bitmap.height)
  canvas.getContext('2d')!.drawImage(bitmap, (bitmap.width - s) / 2, (bitmap.height - s) / 2, s, s, 0, 0, size, size)
  const blob = await new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('image'))), 'image/jpeg', 0.85))
  const path = `${userId}/sign-${Date.now()}.jpg`
  const up = await supabase.storage.from('signs').upload(path, blob, { contentType: 'image/jpeg' })
  if (up.error) throw up.error
  const { error } = await supabase.rpc('set_sign', { path, ev: eventId })
  if (error) throw error
}

export const signUrl = (path: string) => supabase.storage.from('signs').getPublicUrl(path).data.publicUrl

export async function ensureSession() {
  const { data } = await supabase.auth.getSession()
  if (data.session) {
    // A stored session can outlive its user (e.g. after a reset): check with the server.
    const { data: live, error } = await supabase.auth.getUser()
    if (!error && live.user) return live.user
    await supabase.auth.signOut({ scope: 'local' })
  }
  const { data: anon, error } = await supabase.auth.signInAnonymously()
  if (error) throw error
  return anon.user!
}

export async function loadCity(eventId: string): Promise<Building[]> {
  const { data, error } = await supabase.from('buildings').select(COLS).eq('event_id', eventId).order('created_at')
  if (error) throw error
  return data as Building[]
}

/** Live city: inserts and like updates. Returns unsubscribe. */
export function onCity(eventId: string, handler: (b: Building) => void) {
  const ch = supabase
    .channel(`city-db:${eventId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'buildings', filter: `event_id=eq.${eventId}` }, (p) => {
      if (p.new && 'id' in p.new) {
        const { embedding: _e, ...b } = p.new as Building & { embedding?: unknown }
        handler(b as Building)
      }
    })
    .subscribe()
  return () => void supabase.removeChannel(ch)
}

export type Cheer = { building_id: string; color: string }

/** Presence (people online) + broadcast (cheers → fireworks). */
export function joinCity(
  eventId: string,
  me: { nickname: string; color: string },
  onCount: (n: number) => void,
  onCheer: (c: Cheer) => void,
  onTour: () => void = () => {},
) {
  const ch = supabase.channel(`city-live:${eventId}`, {
    config: { presence: { key: crypto.randomUUID() }, broadcast: { self: true } },
  })
  ch.on('presence', { event: 'sync' }, () => onCount(Object.keys(ch.presenceState()).length))
    .on('broadcast', { event: 'cheer' }, ({ payload }) => onCheer(payload as Cheer))
    .on('broadcast', { event: 'tour' }, () => onTour())
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') await ch.track(me)
    })
  return {
    cheer: (c: Cheer) => ch.send({ type: 'broadcast', event: 'cheer', payload: c }),
    tour: () => ch.send({ type: 'broadcast', event: 'tour', payload: {} }),
    leave: () => void supabase.removeChannel(ch),
  }
}
