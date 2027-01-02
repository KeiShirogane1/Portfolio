import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { PerformanceMonitor } from '@react-three/drei'
import * as THREE from 'three'
import {
  HEAD_PITCH_MAX,
  HEAD_PITCH_MIN,
  HEAD_YAW_MAX,
  computeQualityProfile,
  computeRamenFraming,
} from './constants.js'
import { DEFAULT_MIXER_VOLUMES, RADIO_TRACKS, createRamenAudio } from './ramenAudio.js'
import RamenScene from './RamenScene.jsx'
import RamenHUD from './RamenHUD.jsx'
import RamenLoadingScreen from './RamenLoadingScreen.jsx'
import PortfolioFlipbook from './components/PortfolioFlipbook.jsx'
import '../styles/ramen.css'

const LOADER_SAFETY_TIMEOUT_MS = 18000
const PERF_BOUNDS = (refreshrate) => (refreshrate > 100 ? [48, 95] : [36, 56])
const INSPECT_TOOLTIP_DURATION_MS = 2800
const SCRATCH_PROBE_VEC = new THREE.Vector3()

export default function RamenExperience() {
  const rootRef = useRef(null)
  const canvasWrapRef = useRef(null)
  const targetProgressRef = useRef(0)
  const currentProgressRef = useRef(0)
  const pointerParallaxRef = useRef({ x: 0, y: 0 })
  const headLookTargetRef = useRef({ yaw: 0, pitch: 0 })
  const headLookKeysRef = useRef({ left: false, right: false })
  const menuPhaseRef = useRef('closed')
  const paintingPhaseRef = useRef('closed')
  const canvasRectRef = useRef(null)
  const hudProgressRef = useRef(null)
  const hudProgressFillRef = useRef(null)
  const inspectHoverSourcesRef = useRef(new Set())
  const inspectTooltipTimerRef = useRef(0)
  const inspectTooltipNonceRef = useRef(0)
  const sceneRef = useRef(null)
  const cameraRef = useRef(null)
  const dragStateRef = useRef({
    activeId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    captured: false,
  })
  const audioRef = useRef(null)
  const glCleanupRef = useRef(null)
  const flipbookOverlayRef = useRef(null)
  const flipbookCardRef = useRef(null)
  const lastFlipbookAlphaRef = useRef(null)

  const maxLoadProgressRef = useRef(0)
  const managerBusyRef = useRef(false)
  const suspenseMountedRef = useRef(false)
  const sceneReadyRef = useRef(false)
  const eyelidsTopRef = useRef(null)
  const eyelidsBottomRef = useRef(null)
  const menuPromptRef = useRef(null)
  const introPhaseRef = useRef('loading')

  const [size, setSize] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1440,
    height: typeof window !== 'undefined' ? window.innerHeight : 900,
  }))
  const [isSeated, setIsSeated] = useState(false)
  const [canHeadTurn, setCanHeadTurn] = useState(false)
  const [canInspectMenu, setCanInspectMenu] = useState(false)
  const [canInteractRadio, setCanInteractRadio] = useState(false)
  const [menuPhase, setMenuPhase] = useState('closed')
  const [paintingPhase, setPaintingPhase] = useState('closed')
  const [radioState, setRadioState] = useState(() => ({
    soundEnabled: true,
    radioPlaying: true,
    trackIndex: 0,
    track: RADIO_TRACKS[0],
    tracks: RADIO_TRACKS,
    volumes: { ...DEFAULT_MIXER_VOLUMES },
  }))
  const [loadProgress, setLoadProgress] = useState(0)
  const [loadStageLabel, setLoadStageLabel] = useState('Warming textures & lighting...')
  const [sceneReady, setSceneReady] = useState(false)
  const [introPhase, setIntroPhase] = useState('loading')
  const [introResetNonce, setIntroResetNonce] = useState(0)
  const [perfMonitorSettled, setPerfMonitorSettled] = useState(false)
  const [perfDegraded, setPerfDegraded] = useState(false)
  const [inspectTooltip, setInspectTooltip] = useState(null)
  const [requestedSpread, setRequestedSpread] = useState(null)
  const [requestedSection, setRequestedSection] = useState(null)
  const [requestNonce, setRequestNonce] = useState(0)
  const [webglLost, setWebglLost] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )

  const menuActive = menuPhase !== 'closed'
  const paintingActive = paintingPhase !== 'closed'
  const canInspectObjects =
    canInspectMenu && !menuActive && !paintingActive && introPhase === 'shelf_ready'

  const clearHeadLookKeys = useCallback(() => {
    headLookKeysRef.current.left = false
    headLookKeysRef.current.right = false
  }, [])

  const clearInspectTooltip = useCallback(() => {
    if (inspectTooltipTimerRef.current) {
      window.clearTimeout(inspectTooltipTimerRef.current)
      inspectTooltipTimerRef.current = 0
    }
    setInspectTooltip(null)
  }, [])

  const syncCursor = useCallback(() => {
    const wrap = canvasWrapRef.current
    if (!wrap) return
    const paintingCanCursor =
      paintingPhaseRef.current === 'closed' ||
      (paintingPhaseRef.current === 'open' && inspectHoverSourcesRef.current.has('painting'))
    const active =
      introPhaseRef.current === 'shelf_ready' &&
      menuPhaseRef.current === 'closed' &&
      paintingCanCursor &&
      inspectHoverSourcesRef.current.size > 0
    wrap.style.cursor = active ? 'pointer' : ''
  }, [])

  const handleInspectHoverChange = useCallback(
    (sourceKey, hovered) => {
      if (!sourceKey) return
      const set = inspectHoverSourcesRef.current
      const next = Boolean(hovered)
      if (next) {
        if (set.has(sourceKey)) return
        set.add(sourceKey)
      } else {
        if (!set.has(sourceKey)) return
        set.delete(sourceKey)
      }
      syncCursor()
    },
    [syncCursor]
  )

  const handleMenuHoverChange = useCallback(
    (hovered) => handleInspectHoverChange('menu', hovered),
    [handleInspectHoverChange]
  )

  const handleRadioHoverChange = useCallback(
    (hovered) => handleInspectHoverChange('radio', hovered),
    [handleInspectHoverChange]
  )

  const handlePaintingHoverChange = useCallback(
    (hovered) => handleInspectHoverChange('painting', hovered),
    [handleInspectHoverChange]
  )

  const handleInspectTooltip = useCallback(
    (payload) => {
      if (!payload || !payload.title) {
        clearInspectTooltip()
        return
      }
      if (inspectTooltipTimerRef.current) {
        window.clearTimeout(inspectTooltipTimerRef.current)
        inspectTooltipTimerRef.current = 0
      }
      const nextNonce = ++inspectTooltipNonceRef.current
      setInspectTooltip({
        id: payload.id || 'inspect',
        title: String(payload.title),
        jp: payload.jp ? String(payload.jp) : '',
        subtitle: payload.subtitle ? String(payload.subtitle) : '',
        nonce: nextNonce,
      })
      inspectTooltipTimerRef.current = window.setTimeout(() => {
        inspectTooltipTimerRef.current = 0
        setInspectTooltip((prev) => (prev && prev.nonce === nextNonce ? null : prev))
      }, INSPECT_TOOLTIP_DURATION_MS)
    },
    [clearInspectTooltip]
  )

  const advanceLoadProgress = useCallback((nextPct, label) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextPct)))
    if (clamped > maxLoadProgressRef.current) {
      maxLoadProgressRef.current = clamped
      setLoadProgress(clamped)
    }
    if (label) {
      setLoadStageLabel(label)
    }
  }, [])

  const commitMenuPhase = useCallback((nextPhase) => {
    menuPhaseRef.current = nextPhase
    setMenuPhase(nextPhase)
  }, [])

  const commitPaintingPhase = useCallback((nextPhase) => {
    paintingPhaseRef.current = nextPhase
    setPaintingPhase(nextPhase)
  }, [])

  useEffect(() => {
    menuPhaseRef.current = menuPhase
    if (menuPhase !== 'closed') {
      clearHeadLookKeys()
      clearInspectTooltip()
      inspectHoverSourcesRef.current.clear()
    }
    syncCursor()
  }, [menuPhase, clearHeadLookKeys, clearInspectTooltip, syncCursor])

  useEffect(() => {
    paintingPhaseRef.current = paintingPhase
    if (paintingPhase !== 'closed') {
      clearHeadLookKeys()
      clearInspectTooltip()
      if (paintingPhase !== 'open') {
        inspectHoverSourcesRef.current.clear()
      }
    }
    syncCursor()
  }, [paintingPhase, clearHeadLookKeys, clearInspectTooltip, syncCursor])

  const framing = useMemo(
    () => computeRamenFraming(size.width, size.height),
    [size.width, size.height]
  )

  const quality = useMemo(
    () => computeQualityProfile(framing.isMobileDevice, perfDegraded),
    [framing.isMobileDevice, perfDegraded]
  )

  const adaptiveDpr = useMemo(() => {
    if (
      perfDegraded &&
      typeof window !== 'undefined' &&
      (window.devicePixelRatio || 1) <= 1.05
    ) {
      return 0.85
    }
    return quality.dpr
  }, [perfDegraded, quality.dpr])

  const handlePerfDecline = useCallback(() => {
    if (!sceneReadyRef.current || introPhaseRef.current !== 'shelf_ready') return
    setPerfDegraded((prev) => (prev ? prev : true))
  }, [])

  const handlePerfIncline = useCallback(() => {
    if (!sceneReadyRef.current || introPhaseRef.current !== 'shelf_ready') return
    setPerfDegraded((prev) => (prev ? false : prev))
  }, [])

  // Defer PerformanceMonitor DPR / quality transitions until shelf_ready has settled >= 400ms
  useEffect(() => {
    if (!sceneReady || introPhase !== 'shelf_ready') {
      setPerfMonitorSettled(false)
      return undefined
    }
    const timer = window.setTimeout(() => {
      setPerfMonitorSettled(true)
    }, 400)
    return () => window.clearTimeout(timer)
  }, [sceneReady, introPhase])

  // Track viewport size with ResizeObserver for responsive mobile/desktop spline framing
  useEffect(() => {
    const el = rootRef.current
    if (!el) return

    const update = () => {
      const rect = el.getBoundingClientRect()
      const w = Math.max(1, Math.round(rect.width || window.innerWidth))
      const h = Math.max(1, Math.round(rect.height || window.innerHeight))
      canvasRectRef.current = canvasWrapRef.current?.getBoundingClientRect() ?? rect
      setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }))
    }

    update()
    let observer = null
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(update)
      observer.observe(el)
    }
    window.addEventListener('resize', update)

    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [])

  // Respect prefers-reduced-motion dynamically
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (e) => setReducedMotion(e.matches)
    setReducedMotion(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    introPhaseRef.current = introPhase
    if (introPhase !== 'shelf_ready') {
      clearHeadLookKeys()
      clearInspectTooltip()
      inspectHoverSourcesRef.current.clear()
      syncCursor()
      dragStateRef.current = {
        activeId: null,
        startX: 0,
        startY: 0,
        lastX: 0,
        lastY: 0,
        captured: false,
      }
    }
    if (introPhase === 'shelf_ready') {
      audioRef.current?.setIntroAudioMode?.('shop')
    } else if (introPhase !== 'intro_shrink') {
      audioRef.current?.setIntroAudioMode?.('bedroom')
    }
  }, [introPhase, clearHeadLookKeys, clearInspectTooltip, syncCursor])

  // Start intro (or jump straight to shelf if reducedMotion) once sceneReady flips true
  useEffect(() => {
    if (!sceneReady) return
    setIntroPhase((prev) => {
      if (prev !== 'loading') return prev
      return reducedMotion ? 'shelf_ready' : 'intro_blink'
    })
  }, [sceneReady, reducedMotion])

  const handleEyelidClosure = useCallback((closure01) => {
    const clamped = Math.max(0, Math.min(1, Number(closure01) || 0))
    const scale = `scaleY(${clamped.toFixed(4)})`
    if (eyelidsTopRef.current) {
      eyelidsTopRef.current.style.transform = scale
    }
    if (eyelidsBottomRef.current) {
      eyelidsBottomRef.current.style.transform = scale
    }
  }, [])

  // Complete any in-flight lift/return or intro immediately if reducedMotion turns on
  useEffect(() => {
    if (!reducedMotion) return
    setIntroPhase((prev) => {
      if (prev === 'loading' || prev === 'shelf_ready') return prev
      handleEyelidClosure(0)
      targetProgressRef.current = 0
      currentProgressRef.current = 0
      headLookTargetRef.current.yaw = 0
      headLookTargetRef.current.pitch = 0
      return 'shelf_ready'
    })
    setMenuPhase((prev) => {
      if (prev === 'lifting') {
        menuPhaseRef.current = 'open'
        return 'open'
      }
      if (prev === 'returning') {
        menuPhaseRef.current = 'closed'
        return 'closed'
      }
      return prev
    })
    setPaintingPhase((prev) => {
      if (prev === 'lifting') {
        paintingPhaseRef.current = 'open'
        return 'open'
      }
      if (prev === 'returning') {
        paintingPhaseRef.current = 'closed'
        return 'closed'
      }
      return prev
    })
  }, [reducedMotion, handleEyelidClosure])

  // Audio lifecycle + radio subscription
  useEffect(() => {
    const audio = createRamenAudio()
    audioRef.current = audio
    setRadioState(audio.getRadioState())
    const unsubscribe = audio.subscribe((nextState) => {
      setRadioState(nextState)
    })
    audio.start()
    return () => {
      unsubscribe()
      audio.dispose()
      audioRef.current = null
    }
  }, [])

  // Track THREE.DefaultLoadingManager across GLBs & Draco while preserving prior handlers
  useEffect(() => {
    const manager = THREE.DefaultLoadingManager
    const prevOnStart = manager.onStart
    const prevOnProgress = manager.onProgress
    const prevOnLoad = manager.onLoad
    const prevOnError = manager.onError

    manager.onStart = (url, itemsLoaded, itemsTotal) => {
      managerBusyRef.current = true
      const fraction = itemsTotal > 0 ? itemsLoaded / itemsTotal : 0
      advanceLoadProgress(25 + fraction * 57, 'Loading 3D models & lacquerware...')
      prevOnStart?.(url, itemsLoaded, itemsTotal)
    }

    manager.onProgress = (url, itemsLoaded, itemsTotal) => {
      managerBusyRef.current = itemsTotal > 0 && itemsLoaded < itemsTotal
      const fraction = itemsTotal > 0 ? itemsLoaded / itemsTotal : 1
      advanceLoadProgress(25 + fraction * 57, 'Loading 3D models & lacquerware...')
      prevOnProgress?.(url, itemsLoaded, itemsTotal)
    }

    manager.onLoad = () => {
      managerBusyRef.current = false
      advanceLoadProgress(
        82,
        suspenseMountedRef.current
          ? 'Compiling WebGL shaders...'
          : 'Loading 3D models & lacquerware...'
      )
      prevOnLoad?.()
    }

    manager.onError = (url) => {
      prevOnError?.(url)
    }

    const safetyTimer = window.setTimeout(() => {
      if (!sceneReadyRef.current) {
        sceneReadyRef.current = true
        advanceLoadProgress(100, 'Shop open — welcome in')
        setSceneReady(true)
      }
    }, LOADER_SAFETY_TIMEOUT_MS)

    return () => {
      manager.onStart = prevOnStart
      manager.onProgress = prevOnProgress
      manager.onLoad = prevOnLoad
      manager.onError = prevOnError
      window.clearTimeout(safetyTimer)
    }
  }, [advanceLoadProgress])

  // Clean up WebGL context listeners & tooltip timer on unmount
  useEffect(() => {
    return () => {
      if (inspectTooltipTimerRef.current) {
        window.clearTimeout(inspectTooltipTimerRef.current)
        inspectTooltipTimerRef.current = 0
      }
      glCleanupRef.current?.()
      glCleanupRef.current = null
    }
  }, [])

  const handleTextureProgress = useCallback(
    (pct) => {
      advanceLoadProgress(
        Math.min(25, Math.max(0, pct)),
        'Warming textures & lighting...'
      )
    },
    [advanceLoadProgress]
  )

  const handleBaseReady = useCallback(() => {
    advanceLoadProgress(25, 'Loading 3D models & lacquerware...')
  }, [advanceLoadProgress])

  const handleSuspenseMounted = useCallback(() => {
    suspenseMountedRef.current = true
    // Preload-race / cached re-entry fast-path: if DefaultLoadingManager has no active items,
    // advance straight to 82% shader compilation without waiting for an onLoad callback.
    if (!managerBusyRef.current) {
      advanceLoadProgress(82, 'Compiling WebGL shaders...')
    }
  }, [advanceLoadProgress])

  const handleShadersCompiled = useCallback(() => {
    advanceLoadProgress(92, 'Rendering initial frames...')
  }, [advanceLoadProgress])

  const handleFirstFramesRendered = useCallback(() => {
    if (sceneReadyRef.current) return
    advanceLoadProgress(100, 'Shop open — welcome in')
    sceneReadyRef.current = true
    setSceneReady(true)
  }, [advanceLoadProgress])

  const handleFlipbookProgress = useCallback((alpha) => {
    const normalized =
      alpha === null || alpha === undefined
        ? null
        : Math.max(0, Math.min(1, alpha))
    if (lastFlipbookAlphaRef.current === normalized) return
    lastFlipbookAlphaRef.current = normalized

    const overlay = flipbookOverlayRef.current
    const card = flipbookCardRef.current

    if (normalized === null) {
      if (overlay) {
        overlay.style.opacity = ''
        overlay.style.visibility = ''
      }
      if (card) {
        card.style.transform = ''
      }
      return
    }

    const scale = 0.86 + 0.14 * normalized
    if (overlay) {
      overlay.style.visibility = normalized > 0.001 ? 'visible' : 'hidden'
      overlay.style.opacity = normalized.toFixed(4)
    }
    if (card) {
      card.style.transform = `scale(${scale.toFixed(4)})`
    }
  }, [])

  useLayoutEffect(() => {
    if (reducedMotion || menuPhase === 'open' || menuPhase === 'closed') {
      handleFlipbookProgress(null)
    }
  }, [reducedMotion, menuPhase, handleFlipbookProgress])

  const closePainting = useCallback(() => {
    const phase = paintingPhaseRef.current
    if (phase === 'open' || phase === 'lifting') {
      audioRef.current?.playMenuLift(false)
      commitPaintingPhase(reducedMotion ? 'closed' : 'returning')
    }
  }, [reducedMotion, commitPaintingPhase])

  const openPainting = useCallback(() => {
    if (introPhaseRef.current !== 'shelf_ready') return
    if (menuPhaseRef.current !== 'closed') return
    if (currentProgressRef.current < 0.80) return
    const phase = paintingPhaseRef.current
    if (phase === 'closed' || phase === 'returning') {
      clearHeadLookKeys()
      audioRef.current?.playMenuLift(true)
      commitPaintingPhase(reducedMotion ? 'open' : 'lifting')
    }
  }, [reducedMotion, clearHeadLookKeys, commitPaintingPhase])

  const handlePaintingLiftComplete = useCallback(() => {
    setPaintingPhase((prev) => {
      if (prev !== 'lifting') return prev
      paintingPhaseRef.current = 'open'
      return 'open'
    })
  }, [])

  const handlePaintingReturnComplete = useCallback(() => {
    setPaintingPhase((prev) => {
      if (prev !== 'returning') return prev
      paintingPhaseRef.current = 'closed'
      return 'closed'
    })
  }, [])

  const beginMenuOpen = useCallback(() => {
    if (introPhaseRef.current !== 'shelf_ready') return
    closePainting()
    headLookTargetRef.current.yaw = 0
    headLookTargetRef.current.pitch = 0
    if (targetProgressRef.current < 1) {
      targetProgressRef.current = 1
    }
    const phase = menuPhaseRef.current
    if (phase === 'closed' || phase === 'returning') {
      audioRef.current?.playMenuLift(true)
      if (!reducedMotion && phase === 'closed') {
        handleFlipbookProgress(0)
      }
      commitMenuPhase(reducedMotion ? 'open' : 'lifting')
    }
  }, [reducedMotion, closePainting, commitMenuPhase, handleFlipbookProgress])

  const openMenu = useCallback(() => {
    if (introPhaseRef.current !== 'shelf_ready') return
    setRequestedSpread(null)
    setRequestedSection(null)
    beginMenuOpen()
  }, [beginMenuOpen])

  const handleOpenMenuSection = useCallback(
    (spreadIndex, sectionId) => {
      if (introPhaseRef.current !== 'shelf_ready') return
      const nextSpread = Number.isFinite(Number(spreadIndex)) ? Number(spreadIndex) : 0
      setRequestedSpread(nextSpread)
      setRequestedSection(sectionId ? String(sectionId) : null)
      setRequestNonce((n) => n + 1)
      beginMenuOpen()
    },
    [beginMenuOpen]
  )

  const closeMenu = useCallback(() => {
    const phase = menuPhaseRef.current
    if (phase === 'open' || phase === 'lifting') {
      audioRef.current?.playMenuLift(false)
      if (!reducedMotion && phase === 'open') {
        handleFlipbookProgress(1)
      }
      commitMenuPhase(reducedMotion ? 'closed' : 'returning')
    }
  }, [reducedMotion, commitMenuPhase, handleFlipbookProgress])

  const toggleMenu = useCallback(() => {
    if (introPhaseRef.current !== 'shelf_ready') return
    const phase = menuPhaseRef.current
    if (phase === 'closed' || phase === 'returning') {
      openMenu()
    } else {
      closeMenu()
    }
  }, [openMenu, closeMenu])

  const handleMenuLiftComplete = useCallback(() => {
    setMenuPhase((prev) => {
      if (prev !== 'lifting') return prev
      menuPhaseRef.current = 'open'
      return 'open'
    })
  }, [])

  const handleMenuReturnComplete = useCallback(() => {
    setMenuPhase((prev) => {
      if (prev !== 'returning') return prev
      menuPhaseRef.current = 'closed'
      return 'closed'
    })
  }, [])

  const jumpToProgress = useCallback(
    (nextValue) => {
      if (introPhaseRef.current !== 'shelf_ready') return
      const clamped = THREE.MathUtils.clamp(nextValue, 0, 1)
      headLookTargetRef.current.yaw = 0
      headLookTargetRef.current.pitch = 0
      if (clamped < 0.8) {
        closeMenu()
        closePainting()
      }
      targetProgressRef.current = clamped
    },
    [closeMenu, closePainting]
  )

  const handleToggleSound = useCallback(async () => {
    await audioRef.current?.toggle()
  }, [])

  const handleVolumeChange = useCallback((channel, value) => {
    audioRef.current?.setChannelVolume(channel, value)
  }, [])

  const handleUnlockAudio = useCallback(() => {
    audioRef.current?.unlockIfGesture()
  }, [])

  const handleToggleRadio = useCallback(async () => {
    await audioRef.current?.toggleRadio()
  }, [])

  const handleNextTrack = useCallback(async () => {
    await audioRef.current?.nextTrack()
  }, [])

  const handlePrevTrack = useCallback(async () => {
    await audioRef.current?.prevTrack()
  }, [])

  const handleChefEvent = useCallback((type) => {
    audioRef.current?.playChefEvent(type)
  }, [])

  const handleChefStirringChange = useCallback((stirring) => {
    audioRef.current?.setChefStirring(stirring)
  }, [])

  const handleCompanionSfx = useCallback((who, opts) => {
    audioRef.current?.playCompanionSfx?.(who, opts)
  }, [])

  const handleBowlInspectSfx = useCallback(() => {
    audioRef.current?.playBowlInspectSfx?.()
  }, [])

  const handleDarumaSfx = useCallback((stage) => {
    audioRef.current?.playDarumaSfx?.(stage)
  }, [])

  const handleDreamTransitionStage = useCallback((stage) => {
    audioRef.current?.setIntroAudioMode?.(stage)
  }, [])

  const handlePassNoren = useCallback(() => {
    audioRef.current?.playNorenRustle()
  }, [])

  const handleIntroFootstep = useCallback(() => {
    audioRef.current?.playIntroFootstep?.()
  }, [])

  const handleIntroLaptopClose = useCallback(() => {
    audioRef.current?.playLaptopClose?.()
  }, [])

  const handleProgressSnapshot = useCallback(
    (val) => {
      const clamped = Math.max(0, Math.min(1, Number(val) || 0))
      audioRef.current?.setSceneProgress(clamped)

      const bar = hudProgressRef.current
      const fill = hudProgressFillRef.current
      if (bar) {
        bar.setAttribute('data-progress', clamped.toFixed(3))
        bar.setAttribute('aria-valuenow', String(Math.round(clamped * 100)))
      }
      if (fill) {
        fill.style.transform = `scaleX(${clamped.toFixed(4)})`
      }

      const nextSeated = clamped >= 0.85
      const nextHeadTurn = clamped >= 0.88
      const nextInspectMenu = clamped >= 0.80
      const nextInteractRadio = clamped >= 0.62

      if (!nextHeadTurn) {
        clearHeadLookKeys()
      }

      if (!nextInspectMenu) {
        clearInspectTooltip()
        inspectHoverSourcesRef.current.clear()
        syncCursor()
      }

      setIsSeated((prev) => (prev === nextSeated ? prev : nextSeated))
      setCanHeadTurn((prev) => (prev === nextHeadTurn ? prev : nextHeadTurn))
      setCanInspectMenu((prev) => (prev === nextInspectMenu ? prev : nextInspectMenu))
      setCanInteractRadio((prev) => (prev === nextInteractRadio ? prev : nextInteractRadio))

      if (clamped < 0.78 && targetProgressRef.current < 0.78) {
        closeMenu()
        closePainting()
      }
    },
    [closeMenu, closePainting, clearHeadLookKeys, clearInspectTooltip, syncCursor]
  )

  const handleSkipIntro = useCallback(() => {
    commitPaintingPhase('closed')
    introPhaseRef.current = 'shelf_ready'
    setIntroPhase('shelf_ready')
    targetProgressRef.current = 0
    currentProgressRef.current = 0
    headLookTargetRef.current = { yaw: 0, pitch: 0 }
    clearHeadLookKeys()
    clearInspectTooltip()
    inspectHoverSourcesRef.current.clear()
    syncCursor()
    setRequestedSpread(null)
    setRequestedSection(null)
    audioRef.current?.setIntroAudioMode?.('shop')
    handleProgressSnapshot(0)
    handleEyelidClosure(0)
    setIntroResetNonce((n) => n + 1)
  }, [clearHeadLookKeys, clearInspectTooltip, syncCursor, handleProgressSnapshot, handleEyelidClosure])

  const handleReplayIntro = useCallback(() => {
    commitMenuPhase('closed')
    commitPaintingPhase('closed')
    handleFlipbookProgress(null)
    targetProgressRef.current = 0
    currentProgressRef.current = 0
    headLookTargetRef.current = { yaw: 0, pitch: 0 }
    clearHeadLookKeys()
    clearInspectTooltip()
    inspectHoverSourcesRef.current.clear()
    syncCursor()
    setRequestedSpread(null)
    setRequestedSection(null)
    audioRef.current?.setIntroAudioMode?.('bedroom')
    handleProgressSnapshot(0)
    const nextPhase = reducedMotion ? 'shelf_ready' : 'intro_blink'
    handleEyelidClosure(nextPhase === 'shelf_ready' ? 0 : 1)
    introPhaseRef.current = nextPhase
    setIntroResetNonce((n) => n + 1)
    setIntroPhase(nextPhase)
  }, [
    commitMenuPhase,
    commitPaintingPhase,
    handleFlipbookProgress,
    clearHeadLookKeys,
    clearInspectTooltip,
    syncCursor,
    handleProgressSnapshot,
    handleEyelidClosure,
    reducedMotion,
  ])

  const handleEnterShop = useCallback(() => jumpToProgress(1), [jumpToProgress])
  const handleBackToShelf = useCallback(() => jumpToProgress(0), [jumpToProgress])

  // Wheel input (non-passive so body never scrolls; ignored during intro or menu)
  useEffect(() => {
    const wrap = canvasWrapRef.current
    if (!wrap) return

    const onWheel = (e) => {
      e.preventDefault()
      if (introPhaseRef.current !== 'shelf_ready') return
      if (menuPhaseRef.current !== 'closed') return
      if (paintingPhaseRef.current !== 'closed') return

      const unitScale =
        e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? window.innerHeight : 1
      const delta = (e.deltaY || e.deltaX) * unitScale
      if (!delta) return

      targetProgressRef.current = THREE.MathUtils.clamp(
        targetProgressRef.current + delta * 0.00055,
        0,
        1
      )
    }

    wrap.addEventListener('wheel', onWheel, { passive: false })
    return () => wrap.removeEventListener('wheel', onWheel)
  }, [])

  // Keyboard navigation + [E] menu inspect toggle
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

      if (introPhaseRef.current !== 'shelf_ready') return

      if (e.key === 'Escape') {
        if (e.defaultPrevented || document.querySelector('[aria-labelledby="offcal-title"]')) {
          return
        }
        if (menuPhaseRef.current === 'open' || menuPhaseRef.current === 'lifting') {
          e.preventDefault()
          closeMenu()
          return
        }
        if (document.querySelector('#ramen-sound-mixer')) {
          return
        }
        if (paintingPhaseRef.current === 'open' || paintingPhaseRef.current === 'lifting') {
          e.preventDefault()
          closePainting()
        }
        return
      }

      if (
        (e.key === 'e' || e.key === 'E') &&
        !e.repeat &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        paintingPhaseRef.current === 'closed' &&
        currentProgressRef.current >= 0.80
      ) {
        e.preventDefault()
        toggleMenu()
        return
      }

      if (menuPhaseRef.current !== 'closed' || paintingPhaseRef.current !== 'closed') return

      const isHeadTurnActive = currentProgressRef.current >= 0.88 && menuPhaseRef.current === 'closed'
      if (isHeadTurnActive) {
        if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
          e.preventDefault()
          headLookKeysRef.current.left = true
          if (!e.repeat) {
            headLookTargetRef.current.yaw = THREE.MathUtils.clamp(
              headLookTargetRef.current.yaw + 0.14,
              -HEAD_YAW_MAX,
              HEAD_YAW_MAX
            )
          }
          return
        }
        if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
          e.preventDefault()
          headLookKeysRef.current.right = true
          if (!e.repeat) {
            headLookTargetRef.current.yaw = THREE.MathUtils.clamp(
              headLookTargetRef.current.yaw - 0.14,
              -HEAD_YAW_MAX,
              HEAD_YAW_MAX
            )
          }
          return
        }
      }

      let step = 0
      if (e.key === 'ArrowDown' || (!isHeadTurnActive && e.key === 'ArrowRight')) {
        step = 0.08
      } else if (
        e.key === 'ArrowUp' ||
        (!isHeadTurnActive && e.key === 'ArrowLeft')
      ) {
        step = -0.08
      } else if (e.key === 'PageDown') step = 0.22
      else if (e.key === 'PageUp') step = -0.22
      else if (e.key === 'Home') {
        e.preventDefault()
        headLookTargetRef.current.yaw = 0
        headLookTargetRef.current.pitch = 0
        targetProgressRef.current = 0
        return
      } else if (e.key === 'End') {
        e.preventDefault()
        targetProgressRef.current = 1
        return
      }

      if (step !== 0) {
        e.preventDefault()
        targetProgressRef.current = THREE.MathUtils.clamp(
          targetProgressRef.current + step,
          0,
          1
        )
      }
    }

    const onKeyUp = (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        headLookKeysRef.current.left = false
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        headLookKeysRef.current.right = false
      }
    }

    const onVisibilityChange = () => {
      if (document.hidden) {
        clearHeadLookKeys()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', clearHeadLookKeys)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', clearHeadLookKeys)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [closeMenu, closePainting, toggleMenu, clearHeadLookKeys])

  // Pointer drag + parallax handlers on canvasWrap
  const handlePointerDown = (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    if (introPhaseRef.current !== 'shelf_ready') return
    if (menuPhaseRef.current !== 'closed') return
    if (paintingPhaseRef.current !== 'closed') return
    if (
      e.pointerType === 'touch' &&
      dragStateRef.current.activeId !== null &&
      dragStateRef.current.activeId !== e.pointerId
    ) {
      return
    }
    dragStateRef.current = {
      activeId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      captured: false,
    }
  }

  const handlePointerMove = (e) => {
    if (introPhaseRef.current !== 'shelf_ready') return
    if (e.pointerType !== 'touch') {
      let rect = canvasRectRef.current
      if (!rect || rect.width <= 0 || rect.height <= 0) {
        rect = canvasWrapRef.current?.getBoundingClientRect() ?? null
        canvasRectRef.current = rect
      }
      if (rect && rect.width > 0 && rect.height > 0) {
        const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1
        const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1)
        pointerParallaxRef.current.x = THREE.MathUtils.clamp(nx, -1, 1)
        pointerParallaxRef.current.y = THREE.MathUtils.clamp(ny, -1, 1)
      }
    }

    const drag = dragStateRef.current
    if (drag.activeId !== e.pointerId) return
    if (menuPhaseRef.current !== 'closed' || paintingPhaseRef.current !== 'closed') return

    const isHeadTurnActive = currentProgressRef.current >= 0.88 && menuPhaseRef.current === 'closed'
    const isTouch = e.pointerType === 'touch'

    if (isHeadTurnActive) {
      const distMoved = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY)
      const shouldCapture = isTouch ? distMoved >= 10 : distMoved > 4
      if (!drag.captured && shouldCapture) {
        drag.captured = true
        try {
          e.currentTarget.setPointerCapture(e.pointerId)
        } catch {
          // Ignore capture failure on synthetic/detached pointers
        }
      }

      if (drag.captured) {
        const dx = e.clientX - drag.lastX
        const dy = e.clientY - drag.lastY
        headLookTargetRef.current.yaw = THREE.MathUtils.clamp(
          headLookTargetRef.current.yaw + dx * 0.0045,
          -HEAD_YAW_MAX,
          HEAD_YAW_MAX
        )
        headLookTargetRef.current.pitch = THREE.MathUtils.clamp(
          headLookTargetRef.current.pitch + dy * 0.0032,
          HEAD_PITCH_MIN,
          HEAD_PITCH_MAX
        )
      }
    } else {
      const totalDy = e.clientY - drag.startY
      const shouldCapture = isTouch ? Math.abs(totalDy) >= 10 : Math.abs(totalDy) > 6
      if (!drag.captured && shouldCapture) {
        drag.captured = true
        try {
          e.currentTarget.setPointerCapture(e.pointerId)
        } catch {
          // Ignore capture failure on synthetic/detached pointers
        }
      }

      if (drag.captured) {
        const dy = drag.lastY - e.clientY
        targetProgressRef.current = THREE.MathUtils.clamp(
          targetProgressRef.current + dy * 0.0022,
          0,
          1
        )
      }
    }

    drag.lastX = e.clientX
    drag.lastY = e.clientY
  }

  const releasePointerDrag = (e) => {
    if (e.pointerType === 'touch') {
      pointerParallaxRef.current.x = 0
      pointerParallaxRef.current.y = 0
    }
    const drag = dragStateRef.current
    if (drag.activeId !== e.pointerId) return
    if (drag.captured) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId)
        }
      } catch {
        // Ignore release errors
      }
    }
    dragStateRef.current = {
      activeId: null,
      startX: 0,
      startY: 0,
      lastX: 0,
      lastY: 0,
      captured: false,
    }
  }

  const handleCanvasCreated = useCallback(({ gl, scene, camera }) => {
    gl.shadowMap.type = THREE.PCFShadowMap
    sceneRef.current = scene
    cameraRef.current = camera
    const canvasEl = gl.domElement

    const onContextLost = (event) => {
      event.preventDefault()
      setWebglLost(true)
      if (!sceneReadyRef.current) {
        sceneReadyRef.current = true
        setSceneReady(true)
      }
    }
    const onContextRestored = () => {
      setWebglLost(false)
    }

    canvasEl.addEventListener('webglcontextlost', onContextLost, false)
    canvasEl.addEventListener('webglcontextrestored', onContextRestored, false)

    if (typeof window !== 'undefined') {
      window.__RAMEN_SCENE_PROBE__ = {
        hasObject(name) {
          return Boolean(sceneRef.current?.getObjectByName(name))
        },
        getPaintingPhase() {
          return paintingPhaseRef.current
        },
        projectWorldPoint(x, y, z) {
          const cam = cameraRef.current
          const rect = canvasWrapRef.current?.getBoundingClientRect()
          if (!cam || !rect || rect.width <= 0 || rect.height <= 0) return null
          cam.updateMatrixWorld()
          SCRATCH_PROBE_VEC.set(x, y, z).project(cam)
          const inView =
            SCRATCH_PROBE_VEC.z >= -1 &&
            SCRATCH_PROBE_VEC.z <= 1 &&
            Math.abs(SCRATCH_PROBE_VEC.x) <= 0.94 &&
            Math.abs(SCRATCH_PROBE_VEC.y) <= 0.94
          return {
            inView,
            ndcX: SCRATCH_PROBE_VEC.x,
            ndcY: SCRATCH_PROBE_VEC.y,
            ndcZ: SCRATCH_PROBE_VEC.z,
            x: rect.left + (SCRATCH_PROBE_VEC.x * 0.5 + 0.5) * rect.width,
            y: rect.top + (-SCRATCH_PROBE_VEC.y * 0.5 + 0.5) * rect.height,
          }
        },
      }
    }

    glCleanupRef.current?.()
    glCleanupRef.current = () => {
      canvasEl.removeEventListener('webglcontextlost', onContextLost, false)
      canvasEl.removeEventListener('webglcontextrestored', onContextRestored, false)
      sceneRef.current = null
      cameraRef.current = null
      if (typeof window !== 'undefined') {
        try {
          delete window.__RAMEN_SCENE_PROBE__
        } catch {
          // Ignore non-configurable fallback
        }
      }
    }
  }, [])

  const radioLit = Boolean(radioState.soundEnabled && radioState.radioPlaying)

  return (
    <main className="ramen" ref={rootRef} data-intro-phase={introPhase}>
      <div
        className="ramen__canvasWrap"
        ref={canvasWrapRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={releasePointerDrag}
        onPointerCancel={releasePointerDrag}
        onPointerLeave={(e) => {
          pointerParallaxRef.current.x = 0
          pointerParallaxRef.current.y = 0
          releasePointerDrag(e)
        }}
      >
        <Canvas
          dpr={adaptiveDpr}
          shadows
          camera={{ fov: 38, near: 0.05, far: 45, position: [-1.22, 1.38, 4.45] }}
          gl={{
            antialias: false,
            stencil: false,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.05,
          }}
          onCreated={handleCanvasCreated}
        >
          {sceneReady && perfMonitorSettled && (
            <PerformanceMonitor
              ms={350}
              iterations={6}
              flipflops={2}
              bounds={PERF_BOUNDS}
              onDecline={handlePerfDecline}
              onIncline={handlePerfIncline}
            />
          )}
          <RamenScene
            targetProgressRef={targetProgressRef}
            currentProgressRef={currentProgressRef}
            framing={framing}
            quality={quality}
            scrollProgress={canInteractRadio && !menuActive ? 0.62 : 0}
            menuOpen={menuActive}
            menuPhase={menuPhase}
            paintingPhase={paintingPhase}
            paintingActive={paintingActive}
            canInspectMenu={canInspectMenu}
            canInspectObjects={canInspectObjects}
            canInteractRadio={canInteractRadio}
            reducedMotion={reducedMotion}
            pointerParallaxRef={pointerParallaxRef}
            headLookTargetRef={headLookTargetRef}
            headLookKeysRef={headLookKeysRef}
            radioPlaying={radioLit}
            trackIndex={radioState.trackIndex}
            introPhase={introPhase}
            introResetNonce={introResetNonce}
            sceneReady={sceneReady}
            menuPromptRef={menuPromptRef}
            onEyelidClosure={handleEyelidClosure}
            onIntroPhaseChange={setIntroPhase}
            onIntroFootstep={handleIntroFootstep}
            onIntroLaptopClose={handleIntroLaptopClose}
            onDreamTransitionStage={handleDreamTransitionStage}
            onOpenMenu={openMenu}
            onOpenMenuSection={handleOpenMenuSection}
            onToggleMenu={toggleMenu}
            onCloseMenu={closeMenu}
            onMenuLiftComplete={handleMenuLiftComplete}
            onMenuReturnComplete={handleMenuReturnComplete}
            onFlipbookProgress={handleFlipbookProgress}
            onOpenPainting={openPainting}
            onClosePainting={closePainting}
            onPaintingLiftComplete={handlePaintingLiftComplete}
            onPaintingReturnComplete={handlePaintingReturnComplete}
            onPaintingHoverChange={handlePaintingHoverChange}
            onProgressSnapshot={handleProgressSnapshot}
            onPassNoren={handlePassNoren}
            onToggleRadio={handleToggleRadio}
            onNextTrack={handleNextTrack}
            onMenuHoverChange={handleMenuHoverChange}
            onRadioHoverChange={handleRadioHoverChange}
            onInspectHoverChange={handleInspectHoverChange}
            onInspectTooltip={handleInspectTooltip}
            onBowlInspectSfx={handleBowlInspectSfx}
            onDarumaSfx={handleDarumaSfx}
            onChefEvent={handleChefEvent}
            onChefStirringChange={handleChefStirringChange}
            onCompanionSfx={handleCompanionSfx}
            onTextureProgress={handleTextureProgress}
            onBaseReady={handleBaseReady}
            onSuspenseMounted={handleSuspenseMounted}
            onShadersCompiled={handleShadersCompiled}
            onFirstFramesRendered={handleFirstFramesRendered}
          />
        </Canvas>
      </div>

      {introPhase !== 'shelf_ready' && (
        <div className="ramenIntro__eyelids" aria-hidden="true">
          <div ref={eyelidsTopRef} className="ramenIntro__eyelid ramenIntro__eyelid--top" />
          <div ref={eyelidsBottomRef} className="ramenIntro__eyelid ramenIntro__eyelid--bottom" />
        </div>
      )}

      <RamenHUD
        introPhase={introPhase}
        isSeated={isSeated}
        canHeadTurn={canHeadTurn}
        canInspectMenu={canInspectMenu}
        currentProgressRef={currentProgressRef}
        progressRef={hudProgressRef}
        progressFillRef={hudProgressFillRef}
        menuPromptRef={menuPromptRef}
        menuOpen={menuActive}
        paintingPhase={paintingPhase}
        paintingActive={paintingActive}
        inspectTooltip={inspectTooltip}
        soundEnabled={radioState.soundEnabled}
        radioState={radioState}
        volumes={radioState.volumes}
        webglLost={webglLost}
        reducedMotion={reducedMotion}
        onEnterShop={handleEnterShop}
        onBackToShelf={handleBackToShelf}
        onOpenMenu={openMenu}
        onToggleMenu={toggleMenu}
        onClosePainting={closePainting}
        onToggleSound={handleToggleSound}
        onVolumeChange={handleVolumeChange}
        onUnlockAudio={handleUnlockAudio}
        onToggleRadio={handleToggleRadio}
        onNextTrack={handleNextTrack}
        onPrevTrack={handlePrevTrack}
        onJumpProgress={jumpToProgress}
        onSkipIntro={handleSkipIntro}
        onReplayIntro={handleReplayIntro}
      />

      <PortfolioFlipbook
        menuPhase={menuPhase}
        isOpen={menuActive}
        canInspectMenu={canInspectMenu}
        requestedSpread={requestedSpread}
        requestedSection={requestedSection}
        requestNonce={requestNonce}
        overlayRef={flipbookOverlayRef}
        cardRef={flipbookCardRef}
        onClose={closeMenu}
        reducedMotion={reducedMotion}
      />

      <RamenLoadingScreen
        progress={loadProgress}
        stageLabel={loadStageLabel}
        ready={sceneReady}
        reducedMotion={reducedMotion}
      />
    </main>
  )
}
