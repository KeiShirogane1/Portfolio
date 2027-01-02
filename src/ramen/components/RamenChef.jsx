import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { createPortal, useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { SkeletonUtils } from 'three-stdlib'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import * as THREE from 'three'
import { NOOK_BOUNDS, PREP_STATION } from '../constants.js'

const DRACO_PATH = '/draco/'
const CHEF_MODEL_PATH = '/models/ramen-chef.glb'
const CHEF_SCALE = 0.91

useGLTF.setDecoderPath(DRACO_PATH)
useGLTF.preload(CHEF_MODEL_PATH, DRACO_PATH)

const ANIM_PIVOT_NAMES = new Set([
  'Anim_Chef_Torso',
  'Anim_Chef_Head',
  'Anim_Chef_TieL',
  'Anim_Chef_TieR',
  'Anim_Chef_LeftShoulder',
  'Anim_Chef_LeftElbow',
  'Anim_Chef_RightShoulder',
  'Anim_Chef_RightElbow',
  'Anim_Chef_RightHand',
])

// 24.0s loop:
//   Stage 1 (0.0 - 5.2s):  Stir simmering Pot 1 (z = -2.58)
//   Stage 2 (5.2 - 7.2s):  Set ladle & step BACK to meat board (z = -3.49)
//   Stage 3 (7.2 - 13.0s): Chop braised chashu meat AT THE BACK (z = -3.26), set back knife down
//   Stage 4 (13.0 - 15.4s):Walk FORWARD to front cucumber board (z = -2.14)
//   Stage 5 (15.4 - 21.8s):Chop fresh Japanese cucumber AT THE FRONT (z = -1.92, NO carrots), set front knife down
//   Stage 6 (21.8 - 24.0s):Step back to Pot 1 (z = -2.58) & pick up ladle
const CYCLE_DURATION = 24.0
const STIR_OMEGA = (Math.PI * 4) / 5.2
const STIR_TICK_MIN_GAP = 0.8
const STAGE2_STEP_U = [0.17, 0.5, 0.83]
const STAGE4_STEP_U = [0.1, 0.3, 0.5, 0.7, 0.9]
const STAGE6_STEP_U = [0.25, 0.75]
const CHEF_CHOP_CHASHU_Z = PREP_STATION.chefChopChashuZ
const CHEF_CHOP_CUCUMBER_Z = PREP_STATION.chefChopCucumberZ

// Pre-allocated scratch math objects (zero per-frame GC allocations)
const SCRATCH_EULER = new THREE.Euler(0, 0, 0, 'YXZ')
const SCRATCH_QUAT = new THREE.Quaternion()
const TARGET_QUAT = new THREE.Quaternion()

const STEEL_NORMAL_SCALE = new THREE.Vector2(0.25, 0.25)
const HINOKI_NORMAL_SCALE = new THREE.Vector2(0.28, 0.28)

const MERGE_MAT4 = new THREE.Matrix4()
const MERGE_POS = new THREE.Vector3()
const MERGE_EULER = new THREE.Euler()
const MERGE_QUAT = new THREE.Quaternion()
const MERGE_SCALE = new THREE.Vector3(1, 1, 1)

function mergeTransformedGeometries(entries, disposeSourceGeos = false) {
  const prepared = []
  const allIndexed = entries.every((e) => e.geo.index !== null)
  const useColor = entries.some((e) => Boolean(e.color) || Boolean(e.geo.attributes.color))
  const vColor = new THREE.Color()

  let commonAttrs = null
  for (let i = 0; i < entries.length; i += 1) {
    const keys = Object.keys(entries[i].geo.attributes)
    if (!commonAttrs) {
      commonAttrs = new Set(keys)
    } else {
      for (const k of commonAttrs) {
        if (!entries[i].geo.attributes[k]) commonAttrs.delete(k)
      }
    }
  }

  for (let i = 0; i < entries.length; i += 1) {
    const { geo, pos, rot, scale, matrix, color } = entries[i]
    const g = allIndexed ? geo.clone() : geo.toNonIndexed()
    for (const k of Object.keys(g.attributes)) {
      if (k === 'color' && useColor) continue
      if (!commonAttrs.has(k)) g.deleteAttribute(k)
    }
    if (matrix) {
      g.applyMatrix4(matrix)
    } else if (pos || rot || scale) {
      MERGE_POS.set(pos ? pos[0] : 0, pos ? pos[1] : 0, pos ? pos[2] : 0)
      if (rot) {
        MERGE_EULER.set(rot[0], rot[1], rot[2], 'XYZ')
        MERGE_QUAT.setFromEuler(MERGE_EULER)
      } else {
        MERGE_QUAT.identity()
      }
      MERGE_SCALE.set(scale ? scale[0] : 1, scale ? scale[1] : 1, scale ? scale[2] : 1)
      MERGE_MAT4.compose(MERGE_POS, MERGE_QUAT, MERGE_SCALE)
      g.applyMatrix4(MERGE_MAT4)
    }
    if (useColor && (color || !g.attributes.color)) {
      vColor.set(color || '#ffffff')
      const count = g.attributes.position.count
      const colors = new Float32Array(count * 3)
      for (let v = 0; v < count; v += 1) {
        const b3 = v * 3
        colors[b3] = vColor.r
        colors[b3 + 1] = vColor.g
        colors[b3 + 2] = vColor.b
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    }
    prepared.push(g)
  }

  const merged = mergeGeometries(prepared, false)
  for (let i = 0; i < prepared.length; i += 1) {
    prepared[i].dispose()
  }
  if (disposeSourceGeos) {
    const seen = new Set()
    for (let i = 0; i < entries.length; i += 1) {
      if (!seen.has(entries[i].geo)) {
        seen.add(entries[i].geo)
        entries[i].geo.dispose()
      }
    }
  }
  return merged
}

// Chashu slices fanned neatly on BACK meat board (z in [-3.50, -3.14])
const CHASHU_SLICES = [
  { x: 1.012, z: -3.345, ry: 0.08 },
  { x: 1.018, z: -3.366, ry: -0.06 },
  { x: 1.013, z: -3.387, ry: 0.12 },
  { x: 1.020, z: -3.408, ry: -0.04 },
]

// Fresh Japanese cucumber coins fanned neatly on FRONT cucumber board (z in [-2.11, -1.77])
const CUCUMBER_SLICES = [
  { x: 0.992, z: -2.002, ry: 0.15 },
  { x: 0.998, z: -2.020, ry: -0.10 },
  { x: 0.990, z: -2.038, ry: 0.22 },
  { x: 0.999, z: -2.056, ry: -0.08 },
  { x: 0.993, z: -2.074, ry: 0.18 },
]

const SCALLION_BITS = [
  [0.0, 0.003, 0.0, 0.2, 0.1],
  [-0.012, 0.003, 0.009, 0.9, 0.2],
  [0.014, 0.003, -0.008, 1.4, -0.15],
  [-0.009, 0.003, -0.013, 2.1, 0.18],
  [0.011, 0.003, 0.012, 0.5, -0.12],
  [0.002, 0.007, -0.004, 1.1, 0.32],
  [-0.007, 0.006, 0.004, 2.4, -0.25],
  [0.007, 0.006, 0.005, 0.7, 0.28],
  [-0.016, 0.0025, -0.003, 1.8, 0.05],
  [0.018, 0.0025, 0.002, 2.7, -0.08],
  [-0.002, 0.0025, 0.017, 0.3, 0.14],
  [0.004, 0.0025, -0.017, 1.6, -0.1],
  [0.0, 0.01, 0.001, 0.9, 0.4],
  [-0.005, 0.0085, -0.002, 2.0, -0.35],
]

function smoothstep01(t) {
  const x = THREE.MathUtils.clamp(t, 0, 1)
  return x * x * (3 - 2 * x)
}

function smootherstep01(t) {
  const x = THREE.MathUtils.clamp(t, 0, 1)
  return x * x * x * (x * (x * 6 - 15) + 10)
}

function applyBoneDelta(node, dx, dy, dz, blend) {
  const base = node?.userData?.baseTransform
  if (!base) return
  SCRATCH_EULER.set(dx, dy, dz, 'YXZ')
  SCRATCH_QUAT.setFromEuler(SCRATCH_EULER)
  TARGET_QUAT.copy(base.quat).multiply(SCRATCH_QUAT)
  if (blend >= 1) {
    node.quaternion.copy(TARGET_QUAT)
  } else {
    node.quaternion.slerp(TARGET_QUAT, blend)
  }
}

const PRIMARY_CHEF_SHADOW_MESHES = new Set([
  'Chef_Body',
  'Chef_Apron',
  'Chef_Apron_Merged',
])

function cloneAndCaptureChefRig(sourceScene) {
  const cloned = SkeletonUtils.clone(sourceScene)
  const animNodes = {}

  cloned.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = PRIMARY_CHEF_SHADOW_MESHES.has(obj.name)
      obj.receiveShadow = true
    }
    if (obj.name && ANIM_PIVOT_NAMES.has(obj.name)) {
      obj.userData.baseTransform = {
        pos: obj.position.clone(),
        quat: obj.quaternion.clone(),
        scale: obj.scale.clone(),
      }
      animNodes[obj.name] = obj
    }
  })

  return { scene: cloned, animNodes }
}

