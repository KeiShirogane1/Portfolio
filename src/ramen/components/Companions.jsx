import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { SkeletonUtils } from 'three-stdlib'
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
const DIANA_PAW_PERIOD = 5.2
const DIANA_PAW_ONSET = 2.8
const SCRATCH_EULER = new THREE.Euler(0, 0, 0, 'YXZ')
const SCRATCH_QUAT = new THREE.Quaternion()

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
      obj.castShadow = true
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
  onCompanionSfx,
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
        nodes: lunaRig.animNodes,
        phase: CAT_PLACEMENTS.luna.phaseOffset,
        style: CAT_PLACEMENTS.luna.style,
        breathRate: 1.65,
        tailSpeed: 1.55,
        tailAmp: 0.24,
        earPeriodL: 4.1,
        earPeriodR: 5.5,
      },
      {
        nodes: dianaRig.animNodes,
        phase: CAT_PLACEMENTS.diana.phaseOffset,
        style: CAT_PLACEMENTS.diana.style,
        breathRate: 2.25,
        tailSpeed: 2.1,
        tailAmp: 0.30,
        earPeriodL: 3.3,
        earPeriodR: 4.7,
      },
      {
        nodes: artemisRig.animNodes,
        phase: CAT_PLACEMENTS.artemis.phaseOffset,
        style: CAT_PLACEMENTS.artemis.style,
        breathRate: 1.75,
        tailSpeed: 1.72,
        tailAmp: 0.26,
        earPeriodL: 4.8,
        earPeriodR: 6.1,
      },
    ],
    [lunaRig, dianaRig, artemisRig]
  )

  const shadowResources = useMemo(() => {
    const geometry = new THREE.PlaneGeometry(1, 1)
    const material = new THREE.MeshBasicMaterial({
      map: textures?.contactShadow || null,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
    return { geometry, material }
  }, [textures?.contactShadow])

  useEffect(() => {
    return () => {
      shadowResources.geometry.dispose()
      shadowResources.material.dispose()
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

    // Ronin Shiba Inu body breathing, curious look-around & subtle sway
    if (!shibaGroupRef.current || shibaGroupRef.current.visible) {
      const shibaBody = shibaBodyRef.current
      if (shibaBody) {
        const baseScale = SHIBA_PLACEMENT.scale
        shibaBody.scale.set(
          baseScale,
          baseScale * (1 + Math.sin(t * 2.1) * 0.012),
          baseScale
        )
        shibaBody.rotation.y = Math.sin(t * 0.72) * 0.09
        shibaBody.rotation.z = Math.sin(t * 0.55) * 0.025
      }

      // Perched sparrow cheerful hop & look-around
      const shibaBird = shibaRig.animNodes.Anim_Shiba_Bird
      if (shibaBird?.userData?.baseTransform) {
        const base = shibaBird.userData.baseTransform
        shibaBird.position.y = base.pos.y + Math.abs(Math.sin(t * 2.8)) * 0.004
        applyLocalRotationDelta(
          shibaBird,
          base,
          Math.sin(t * 3.4) * 0.05,
          Math.sin(t * 1.7) * 0.28,
          0
        )
      }
    }

    // Multi-bone lifelike feline idle movement for Luna (adult), Diana (kitten), Artemis (adult)
    for (let i = 0; i < catEntries.length; i += 1) {
      const catGroup = catGroupRefs.current[i]
      if (catGroup && !catGroup.visible) continue
      const entry = catEntries[i]
      const { nodes, phase, style, breathRate, tailSpeed, tailAmp, earPeriodL, earPeriodR } = entry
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

      // 2. Expressive curious cat neck + head scan, inquisitive ear-to-shoulder tilts & glances
      const neck = nodes.neck_017
      const head = nodes.Anim_Cat_Head
      const lookYaw = Math.sin(ct * 0.78) * 0.24 + Math.sin(ct * 0.37 + 1.1) * 0.14
      const lookPitch = Math.sin(ct * 1.05 + 0.4) * 0.11 + breath * 0.032
      const lookTilt =
        Math.cos(ct * 0.66 + 0.8) * (style === 'seated_kitten' ? 0.20 : 0.12)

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

      // 3. Independent periodic feline ear twitches + subtle ambient ear swivel
      const earL = nodes.earL_019
      const earR = nodes.earR_020
      const flickL = earTwitchPulse(ct, earPeriodL, 0.9)
      const flickR = earTwitchPulse(ct, earPeriodR, 2.7)
      if (earL?.userData?.baseTransform) {
        applyLocalRotationDelta(
          earL,
          earL.userData.baseTransform,
          flickL * 0.36 + Math.sin(ct * 0.95) * 0.045,
          lookYaw * 0.12,
          flickL * 0.28
        )
      }
      if (earR?.userData?.baseTransform) {
        applyLocalRotationDelta(
          earR,
          earR.userData.baseTransform,
          flickR * 0.36 + Math.cos(ct * 0.88) * 0.045,
          lookYaw * 0.12,
          -flickR * 0.28
        )
      }

      // 4. Travelling sinuous S-wave across all 5 tail segments (expressive living feline tail curl)
      for (let seg = 0; seg < TAIL_CHAIN_NAMES.length; seg += 1) {
        const tNode = nodes[TAIL_CHAIN_NAMES[seg]]
        if (!tNode?.userData?.baseTransform) continue
        const lag = seg * 0.66
        const weight = 0.72 + seg * 0.24
        const swayZ = Math.sin(ct * tailSpeed - lag) * tailAmp * weight
        const curlX = Math.cos(ct * tailSpeed * 0.68 - lag * 0.85) * (tailAmp * 0.64) * weight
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

  return (
    <group ref={rootRef} name="Companions">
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
          ref={(el) => {
            contactShadowRefs.current[0] = el
          }}
          geometry={shadowResources.geometry}
          material={shadowResources.material}
          position={[0, SHIBA_PLACEMENT.shadowLocalY, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[SHIBA_PLACEMENT.shadowSize, SHIBA_PLACEMENT.shadowSize, 1]}
          visible={showContactShadow}
          raycast={NO_RAYCAST}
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
          ref={(el) => {
            contactShadowRefs.current[1] = el
          }}
          geometry={shadowResources.geometry}
          material={shadowResources.material}
          position={[0, CAT_PLACEMENTS.luna.shadowLocalY, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[CAT_PLACEMENTS.luna.shadowSize, CAT_PLACEMENTS.luna.shadowSize, 1]}
          visible={showContactShadow}
          raycast={NO_RAYCAST}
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
          ref={(el) => {
            contactShadowRefs.current[2] = el
          }}
          geometry={shadowResources.geometry}
          material={shadowResources.material}
          position={[0, CAT_PLACEMENTS.diana.shadowLocalY, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[CAT_PLACEMENTS.diana.shadowSize, CAT_PLACEMENTS.diana.shadowSize, 1]}
          visible={showContactShadow}
          raycast={NO_RAYCAST}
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
          ref={(el) => {
            contactShadowRefs.current[3] = el
          }}
          geometry={shadowResources.geometry}
          material={shadowResources.material}
          position={[0, CAT_PLACEMENTS.artemis.shadowLocalY, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[CAT_PLACEMENTS.artemis.shadowSize, CAT_PLACEMENTS.artemis.shadowSize, 1]}
          visible={showContactShadow}
          raycast={NO_RAYCAST}
        />
      </group>
    </group>
  )
})

export default Companions
