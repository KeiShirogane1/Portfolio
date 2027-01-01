import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { easing } from 'maath'
import * as THREE from 'three'
import {
  HEAD_YAW_MAX,
  INTRO_TIMINGS,
  NOOK_BOUNDS,
  mapProgressToSplineU,
} from '../constants.js'

const SCRATCH_POS = new THREE.Vector3()
const SCRATCH_LOOK = new THREE.Vector3()
const SCRATCH_FINAL_POS = new THREE.Vector3()
const SCRATCH_FINAL_LOOK = new THREE.Vector3()
const SCRATCH_RIGHT = new THREE.Vector3()
const SCRATCH_UP = new THREE.Vector3()
const SCRATCH_FWD = new THREE.Vector3()
const SCRATCH_HEAD_FWD = new THREE.Vector3()
const SCRATCH_HEAD_RIGHT = new THREE.Vector3()
const SCRATCH_HEAD_LOOK = new THREE.Vector3()
const WORLD_UP = new THREE.Vector3(0, 1, 0)
const HEAD_KEY_YAW_SPEED = 1.45

const SEATED_POS = new THREE.Vector3(-1.85, 1.30, 4.55)
const SEATED_LAPTOP_LOOK = new THREE.Vector3(-2.56, 1.00, 4.55)
const SEATED_LOOK_CURVE = new THREE.CatmullRomCurve3(
  [
    new THREE.Vector3(-2.56, 1.00, 4.55),
    new THREE.Vector3(0.10, 1.42, 6.10),
    new THREE.Vector3(1.10, 1.35, 5.80),
    new THREE.Vector3(-0.10, 1.44, 0.05),
  ],
  false,
  'catmullrom',
  0.45
)
const WALK_POS_CURVE = new THREE.CatmullRomCurve3(
  [
    new THREE.Vector3(-1.85, 1.60, 4.55),
    new THREE.Vector3(-0.75, 1.58, 3.95),
    new THREE.Vector3(0.28, 1.56, 3.25),
  ],
  false,
  'catmullrom',
  0.45
)
const WALK_LOOK_START = new THREE.Vector3(-0.10, 1.44, 0.05)
const WALK_LOOK_END = new THREE.Vector3(-0.08, 1.46, -0.25)
const WALK_END_POS = new THREE.Vector3(0.28, 1.56, 3.25)
const SHRINK_MID_POS = new THREE.Vector3(-0.12, 1.18, 2.10)
const SHRINK_LOOK_TARGET = new THREE.Vector3(-0.05, 1.44, -0.25)
const INTRO_FOOTSTEP_U = [0.14, 0.34, 0.54, 0.74, 0.92]

function smoothstep01(t) {
  const x = THREE.MathUtils.clamp(t, 0, 1)
  return x * x * (3 - 2 * x)
}

function smootherstep01(t) {
  const x = THREE.MathUtils.clamp(t, 0, 1)
  return x * x * x * (x * (x * 6 - 15) + 10)
}

function sampleFov(fovStops, t) {
  if (!fovStops || fovStops.length === 0) return 45
  if (t <= fovStops[0].t) return fovStops[0].fov
  const last = fovStops[fovStops.length - 1]
  if (t >= last.t) return last.fov

  for (let i = 0; i < fovStops.length - 1; i += 1) {
    const a = fovStops[i]
    const b = fovStops[i + 1]
    if (t >= a.t && t <= b.t) {
      const span = Math.max(0.0001, b.t - a.t)
      const alpha = (t - a.t) / span
      return a.fov + (b.fov - a.fov) * alpha
    }
  }
  return last.fov
}

