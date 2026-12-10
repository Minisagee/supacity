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

/** Radius the green land needs to hold every tower, plus a park ring. */
function landRadius(buildings: Building[]) {
  const far = buildings.reduce((m, b) => Math.max(m, Math.hypot(b.x, b.z)), 0)
  return Math.max(4, far + 3)
}

/** Green foundation: an island that grows with the city, with trees around its edge. */
function Foundation({ radius }: { radius: number }) {
  const land = useRef<THREE.Group>(null)
  const current = useRef(radius)
  useFrame(() => {
    current.current += (radius - current.current) * 0.04
    land.current?.scale.set(current.current, 1, current.current)
  })
  // trees on the park ring, deterministic so every screen matches
  const trees = useMemo(() => {
    const n = Math.floor(radius * 3.2)
    return Array.from({ length: n }, (_, i) => {
      const a = i * 2.399963 + 0.7
      const r = radius - 0.9 - ((i * 37) % 10) / 10 * 1.4
      const h = 0.5 + ((i * 53) % 10) / 10 * 0.6
      return { x: Math.cos(a) * r, z: Math.sin(a) * r, h, id: i, tint: ['#2f9e5b', '#3ecf8e', '#249d6a', '#5fd38d'][i % 4] }
    })
  }, [radius])
  return (
    <group>
      <group ref={land} scale={[radius, 1, radius]}>
        {/* grass top, then an earth rim underneath */}
        <mesh position={[0, -0.03, 0]}>
          <cylinderGeometry args={[1, 1, 0.1, 96]} />
          <meshStandardMaterial color="#1f7a4a" roughness={0.95} />
        </mesh>
        <mesh position={[0, -0.5, 0]}>
          <cylinderGeometry args={[0.99, 0.9, 0.85, 96]} />
          <meshStandardMaterial color="#3b2a1c" roughness={1} />
        </mesh>
        {/* soft glowing edge */}
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.025, 0]}>
          <ringGeometry args={[0.985, 1.005, 96]} />
          <meshBasicMaterial color="#3ecf8e" transparent opacity={0.7} toneMapped={false} />
        </mesh>
      </group>
      {trees.map((t) => <Tree key={t.id} x={t.x} z={t.z} h={t.h} tint={t.tint} />)}
    </group>
  )
}

function Tree({ x, z, h, tint }: { x: number; z: number; h: number; tint: string }) {
  const g = useRef<THREE.Group>(null)
  const born = useRef(performance.now())
  useFrame(() => {
    if (!g.current) return
    const t = Math.min(1, (performance.now() - born.current) / 900)
    g.current.scale.setScalar(1 - Math.pow(1 - t, 3))
  })
  return (
    <group ref={g} position={[x, 0.02, z]} scale={0.001}>
      <mesh position={[0, h * 0.2, 0]}>
        <cylinderGeometry args={[0.05, 0.07, h * 0.4, 6]} />
        <meshStandardMaterial color="#5b3d25" />
      </mesh>
      <mesh position={[0, h * 0.4 + h * 0.35, 0]}>
        <coneGeometry args={[h * 0.42, h * 0.8, 7]} />
        <meshStandardMaterial color={tint} roughness={0.8} />
      </mesh>
    </group>
  )
}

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
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.95, 0]}>
        <circleGeometry args={[60, 64]} />
        <meshStandardMaterial color="#0b1020" />
      </mesh>
      <gridHelper args={[120, 60, '#1c2a4a', '#111a30']} position={[0, -0.94, 0]} />
      <Foundation radius={landRadius(buildings)} />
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
