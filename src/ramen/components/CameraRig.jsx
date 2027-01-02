import { memo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { easing } from 'maath'
import * as THREE from 'three'
import {
  BEDROOM_BOUNDS,
  HEAD_YAW_MAX,
  INTRO_SHELF_LAYOUT,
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

const TIMINGS = {
  blink: INTRO_TIMINGS?.blink ?? 1.50,
  seated: INTRO_TIMINGS?.seated ?? 3.00,
  lidClose: INTRO_TIMINGS?.lidClose ?? 1.70,
  walk: INTRO_TIMINGS?.walk ?? 4.30,
  gaze: INTRO_TIMINGS?.gaze ?? 2.50,
  shrink: INTRO_TIMINGS?.shrink ?? 1.20,
}

const SEATED_POS = new THREE.Vector3(
  ...(BEDROOM_BOUNDS?.seatedCamPos ?? [-1.38, 1.24, 4.82])
)
const SEATED_LAPTOP_LOOK = new THREE.Vector3(
  ...(BEDROOM_BOUNDS?.seatedLaptopLook ?? [-1.90, 0.92, 4.85])
)
const LAMP_LOOK = new THREE.Vector3(
  BEDROOM_BOUNDS?.lampPos ? BEDROOM_BOUNDS.lampPos[0] : -2.00,
  BEDROOM_BOUNDS?.lampPos ? BEDROOM_BOUNDS.lampPos[1] + 0.30 : 1.05,
  BEDROOM_BOUNDS?.lampPos ? BEDROOM_BOUNDS.lampPos[2] : 5.34
)
const WINDOW_LOOK = new THREE.Vector3(0.0, 1.68, 6.52)
const SEATED_GLANCE_CURVE = new THREE.CatmullRomCurve3(
  [
    SEATED_LAPTOP_LOOK.clone(),
    LAMP_LOOK.clone(),
    WINDOW_LOOK.clone(),
  ],
  false,
  'catmullrom',
  0.45
)

const STAND_POS = new THREE.Vector3(-1.04, 1.58, 4.76)
const GAZE_START_POS = new THREE.Vector3(0.18, 1.52, 3.18)
const GAZE_END_POS = new THREE.Vector3(0.28, 1.50, 2.86)
const SHRINK_END_POS = new THREE.Vector3(0.32, 1.49, 2.68)

const GAZE_START_POS_MOBILE = new THREE.Vector3(0.22, 1.50, 3.65)
const GAZE_END_POS_MOBILE = new THREE.Vector3(0.32, 1.48, 3.25)
const SHRINK_END_POS_MOBILE = new THREE.Vector3(0.34, 1.47, 3.05)

const WALK_POS_CURVE_DESKTOP = new THREE.CatmullRomCurve3(
  [
    STAND_POS.clone(),
    new THREE.Vector3(-0.55, 1.57, 4.02),
    new THREE.Vector3(-0.08, 1.54, 3.48),
    GAZE_START_POS.clone(),
  ],
  false,
  'catmullrom',
  0.45
)

const WALK_POS_CURVE_MOBILE = new THREE.CatmullRomCurve3(
  [
    STAND_POS.clone(),
    new THREE.Vector3(-0.55, 1.57, 4.20),
    new THREE.Vector3(-0.08, 1.53, 3.85),
    GAZE_START_POS_MOBILE.clone(),
  ],
  false,
  'catmullrom',
  0.45
)

const DOOR_LEFT_LOOK = new THREE.Vector3(...INTRO_SHELF_LAYOUT.doorLeftLook)
const SHELF_CENTER_LOOK = new THREE.Vector3(...INTRO_SHELF_LAYOUT.shelfCenterLook)
const RIGHT_BOOKS_LOOK = new THREE.Vector3(...INTRO_SHELF_LAYOUT.rightBooksLook)
const WALK_SCAN_CURVE = new THREE.CatmullRomCurve3(
  [
    DOOR_LEFT_LOOK.clone(),
    SHELF_CENTER_LOOK.clone(),
    RIGHT_BOOKS_LOOK.clone(),
  ],
  false,
  'catmullrom',
  0.45
)

const TOY_RAMEN_TARGET = new THREE.Vector3(...INTRO_SHELF_LAYOUT.toyRamenTarget)
const INTRO_FOOTSTEP_U = [0.16, 0.33, 0.50, 0.67, 0.84]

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

export default memo(function CameraRig({
  targetProgressRef,
  currentProgressRef,
  framing,
  menuOpen = false,
  reducedMotion = false,
  pointerParallaxRef,
  headLookTargetRef,
  headLookKeysRef,
  fastPanningRef,
  introPhase = 'shelf_ready',
  introResetNonce = 0,
  bedroomLightScaleRef,
  bedroomWrapperRef,
  introWallGroupRef,
  warmupCameraPoseRef,
  laptopCloseProgressRef,
  laptopLookoutRef,
  onProgressSnapshot,
  onPassNoren,
  onEyelidClosure,
  onIntroPhaseChange,
  onIntroFootstep,
  onIntroLaptopClose,
  onApproachingRamenShop,
  onApproachingShopPrewarm,
  onShrinkHalfway,
  onShrinkReflectorReady,
  onDreamTransitionStage,
}) {
  const initializedRef = useRef(false)
  const lookCurrentRef = useRef(new THREE.Vector3(0.04, 1.46, -0.35))
  const fovRef = useRef(46)
  const parallaxOffsetRef = useRef({ x: 0, y: 0 })
  const headLookCurrentRef = useRef({ yaw: 0, pitch: 0 })
  const lastSnapshotRef = useRef(-1)
  const wasInsideNorenRef = useRef(false)

  const prevIntroPhaseRef = useRef(null)
  const prevResetNonceRef = useRef(introResetNonce)
  const phaseElapsedRef = useRef(0)
  const phaseAdvancedRef = useRef(false)
  const footstepIdxRef = useRef(0)
  const lidCloseSfxFiredRef = useRef(false)
  const approachedReportedRef = useRef(false)
  const shrinkHalfReportedRef = useRef(false)
  const shrinkCloseStageSentRef = useRef(false)
  const shrinkPrewarmSentRef = useRef(false)
  const shrinkReflectorSentRef = useRef(false)

  const snapToSeatedBedroom = (state) => {
    currentProgressRef.current = 0
    targetProgressRef.current = 0
    state.camera.position.copy(SEATED_POS)
    lookCurrentRef.current.copy(SEATED_LAPTOP_LOOK)
    state.camera.lookAt(lookCurrentRef.current)
    state.camera.rotation.z = 0
    fovRef.current = 46
    state.camera.fov = 46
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
        shrinkCloseStageSentRef.current = false
        shrinkPrewarmSentRef.current = false
        shrinkReflectorSentRef.current = false
        lidCloseSfxFiredRef.current = false
        approachedReportedRef.current = false
        footstepIdxRef.current = 0
        if (fastPanningRef) fastPanningRef.current = false
        if (bedroomLightScaleRef) bedroomLightScaleRef.current = 1
        if (bedroomWrapperRef?.current) bedroomWrapperRef.current.visible = true
        if (introWallGroupRef?.current) introWallGroupRef.current.visible = true
        if (laptopCloseProgressRef) laptopCloseProgressRef.current = 0
        if (laptopLookoutRef) laptopLookoutRef.current = false
        snapToSeatedBedroom(state)
        onEyelidClosure?.(1)
      } else if (introPhase === 'intro_seated') {
        if (fastPanningRef) fastPanningRef.current = false
        if (laptopCloseProgressRef) laptopCloseProgressRef.current = 0
        if (laptopLookoutRef) laptopLookoutRef.current = false
        onEyelidClosure?.(0)
      } else if (introPhase === 'intro_lid_close') {
        if (fastPanningRef) fastPanningRef.current = false
        lidCloseSfxFiredRef.current = false
        if (laptopCloseProgressRef) laptopCloseProgressRef.current = 0
        if (laptopLookoutRef) laptopLookoutRef.current = false
        onEyelidClosure?.(0)
      } else if (introPhase === 'intro_walk') {
        if (fastPanningRef) fastPanningRef.current = false
        footstepIdxRef.current = 0
        approachedReportedRef.current = false
        if (laptopCloseProgressRef) laptopCloseProgressRef.current = 1
        if (laptopLookoutRef) laptopLookoutRef.current = false
        onEyelidClosure?.(0)
      } else if (introPhase === 'intro_gaze') {
        if (fastPanningRef) fastPanningRef.current = false
        if (laptopCloseProgressRef) laptopCloseProgressRef.current = 1
        if (laptopLookoutRef) laptopLookoutRef.current = false
        onEyelidClosure?.(0)
      } else if (introPhase === 'intro_shrink') {
        shrinkHalfReportedRef.current = false
        shrinkCloseStageSentRef.current = false
        shrinkPrewarmSentRef.current = false
        shrinkReflectorSentRef.current = false
        if (fastPanningRef) fastPanningRef.current = false
        if (bedroomLightScaleRef) bedroomLightScaleRef.current = 1
        if (laptopCloseProgressRef) laptopCloseProgressRef.current = 1
        if (laptopLookoutRef) laptopLookoutRef.current = false
      } else if (introPhase === 'shelf_ready') {
        onEyelidClosure?.(0)
        if (fastPanningRef) fastPanningRef.current = false
        if (bedroomLightScaleRef) bedroomLightScaleRef.current = 1
        if (introWallGroupRef?.current) introWallGroupRef.current.visible = false
        if (laptopCloseProgressRef) laptopCloseProgressRef.current = 1
        if (laptopLookoutRef) laptopLookoutRef.current = false
        if (prevPhase !== 'intro_shrink' || !shrinkHalfReportedRef.current) {
          snapToShelfProgress(state, targetProgressRef.current)
        }
      }
      return
    }

    // 6-Beat 14.20s First-Person POV Opening Cinematic
    if (introPhase === 'loading') {
      const warmupPose = warmupCameraPoseRef?.current
      if (warmupPose) {
        state.camera.position.set(warmupPose.pos[0], warmupPose.pos[1], warmupPose.pos[2])
        lookCurrentRef.current.set(warmupPose.look[0], warmupPose.look[1], warmupPose.look[2])
        state.camera.lookAt(lookCurrentRef.current)
        if (Math.abs(state.camera.fov - warmupPose.fov) > 0.01) {
          fovRef.current = warmupPose.fov
          state.camera.fov = warmupPose.fov
          state.camera.updateProjectionMatrix()
        }
        state.camera.updateMatrixWorld()
        return
      }
      state.camera.position.copy(SEATED_POS)
      lookCurrentRef.current.copy(SEATED_LAPTOP_LOOK)
      state.camera.lookAt(lookCurrentRef.current)
      if (Math.abs(state.camera.fov - 46) > 0.01) {
        fovRef.current = 46
        state.camera.fov = 46
        state.camera.updateProjectionMatrix()
      }
      state.camera.updateMatrixWorld()
      return
    }

    // Beat 1: Eyelids flutter open seated at desk facing Windows 11 laptop (1.50s)
    if (introPhase === 'intro_blink') {
      phaseElapsedRef.current += introDt
      const u = THREE.MathUtils.clamp(phaseElapsedRef.current / TIMINGS.blink, 0, 1)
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
      if (laptopCloseProgressRef) laptopCloseProgressRef.current = 0
      if (laptopLookoutRef) laptopLookoutRef.current = false

      state.camera.position.set(
        SEATED_POS.x,
        SEATED_POS.y + Math.sin(u * Math.PI) * 0.0025,
        SEATED_POS.z
      )
      lookCurrentRef.current.copy(SEATED_LAPTOP_LOOK)
      state.camera.lookAt(lookCurrentRef.current)
      if (Math.abs(state.camera.fov - 46) > 0.01) {
        fovRef.current = 46
        state.camera.fov = 46
        state.camera.updateProjectionMatrix()
      }

      if (u >= 1 && !phaseAdvancedRef.current) {
        phaseAdvancedRef.current = true
        onIntroPhaseChange?.('intro_seated')
      }
      return
    }

    // Beat 2: Admire Windows 11 desktop (0..0.45), glance toward amber lamp & rainy window (0.45..0.75), return to laptop (0.75..1.00) (3.00s)
    if (introPhase === 'intro_seated') {
      phaseElapsedRef.current += introDt
      const u = THREE.MathUtils.clamp(phaseElapsedRef.current / TIMINGS.seated, 0, 1)
      onEyelidClosure?.(0)

      state.camera.position.set(
        SEATED_POS.x,
        SEATED_POS.y + Math.sin(u * Math.PI * 2) * 0.0045,
        SEATED_POS.z
      )

      if (u < 0.45) {
        SCRATCH_LOOK.copy(SEATED_LAPTOP_LOOK)
      } else if (u < 0.75) {
        const glanceU = smootherstep01((u - 0.45) / 0.30)
        SEATED_GLANCE_CURVE.getPoint(glanceU, SCRATCH_LOOK)
      } else {
        const returnU = smootherstep01((u - 0.75) / 0.25)
        SCRATCH_LOOK.lerpVectors(WINDOW_LOOK, SEATED_LAPTOP_LOOK, returnU)
      }

      lookCurrentRef.current.copy(SCRATCH_LOOK)
      state.camera.lookAt(lookCurrentRef.current)

      if (u >= 1 && !phaseAdvancedRef.current) {
        phaseAdvancedRef.current = true
        onIntroPhaseChange?.('intro_lid_close')
      }
      return
    }

    // Beat 3: Smoothly close laptop lid & fire soft mechanical latch SFX (1.70s)
    if (introPhase === 'intro_lid_close') {
      phaseElapsedRef.current += introDt
      const u = THREE.MathUtils.clamp(phaseElapsedRef.current / TIMINGS.lidClose, 0, 1)
      onEyelidClosure?.(0)

      const lidU =
        u < 0.08 ? 0 : u >= 0.86 ? 1 : smoothstep01((u - 0.08) / (0.86 - 0.08))
      if (laptopCloseProgressRef) {
        laptopCloseProgressRef.current = lidU
      }
      if (u >= 0.86 && !lidCloseSfxFiredRef.current) {
        lidCloseSfxFiredRef.current = true
        onIntroLaptopClose?.()
      }

      state.camera.position.copy(SEATED_POS)
      lookCurrentRef.current.copy(SEATED_LAPTOP_LOOK)
      state.camera.lookAt(lookCurrentRef.current)

      if (u >= 1 && !phaseAdvancedRef.current) {
        phaseAdvancedRef.current = true
        onIntroPhaseChange?.('intro_walk')
      }
      return
    }

    // Beat 4: Stand up (0..0.22), walk to bookshelf scanning left-side door -> 3-tier bookshelf -> ToyRamenDiorama (4.30s)
    if (introPhase === 'intro_walk') {
      phaseElapsedRef.current += introDt
      const u = THREE.MathUtils.clamp(phaseElapsedRef.current / TIMINGS.walk, 0, 1)
      onEyelidClosure?.(0)

      const isMobile = Boolean(framing?.isMobile)
      const walkPosCurve = isMobile ? WALK_POS_CURVE_MOBILE : WALK_POS_CURVE_DESKTOP

      if (u < 0.22) {
        const standU = smoothstep01(u / 0.22)
        state.camera.position.lerpVectors(SEATED_POS, STAND_POS, standU)
        SCRATCH_LOOK.lerpVectors(SEATED_LAPTOP_LOOK, DOOR_LEFT_LOOK, standU)
        fovRef.current = THREE.MathUtils.lerp(46, isMobile ? 64 : 52, standU)
      } else {
        const walkU = THREE.MathUtils.clamp((u - 0.22) / 0.78, 0, 1)
        const easedWalk = smootherstep01(walkU)
        walkPosCurve.getPoint(easedWalk, SCRATCH_POS)
        const bobEnv = Math.sin(walkU * Math.PI)
        SCRATCH_POS.y += Math.abs(Math.sin(walkU * Math.PI * 6)) * 0.020 * bobEnv
        SCRATCH_POS.x += Math.sin(walkU * Math.PI * 6) * 0.010 * bobEnv
        state.camera.position.copy(SCRATCH_POS)

        while (
          footstepIdxRef.current < INTRO_FOOTSTEP_U.length &&
          walkU >= INTRO_FOOTSTEP_U[footstepIdxRef.current]
        ) {
          const stepIdx = footstepIdxRef.current
          footstepIdxRef.current += 1
          onIntroFootstep?.(stepIdx)
        }

        if (walkU >= 0.32 && !approachedReportedRef.current) {
          approachedReportedRef.current = true
          onApproachingRamenShop?.()
        }

        if (u < 0.80) {
          const scanU = smootherstep01((u - 0.22) / (0.80 - 0.22))
          WALK_SCAN_CURVE.getPoint(scanU, SCRATCH_LOOK)
        } else {
          const panU = smootherstep01((u - 0.80) / 0.20)
          SCRATCH_LOOK.lerpVectors(RIGHT_BOOKS_LOOK, TOY_RAMEN_TARGET, panU)
        }
        fovRef.current = isMobile ? THREE.MathUtils.lerp(64, 66, walkU) : 52
      }

      lookCurrentRef.current.copy(SCRATCH_LOOK)
      state.camera.lookAt(lookCurrentRef.current)
      if (Math.abs(state.camera.fov - fovRef.current) > 0.01) {
        state.camera.fov = fovRef.current
        state.camera.updateProjectionMatrix()
      }

      if (u >= 1 && !phaseAdvancedRef.current) {
        phaseAdvancedRef.current = true
        onIntroPhaseChange?.('intro_gaze')
      }
      return
    }

    // Beat 5: Standing eye-level gaze facing full ToyRamenDiorama + flanking books + Tier 2 (2.50s)
    if (introPhase === 'intro_gaze') {
      phaseElapsedRef.current += introDt
      const u = THREE.MathUtils.clamp(phaseElapsedRef.current / TIMINGS.gaze, 0, 1)
      onEyelidClosure?.(0)

      const isMobile = Boolean(framing?.isMobile)
      const gazeStart = isMobile ? GAZE_START_POS_MOBILE : GAZE_START_POS
      const gazeEnd = isMobile ? GAZE_END_POS_MOBILE : GAZE_END_POS

      const easeU = smootherstep01(u)
      state.camera.position.lerpVectors(gazeStart, gazeEnd, easeU)
      lookCurrentRef.current.copy(TOY_RAMEN_TARGET)
      state.camera.lookAt(lookCurrentRef.current)
      fovRef.current = isMobile
        ? THREE.MathUtils.lerp(66, 64, easeU)
        : THREE.MathUtils.lerp(52, 48, easeU)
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

    // Beat 6: Stand facing shelf, close eyes smoothly, prewarm shop at u=0.44, swap at u=0.50, enable fast reflector at u=0.54 (1.20s)
    if (introPhase === 'intro_shrink') {
      phaseElapsedRef.current += introDt
      const u = THREE.MathUtils.clamp(phaseElapsedRef.current / TIMINGS.shrink, 0, 1)

      const isMobile = Boolean(framing?.isMobile)
      const gazeEnd = isMobile ? GAZE_END_POS_MOBILE : GAZE_END_POS
      const shrinkEnd = isMobile ? SHRINK_END_POS_MOBILE : SHRINK_END_POS

      if (u >= 0.02 && !shrinkCloseStageSentRef.current) {
        shrinkCloseStageSentRef.current = true
        onDreamTransitionStage?.('shrink_close')
      }

      if (u >= 0.44 && !shrinkPrewarmSentRef.current) {
        shrinkPrewarmSentRef.current = true
        onApproachingShopPrewarm?.()
      }

      if (u < 0.50) {
        const subU = smoothstep01(u / 0.50)
        if (bedroomLightScaleRef) {
          bedroomLightScaleRef.current = 1 - 0.25 * subU
        }
        SCRATCH_POS.lerpVectors(gazeEnd, shrinkEnd, subU)
        state.camera.position.copy(SCRATCH_POS)
        lookCurrentRef.current.copy(TOY_RAMEN_TARGET)
        state.camera.lookAt(lookCurrentRef.current)
        state.camera.rotation.z = 0
        fovRef.current = isMobile
          ? THREE.MathUtils.lerp(64, 66, subU)
          : THREE.MathUtils.lerp(48, 50, subU)
        state.camera.fov = fovRef.current
        state.camera.updateProjectionMatrix()

        const closeU =
          u < 0.14 ? 0 : u >= 0.48 ? 1 : smoothstep01((u - 0.14) / (0.48 - 0.14))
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
          if (introWallGroupRef?.current) {
            introWallGroupRef.current.visible = false
          }
          if (laptopCloseProgressRef) {
            laptopCloseProgressRef.current = 1
          }
          if (laptopLookoutRef) {
            laptopLookoutRef.current = false
          }
          snapToShelfProgress(state, 0)
          onDreamTransitionStage?.('shrink_open')
          onShrinkHalfway?.()
        }
        if (u >= 0.54) {
          if (!shrinkReflectorSentRef.current) {
            shrinkReflectorSentRef.current = true
            onShrinkReflectorReady?.()
          }
          if (fastPanningRef) {
            fastPanningRef.current = u < 0.72
          }
        }
        const openU =
          u <= 0.52 ? 1 : u >= 0.90 ? 0 : 1 - smoothstep01((u - 0.52) / (0.90 - 0.52))
        onEyelidClosure?.(openU)
      }

      if (u >= 1 && !phaseAdvancedRef.current) {
        phaseAdvancedRef.current = true
        if (fastPanningRef) fastPanningRef.current = false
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

    const prevYaw = headLookCurrentRef.current.yaw
    const prevPitch = headLookCurrentRef.current.pitch
    easing.damp(headLookCurrentRef.current, 'yaw', targetYaw, headDamp, dt)
    easing.damp(headLookCurrentRef.current, 'pitch', targetPitch, headDamp, dt)

    const yaw = headLookCurrentRef.current.yaw
    const pitch = headLookCurrentRef.current.pitch
    const invDt = 1 / Math.max(dt, 1 / 120)
    const yawVel = (yaw - prevYaw) * invDt
    const pitchVel = (pitch - prevPitch) * invDt
    if (fastPanningRef) {
      fastPanningRef.current = Boolean(
        headAllowed &&
          (Math.abs(yawVel) + Math.abs(pitchVel) > 0.35 ||
            Math.abs(targetYaw - yaw) > 0.04 ||
            Math.abs(targetPitch - pitch) > 0.04)
      )
    }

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
})
