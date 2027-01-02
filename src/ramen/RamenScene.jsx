import { Suspense, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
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
import WallPainting from './components/WallPainting.jsx'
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

const HEMI_SKY_BEDROOM = new THREE.Color('#28385c')
const HEMI_GND_BEDROOM = new THREE.Color('#140c08')
const HEMI_SKY_SHOP_EXT = new THREE.Color('#384e7c')
const HEMI_GND_SHOP_EXT = new THREE.Color('#6b3a18')
const HEMI_SKY_SHOP_INT = new THREE.Color('#3a4c74')
const HEMI_GND_SHOP_INT = new THREE.Color('#70401c')
const DIR_COLOR_BEDROOM = new THREE.Color('#6888c8')
const DIR_COLOR_SHOP = new THREE.Color('#7294d4')
const SPOT_COLOR_SHOP_WARM = new THREE.Color('#FFE0B4')
const SPOT_COLOR_SHELF = new THREE.Color('#FFD9A8')
const KEY_COLOR_OVERHEAD = new THREE.Color('#FFB864')
const KEY_COLOR_REAR_SHOP = new THREE.Color('#FFAE58')
const KEY_COLOR_DESK = new THREE.Color('#FFAF58')
const ACCENT_COLOR_SHOP_WARM = new THREE.Color('#FF9B42')
const ACCENT_COLOR_BEDSIDE = new THREE.Color('#FF9844')
const ACCENT_COLOR_DIORAMA = new THREE.Color('#FF9442')
const FILL_COLOR_KITCHEN = new THREE.Color('#FFD088')
const FILL_COLOR_LAPTOP = new THREE.Color('#4EB8FF')

const SPOT_TARGET_SHOP_INT = new THREE.Vector3(0.06, 0.84, -2.10)
const SPOT_TARGET_SHOP_LOOKOUT = new THREE.Vector3(0.35, 1.22, -2.42)
const FILL_POS_SHOP_INT = new THREE.Vector3(0.36, 1.78, -2.42)
const FILL_POS_SHOP_LOOKOUT = new THREE.Vector3(0.18, 1.78, -2.35)

function MenuPromptProjector({ menuPromptRef, canInspectMenu, menuOpen, paintingActive, introPhase }) {
  const { camera, size } = useThree()
  const promptSizeRef = useRef({ width: 205, height: 34 })
  const padRef = useRef({ top: 14, right: 14, bottom: 15, left: 14 })

  useLayoutEffect(() => {
    const el = menuPromptRef?.current
    if (!el) return
    const measure = () => {
      const w = el.offsetWidth
      const h = el.offsetHeight
      if (w > 0 && h > 0) {
        promptSizeRef.current.width = w
        promptSizeRef.current.height = h
      }
      const parent = el.parentElement
      if (parent) {
        const cs = window.getComputedStyle(parent)
        padRef.current.top = parseFloat(cs.paddingTop) || 0
        padRef.current.right = parseFloat(cs.paddingRight) || 0
        padRef.current.bottom = parseFloat(cs.paddingBottom) || 0
        padRef.current.left = parseFloat(cs.paddingLeft) || 0
      }
    }
    measure()
    let ro = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure)
      ro.observe(el)
      if (el.parentElement) ro.observe(el.parentElement)
    }
    window.addEventListener('resize', measure)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [menuPromptRef, canInspectMenu, menuOpen, paintingActive, introPhase])

  useFrame(() => {
    const el = menuPromptRef?.current
    if (!el) return

    if (!canInspectMenu || menuOpen || paintingActive || introPhase !== 'shelf_ready') {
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

    const pw = promptSizeRef.current.width
    const ph = promptSizeRef.current.height
    const pad = padRef.current
    const isLandscapeMobile = size.width > size.height && size.height <= 500
    const isCompactMobile = size.width <= 520

    const edgeLeft = Math.max(8, pad.left)
    const edgeRight = Math.max(8, pad.right)
    const topHudReserve = pad.top + (isLandscapeMobile ? 54 : isCompactMobile ? 62 : 78)
    const bottomHudReserve =
      pad.bottom + (isLandscapeMobile ? 66 : isCompactMobile ? 108 : size.width <= 1020 ? 114 : 78)

    let leftX = px + 12
    if (leftX + pw > size.width - edgeRight) {
      leftX = px - 12 - pw
    }
    const maxLeft = Math.max(edgeLeft, size.width - edgeRight - pw)
    leftX = THREE.MathUtils.clamp(leftX, edgeLeft, maxLeft)

    const minTop = topHudReserve
    const maxTop = Math.max(minTop, size.height - bottomHudReserve - ph)
    const topY = THREE.MathUtils.clamp(py - ph * 0.5, minTop, maxTop)

    el.style.visibility = 'visible'
    el.style.opacity = '1'
    el.style.pointerEvents = 'auto'
    el.style.transform = `translate3d(${leftX.toFixed(1)}px, ${topY.toFixed(1)}px, 0)`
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
  paintingPhase = 'closed',
  paintingActive = false,
  canInspectMenu,
  canInspectObjects,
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
  onOpenMenuSection,
  onToggleMenu,
  onCloseMenu,
  onMenuLiftComplete,
  onMenuReturnComplete,
  onFlipbookProgress,
  onOpenPainting,
  onClosePainting,
  onPaintingLiftComplete,
  onPaintingReturnComplete,
  onPaintingHoverChange,
  onProgressSnapshot,
  onPassNoren,
  onToggleRadio,
  onNextTrack,
  onMenuHoverChange,
  onRadioHoverChange,
  onInspectTooltip,
  onInspectHoverChange,
  onBowlInspectSfx,
  onDarumaSfx,
  onChefEvent,
  onChefStirringChange,
  onCompanionSfx,
  onEyelidClosure,
  onIntroPhaseChange,
  onIntroFootstep,
  onIntroLaptopClose,
  onDreamTransitionStage,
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
  const fastPanningRef = useRef(false)
  const steamBurstRef = useRef(null)
  const shadersCompiledRef = useRef(false)
  const warmupCameraPoseRef = useRef(null)
  const approachingShopRef = useRef(false)
  const shrinkPrewarmRef = useRef(false)
  const shrinkPastHalfRef = useRef(false)
  const shrinkReflectorReadyRef = useRef(false)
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
    obj.position.set(0.06, 0.84, -2.10)
    obj.updateMatrixWorld()
    return obj
  }, [])

  const snapLightsToShelfReady = useCallback(() => {
    if (hemiLightRef.current) {
      hemiLightRef.current.color.copy(HEMI_SKY_SHOP_EXT)
      hemiLightRef.current.groundColor.copy(HEMI_GND_SHOP_EXT)
      hemiLightRef.current.intensity = 0.34
    }
    if (dirLightRef.current) {
      dirLightRef.current.position.set(-2.2, 3.8, 3.4)
      dirLightRef.current.color.copy(DIR_COLOR_SHOP)
      dirLightRef.current.intensity = 0.24
    }

    spotTarget.position.set(0.06, 0.84, -2.10)
    spotTarget.updateMatrixWorld()

    if (spotLightRef.current) {
      spotLightRef.current.position.set(-0.42, 2.48, -0.78)
      spotLightRef.current.color.copy(SPOT_COLOR_SHOP_WARM)
      spotLightRef.current.intensity = 18.0
      spotLightRef.current.distance = 11
      spotLightRef.current.angle = 0.88
      spotLightRef.current.penumbra = 0.80
      spotLightRef.current.decay = 1.8
    }
    if (keyPointLightRef.current) {
      keyPointLightRef.current.position.set(-0.32, 3.05, 0.92)
      keyPointLightRef.current.color.copy(KEY_COLOR_OVERHEAD)
      keyPointLightRef.current.intensity = 24.0
      keyPointLightRef.current.distance = 11.5
      keyPointLightRef.current.decay = 1.65
    }
    if (accentPointLightRef.current) {
      accentPointLightRef.current.position.set(-0.14, 1.58, -1.35)
      accentPointLightRef.current.color.copy(ACCENT_COLOR_SHOP_WARM)
      accentPointLightRef.current.intensity = 11.5
      accentPointLightRef.current.distance = 6.5
      accentPointLightRef.current.decay = 1.75
    }
    if (fillPointLightRef.current) {
      fillPointLightRef.current.position.set(0.65, 1.74, -2.62)
      fillPointLightRef.current.color.copy(FILL_COLOR_KITCHEN)
      fillPointLightRef.current.intensity = 6.5
      fillPointLightRef.current.distance = 5.5
      fillPointLightRef.current.decay = 2.0
    }
    scene.environmentIntensity = 0.17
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
      shrinkPrewarmRef.current = false
      shrinkPastHalfRef.current = false
      shrinkReflectorReadyRef.current = false
      fastPanningRef.current = false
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
      shrinkPrewarmRef.current = false
      shrinkPastHalfRef.current = false
      shrinkReflectorReadyRef.current = false
      fastPanningRef.current = false
      introOnlyVisibleRef.current = true
      if (introWallGroupRef.current) introWallGroupRef.current.visible = true
    } else if (introPhase === 'intro_shrink') {
      approachingShopRef.current = true
      shrinkPrewarmRef.current = false
      shrinkPastHalfRef.current = false
      shrinkReflectorReadyRef.current = false
      fastPanningRef.current = false
      introOnlyVisibleRef.current = true
    } else if (introPhase === 'shelf_ready') {
      approachingShopRef.current = true
      shrinkPrewarmRef.current = true
      shrinkPastHalfRef.current = true
      shrinkReflectorReadyRef.current = true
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

  const handleApproachingShopPrewarm = useCallback(() => {
    shrinkPrewarmRef.current = true
    approachingShopRef.current = true
    exteriorVisibleRef.current = true
    interiorVisibleRef.current = true
    reflectorActiveRef.current = false
    if (exteriorWrapperRef.current) exteriorWrapperRef.current.visible = true
    if (interiorWrapperRef.current) interiorWrapperRef.current.visible = true
    snapLightsToShelfReady()
  }, [snapLightsToShelfReady])

  const handleShrinkHalfway = useCallback(() => {
    shrinkPrewarmRef.current = true
    shrinkPastHalfRef.current = true
    approachingShopRef.current = true
    exteriorVisibleRef.current = true
    interiorVisibleRef.current = true
    bedroomVisibleRef.current = false
    introOnlyVisibleRef.current = false
    if (exteriorWrapperRef.current) exteriorWrapperRef.current.visible = true
    if (interiorWrapperRef.current) interiorWrapperRef.current.visible = true
    if (bedroomWrapperRef.current) bedroomWrapperRef.current.visible = false
    if (introWallGroupRef.current) introWallGroupRef.current.visible = false
    snapLightsToShelfReady()
  }, [snapLightsToShelfReady])

  const handleShrinkReflectorReady = useCallback(() => {
    shrinkReflectorReadyRef.current = true
    reflectorActiveRef.current = true
  }, [])

  const handleShadersCompiledInternal = useCallback(() => {
    shadersCompiledRef.current = true
    reflectorActiveRef.current = true
    onShadersCompiled?.()
  }, [onShadersCompiled])

  const inActiveIntro =
    introPhase !== 'shelf_ready' && introPhase !== 'loading' && !shrinkPastHalfRef.current

  const bedroomVisible =
    !sceneReady || introPhase !== 'shelf_ready' || scrollProgress >= 0.42
  const introWallVisible = !sceneReady || introPhase !== 'shelf_ready'
  const exteriorVisible = !sceneReady || !inActiveIntro
  const interiorVisible = !sceneReady || !inActiveIntro

  const maxAnisotropy = useMemo(() => {
    const coarseOrNarrow =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)')?.matches ||
        Math.min(window.innerWidth || 1440, window.innerHeight || 900) <= 500)
    const cap = coarseOrNarrow ? 4 : 16
    return Math.min(cap, gl.capabilities.getMaxAnisotropy())
  }, [gl])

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
      scene.environmentIntensity = 0.17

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
    const shopActiveNow = !sceneReady || !inIntroBedroom || shrinkPrewarmRef.current

    bedroomVisibleRef.current = bedroomActiveNow
    introOnlyVisibleRef.current = introOnlyActiveNow
    exteriorVisibleRef.current = shopActiveNow
    interiorVisibleRef.current = shopActiveNow

    // Pre-warm BlurPass & FBO during loader after gl.compileAsync finishes; gate to shelf_ready (or Beat 6 u >= 0.54)
    state.camera.getWorldDirection(SCRATCH_CAM_FWD)
    const lookingOutToBedroom = insidePastThreshold && SCRATCH_CAM_FWD.z >= 0.42
    reflectorActiveRef.current =
      (!sceneReady && shadersCompiledRef.current) ||
      (sceneReady &&
        !lookingOutToBedroom &&
        (introPhase === 'shelf_ready' ||
          (introPhase === 'intro_shrink' && shrinkReflectorReadyRef.current)))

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
    const closeP = THREE.MathUtils.clamp(laptopCloseProgressRef.current ?? 0, 0, 1)
    const lightBlend = 1 - Math.exp(-10 * dt)

    let pose = 'shop_exterior'
    let targetHemi = 0.34
    let targetDir = 0.24
    let targetEnv = 0.17
    let targetSpot = 18.0
    let targetKey = 24.0
    let targetAccent = 11.5
    let targetFill = 6.5

    if (!sceneReady) {
      pose = 'prewarm'
    } else if (inStrictBedroomOnly) {
      pose = 'bedroom_desk'
      targetHemi = 0.11
      targetDir = 0.10
      targetEnv = 0.05
      targetSpot = 0
      targetKey = 6.0 * deskLightScale
      targetAccent = 2.8 * deskLightScale
      targetFill = 0.40 * (1 - closeP) * deskLightScale
    } else if (inIntroBedroom && !shrinkPrewarmRef.current) {
      pose = 'bedroom_shelf'
      targetHemi = 0.14
      targetDir = 0.12
      targetEnv = 0.06
      targetSpot = 1.5 * deskLightScale
      targetKey = 5.4 * deskLightScale
      targetAccent = 1.40 * deskLightScale
      targetFill = 0
    } else if (insidePastThreshold) {
      const lookoutActive =
        SCRATCH_CAM_FWD.z >= 0.22 ||
        (SCRATCH_CAM_FWD.z > 0.12 && lastLightPoseRef.current === 'shop_lookout')
      if (lookoutActive) {
        pose = 'shop_lookout'
        targetHemi = 0.11
        targetDir = 0.10
        targetEnv = 0.05
        targetSpot = 18.5
        targetKey = 6.0
        targetAccent = 2.8
        targetFill = 8.8
      } else {
        pose = 'shop_interior'
        targetHemi = 0.28
        targetDir = 0.22
        targetEnv = 0.14
        targetSpot = 9.5
        targetKey = 7.5
        targetAccent = 8.0
        targetFill = 2.8
      }
    }

    const prevPose = lastLightPoseRef.current
    const poseChanged = prevPose !== pose
    const isSmoothLookoutPan =
      poseChanged &&
      ((prevPose === 'shop_interior' && pose === 'shop_lookout') ||
        (prevPose === 'shop_lookout' && pose === 'shop_interior'))

    if (poseChanged) {
      lastLightPoseRef.current = pose
      if (pose === 'prewarm' || pose === 'shop_exterior') {
        if (hemiLightRef.current) {
          hemiLightRef.current.color.copy(HEMI_SKY_SHOP_EXT)
          hemiLightRef.current.groundColor.copy(HEMI_GND_SHOP_EXT)
        }
        if (dirLightRef.current) {
          dirLightRef.current.position.set(-2.2, 3.8, 3.4)
          dirLightRef.current.color.copy(DIR_COLOR_SHOP)
        }
        spotTarget.position.set(0.06, 0.84, -2.10)
        spotTarget.updateMatrixWorld()
        if (spotLightRef.current) {
          spotLightRef.current.position.set(-0.42, 2.48, -0.78)
          spotLightRef.current.color.copy(SPOT_COLOR_SHOP_WARM)
          spotLightRef.current.distance = 11
          spotLightRef.current.angle = 0.88
          spotLightRef.current.penumbra = 0.80
          spotLightRef.current.decay = 1.8
        }
        if (keyPointLightRef.current) {
          keyPointLightRef.current.position.set(-0.32, 3.05, 0.92)
          keyPointLightRef.current.color.copy(KEY_COLOR_OVERHEAD)
          keyPointLightRef.current.distance = 11.5
          keyPointLightRef.current.decay = 1.65
        }
        if (accentPointLightRef.current) {
          accentPointLightRef.current.position.set(-0.14, 1.58, -1.35)
          accentPointLightRef.current.color.copy(ACCENT_COLOR_SHOP_WARM)
          accentPointLightRef.current.distance = 6.5
          accentPointLightRef.current.decay = 1.75
        }
        if (fillPointLightRef.current) {
          fillPointLightRef.current.position.set(0.65, 1.74, -2.62)
          fillPointLightRef.current.color.copy(FILL_COLOR_KITCHEN)
          fillPointLightRef.current.distance = 5.5
          fillPointLightRef.current.decay = 2.0
        }
      } else if (pose === 'shop_interior') {
        if (!isSmoothLookoutPan) {
          if (hemiLightRef.current) {
            hemiLightRef.current.color.copy(HEMI_SKY_SHOP_INT)
            hemiLightRef.current.groundColor.copy(HEMI_GND_SHOP_INT)
          }
          if (dirLightRef.current) {
            dirLightRef.current.position.set(-2.2, 3.8, 3.4)
            dirLightRef.current.color.copy(DIR_COLOR_SHOP)
          }
          spotTarget.position.copy(SPOT_TARGET_SHOP_INT)
          spotTarget.updateMatrixWorld()
          if (spotLightRef.current) {
            spotLightRef.current.position.set(-0.42, 2.48, -0.78)
            spotLightRef.current.color.copy(SPOT_COLOR_SHOP_WARM)
            spotLightRef.current.distance = 11
            spotLightRef.current.angle = 0.88
            spotLightRef.current.penumbra = 0.80
            spotLightRef.current.decay = 2.0
          }
          if (fillPointLightRef.current) {
            fillPointLightRef.current.position.copy(FILL_POS_SHOP_INT)
            fillPointLightRef.current.color.copy(FILL_COLOR_KITCHEN)
            fillPointLightRef.current.distance = 5.5
            fillPointLightRef.current.decay = 2.0
          }
        }
        if (keyPointLightRef.current) {
          keyPointLightRef.current.position.set(0.04, 1.98, -3.55)
          keyPointLightRef.current.color.copy(KEY_COLOR_REAR_SHOP)
          keyPointLightRef.current.distance = 6.5
          keyPointLightRef.current.decay = 1.9
        }
        if (accentPointLightRef.current) {
          accentPointLightRef.current.position.set(-0.14, 1.62, -1.75)
          accentPointLightRef.current.color.copy(ACCENT_COLOR_SHOP_WARM)
          accentPointLightRef.current.distance = 6.5
          accentPointLightRef.current.decay = 1.9
        }
      } else if (pose === 'bedroom_desk') {
        if (hemiLightRef.current) {
          hemiLightRef.current.color.copy(HEMI_SKY_BEDROOM)
          hemiLightRef.current.groundColor.copy(HEMI_GND_BEDROOM)
        }
        if (dirLightRef.current) {
          dirLightRef.current.position.set(-2.2, 3.8, 3.4)
          dirLightRef.current.color.copy(DIR_COLOR_BEDROOM)
        }
        spotTarget.position.set(0.36, 1.40, 1.50)
        spotTarget.updateMatrixWorld()
        if (spotLightRef.current) {
          spotLightRef.current.position.set(0.36, 2.55, 2.55)
          spotLightRef.current.color.copy(SPOT_COLOR_SHELF)
          spotLightRef.current.distance = 4.5
          spotLightRef.current.angle = 0.78
          spotLightRef.current.penumbra = 0.72
          spotLightRef.current.decay = 2.0
        }
        if (keyPointLightRef.current) {
          keyPointLightRef.current.position.set(-1.82, 1.24, 5.18)
          keyPointLightRef.current.color.copy(KEY_COLOR_DESK)
          keyPointLightRef.current.distance = 5.2
          keyPointLightRef.current.decay = 2.0
        }
        if (accentPointLightRef.current) {
          accentPointLightRef.current.position.set(1.52, 0.98, 5.82)
          accentPointLightRef.current.color.copy(ACCENT_COLOR_BEDSIDE)
          accentPointLightRef.current.distance = 4.0
          accentPointLightRef.current.decay = 2.0
        }
        if (fillPointLightRef.current) {
          fillPointLightRef.current.position.set(-1.62, 1.06, 4.95)
          fillPointLightRef.current.color.copy(FILL_COLOR_LAPTOP)
          fillPointLightRef.current.distance = 1.5
          fillPointLightRef.current.decay = 2.2
        }
      } else if (pose === 'bedroom_shelf') {
        if (hemiLightRef.current) {
          hemiLightRef.current.color.copy(HEMI_SKY_BEDROOM)
          hemiLightRef.current.groundColor.copy(HEMI_GND_BEDROOM)
        }
        if (dirLightRef.current) {
          dirLightRef.current.position.set(-2.2, 3.8, 3.4)
          dirLightRef.current.color.copy(DIR_COLOR_BEDROOM)
        }
        spotTarget.position.set(0.36, 1.40, 1.50)
        spotTarget.updateMatrixWorld()
        if (spotLightRef.current) {
          spotLightRef.current.position.set(0.36, 2.55, 2.55)
          spotLightRef.current.color.copy(SPOT_COLOR_SHELF)
          spotLightRef.current.distance = 4.5
          spotLightRef.current.angle = 0.78
          spotLightRef.current.penumbra = 0.72
          spotLightRef.current.decay = 2.0
        }
        if (keyPointLightRef.current) {
          keyPointLightRef.current.position.set(-1.82, 1.24, 5.18)
          keyPointLightRef.current.color.copy(KEY_COLOR_DESK)
          keyPointLightRef.current.distance = 5.2
          keyPointLightRef.current.decay = 2.0
        }
        if (accentPointLightRef.current) {
          accentPointLightRef.current.position.set(0.36, 1.38, 1.98)
          accentPointLightRef.current.color.copy(ACCENT_COLOR_DIORAMA)
          accentPointLightRef.current.distance = 2.6
          accentPointLightRef.current.decay = 1.9
        }
        if (fillPointLightRef.current) {
          fillPointLightRef.current.position.set(0.88, 1.66, -2.52)
          fillPointLightRef.current.color.copy(FILL_COLOR_KITCHEN)
          fillPointLightRef.current.distance = 4.5
          fillPointLightRef.current.decay = 2.0
        }
      } else if (pose === 'shop_lookout') {
        if (!isSmoothLookoutPan) {
          if (hemiLightRef.current) {
            hemiLightRef.current.color.copy(HEMI_SKY_BEDROOM)
            hemiLightRef.current.groundColor.copy(HEMI_GND_BEDROOM)
          }
          if (dirLightRef.current) {
            dirLightRef.current.position.set(-2.2, 3.8, 3.4)
            dirLightRef.current.color.copy(DIR_COLOR_BEDROOM)
          }
          spotTarget.position.copy(SPOT_TARGET_SHOP_LOOKOUT)
          spotTarget.updateMatrixWorld()
          if (spotLightRef.current) {
            spotLightRef.current.position.set(-0.42, 2.48, -0.78)
            spotLightRef.current.color.copy(SPOT_COLOR_SHOP_WARM)
            spotLightRef.current.distance = 8.2
            spotLightRef.current.angle = 0.98
            spotLightRef.current.penumbra = 0.85
            spotLightRef.current.decay = 1.8
          }
          if (fillPointLightRef.current) {
            fillPointLightRef.current.position.copy(FILL_POS_SHOP_LOOKOUT)
            fillPointLightRef.current.color.copy(FILL_COLOR_KITCHEN)
            fillPointLightRef.current.distance = 5.4
            fillPointLightRef.current.decay = 1.85
          }
        }
        if (keyPointLightRef.current) {
          keyPointLightRef.current.position.set(-1.82, 1.24, 5.18)
          keyPointLightRef.current.color.copy(KEY_COLOR_DESK)
          keyPointLightRef.current.distance = 5.2
          keyPointLightRef.current.decay = 2.0
        }
        if (accentPointLightRef.current) {
          accentPointLightRef.current.position.set(1.52, 0.98, 5.82)
          accentPointLightRef.current.color.copy(ACCENT_COLOR_BEDSIDE)
          accentPointLightRef.current.distance = 4.0
          accentPointLightRef.current.decay = 2.0
        }
      }
    }

    // Smoothly blend global ambient & in-shop kitchen lights across shop_interior <-> shop_lookout panning
    if (pose === 'shop_interior' || pose === 'shop_lookout') {
      const toLookout = pose === 'shop_lookout'
      if (hemiLightRef.current) {
        hemiLightRef.current.color.lerp(toLookout ? HEMI_SKY_BEDROOM : HEMI_SKY_SHOP_INT, lightBlend)
        hemiLightRef.current.groundColor.lerp(
          toLookout ? HEMI_GND_BEDROOM : HEMI_GND_SHOP_INT,
          lightBlend
        )
      }
      if (dirLightRef.current) {
        dirLightRef.current.color.lerp(toLookout ? DIR_COLOR_BEDROOM : DIR_COLOR_SHOP, lightBlend)
      }
      spotTarget.position.lerp(
        toLookout ? SPOT_TARGET_SHOP_LOOKOUT : SPOT_TARGET_SHOP_INT,
        lightBlend
      )
      spotTarget.updateMatrixWorld()
      if (spotLightRef.current) {
        spotLightRef.current.color.lerp(SPOT_COLOR_SHOP_WARM, lightBlend)
        spotLightRef.current.distance += ((toLookout ? 8.2 : 11) - spotLightRef.current.distance) * lightBlend
        spotLightRef.current.angle += ((toLookout ? 0.98 : 0.88) - spotLightRef.current.angle) * lightBlend
        spotLightRef.current.penumbra +=
          ((toLookout ? 0.85 : 0.80) - spotLightRef.current.penumbra) * lightBlend
        spotLightRef.current.decay += ((toLookout ? 1.8 : 2.0) - spotLightRef.current.decay) * lightBlend
      }
      if (fillPointLightRef.current) {
        fillPointLightRef.current.position.lerp(
          toLookout ? FILL_POS_SHOP_LOOKOUT : FILL_POS_SHOP_INT,
          lightBlend
        )
        fillPointLightRef.current.color.lerp(FILL_COLOR_KITCHEN, lightBlend)
        fillPointLightRef.current.distance +=
          ((toLookout ? 5.4 : 5.5) - fillPointLightRef.current.distance) * lightBlend
        fillPointLightRef.current.decay +=
          ((toLookout ? 1.85 : 2.0) - fillPointLightRef.current.decay) * lightBlend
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

    const snapAmbientAndKitchen = poseChanged && !isSmoothLookoutPan
    updateIntensity(hemiLightRef, targetHemi, snapAmbientAndKitchen)
    updateIntensity(dirLightRef, targetDir, snapAmbientAndKitchen)
    updateIntensity(spotLightRef, targetSpot, snapAmbientAndKitchen)
    updateIntensity(keyPointLightRef, targetKey, poseChanged)
    updateIntensity(accentPointLightRef, targetAccent, poseChanged)
    updateIntensity(fillPointLightRef, targetFill, snapAmbientAndKitchen)

    if (snapAmbientAndKitchen) {
      scene.environmentIntensity = targetEnv
    } else {
      scene.environmentIntensity += (targetEnv - scene.environmentIntensity) * lightBlend
    }
  })

  const effectiveCanInspect =
    canInspectObjects !== undefined
      ? Boolean(canInspectObjects)
      : Boolean(canInspectMenu && !menuOpen && !paintingActive && introPhase === 'shelf_ready')

  return (
    <>
      <color attach="background" args={['#05070F']} />
      <fogExp2 attach="fog" args={['#060812', 0.014]} />

      {/* 1. Midnight-indigo sky / warm golden-amber floor bounce */}
      <hemisphereLight ref={hemiLightRef} args={['#384e7c', '#6b3a18', 0.34]} />

      {/* 2. Cool moonlit rim light for anime three-point depth */}
      <directionalLight
        ref={dirLightRef}
        position={[-2.2, 3.8, 3.4]}
        color="#7294d4"
        intensity={0.24}
        castShadow={false}
      />

      {/* 3. Single shadow-casting SpotLight (ramen entrance nook or intro shelf fill) */}
      <primitive object={spotTarget} />
      <spotLight
        ref={spotLightRef}
        position={[-0.42, 2.48, -0.78]}
        target={spotTarget}
        color="#FFE0B4"
        intensity={18.0}
        distance={11}
        decay={1.8}
        angle={0.88}
        penumbra={0.80}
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
        position={[-0.32, 3.05, 0.92]}
        color="#FFB864"
        intensity={24.0}
        distance={11.5}
        decay={1.65}
        castShadow={false}
      />

      {/* 5. Accent PointLight (interior counter / bedside lamp / toy ramen diorama glow) */}
      <pointLight
        ref={accentPointLightRef}
        position={[-0.14, 1.58, -1.35]}
        color="#FF9B42"
        intensity={11.5}
        distance={6.5}
        decay={1.75}
        castShadow={false}
      />

      {/* 6. Fill PointLight (kitchen hood warm fill / laptop screen spill) */}
      <pointLight
        ref={fillPointLightRef}
        position={[0.65, 1.74, -2.62]}
        color="#FFD088"
        intensity={6.5}
        distance={5.5}
        decay={2.0}
        castShadow={false}
      />

      <CameraRig
        targetProgressRef={targetProgressRef}
        currentProgressRef={currentProgressRef}
        headLookTargetRef={headLookTargetRef}
        headLookKeysRef={headLookKeysRef}
        fastPanningRef={fastPanningRef}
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
        onApproachingShopPrewarm={handleApproachingShopPrewarm}
        onShrinkHalfway={handleShrinkHalfway}
        onShrinkReflectorReady={handleShrinkReflectorReady}
        onDreamTransitionStage={onDreamTransitionStage}
      />

      <MenuPromptProjector
        menuPromptRef={menuPromptRef}
        canInspectMenu={canInspectMenu}
        menuOpen={menuOpen}
        paintingActive={paintingActive}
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
              fastPanningRef={fastPanningRef}
              steamBurstRef={steamBurstRef}
              canInspectObjects={effectiveCanInspect}
              onOpenMenuSection={onOpenMenuSection}
              onInspectTooltip={onInspectTooltip}
              onInspectHoverChange={onInspectHoverChange}
              onBowlInspectSfx={onBowlInspectSfx}
              onDarumaSfx={onDarumaSfx}
            />
            <Companions
              textures={textures}
              reducedMotion={reducedMotion}
              onCompanionSfx={onCompanionSfx}
              interiorActiveRef={interiorVisibleRef}
              canInspectObjects={effectiveCanInspect}
              onInspectTooltip={onInspectTooltip}
              onInspectHoverChange={onInspectHoverChange}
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
              steamBurstRef={steamBurstRef}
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
              canInteract={canInteractRadio && !menuOpen && !paintingActive}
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
              canInspectMenu={canInspectMenu && !paintingActive}
              onOpenMenu={onOpenMenu}
              onToggleMenu={onToggleMenu}
              onCloseMenu={onCloseMenu}
              onMenuLiftComplete={onMenuLiftComplete}
              onMenuReturnComplete={onMenuReturnComplete}
              onFlipbookProgress={onFlipbookProgress}
              onHoverChange={onMenuHoverChange}
              reducedMotion={reducedMotion}
            />
            <WallPainting
              paintingPhase={paintingPhase}
              canInspectObjects={effectiveCanInspect}
              reducedMotion={reducedMotion}
              onOpenPainting={onOpenPainting}
              onClosePainting={onClosePainting}
              onPaintingLiftComplete={onPaintingLiftComplete}
              onPaintingReturnComplete={onPaintingReturnComplete}
              onHoverChange={onPaintingHoverChange}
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
