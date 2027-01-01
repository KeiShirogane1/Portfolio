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
  onTextureProgress,
  onBaseReady,
  onSuspenseMounted,
  onShadersCompiled,
  onFirstFramesRendered,
}) {
  const { gl, scene } = useThree()
  const [textures, setTextures] = useState(null)
  const [shrinkPastHalf, setShrinkPastHalf] = useState(false)
  const [pastBedroomThreshold, setPastBedroomThreshold] = useState(false)

  const chefStirringRef = useRef(true)
  const lastReportedStirringRef = useRef(null)
  const bedroomLightScaleRef = useRef(1)
  const bedroomWrapperRef = useRef(null)
  const hemiLightRef = useRef(null)
  const dirLightRef = useRef(null)
  const overheadLightRef = useRef(null)

  const onTextureProgressRef = useRef(onTextureProgress)
  const onBaseReadyRef = useRef(onBaseReady)
  const onChefStirringRef = useRef(onChefStirringChange)

  useEffect(() => {
    onTextureProgressRef.current = onTextureProgress
    onBaseReadyRef.current = onBaseReady
    onChefStirringRef.current = onChefStirringChange
  }, [onTextureProgress, onBaseReady, onChefStirringChange])

  useEffect(() => {
    if (introPhase !== 'intro_shrink') {
      setShrinkPastHalf(false)
    }
  }, [introPhase, introResetNonce])

  const handleShrinkHalfway = useCallback(() => {
    setShrinkPastHalf(true)
  }, [])

  const isIntroBedroomActive =
    introPhase === 'loading' ||
    introPhase === 'intro_blink' ||
    introPhase === 'intro_seated' ||
    introPhase === 'intro_walk' ||
    (introPhase === 'intro_shrink' && !shrinkPastHalf)

  const bedroomVisible =
    isIntroBedroomActive || pastBedroomThreshold || scrollProgress >= 0.42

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

    initSceneBase()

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

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)

    const currentStir = Boolean(chefStirringRef.current)
    if (lastReportedStirringRef.current !== currentStir) {
      lastReportedStirringRef.current = currentStir
      onChefStirringRef.current?.(currentStir)
    }

    const t = currentProgressRef?.current ?? 0
    const nextPast = t >= 0.42
    if (nextPast !== pastBedroomThreshold) {
      setPastBedroomThreshold(nextPast)
    }

    const introBedroomNow =
      introPhase === 'loading' ||
      introPhase === 'intro_blink' ||
      introPhase === 'intro_seated' ||
      introPhase === 'intro_walk' ||
      (introPhase === 'intro_shrink' && !shrinkPastHalf)

    const bedroomActiveNow = introBedroomNow || nextPast || scrollProgress >= 0.42
    if (bedroomWrapperRef.current) {
      bedroomWrapperRef.current.visible = bedroomActiveNow
    }

    // Attenuate ambient & overhead shelf spill during bedroom intro so laptop & desk lamp dominate
    const isIntroMode = introPhase !== 'shelf_ready' && !shrinkPastHalf
    const targetHemi = isIntroMode ? 0.14 : 0.72
    const targetDir = isIntroMode ? 0.16 : 0.95
    const targetEnv = isIntroMode ? 0.10 : 0.38
    const targetOverhead = isIntroMode ? 1.2 : nextPast ? 1.8 : 9.0
    const lightBlend = 1 - Math.exp(-10 * dt)

    if (hemiLightRef.current) {
      hemiLightRef.current.intensity += (targetHemi - hemiLightRef.current.intensity) * lightBlend
    }
    if (dirLightRef.current) {
      dirLightRef.current.intensity += (targetDir - dirLightRef.current.intensity) * lightBlend
    }
    if (overheadLightRef.current) {
      overheadLightRef.current.intensity +=
        (targetOverhead - overheadLightRef.current.intensity) * lightBlend
    }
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
        position={[-0.08, 1.66, -2.05]}
        color="#FF7838"
        intensity={4.2}
        distance={5.5}
        decay={2}
        castShadow={false}
      />

      {/* Kitchen hood warm fill */}
      <pointLight
        position={[0.88, 1.66, -2.52]}
        color="#FFD294"
        intensity={3.6}
        distance={4.5}
        decay={2}
        castShadow={false}
      />

      {/* Cool moonlit rim light for anime three-point depth (total lights = 6, 1 shadow caster) */}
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
        onProgressSnapshot={onProgressSnapshot}
        onPassNoren={onPassNoren}
        onEyelidClosure={onEyelidClosure}
        onIntroPhaseChange={onIntroPhaseChange}
        onIntroFootstep={onIntroFootstep}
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
              />
            </group>
            <KomainuStatues textures={textures} />
            <RamenInterior textures={textures} reducedMotion={reducedMotion} quality={quality} />
            <Companions
              textures={textures}
              reducedMotion={reducedMotion}
              onCompanionSfx={onCompanionSfx}
            />
            <RamenChef
              textures={textures}
              reducedMotion={reducedMotion}
              chefStirringRef={chefStirringRef}
              onChefEvent={onChefEvent}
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
          />
          <VolumetricShafts textures={textures} reducedMotion={reducedMotion} quality={quality} />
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

      <ViewConeCuller sceneReady={sceneReady} bedroomVisible={bedroomVisible} />
      <RamenEffects quality={quality} />
    </>
  )
})
