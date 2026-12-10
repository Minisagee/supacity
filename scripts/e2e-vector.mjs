// Edge Function `embed` + pgvector `closest_builder`: similar sentences find each other.
import { createClient } from '@supabase/supabase-js'
import fs from 'fs'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.startsWith('VITE')).map((l) => l.split('=')))
const mk = () => createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } })
const people = [
  ['TestA', 'A mobile app for tracking my running workouts'],
  ['TestB', 'Fitness tracker that logs jogging and training sessions'],
  ['TestC', 'Medieval poetry archive for librarians'],
]
const clients = []
for (const [nick, pitch] of people) {
  const c = mk(); await c.auth.signInAnonymously(); clients.push(c)
  const r = await c.from('buildings').insert({ nickname: nick, pitch })
  if (r.error) { console.log('insert', nick, r.error.message); process.exit(1) }
}
for (const [i, c] of clients.entries()) {
  const { data, error } = await c.functions.invoke('embed', { method: 'POST' })
  console.log(people[i][0], '→', error ? 'ERROR ' + error.message : data.closest ? `${data.closest.nickname} (${data.closest.similarity.toFixed(2)})` : 'none yet')
}
const leak = await clients[0].from('buildings').select('embedding').limit(1)
console.log('embedding hidden from clients:', !!leak.error)
