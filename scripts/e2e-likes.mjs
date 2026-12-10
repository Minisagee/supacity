// Likes are earned by meeting: 3 to start, +2 per person met. Prints test user ids last.
import { createClient } from '@supabase/supabase-js'
import fs from 'fs'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.startsWith('VITE')).map((l) => l.split('=')))
const mk = () => createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } })
const people = []
for (let i = 0; i < 7; i++) {
  const c = mk(); const u = (await c.auth.signInAnonymously()).data.user
  const r = await c.from('buildings').insert({ nickname: `TestL${i}`, pitch: `Likes test tower ${i}` }).select('id').single()
  if (r.error) { console.log(r.error.message); process.exit(1) }
  people.push({ c, u, id: r.data.id })
}
const [me, ...others] = people
const left = async () => (await me.c.rpc('likes_left')).data
console.log('start:', await left())
for (const o of others.slice(0, 3)) await me.c.rpc('like_building', { target: o.id })
console.log('after 3 likes:', await left())
const out = await me.c.rpc('like_building', { target: others[3].id })
console.log('4th like blocked:', out.error?.message)
const code = (await others[5].c.rpc('my_meet_code')).data
await me.c.rpc('connect', { code })
console.log('after meeting someone:', await left())
const ok = await me.c.rpc('like_building', { target: others[3].id })
console.log('can like again:', !ok.error, '| left now:', await left())
console.log('IDS ' + people.map((p) => p.u.id).join(','))
