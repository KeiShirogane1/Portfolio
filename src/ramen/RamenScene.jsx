import { Suspense, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { MENU_REST_POS } from './constants.js'
import { createRamenTexturesAsync } from './textures.js'
import ViewConeCuller from './viewConeCuller.js'
import CameraRig from './components/CameraRig.jsx'
import BookNookExterior from './components/BookNookExterior.jsx'
import ToriiGate from './components/ToriiGate.jsx'
import KomainuStatues from './components/KomainuStatues.jsx'
import FlankingBooks from './components/FlankingBooks.jsx'
import RamenInterior from './components/RamenInterior.jsx'
import RamenChef from './components/RamenChef.jsx'
import Companions from './components/Companions.jsx'
import SteamWisps from './components/SteamWisps.jsx'
import VolumetricShafts from './components/VolumetricShafts.jsx'
import AnimeAtmosphere from './components/AnimeAtmosphere.jsx'
import CounterMenu from './components/CounterMenu.jsx'
import CounterRadio from './components/CounterRadio.jsx'
import DarkRainyBedroom from './components/DarkRainyBedroom.jsx'
import RamenEffects from './components/RamenEffects.jsx'

const MENU_PROMPT_WORLD = new THREE.Vector3(
  MENU_REST_POS[0],
  MENU_REST_POS[1] + 0.16,
  MENU_REST_POS[2]
)
const SCRATCH_CAM_FWD = new THREE.Vector3()
const SCRATCH_TO_MENU = new THREE.Vector3()
const SCRATCH_MENU_NDC = new THREE.Vector3()

const SPOT_COLOR_SHOP = new THREE.Color('#FFE2BA')
const SPOT_COLOR_SHELF = new THREE.Color('#FFD9A8')
const KEY_COLOR_OVERHEAD = new THREE.Color('#FFD79E')
const KEY_COLOR_DESK = new THREE.Color('#FFBA6C')
const ACCENT_COLOR_SHOP = new THREE.Color('#FF7838')
const ACCENT_COLOR_BEDSIDE = new THREE.Color('#FFA24E')
const ACCENT_COLOR_DIORAMA = new THREE.Color('#FF9844')
const FILL_COLOR_KITCHEN = new THREE.Color('#FFD294')

function MenuPromptProjector({ menuPromptRef, canInspectMenu, menuOpen, introPhase }) {
  const { camera, size } = useThree()

  useFrame(() => {
    const el = menuPromptRef?.current
    if (!el) return

    if (!canInspectMenu || menuOpen || introPhase !== 'shelf_ready') {
      if (el.style.opacity !== '0') {
        el.style.opacity = '0'
        el.style.pointerEvents = 'none'
        el.style.visibility = 'hidden'
      }
      return
    }

    camera.updateMatrixWorld()
    camera.getWorldDirection(SCRATCH_CAM_FWD)
    SCRATCH_TO_MENU.subVectors(MENU_PROMPT_WORLD, camera.position)

    // Dot-product check BEFORE .project(camera) so behind-camera never wraps
    const dot = SCRATCH_TO_MENU.dot(SCRATCH_CAM_FWD)
    if (dot <= 0.05) {
      if (el.style.opacity !== '0') {
        el.style.opacity = '0'
        el.style.pointerEvents = 'none'
        el.style.visibility = 'hidden'
      }
      return
    }

    SCRATCH_MENU_NDC.copy(MENU_PROMPT_WORLD).project(camera)
    const inView =
      Math.abs(SCRATCH_MENU_NDC.x) <= 0.85 &&
      Math.abs(SCRATCH_MENU_NDC.y) <= 0.85 &&
      SCRATCH_MENU_NDC.z < 1

    if (!inView) {
      if (el.style.opacity !== '0') {
        el.style.opacity = '0'
        el.style.pointerEvents = 'none'
        el.style.visibility = 'hidden'
      }
      return
    }

    const px = (SCRATCH_MENU_NDC.x * 0.5 + 0.5) * size.width
    const py = (-SCRATCH_MENU_NDC.y * 0.5 + 0.5) * size.height

    el.style.visibility = 'visible'
    el.style.opacity = '1'
    el.style.pointerEvents = 'auto'
    el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(12px, -50%)`
  }, 0)

  return null
}

const WARMUP_TEXTURE_KEYS = [
  'map',
  'emissiveMap',
  'roughnessMap',
  'normalMap',
  'bumpMap',
  'aoMap',
  'metalnessMap',
  'alphaMap',
]

const WARMUP_POSES = [
  { pos: [0, 1.45, 2.08], look: [0, 1.44, -1.80], fov: 50, hideIntroWall: true },
  { pos: [0.15, 1.18, -1.55], look: [0.15, 1.15, -2.55], fov: 55, hideIntroWall: true },
  { pos: [-1.22, 1.46, 5.55], look: [0.04, 1.46, -0.35], fov: 44, hideIntroWall: true },
  { pos: [0.18, 1.52, 3.18], look: [0.36, 1.40, 1.50], fov: 52, hideIntroWall: false },
]

function SceneReadyProbe({
  warmupCameraPoseRef,
  onSuspenseMounted,
  onShadersCompiled,
  onFirstFramesRendered,
}) {
  const { gl, scene, camera } = useThree()
  const compiledRef = useRef(false)
  const renderedFramesRef = useRef(0)
  const framesDoneRef = useRef(false)

  const onMountedRef = useRef(onSuspenseMounted)
  const onCompiledRef = useRef(onShadersCompiled)
  const onFramesRef = useRef(onFirstFramesRendered)

  useEffect(() => {
    onMountedRef.current = onSuspenseMounted
    onCompiledRef.current = onShadersCompiled
    onFramesRef.current = onFirstFramesRendered
  }, [onSuspenseMounted, onShadersCompiled, onFirstFramesRendered])

  useEffect(() => {
    let cancelled = false
    onMountedRef.current?.()

    const prewarmScene = async () => {
      try {
        if (typeof gl.compileAsync === 'function') {
          await gl.compileAsync(scene, camera)
        } else {
          gl.compile(scene, camera)
        }
      } catch {
        // Fallback silently; WebGL will compile any remaining shaders on draw
      }
      if (cancelled) return

      // Pre-upload all scene textures & mipmaps before warmup render frames
      if (typeof gl.initTexture === 'function') {
        const uploaded = new Set()
        const uploadMat = (mat) => {
          if (!mat) return
          for (let k = 0; k < WARMUP_TEXTURE_KEYS.length; k += 1) {
            const tex = mat[WARMUP_TEXTURE_KEYS[k]]
            if (tex && tex.isTexture && !uploaded.has(tex)) {
              uploaded.add(tex)
              try {
                gl.initTexture(tex)
              } catch {
                // Ignore incomplete texture fallback
              }
            }
          }
        }
        scene.traverse((obj) => {
          if (!obj.isMesh || !obj.material) return
          if (Array.isArray(obj.material)) {
            for (let i = 0; i < obj.material.length; i += 1) {
              uploadMat(obj.material[i])
            }
          } else {
            uploadMat(obj.material)
          }
        })
      }

      if (warmupCameraPoseRef) {
        warmupCameraPoseRef.current = WARMUP_POSES[0]
      }
      compiledRef.current = true
      onCompiledRef.current?.()
    }

    prewarmScene()

    return () => {
      cancelled = true
      if (warmupCameraPoseRef) {
        warmupCameraPoseRef.current = null
      }
    }
  }, [gl, scene, camera, warmupCameraPoseRef])

  useFrame(() => {
    if (!compiledRef.current || framesDoneRef.current) return
    renderedFramesRef.current += 1
    const idx = renderedFramesRef.current
    if (warmupCameraPoseRef) {
      warmupCameraPoseRef.current = idx < WARMUP_POSES.length ? WARMUP_POSES[idx] : null
    }
    // Wait until all WARMUP_POSES plus 1 restored SEATED_POS frame have flushed
    if (idx >= WARMUP_POSES.length + 1) {
      framesDoneRef.current = true
      onFramesRef.current?.()
    }
  })

  return null
}

export default memo(function RamenScene({
  targetProgressRef,
  currentProgressRef,
  headLookTargetRef,
  headLookKeysRef,
  framing,
  quality,
  scrollProgress = 0,
  menuOpen,
  menuPhase,
  canInspectMenu,
  canInteractRadio = false,
  reducedMotion,
  pointerParallaxRef,
  radioPlaying = false,
  trackIndex = 0,
  introPhase = 'shelf_ready',
  introResetNonce = 0,
  sceneReady = false,
  menuPromptRef,
  onOpenMenu,
  onToggleMenu,
  onCloseMenu,
  onMenuLiftComplete,
  onMenuReturnComplete,
  onFlipbookProgress,
  onProgressSnapshot,
  onPassNoren,
  onToggleRadio,
  onNextTrack,
  onMenuHoverChange,
  onRadioHoverChange,
  onChefEvent,
  onChefStirringChange,
  onCompanionSfx,
  onEyelidClosure,
  onIntroPhaseChange,
  onIntroFootstep,
  onIntroLaptopClose,
  onTextureProgress,
  onBaseReady,
  onSuspenseMounted,
  onShadersCompiled,
  onFirstFramesRendered,
}) {
  const { gl, scene } = useThree()
  const [textures, setTextures] = useState(null)

  const chefStirringRef = useRef(true)
  const lastReportedStirringRef = useRef(null)
  const bedroomLightScaleRef = useRef(1)
  const bedroomWrapperRef = useRef(null)
  const introWallGroupRef = useRef(null)
  const exteriorWrapperRef = useRef(null)
  const interiorWrapperRef = useRef(null)
  const laptopCloseProgressRef = useRef(0)
  const laptopLookoutRef = useRef(false)
  const bedroomVisibleRef = useRef(true)
  const introOnlyVisibleRef = useRef(true)
  const exteriorVisibleRef = useRef(true)
  const interiorVisibleRef = useRef(true)
  const reflectorActiveRef = useRef(false)
  const shadersCompiledRef = useRef(false)
  const warmupCameraPoseRef = useRef(null)
  const approachingShopRef = useRef(false)
  const shrinkPastHalfRef = useRef(false)
  const lastLightPoseRef = useRef('')

  const hemiLightRef = useRef(null)
  const dirLightRef = useRef(null)
  const spotLightRef = useRef(null)
  const keyPointLightRef = useRef(null)
  const accentPointLightRef = useRef(null)
  const fillPointLightRef = useRef(null)

  const onTextureProgressRef = useRef(onTextureProgress)
  const onBaseReadyRef = useRef(onBaseReady)
  const onChefStirringRef = useRef(onChefStirringChange)

  useEffect(() => {
    onTextureProgressRef.current = onTextureProgress
    onBaseReadyRef.current = onBaseReady
    onChefStirringRef.current = onChefStirringChange
  }, [onTextureProgress, onBaseReady, onChefStirringChange])

  const spotTarget = useMemo(() => {
    const obj = new THREE.Object3D()
    obj.position.set(0.14, 0.88, -2.32)
    obj.updateMatrixWorld()
    return obj
  }, [])

  const snapLightsToShelfReady = useCallback(() => {
    if (hemiLightRef.current) hemiLightRef.current.intensity = 0.72
    if (dirLightRef.current) dirLightRef.current.intensity = 0.95

    spotTarget.position.set(0.14, 0.88, -2.32)
    spotTarget.updateMatrixWorld()

    if (spotLightRef.current) {
      spotLightRef.current.position.set(-0.5, 2.48, -0.88)
      spotLightRef.current.color.copy(SPOT_COLOR_SHOP)
      spotLightRef.current.intensity = 15
      spotLightRef.current.distance = 10
      spotLightRef.current.decay = 2
    }
    if (keyPointLightRef.current) {
      keyPointLightRef.current.position.set(-0.38, 3.24, 0.92)
      keyPointLightRef.current.color.copy(KEY_COLOR_OVERHEAD)
      keyPointLightRef.current.intensity = 9.0
      keyPointLightRef.current.distance = 5.2
      keyPointLightRef.current.decay = 2
    }
    if (accentPointLightRef.current) {
      accentPointLightRef.current.position.set(-0.08, 1.66, -2.05)
      accentPointLightRef.current.color.copy(ACCENT_COLOR_SHOP)
      accentPointLightRef.current.intensity = 4.2
      accentPointLightRef.current.distance = 5.5
      accentPointLightRef.current.decay = 2
    }
    if (fillPointLightRef.current) {
      fillPointLightRef.current.position.set(0.88, 1.66, -2.52)
      fillPointLightRef.current.color.copy(FILL_COLOR_KITCHEN)
      fillPointLightRef.current.intensity = 3.6
      fillPointLightRef.current.distance = 4.5
      fillPointLightRef.current.decay = 2
    }
    scene.environmentIntensity = 0.38
    lastLightPoseRef.current = 'shop_exterior'
  }, [scene, spotTarget])

  useEffect(() => {
    if (
      introPhase === 'loading' ||
      introPhase === 'intro_blink' ||
      introPhase === 'intro_seated' ||
      introPhase === 'intro_lid_close'
    ) {
      approachingShopRef.current = false
      shrinkPastHalfRef.current = false
      introOnlyVisibleRef.current = true
      if (sceneReady) {
        exteriorVisibleRef.current = false
        interiorVisibleRef.current = false
        bedroomVisibleRef.current = true
        if (exteriorWrapperRef.current) exteriorWrapperRef.current.visible = false
        if (interiorWrapperRef.current) interiorWrapperRef.current.visible = false
        if (bedroomWrapperRef.current) bedroomWrapperRef.current.visible = true
      }
      if (introWallGroupRef.current) introWallGroupRef.current.visible = true
    } else if (introPhase === 'intro_walk' || introPhase === 'intro_gaze') {
      approachingShopRef.current = true
      shrinkPastHalfRef.current = false
      introOnlyVisibleRef.current = true
      if (introWallGroupRef.current) introWallGroupRef.current.visible = true
    } else if (introPhase === 'shelf_ready') {
      approachingShopRef.current = true
      shrinkPastHalfRef.current = true
      introOnlyVisibleRef.current = false
      exteriorVisibleRef.current = true
      interiorVisibleRef.current = true
      const showBedroom = (currentProgressRef?.current ?? 0) >= 0.42 || scrollProgress >= 0.42
      bedroomVisibleRef.current = showBedroom
      if (exteriorWrapperRef.current) exteriorWrapperRef.current.visible = true
      if (interiorWrapperRef.current) interiorWrapperRef.current.visible = true
      if (bedroomWrapperRef.current) bedroomWrapperRef.current.visible = showBedroom
      if (introWallGroupRef.current) introWallGroupRef.current.visible = false
      if ((currentProgressRef?.current ?? 0) < 0.42) {
        snapLightsToShelfReady()
      }
    }
  }, [introPhase, introResetNonce, sceneReady, currentProgressRef, scrollProgress, snapLightsToShelfReady])

  const handleApproachingRamenShop = useCallback(() => {
    approachingShopRef.current = true
  }, [])

  const handleShrinkHalfway = useCallback(() => {
    shrinkPastHalfRef.current = true
    approachingShopRef.current = true
    exteriorVisibleRef.current = true
    interiorVisibleRef.current = true
    bedroomVisibleRef.current = false
    introOnlyVisibleRef.current = false
    reflectorActiveRef.current = true
    if (exteriorWrapperRef.current) exteriorWrapperRef.current.visible = true
    if (interiorWrapperRef.current) interiorWrapperRef.current.visible = true
    if (bedroomWrapperRef.current) bedroomWrapperRef.current.visible = false
    if (introWallGroupRef.current) introWallGroupRef.current.visible = false
    snapLightsToShelfReady()
  }, [snapLightsToShelfReady])

  const handleShadersCompiledInternal = useCallback(() => {
    shadersCompiledRef.current = true
    onShadersCompiled?.()
  }, [onShadersCompiled])

  const inActiveIntro =
    introPhase !== 'shelf_ready' && introPhase !== 'loading' && !shrinkPastHalfRef.current

  const bedroomVisible =
    !sceneReady || introPhase !== 'shelf_ready' || scrollProgress >= 0.42
  const introWallVisible = !sceneReady || introPhase !== 'shelf_ready'
  const exteriorVisible = !sceneReady || !inActiveIntro
  const interiorVisible = !sceneReady || !inActiveIntro

  const maxAnisotropy = useMemo(
    () => Math.min(16, gl.capabilities.getMaxAnisotropy()),
    [gl]
  )

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    let envRT = null
    let createdTextures = null
    let rafId = 0
    let timeoutId = 0

    const prevEnv = scene.environment
    const prevIntensity = scene.environmentIntensity

    const initSceneBase = async () => {
      // Yield one frame/tick on mount so RamenLoadingScreen paints 0%
      await new Promise((resolve) => {
        let settled = false
        const done = () => {
          if (settled) return
          settled = true
          resolve()
        }
        if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
          rafId = window.requestAnimationFrame(() => {
            timeoutId = window.setTimeout(done, 0)
          })
          // Fallback in case rAF is throttled in background tabs
          window.setTimeout(done, 32)
        } else {
          timeoutId = setTimeout(done, 0)
        }
      })
      if (cancelled) return

      const pmrem = new THREE.PMREMGenerator(gl)
      const room = new RoomEnvironment()
      envRT = pmrem.fromScene(room, 0.04)
      room.dispose()
      pmrem.dispose()

      if (cancelled) {
        envRT.dispose()
        envRT = null
        return
      }

      scene.environment = envRT.texture
      scene.environmentIntensity = 0.38

      const nextTextures = await createRamenTexturesAsync(maxAnisotropy, {
        signal: controller.signal,
        onProgress: (fraction) => {
          if (!cancelled) {
            const clamped = Math.max(0, Math.min(1, Number(fraction) || 0))
            onTextureProgressRef.current?.(clamped * 25)
          }
        },
      })

      if (cancelled || !nextTextures) {
        nextTextures?.dispose?.()
        return
      }

      createdTextures = nextTextures
      setTextures(nextTextures)
      onBaseReadyRef.current?.()
    }

    initSceneBase().catch((err) => {
      if (!cancelled) {
        console.error('[ramen] initSceneBase failed:', err)
      }
    })

    return () => {
      cancelled = true
      controller.abort()
      if (rafId) window.cancelAnimationFrame(rafId)
      if (timeoutId) window.clearTimeout(timeoutId)
      scene.environment = prevEnv
      scene.environmentIntensity = prevIntensity
      envRT?.dispose()
      createdTextures?.dispose?.()
      setTextures(null)
    }
  }, [gl, scene, maxAnisotropy])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)

    const currentStir = Boolean(chefStirringRef.current)
    if (lastReportedStirringRef.current !== currentStir) {
      lastReportedStirringRef.current = currentStir
      onChefStirringRef.current?.(currentStir)
    }

    const t = currentProgressRef?.current ?? 0
    const insidePastThreshold = t >= 0.42
    const shrinkHalf = shrinkPastHalfRef.current

    const inIntroBedroom =
      introPhase === 'loading' ||
      introPhase === 'intro_blink' ||
      introPhase === 'intro_seated' ||
      introPhase === 'intro_lid_close' ||
      introPhase === 'intro_walk' ||
      introPhase === 'intro_gaze' ||
      (introPhase === 'intro_shrink' && !shrinkHalf)

    // Hard-cull full-scale Ramen Shop exterior, interior & planar floor mirror throughout Beats 1–6a
    const inStrictBedroomOnly =
      sceneReady &&
      (introPhase === 'intro_blink' ||
        introPhase === 'intro_seated' ||
        introPhase === 'intro_lid_close')

    const hideWarmupIntroWall =
      !sceneReady && Boolean(warmupCameraPoseRef.current?.hideIntroWall)
    const bedroomActiveNow = !sceneReady || inIntroBedroom || insidePastThreshold || scrollProgress >= 0.42
    const introOnlyActiveNow = (!sceneReady && !hideWarmupIntroWall) || (sceneReady && inIntroBedroom)
    const shopActiveNow = !sceneReady || !inIntroBedroom

    bedroomVisibleRef.current = bedroomActiveNow
    introOnlyVisibleRef.current = introOnlyActiveNow
    exteriorVisibleRef.current = shopActiveNow
    interiorVisibleRef.current = shopActiveNow

    // Pre-warm BlurPass & FBO during loader after gl.compileAsync finishes; gate to shelf_ready floor view thereafter
    state.camera.getWorldDirection(SCRATCH_CAM_FWD)
    const lookingOutToBedroom = insidePastThreshold && SCRATCH_CAM_FWD.z >= 0.42
    reflectorActiveRef.current =
      (!sceneReady && shadersCompiledRef.current) ||
      (sceneReady && introPhase === 'shelf_ready' && !lookingOutToBedroom)

    if (bedroomWrapperRef.current) {
      bedroomWrapperRef.current.visible = bedroomActiveNow
    }
    if (introWallGroupRef.current) {
      introWallGroupRef.current.visible = introOnlyActiveNow
    }
    if (exteriorWrapperRef.current) {
      exteriorWrapperRef.current.visible = shopActiveNow
    }
    if (interiorWrapperRef.current) {
      interiorWrapperRef.current.visible = shopActiveNow
    }

    // Strictly 6 persistent scene lights (never toggled visible=false -> zero shader recompilation)
    const deskLightScale = bedroomLightScaleRef.current
    const lightBlend = 1 - Math.exp(-10 * dt)

    let pose = 'shop_exterior'
    let targetHemi = 0.72
    let targetDir = 0.95
    let targetEnv = 0.38
    let targetSpot = 15
    let targetKey = 9.0
    let targetAccent = 4.2
    let targetFill = 3.6

    if (!sceneReady) {
      pose = 'prewarm'
    } else if (inStrictBedroomOnly) {
      pose = 'bedroom_desk'
      targetHemi = 0.44
      targetDir = 0.38
      targetEnv = 0.14
      targetSpot = 0
      targetKey = 8.4 * deskLightScale
      targetAccent = 3.8 * deskLightScale
      targetFill = 0
    } else if (inIntroBedroom) {
      pose = 'bedroom_shelf'
      targetHemi = 0.50
      targetDir = 0.44
      targetEnv = 0.18
      targetSpot = 2.8 * deskLightScale
      targetKey = 8.4 * deskLightScale
      targetAccent = 1.35 * deskLightScale
      targetFill = 0
    } else if (insidePastThreshold) {
      pose = 'shop_lookout'
      targetHemi = 0.72
      targetDir = 0.85
      targetEnv = 0.36
      targetSpot = 15
      targetKey = 7.8
      targetAccent = 4.2
      targetFill = 3.6
    }

    const poseChanged = lastLightPoseRef.current !== pose
    if (poseChanged) {
      lastLightPoseRef.current = pose
      if (pose === 'prewarm' || pose === 'shop_exterior') {
        spotTarget.position.set(0.14, 0.88, -2.32)
        spotTarget.updateMatrixWorld()
        if (spotLightRef.current) {
          spotLightRef.current.position.set(-0.5, 2.48, -0.88)
          spotLightRef.current.color.copy(SPOT_COLOR_SHOP)
          spotLightRef.current.distance = 10
          spotLightRef.current.decay = 2
        }
        if (keyPointLightRef.current) {
          keyPointLightRef.current.position.set(-0.38, 3.24, 0.92)
          keyPointLightRef.current.color.copy(KEY_COLOR_OVERHEAD)
          keyPointLightRef.current.distance = 5.2
          keyPointLightRef.current.decay = 2
        }
        if (accentPointLightRef.current) {
          accentPointLightRef.current.position.set(-0.08, 1.66, -2.05)
          accentPointLightRef.current.color.copy(ACCENT_COLOR_SHOP)
          accentPointLightRef.current.distance = 5.5
          accentPointLightRef.current.decay = 2
        }
        if (fillPointLightRef.current) {
          fillPointLightRef.current.position.set(0.88, 1.66, -2.52)
          fillPointLightRef.current.color.copy(FILL_COLOR_KITCHEN)
          fillPointLightRef.current.distance = 4.5
          fillPointLightRef.current.decay = 2
        }
      } else if (pose === 'bedroom_desk') {
        spotTarget.position.set(0.36, 1.40, 1.50)
        spotTarget.updateMatrixWorld()
        if (spotLightRef.current) {
          spotLightRef.current.position.set(0.36, 2.55, 2.55)
          spotLightRef.current.color.copy(SPOT_COLOR_SHELF)
          spotLightRef.current.distance = 5.5
          spotLightRef.current.decay = 2
        }
        if (keyPointLightRef.current) {
          keyPointLightRef.current.position.set(-1.82, 1.24, 5.18)
          keyPointLightRef.current.color.copy(KEY_COLOR_DESK)
          keyPointLightRef.current.distance = 9.0
          keyPointLightRef.current.decay = 1.7
        }
        if (accentPointLightRef.current) {
          accentPointLightRef.current.position.set(1.52, 0.98, 5.82)
          accentPointLightRef.current.color.copy(ACCENT_COLOR_BEDSIDE)
          accentPointLightRef.current.distance = 6.2
          accentPointLightRef.current.decay = 1.8
        }
        if (fillPointLightRef.current) {
          fillPointLightRef.current.distance = 4.5
          fillPointLightRef.current.decay = 2
        }
      } else if (pose === 'bedroom_shelf') {
        spotTarget.position.set(0.36, 1.40, 1.50)
        spotTarget.updateMatrixWorld()
        if (spotLightRef.current) {
          spotLightRef.current.position.set(0.36, 2.55, 2.55)
          spotLightRef.current.color.copy(SPOT_COLOR_SHELF)
          spotLightRef.current.distance = 5.5
          spotLightRef.current.decay = 2
        }
        if (keyPointLightRef.current) {
          keyPointLightRef.current.position.set(-1.82, 1.24, 5.18)
          keyPointLightRef.current.color.copy(KEY_COLOR_DESK)
          keyPointLightRef.current.distance = 9.0
          keyPointLightRef.current.decay = 1.7
        }
        if (accentPointLightRef.current) {
          accentPointLightRef.current.position.set(0.36, 1.54, 1.98)
          accentPointLightRef.current.color.copy(ACCENT_COLOR_DIORAMA)
          accentPointLightRef.current.distance = 2.4
          accentPointLightRef.current.decay = 2.0
        }
        if (fillPointLightRef.current) {
          fillPointLightRef.current.distance = 4.5
          fillPointLightRef.current.decay = 2
        }
      } else if (pose === 'shop_lookout') {
        spotTarget.position.set(0.14, 0.88, -2.32)
        spotTarget.updateMatrixWorld()
        if (spotLightRef.current) {
          spotLightRef.current.position.set(-0.5, 2.48, -0.88)
          spotLightRef.current.color.copy(SPOT_COLOR_SHOP)
          spotLightRef.current.distance = 10
          spotLightRef.current.decay = 2
        }
        if (keyPointLightRef.current) {
          keyPointLightRef.current.position.set(-1.82, 1.24, 5.18)
          keyPointLightRef.current.color.copy(KEY_COLOR_DESK)
          keyPointLightRef.current.distance = 9.0
          keyPointLightRef.current.decay = 1.7
        }
        if (accentPointLightRef.current) {
          accentPointLightRef.current.position.set(-0.08, 1.66, -2.05)
          accentPointLightRef.current.color.copy(ACCENT_COLOR_SHOP)
          accentPointLightRef.current.distance = 5.5
          accentPointLightRef.current.decay = 2
        }
        if (fillPointLightRef.current) {
          fillPointLightRef.current.position.set(0.88, 1.66, -2.52)
          fillPointLightRef.current.color.copy(FILL_COLOR_KITCHEN)
          fillPointLightRef.current.distance = 4.5
          fillPointLightRef.current.decay = 2
        }
      }
    }

    const updateIntensity = (ref, target, snap = false) => {
      const l = ref.current
      if (!l) return
      l.visible = true
      if (snap || target <= 0.001) {
        l.intensity = target
      } else {
        l.intensity += (target - l.intensity) * lightBlend
      }
    }

    updateIntensity(hemiLightRef, targetHemi, poseChanged)
    updateIntensity(dirLightRef, targetDir, poseChanged)
    updateIntensity(spotLightRef, targetSpot, poseChanged)
    updateIntensity(keyPointLightRef, targetKey, poseChanged)
    updateIntensity(accentPointLightRef, targetAccent, poseChanged)
    updateIntensity(fillPointLightRef, targetFill, poseChanged)

    if (poseChanged) {
      scene.environmentIntensity = targetEnv
    } else {
      scene.environmentIntensity += (targetEnv - scene.environmentIntensity) * lightBlend
    }
  })

  return (
    <>
      <color attach="background" args={['#090B16']} />
      <fogExp2 attach="fog" args={['#0B0D18', 0.011]} />

      {/* 1. Midnight-indigo sky / warm cedar floor bounce */}
      <hemisphereLight ref={hemiLightRef} args={['#7890BA', '#382218', 0.72]} />

      {/* 2. Cool moonlit rim light for anime three-point depth */}
      <directionalLight
        ref={dirLightRef}
        position={[-2.2, 3.8, 3.4]}
        color="#8CB8FF"
        intensity={0.95}
        castShadow={false}
      />

      {/* 3. Single shadow-casting SpotLight (ramen entrance nook or intro shelf fill) */}
      <primitive object={spotTarget} />
      <spotLight
        ref={spotLightRef}
        position={[-0.5, 2.48, -0.88]}
        target={spotTarget}
        color="#FFE2BA"
        intensity={15}
        distance={10}
        decay={2}
        angle={0.78}
        penumbra={0.72}
        castShadow
        shadow-mapSize={[512, 512]}
        shadow-camera-near={0.6}
        shadow-camera-far={7.5}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-focus={0.85}
      />

      {/* 4. Key PointLight (overhead shop lamp / bedroom desk lamp) */}
      <pointLight
        ref={keyPointLightRef}
        position={[-0.38, 3.24, 0.92]}
        color="#FFD79E"
        intensity={9.0}
        distance={5.2}
        decay={2}
        castShadow={false}
      />

      {/* 5. Accent PointLight (interior counter / bedside lamp / toy ramen diorama glow) */}
      <pointLight
        ref={accentPointLightRef}
        position={[-0.08, 1.66, -2.05]}
        color="#FF7838"
        intensity={4.2}
        distance={5.5}
        decay={2}
        castShadow={false}
      />

      {/* 6. Fill PointLight (kitchen hood warm fill) */}
      <pointLight
        ref={fillPointLightRef}
        position={[0.88, 1.66, -2.52]}
        color="#FFD294"
        intensity={3.6}
        distance={4.5}
        decay={2}
        castShadow={false}
      />

      <CameraRig
        targetProgressRef={targetProgressRef}
        currentProgressRef={currentProgressRef}
        headLookTargetRef={headLookTargetRef}
        headLookKeysRef={headLookKeysRef}
        framing={framing}
        menuOpen={menuOpen}
        reducedMotion={reducedMotion}
        pointerParallaxRef={pointerParallaxRef}
        introPhase={introPhase}
        introResetNonce={introResetNonce}
        bedroomLightScaleRef={bedroomLightScaleRef}
        bedroomWrapperRef={bedroomWrapperRef}
        introWallGroupRef={introWallGroupRef}
        warmupCameraPoseRef={warmupCameraPoseRef}
        laptopCloseProgressRef={laptopCloseProgressRef}
        laptopLookoutRef={laptopLookoutRef}
        onProgressSnapshot={onProgressSnapshot}
        onPassNoren={onPassNoren}
        onEyelidClosure={onEyelidClosure}
        onIntroPhaseChange={onIntroPhaseChange}
        onIntroFootstep={onIntroFootstep}
        onIntroLaptopClose={onIntroLaptopClose}
        onApproachingRamenShop={handleApproachingRamenShop}
        onShrinkHalfway={handleShrinkHalfway}
      />

      <MenuPromptProjector
        menuPromptRef={menuPromptRef}
        canInspectMenu={canInspectMenu}
        menuOpen={menuOpen}
        introPhase={introPhase}
      />

      {textures !== null && (
        <Suspense fallback={null}>
          <group ref={exteriorWrapperRef} name="ExteriorRamenWrapper">
            <BookNookExterior
              textures={textures}
              reducedMotion={reducedMotion}
              exteriorActiveRef={exteriorVisibleRef}
            />
            <ToriiGate textures={textures} />
            <FlankingBooks textures={textures} />
            <AnimeAtmosphere
              reducedMotion={reducedMotion}
              quality={quality}
              exteriorActiveRef={exteriorVisibleRef}
            />
            <KomainuStatues textures={textures} />
          </group>

          <group ref={bedroomWrapperRef} name="DarkRainyBedroomWrapper">
            <DarkRainyBedroom
              textures={textures}
              visible={bedroomVisible}
              introWallVisible={introWallVisible}
              introWallGroupRef={introWallGroupRef}
              reducedMotion={reducedMotion}
              quality={quality}
              lightScaleRef={bedroomLightScaleRef}
              laptopCloseProgressRef={laptopCloseProgressRef}
              laptopLookoutRef={laptopLookoutRef}
            />
          </group>

          <group ref={interiorWrapperRef} name="InteriorRamenWrapper">
            <RamenInterior
              textures={textures}
              reducedMotion={reducedMotion}
              quality={quality}
              perfDegraded={quality?.perfDegraded}
              interiorActiveRef={interiorVisibleRef}
              reflectorActiveRef={reflectorActiveRef}
            />
            <Companions
              textures={textures}
              reducedMotion={reducedMotion}
              onCompanionSfx={onCompanionSfx}
              interiorActiveRef={interiorVisibleRef}
            />
            <RamenChef
              textures={textures}
              reducedMotion={reducedMotion}
              chefStirringRef={chefStirringRef}
              onChefEvent={onChefEvent}
              interiorActiveRef={interiorVisibleRef}
            />
            <SteamWisps
              textures={textures}
              reducedMotion={reducedMotion}
              quality={quality}
              chefStirringRef={chefStirringRef}
              interiorActiveRef={interiorVisibleRef}
            />
            <VolumetricShafts
              textures={textures}
              reducedMotion={reducedMotion}
              quality={quality}
              interiorActiveRef={interiorVisibleRef}
            />
            <CounterRadio
              textures={textures}
              radioPlaying={radioPlaying}
              trackIndex={trackIndex}
              scrollProgress={scrollProgress}
              canInteract={canInteractRadio && !menuOpen}
              menuOpen={menuOpen}
              reducedMotion={reducedMotion}
              onToggleRadio={onToggleRadio}
              onNextTrack={onNextTrack}
              onHoverChange={onRadioHoverChange}
            />
            <CounterMenu
              textures={textures}
              menuOpen={menuOpen}
              menuPhase={menuPhase}
              canInspectMenu={canInspectMenu}
              onOpenMenu={onOpenMenu}
              onToggleMenu={onToggleMenu}
              onCloseMenu={onCloseMenu}
              onMenuLiftComplete={onMenuLiftComplete}
              onMenuReturnComplete={onMenuReturnComplete}
              onFlipbookProgress={onFlipbookProgress}
              onHoverChange={onMenuHoverChange}
              reducedMotion={reducedMotion}
            />
          </group>

          <SceneReadyProbe
            warmupCameraPoseRef={warmupCameraPoseRef}
            onSuspenseMounted={onSuspenseMounted}
            onShadersCompiled={handleShadersCompiledInternal}
            onFirstFramesRendered={onFirstFramesRendered}
          />
        </Suspense>
      )}

      <ViewConeCuller
        sceneReady={sceneReady}
        bedroomVisible={bedroomVisible}
        interiorVisible={interiorVisible}
        exteriorVisible={exteriorVisible}
        bedroomVisibleRef={bedroomVisibleRef}
        interiorVisibleRef={interiorVisibleRef}
        exteriorVisibleRef={exteriorVisibleRef}
        introPhase={introPhase}
      />
      <RamenEffects quality={quality} />
    </>
  )
})
