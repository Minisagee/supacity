import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls, Stars, Text, Billboard, useTexture } from '@react-three/drei'
import { Suspense, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { floorsOf, signUrl, type Building } from './supabase'
import { DetailedBuilding, FLOOR } from './Buildings'

function Sign({ path, y }: { path: string; y: number }) {
  const tex = useTexture(signUrl(path))
  return (
    <Billboard position={[0, y, 0]}>
      <mesh>
        <planeGeometry args={[1.6, 1.6]} />
        <meshBasicMaterial map={tex} toneMapped={false} />
      </mesh>
    </Billboard>
  )
}

// Extra height above the roofline for antennas, domes and needles.
const ROOF_EXTRA: Record<Building['shape'], number> = { tower: 1.5, spire: 1.9, twist: 0.9, block: 0.4, dome: 1.1 }

function Tower({ b, mine, selected, onPick }: {
  b: Building; mine: boolean; selected: boolean; onPick: (b: Building) => void
}) {
  const target = floorsOf(b) * FLOOR
  const group = useRef<THREE.Group>(null)
  const born = useRef(performance.now())
  useFrame(() => {
    const g = group.current
    if (!g) return
    // rise on birth (ease-out over 1.5 s); new floors from likes appear in place
    const t = Math.min(1, (performance.now() - born.current) / 1500)
    const want = 1 - Math.pow(1 - t, 3)
    g.scale.y += (Math.max(want, 0.01) - g.scale.y) * 0.15
  })
  const top = target + 0.16 + ROOF_EXTRA[b.shape]
  return (
    <group position={[b.x, 0, b.z]}>
      <group ref={group} scale={[1, 0.01, 1]} onClick={(e) => { e.stopPropagation(); onPick(b) }}>
        <DetailedBuilding b={b} mine={mine} selected={selected} />
      </group>
      {b.sign_path && <Suspense fallback={null}><Sign path={b.sign_path} y={top + 1.4} /></Suspense>}
      <Suspense fallback={null}><Billboard position={[0, top + 0.35, 0]}>
        <Text fontSize={0.45} color="white" outlineWidth={0.03} outlineColor="black">
          {b.nickname}{b.likes ? ` ♥${b.likes}` : ''}
        </Text>
      </Billboard></Suspense>
    </group>
  )
}

export type Burst = { id: number; x: number; z: number; y: number; color: string; t0: number }

function Firework({ f }: { f: Burst }) {
  const pts = useRef<THREE.Points>(null)
  const dirs = useMemo(
    () => Array.from({ length: 80 }, () => new THREE.Vector3().randomDirection()),
    [],
  )
  const positions = useMemo(() => new Float32Array(80 * 3), [])
  useFrame(() => {
    const age = (performance.now() - f.t0) / 1000
    const r = age * 4
    dirs.forEach((d, i) => {
      positions[i * 3] = d.x * r
      positions[i * 3 + 1] = d.y * r - age * age * 1.5
      positions[i * 3 + 2] = d.z * r
    })
    if (pts.current) {
      pts.current.geometry.attributes.position.needsUpdate = true
      ;(pts.current.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - age / 2)
    }
  })
  return (
    <points ref={pts} position={[f.x, f.y, f.z]}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color={f.color} size={0.25} transparent />
    </points>
  )
}

function Fireflies({ count }: { count: number }) {
  const g = useRef<THREE.Group>(null)
  const seeds = useMemo(() => Array.from({ length: 200 }, () => Math.random() * 1000), [])
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    g.current?.children.forEach((c, i) => {
      const s = seeds[i]
      c.position.set(Math.sin(t * 0.3 + s) * 14, 4 + Math.sin(t * 0.7 + s * 2) * 2.5, Math.cos(t * 0.25 + s * 3) * 14)
    })
  })
  return (
    <group ref={g}>
      {Array.from({ length: Math.min(count, 200) }, (_, i) => (
        <mesh key={i}>
          <sphereGeometry args={[0.09, 8, 8]} />
          <meshBasicMaterial color="#fff6a8" />
        </mesh>
      ))}
    </group>
  )
}

const height = (b: Building) => floorsOf(b) * FLOOR
// crown floats above the roof details, the name and the sign
const crownY = (b: Building) => height(b) + 0.16 + ROOF_EXTRA[b.shape] + (b.sign_path ? 2.6 : 1.1)

/** Golden crown floating above the tallest tower. */
function Crown({ b }: { b: Building }) {
  const g = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    if (!g.current) return
    g.current.rotation.y = clock.elapsedTime * 0.8
    g.current.position.y = crownY(b) + Math.sin(clock.elapsedTime * 2) * 0.15
  })
  return (
    <group ref={g} position={[b.x, crownY(b), b.z]}>
      <mesh rotation-x={Math.PI / 2}>
        <torusGeometry args={[0.55, 0.12, 12, 32]} />
        <meshStandardMaterial color="#ffd166" emissive="#ffb347" emissiveIntensity={0.8} metalness={0.8} roughness={0.2} />
      </mesh>
      {[0, 1, 2, 3, 4].map((i) => {
        const a = (i / 5) * Math.PI * 2
        return (
          <mesh key={i} position={[Math.cos(a) * 0.55, 0.3, Math.sin(a) * 0.55]}>
            <coneGeometry args={[0.12, 0.45, 8]} />
            <meshStandardMaterial color="#ffd166" emissive="#ffb347" emissiveIntensity={0.8} metalness={0.8} roughness={0.2} />
          </mesh>
        )
      })}
      <pointLight color="#ffd166" intensity={6} distance={6} />
    </group>
  )
}

