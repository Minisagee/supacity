// Connect + chat: recommendations, meet codes, bridges, room and private messages.
// Prints the test user ids on the last line so they can be removed afterwards.
import { createClient } from '@supabase/supabase-js'
import fs from 'fs'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.startsWith('VITE')).map((l) => l.split('=')))
const mk = () => createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } })
const ppl = [
  ['TestDev', 'An AI tool that writes SQL migrations', 'a designer for my product'],
  ['TestDesign', 'I design interfaces for developer tools', 'a developer building AI tools'],
  ['TestChef', 'Vegan bakery delivery in Hackney', 'local cafes to stock my cakes'],
]
const users = []
for (const [nickname, pitch, looking_for] of ppl) {
  const c = mk(); const u = (await c.auth.signInAnonymously()).data.user
  const r = await c.from('buildings').insert({ nickname, pitch, looking_for })
  if (r.error) { console.log('insert', nickname, r.error.message); process.exit(1) }
  await c.functions.invoke('embed', { method: 'POST' })
  users.push({ c, u, nickname })
}
const [dev, design, chef] = users
const recs = (await dev.c.rpc('recommendations')).data ?? []
console.log('dev recs:', recs.map((r) => `${r.nickname} ${Math.round(r.similarity * 100)}%`).join(', '))
const code = (await design.c.rpc('my_meet_code')).data
console.log('design has a code:', /^[A-Z2-9]{5}$/.test(code))
const peek = await chef.c.from('meet_codes').select('code')
console.log('others cannot read codes:', (peek.data ?? []).length === 1)
const self = await design.c.rpc('connect', { code })
console.log('own code rejected:', !!self.error)
const met = await dev.c.rpc('connect', { code: code.toLowerCase() })
console.log('dev met:', met.data?.[0]?.nickname)
const again = await dev.c.rpc('connect', { code })
const links = (await dev.c.from('buildings').select('nickname,links').in('nickname', ['TestDev', 'TestDesign'])).data
console.log('links (no double count):', links.map((l) => `${l.nickname}=${l.links}`).join(' '), !again.error)
const recs2 = (await dev.c.rpc('recommendations')).data ?? []
console.log('met person leaves recs:', !recs2.some((r) => r.nickname === 'TestDesign'))
const room = await chef.c.from('messages').insert({ body: 'hello room', recipient: null })
const dm = await dev.c.from('messages').insert({ body: 'where are you?', recipient: design.u.id })
console.log('room + dm sent:', !room.error && !dm.error)
const seenByDesign = (await design.c.from('messages').select('body')).data.map((m) => m.body)
const seenByChef = (await chef.c.from('messages').select('body')).data.map((m) => m.body)
console.log('design sees dm:', seenByDesign.includes('where are you?'), '| chef cannot:', !seenByChef.includes('where are you?'))
const spoof = await chef.c.from('messages').insert({ body: 'fake', recipient: null, sender: dev.u.id })
const spoofed = (await chef.c.from('messages').select('sender').eq('body', 'fake')).data
console.log('sender spoof blocked:', !!spoof.error || spoofed.every((m) => m.sender === chef.u.id))
const rude = await chef.c.from('messages').insert({ body: 'shit', recipient: null })
console.log('rude message blocked:', !!rude.error)
const noTower = mk(); await noTower.auth.signInAnonymously()
const lurk = await noTower.from('messages').insert({ body: 'hi', recipient: null })
console.log('no tower, no chat:', !!lurk.error)
users.push({ u: (await noTower.auth.getUser()).data.user })
console.log('IDS ' + users.map((x) => x.u.id).join(','))
