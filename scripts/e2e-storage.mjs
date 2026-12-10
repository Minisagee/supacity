// Storage: upload only into your own folder; attach only your own file to your tower.
import { createClient } from '@supabase/supabase-js'
import fs from 'fs'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.startsWith('VITE')).map((l) => l.split('=')))
const mk = () => createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } })
const a = mk(), b = mk()
const ua = (await a.auth.signInAnonymously()).data.user, ub = (await b.auth.signInAnonymously()).data.user
await a.from('buildings').insert({ nickname: 'TestSign', pitch: 'Storage check tower' })
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const own = await a.storage.from('signs').upload(`${ua.id}/sign-1.png`, png, { contentType: 'image/png' })
console.log('upload own folder:', own.error?.message ?? 'ok')
const other = await b.storage.from('signs').upload(`${ua.id}/evil.png`, png, { contentType: 'image/png' })
console.log('upload other folder blocked:', !!other.error)
const txt = await a.storage.from('signs').upload(`${ua.id}/x.html`, Buffer.from('<h1>'), { contentType: 'text/html' })
console.log('non-image blocked:', !!txt.error)
const steal = await b.rpc('set_sign', { path: `${ua.id}/sign-1.png` })
console.log('attach other path blocked:', !!steal.error)
const set = await a.rpc('set_sign', { path: `${ua.id}/sign-1.png` })
console.log('attach own sign:', set.error?.message ?? 'ok')
const row = await a.from('buildings').select('sign_path').eq('owner_id', ua.id).single()
const pub = await fetch(a.storage.from('signs').getPublicUrl(row.data.sign_path).data.publicUrl)
console.log('public url:', pub.status)
