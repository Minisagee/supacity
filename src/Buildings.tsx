import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import * as THREE from 'three'
import type { Building } from './supabase'

export const FLOOR = 0.35

/** Deterministic random from a string, so every screen draws the same lit windows. */
function rng(seed: string) {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619)
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    return ((h ^= h >>> 16) >>> 0) / 4294967296
  }
}

/** Facade: one row per floor, `cols` windows per row, some lit warm, some dark. */
function facadeTexture(seed: string, color: string, floors: number, cols: number) {
  const cell = 16
  const c = document.createElement('canvas')
  c.width = cols * cell
  c.height = Math.max(1, floors) * cell
  const g = c.getContext('2d')!
  const base = new THREE.Color(color)
  g.fillStyle = `#${base.clone().multiplyScalar(0.22).getHexString()}`
  g.fillRect(0, 0, c.width, c.height)
  // vertical mullions in the building colour
  g.fillStyle = `#${base.clone().multiplyScalar(0.55).getHexString()}`
  for (let x = 0; x <= cols; x++) g.fillRect(x * cell - 1, 0, 2, c.height)
  // floor slabs
  g.fillStyle = `#${base.clone().multiplyScalar(0.4).getHexString()}`
  for (let y = 0; y <= floors; y++) g.fillRect(0, y * cell - 1, c.width, 2)
  const r = rng(seed)
  const warm = ['#ffe6a6', '#fff4d6', '#ffd27a', '#cfe8ff']
  for (let y = 0; y < floors; y++) {
    for (let x = 0; x < cols; x++) {
      const lit = r() < 0.58
      g.fillStyle = lit ? warm[Math.floor(r() * warm.length)] : '#0a0f1c'
      g.fillRect(x * cell + 3, y * cell + 4, cell - 6, cell - 7)
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.NearestFilter
  tex.anisotropy = 4
  return tex
}

function useFacade(seed: string, color: string, floors: number, cols: number, glow: number) {
  const mat = useMemo(() => {
    const tex = facadeTexture(seed, color, floors, cols)
    return new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: 0.9,
      roughness: 0.4,
      metalness: 0.3,
    })
  }, [seed, color, floors, cols])
  useEffect(() => () => { mat.map?.dispose(); mat.dispose() }, [mat])
  mat.emissiveIntensity = glow
  return mat
}

function useRoofMat(color: string) {
  const mat = useMemo(() => new THREE.MeshStandardMaterial({
    color: new THREE.Color(color).multiplyScalar(0.35), roughness: 0.8, metalness: 0.2,
  }), [color])
  useEffect(() => () => mat.dispose(), [mat])
  return mat
}

/** Box with windows on the four sides and a plain roof. */
function FacadeBox({ w, d, h, y, facade, roof, rotation = 0 }: {
  w: number; d: number; h: number; y: number
  facade: THREE.Material; roof: THREE.Material; rotation?: number
}) {
  return (
    <mesh position={[0, y + h / 2, 0]} rotation-y={rotation} material={[facade, facade, roof, roof, facade, facade]}>
      <boxGeometry args={[w, h, d]} />
    </mesh>
  )
}

/** Red aviation light that blinks on top of tall buildings. */
function Beacon({ y, phase }: { y: number; phase: number }) {
  const m = useRef<THREE.MeshBasicMaterial>(null)
  useFrame(({ clock }) => {
    if (m.current) m.current.opacity = Math.sin(clock.elapsedTime * 3 + phase) > 0.2 ? 1 : 0.15
  })
  return (
    <mesh position={[0, y, 0]}>
      <sphereGeometry args={[0.07, 10, 10]} />
      <meshBasicMaterial ref={m} color="#ff3b3b" transparent toneMapped={false} />
    </mesh>
  )
}

function Antenna({ y, len, phase }: { y: number; len: number; phase: number }) {
  return (
    <group>
      <mesh position={[0, y + len / 2, 0]}>
        <cylinderGeometry args={[0.025, 0.04, len, 6]} />
        <meshStandardMaterial color="#9aa3b8" metalness={0.8} roughness={0.3} />
      </mesh>
      <Beacon y={y + len + 0.05} phase={phase} />
    </group>
  )
}

/** Glowing ring on the ground: yours, or the one you tapped. */
function BaseRing({ r, color, strong }: { r: number; color: string; strong: boolean }) {
  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, 0.02, 0]}>
      <ringGeometry args={[r, r + (strong ? 0.18 : 0.1), 48]} />
      <meshBasicMaterial color={color} transparent opacity={strong ? 0.95 : 0.6} toneMapped={false} />
    </mesh>
  )
}

type BodyProps = { b: Building; floors: number; H: number; glow: number; phase: number; roof: THREE.Material }

function BlockBody({ b, floors, H, glow, roof }: BodyProps) {
  const facade = useFacade(b.id, b.color, floors, 6, glow)
  return (
    <>
      <FacadeBox w={1.7} d={1.5} h={H} y={0} facade={facade} roof={roof} />
      {/* rooftop: helipad + AC units */}
      <mesh position={[0.25, H + 0.03, 0.1]}>
        <cylinderGeometry args={[0.45, 0.45, 0.06, 24]} />
        <meshStandardMaterial color="#2a3248" roughness={0.9} />
      </mesh>
      <mesh position={[0.25, H + 0.07, 0.1]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.3, 0.36, 24]} />
        <meshBasicMaterial color="#ffd166" toneMapped={false} />
      </mesh>
      {[-0.55, -0.3].map((x) => (
        <mesh key={x} position={[x, H + 0.12, -0.45]}>
          <boxGeometry args={[0.2, 0.24, 0.3]} />
          <meshStandardMaterial color="#6b7590" metalness={0.5} roughness={0.5} />
        </mesh>
      ))}
    </>
  )
}

