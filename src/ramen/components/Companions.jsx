import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { SkeletonUtils } from 'three-stdlib'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import * as THREE from 'three'
import { NOOK_BOUNDS, STALL_Z } from '../constants.js'

const DRACO_PATH = '/draco/'

const MODEL_PATHS = {
  shiba: '/models/shiba-ronin.glb',
  luna: '/models/luna-cat.glb',
  artemis: '/models/artemis-cat.glb',
  diana: '/models/diana-cat.glb',
}

useGLTF.setDecoderPath(DRACO_PATH)
useGLTF.preload(MODEL_PATHS.shiba, DRACO_PATH)
useGLTF.preload(MODEL_PATHS.luna, DRACO_PATH)
useGLTF.preload(MODEL_PATHS.artemis, DRACO_PATH)
useGLTF.preload(MODEL_PATHS.diana, DRACO_PATH)

const STOOL_CUSHION_SURFACE_Y = NOOK_BOUNDS.floorY + NOOK_BOUNDS.stoolSeatY

const SHIBA_PLACEMENT = {
  position: [NOOK_BOUNDS.stoolX, STOOL_CUSHION_SURFACE_Y, STALL_Z[2]],
  rotation: [0, 0.38, 0],
  scale: 0.85,
  shadowSize: 0.3,
  shadowLocalY: 0.001,
}

// Adult White (Artemis) & Adult Black (Luna) share full adult scale;
// Grey Kitten (Diana) uses her compact 0.178m kitten GLB (~59% of adult height).
const CAT_PLACEMENTS = {
  luna: {
    position: [NOOK_BOUNDS.stoolX, STOOL_CUSHION_SURFACE_Y, STALL_Z[0] + 0.01],
    rotation: [0, 2.35, 0],
    scale: 0.94,
    shadowSize: 0.25,
    shadowLocalY: 0.001,
    phaseOffset: 0.0,
    style: 'seated_adult',
  },
  diana: {
    position: [0.12, NOOK_BOUNDS.counterTopY, -1.26],
    rotation: [0, -2.26, 0],
    scale: 0.92,
    shadowSize: 0.18,
    shadowLocalY: 0.001,
    phaseOffset: 2.1,
    style: 'seated_kitten',
  },
  artemis: {
    // Perched cleanly on front stainless counter deck (z in [-1.77, -1.45]),
    // clear of the front cucumber prep board (z = -1.94) and watching the counter.
    position: [1.03, NOOK_BOUNDS.kitchenCounterTopY, -1.59],
    rotation: [0, -1.62, 0],
    scale: 0.95,
    shadowSize: 0.26,
    shadowLocalY: 0.001,
    phaseOffset: 4.2,
    style: 'alert_perched',
  },
}

// Three.js GLTFLoader sanitizes node names via PropertyBinding.sanitizeNodeName(),
// which strips '.' characters (e.g. 'tail.01_08' -> 'tail01_08', 'ear.L_019' -> 'earL_019').
// Normalize by stripping dots so bone lookup works deterministically across loaders.
function normalizeNodeKey(name) {
  return name ? name.replace(/\./g, '') : ''
}

const CAT_ANIM_BONES = new Set([
  'spine01_012',
  'spine02_013',
  'neck_017',
  'Anim_Cat_Head',
  'earL_019',
  'earR_020',
  'Anim_Cat_Tail',
  'tail01_08',
  'tail02_09',
  'tail03_010',
  'tailend_011',
  'legupperFL_014',
  'leglowerFL_015',
])

const TAIL_CHAIN_NAMES = [
  'Anim_Cat_Tail',
  'tail01_08',
  'tail02_09',
  'tail03_010',
  'tailend_011',
]

const NO_RAYCAST = () => null
const GLOBAL_ANIMAL_COOLDOWN = 5.0
const INTERACTIVE_SFX_COOLDOWN_SEC = 0.35
const PET_PULSE_DECAY_SEC = 2.2
const TAIL_WAG_BOOST = 2.4
const DIANA_PAW_PERIOD = 5.2
const DIANA_PAW_ONSET = 2.8
const SCRATCH_EULER = new THREE.Euler(0, 0, 0, 'YXZ')
const SCRATCH_QUAT = new THREE.Quaternion()

