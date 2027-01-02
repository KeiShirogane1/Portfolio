import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

const MAX_WISPS = 60

// Layer 1: direct bowl & broth-pot steam plumes
// Layer 2: higher backlit golden/amber ribbons rising into hood & counter shafts
const EMITTERS = [
  { pos: [0.12, 0.96, -1.55], count: 7, rise: 0.30, baseScale: 0.16, speed: 0.34, spread: 0.032, layer: 1, isPot1: false },
  { pos: [0.12, 0.96, -2.36], count: 7, rise: 0.32, baseScale: 0.18, speed: 0.36, spread: 0.035, layer: 1, isPot1: false },
  { pos: [0.12, 0.96, -3.35], count: 7, rise: 0.30, baseScale: 0.16, speed: 0.33, spread: 0.032, layer: 1, isPot1: false },
  { pos: [1.04, 1.10, -2.38], count: 9, rise: 0.50, baseScale: 0.28, speed: 0.45, spread: 0.056, layer: 1, isPot1: true },
  { pos: [1.04, 1.10, -2.78], count: 8, rise: 0.45, baseScale: 0.24, speed: 0.41, spread: 0.050, layer: 1, isPot1: false },
  { pos: [0.99, 1.24, -2.42], count: 6, rise: 0.48, baseScale: 0.31, speed: 0.28, spread: 0.072, layer: 2, isPot1: true },
  { pos: [0.99, 1.24, -2.72], count: 6, rise: 0.44, baseScale: 0.28, speed: 0.26, spread: 0.068, layer: 2, isPot1: false },
  { pos: [0.08, 1.16, -1.85], count: 5, rise: 0.42, baseScale: 0.23, speed: 0.24, spread: 0.056, layer: 2, isPot1: false },
  { pos: [0.10, 1.16, -2.62], count: 5, rise: 0.42, baseScale: 0.23, speed: 0.25, spread: 0.058, layer: 2, isPot1: false },
]

const SCRATCH_OBJ = new THREE.Object3D()
const SCRATCH_COLOR = new THREE.Color()

// Round-robin interleave emitters so lower mobile counts still cover every bowl, pot & layer.
function createWispSeeds() {
  const buckets = EMITTERS.map((em, eIdx) => {
    const items = []
    for (let k = 0; k < em.count; k += 1) {
      const globalIdx = eIdx * 7 + k
      const frac = (k / em.count + eIdx * 0.13) % 1
      items.push({
        origin: em.pos,
        rise: em.rise,
        baseScale: em.baseScale,
        speed: em.speed * (0.9 + ((globalIdx * 17) % 5) * 0.05),
        spread: em.spread,
        layer: em.layer,
        isPot1: Boolean(em.isPot1),
        bowlIndex: eIdx < 3 ? eIdx : -1,
        offset: frac,
        curlPhase: globalIdx * 1.37,
        rollSpeed: (globalIdx % 2 === 0 ? 1 : -1) * (0.32 + (globalIdx % 4) * 0.11),
      })
    }
    return items
  })

  const seeds = []
  let remaining = true
  let round = 0
  while (remaining && seeds.length < MAX_WISPS) {
    remaining = false
    for (let b = 0; b < buckets.length; b += 1) {
      if (round < buckets[b].length && seeds.length < MAX_WISPS) {
        seeds.push(buckets[b][round])
        remaining = true
      }
    }
    round += 1
  }
  return seeds
}

