import { Suspense, memo, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { createRamenTexturesAsync } from './textures.js'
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
import RamenEffects from './components/RamenEffects.jsx'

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
  const onTextureProgressRef = useRef(onTextureProgress)
  const onBaseReadyRef = useRef(onBaseReady)
  const onChefStirringRef = useRef(onChefStirringChange)

  useEffect(() => {
    onTextureProgressRef.current = onTextureProgress
    onBaseReadyRef.current = onBaseReady
    onChefStirringRef.current = onChefStirringChange
  }, [onTextureProgress, onBaseReady, onChefStirringChange])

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

  useFrame(() => {
    const currentStir = Boolean(chefStirringRef.current)
    if (lastReportedStirringRef.current !== currentStir) {
      lastReportedStirringRef.current = currentStir
      onChefStirringRef.current?.(currentStir)
    }
  })

  return (
    <>
      <color attach="background" args={['#090B16']} />
      <fogExp2 attach="fog" args={['#0B0D18', 0.015]} />

      {/* Midnight-indigo sky / warm cedar floor bounce */}
      <hemisphereLight args={['#7890BA', '#382218', 0.72]} />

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
        position={[-0.38, 3.24, 0.92]}
        color="#FFD79E"
        intensity={9.0}
        distance={9}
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
        onProgressSnapshot={onProgressSnapshot}
        onPassNoren={onPassNoren}
      />

      {textures !== null && (
        <>
          <BookNookExterior textures={textures} reducedMotion={reducedMotion} />
          <ToriiGate textures={textures} />
          <FlankingBooks textures={textures} />
          <AnimeAtmosphere reducedMotion={reducedMotion} quality={quality} />

          <Suspense fallback={null}>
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
      <RamenEffects quality={quality} />
    </>
  )
})