export default function CameraRig({
  targetProgressRef,
  currentProgressRef,
  framing,
  menuOpen = false,
  reducedMotion = false,
  pointerParallaxRef,
  headLookTargetRef,
  headLookKeysRef,
  introPhase = 'shelf_ready',
  introResetNonce = 0,
  bedroomLightScaleRef,
  bedroomWrapperRef,
  onProgressSnapshot,
  onPassNoren,
  onEyelidClosure,
  onIntroPhaseChange,
  onIntroFootstep,
  onShrinkHalfway,
}) {
  const initializedRef = useRef(false)
  const lookCurrentRef = useRef(new THREE.Vector3(0.06, 1.34, -0.35))
  const fovRef = useRef(44)
  const parallaxOffsetRef = useRef({ x: 0, y: 0 })
  const headLookCurrentRef = useRef({ yaw: 0, pitch: 0 })
  const lastSnapshotRef = useRef(-1)
  const wasInsideNorenRef = useRef(false)

  const prevIntroPhaseRef = useRef(null)
  const prevResetNonceRef = useRef(introResetNonce)
  const phaseElapsedRef = useRef(0)
  const phaseAdvancedRef = useRef(false)
  const footstepIdxRef = useRef(0)
  const shrinkHalfReportedRef = useRef(false)

  const snapToSeatedBedroom = (state) => {
    currentProgressRef.current = 0
    targetProgressRef.current = 0
    state.camera.position.copy(SEATED_POS)
    lookCurrentRef.current.copy(SEATED_LAPTOP_LOOK)
    state.camera.lookAt(lookCurrentRef.current)
    state.camera.rotation.z = 0
    fovRef.current = 48
    state.camera.fov = 48
    state.camera.updateProjectionMatrix()
    parallaxOffsetRef.current.x = 0
    parallaxOffsetRef.current.y = 0
    headLookCurrentRef.current.yaw = 0
    headLookCurrentRef.current.pitch = 0
    if (headLookTargetRef?.current) {
      headLookTargetRef.current.yaw = 0
      headLookTargetRef.current.pitch = 0
    }
    wasInsideNorenRef.current = false
    lastSnapshotRef.current = 0
  }

  const snapToShelfProgress = (state, progressT) => {
    const clamped = THREE.MathUtils.clamp(progressT, 0, 1)
    currentProgressRef.current = clamped
    const startU = mapProgressToSplineU(framing.waypoints, clamped)
    framing.posCurve.getPoint(startU, SCRATCH_POS)
    framing.lookCurve.getPoint(startU, SCRATCH_LOOK)
    const startFov = sampleFov(framing.fovStops, clamped)

    state.camera.position.copy(SCRATCH_POS)
    lookCurrentRef.current.copy(SCRATCH_LOOK)
    state.camera.lookAt(lookCurrentRef.current)
    state.camera.rotation.z = 0
    fovRef.current = startFov
    state.camera.fov = startFov
    state.camera.updateProjectionMatrix()

    parallaxOffsetRef.current.x = 0
    parallaxOffsetRef.current.y = 0
    headLookCurrentRef.current.yaw = 0
    headLookCurrentRef.current.pitch = 0
    if (headLookTargetRef?.current) {
      headLookTargetRef.current.yaw = 0
      headLookTargetRef.current.pitch = 0
    }
    wasInsideNorenRef.current = state.camera.position.z < NOOK_BOUNDS.norenZ
    lastSnapshotRef.current = clamped
    onProgressSnapshot?.(clamped)
  }

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const introDt = Math.min(delta, 0.35)

    // Detect intro phase changes or Replay Intro nonce resets
    const phaseChanged = prevIntroPhaseRef.current !== introPhase
    const nonceChanged = prevResetNonceRef.current !== introResetNonce
    if (!initializedRef.current || phaseChanged || nonceChanged) {
      const prevPhase = prevIntroPhaseRef.current
      prevIntroPhaseRef.current = introPhase
      prevResetNonceRef.current = introResetNonce
      initializedRef.current = true
      phaseElapsedRef.current = 0
      phaseAdvancedRef.current = false

      if (introPhase === 'loading' || introPhase === 'intro_blink') {
        shrinkHalfReportedRef.current = false
        footstepIdxRef.current = 0
        if (bedroomLightScaleRef) bedroomLightScaleRef.current = 1
        if (bedroomWrapperRef?.current) bedroomWrapperRef.current.visible = true
        snapToSeatedBedroom(state)
        onEyelidClosure?.(1)
      } else if (introPhase === 'intro_walk') {
        footstepIdxRef.current = 0
        onEyelidClosure?.(0)
      } else if (introPhase === 'intro_shrink') {
        shrinkHalfReportedRef.current = false
        if (bedroomLightScaleRef) bedroomLightScaleRef.current = 1
      } else if (introPhase === 'shelf_ready') {
        onEyelidClosure?.(0)
        if (bedroomLightScaleRef) bedroomLightScaleRef.current = 1
        if (prevPhase !== 'intro_shrink' || !shrinkHalfReportedRef.current) {
          snapToShelfProgress(state, targetProgressRef.current)
        }
      }
      return
    }

    // 4-Stage First-Person POV Opening Cinematic
    if (introPhase === 'loading') {
      state.camera.position.copy(SEATED_POS)
      lookCurrentRef.current.copy(SEATED_LAPTOP_LOOK)
      state.camera.lookAt(lookCurrentRef.current)
      return
    }

    if (introPhase === 'intro_blink') {
      phaseElapsedRef.current += introDt
      const u = THREE.MathUtils.clamp(phaseElapsedRef.current / INTRO_TIMINGS.blink, 0, 1)
      let closure = 0
      if (u < 0.28) {
        closure = 1
      } else if (u < 0.46) {
        closure = THREE.MathUtils.lerp(1, 0.52, smoothstep01((u - 0.28) / 0.18))
      } else if (u < 0.52) {
        closure = THREE.MathUtils.lerp(0.52, 0.86, smoothstep01((u - 0.46) / 0.06))
      } else if (u < 0.58) {
        closure = THREE.MathUtils.lerp(0.86, 0.52, smoothstep01((u - 0.52) / 0.06))
      } else {
        closure = THREE.MathUtils.lerp(0.52, 0, smoothstep01((u - 0.58) / 0.42))
      }
      onEyelidClosure?.(closure)

      state.camera.position.set(
        SEATED_POS.x,
        SEATED_POS.y + Math.sin(u * Math.PI) * 0.003,
        SEATED_POS.z
      )
      lookCurrentRef.current.copy(SEATED_LAPTOP_LOOK)
      state.camera.lookAt(lookCurrentRef.current)

      if (u >= 1 && !phaseAdvancedRef.current) {
        phaseAdvancedRef.current = true
        onIntroPhaseChange?.('intro_seated')
      }
      return
    }

    if (introPhase === 'intro_seated') {
      phaseElapsedRef.current += introDt
      const u = THREE.MathUtils.clamp(phaseElapsedRef.current / INTRO_TIMINGS.seated, 0, 1)
      onEyelidClosure?.(0)

      state.camera.position.set(
        SEATED_POS.x,
        SEATED_POS.y + Math.sin(u * Math.PI * 2) * 0.006,
        SEATED_POS.z
      )
      SEATED_LOOK_CURVE.getPoint(smootherstep01(u), SCRATCH_LOOK)
      lookCurrentRef.current.copy(SCRATCH_LOOK)
      state.camera.lookAt(lookCurrentRef.current)

      if (u >= 1 && !phaseAdvancedRef.current) {
        phaseAdvancedRef.current = true
        onIntroPhaseChange?.('intro_walk')
      }
      return
    }

    if (introPhase === 'intro_walk') {
      phaseElapsedRef.current += introDt
      const u = THREE.MathUtils.clamp(phaseElapsedRef.current / INTRO_TIMINGS.walk, 0, 1)
      onEyelidClosure?.(0)

      if (u < 0.22) {
        const standU = smoothstep01(u / 0.22)
        state.camera.position.set(
          SEATED_POS.x,
          THREE.MathUtils.lerp(SEATED_POS.y, 1.60, standU),
          SEATED_POS.z
        )
        SCRATCH_LOOK.copy(WALK_LOOK_START).lerp(WALK_LOOK_END, standU)
        fovRef.current = 48
      } else {
        const walkU = THREE.MathUtils.clamp((u - 0.22) / 0.78, 0, 1)
        const easedWalk = smootherstep01(walkU)
        WALK_POS_CURVE.getPoint(easedWalk, SCRATCH_POS)
        const bobEnv = Math.sin(walkU * Math.PI)
        SCRATCH_POS.y += Math.abs(Math.sin(walkU * Math.PI * 5)) * 0.024 * bobEnv
        SCRATCH_POS.x += Math.sin(walkU * Math.PI * 5) * 0.014 * bobEnv
        state.camera.position.copy(SCRATCH_POS)

        SCRATCH_LOOK.copy(WALK_LOOK_END).lerp(SHRINK_LOOK_TARGET, walkU)
        fovRef.current = THREE.MathUtils.lerp(48, 50, walkU)

        while (
          footstepIdxRef.current < INTRO_FOOTSTEP_U.length &&
          walkU >= INTRO_FOOTSTEP_U[footstepIdxRef.current]
        ) {
          footstepIdxRef.current += 1
          onIntroFootstep?.()
        }
      }

      lookCurrentRef.current.copy(SCRATCH_LOOK)
      state.camera.lookAt(lookCurrentRef.current)
      if (Math.abs(state.camera.fov - fovRef.current) > 0.01) {
        state.camera.fov = fovRef.current
        state.camera.updateProjectionMatrix()
      }

      if (u >= 1 && !phaseAdvancedRef.current) {
        phaseAdvancedRef.current = true
        onIntroPhaseChange?.('intro_shrink')
      }
      return
    }

    if (introPhase === 'intro_shrink') {
      phaseElapsedRef.current += introDt
      const u = THREE.MathUtils.clamp(phaseElapsedRef.current / INTRO_TIMINGS.shrink, 0, 1)

      if (u < 0.50) {
        const subU = smoothstep01(u / 0.50)
        if (bedroomLightScaleRef) {
          bedroomLightScaleRef.current = 1 - subU
        }
        SCRATCH_POS.lerpVectors(WALK_END_POS, SHRINK_MID_POS, subU)
        state.camera.position.copy(SCRATCH_POS)
        lookCurrentRef.current.copy(SHRINK_LOOK_TARGET)
        state.camera.lookAt(lookCurrentRef.current)
        state.camera.rotation.z = Math.sin(u * Math.PI * 2) * 0.014
        fovRef.current = 50 + 10 * Math.sin(subU * Math.PI * 0.85)
        state.camera.fov = fovRef.current
        state.camera.updateProjectionMatrix()

        const closeU = u < 0.36 ? 0 : smoothstep01((u - 0.36) / 0.14)
        onEyelidClosure?.(closeU)
      } else {
        if (!shrinkHalfReportedRef.current) {
          shrinkHalfReportedRef.current = true
          if (bedroomLightScaleRef) {
            bedroomLightScaleRef.current = 1
          }
          if (bedroomWrapperRef?.current) {
            bedroomWrapperRef.current.visible = false
          }
          snapToShelfProgress(state, 0)
          onShrinkHalfway?.()
        }
        const openU = u < 0.85 ? 1 - smoothstep01((u - 0.50) / 0.35) : 0
        onEyelidClosure?.(openU)
      }

      if (u >= 1 && !phaseAdvancedRef.current) {
        phaseAdvancedRef.current = true
        onIntroPhaseChange?.('shelf_ready')
      }
      return
    }

    // Standard shelf_ready spline + head-look + parallax camera
    const targetT = THREE.MathUtils.clamp(targetProgressRef.current, 0, 1)
    const progressSmooth = reducedMotion ? 0.03 : menuOpen ? 0.06 : 0.22
    easing.damp(currentProgressRef, 'current', targetT, progressSmooth, dt)
    const t = THREE.MathUtils.clamp(currentProgressRef.current, 0, 1)
    const u = mapProgressToSplineU(framing.waypoints, t)

    framing.posCurve.getPoint(u, SCRATCH_POS)
    framing.lookCurve.getPoint(u, SCRATCH_LOOK)
    const nextFov = sampleFov(framing.fovStops, t)

    // Subtle pointer parallax muted when reducedMotion or menuOpen
    const allowParallax = !reducedMotion && !menuOpen
    const px = allowParallax ? pointerParallaxRef?.current?.x || 0 : 0
    const py = allowParallax ? pointerParallaxRef?.current?.y || 0 : 0
    const parallaxSmooth = menuOpen ? 0.05 : 0.26

    easing.damp(parallaxOffsetRef.current, 'x', px * 0.035, parallaxSmooth, dt)
    easing.damp(parallaxOffsetRef.current, 'y', py * 0.022, parallaxSmooth, dt)

    SCRATCH_FWD.subVectors(SCRATCH_LOOK, SCRATCH_POS).normalize()
    SCRATCH_RIGHT.crossVectors(SCRATCH_FWD, WORLD_UP).normalize()
    SCRATCH_UP.crossVectors(SCRATCH_RIGHT, SCRATCH_FWD).normalize()

    SCRATCH_FINAL_POS.copy(SCRATCH_POS)
      .addScaledVector(SCRATCH_RIGHT, parallaxOffsetRef.current.x)
      .addScaledVector(SCRATCH_UP, parallaxOffsetRef.current.y)

    SCRATCH_FINAL_LOOK.copy(SCRATCH_LOOK)
      .addScaledVector(SCRATCH_RIGHT, parallaxOffsetRef.current.x * 0.35)
      .addScaledVector(SCRATCH_UP, parallaxOffsetRef.current.y * 0.35)

    const camSmooth = reducedMotion ? 0.04 : menuOpen ? 0.06 : 0.18
    easing.damp3(state.camera.position, SCRATCH_FINAL_POS, camSmooth, dt)
    easing.damp3(lookCurrentRef.current, SCRATCH_FINAL_LOOK, camSmooth, dt)

    const headAllowed = t >= 0.88 && !menuOpen
    if (!headAllowed) {
      if (headLookTargetRef?.current) {
        headLookTargetRef.current.yaw = 0
        headLookTargetRef.current.pitch = 0
      }
      if (headLookKeysRef?.current) {
        headLookKeysRef.current.left = false
        headLookKeysRef.current.right = false
      }
    } else if (headLookKeysRef?.current && headLookTargetRef?.current) {
      const dir = (headLookKeysRef.current.left ? 1 : 0) - (headLookKeysRef.current.right ? 1 : 0)
      if (dir !== 0) {
        headLookTargetRef.current.yaw = THREE.MathUtils.clamp(
          headLookTargetRef.current.yaw + dir * HEAD_KEY_YAW_SPEED * dt,
          -HEAD_YAW_MAX,
          HEAD_YAW_MAX
        )
      }
    }

    const targetYaw = headAllowed ? headLookTargetRef?.current?.yaw ?? 0 : 0
    const targetPitch = headAllowed ? headLookTargetRef?.current?.pitch ?? 0 : 0
    const headDamp = reducedMotion ? 0.04 : menuOpen ? 0.05 : 0.16

    easing.damp(headLookCurrentRef.current, 'yaw', targetYaw, headDamp, dt)
    easing.damp(headLookCurrentRef.current, 'pitch', targetPitch, headDamp, dt)

    const yaw = headLookCurrentRef.current.yaw
    const pitch = headLookCurrentRef.current.pitch

    if (Math.abs(yaw) > 1e-4 || Math.abs(pitch) > 1e-4) {
      SCRATCH_HEAD_FWD.subVectors(lookCurrentRef.current, state.camera.position)
      const lookDist = Math.max(0.1, SCRATCH_HEAD_FWD.length())
      SCRATCH_HEAD_FWD.divideScalar(lookDist)

      if (Math.abs(yaw) > 1e-4) {
        SCRATCH_HEAD_FWD.applyAxisAngle(WORLD_UP, yaw)
      }
      if (Math.abs(pitch) > 1e-4) {
        SCRATCH_HEAD_RIGHT.crossVectors(SCRATCH_HEAD_FWD, WORLD_UP).normalize()
        SCRATCH_HEAD_FWD.applyAxisAngle(SCRATCH_HEAD_RIGHT, pitch)
      }

      SCRATCH_HEAD_LOOK.copy(state.camera.position).addScaledVector(
        SCRATCH_HEAD_FWD,
        lookDist
      )
      state.camera.lookAt(SCRATCH_HEAD_LOOK)
    } else {
      state.camera.lookAt(lookCurrentRef.current)
    }

    easing.damp(fovRef, 'current', nextFov, camSmooth, dt)
    if (Math.abs(state.camera.fov - fovRef.current) > 0.01) {
      state.camera.fov = fovRef.current
      state.camera.updateProjectionMatrix()
    }

    // Hysteresis trigger when crossing the red noren plane (z ≈ 0.02)
    const camZ = state.camera.position.z
    if (!wasInsideNorenRef.current && camZ <= NOOK_BOUNDS.norenZ - 0.04) {
      wasInsideNorenRef.current = true
      onPassNoren?.()
    } else if (wasInsideNorenRef.current && camZ >= NOOK_BOUNDS.norenZ + 0.18) {
      wasInsideNorenRef.current = false
    }

    // Throttled progress snapshot + discrete threshold crossings (0.42, 0.62, 0.80, 0.85, 0.88)
    const prevSnap = lastSnapshotRef.current
    const crossedBedroom = (t >= 0.42) !== (prevSnap >= 0.42)
    const crossedRadio = (t >= 0.62) !== (prevSnap >= 0.62)
    const crossedMenu = (t >= 0.80) !== (prevSnap >= 0.80)
    const crossedSeat = (t >= 0.85) !== (prevSnap >= 0.85)
    const crossedHeadTurn = (t >= 0.88) !== (prevSnap >= 0.88)
    const settledEdge =
      (t <= 0.002 && prevSnap > 0.002) || (t >= 0.998 && prevSnap < 0.998)
    if (
      Math.abs(t - prevSnap) > 0.005 ||
      crossedBedroom ||
      crossedRadio ||
      crossedMenu ||
      crossedSeat ||
      crossedHeadTurn ||
      settledEdge
    ) {
      lastSnapshotRef.current = t
      onProgressSnapshot?.(t)
    }
  })

  return null
}