const COMPANION_TOOLTIPS = {
  shiba: {
    id: 'shiba',
    title: 'Shiba Ronin · Guardian',
    jp: '柴犬浪人',
    subtitle: 'Happy tail wag!',
  },
  luna: {
    id: 'luna',
    title: 'Luna · Black Cat',
    jp: 'ルナ',
    subtitle: 'Purring beside the counter!',
  },
  diana: {
    id: 'diana',
    title: 'Diana · Kitten',
    jp: 'ダイアナ',
    subtitle: 'Playful paw tap!',
  },
  artemis: {
    id: 'artemis',
    title: 'Artemis · Counter Cat',
    jp: 'アルテミス',
    subtitle: 'Watching the broth simmer!',
  },
}

function smoothstep01(t) {
  const x = THREE.MathUtils.clamp(t, 0, 1)
  return x * x * (3 - 2 * x)
}

function earTwitchPulse(time, period, offset) {
  const cyc = (time + offset) % period
  if (cyc > 0.34) return 0
  // Crisp feline double-flick ear twitch
  const u = cyc / 0.34
  return Math.sin(u * Math.PI) * Math.sin(u * Math.PI * 2.0)
}

function cloneAndCaptureBase(sourceScene, captureCatBones = false) {
  const cloned = SkeletonUtils.clone(sourceScene)
  const animNodes = {}

  cloned.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = false
      obj.receiveShadow = true
    }
    const normName = normalizeNodeKey(obj.name)
    const isTarget =
      (obj.name && obj.name.startsWith('Anim_')) ||
      (captureCatBones && normName && CAT_ANIM_BONES.has(normName))
    if (isTarget) {
      obj.userData.baseTransform = {
        pos: obj.position.clone(),
        quat: obj.quaternion.clone(),
        scale: obj.scale.clone(),
      }
      animNodes[normName] = obj
    }
  })

  return { scene: cloned, animNodes }
}

function resetNodesToBase(animNodes) {
  for (const node of Object.values(animNodes)) {
    const base = node?.userData?.baseTransform
    if (!base) continue
    node.position.copy(base.pos)
    node.quaternion.copy(base.quat)
    node.scale.copy(base.scale)
  }
}

function applyLocalRotationDelta(node, base, dx, dy, dz) {
  SCRATCH_EULER.set(dx, dy, dz, 'YXZ')
  SCRATCH_QUAT.setFromEuler(SCRATCH_EULER)
  node.quaternion.copy(base.quat).multiply(SCRATCH_QUAT)
}

