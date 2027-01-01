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

function SceneReadyProbe({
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

    const compileShaders = async () => {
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
      compiledRef.current = true
      onCompiledRef.current?.()
    }

    compileShaders()

    return () => {
      cancelled = true
    }
  }, [gl, scene, camera])

  useFrame(() => {
    if (!compiledRef.current || framesDoneRef.current) return
    renderedFramesRef.current += 1
    // Tick 3 runs after 2 complete rendered frames have flushed through the pipeline
    if (renderedFramesRef.current >= 3) {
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
  const laptopCloseProgressRef = useRef(0)
  const laptopLookoutRef = useRef(false)
  const bedroomVisibleRef = useRef(true)
  const interiorVisibleRef = useRef(true)
  const reflectorActiveRef = useRef(false)
  const approachingShopRef = useRef(false)
  const shrinkPastHalfRef = useRef(false)

  const hemiLightRef = useRef(null)
  const spotLightRef = useRef(null)
  const overheadLightRef = useRef(null)
  const interiorCounterLightRef = useRef(null)
  const kitchenHoodLightRef = useRef(null)
  const dirLightRef = useRef(null)
  const bedroomDeskLightRef = useRef(null)
  const bedroomBedsideLightRef = useRef(null)

  const onTextureProgressRef = useRef(onTextureProgress)
  const onBaseReadyRef = useRef(onBaseReady)
  const onChefStirringRef = useRef(onChefStirringChange)

  useEffect(() => {
    onTextureProgressRef.current = onTextureProgress
    onBaseReadyRef.current = onBaseReady
    onChefStirringRef.current = onChefStirringChange
  }, [onTextureProgress, onBaseReady, onChefStirringChange])

  useEffect(() => {
    if (introPhase === 'loading' || introPhase === 'intro_blink' || introPhase === 'intro_seated' || introPhase === 'intro_lid_close') {
      approachingShopRef.current = false
      shrinkPastHalfRef.current = false
    } else if (introPhase === 'intro_gaze') {
      approachingShopRef.current = true
      shrinkPastHalfRef.current = false
    } else if (introPhase === 'shelf_ready') {
      approachingShopRef.current = true
      shrinkPastHalfRef.current = true
    }
  }, [introPhase, introResetNonce])

  const handleApproachingRamenShop = useCallback(() => {
    approachingShopRef.current = true
  }, [])

  const handleShrinkHalfway = useCallback(() => {
    shrinkPastHalfRef.current = true
    approachingShopRef.current = true
  }, [])

  const isBedroomOnlyIntro =
    introPhase === 'intro_blink' ||
    introPhase === 'intro_seated' ||
    introPhase === 'intro_lid_close'

  const bedroomVisible =
    introPhase !== 'shelf_ready' || scrollProgress >= 0.42
  const interiorVisible = !sceneReady || !isBedroomOnlyIntro

  const maxAnisotropy = useMemo(
    () => Math.min(16, gl.capabilities.getMaxAnisotropy()),
    [gl]
  )

  const spotTarget = useMemo(() => new THREE.Object3D(), [])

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
    const approached = approachingShopRef.current

    const inIntroBedroom =
      introPhase === 'loading' ||
      introPhase === 'intro_blink' ||
      introPhase === 'intro_seated' ||
      introPhase === 'intro_lid_close' ||
      introPhase === 'intro_walk' ||
      introPhase === 'intro_gaze' ||
      (introPhase === 'intro_shrink' && !shrinkHalf)

    // Hard-cull Ramen Shop interior & planar floor mirror during bedroom Beats 1–3 (desk close-up)
    const inStrictBedroomOnly =
      sceneReady &&
      (introPhase === 'intro_blink' ||
        introPhase === 'intro_seated' ||
        introPhase === 'intro_lid_close')

    const bedroomActiveNow = inIntroBedroom || insidePastThreshold || scrollProgress >= 0.42
    const interiorActiveNow = !inStrictBedroomOnly

    bedroomVisibleRef.current = bedroomActiveNow
    interiorVisibleRef.current = interiorActiveNow

    // Gate planar floor reflection strictly to shelf_ready when looking toward the shop floor (zero wasted FBO pass during 14.2s intro or bedroom lookout!)
    state.camera.getWorldDirection(SCRATCH_CAM_FWD)
    const lookingOutToBedroom = insidePastThreshold && SCRATCH_CAM_FWD.z >= 0.42
    reflectorActiveRef.current =
      sceneReady && introPhase === 'shelf_ready' && !lookingOutToBedroom

    if (bedroomWrapperRef.current) {
      bedroomWrapperRef.current.visible = bedroomActiveNow
    }

    // Strict <= 6 active lights budget across every phase while giving the dark rainy bedroom rich amber glow
    const deskLightScale = bedroomLightScaleRef.current
    const lightBlend = 1 - Math.exp(-10 * dt)

    let targetHemi = 0.72
    let targetDir = 0.95
    let targetEnv = 0.38
    let targetSpot = 15
    let targetOverhead = 9.0
    let targetCounter = 4.2
    let targetKitchen = 3.6
    let targetBedroomDesk = 0
    let targetBedroomBedside = 0

    if (!sceneReady) {
      // Pre-warm all core shaders before loader dismisses (6 active lights)
      targetBedroomDesk = 7.4
      targetOverhead = 0
    } else if (inStrictBedroomOnly) {
      // Beats 1–3 & early Beat 4: 4 active lights (ZERO shop shadow pass!)
      targetHemi = 0.44
      targetDir = 0.38
      targetEnv = 0.14
      targetSpot = 0
      targetOverhead = 0
      targetCounter = 0
      targetKitchen = 0
      targetBedroomDesk = 8.4 * deskLightScale
      targetBedroomBedside = 3.8 * deskLightScale
    } else if (inIntroBedroom) {
      // Late Beat 4 (approaching shop) + Beat 5 (gaze) + Beat 6 first half (shrink): 6 active lights
      targetHemi = 0.48
      targetDir = 0.52
      targetEnv = 0.22
      targetSpot = 13.5
      targetOverhead = 5.5
      targetCounter = 3.8
      targetKitchen = 0
      targetBedroomDesk = 5.2 * deskLightScale
      targetBedroomBedside = 0
    } else if (insidePastThreshold) {
      // Inside Ramen Shop & looking out into bedroom through noren curtains: 6 active lights
      // (swap unseen exterior overhead shelf light -> warm bedroom desk lamp!)
      targetHemi = 0.72
      targetDir = 0.85
      targetEnv = 0.36
      targetSpot = 15
      targetOverhead = 0
      targetCounter = 4.2
      targetKitchen = 3.6
      targetBedroomDesk = 7.8
      targetBedroomBedside = 0
    } else {
      // Exterior shelf framing (t < 0.42): exact 6 original shop lights
      targetHemi = 0.72
      targetDir = 0.95
      targetEnv = 0.38
      targetSpot = 15
      targetOverhead = 9.0
      targetCounter = 4.2
      targetKitchen = 3.6
      targetBedroomDesk = 0
      targetBedroomBedside = 0
    }

    const updateLight = (ref, target, snapZero = false) => {
      const l = ref.current
      if (!l) return
      if (snapZero && target <= 0.001) {
        l.intensity = 0
        l.visible = false
        return
      }
      l.intensity += (target - l.intensity) * lightBlend
      if (l.intensity < 0.01 && target <= 0.001) {
        l.intensity = 0
        l.visible = false
      } else {
        l.visible = true
      }
    }

    updateLight(hemiLightRef, targetHemi)
    updateLight(dirLightRef, targetDir)
    updateLight(spotLightRef, targetSpot, true)
    updateLight(overheadLightRef, targetOverhead, true)
    updateLight(interiorCounterLightRef, targetCounter, true)
    updateLight(kitchenHoodLightRef, targetKitchen, true)
    updateLight(bedroomDeskLightRef, targetBedroomDesk, true)
    updateLight(bedroomBedsideLightRef, targetBedroomBedside, true)

    scene.environmentIntensity += (targetEnv - scene.environmentIntensity) * lightBlend
  })

  return (
    <>
      <color attach="background" args={['#090B16']} />
      <fogExp2 attach="fog" args={['#0B0D18', 0.011]} />

      {/* Midnight-indigo sky / warm cedar floor bounce */}
      <hemisphereLight ref={hemiLightRef} args={['#7890BA', '#382218', 0.72]} />

      {/* Single shadow-casting SpotLight illuminating entrance nook & counter */}
      <primitive object={spotTarget} position={[0.14, 0.88, -2.32]} />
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

      {/* Overhead bookshelf lamp point light paired with BookNookExterior's OverheadBookshelfLamp */}
      <pointLight
        ref={overheadLightRef}
        position={[-0.38, 3.24, 0.92]}
        color="#FFD79E"
        intensity={9.0}
        distance={5.2}
        decay={2}
        castShadow={false}
      />

      {/* Interior counter/chochin warm fill */}
      <pointLight
        ref={interiorCounterLightRef}
        position={[-0.08, 1.66, -2.05]}
        color="#FF7838"
        intensity={4.2}
        distance={5.5}
        decay={2}
        castShadow={false}
      />

      {/* Kitchen hood warm fill */}
      <pointLight
        ref={kitchenHoodLightRef}
        position={[0.88, 1.66, -2.52]}
        color="#FFD294"
        intensity={3.6}
        distance={4.5}
        decay={2}
        castShadow={false}
      />

      {/* Warm amber bedroom desk-lamp key light (swaps with overheadLight so active lights <= 6) */}
      <pointLight
        ref={bedroomDeskLightRef}
        position={[-1.82, 1.24, 5.18]}
        color="#FFBA6C"
        intensity={0}
        visible={false}
        distance={9.0}
        decay={1.7}
        castShadow={false}
      />

      {/* Warm bedroom bedside fill active ONLY during Beats 1–3 when shop lights are off */}
      <pointLight
        ref={bedroomBedsideLightRef}
        position={[1.52, 0.98, 5.82]}
        color="#FFA24E"
        intensity={0}
        visible={false}
        distance={6.2}
        decay={1.8}
        castShadow={false}
      />

      {/* Cool moonlit rim light for anime three-point depth (max 6 active lights at any moment) */}
      <directionalLight
        ref={dirLightRef}
        position={[-2.2, 3.8, 3.4]}
        color="#8CB8FF"
        intensity={0.95}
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
        <>
          <BookNookExterior textures={textures} reducedMotion={reducedMotion} />
          <ToriiGate textures={textures} />
          <FlankingBooks textures={textures} />
          <AnimeAtmosphere reducedMotion={reducedMotion} quality={quality} />

          <Suspense fallback={null}>
            <group ref={bedroomWrapperRef} name="DarkRainyBedroomWrapper">
              <DarkRainyBedroom
                textures={textures}
                visible={bedroomVisible}
                reducedMotion={reducedMotion}
                quality={quality}
                lightScaleRef={bedroomLightScaleRef}
                laptopCloseProgressRef={laptopCloseProgressRef}
                laptopLookoutRef={laptopLookoutRef}
              />
            </group>
            <KomainuStatues textures={textures} />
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
            <SceneReadyProbe
              onSuspenseMounted={onSuspenseMounted}
              onShadersCompiled={onShadersCompiled}
              onFirstFramesRendered={onFirstFramesRendered}
            />
          </Suspense>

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
        </>
      )}

      <ViewConeCuller
        sceneReady={sceneReady}
        bedroomVisible={bedroomVisible}
        interiorVisible={interiorVisible}
        bedroomVisibleRef={bedroomVisibleRef}
        interiorVisibleRef={interiorVisibleRef}
        introPhase={introPhase}
      />
      <RamenEffects quality={quality} />
    </>
  )
})