/** A glowing arc between two people who met. */
function Bridge({ from, to, fresh }: { from: Building; to: Building; fresh: boolean }) {
  const { geo, color } = useMemo(() => {
    const h = Math.min(height(from), height(to)) * 0.75 + 0.4
    const a = new THREE.Vector3(from.x, h, from.z)
    const c = new THREE.Vector3(to.x, h, to.z)
    const mid = a.clone().lerp(c, 0.5)
    mid.y += 1 + a.distanceTo(c) * 0.25
    const curve = new THREE.QuadraticBezierCurve3(a, mid, c)
    return {
      geo: new THREE.TubeGeometry(curve, 40, 0.06, 8, false),
      color: new THREE.Color(from.color).lerp(new THREE.Color(to.color), 0.5),
    }
  }, [from, to])
  useEffect(() => () => geo.dispose(), [geo])
  const m = useRef<THREE.MeshBasicMaterial>(null)
  useFrame(({ clock }) => {
    if (m.current) m.current.opacity = fresh ? 0.6 + Math.sin(clock.elapsedTime * 6) * 0.4 : 0.85
  })
  return (
    <mesh geometry={geo}>
      <meshBasicMaterial ref={m} color={color} transparent toneMapped={false} />
    </mesh>
  )
}

export type Link = { a: string; b: string; created_at: string }

const TOUR_SECONDS = 14

/** Flythrough: a sweeping orbit that dives in and ends facing the crowned tower. */
function Tour({ startedAt, target, onDone }: { startedAt: number; target?: Building; onDone: () => void }) {
  const look = useRef(new THREE.Vector3())
  useFrame(({ camera }) => {
    const t = (performance.now() - startedAt) / 1000 / TOUR_SECONDS
    if (t >= 1) return onDone()
    const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
    const tx = target?.x ?? 0, tz = target?.z ?? 0, th = target ? height(target) : 2
    const angle = ease * Math.PI * 2.5
    const radius = 30 - ease * 22
    const y = 22 - ease * 16 + th * ease * 0.8
    camera.position.set(tx * ease + Math.cos(angle) * radius, y, tz * ease + Math.sin(angle) * radius)
    look.current.set(tx * ease, th * 0.6 * ease, tz * ease)
    camera.lookAt(look.current)
  })
  return null
}

export function City({ buildings, me, selected, onPick, online, bursts, tour, onTourDone, links = [] }: {
  buildings: Building[]; me?: string; selected?: string
  onPick: (b: Building) => void; online: number; bursts: Burst[]
  tour?: number; onTourDone: () => void; links?: Link[]
}) {
  const byId = useMemo(() => Object.fromEntries(buildings.map((b) => [b.id, b])), [buildings])
  const now = Date.now()
  const tallest = buildings.reduce<Building | undefined>((t, b) => (!t || height(b) > height(t) ? b : t), undefined)
  return (
    <Canvas camera={{ position: [18, 16, 18], fov: 50 }} dpr={[1, 2]}>
      <color attach="background" args={['#05060f']} />
      <fog attach="fog" args={['#05060f', 30, 80]} />
      <ambientLight intensity={0.25} />
      <directionalLight position={[10, 20, 5]} intensity={0.8} />
      <Stars radius={90} depth={40} count={3000} factor={4} fade />
      <mesh rotation-x={-Math.PI / 2}>
        <circleGeometry args={[60, 64]} />
        <meshStandardMaterial color="#0b1020" />
      </mesh>
      <gridHelper args={[120, 60, '#1c2a4a', '#111a30']} position={[0, 0.01, 0]} />
      {buildings.map((b) => (
        <Tower key={b.id} b={b} mine={b.owner_id === me} selected={b.id === selected} onPick={onPick} />
      ))}
      {bursts.map((f) => <Firework key={f.id} f={f} />)}
      <Fireflies count={online} />
      {links.map((l) => byId[l.a] && byId[l.b] && (
        <Bridge key={l.a + l.b} from={byId[l.a]} to={byId[l.b]} fresh={now - Date.parse(l.created_at) < 60_000} />
      ))}
      {tallest && <Crown b={tallest} />}
      {tour ? <Tour startedAt={tour} target={tallest} onDone={onTourDone} /> : null}
      <OrbitControls enabled={!tour} autoRotate autoRotateSpeed={0.5} maxPolarAngle={Math.PI / 2.1} enableDamping />
    </Canvas>
  )
}