function createChashuCapTexture() {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  const cx = size / 2
  const cy = size / 2

  ctx.fillStyle = '#5B2812'
  ctx.fillRect(0, 0, size, size)

  const outerGrad = ctx.createRadialGradient(cx, cy, size * 0.2, cx, cy, size * 0.49)
  outerGrad.addColorStop(0, '#DFBE9B')
  outerGrad.addColorStop(0.76, '#D6AD84')
  outerGrad.addColorStop(0.88, '#8E4927')
  outerGrad.addColorStop(1, '#52220E')
  ctx.fillStyle = outerGrad
  ctx.beginPath()
  ctx.arc(cx, cy, size * 0.49, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = '#9D5635'
  ctx.lineWidth = 6.5
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (let i = 0; i <= 90; i += 1) {
    const a = i * 0.21
    const r = 4 + (i / 90) * (size * 0.36)
    const x = cx + Math.cos(a) * r
    const y = cy + Math.sin(a) * r
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()

  ctx.strokeStyle = 'rgba(244, 224, 198, 0.55)'
  ctx.lineWidth = 3.2
  ctx.beginPath()
  for (let i = 8; i <= 86; i += 1) {
    const a = i * 0.21 + 0.35
    const r = 4 + (i / 90) * (size * 0.34)
    const x = cx + Math.cos(a) * r
    const y = cy + Math.sin(a) * r
    if (i === 8) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function createCucumberCapTexture() {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  const cx = size / 2
  const cy = size / 2

  ctx.fillStyle = '#1E5220'
  ctx.fillRect(0, 0, size, size)

  const rind = ctx.createRadialGradient(cx, cy, size * 0.34, cx, cy, size * 0.49)
  rind.addColorStop(0, '#D7EBB4')
  rind.addColorStop(0.72, '#B6DC84')
  rind.addColorStop(0.88, '#468C34')
  rind.addColorStop(1, '#1E5220')
  ctx.fillStyle = rind
  ctx.beginPath()
  ctx.arc(cx, cy, size * 0.49, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#E8F4CC'
  ctx.beginPath()
  ctx.arc(cx, cy, size * 0.22, 0, Math.PI * 2)
  ctx.fill()

  // Characteristic 3-chamber cucumber seed stars
  ctx.fillStyle = '#F7FAE0'
  for (let i = 0; i < 6; i += 1) {
    const a = (i * Math.PI) / 3 + 0.25
    const sx = cx + Math.cos(a) * size * 0.13
    const sy = cy + Math.sin(a) * size * 0.13
    ctx.save()
    ctx.translate(sx, sy)
    ctx.rotate(a)
    ctx.beginPath()
    ctx.ellipse(0, 0, size * 0.055, size * 0.024, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function SantokuKnifeMesh({ knifeGeo, knifeMat }) {
  return <mesh geometry={knifeGeo} material={knifeMat} />
}

function LadleMesh({ ladleGeo, steelMat }) {
  return <mesh geometry={ladleGeo} material={steelMat} />
}

function RamenChefRig({
  assets,
  reducedMotion,
  chefStirringRef,
  onChefEvent,
  interiorActiveRef,
  restLadleRef,
  backRestKnifeRef,
  frontRestKnifeRef,
}) {
  const gltf = useGLTF(CHEF_MODEL_PATH, DRACO_PATH)
  const chefRig = useMemo(() => cloneAndCaptureChefRig(gltf.scene), [gltf.scene])

  const chefRootRef = useRef(null)
  const rightHandRef = useRef(null)
  const handLadleRef = useRef(null)
  const handKnifeRef = useRef(null)
  const simTimeRef = useRef(0)
  const elapsedTimeRef = useRef(0)
  const lastStirTickElapsedRef = useRef(-Infinity)
  const stage1StirHalfRef = useRef(-1)
  const stage6StirHalfRef = useRef(-1)
  const stage2StepIdxRef = useRef(0)
  const stage3ChopIdxRef = useRef(0)
  const stage4StepIdxRef = useRef(0)
  const stage5ChopIdxRef = useRef(0)
  const stage6StepIdxRef = useRef(0)
  const wasCulledRef = useRef(false)

  useEffect(() => {
    if (!reducedMotion) return
    stage1StirHalfRef.current = -1
    stage6StirHalfRef.current = -1
    stage2StepIdxRef.current = 0
    stage3ChopIdxRef.current = 0
    stage4StepIdxRef.current = 0
    stage5ChopIdxRef.current = 0
    stage6StepIdxRef.current = 0
    for (const node of Object.values(chefRig.animNodes)) {
      const base = node?.userData?.baseTransform
      if (!base) continue
      node.position.copy(base.pos)
      node.quaternion.copy(base.quat)
      node.scale.copy(base.scale)
    }
  }, [reducedMotion, chefRig])

  useFrame((_state, delta) => {
    if (interiorActiveRef && !interiorActiveRef.current) {
      wasCulledRef.current = true
      return
    }
    if (chefRootRef.current && !chefRootRef.current.visible) {
      wasCulledRef.current = true
      return
    }

    const dt = Math.min(delta, 0.05)
    const blend = 1 - Math.exp(-12 * dt)

    const {
      Anim_Chef_Torso: torso,
      Anim_Chef_Head: head,
      Anim_Chef_TieL: tieLeft,
      Anim_Chef_TieR: tieRight,
      Anim_Chef_LeftShoulder: leftShoulder,
      Anim_Chef_LeftElbow: leftElbow,
      Anim_Chef_RightShoulder: rightShoulder,
      Anim_Chef_RightElbow: rightElbow,
      Anim_Chef_RightHand: rightHand,
    } = chefRig.animNodes

    if (reducedMotion) {
      if (chefStirringRef) chefStirringRef.current = false
      if (chefRootRef.current) {
        chefRootRef.current.position.y = NOOK_BOUNDS.floorY
        chefRootRef.current.position.z = PREP_STATION.chefStirZ
      }
      applyBoneDelta(torso, 0, 0, -0.02, 1)
      applyBoneDelta(head, 0, -0.04, -0.14, 1)
      applyBoneDelta(tieLeft, 0, 0, 0, 1)
      applyBoneDelta(tieRight, 0, 0, 0, 1)
      applyBoneDelta(leftShoulder, 0, 0.04, 0.02, 1)
      applyBoneDelta(leftElbow, 0, 0, 0.02, 1)
      applyBoneDelta(rightShoulder, 0, 0.07, 0.14, 1)
      applyBoneDelta(rightElbow, 0, 0.09, 0.46, 1)
      applyBoneDelta(rightHand, 0, 0, -0.36, 1)
      if (handLadleRef.current) handLadleRef.current.visible = true
      if (restLadleRef.current) restLadleRef.current.visible = false
      if (handKnifeRef.current) handKnifeRef.current.visible = false
      if (backRestKnifeRef.current) backRestKnifeRef.current.visible = true
      if (frontRestKnifeRef.current) frontRestKnifeRef.current.visible = true
      return
    }

    const rawNextSimTime = simTimeRef.current + dt
    const wrappedCycle = rawNextSimTime >= CYCLE_DURATION
    simTimeRef.current = rawNextSimTime % CYCLE_DURATION
    const t = simTimeRef.current
    elapsedTimeRef.current += dt

    if (wrappedCycle) {
      stage1StirHalfRef.current = -1
      stage6StirHalfRef.current = -1
      stage2StepIdxRef.current = 0
      stage3ChopIdxRef.current = 0
      stage4StepIdxRef.current = 0
      stage5ChopIdxRef.current = 0
      stage6StepIdxRef.current = 0
    }

    let chefZ = PREP_STATION.chefStirZ
    let isStirring = false
    let holdingLadle = false
    let holdingBackKnife = false
    let holdingFrontKnife = false

    let torsoOffsetY = 0
    let torsoX = 0
    let torsoY = 0
    let torsoZ = -0.02
    let headY = -0.04
    let headZ = -0.14

    let lShoulderY = 0.04
    let lShoulderZ = 0.02
    let lElbowY = 0
    let lElbowZ = 0.02

    let rShoulderY = 0.07
    let rShoulderZ = 0.14
    let rElbowY = 0.09
    let rElbowZ = 0.46
    let rHandY = 0
    let rHandZ = -0.36

    if (t < 5.2) {
      // Stage 1 (0.0s - 5.2s): Stir simmering Pot 1 at center (z = -2.58)
      isStirring = true
      holdingLadle = true
      const stirPhase = t * STIR_OMEGA
      const stirHalfIdx = Math.floor(stirPhase / Math.PI)
      if (stirHalfIdx > stage1StirHalfRef.current) {
        stage1StirHalfRef.current = stirHalfIdx
        if (elapsedTimeRef.current - lastStirTickElapsedRef.current >= STIR_TICK_MIN_GAP) {
          lastStirTickElapsedRef.current = elapsedTimeRef.current
          onChefEvent?.('stir_tick')
        }
      }
      const sinS = Math.sin(stirPhase)
      const cosS = Math.cos(stirPhase)

      rShoulderZ = 0.14 + sinS * 0.05
      rShoulderY = 0.07 + cosS * 0.06
      rElbowZ = 0.46 + sinS * 0.07
      rElbowY = 0.09 + cosS * 0.1
      rHandZ = -0.36 - sinS * 0.05
      rHandY = cosS * 0.04

      lShoulderZ = 0.02 + Math.sin(t * 1.1) * 0.02
      lShoulderY = 0.04 + Math.cos(t * 0.9) * 0.015
      lElbowZ = 0.02 + Math.cos(t * 1.1) * 0.02

      torsoX = Math.sin(t * 0.95) * 0.022
      torsoY = Math.cos(t * 0.95) * 0.015
      torsoZ = -0.02 + Math.sin(t * 1.9) * 0.012
      headZ = -0.14 + Math.sin(t * 1.35) * 0.025
      headY = -0.06 + Math.sin(t * 0.72) * 0.04
    } else if (t < 7.2) {
      // Stage 2 (5.2s - 7.2s): Set ladle on Pot 1 rim & step BACK to meat board (z = -3.49)
      if (t < 5.85) {
        const u = smoothstep01((t - 5.2) / 0.65)
        holdingLadle = t < 5.65
        rShoulderZ = THREE.MathUtils.lerp(0.14, 0.04, u)
        rShoulderY = THREE.MathUtils.lerp(0.13, 0.0, u)
        rElbowZ = THREE.MathUtils.lerp(0.46, 0.12, u) + Math.sin(u * Math.PI) * 0.08
        rElbowY = THREE.MathUtils.lerp(0.19, 0.0, u)
        rHandZ = THREE.MathUtils.lerp(-0.36, 0.0, u)
        rHandY = THREE.MathUtils.lerp(0.04, 0.0, u)
        torsoZ = -0.02
        headZ = -0.15
        headY = -0.06
      } else {
        const u = smootherstep01((t - 5.85) / 1.35)
        while (
          stage2StepIdxRef.current < STAGE2_STEP_U.length &&
          u >= STAGE2_STEP_U[stage2StepIdxRef.current]
        ) {
          stage2StepIdxRef.current += 1
          onChefEvent?.('footstep')
        }
        chefZ = THREE.MathUtils.lerp(PREP_STATION.chefStirZ, CHEF_CHOP_CHASHU_Z, u)
        const stepWave = Math.sin(u * Math.PI * 3)
        torsoOffsetY = Math.abs(stepWave) * 0.012
        torsoX = -stepWave * 0.028
        torsoZ = THREE.MathUtils.lerp(-0.02, -0.03, u)

        rShoulderZ = THREE.MathUtils.lerp(0.04, -0.1, u)
        rShoulderY = 0
        rElbowZ = THREE.MathUtils.lerp(0.12, 0.18, u)
        rElbowY = 0
        rHandZ = 0

        lShoulderZ = THREE.MathUtils.lerp(0.02, 0.06, u)
        lShoulderY = THREE.MathUtils.lerp(0.04, -0.06, u)
        lElbowZ = THREE.MathUtils.lerp(0.02, -0.04, u)

        headZ = THREE.MathUtils.lerp(-0.15, -0.2, u)
        headY = THREE.MathUtils.lerp(-0.06, 0.12, u)
      }
    } else if (t < 13.0) {
      // Stage 3 (7.2s - 13.0s): Chop braised CHASHU MEAT AT THE BACK (z = -3.26)
      chefZ = CHEF_CHOP_CHASHU_Z
      torsoZ = -0.03

      if (t < 7.75) {
        const u = smoothstep01((t - 7.2) / 0.55)
        holdingBackKnife = t >= 7.5
        const reach = Math.sin(u * Math.PI)
        rShoulderZ = THREE.MathUtils.lerp(-0.1, -0.22, u) + reach * 0.06
        rShoulderY = -reach * 0.14 + u * 0.02
        rElbowZ = THREE.MathUtils.lerp(0.18, 0.3, u) - reach * 0.18
        rElbowY = THREE.MathUtils.lerp(0, 0.02, u)
        rHandZ = THREE.MathUtils.lerp(0, 0.06, u)

        lShoulderY = THREE.MathUtils.lerp(-0.06, -0.62, u)
        lShoulderZ = THREE.MathUtils.lerp(0.06, 0.24, u)
        lElbowY = THREE.MathUtils.lerp(0, -0.42, u)
        lElbowZ = THREE.MathUtils.lerp(-0.04, -0.44, u)

        headZ = THREE.MathUtils.lerp(-0.2, -0.26, u)
        headY = THREE.MathUtils.lerp(0.12, 0.04, u)
      } else if (t < 12.45) {
        holdingBackKnife = true
        const chopTime = t - 7.75
        const chopIdx = Math.floor(chopTime * 3.0 + 0.5)
        if (chopIdx > stage3ChopIdxRef.current) {
          stage3ChopIdxRef.current = chopIdx
          onChefEvent?.('chop_meat')
        }
        const omega = 3.0 * Math.PI * 2
        const chopStroke = Math.pow(0.5 - 0.5 * Math.cos(chopTime * omega), 1.3)

        rShoulderZ = -0.22 - chopStroke * 0.03
        rShoulderY = 0.02 + Math.sin(chopTime * 0.9) * 0.022
        rElbowZ = 0.3 - chopStroke * 0.21
        rElbowY = 0.02
        rHandZ = 0.06 + chopStroke * 0.2

        lShoulderY = -0.62
        lShoulderZ = 0.24
        lElbowY = -0.42
        lElbowZ = -0.44 - chopStroke * 0.015

        torsoZ = -0.03 - chopStroke * 0.01
        torsoX = -0.015 + Math.sin(chopTime * omega) * 0.008
        headZ = -0.26 - chopStroke * 0.015
        headY = 0.04
      } else {
        // Place back meat knife cleanly on BACK board
        const u = smoothstep01((t - 12.45) / 0.55)
        holdingBackKnife = t < 12.72
        const reach = Math.sin(u * Math.PI)
        rShoulderZ = THREE.MathUtils.lerp(-0.22, 0.02, u) + reach * 0.05
        rShoulderY = -reach * 0.12
        rElbowZ = THREE.MathUtils.lerp(0.3, 0.14, u) - reach * 0.16
        rElbowY = 0
        rHandZ = THREE.MathUtils.lerp(0.06, 0.0, u)

        lShoulderY = THREE.MathUtils.lerp(-0.62, 0.0, u)
        lShoulderZ = THREE.MathUtils.lerp(0.24, 0.04, u)
        lElbowY = THREE.MathUtils.lerp(-0.42, 0.0, u)
        lElbowZ = THREE.MathUtils.lerp(-0.44, 0.0, u)

        headZ = THREE.MathUtils.lerp(-0.26, -0.16, u)
        headY = THREE.MathUtils.lerp(0.04, -0.12, u)
      }
    } else if (t < 15.4) {
      // Stage 4 (13.0s - 15.4s): Walk smoothly FORWARD from back meat board (-3.49) to FRONT cucumber board (-2.14)
      const u = smootherstep01((t - 13.0) / 2.4)
      while (
        stage4StepIdxRef.current < STAGE4_STEP_U.length &&
        u >= STAGE4_STEP_U[stage4StepIdxRef.current]
      ) {
        stage4StepIdxRef.current += 1
        onChefEvent?.('footstep')
      }
      chefZ = THREE.MathUtils.lerp(CHEF_CHOP_CHASHU_Z, CHEF_CHOP_CUCUMBER_Z, u)
      const stepWave = Math.sin(u * Math.PI * 5)
      torsoOffsetY = Math.abs(stepWave) * 0.013
      torsoX = stepWave * 0.026
      torsoZ = THREE.MathUtils.lerp(-0.03, -0.04, u)

      rShoulderZ = THREE.MathUtils.lerp(0.02, -0.08, u)
      rShoulderY = 0
      rElbowZ = THREE.MathUtils.lerp(0.14, 0.16, u)
      rElbowY = 0
      rHandZ = 0

      lShoulderY = THREE.MathUtils.lerp(0.0, -0.08, u)
      lShoulderZ = THREE.MathUtils.lerp(0.04, 0.06, u)
      lElbowZ = THREE.MathUtils.lerp(0.0, -0.04, u)

      headZ = THREE.MathUtils.lerp(-0.16, -0.22, u)
      headY = THREE.MathUtils.lerp(-0.12, -0.04, u)
    } else if (t < 21.8) {
      // Stage 5 (15.4s - 21.8s): Pick up front veggie knife & briskly chop fresh JAPANESE CUCUMBER AT THE FRONT (z = -1.92)
      chefZ = CHEF_CHOP_CUCUMBER_Z
      torsoZ = -0.04

      if (t < 15.95) {
        const u = smoothstep01((t - 15.4) / 0.55)
        holdingFrontKnife = t >= 15.68
        const reach = Math.sin(u * Math.PI)
        rShoulderZ = THREE.MathUtils.lerp(-0.08, -0.14, u) + reach * 0.05
        rShoulderY = -reach * 0.12 + u * 0.02
        rElbowZ = THREE.MathUtils.lerp(0.16, 0.22, u) - reach * 0.16
        rElbowY = 0
        rHandZ = THREE.MathUtils.lerp(0, 0.12, u)

        lShoulderY = THREE.MathUtils.lerp(-0.08, -0.58, u)
        lShoulderZ = THREE.MathUtils.lerp(0.06, 0.26, u)
        lElbowY = THREE.MathUtils.lerp(0, -0.38, u)
        lElbowZ = THREE.MathUtils.lerp(-0.04, -0.46, u)

        headZ = THREE.MathUtils.lerp(-0.22, -0.27, u)
        headY = THREE.MathUtils.lerp(-0.04, -0.02, u)
      } else if (t < 21.25) {
        holdingFrontKnife = true
        const vegTime = t - 15.95
        const chopIdx = Math.floor(vegTime * 3.6 + 0.5)
        if (chopIdx > stage5ChopIdxRef.current) {
          stage5ChopIdxRef.current = chopIdx
          onChefEvent?.('chop_veg')
        }
        const omega = 3.6 * Math.PI * 2
        const chopStroke = Math.pow(0.5 - 0.5 * Math.cos(vegTime * omega), 1.35)

        rShoulderZ = -0.14 - chopStroke * 0.03
        rShoulderY = 0.02 + Math.sin(vegTime * 1.1) * 0.022
        rElbowZ = 0.22 - chopStroke * 0.22
        rElbowY = 0
        rHandZ = 0.12 + chopStroke * 0.22

        lShoulderY = -0.58
        lShoulderZ = 0.26
        lElbowY = -0.38
        lElbowZ = -0.46 - chopStroke * 0.012

        torsoZ = -0.04 - chopStroke * 0.01
        torsoX = -0.01 + Math.sin(vegTime * omega) * 0.007
        headZ = -0.27 - chopStroke * 0.012
        headY = -0.02
      } else {
        // Place front veggie knife neatly back on FRONT cucumber board
        const u = smoothstep01((t - 21.25) / 0.55)
        holdingFrontKnife = t < 21.52
        const reach = Math.sin(u * Math.PI)
        rShoulderZ = THREE.MathUtils.lerp(-0.14, 0.04, u) + reach * 0.05
        rShoulderY = -reach * 0.12
        rElbowZ = THREE.MathUtils.lerp(0.22, 0.14, u) - reach * 0.16
        rElbowY = 0
        rHandZ = THREE.MathUtils.lerp(0.12, 0.0, u)

        lShoulderY = THREE.MathUtils.lerp(-0.58, 0.04, u)
        lShoulderZ = THREE.MathUtils.lerp(0.26, 0.02, u)
        lElbowY = THREE.MathUtils.lerp(-0.38, 0.0, u)
        lElbowZ = THREE.MathUtils.lerp(-0.46, 0.02, u)

        headZ = THREE.MathUtils.lerp(-0.27, -0.18, u)
        headY = THREE.MathUtils.lerp(-0.02, 0.06, u)
      }
    } else {
      // Stage 6 (21.8s - 24.0s): Step cleanly back from front board (-2.14) to Pot 1 (-2.58) & pick up ladle
      if (t < 23.15) {
        const u = smootherstep01((t - 21.8) / 1.35)
        while (
          stage6StepIdxRef.current < STAGE6_STEP_U.length &&
          u >= STAGE6_STEP_U[stage6StepIdxRef.current]
        ) {
          stage6StepIdxRef.current += 1
          onChefEvent?.('footstep')
        }
        chefZ = THREE.MathUtils.lerp(CHEF_CHOP_CUCUMBER_Z, PREP_STATION.chefStirZ, u)
        const stepWave = Math.sin(u * Math.PI * 2)
        torsoOffsetY = Math.abs(stepWave) * 0.011
        torsoX = -stepWave * 0.024
        torsoZ = THREE.MathUtils.lerp(-0.04, -0.02, u)

        rShoulderZ = THREE.MathUtils.lerp(0.04, 0.04, u)
        rShoulderY = 0
        rElbowZ = THREE.MathUtils.lerp(0.14, 0.12, u)
        rElbowY = 0
        rHandZ = 0

        lShoulderY = 0.04
        lShoulderZ = 0.02
        lElbowZ = 0.02

        headZ = THREE.MathUtils.lerp(-0.18, -0.14, u)
        headY = THREE.MathUtils.lerp(0.06, -0.06, u)
      } else {
        const u = smoothstep01((t - 23.15) / 0.85)
        chefZ = PREP_STATION.chefStirZ
        holdingLadle = t >= 23.52
        isStirring = t >= 23.72
        if (isStirring) {
          const stirHalfIdx = Math.floor(((t - 23.72) * STIR_OMEGA) / Math.PI)
          if (stirHalfIdx > stage6StirHalfRef.current) {
            stage6StirHalfRef.current = stirHalfIdx
            if (elapsedTimeRef.current - lastStirTickElapsedRef.current >= STIR_TICK_MIN_GAP) {
              lastStirTickElapsedRef.current = elapsedTimeRef.current
              onChefEvent?.('stir_tick')
            }
          }
        }

        rShoulderZ = THREE.MathUtils.lerp(0.04, 0.14, u)
        rShoulderY = THREE.MathUtils.lerp(0.0, 0.13, u)
        rElbowZ = THREE.MathUtils.lerp(0.12, 0.46, u) + Math.sin(u * Math.PI) * 0.06
        rElbowY = THREE.MathUtils.lerp(0.0, 0.19, u)
        rHandZ = THREE.MathUtils.lerp(0.0, -0.36, u)
        rHandY = THREE.MathUtils.lerp(0.0, 0.04, u)

        lShoulderY = 0.04
        lShoulderZ = 0.02
        lElbowZ = 0.02

        torsoZ = -0.02
        headZ = -0.14
        headY = -0.06
      }
    }

    if (chefStirringRef) {
      chefStirringRef.current = isStirring
    }

    const holdingAnyKnife = holdingBackKnife || holdingFrontKnife
    if (handLadleRef.current) handLadleRef.current.visible = holdingLadle
    if (restLadleRef.current) restLadleRef.current.visible = !holdingLadle
    if (handKnifeRef.current) handKnifeRef.current.visible = holdingAnyKnife
    if (backRestKnifeRef.current) backRestKnifeRef.current.visible = !holdingBackKnife
    if (frontRestKnifeRef.current) frontRestKnifeRef.current.visible = !holdingFrontKnife

    const snapFromCull = wasCulledRef.current
    wasCulledRef.current = false
    const effectiveBlend = snapFromCull ? 1 : blend

    if (chefRootRef.current) {
      const targetY = NOOK_BOUNDS.floorY + torsoOffsetY
      if (snapFromCull) {
        chefRootRef.current.position.y = targetY
        chefRootRef.current.position.z = chefZ
      } else {
        chefRootRef.current.position.y += (targetY - chefRootRef.current.position.y) * blend
        chefRootRef.current.position.z += (chefZ - chefRootRef.current.position.z) * blend
      }
    }

    applyBoneDelta(torso, torsoX, torsoY, torsoZ, effectiveBlend)
    applyBoneDelta(head, 0, headY, headZ, effectiveBlend)

    const swayBoost = Math.abs(torsoX) * 1.6
    applyBoneDelta(
      tieLeft,
      Math.cos(t * 1.9) * (0.03 + swayBoost * 0.4),
      0,
      Math.sin(t * 2.5) * (0.08 + swayBoost),
      effectiveBlend
    )
    applyBoneDelta(
      tieRight,
      Math.sin(t * 2.1) * (0.03 + swayBoost * 0.4),
      0,
      Math.cos(t * 2.3) * (0.08 + swayBoost),
      effectiveBlend
    )

    applyBoneDelta(leftShoulder, 0, lShoulderY, lShoulderZ, effectiveBlend)
    applyBoneDelta(leftElbow, 0, lElbowY, lElbowZ, effectiveBlend)
    applyBoneDelta(rightShoulder, 0, rShoulderY, rShoulderZ, effectiveBlend)
    applyBoneDelta(rightElbow, 0, rElbowY, rElbowZ, effectiveBlend)
    applyBoneDelta(rightHand, 0, rHandY, rHandZ, effectiveBlend)
  })

  const rightHandNode = chefRig.animNodes.Anim_Chef_RightHand

  return (
    <group
      ref={chefRootRef}
      name="RamenChef"
      position={NOOK_BOUNDS.chefPos}
      rotation={[0, Math.PI / 2, 0]}
      scale={CHEF_SCALE}
    >
      <primitive object={chefRig.scene} />

      {rightHandNode &&
        createPortal(
          <group scale={100} rotation={[0, Math.PI / 2, 0]}>
            <group ref={rightHandRef}>
              {/* Active Broth Ladle (visible when stirring Pot 1) */}
              <group ref={handLadleRef} position={[0, -0.02, 0.04]} rotation={[0.28, 0, 0]}>
                <LadleMesh ladleGeo={assets.ladleGeo} steelMat={assets.steelMat} />
              </group>

              {/* Active Santoku Chef's Knife (chopping meat at back OR cucumber at front) */}
              <group
                ref={handKnifeRef}
                position={[0, -0.032, 0.042]}
                rotation={[0.14, -0.34, 0]}
                visible={false}
              >
                <SantokuKnifeMesh
                  knifeGeo={assets.santokuKnifeGeo}
                  knifeMat={assets.santokuKnifeMat}
                />
              </group>
            </group>
          </group>,
          rightHandNode
        )}
    </group>
  )
}

const RamenChef = memo(function RamenChef({
  textures,
  reducedMotion = false,
  chefStirringRef,
  onChefEvent,
  interiorActiveRef,
}) {
  const restLadleRef = useRef(null)
  const backRestKnifeRef = useRef(null)
  const frontRestKnifeRef = useRef(null)
  const prepStationsRef = useRef(null)

  const assets = useMemo(() => {
    const steelMap = textures?.stainlessSteel?.map || null
    const steelNormal = textures?.stainlessSteel?.normalMap || null
    const steelRoughness = textures?.stainlessSteel?.roughnessMap || null

    const chashuCapTex = createChashuCapTexture()
    const cucumberCapTex = createCucumberCapTexture()

    const steelMat = new THREE.MeshStandardMaterial({
      color: '#C2CAD4',
      map: steelMap,
      normalMap: steelNormal,
      normalScale: STEEL_NORMAL_SCALE,
      roughnessMap: steelRoughness,
      roughness: steelRoughness ? 0.62 : 0.24,
      metalness: 0.9,
      side: THREE.DoubleSide,
    })
    const santokuKnifeMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      map: steelMap,
      normalMap: steelNormal,
      normalScale: STEEL_NORMAL_SCALE,
      roughnessMap: steelRoughness,
      roughness: 0.34,
      metalness: 0.65,
    })
    const magStripWoodMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.59,
    })
    const magStripSteelMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      map: steelMap,
      normalMap: steelNormal,
      normalScale: STEEL_NORMAL_SCALE,
      roughnessMap: steelRoughness,
      roughness: 0.24,
      metalness: 0.90,
    })
    const hinokiBoardMat = new THREE.MeshStandardMaterial({
      map: textures?.hinokiWood?.map || null,
      normalMap: textures?.hinokiWood?.normalMap || null,
      normalScale: HINOKI_NORMAL_SCALE,
      roughnessMap: textures?.hinokiWood?.roughnessMap || null,
      roughness: textures?.hinokiWood?.roughnessMap ? 0.74 : 0.42,
      color: '#E6CA9F',
    })
    const prepProduceOuterMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.44,
    })
    const chashuCapMat = new THREE.MeshStandardMaterial({ map: chashuCapTex, roughness: 0.54 })
    const cucumberCapMat = new THREE.MeshStandardMaterial({ map: cucumberCapTex, roughness: 0.3 })
    const prepAccentsMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.68,
    })

    const ladleGeo = mergeTransformedGeometries(
      [
        {
          geo: new THREE.CylinderGeometry(0.0045, 0.0045, 0.27, 8),
          pos: [0, 0.015, 0],
        },
        {
          geo: new THREE.SphereGeometry(
            0.032,
            14,
            10,
            0,
            Math.PI * 2,
            Math.PI * 0.45,
            Math.PI * 0.55
          ),
          pos: [0, -0.121, 0],
          rot: [0.55, 0, 0],
        },
      ],
      true
    )

    const bladeShape = new THREE.Shape()
    bladeShape.moveTo(-0.08, -0.015)
    bladeShape.lineTo(0.056, -0.015)
    bladeShape.quadraticCurveTo(0.082, -0.012, 0.082, 0.004)
    bladeShape.quadraticCurveTo(0.072, 0.018, 0.044, 0.02)
    bladeShape.lineTo(-0.08, 0.02)
    bladeShape.closePath()
    const santokuBladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.0024,
      bevelEnabled: false,
    })
    santokuBladeGeo.center()
    santokuBladeGeo.rotateY(Math.PI / 2)

    const santokuKnifeGeo = mergeTransformedGeometries(
      [
        { geo: new THREE.BoxGeometry(0.015, 0.022, 0.105), pos: [0, 0.002, -0.055], color: '#241812' },
        { geo: new THREE.BoxGeometry(0.012, 0.02, 0.012), pos: [0, 0.002, -0.002], color: '#C99A4B' },
        { geo: santokuBladeGeo, pos: [0, -0.008, 0.082], color: '#F2F7FC' },
      ],
      true
    )

    // Merge 14 chopped scallion rings + 3 chashu twine rings into 1 vertex-colored BufferGeometry
    const baseScallionGeo = new THREE.TorusGeometry(0.0042, 0.0015, 6, 10)
    const baseTwineGeo = new THREE.TorusGeometry(0.0266, 0.0018, 6, 20)
    const prepAccentsGeo = mergeTransformedGeometries(
      [
        ...SCALLION_BITS.map(([sx, sy, sz, rotY, tilt]) => ({
          geo: baseScallionGeo,
          pos: [
            PREP_STATION.scallionsPos[0] + sx,
            PREP_STATION.scallionsPos[1] + sy,
            PREP_STATION.scallionsPos[2] + sz,
          ],
          rot: [Math.PI / 2 + tilt, rotY, tilt * 0.6],
          color: '#589E3C',
        })),
        ...[-0.036, 0, 0.036].map((tz) => ({
          geo: baseTwineGeo,
          pos: [
            PREP_STATION.chashuPos[0],
            PREP_STATION.chashuPos[1] + 0.026,
            PREP_STATION.chashuPos[2] + tz,
          ],
          color: '#E6DAC4',
        })),
      ],
      true
    )

    // Merge BOTH cutting boards (6 meshes -> 1)
    const backFootGeo = new THREE.BoxGeometry(0.2, 0.004, 0.024)
    const backTopGeo = new THREE.BoxGeometry(
      PREP_STATION.backBoardSize[0],
      0.024,
      PREP_STATION.backBoardSize[2]
    )
    const frontFootGeo = new THREE.BoxGeometry(0.2, 0.004, 0.022)
    const frontTopGeo = new THREE.BoxGeometry(
      PREP_STATION.frontBoardSize[0],
      0.02,
      PREP_STATION.frontBoardSize[2]
    )
    const cuttingBoardsGeo = mergeTransformedGeometries(
      [
        { geo: backFootGeo, pos: [PREP_STATION.backBoardPos[0], PREP_STATION.backBoardPos[1] + 0.002, PREP_STATION.backBoardPos[2] - 0.135] },
        { geo: backFootGeo, pos: [PREP_STATION.backBoardPos[0], PREP_STATION.backBoardPos[1] + 0.002, PREP_STATION.backBoardPos[2] + 0.135] },
        { geo: backTopGeo, pos: [PREP_STATION.backBoardPos[0], PREP_STATION.backBoardPos[1] + 0.016, PREP_STATION.backBoardPos[2]] },
        { geo: frontFootGeo, pos: [PREP_STATION.frontBoardPos[0], PREP_STATION.frontBoardPos[1] + 0.002, PREP_STATION.frontBoardPos[2] - 0.125] },
        { geo: frontFootGeo, pos: [PREP_STATION.frontBoardPos[0], PREP_STATION.frontBoardPos[1] + 0.002, PREP_STATION.frontBoardPos[2] + 0.125] },
        { geo: frontTopGeo, pos: [PREP_STATION.frontBoardPos[0], PREP_STATION.frontBoardPos[1] + 0.014, PREP_STATION.frontBoardPos[2]] },
      ],
      true
    )

    // Merge Chashu pork log + 4 chashu slices outer & caps into 2 geometries
    const chashuLogPos = PREP_STATION.chashuPos
    const baseChashuLogGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.11, 20)
    const baseChashuLogCapGeo = new THREE.CircleGeometry(0.0255, 20)
    const baseChashuSliceGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.007, 18)
    const baseChashuSliceCapGeo = new THREE.CircleGeometry(0.0245, 18)
    const sliceMat4 = new THREE.Matrix4()
    const capMat4 = new THREE.Matrix4()
    const sliceQuat = new THREE.Quaternion()
    const capQuat = new THREE.Quaternion()
    const chashuOuterParts = []
    const chashuCapParts = []

    const logOuter = baseChashuLogGeo.clone()
    logOuter.applyMatrix4(
      sliceMat4.compose(
        MERGE_POS.set(chashuLogPos[0], chashuLogPos[1] + 0.026, chashuLogPos[2]),
        sliceQuat.setFromEuler(MERGE_EULER.set(Math.PI / 2, 0, 0, 'XYZ')),
        MERGE_SCALE.set(1, 1, 1)
      )
    )
    chashuOuterParts.push(logOuter)

    const logCapBack = baseChashuLogCapGeo.clone()
    logCapBack.applyMatrix4(
      sliceMat4.compose(
        MERGE_POS.set(chashuLogPos[0], chashuLogPos[1] + 0.026, chashuLogPos[2] - 0.0555),
        sliceQuat.setFromEuler(MERGE_EULER.set(0, Math.PI, 0, 'XYZ')),
        MERGE_SCALE.set(1, 1, 1)
      )
    )
    const logCapFront = baseChashuLogCapGeo.clone()
    logCapFront.applyMatrix4(
      sliceMat4.compose(
        MERGE_POS.set(chashuLogPos[0], chashuLogPos[1] + 0.026, chashuLogPos[2] + 0.0555),
        sliceQuat.identity(),
        MERGE_SCALE.set(1, 1, 1)
      )
    )
    chashuCapParts.push(logCapBack, logCapFront)

    for (let i = 0; i < CHASHU_SLICES.length; i += 1) {
      const s = CHASHU_SLICES[i]
      sliceQuat.setFromEuler(MERGE_EULER.set(0.38, s.ry, 0, 'XYZ'))
      sliceMat4.compose(MERGE_POS.set(s.x, 0.872, s.z), sliceQuat, MERGE_SCALE.set(1, 1, 1))
      const gOut = baseChashuSliceGeo.clone()
      gOut.applyMatrix4(sliceMat4)
      chashuOuterParts.push(gOut)

      capQuat.setFromEuler(MERGE_EULER.set(-Math.PI / 2, 0, i * 0.6, 'XYZ'))
      capMat4.compose(MERGE_POS.set(0, 0.0037, 0), capQuat, MERGE_SCALE.set(1, 1, 1))
      const gCap = baseChashuSliceCapGeo.clone()
      gCap.applyMatrix4(MERGE_MAT4.multiplyMatrices(sliceMat4, capMat4))
      chashuCapParts.push(gCap)
    }
    const chashuSlicesOuterGeo = mergeGeometries(chashuOuterParts, false)
    const chashuSlicesCapsGeo = mergeGeometries(chashuCapParts, false)
    chashuOuterParts.forEach((g) => g.dispose())
    chashuCapParts.forEach((g) => g.dispose())
    baseChashuLogGeo.dispose()
    baseChashuLogCapGeo.dispose()
    baseChashuSliceGeo.dispose()
    baseChashuSliceCapGeo.dispose()

    // Merge whole Japanese cucumber + 5 cucumber slices outer & caps into 2 geometries
    const cucPos = PREP_STATION.cucumberPos
    const baseCucumberBodyGeo = new THREE.CylinderGeometry(0.0172, 0.0185, 0.136, 16)
    const baseCucumberTipGeo = new THREE.SphereGeometry(0.0172, 12, 10)
    const baseCucumberEndCapGeo = new THREE.CircleGeometry(0.017, 16)
    const baseCucumberSliceGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.005, 16)
    const baseCucumberSliceCapGeo = new THREE.CircleGeometry(0.0176, 16)
    const cucumberOuterParts = []
    const cucumberCapParts = []

    const cucBody = baseCucumberBodyGeo.clone()
    cucBody.applyMatrix4(
      sliceMat4.compose(
        MERGE_POS.set(cucPos[0], cucPos[1] + 0.018, cucPos[2]),
        sliceQuat.setFromEuler(MERGE_EULER.set(Math.PI / 2, 0, 0.08, 'XYZ')),
        MERGE_SCALE.set(1, 1, 1)
      )
    )
    const cucTip = baseCucumberTipGeo.clone()
    cucTip.applyMatrix4(
      sliceMat4.compose(
        MERGE_POS.set(cucPos[0] + 0.0054, cucPos[1] + 0.018, cucPos[2] + 0.068),
        sliceQuat.setFromEuler(MERGE_EULER.set(0, 0.08, 0, 'XYZ')),
        MERGE_SCALE.set(1, 1, 1)
      )
    )
    cucumberOuterParts.push(cucBody, cucTip)

    const cucCap = baseCucumberEndCapGeo.clone()
    cucCap.applyMatrix4(
      sliceMat4.compose(
        MERGE_POS.set(cucPos[0] - 0.0054, cucPos[1] + 0.018, cucPos[2] - 0.0685),
        sliceQuat.setFromEuler(MERGE_EULER.set(0, Math.PI + 0.08, 0, 'XYZ')),
        MERGE_SCALE.set(1, 1, 1)
      )
    )
    cucumberCapParts.push(cucCap)

    for (let i = 0; i < CUCUMBER_SLICES.length; i += 1) {
      const s = CUCUMBER_SLICES[i]
      sliceQuat.setFromEuler(MERGE_EULER.set(0.24, s.ry, 0, 'XYZ'))
      sliceMat4.compose(MERGE_POS.set(s.x, 0.867, s.z), sliceQuat, MERGE_SCALE.set(1, 1, 1))
      const gOut = baseCucumberSliceGeo.clone()
      gOut.applyMatrix4(sliceMat4)
      cucumberOuterParts.push(gOut)

      capQuat.setFromEuler(MERGE_EULER.set(-Math.PI / 2, 0, i * 0.8, 'XYZ'))
      capMat4.compose(MERGE_POS.set(0, 0.0026, 0), capQuat, MERGE_SCALE.set(1, 1, 1))
      const gCap = baseCucumberSliceCapGeo.clone()
      gCap.applyMatrix4(MERGE_MAT4.multiplyMatrices(sliceMat4, capMat4))
      cucumberCapParts.push(gCap)
    }
    const cucumberSlicesOuterGeo = mergeGeometries(cucumberOuterParts, false)
    const cucumberSlicesCapsGeo = mergeGeometries(cucumberCapParts, false)
    cucumberOuterParts.forEach((g) => g.dispose())
    cucumberCapParts.forEach((g) => g.dispose())
    baseCucumberBodyGeo.dispose()
    baseCucumberTipGeo.dispose()
    baseCucumberEndCapGeo.dispose()
    baseCucumberSliceGeo.dispose()
    baseCucumberSliceCapGeo.dispose()

    // Merge Chashu outer + Cucumber outer + PrepAccents + MagneticKnifeStrip wood into 1 matte draw
    const prepStaticMatteGeo = mergeTransformedGeometries(
      [
        { geo: chashuSlicesOuterGeo, color: '#5E2A13' },
        { geo: cucumberSlicesOuterGeo, color: '#2E8B32' },
        { geo: prepAccentsGeo },
        { geo: new THREE.BoxGeometry(0.016, 0.056, 0.34), pos: [1.204, 1.18, -3.28], color: '#3B2316' },
        { geo: new THREE.BoxGeometry(0.012, 0.092, 0.016), pos: [1.204 - 0.015, 1.18 - 0.048, -3.28 + 0.07], color: '#241812' },
        { geo: new THREE.BoxGeometry(0.011, 0.082, 0.014), pos: [1.204 - 0.015, 1.18 - 0.037, -3.28 - 0.07], color: '#241812' },
      ],
      true
    )
    const baseMagBarGeo = new THREE.BoxGeometry(0.004, 0.008, 0.32)
    const magStripSteelGeo = mergeTransformedGeometries(
      [
        { geo: baseMagBarGeo, pos: [-0.01, 0.014, 0], color: '#C2CAD4' },
        { geo: baseMagBarGeo, pos: [-0.01, -0.014, 0], color: '#C2CAD4' },
        { geo: new THREE.BoxGeometry(0.0022, 0.115, 0.042), pos: [-0.015, 0.048, 0.07], color: '#F2F7FC' },
        { geo: new THREE.BoxGeometry(0.002, 0.098, 0.024), pos: [-0.015, 0.047, -0.07], color: '#F2F7FC' },
      ],
      true
    )

    return {
      chashuCapTex,
      cucumberCapTex,
      materials: [
        steelMat,
        santokuKnifeMat,
        magStripWoodMat,
        magStripSteelMat,
        hinokiBoardMat,
        prepProduceOuterMat,
        chashuCapMat,
        cucumberCapMat,
        prepAccentsMat,
      ],
      geometries: [
        ladleGeo,
        santokuKnifeGeo,
        cuttingBoardsGeo,
        prepStaticMatteGeo,
        chashuSlicesCapsGeo,
        cucumberSlicesCapsGeo,
        magStripSteelGeo,
      ],
      steelMat,
      santokuKnifeMat,
      magStripSteelMat,
      hinokiBoardMat,
      prepProduceOuterMat,
      chashuCapMat,
      cucumberCapMat,
      ladleGeo,
      santokuKnifeGeo,
      cuttingBoardsGeo,
      prepStaticMatteGeo,
      chashuSlicesCapsGeo,
      cucumberSlicesCapsGeo,
      magStripSteelGeo,
    }
  }, [textures])

  useEffect(() => {
    return () => {
      assets.chashuCapTex.dispose()
      assets.cucumberCapTex.dispose()
      assets.geometries.forEach((g) => g.dispose())
      assets.materials.forEach((m) => m.dispose())
    }
  }, [assets])

  useLayoutEffect(() => {
    const group = prepStationsRef.current
    if (!group) return
    group.traverse((obj) => {
      obj.updateMatrix()
      obj.matrixAutoUpdate = false
    })
  }, [assets])

  return (
    <>
      <RamenChefRig
        assets={assets}
        reducedMotion={reducedMotion}
        chefStirringRef={chefStirringRef}
        onChefEvent={onChefEvent}
        interiorActiveRef={interiorActiveRef}
        restLadleRef={restLadleRef}
        backRestKnifeRef={backRestKnifeRef}
        frontRestKnifeRef={frontRestKnifeRef}
      />

      {/* Kitchen Prep Stations: BACK Meat (Chashu) + FRONT Cucumber (Kyuri, NO carrots) */}
      <group ref={prepStationsRef} name="KitchenPrepStations">
        {/* Resting Broth Ladle angled cleanly inside Pot 1 rim ([1.04, 1.094, -2.38]) */}
        <group
          ref={restLadleRef}
          position={[PREP_STATION.pot1Pos[0] - 0.128, 1.094, PREP_STATION.pot1Pos[2]]}
          rotation={[0, 0, 0.82]}
          visible={false}
        >
          <group position={[0, -0.015, 0]}>
            <LadleMesh ladleGeo={assets.ladleGeo} steelMat={assets.steelMat} />
          </group>
        </group>

        {/* Merged Hinoki Cutting Boards (Back + Front, 2 -> 1 draw) */}
        <mesh
          name="PrepCuttingBoards"
          geometry={assets.cuttingBoardsGeo}
          material={assets.hinokiBoardMat}
          receiveShadow
        />

        {/* Merged Chashu + Cucumber Outer Bodies + Scallions/Twine + Knife Strip Wood (3 -> 1 draw) */}
        <mesh
          name="PrepProduceOuter"
          geometry={assets.prepStaticMatteGeo}
          material={assets.prepProduceOuterMat}
        />

        {/* === BACK PREP STATION: MEAT (CHASHU) at z = -3.32 === */}
        <group name="BackMeatPrepStation">
          <mesh geometry={assets.chashuSlicesCapsGeo} material={assets.chashuCapMat} />

          {/* Resting Back Meat Santoku Knife (merged 3 -> 1 draw) */}
          <group
            ref={backRestKnifeRef}
            position={[PREP_STATION.knifeRestPos[0], 0.876, PREP_STATION.knifeRestPos[2]]}
            rotation={[0, Math.PI, Math.PI / 2]}
            name="RestingBackMeatKnife"
          >
            <group position={[0, 0, 0.055]}>
              <SantokuKnifeMesh
                knifeGeo={assets.santokuKnifeGeo}
                knifeMat={assets.santokuKnifeMat}
              />
            </group>
          </group>
        </group>

        {/* === FRONT PREP STATION: FRESH JAPANESE CUCUMBER (NO CARROTS) at z = -1.94 === */}
        <group name="FrontCucumberPrepStation">
          <mesh geometry={assets.cucumberSlicesCapsGeo} material={assets.cucumberCapMat} />

          {/* Resting Front Vegetable Santoku Knife (merged 3 -> 1 draw) */}
          <group
            ref={frontRestKnifeRef}
            position={[PREP_STATION.frontKnifeRestPos[0], 0.872, PREP_STATION.frontKnifeRestPos[2]]}
            rotation={[0, Math.PI, Math.PI / 2]}
            name="RestingFrontCucumberKnife"
          >
            <group position={[0, 0, 0.055]}>
              <SantokuKnifeMesh
                knifeGeo={assets.santokuKnifeGeo}
                knifeMat={assets.santokuKnifeMat}
              />
            </group>
          </group>
        </group>

        {/* Magnetic Wall Knife Strip Steel Bars & Spare Blades */}
        <group position={[1.204, 1.18, -3.28]} name="MagneticKnifeStrip">
          <mesh geometry={assets.magStripSteelGeo} material={assets.magStripSteelMat} />
        </group>
      </group>
    </>
  )
})

export default RamenChef