function SteamWisps({
  textures,
  reducedMotion = false,
  quality,
  chefStirringRef,
  steamBurstRef,
  interiorActiveRef,
}) {
  const meshRef = useRef(null)
  const simTimeRef = useRef(0)
  const stirBoostRef = useRef(0)
  const lastUploadRef = useRef({
    valid: false,
    activeCount: -1,
    pos: new THREE.Vector3(),
    quat: new THREE.Quaternion(),
  })

  const activeCount = Math.min(MAX_WISPS, Math.max(1, quality?.steamWispCount ?? MAX_WISPS))
  const seeds = useMemo(() => createWispSeeds(), [])
  const geometry = useMemo(() => new THREE.PlaneGeometry(1, 1), [])
  const material = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: textures?.steamWisp || null,
        color: '#ffffff',
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        toneMapped: true,
      }),
    [textures]
  )

  useEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return

    mesh.count = activeCount
    for (let i = 0; i < MAX_WISPS; i += 1) {
      const w = seeds[i]
      if (w.layer === 2) {
        // Warm backlit amber-gold steam ribbon (linear luminance strictly < 1.0)
        SCRATCH_COLOR.set(i % 2 === 0 ? '#f5c27a' : '#e6a85e')
      } else {
        // Soft warm-lit cream steam plume
        SCRATCH_COLOR.set(i % 2 === 0 ? '#eee0ce' : '#e6d6c2')
      }
      mesh.setColorAt(i, SCRATCH_COLOR)
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    lastUploadRef.current.valid = false
  }, [activeCount, seeds])

  useLayoutEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return
    mesh.updateMatrix()
    mesh.matrixAutoUpdate = false
  }, [])

  useEffect(() => {
    return () => {
      geometry.dispose()
      material.dispose()
    }
  }, [geometry, material])

  useFrame((state, delta) => {
    if (interiorActiveRef && !interiorActiveRef.current) return
    const mesh = meshRef.current
    if (!mesh || !mesh.visible) return

    const dt = Math.min(delta, 0.05)
    if (!reducedMotion) {
      simTimeRef.current += dt
      lastUploadRef.current.valid = false
    } else if (simTimeRef.current === 0) {
      simTimeRef.current = 0.35
    }

    const targetStir = !reducedMotion && chefStirringRef?.current ? 1 : 0
    const stirBlend = 1 - Math.exp(-4.5 * dt)
    stirBoostRef.current += (targetStir - stirBoostRef.current) * stirBlend
    if (targetStir === 0 && stirBoostRef.current < 0.0005) {
      stirBoostRef.current = 0
    }
    const stirBoost = stirBoostRef.current

    let burstBowlIdx = -1
    let burstStrength = 0
    const burst = steamBurstRef?.current
    if (burst && !reducedMotion) {
      const ageSec = (performance.now() - (burst.startedAt || 0)) / 1000
      if (ageSec >= 0 && ageSec < 2.2) {
        burstBowlIdx = burst.bowlIndex
        const attack = Math.min(1, ageSec / 0.16)
        const decay = Math.pow(Math.max(0, 1 - ageSec / 2.2), 1.35)
        burstStrength = attack * decay * (burst.strength ?? 1.0)
      } else {
        steamBurstRef.current = null
      }
    }

    const targetOpacity = 0.34 + burstStrength * 0.18
    if (Math.abs(material.opacity - targetOpacity) > 0.002) {
      material.opacity = targetOpacity
    }

    const camPos = state.camera.position
    const camQuat = state.camera.quaternion
    const lastUpload = lastUploadRef.current

    if (
      reducedMotion &&
      stirBoost === 0 &&
      lastUpload.valid &&
      lastUpload.activeCount === activeCount &&
      lastUpload.pos.distanceToSquared(camPos) < 1e-9 &&
      Math.abs(lastUpload.quat.dot(camQuat)) > 0.9999999
    ) {
      return
    }

    mesh.count = activeCount
    const t = simTimeRef.current

    for (let i = 0; i < activeCount; i += 1) {
      const w = seeds[i]
      const boost = w.isPot1 ? stirBoost : 0
      const bowlBoost = w.bowlIndex === burstBowlIdx ? burstStrength : 0
      const totalBoost = boost + bowlBoost
      const life = (w.offset + t * w.speed * (1 + boost * 0.18 + bowlBoost * 0.65)) % 1
      const fadeEnvelope = Math.sin(life * Math.PI)
      const stretchY = w.layer === 2 ? 1.38 : 1.08 + bowlBoost * 0.25
      const baseW =
        w.baseScale *
        (1 + boost * 0.16 + bowlBoost * 0.72) *
        (0.62 + life * 0.95) *
        fadeEnvelope

      const spread = w.spread * (1 + boost * 0.35 + bowlBoost * 0.5)
      const curlX = Math.sin(life * 5.2 + w.curlPhase + totalBoost * 1.2) * spread * (0.4 + life)
      const curlZ = Math.cos(life * 4.4 + w.curlPhase * 0.8 + totalBoost * 1.2) * spread * (0.4 + life)

      SCRATCH_OBJ.position.set(
        w.origin[0] + curlX,
        w.origin[1] + life * w.rise * (1 + boost * 0.16 + bowlBoost * 0.58),
        w.origin[2] + curlZ
      )
      SCRATCH_OBJ.quaternion.copy(camQuat)
      SCRATCH_OBJ.rotateZ(w.curlPhase + t * w.rollSpeed)
      SCRATCH_OBJ.scale.set(
        Math.max(0.0001, baseW),
        Math.max(0.0001, baseW * stretchY),
        1
      )
      SCRATCH_OBJ.updateMatrix()
      mesh.setMatrixAt(i, SCRATCH_OBJ.matrix)
    }

    mesh.instanceMatrix.needsUpdate = true

    if (reducedMotion && stirBoost === 0) {
      lastUpload.valid = true
      lastUpload.activeCount = activeCount
      lastUpload.pos.copy(camPos)
      lastUpload.quat.copy(camQuat)
    } else {
      lastUpload.valid = false
    }
  })

  return (
    <instancedMesh
      ref={meshRef}
      name="SteamWisps"
      args={[geometry, material, MAX_WISPS]}
      renderOrder={1}
      raycast={() => null}
      frustumCulled={false}
    />
  )
}

export default memo(SteamWisps)
