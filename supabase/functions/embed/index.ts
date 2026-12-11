// embed: turns the caller's tower sentence into a vector with Supabase's built-in gte-small model.
import { createClient } from 'npm:@supabase/supabase-js@2'

const model = new Supabase.ai.Session('gte-small')
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

  const jwt = req.headers.get('Authorization')?.replace('Bearer ', '')
  if (!jwt) return json({ error: 'sign in first' }, 401)

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data: { user }, error: authError } = await admin.auth.getUser(jwt)
  if (authError || !user) return json({ error: 'sign in first' }, 401)

  // Only the caller's own tower on this planet.
  const { event_id } = await req.json().catch(() => ({ event_id: null }))
  if (!event_id) return json({ error: 'event_id required' }, 400)
  const { data: tower } = await admin.from('buildings').select('id, pitch, looking_for')
    .eq('owner_id', user.id).eq('event_id', event_id).single()
  if (!tower) return json({ error: 'raise a tower first' }, 404)

  // What you build and who you want to meet, so matches work both ways.
  const text = tower.looking_for ? `Building: ${tower.pitch}. Looking for: ${tower.looking_for}` : tower.pitch
  const embedding = await model.run(text, { mean_pool: true, normalize: true })
  const { error } = await admin.from('buildings').update({ embedding: JSON.stringify(embedding) }).eq('id', tower.id)
  if (error) return json({ error: error.message }, 500)

  const { data: closest } = await admin.rpc('closest_builder', { target: tower.id })
  return json({ id: tower.id, closest: closest?.[0] ?? null })
})
