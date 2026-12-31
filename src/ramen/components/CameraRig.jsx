import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { easing } from 'maath'
import * as THREE from 'three'
import { NOOK_BOUNDS, mapProgressToSplineU } from '../constants.js'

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
const HEAD_YAW_MAX = THREE.MathUtils.degToRad(85)
const HEAD_KEY_YAW_SPEED = 1.45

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
  onProgressSnapshot,
  onPassNoren,
}) {
  const initializedRef = useRef(false)
  const lookCurrentRef = useRef(new THREE.Vector3(0.06, 1.34, -0.35))
  const fovRef = useRef(38)
  const parallaxOffsetRef = useRef({ x: 0, y: 0 })
  const headLookCurrentRef = useRef({ yaw: 0, pitch: 0 })
  const lastSnapshotRef = useRef(-1)
  const wasInsideNorenRef = useRef(false)

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const targetT = THREE.MathUtils.clamp(targetProgressRef.current, 0, 1)

    if (!initializedRef.current) {
      currentProgressRef.current = targetT
      const startU = mapProgressToSplineU(framing.waypoints, targetT)
      framing.posCurve.getPoint(startU, SCRATCH_POS)
      framing.lookCurve.getPoint(startU, SCRATCH_LOOK)
      const startFov = sampleFov(framing.fovStops, targetT)

      state.camera.position.copy(SCRATCH_POS)
      lookCurrentRef.current.copy(SCRATCH_LOOK)
      state.camera.lookAt(lookCurrentRef.current)
      fovRef.current = startFov
      state.camera.fov = startFov
      state.camera.updateProjectionMatrix()

      wasInsideNorenRef.current = state.camera.position.z < NOOK_BOUNDS.norenZ
      lastSnapshotRef.current = targetT
      initializedRef.current = true
      return
    }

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

    // Throttled progress snapshot + discrete threshold crossings (0.62, 0.80, 0.85, 0.88)
    const prevSnap = lastSnapshotRef.current
    const crossedRadio = (t >= 0.62) !== (prevSnap >= 0.62)
    const crossedMenu = (t >= 0.80) !== (prevSnap >= 0.80)
    const crossedSeat = (t >= 0.85) !== (prevSnap >= 0.85)
    const crossedHeadTurn = (t >= 0.88) !== (prevSnap >= 0.88)
    const settledEdge =
      (t <= 0.002 && prevSnap > 0.002) || (t >= 0.998 && prevSnap < 0.998)
    if (
      Math.abs(t - prevSnap) > 0.005 ||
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
