import { Canvas, useFrame } from '@react-three/fiber'
import { Billboard, OrbitControls, Stars, Text } from '@react-three/drei'
import { Suspense, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { createEvent, type Planet } from './social'

/** One event = one planet. Size grows with the people on it; rings show meetings. */
function PlanetMesh({ p, onOpen }: { p: Planet; onOpen: (slug: string) => void }) {
  const g = useRef<THREE.Group>(null)
  const [hover, setHover] = useState(false)
  const r = 0.9 + Math.sqrt(p.people) * 0.45
  const towers = useMemo(() => Array.from({ length: Math.min(p.people, 40) }, (_, i) => {
    // little lit towers on the planet's surface, on a golden spiral
    const y = 1 - (i + 0.5) / Math.max(p.people, 1) * 1.2
    const rad = Math.sqrt(1 - y * y)
    const th = i * 2.399963
    return { dir: new THREE.Vector3(Math.cos(th) * rad, y, Math.sin(th) * rad).normalize(), h: 0.15 + ((i * 37) % 10) / 40 }
  }), [p.people])
  useFrame((_, dt) => { if (g.current) g.current.rotation.y += dt * 0.15 })
  const color = new THREE.Color(p.color)
  return (
    <group position={[p.px, p.py, p.pz]}>
      <group ref={g}
        onClick={(e) => { e.stopPropagation(); onOpen(p.slug) }}
        onPointerOver={(e) => { e.stopPropagation(); setHover(true); document.body.style.cursor = 'pointer' }}
        onPointerOut={() => { setHover(false); document.body.style.cursor = '' }}>
        <mesh>
          <sphereGeometry args={[r, 48, 32]} />
          <meshStandardMaterial color="#1f7a4a" emissive={color} emissiveIntensity={hover ? 0.35 : 0.12} roughness={0.85} />
        </mesh>
        {/* atmosphere */}
        <mesh scale={1.08}>
          <sphereGeometry args={[r, 32, 24]} />
          <meshBasicMaterial color={color} transparent opacity={hover ? 0.22 : 0.12} side={THREE.BackSide} />
        </mesh>
        {towers.map((t, i) => {
          const pos = t.dir.clone().multiplyScalar(r + t.h / 2)
          const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), t.dir)
          return (
            <mesh key={i} position={pos} quaternion={q}>
              <boxGeometry args={[0.09, t.h, 0.09]} />
              <meshBasicMaterial color={i % 3 ? '#ffe6a6' : p.color} toneMapped={false} />
            </mesh>
          )
        })}
      </group>
      {p.meetings > 0 && (
        <mesh rotation-x={Math.PI / 2.3}>
          <torusGeometry args={[r * 1.45, 0.03 + Math.min(p.meetings, 30) * 0.004, 8, 64]} />
          <meshBasicMaterial color={p.color} transparent opacity={0.75} toneMapped={false} />
        </mesh>
      )}
      <Suspense fallback={null}>
        <Billboard position={[0, r + 0.9, 0]}>
          <Text fontSize={0.5} color="white" outlineWidth={0.03} outlineColor="black" maxWidth={8} textAlign="center">
            {p.name}
          </Text>
          <Text position={[0, -0.5, 0]} fontSize={0.3} color="#b8bfe6" outlineWidth={0.02} outlineColor="black">
            {`${p.people} people · ${p.meetings} meetings`}
          </Text>
        </Billboard>
      </Suspense>
    </group>
  )
}

export function Universe({ planets, go }: { planets: Planet[]; go: (path: string) => void }) {
  const [name, setName] = useState('')
  const [about, setAbout] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [panel, setPanel] = useState(true)
  const open = (slug: string) => go(`/e/${slug}`)
  const people = planets.reduce((s, p) => s + p.people, 0)
  const meetings = planets.reduce((s, p) => s + p.meetings, 0)

  return (
    <div className="app">
      <Canvas camera={{ position: [0, 9, 22], fov: 50 }} dpr={[1, 2]}>
        <color attach="background" args={['#03040b']} />
        <ambientLight intensity={0.35} />
        <pointLight position={[0, 0, 0]} intensity={60} color="#fff2cc" distance={80} />
        <directionalLight position={[10, 20, 10]} intensity={0.6} />
        <Stars radius={120} depth={60} count={6000} factor={4} fade />
        {planets.map((p) => <PlanetMesh key={p.id} p={p} onOpen={open} />)}
        <OrbitControls autoRotate autoRotateSpeed={0.25} enableDamping maxDistance={120} minDistance={4} />
      </Canvas>

      <button className="hudtoggle" onClick={() => setPanel(!panel)}>{panel ? '▾ Hide' : '☰ Menu'}</button>

      {panel && (
        <main className="hud universe">
          <header>
            <h1>SupaCity</h1>
            <p className="tag">The networking app for meetups, hackathons and conferences. Every event is a planet; every person is a tower.</p>
            <div className="stats">
              <span><b>{planets.length}</b> planets</span>
              <span><b>{people}</b> people</span>
              <span><b>{meetings}</b> 🤝 meetings</span>
            </div>
          </header>

          <section className="sheet">
            <h2>🪐 Create a planet for your event</h2>
            <p className="hint">Put the QR on the big screen. Guests say what they build and who they want to meet, get 3 people to find, and grow the city with every real meeting.</p>
            <form className="stack" onSubmit={async (e) => {
              e.preventDefault()
              setBusy(true); setMsg('')
              try { const slug = await createEvent(name.trim(), about.trim()); go(`/e/${slug}?screen`) }
              catch (err) { setMsg(String((err as Error).message ?? err)) }
              setBusy(false)
            }}>
              <input placeholder="Event name, e.g. London AI Meetup #12" maxLength={60} required value={name} onChange={(e) => setName(e.target.value)} />
              <input placeholder="One line about it (optional)" maxLength={200} value={about} onChange={(e) => setAbout(e.target.value)} />
              <button disabled={busy || name.trim().length < 3}>{busy ? 'Creating…' : 'Create planet & open the big screen'}</button>
            </form>
            {msg && <p className="err">{msg}</p>}
          </section>

          <section className="sheet">
            <h2>🌌 Planets</h2>
            <ul className="planets">
              {[...planets].sort((a, b) => b.people - a.people).map((p) => (
                <li key={p.id}>
                  <a href={`/e/${p.slug}`} onClick={(e) => { e.preventDefault(); open(p.slug) }}>
                    <span style={{ color: p.color }}>●</span> <b>{p.name}</b>
                    <span className="hint"> · {p.people} people · {p.meetings} meetings</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </main>
      )}
    </div>
  )
}