const Companions = memo(function Companions({
  textures,
  reducedMotion = false,
  canInspectObjects = false,
  onCompanionSfx,
  onInspectTooltip,
  onInspectHoverChange,
  interiorActiveRef,
}) {
  const shibaGltf = useGLTF(MODEL_PATHS.shiba, DRACO_PATH)
  const lunaGltf = useGLTF(MODEL_PATHS.luna, DRACO_PATH)
  const dianaGltf = useGLTF(MODEL_PATHS.diana, DRACO_PATH)
  const artemisGltf = useGLTF(MODEL_PATHS.artemis, DRACO_PATH)

  const shibaRig = useMemo(() => cloneAndCaptureBase(shibaGltf.scene, false), [shibaGltf.scene])
  const lunaRig = useMemo(() => cloneAndCaptureBase(lunaGltf.scene, true), [lunaGltf.scene])
  const dianaRig = useMemo(() => cloneAndCaptureBase(dianaGltf.scene, true), [dianaGltf.scene])
  const artemisRig = useMemo(() => cloneAndCaptureBase(artemisGltf.scene, true), [artemisGltf.scene])

  const catEntries = useMemo(
    () => [
      {
        key: 'luna',
        nodes: lunaRig.animNodes,
        phase: CAT_PLACEMENTS.luna.phaseOffset,
        style: CAT_PLACEMENTS.luna.style,
        breathRate: 1.65,
        tailSpeed: 1.35,
        tailAmp: 0.085,
        earPeriodL: 4.1,
        earPeriodR: 5.5,
      },
      {
        key: 'diana',
        nodes: dianaRig.animNodes,
        phase: CAT_PLACEMENTS.diana.phaseOffset,
        style: CAT_PLACEMENTS.diana.style,
        breathRate: 2.25,
        tailSpeed: 1.65,
        tailAmp: 0.095,
        earPeriodL: 3.3,
        earPeriodR: 4.7,
      },
      {
        key: 'artemis',
        nodes: artemisRig.animNodes,
        phase: CAT_PLACEMENTS.artemis.phaseOffset,
        style: CAT_PLACEMENTS.artemis.style,
        breathRate: 1.75,
        tailSpeed: 1.45,
        tailAmp: 0.24,
        earPeriodL: 4.8,
        earPeriodR: 6.1,
      },
    ],
    [lunaRig, dianaRig, artemisRig]
  )

  const shadowResources = useMemo(() => {
    const basePlane = new THREE.PlaneGeometry(1, 1)
    const placements = [
      SHIBA_PLACEMENT,
      CAT_PLACEMENTS.luna,
      CAT_PLACEMENTS.diana,
      CAT_PLACEMENTS.artemis,
    ]
    const parts = placements.map((p) => {
      const g = basePlane.clone()
      g.scale(p.shadowSize, p.shadowSize, 1)
      g.rotateX(-Math.PI / 2)
      g.translate(p.position[0], p.position[1] + p.shadowLocalY, p.position[2])
      return g
    })
    const geometry = mergeGeometries(parts, false)
    parts.forEach((g) => g.dispose())
    basePlane.dispose()
    const material = new THREE.MeshBasicMaterial({
      map: textures?.contactShadow || null,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
    const hitProxyMat = new THREE.MeshBasicMaterial({ visible: false })
    const shibaHitGeo = new THREE.BoxGeometry(0.42, 0.58, 0.44)
    const lunaHitGeo = new THREE.BoxGeometry(0.28, 0.34, 0.32)
    const dianaHitGeo = new THREE.BoxGeometry(0.22, 0.24, 0.24)
    const artemisHitGeo = new THREE.BoxGeometry(0.30, 0.34, 0.38)
    return {
      geometry,
      material,
      hitProxyMat,
      shibaHitGeo,
      lunaHitGeo,
      dianaHitGeo,
      artemisHitGeo,
    }
  }, [textures?.contactShadow])

  useEffect(() => {
    return () => {
      shadowResources.geometry.dispose()
      shadowResources.material.dispose()
      shadowResources.hitProxyMat.dispose()
      shadowResources.shibaHitGeo.dispose()
      shadowResources.lunaHitGeo.dispose()
      shadowResources.dianaHitGeo.dispose()
      shadowResources.artemisHitGeo.dispose()
    }
  }, [shadowResources])

  const rootRef = useRef(null)
  const shibaGroupRef = useRef(null)
  const catGroupRefs = useRef([])
  const shibaBodyRef = useRef(null)
  const contactShadowRefs = useRef([])
  const simTimeRef = useRef(0)
  const globalSfxCooldownRef = useRef(2.5)
  const animalCooldownsRef = useRef({
    diana: 4.0,
    shiba: 11.5,
    luna: 17.5,
    artemis: 23.5,
  })
  const prevDianaPawCycRef = useRef(CAT_PLACEMENTS.diana.phaseOffset % DIANA_PAW_PERIOD)
  const petPulseRef = useRef({ shiba: 0, luna: 0, diana: 0, artemis: 0 })
  const tailPhaseRef = useRef({
    luna: CAT_PLACEMENTS.luna.phaseOffset,
    diana: CAT_PLACEMENTS.diana.phaseOffset,
    artemis: CAT_PLACEMENTS.artemis.phaseOffset,
  })
  const lastInteractiveSfxRef = useRef({ shiba: -1, luna: -1, diana: -1, artemis: -1 })
  const hoveredKeysRef = useRef(new Set())
  const prevHoverReportedRef = useRef(false)
  const onHoverChangeRef = useRef(onInspectHoverChange)

  useEffect(() => {
    onHoverChangeRef.current = onInspectHoverChange
  }, [onInspectHoverChange])

  const syncHoverReport = (active) => {
    if (prevHoverReportedRef.current === active) return
    prevHoverReportedRef.current = active
    onHoverChangeRef.current?.('companions', active)
  }

  useEffect(() => {
    if (!canInspectObjects) {
      hoveredKeysRef.current.clear()
      syncHoverReport(false)
    }
  }, [canInspectObjects])

  useEffect(() => {
    const hoveredKeys = hoveredKeysRef.current
    return () => {
      hoveredKeys.clear()
      if (prevHoverReportedRef.current) {
        prevHoverReportedRef.current = false
        onHoverChangeRef.current?.('companions', false)
      }
    }
  }, [])

  const handleCompanionOver = (key) => (e) => {
    if (e.pointerType === 'touch') return
    if (!canInspectObjects) return
    e.stopPropagation()
    hoveredKeysRef.current.add(key)
    syncHoverReport(true)
  }

  const handleCompanionOut = (key) => (e) => {
    if (e.pointerType === 'touch') return
    hoveredKeysRef.current.delete(key)
    syncHoverReport(canInspectObjects && hoveredKeysRef.current.size > 0)
  }

  const handleCompanionClick = (key) => (e) => {
    e.stopPropagation()
    if (!canInspectObjects) return
    petPulseRef.current[key] = 1.0
    const now = performance.now() / 1000
    if (now - (lastInteractiveSfxRef.current[key] ?? -1) >= INTERACTIVE_SFX_COOLDOWN_SEC) {
      lastInteractiveSfxRef.current[key] = now
      onCompanionSfx?.(key, { interactive: true })
    }
    const tooltip = COMPANION_TOOLTIPS[key]
    if (tooltip) {
      onInspectTooltip?.(tooltip)
    }
  }

  useLayoutEffect(() => {
    for (let i = 0; i < contactShadowRefs.current.length; i += 1) {
      const mesh = contactShadowRefs.current[i]
      if (!mesh) continue
      mesh.updateMatrix()
      mesh.matrixAutoUpdate = false
    }
  }, [])

  useEffect(() => {
    if (!reducedMotion) return
    globalSfxCooldownRef.current = 2.5
    animalCooldownsRef.current = {
      diana: 4.0,
      shiba: 11.5,
      luna: 17.5,
      artemis: 23.5,
    }
    prevDianaPawCycRef.current = (simTimeRef.current + CAT_PLACEMENTS.diana.phaseOffset) % DIANA_PAW_PERIOD
    resetNodesToBase(shibaRig.animNodes)
    resetNodesToBase(lunaRig.animNodes)
    resetNodesToBase(dianaRig.animNodes)
    resetNodesToBase(artemisRig.animNodes)
    if (shibaBodyRef.current) {
      shibaBodyRef.current.scale.setScalar(SHIBA_PLACEMENT.scale)
      shibaBodyRef.current.rotation.set(0, 0, 0)
    }
  }, [reducedMotion, shibaRig, lunaRig, dianaRig, artemisRig])

  useFrame((_state, delta) => {
    if (interiorActiveRef && !interiorActiveRef.current) return
    if (rootRef.current && !rootRef.current.visible) return
    if (reducedMotion) return

    const dt = Math.min(delta, 0.05)
    simTimeRef.current += dt
    const t = simTimeRef.current

    globalSfxCooldownRef.current = Math.max(0, globalSfxCooldownRef.current - dt)
    const cooldowns = animalCooldownsRef.current
    cooldowns.diana = Math.max(0, cooldowns.diana - dt)
    cooldowns.shiba = Math.max(0, cooldowns.shiba - dt)
    cooldowns.luna = Math.max(0, cooldowns.luna - dt)
    cooldowns.artemis = Math.max(0, cooldowns.artemis - dt)

    const dianaPawCyc = (t + CAT_PLACEMENTS.diana.phaseOffset) % DIANA_PAW_PERIOD
    const dianaPawOnset =
      prevDianaPawCycRef.current <= DIANA_PAW_ONSET &&
      dianaPawCyc > DIANA_PAW_ONSET &&
      dianaPawCyc < 3.5
    prevDianaPawCycRef.current = dianaPawCyc

    if (globalSfxCooldownRef.current <= 0) {
      if (dianaPawOnset && cooldowns.diana <= 0) {
        onCompanionSfx?.('diana')
        cooldowns.diana = 14 + Math.random() * 8
        globalSfxCooldownRef.current = GLOBAL_ANIMAL_COOLDOWN
      } else if (cooldowns.shiba <= 0) {
        onCompanionSfx?.('shiba')
        cooldowns.shiba = 16 + Math.random() * 10
        globalSfxCooldownRef.current = GLOBAL_ANIMAL_COOLDOWN
      } else if (cooldowns.luna <= 0) {
        onCompanionSfx?.('luna')
        cooldowns.luna = 17 + Math.random() * 10
        globalSfxCooldownRef.current = GLOBAL_ANIMAL_COOLDOWN
      } else if (cooldowns.artemis <= 0) {
        onCompanionSfx?.('artemis')
        cooldowns.artemis = 21 + Math.random() * 10
        globalSfxCooldownRef.current = GLOBAL_ANIMAL_COOLDOWN
      }
    }

    // Decay interactive pet pulses over 2.2s
    const pulses = petPulseRef.current
    pulses.shiba = Math.max(0, pulses.shiba - dt / PET_PULSE_DECAY_SEC)
    pulses.luna = Math.max(0, pulses.luna - dt / PET_PULSE_DECAY_SEC)
    pulses.diana = Math.max(0, pulses.diana - dt / PET_PULSE_DECAY_SEC)
    pulses.artemis = Math.max(0, pulses.artemis - dt / PET_PULSE_DECAY_SEC)

    // Ronin Shiba Inu body breathing, curious look-around & happy pet bounce/wag
    if (!shibaGroupRef.current || shibaGroupRef.current.visible) {
      const shibaPulse = pulses.shiba
      const shibaBody = shibaBodyRef.current
      if (shibaBody) {
        const baseScale = SHIBA_PLACEMENT.scale
        const bounce = Math.abs(Math.sin(t * 14.0)) * 0.055 * shibaPulse
        shibaBody.scale.set(
          baseScale * (1 + bounce * 0.3),
          baseScale * (1 + Math.sin(t * 2.1) * 0.012 + bounce),
          baseScale * (1 + bounce * 0.3)
        )
        shibaBody.rotation.y = Math.sin(t * 0.72) * 0.09 + Math.sin(t * 18.0) * 0.24 * shibaPulse
        shibaBody.rotation.z = Math.sin(t * 0.55) * 0.025 + Math.cos(t * 12.0) * 0.065 * shibaPulse
      }

      // Perched sparrow cheerful hop & look-around
      const shibaBird = shibaRig.animNodes.Anim_Shiba_Bird
      if (shibaBird?.userData?.baseTransform) {
        const base = shibaBird.userData.baseTransform
        shibaBird.position.y =
          base.pos.y +
          Math.abs(Math.sin(t * 2.8)) * 0.004 +
          Math.abs(Math.sin(t * 15.0)) * 0.016 * shibaPulse
        applyLocalRotationDelta(
          shibaBird,
          base,
          Math.sin(t * 3.4) * 0.05 + Math.sin(t * 16.0) * 0.14 * shibaPulse,
          Math.sin(t * 1.7) * 0.28 + Math.cos(t * 10.0) * 0.35 * shibaPulse,
          0
        )
      }
    }

    // Multi-bone lifelike feline idle + pet reaction for Luna (adult), Diana (kitten), Artemis (adult)
    for (let i = 0; i < catEntries.length; i += 1) {
      const catGroup = catGroupRefs.current[i]
      if (catGroup && !catGroup.visible) continue
      const entry = catEntries[i]
      const { key, nodes, phase, style, breathRate, tailSpeed, tailAmp, earPeriodL, earPeriodR } = entry
      const catPulse = pulses[key] || 0
      const ct = t + phase
      const isAlertStanding = style === 'alert_perched'

      // 1. Calm feline ribcage breathing across spine segments (gentle on 4-paw standing Artemis)
      const breath = Math.sin(ct * breathRate)
      const spineAmp = isAlertStanding ? 0.022 : 0.052
      const spine1 = nodes.spine01_012
      const spine2 = nodes.spine02_013
      if (spine1?.userData?.baseTransform) {
        applyLocalRotationDelta(
          spine1,
          spine1.userData.baseTransform,
          breath * spineAmp * 0.68,
          0,
          Math.sin(ct * 0.62) * (isAlertStanding ? 0.01 : 0.024)
        )
      }
      if (spine2?.userData?.baseTransform) {
        applyLocalRotationDelta(
          spine2,
          spine2.userData.baseTransform,
          -breath * spineAmp,
          Math.sin(ct * 0.56) * (isAlertStanding ? 0.016 : 0.042),
          0
        )
      }

      // 2. Expressive curious cat neck + head scan, inquisitive ear-to-shoulder tilts & nuzzle on pet
      const neck = nodes.neck_017
      const head = nodes.Anim_Cat_Head
      const nuzzlePitch = Math.sin(t * 9.5) * 0.14 * catPulse
      const nuzzleRoll = Math.cos(t * 7.5) * 0.18 * catPulse
      const lookYaw = Math.sin(ct * 0.78) * 0.24 + Math.sin(ct * 0.37 + 1.1) * 0.14 + Math.sin(t * 6.2) * 0.16 * catPulse
      const lookPitch = Math.sin(ct * 1.05 + 0.4) * 0.11 + breath * 0.032 + nuzzlePitch
      const lookTilt =
        Math.cos(ct * 0.66 + 0.8) * (style === 'seated_kitten' ? 0.20 : 0.12) + nuzzleRoll

      // Periodic playful front-left paw lift & gentle air-bat for small kitten Diana (every 5.2s)
      let pawLift = 0
      if (style === 'seated_kitten') {
        const pawCyc = ct % DIANA_PAW_PERIOD
        if (pawCyc > DIANA_PAW_ONSET && pawCyc < 4.7) {
          const u = (pawCyc - DIANA_PAW_ONSET) / 1.9
          const up = smoothstep01(u / 0.26)
          const down = 1 - smoothstep01((u - 0.74) / 0.26)
          const bat = 0.72 + 0.28 * Math.sin((u - 0.26) * Math.PI * 4.5)
          pawLift = Math.min(up, down) * bat
        }
        pawLift = Math.max(pawLift, catPulse * (0.65 + 0.35 * Math.sin(t * 14.0)))
      }

      if (neck?.userData?.baseTransform) {
        applyLocalRotationDelta(
          neck,
          neck.userData.baseTransform,
          lookPitch * 0.36 + pawLift * 0.08,
          lookYaw * 0.40,
          lookTilt * 0.32
        )
      }
      if (head?.userData?.baseTransform) {
        applyLocalRotationDelta(
          head,
          head.userData.baseTransform,
          lookPitch * 0.64 + pawLift * 0.14,
          lookYaw * 0.60 + pawLift * 0.12,
          lookTilt * 0.68
        )
      }

      // 3. Independent periodic feline ear twitches + happy pet ear-wiggle
      const earL = nodes.earL_019
      const earR = nodes.earR_020
      const flickL = earTwitchPulse(ct, earPeriodL, 0.9)
      const flickR = earTwitchPulse(ct, earPeriodR, 2.7)
      const petEarPitch = Math.sin(t * 24.0) * 0.38 * catPulse
      const petEarRoll = Math.cos(t * 24.0) * 0.30 * catPulse
      if (earL?.userData?.baseTransform) {
        applyLocalRotationDelta(
          earL,
          earL.userData.baseTransform,
          flickL * 0.36 + Math.sin(ct * 0.95) * 0.045 + petEarPitch,
          lookYaw * 0.12,
          flickL * 0.28 + petEarRoll
        )
      }
      if (earR?.userData?.baseTransform) {
        applyLocalRotationDelta(
          earR,
          earR.userData.baseTransform,
          flickR * 0.36 + Math.cos(ct * 0.88) * 0.045 - petEarPitch,
          lookYaw * 0.12,
          -flickR * 0.28 - petEarRoll
        )
      }

      // 4. Travelling sinuous S-wave across all 5 tail segments (+ moderate joyful wag on pet)
      // Cumulative phase accumulator prevents frequency-modulation buzzing when catPulse changes.
      const easePulse = smoothstep01(catPulse)
      const activeTailRate = tailSpeed + TAIL_WAG_BOOST * easePulse
      tailPhaseRef.current[key] = (tailPhaseRef.current[key] ?? phase) + dt * activeTailRate
      const tailPhase = tailPhaseRef.current[key]
      const isSeated = style === 'seated_adult' || style === 'seated_kitten'
      const activeTailAmp = isSeated ? tailAmp + 0.11 * easePulse : tailAmp + 0.24 * easePulse
      for (let seg = 0; seg < TAIL_CHAIN_NAMES.length; seg += 1) {
        const tNode = nodes[TAIL_CHAIN_NAMES[seg]]
        if (!tNode?.userData?.baseTransform) continue
        const lag = seg * 0.66
        const weight = 0.72 + seg * 0.24
        const swayZ = Math.sin(tailPhase - lag) * activeTailAmp * weight
        const rawCurl = Math.cos(tailPhase * 0.68 - lag * 0.85) * (activeTailAmp * (isSeated ? 0.42 : 0.64)) * weight
        const curlX = isSeated ? Math.max(0, rawCurl) + (0.012 + 0.03 * easePulse) * weight * 0.35 : rawCurl
        applyLocalRotationDelta(tNode, tNode.userData.baseTransform, curlX, swayZ * 0.25, swayZ)
      }

      // 5. Playful kitten paw lift & bat on Diana (only moves front-left paw when seated)
      if (style === 'seated_kitten') {
        const flUp = nodes.legupperFL_014
        const flLo = nodes.leglowerFL_015
        if (flUp?.userData?.baseTransform) {
          applyLocalRotationDelta(flUp, flUp.userData.baseTransform, -pawLift * 0.68, 0, pawLift * 0.14)
        }
        if (flLo?.userData?.baseTransform) {
          applyLocalRotationDelta(flLo, flLo.userData.baseTransform, -pawLift * 0.52, 0, 0)
        }
      }
    }
  })

  const showContactShadow = Boolean(textures?.contactShadow)

  const hitRaycast = canInspectObjects ? THREE.Mesh.prototype.raycast : NO_RAYCAST

  return (
    <group ref={rootRef} name="Companions">
      {/* Merged static contact shadows for all 4 companions (4 -> 1 draw) */}
      <mesh
        geometry={shadowResources.geometry}
        material={shadowResources.material}
        visible={showContactShadow}
        raycast={NO_RAYCAST}
      />

      {/* Ronin Shiba Inu on left stool */}
      <group
        ref={shibaGroupRef}
        name="ShibaRonin"
        position={SHIBA_PLACEMENT.position}
        rotation={SHIBA_PLACEMENT.rotation}
      >
        <group ref={shibaBodyRef} scale={SHIBA_PLACEMENT.scale}>
          <primitive object={shibaRig.scene} />
        </group>
        <mesh
          name="ShibaHitProxy"
          geometry={shadowResources.shibaHitGeo}
          material={shadowResources.hitProxyMat}
          position={[0, 0.28, 0]}
          raycast={hitRaycast}
          onClick={handleCompanionClick('shiba')}
          onPointerOver={handleCompanionOver('shiba')}
          onPointerOut={handleCompanionOut('shiba')}
        />
      </group>

      {/* Adult Black Luna seated neatly on right red stool */}
      <group
        ref={(el) => {
          catGroupRefs.current[0] = el
        }}
        name="LunaCat"
        position={CAT_PLACEMENTS.luna.position}
        rotation={CAT_PLACEMENTS.luna.rotation}
      >
        <primitive object={lunaRig.scene} scale={CAT_PLACEMENTS.luna.scale} />
        <mesh
          name="LunaHitProxy"
          geometry={shadowResources.lunaHitGeo}
          material={shadowResources.hitProxyMat}
          position={[0, 0.17, 0]}
          raycast={hitRaycast}
          onClick={handleCompanionClick('luna')}
          onPointerOver={handleCompanionOver('luna')}
          onPointerOut={handleCompanionOut('luna')}
        />
      </group>

      {/* Small Silvery-Grey Kitten Diana seated playfully on far-right hinoki counter corner */}
      <group
        ref={(el) => {
          catGroupRefs.current[1] = el
        }}
        name="DianaCat"
        position={CAT_PLACEMENTS.diana.position}
        rotation={CAT_PLACEMENTS.diana.rotation}
      >
        <primitive object={dianaRig.scene} scale={CAT_PLACEMENTS.diana.scale} />
        <mesh
          name="DianaHitProxy"
          geometry={shadowResources.dianaHitGeo}
          material={shadowResources.hitProxyMat}
          position={[0, 0.12, 0]}
          raycast={hitRaycast}
          onClick={handleCompanionClick('diana')}
          onPointerOver={handleCompanionOver('diana')}
          onPointerOut={handleCompanionOut('diana')}
        />
      </group>

      {/* Adult White Artemis perched alertly on front stainless counter deck */}
      <group
        ref={(el) => {
          catGroupRefs.current[2] = el
        }}
        name="ArtemisCat"
        position={CAT_PLACEMENTS.artemis.position}
        rotation={CAT_PLACEMENTS.artemis.rotation}
      >
        <primitive object={artemisRig.scene} scale={CAT_PLACEMENTS.artemis.scale} />
        <mesh
          name="ArtemisHitProxy"
          geometry={shadowResources.artemisHitGeo}
          material={shadowResources.hitProxyMat}
          position={[0, 0.17, 0]}
          raycast={hitRaycast}
          onClick={handleCompanionClick('artemis')}
          onPointerOver={handleCompanionOver('artemis')}
          onPointerOut={handleCompanionOut('artemis')}
        />
      </group>
    </group>
  )
})

export default Companions
