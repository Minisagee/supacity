// Universe: planets per event, towers/likes/meetings/chat scoped to a planet. Prints test user ids and slugs last.
import { createClient } from '@supabase/supabase-js'
import fs from 'fs'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.startsWith('VITE')).map((l) => l.split('=').map((s) => s.trim())))
const mk = () => createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } })
const ok = (name, cond, extra = '') => console.log(cond ? 'PASS' : 'FAIL', name, extra)
const users = []
const user = async () => { const c = mk(); const u = (await c.auth.signInAnonymously()).data.user; users.push(u.id); return { c, u } }

const host = await user()
const s1 = (await host.c.rpc('create_event', { name: 'Test Planet Alpha', about: 'e2e' })).data
const s2 = (await host.c.rpc('create_event', { name: 'Test Planet Alpha' })).data
ok('create planet + unique slug', s1 === 'test-planet-alpha' && s2 === 'test-planet-alpha-1', `${s1} ${s2}`)
ok('links rejected in planet name', !!(await host.c.rpc('create_event', { name: 'Visit https://spam.example' })).error)

const anon = mk()
const pub = (await anon.from('events').select('id,slug').in('slug', [s1, s2])).data
ok('anon sees planets (SEO)', pub?.length === 2)
const [e1, e2] = [pub.find((p) => p.slug === s1).id, pub.find((p) => p.slug === s2).id]

const a = await user(), b = await user()
const tower = async (p, ev, n) => (await p.c.from('buildings').insert({ nickname: n, pitch: `Test planet tower ${n}`, event_id: ev }).select('id').single())
const a1 = await tower(a, e1, 'TestUA'), b1 = await tower(b, e1, 'TestUB')
const a2 = await tower(a, e2, 'TestUA2')
ok('same person, towers on two planets', !a1.error && !a2.error, a2.error?.message ?? '')
ok('one tower per planet', !!(await tower(a, e1, 'TestUA3')).error)
const anonTowers = (await anon.from('buildings').select('nickname,pitch').eq('event_id', e1)).data
ok('anon reads planet towers', anonTowers?.length === 2)
ok('anon cannot read owner_id', !!(await anon.from('buildings').select('owner_id').eq('event_id', e1)).error)

ok('likes counted per planet', (await a.c.rpc('likes_left', { ev: e1 })).data === 3)
await a.c.rpc('like_building', { target: b1.data.id })
ok('like on planet 1 spends planet 1 only', (await a.c.rpc('likes_left', { ev: e1 })).data === 2 && (await a.c.rpc('likes_left', { ev: e2 })).data === 3)

const codeB = (await b.c.rpc('my_meet_code', { ev: e1 })).data
ok('meet code per planet', /^[A-Z2-9]{5}$/.test(codeB ?? ''))
ok('meet_event finds the planet', (await a.c.rpc('meet_event', { code: codeB })).data === s1)
const met = await a.c.rpc('connect', { code: codeB })
ok('connect returns planet slug', met.data?.[0]?.slug === s1, met.error?.message ?? '')
const c = await user()
const cross = await c.c.rpc('connect', { code: codeB })
ok('no tower on that planet: connect refused', cross.error?.message === 'Raise your tower on this planet first.')

await a.c.from('messages').insert({ body: 'hello planet 1', event_id: e1 })
const bMsgs = (await b.c.from('messages').select('body').eq('event_id', e1)).data
ok('room chat per planet', bMsgs?.some((m) => m.body === 'hello planet 1'))
ok('cannot post on a planet without a tower', !!(await b.c.from('messages').insert({ body: 'x', event_id: e2 })).error)

const uni = (await anon.rpc('universe')).data
const p1 = uni?.find((p) => p.slug === s1)
ok('universe counts', p1?.people === 2 && p1?.meetings === 1, JSON.stringify(p1 && { people: p1.people, meetings: p1.meetings }))
console.log('IDS ' + users.join(','))
console.log('SLUGS ' + [s1, s2].join(','))
