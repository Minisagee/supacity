import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls, Stars, Text, Billboard, useTexture } from '@react-three/drei'
import { Suspense, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { signUrl, type Building } from './supabase'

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

const FLOOR = 0.35

function Tower({ b, mine, selected, onPick }: {
  b: Building; mine: boolean; selected: boolean; onPick: (b: Building) => void
}) {
  const floors = b.base_floors + b.likes
  const target = floors * FLOOR
  const group = useRef<THREE.Group>(null)
  const born = useRef(performance.now())
  useFrame(() => {
    const g = group.current
    if (!g) return
    // rise on birth, ease toward target height when likes arrive
    const t = Math.min(1, (performance.now() - born.current) / 1500)
    const want = target * (1 - Math.pow(1 - t, 3))
    g.scale.y += (Math.max(want, 0.01) / target - g.scale.y) * 0.15
    if (b.shape === 'twist') g.rotation.y += 0.004
  })
  const geo = useMemo(() => {
    switch (b.shape) {
      case 'spire': return <coneGeometry args={[0.7, target, 6]} />
      case 'dome': return <cylinderGeometry args={[0.55, 0.9, target, 24]} />
      case 'block': return <boxGeometry args={[1.5, target, 1.5]} />
      case 'twist': return <cylinderGeometry args={[0.45, 0.75, target, 5]} />
      default: return <boxGeometry args={[1, target, 1]} />
    }
  }, [b.shape, target])
  const color = new THREE.Color(b.color)
  return (
    <group position={[b.x, 0, b.z]}>
      <group ref={group} scale={[1, 0.01, 1]}>
        <mesh
          position={[0, target / 2, 0]}
          onClick={(e) => { e.stopPropagation(); onPick(b) }}
        >
          {geo}
          <meshStandardMaterial
            color={color}
            emissive={color}
            emissiveIntensity={selected ? 0.9 : mine ? 0.6 : 0.25}
            roughness={0.35}
            metalness={0.4}
          />
        </mesh>
      </group>
      {b.sign_path && <Suspense fallback={null}><Sign path={b.sign_path} y={target + 2.1} /></Suspense>}
      <Suspense fallback={null}><Billboard position={[0, target + 0.8, 0]}>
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

export function City({ buildings, me, selected, onPick, online, bursts }: {
  buildings: Building[]; me?: string; selected?: string
  onPick: (b: Building) => void; online: number; bursts: Burst[]
}) {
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
      <OrbitControls autoRotate autoRotateSpeed={0.5} maxPolarAngle={Math.PI / 2.1} enableDamping />
    </Canvas>
  )
}
