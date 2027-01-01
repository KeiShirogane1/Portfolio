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

export default function RamenExperience() {
  const rootRef = useRef(null)
  const canvasWrapRef = useRef(null)
  const targetProgressRef = useRef(0)
  const currentProgressRef = useRef(0)
  const pointerParallaxRef = useRef({ x: 0, y: 0 })
  const headLookTargetRef = useRef({ yaw: 0, pitch: 0 })
  const headLookKeysRef = useRef({ left: false, right: false })
  const menuPhaseRef = useRef('closed')
  const canvasRectRef = useRef(null)
  const hudProgressRef = useRef(null)
  const hudProgressFillRef = useRef(null)
  const menuHoverRef = useRef(false)
  const radioHoverRef = useRef(false)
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
  const [perfDegraded, setPerfDegraded] = useState(false)
  const [webglLost, setWebglLost] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )

  const menuActive = menuPhase !== 'closed'

  const clearHeadLookKeys = useCallback(() => {
    headLookKeysRef.current.left = false
    headLookKeysRef.current.right = false
  }, [])

  const syncCursor = useCallback(() => {
    const wrap = canvasWrapRef.current
    if (!wrap) return
    const active =
      menuPhaseRef.current === 'closed' &&
      (menuHoverRef.current || radioHoverRef.current)
    wrap.style.cursor = active ? 'pointer' : ''
  }, [])

  const handleMenuHoverChange = useCallback(
    (hovered) => {
      const next = Boolean(hovered)
      if (menuHoverRef.current === next) return
      menuHoverRef.current = next
      syncCursor()
    },
    [syncCursor]
  )

  const handleRadioHoverChange = useCallback(
    (hovered) => {
      const next = Boolean(hovered)
      if (radioHoverRef.current === next) return
      radioHoverRef.current = next
      syncCursor()
    },
    [syncCursor]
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

  useEffect(() => {
    menuPhaseRef.current = menuPhase
    if (menuPhase !== 'closed') {
      clearHeadLookKeys()
    }
    syncCursor()
  }, [menuPhase, clearHeadLookKeys, syncCursor])

  const framing = useMemo(
    () => computeRamenFraming(size.width, size.height),
    [size.width, size.height]
  )

  const quality = useMemo(
    () => computeQualityProfile(framing.isMobile, perfDegraded),
    [framing.isMobile, perfDegraded]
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
    if (!sceneReadyRef.current) return
    setPerfDegraded((prev) => (prev ? prev : true))
  }, [])

  const handlePerfIncline = useCallback(() => {
    if (!sceneReadyRef.current) return
    setPerfDegraded((prev) => (prev ? false : prev))
  }, [])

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
      dragStateRef.current = {
        activeId: null,
        startX: 0,
        startY: 0,
        lastX: 0,
        lastY: 0,
        captured: false,
      }
    }
  }, [introPhase, clearHeadLookKeys])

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

  // Clean up WebGL context listeners on unmount
  useEffect(() => {
    return () => {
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

  const openMenu = useCallback(() => {
    if (introPhaseRef.current !== 'shelf_ready') return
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
  }, [reducedMotion, commitMenuPhase, handleFlipbookProgress])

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
      }
      targetProgressRef.current = clamped
    },
    [closeMenu]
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

  const handleCompanionSfx = useCallback((who) => {
    audioRef.current?.playCompanionSfx(who)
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

      setIsSeated((prev) => (prev === nextSeated ? prev : nextSeated))
      setCanHeadTurn((prev) => (prev === nextHeadTurn ? prev : nextHeadTurn))
      setCanInspectMenu((prev) => (prev === nextInspectMenu ? prev : nextInspectMenu))
      setCanInteractRadio((prev) => (prev === nextInteractRadio ? prev : nextInteractRadio))

      if (clamped < 0.78 && targetProgressRef.current < 0.78) {
        closeMenu()
      }
    },
    [closeMenu, clearHeadLookKeys]
  )

  const handleSkipIntro = useCallback(() => {
    introPhaseRef.current = 'shelf_ready'
    setIntroPhase('shelf_ready')
    targetProgressRef.current = 0
    currentProgressRef.current = 0
    headLookTargetRef.current = { yaw: 0, pitch: 0 }
    clearHeadLookKeys()
    handleProgressSnapshot(0)
    handleEyelidClosure(0)
    setIntroResetNonce((n) => n + 1)
  }, [clearHeadLookKeys, handleProgressSnapshot, handleEyelidClosure])

  const handleReplayIntro = useCallback(() => {
    commitMenuPhase('closed')
    handleFlipbookProgress(null)
    targetProgressRef.current = 0
    currentProgressRef.current = 0
    headLookTargetRef.current = { yaw: 0, pitch: 0 }
    clearHeadLookKeys()
    handleProgressSnapshot(0)
    const nextPhase = reducedMotion ? 'shelf_ready' : 'intro_blink'
    handleEyelidClosure(nextPhase === 'shelf_ready' ? 0 : 1)
    introPhaseRef.current = nextPhase
    setIntroResetNonce((n) => n + 1)
    setIntroPhase(nextPhase)
  }, [
    commitMenuPhase,
    handleFlipbookProgress,
    clearHeadLookKeys,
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
        if (menuPhaseRef.current === 'open' || menuPhaseRef.current === 'lifting') {
          e.preventDefault()
          closeMenu()
        }
        return
      }

      if (
        (e.key === 'e' || e.key === 'E') &&
        !e.repeat &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        currentProgressRef.current >= 0.80
      ) {
        e.preventDefault()
        toggleMenu()
        return
      }

      if (menuPhaseRef.current !== 'closed') return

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
  }, [closeMenu, toggleMenu, clearHeadLookKeys])

  // Pointer drag + parallax handlers on canvasWrap
  const handlePointerDown = (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    if (introPhaseRef.current !== 'shelf_ready') return
    if (menuPhaseRef.current !== 'closed') return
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

    const drag = dragStateRef.current
    if (drag.activeId !== e.pointerId) return
    if (menuPhaseRef.current !== 'closed') return

    const isHeadTurnActive = currentProgressRef.current >= 0.88 && menuPhaseRef.current === 'closed'

    if (isHeadTurnActive) {
      const distMoved = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY)
      if (!drag.captured && distMoved > 4) {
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
      if (!drag.captured && Math.abs(totalDy) > 6) {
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

  const handleCanvasCreated = useCallback(({ gl }) => {
    gl.shadowMap.type = THREE.PCFShadowMap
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

    glCleanupRef.current?.()
    glCleanupRef.current = () => {
      canvasEl.removeEventListener('webglcontextlost', onContextLost, false)
      canvasEl.removeEventListener('webglcontextrestored', onContextRestored, false)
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
          {sceneReady && (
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
            canInspectMenu={canInspectMenu}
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
            onOpenMenu={openMenu}
            onToggleMenu={toggleMenu}
            onCloseMenu={closeMenu}
            onMenuLiftComplete={handleMenuLiftComplete}
            onMenuReturnComplete={handleMenuReturnComplete}
            onFlipbookProgress={handleFlipbookProgress}
            onProgressSnapshot={handleProgressSnapshot}
            onPassNoren={handlePassNoren}
            onToggleRadio={handleToggleRadio}
            onNextTrack={handleNextTrack}
            onMenuHoverChange={handleMenuHoverChange}
            onRadioHoverChange={handleRadioHoverChange}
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
        soundEnabled={radioState.soundEnabled}
        radioState={radioState}
        volumes={radioState.volumes}
        webglLost={webglLost}
        reducedMotion={reducedMotion}
        onEnterShop={handleEnterShop}
        onBackToShelf={handleBackToShelf}
        onOpenMenu={openMenu}
        onToggleMenu={toggleMenu}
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