function SpireBody({ b, floors, H, glow, phase, roof }: BodyProps) {
  // three setback tiers and a needle
  const f1 = Math.max(1, Math.round(floors * 0.5))
  const f2 = Math.max(1, Math.round(floors * 0.3))
  const f3 = Math.max(1, floors - f1 - f2)
  const t1 = useFacade(b.id + 'a', b.color, f1, 5, glow)
  const t2 = useFacade(b.id + 'b', b.color, f2, 4, glow)
  const t3 = useFacade(b.id + 'c', b.color, f3, 3, glow)
  const h1 = f1 * FLOOR, h2 = f2 * FLOOR, h3 = f3 * FLOOR
  const top = h1 + h2 + h3
  return (
    <>
      <FacadeBox w={1.15} d={1.15} h={h1} y={0} facade={t1} roof={roof} />
      <FacadeBox w={0.9} d={0.9} h={h2} y={h1} facade={t2} roof={roof} />
      <FacadeBox w={0.62} d={0.62} h={h3} y={h1 + h2} facade={t3} roof={roof} />
      <mesh position={[0, top + 0.45, 0]}>
        <coneGeometry args={[0.28, 0.9, 4]} />
        <meshStandardMaterial color={b.color} emissive={b.color} emissiveIntensity={0.6} metalness={0.7} roughness={0.25} />
      </mesh>
      <Antenna y={Math.max(top, H) + 0.9} len={0.8} phase={phase} />
    </>
  )
}

function DomeBody({ b, floors, H, glow, roof }: BodyProps) {
  const facade = useFacade(b.id, b.color, floors, 14, glow)
  return (
    <>
      <mesh position={[0, H / 2, 0]} material={[facade, roof, roof]}>
        <cylinderGeometry args={[0.8, 0.85, H, 28, 1, false]} />
      </mesh>
      <mesh position={[0, H, 0]}>
        <sphereGeometry args={[0.8, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color={b.color} emissive={b.color} emissiveIntensity={0.55}
          transparent opacity={0.75} metalness={0.6} roughness={0.15} />
      </mesh>
      <mesh position={[0, H + 0.82, 0]}>
        <cylinderGeometry args={[0.12, 0.16, 0.14, 12]} />
        <meshStandardMaterial color="#c9d1e6" metalness={0.8} roughness={0.3} />
      </mesh>
    </>
  )
}

function TwistBody({ b, floors, H, glow, phase, roof }: BodyProps) {
  // every floor turns a little: a real twisting tower
  const facade = useFacade(b.id, b.color, 1, 4, glow)
  return (
    <>
      {Array.from({ length: floors }, (_, i) => (
        <FacadeBox key={i} w={0.95} d={0.95} h={FLOOR * 0.96} y={i * FLOOR}
          rotation={i * 0.11} facade={facade} roof={roof} />
      ))}
      <Antenna y={H} len={0.7} phase={phase} />
    </>
  )
}

function TowerBody({ b, floors, H, glow, phase, roof }: BodyProps) {
  // classic tower: shaft, setback crown, antenna
  const facade = useFacade(b.id, b.color, floors, 4, glow)
  return (
    <>
      <FacadeBox w={1.05} d={1.05} h={H} y={0} facade={facade} roof={roof} />
      <mesh position={[0, H + 0.18, 0]}>
        <boxGeometry args={[0.7, 0.36, 0.7]} />
        <meshStandardMaterial color={b.color} emissive={b.color} emissiveIntensity={0.35} metalness={0.5} roughness={0.4} />
      </mesh>
      <Antenna y={H + 0.36} len={1} phase={phase} />
    </>
  )
}

const BODIES: Record<Building['shape'], (p: BodyProps) => ReactNode> = {
  block: BlockBody, spire: SpireBody, dome: DomeBody, twist: TwistBody, tower: TowerBody,
}

/** The whole building for one citizen. Height = floors × FLOOR; details depend on shape. */
export function DetailedBuilding({ b, mine, selected }: { b: Building; mine: boolean; selected: boolean }) {
  const floors = b.base_floors + b.likes
  const H = floors * FLOOR
  const glow = selected ? 1.4 : mine ? 1.15 : 0.9
  const phase = useMemo(() => rng(b.id)() * 6, [b.id])
  const roof = useRoofMat(b.color)
  const Body = BODIES[b.shape] ?? TowerBody
  const wide = b.shape === 'block'
  return (
    <>
      {/* podium the building stands on */}
      <mesh position={[0, 0.08, 0]} material={roof}>
        <boxGeometry args={[wide ? 2.1 : 1.5, 0.16, wide ? 1.9 : 1.5]} />
      </mesh>
      <group position={[0, 0.16, 0]}>
        <Body b={b} floors={floors} H={H} glow={glow} phase={phase} roof={roof} />
      </group>
      {/* glowing ring on the ground: yours, or the one you tapped */}
      {(mine || selected) && <BaseRing r={1.15} color={b.color} strong={selected} />}
    </>
  )
}
