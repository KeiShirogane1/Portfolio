import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { profile, about, goals } from '../../data/profile.js'
import { projects } from '../../data/projects.js'
import { skillCategories } from '../../data/skills.js'
import { experience, internshipWork, education } from '../../data/experience.js'
import { certifications } from '../../data/certifications.js'
import { CONTRIBUTION_META, CONTRIBUTION_WINDOWS } from '../../data/contributions-years.js'
import { MANUAL_OFF_GITHUB_NOTES } from '../../data/off-github-notes.js'
import { aiIntro, experiments } from '../../data/ai.js'
import OffActivityModal, {
  applyClientOverrides,
  readLocalOverrides,
} from '../../components/OffActivityModal.jsx'
import '../../styles/oshinagaki.css'

const SNAPSHOT_CACHE_KEY = 'portfolio:contributions:v4'
const SNAPSHOT_CACHE_TTL_MS = 15 * 60 * 1000
const FLIP_DURATION_MS = 420
const WHEEL_DEBOUNCE_MS = 260
const SWIPE_THRESHOLD_PX = 42
const PORTRAIT_HOLD_MS = 3000
const PORTRAIT_FADE_MS = 950
const DAY_MS = 86400000
const HEATMAP_LEVEL_CLASSES = ['is-0', 'is-1', 'is-2', 'is-3', 'is-4']
const WEEKDAY_ROWS = CONTRIBUTION_META.weekdayLabels || ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const SPREADS = [
  { id: 'cover', num: '01', course: '一の膳', label: 'Cover & About', jp: '表紙・紹介' },
  { id: 'activity', num: '02', course: '二の膳', label: 'Activity & Skills', jp: '記録・技術' },
  { id: 'projects', num: '03', course: '三の膳', label: 'QwerNFC & Nexora', jp: '特選・制作' },
  { id: 'craft', num: '04', course: '四の膳', label: 'Experience & Certs', jp: '経歴・資格' },
  { id: 'order', num: '05', course: '五の膳', label: 'Order & Colophon', jp: '注文・奥付' },
]

function isValidSnapshot(data) {
  return Boolean(
    data &&
      Array.isArray(data.windows) &&
      data.windows[0] &&
      Array.isArray(data.windows[0].active) &&
      data.windows[0].active.length > 0 &&
      Number(data.windows[0].total) > 0
  )
}

function hydrateContributionWindow(windowObj) {
  if (!windowObj || !Array.isArray(windowObj.active)) return windowObj
  const existingMap = new Map()
  for (const entry of windowObj.active) {
    if (entry?.date) existingMap.set(entry.date, entry)
  }
  const missingManual = {}
  for (const item of MANUAL_OFF_GITHUB_NOTES) {
    if (!item?.date) continue
    const cur = existingMap.get(item.date)
    if (cur && (cur.count > 0 || cur.offGithub)) continue
    missingManual[item.date] = item.note || 'Off-GitHub development activity'
  }
  const withManual =
    Object.keys(missingManual).length > 0
      ? applyClientOverrides(windowObj, { added: missingManual, removed: [] })
      : windowObj
  const overrides = typeof window !== 'undefined' ? readLocalOverrides() : { added: {}, removed: [] }
  return applyClientOverrides(withManual, overrides)
}

function parseISO(iso) {
  return new Date(`${iso}T00:00:00Z`)
}

function formatShortDate(iso) {
  if (!iso) return ''
  return parseISO(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function dayTitle(day) {
  if (day.offGithub) {
    return `${formatShortDate(day.date)} — ${day.note || 'Off-GitHub activity'}`
  }
  return `${day.count} contribution${day.count === 1 ? '' : 's'} on ${formatShortDate(day.date)}`
}

function summarizeYears(active = []) {
  const totals = new Map()
  for (const day of active) {
    if (!day?.date) continue
    const yr = day.date.slice(0, 4)
    totals.set(yr, (totals.get(yr) || 0) + (Number(day.count) || 0))
  }
  return [...totals.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([year, total]) => ({ year, total }))
}

function buildBlocks(windowObj) {
  if (!windowObj?.windowStart || !windowObj?.windowEnd) return []

  const counts = new Map()
  const levels = new Map()
  const notes = new Map()
  for (const day of windowObj.active || []) {
    if (!day?.date) continue
    counts.set(day.date, day.count || 0)
    levels.set(day.date, day.level || 0)
    if (day.offGithub) notes.set(day.date, day.note || 'Off-GitHub activity')
  }

  const windowStart = parseISO(windowObj.windowStart)
  const windowEnd = parseISO(windowObj.windowEnd)
  if (Number.isNaN(windowStart.getTime()) || Number.isNaN(windowEnd.getTime())) return []

  const lastYear = windowEnd.getUTCFullYear()
  const blocks = []

  for (let year = windowStart.getUTCFullYear(); year <= lastYear; year += 1) {
    const yearStart = new Date(Date.UTC(year, 0, 1))
    const yearEnd = new Date(Date.UTC(year, 11, 31))
    const from = yearStart < windowStart ? windowStart : yearStart
    const to = yearEnd > windowEnd ? windowEnd : yearEnd

    const weeks = []
    let week = null
    for (let d = new Date(from); d <= to; d = new Date(d.getTime() + DAY_MS)) {
      const iso = d.toISOString().slice(0, 10)
      const weekday = d.getUTCDay()
      if (!week || weekday === 0) {
        week = { start: iso, days: Array(7).fill(null) }
        weeks.push(week)
      }
      week.days[weekday] = {
        date: iso,
        count: counts.get(iso) || 0,
        level: levels.get(iso) || 0,
        offGithub: notes.has(iso),
        note: notes.get(iso) || '',
      }
    }
    if (!weeks.length) continue

    const hasWork = (w) => w.days.some((day) => day && (day.count > 0 || day.offGithub))
    let first = weeks.findIndex(hasWork)
    if (first < 0) first = 0
    let last = weeks.length - 1
    if (year !== lastYear) {
      while (last > first && !hasWork(weeks[last])) last -= 1
    }

    const kept = weeks.slice(first, last + 1)
    const months = []
    let previousMonth = ''
    kept.forEach((w, column) => {
      const firstDay = w.days.find(Boolean)
      if (!firstDay) return
      const monthKey = firstDay.date.slice(0, 7)
      if (monthKey === previousMonth) return
      previousMonth = monthKey
      months.push({
        label: parseISO(firstDay.date).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }),
        column,
      })
    })

    blocks.push({ year, weeks: kept, months })
  }

  return blocks
}

function isInteractiveTarget(target) {
  return Boolean(
    target instanceof Element &&
      target.closest('a, button, input, select, textarea, [data-no-flip]')
  )
}

export default memo(function PortfolioFlipbook({
  menuPhase,
  isOpen = false,
  canInspectMenu = false,
  requestedSpread = null,
  requestedSection = null,
  requestNonce = 0,
  overlayRef: externalOverlayRef,
  cardRef: externalCardRef,
  onClose,
  reducedMotion = false,
}) {
  const effectivePhase = menuPhase ?? (isOpen ? 'open' : 'closed')
  const isClosed = effectivePhase === 'closed'
  const isInteractiveOpen = effectivePhase === 'open'
  const isTransitioning = effectivePhase === 'lifting' || effectivePhase === 'returning'
  const shouldRender = canInspectMenu || !isClosed

  const overlayRef = useRef(null)
  const previousFocusRef = useRef(null)
  const spreadRef = useRef(0)
  const flipRef = useRef(null)
  const flipTimerRef = useRef(null)
  const flipCounterRef = useRef(0)
  const lastWheelAtRef = useRef(0)
  const touchStartRef = useRef(null)
  const suppressClickRef = useRef(false)
  const copyTimerRef = useRef(null)
  const skillsHighlightTimerRef = useRef(null)
  const skillsGridRef = useRef(null)
  const portraitHoldTimerRef = useRef(null)
  const portraitFadeTimerRef = useRef(null)
  const hasHydratedContribRef = useRef(false)
  const hasPreloadedImagesRef = useRef(false)

  const setOverlayNode = useCallback(
    (node) => {
      overlayRef.current = node
      if (externalOverlayRef) externalOverlayRef.current = node
    },
    [externalOverlayRef]
  )

  const setCardNode = useCallback(
    (node) => {
      if (externalCardRef) externalCardRef.current = node
    },
    [externalCardRef]
  )

  const [spreadIndex, setSpreadIndex] = useState(0)
  const [flipState, setFlipState] = useState(null)
  const [copiedEmail, setCopiedEmail] = useState(false)
  const [skillsHighlighted, setSkillsHighlighted] = useState(false)
  const [portraitPhase, setPortraitPhase] = useState('painting')
  const [offActivityOpen, setOffActivityOpen] = useState(false)
  const [contribWindow, setContribWindow] = useState(() => {
    const win = hydrateContributionWindow(CONTRIBUTION_WINDOWS[0])
    if (typeof window !== 'undefined') window.__portfolioActiveWindow = win
    return win
  })

  const handleOpenOffActivity = useCallback(() => setOffActivityOpen(true), [])
  const handleCloseOffActivity = useCallback(() => setOffActivityOpen(false), [])

  const clearPortraitTimers = useCallback(() => {
    if (portraitHoldTimerRef.current) {
      window.clearTimeout(portraitHoldTimerRef.current)
      portraitHoldTimerRef.current = null
    }
    if (portraitFadeTimerRef.current) {
      window.clearTimeout(portraitFadeTimerRef.current)
      portraitFadeTimerRef.current = null
    }
  }, [])

  const handlePortraitClick = useCallback(() => {
    clearPortraitTimers()
    setPortraitPhase('photo')
    portraitHoldTimerRef.current = window.setTimeout(() => {
      portraitHoldTimerRef.current = null
      if (reducedMotion) {
        setPortraitPhase('painting')
        return
      }
      setPortraitPhase('fading')
      portraitFadeTimerRef.current = window.setTimeout(() => {
        portraitFadeTimerRef.current = null
        setPortraitPhase('painting')
      }, PORTRAIT_FADE_MS)
    }, PORTRAIT_HOLD_MS)
  }, [clearPortraitTimers, reducedMotion])

  // Enforce inert on hidden/transitioning flipbook shell (or while OffActivityModal is open)
  useLayoutEffect(() => {
    const node = overlayRef.current
    if (!node) return
    node.inert = !isInteractiveOpen || offActivityOpen
  }, [isInteractiveOpen, offActivityOpen, shouldRender])

  // Save active focus, focus dialog on open, and restore on close if still connected
  useEffect(() => {
    if (!isInteractiveOpen) return undefined
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    overlayRef.current?.focus({ preventScroll: true })
    return () => {
      const prev = previousFocusRef.current
      previousFocusRef.current = null
      if (prev && prev.isConnected && typeof prev.focus === 'function') {
        prev.focus({ preventScroll: true })
      }
    }
  }, [isInteractiveOpen])

  // Reset spread, portrait reveal, and modal when closed so every fresh open starts cleanly
  useEffect(() => {
    if (isClosed) {
      if (flipTimerRef.current) {
        window.clearTimeout(flipTimerRef.current)
        flipTimerRef.current = null
      }
      if (skillsHighlightTimerRef.current) {
        window.clearTimeout(skillsHighlightTimerRef.current)
        skillsHighlightTimerRef.current = null
      }
      clearPortraitTimers()
      spreadRef.current = 0
      flipRef.current = null
      setSpreadIndex(0)
      setFlipState(null)
      setCopiedEmail(false)
      setSkillsHighlighted(false)
      setPortraitPhase('painting')
      setOffActivityOpen(false)
    }
  }, [isClosed, clearPortraitTimers])

  // Apply Kifuda section spread jumps cleanly on lift/open without being clobbered by isClosed
  useLayoutEffect(() => {
    if (effectivePhase === 'closed') return
    if (requestedSpread === null || requestedSpread === undefined) return
    const next = Math.max(0, Math.min(SPREADS.length - 1, Number(requestedSpread) || 0))
    if (flipTimerRef.current) {
      window.clearTimeout(flipTimerRef.current)
      flipTimerRef.current = null
    }
    spreadRef.current = next
    flipRef.current = null
    setSpreadIndex(next)
    setFlipState(null)
  }, [requestNonce, isInteractiveOpen, effectivePhase, requestedSpread])

  // Focus/scroll Skills grid when opened via Skills Kifuda plaque
  useEffect(() => {
    if (!isInteractiveOpen) return undefined
    if (requestedSection !== 'skills' || requestedSpread !== 1) return undefined

    const skillsEl = skillsGridRef.current
    if (skillsEl) {
      skillsEl.scrollIntoView?.({ block: 'nearest', behavior: 'auto' })
      skillsEl.focus?.({ preventScroll: true })
    }
    setSkillsHighlighted(true)
    if (skillsHighlightTimerRef.current) {
      window.clearTimeout(skillsHighlightTimerRef.current)
    }
    skillsHighlightTimerRef.current = window.setTimeout(() => {
      skillsHighlightTimerRef.current = null
      setSkillsHighlighted(false)
    }, 1500)
    return undefined
  }, [isInteractiveOpen, requestedSection, requestedSpread, requestNonce])

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (flipTimerRef.current) window.clearTimeout(flipTimerRef.current)
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current)
      if (skillsHighlightTimerRef.current) window.clearTimeout(skillsHighlightTimerRef.current)
      clearPortraitTimers()
    }
  }, [clearPortraitTimers])

  // Keep global active window synced and reflect OffActivityModal updates immediately
  useEffect(() => {
    if (typeof window !== 'undefined' && contribWindow) {
      window.__portfolioActiveWindow = contribWindow
    }
  }, [contribWindow])

  useEffect(() => {
    const onUpdated = (event) => {
      if (event.detail?.window) {
        const nextWin = event.detail.window
        window.__portfolioActiveWindow = nextWin
        setContribWindow(nextWin)
      }
    }
    window.addEventListener('portfolio:contributions-updated', onUpdated)
    return () => window.removeEventListener('portfolio:contributions-updated', onUpdated)
  }, [])

  // Defer live GitHub contribution hydration until 'open' so 'lifting' suffers zero fetch/decode hitch
  useEffect(() => {
    if (!isInteractiveOpen || hasHydratedContribRef.current) return undefined
    let active = true
    const controller = new AbortController()

    const applyData = (data) => {
      if (!active || !isValidSnapshot(data)) return
      hasHydratedContribRef.current = true
      const nextWin = hydrateContributionWindow(data.windows[0])
      window.__portfolioActiveWindow = nextWin
      setContribWindow(nextWin)
    }

    try {
      const raw = window.sessionStorage.getItem(SNAPSHOT_CACHE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (
          parsed &&
          Date.now() - Number(parsed.cachedAt || 0) < SNAPSHOT_CACHE_TTL_MS &&
          isValidSnapshot(parsed.data)
        ) {
          applyData(parsed.data)
          return () => {
            active = false
            controller.abort()
          }
        }
      }
    } catch {
      // Ignore storage errors
    }

    fetch('/api/contributions?v=4', {
      cache: 'no-store',
      signal: controller.signal,
      headers: { accept: 'application/json' },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !isValidSnapshot(data)) return
        applyData(data)
        try {
          window.sessionStorage.setItem(
            SNAPSHOT_CACHE_KEY,
            JSON.stringify({ cachedAt: Date.now(), data })
          )
        } catch {
          // Ignore storage errors
        }
      })
      .catch(() => {
        // Keep bundled fallback silently (offline / Vite dev without Worker)
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [isInteractiveOpen])

  // Auto-scroll horizontal Activity Bowl calendar to latest weeks (Dec 2026 & 2027) when Spread 2 opens
  useEffect(() => {
    if (!isInteractiveOpen) return undefined
    const showingActivity = spreadIndex === 1 || flipState?.to === 1
    if (!showingActivity) return undefined
    const rafId = window.requestAnimationFrame(() => {
      const root = overlayRef.current
      if (!root) return
      root.querySelectorAll('.oshinagaki__contribGraph').forEach((el) => {
        el.scrollLeft = el.scrollWidth
      })
    })
    return () => window.cancelAnimationFrame(rafId)
  }, [isInteractiveOpen, spreadIndex, flipState, contribWindow])

  // Pre-decode portrait & project images as soon as menu opens so flips/clicks never flash blank
  useEffect(() => {
    if (!isInteractiveOpen || hasPreloadedImagesRef.current) return undefined
    hasPreloadedImagesRef.current = true
    const sources = [
      '/images/chef-portrait-painting.jpg',
      '/images/chef-portrait-photo.jpg',
      ...projects.map((item) => item.cardImage || item.images?.[0]).filter(Boolean),
    ]
    for (const src of sources) {
      const img = new Image()
      img.decoding = 'async'
      img.src = src
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {})
      }
    }
    return undefined
  }, [isInteractiveOpen])

  const goToSpread = useCallback(
    (targetIdx) => {
      const next = Math.max(0, Math.min(SPREADS.length - 1, targetIdx))
      let base = spreadRef.current

      if (flipRef.current) {
        base = flipRef.current.to
        if (flipTimerRef.current) {
          window.clearTimeout(flipTimerRef.current)
          flipTimerRef.current = null
        }
      }

      if (next === base) {
        spreadRef.current = base
        flipRef.current = null
        setSpreadIndex(base)
        setFlipState(null)
        return
      }

      if (reducedMotion) {
        spreadRef.current = next
        flipRef.current = null
        setSpreadIndex(next)
        setFlipState(null)
        return
      }

      const dir = next > base ? 'next' : 'prev'
      const id = ++flipCounterRef.current
      const nextFlip = { id, dir, from: base, to: next }

      spreadRef.current = base
      flipRef.current = nextFlip
      setSpreadIndex(base)
      setFlipState(nextFlip)

      flipTimerRef.current = window.setTimeout(() => {
        spreadRef.current = next
        flipRef.current = null
        flipTimerRef.current = null
        setSpreadIndex(next)
        setFlipState(null)
      }, FLIP_DURATION_MS)
    },
    [reducedMotion]
  )

  const stepSpread = useCallback(
    (delta) => {
      const effectiveBase = flipRef.current ? flipRef.current.to : spreadRef.current
      const next = effectiveBase + delta
      if (next < 0 || next >= SPREADS.length) return
      goToSpread(next)
    },
    [goToSpread]
  )

  // Wheel navigation when open (yields to inner .oshinagaki__pageScroll & horizontal .oshinagaki__contribGraph)
  useEffect(() => {
    if (!isInteractiveOpen || offActivityOpen) return undefined
    const node = overlayRef.current
    if (!node) return undefined

    const onWheel = (e) => {
      const verticalPrimary = Math.abs(e.deltaY) >= Math.abs(e.deltaX)
      const contribHost =
        e.target instanceof Element ? e.target.closest('.oshinagaki__contribGraph') : null

      if (
        contribHost &&
        contribHost.scrollWidth > contribHost.clientWidth + 2 &&
        (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey)
      ) {
        return
      }

      const scrollHost =
        e.target instanceof Element ? e.target.closest('.oshinagaki__pageScroll') : null

      if (
        verticalPrimary &&
        scrollHost &&
        scrollHost.scrollHeight > scrollHost.clientHeight + 2 &&
        Math.abs(e.deltaY) >= 4
      ) {
        const canScrollDown =
          e.deltaY > 0 &&
          scrollHost.scrollTop + scrollHost.clientHeight < scrollHost.scrollHeight - 2
        const canScrollUp = e.deltaY < 0 && scrollHost.scrollTop > 2
        if (canScrollDown || canScrollUp) {
          return
        }
      }

      e.preventDefault()
      const delta = verticalPrimary ? e.deltaY : e.deltaX
      if (Math.abs(delta) < 4) return

      const now = performance.now()
      if (now - lastWheelAtRef.current < WHEEL_DEBOUNCE_MS) return
      lastWheelAtRef.current = now

      stepSpread(delta > 0 ? 1 : -1)
    }

    node.addEventListener('wheel', onWheel, { passive: false })
    return () => node.removeEventListener('wheel', onWheel)
  }, [isInteractiveOpen, offActivityOpen, stepSpread])

  // Keyboard navigation when open
  useEffect(() => {
    if (!isInteractiveOpen) return undefined

    const onKeyDown = (e) => {
      if (offActivityOpen || e.defaultPrevented) return

      if (e.key === 'Tab') {
        const root = overlayRef.current
        if (!root) return
        const candidates = root.querySelectorAll(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
        const focusables = Array.from(candidates).filter(
          (el) => !el.closest('[aria-hidden="true"]')
        )
        if (focusables.length === 0) {
          e.preventDefault()
          root.focus({ preventScroll: true })
          return
        }
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        const active = document.activeElement
        if (e.shiftKey) {
          if (!root.contains(active) || active === root || active === first) {
            e.preventDefault()
            last.focus()
          }
        } else if (!root.contains(active) || active === last) {
          e.preventDefault()
          first.focus()
        }
        return
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return
      const tag = e.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

      if (e.key === 'ArrowRight') {
        e.preventDefault()
        stepSpread(1)
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        stepSpread(-1)
      } else if (e.key === 'Home') {
        e.preventDefault()
        goToSpread(0)
      } else if (e.key === 'End') {
        e.preventDefault()
        goToSpread(SPREADS.length - 1)
      } else if (e.key === 'Escape') {
        e.preventDefault()
        onClose?.()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isInteractiveOpen, offActivityOpen, stepSpread, goToSpread, onClose])

  const handleCopyEmail = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(profile.email)
      setCopiedEmail(true)
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current)
      copyTimerRef.current = window.setTimeout(() => setCopiedEmail(false), 2200)
    } catch {
      setCopiedEmail(false)
    }
  }, [])

  const projectMap = useMemo(() => {
    const map = new Map()
    for (const item of projects) map.set(item.id, item)
    return map
  }, [])

  const yearTotals = useMemo(
    () => summarizeYears(contribWindow?.active),
    [contribWindow]
  )

  const contribBlocks = useMemo(
    () => buildBlocks(contribWindow),
    [contribWindow]
  )

  if (!shouldRender) return null

  const activeDotIndex = flipState ? flipState.to : spreadIndex
  const underLeftIdx = flipState
    ? flipState.dir === 'next'
      ? flipState.from
      : flipState.to
    : spreadIndex
  const underRightIdx = flipState
    ? flipState.dir === 'next'
      ? flipState.to
      : flipState.from
    : spreadIndex
  const sheetFrontIdx = flipState
    ? flipState.dir === 'next'
      ? flipState.from
      : flipState.to
    : spreadIndex
  const sheetBackIdx = flipState
    ? flipState.dir === 'next'
      ? flipState.to
      : flipState.from
    : spreadIndex

  const handleTouchStart = (e) => {
    if (
      e.touches.length !== 1 ||
      (e.target instanceof Element && e.target.closest('.oshinagaki__contribGraph'))
    ) {
      touchStartRef.current = null
      return
    }
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    }
  }

  const handleTouchEnd = (e) => {
    const start = touchStartRef.current
    touchStartRef.current = null
    if (!start || e.changedTouches.length === 0) return
    if (e.target instanceof Element && e.target.closest('.oshinagaki__contribGraph')) return

    const dx = e.changedTouches[0].clientX - start.x
    const dy = e.changedTouches[0].clientY - start.y
    if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy)) {
      suppressClickRef.current = true
      window.setTimeout(() => {
        suppressClickRef.current = false
      }, 280)
      stepSpread(dx < 0 ? 1 : -1)
    }
  }

  const handlePageClick = (delta) => (e) => {
    if (suppressClickRef.current) return
    if (isInteractiveTarget(e.target)) return
    stepSpread(delta)
  }

  const renderLeftPage = (idx) => {
    switch (idx) {
      case 0:
        return (
          <div className="oshinagaki__pageInner">
            <div className="oshinagaki__frame oshinagaki__coverCard">
              <header className="oshinagaki__head oshinagaki__coverHead">
                <div className="oshinagaki__coverTag">
                  <span className="oshinagaki__coverJp" lang="ja">
                    お品書き
                  </span>
                  <span className="oshinagaki__coverBrand">SHIROGANE PORTFOLIO</span>
                </div>
                <div className="oshinagaki__headRight">
                  <span className="oshinagaki__hanko" lang="ja" aria-hidden="true">
                    白銀
                  </span>
                </div>
              </header>

              <div className="oshinagaki__pageScroll oshinagaki__coverScroll">
                <button
                  type="button"
                  className={`oshinagaki__portraitBtn is-${portraitPhase}`}
                  data-no-flip="true"
                  data-portrait-phase={portraitPhase}
                  onClick={handlePortraitClick}
                  aria-label="Chef portrait painting — click to view original image"
                >
                  <span className="oshinagaki__portraitFrame">
                    <img
                      src="/images/chef-portrait-painting.jpg"
                      alt="Japanese sumi-e ink portrait of Mark John Rey F. Mana-ay"
                      className="oshinagaki__portraitImg oshinagaki__portraitImg--painting"
                      loading="eager"
                      decoding="async"
                    />
                    <img
                      src="/images/chef-portrait-photo.jpg"
                      alt="Original portrait photograph of Mark John Rey F. Mana-ay"
                      className="oshinagaki__portraitImg oshinagaki__portraitImg--photo"
                      loading="eager"
                      decoding="async"
                    />
                    <span className="oshinagaki__portraitWash" aria-hidden="true" />
                    <span className="oshinagaki__portraitTooltip" role="tooltip">
                      Click to view original image
                    </span>
                    <span className="oshinagaki__portraitTouchCue" aria-hidden="true">
                      Tap photo
                    </span>
                  </span>
                </button>

                <div className="oshinagaki__coverIdentity">
                  <h2 className="oshinagaki__coverName">{profile.name.toUpperCase()}</h2>
                  <p className="oshinagaki__coverRole">{profile.resumeHeadline}</p>
                  <span className="oshinagaki__openPill">
                    <span className="oshinagaki__openDot" aria-hidden="true" />
                    OPEN TO OJT / INTERNSHIP
                  </span>
                  <p className="oshinagaki__coverTagline">{profile.tagline}</p>
                </div>

                <dl className="oshinagaki__coverMeta">
                  <div className="oshinagaki__coverLeader">
                    <dt className="oshinagaki__coverKey">STATUS</dt>
                    <dd className="oshinagaki__coverVal">{profile.status}</dd>
                  </div>
                  <div className="oshinagaki__coverLeader">
                    <dt className="oshinagaki__coverKey">LOCATION</dt>
                    <dd className="oshinagaki__coverVal">{profile.location}</dd>
                  </div>
                  <div className="oshinagaki__coverLeader">
                    <dt className="oshinagaki__coverKey">EDUCATION</dt>
                    <dd className="oshinagaki__coverVal">{education.school}</dd>
                  </div>
                </dl>

                <div className="oshinagaki__coverActions">
                  <a
                    className="flipbook__btn flipbook__btn--vermilion"
                    href={profile.resumeHref}
                    download={profile.resumeFileName}
                    data-no-flip="true"
                  >
                    Download Resume PDF
                  </a>
                  <span className="oshinagaki__coverUpdated">
                    Updated {profile.resumeUpdated}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )

      case 1: {
        const accounts = contribWindow?.accounts || []
        const bestDay = contribWindow?.bestDay
        const offGithubDays = contribWindow?.offGithubDays ?? 0
        return (
          <div className="oshinagaki__pageInner">
            <div className="oshinagaki__frame">
              <header className="oshinagaki__head">
                <div className="oshinagaki__headLeft">
                  <span className="oshinagaki__courseJp" lang="ja">
                    二の膳 · 開発記録
                  </span>
                  <h2 className="oshinagaki__title">Activity Bowl</h2>
                </div>
                <div className="oshinagaki__headRight">
                  <span className="oshinagaki__folio">
                    {contribWindow.windowStart.slice(0, 4)}–{contribWindow.windowEnd.slice(0, 4)}
                  </span>
                  <button
                    type="button"
                    className="oshinagaki__stealthAdd"
                    lang="ja"
                    data-no-flip="true"
                    aria-label="Edit Off-GitHub activity"
                    onClick={handleOpenOffActivity}
                  >
                    追加
                  </button>
                </div>
              </header>

              <div className="oshinagaki__pageScroll">
                <div className="oshinagaki__statHero">
                  <div>
                    <span className="oshinagaki__statBig">
                      {Number(contribWindow.total || 0).toLocaleString('en-US')}
                    </span>
                    <span className="oshinagaki__statUnit">
                      GitHub contributions · {contribWindow.activeDays} active days
                    </span>
                  </div>
                  {bestDay ? (
                    <div className="oshinagaki__statBest">
                      <span className="oshinagaki__metaKey">Busiest day</span>
                      <strong className="oshinagaki__metaStrong">
                        {bestDay.count} on {formatShortDate(bestDay.date)}
                      </strong>
                    </div>
                  ) : null}
                </div>

                <div className="oshinagaki__heatmapCard">
                  <div className="oshinagaki__heatmapHead">
                    <span className="oshinagaki__heatmapTitle">
                      {formatShortDate(contribWindow.windowStart)} –{' '}
                      {formatShortDate(contribWindow.windowEnd)}
                    </span>
                    <div className="oshinagaki__heatmapLegend" aria-hidden="true">
                      <span>Less</span>
                      {HEATMAP_LEVEL_CLASSES.map((lvl) => (
                        <span
                          key={lvl}
                          className={`oshinagaki__heatCell oshinagaki__heatCell--legend ${lvl}`}
                        />
                      ))}
                      <span>More</span>
                      <span
                        className="oshinagaki__heatCell oshinagaki__heatCell--legend is-off"
                        title="Off-GitHub local activity"
                      />
                    </div>
                  </div>
                  <div
                    className="oshinagaki__contribGraph"
                    data-no-flip="true"
                    role="region"
                    aria-label={`Contribution calendar from ${formatShortDate(
                      contribWindow.windowStart
                    )} to ${formatShortDate(contribWindow.windowEnd)}`}
                  >
                    <div className="oshinagaki__contribBlocks">
                      {contribBlocks.map((block) => (
                        <div key={block.year} className="oshinagaki__contribBlock">
                          <div className="oshinagaki__contribBlockHead">
                            <span className="oshinagaki__contribYear">{block.year}</span>
                          </div>
                          <div
                            className="oshinagaki__contribMonths"
                            style={{ '--block-cols': block.weeks.length }}
                          >
                            {block.months.map((m) => (
                              <span
                                key={`${block.year}-${m.label}-${m.column}`}
                                className="oshinagaki__contribMonth"
                                style={{ gridColumn: m.column + 2 }}
                              >
                                {m.label}
                              </span>
                            ))}
                          </div>
                          <div className="oshinagaki__contribBody">
                            <div className="oshinagaki__contribWeekdays" aria-hidden="true">
                              {WEEKDAY_ROWS.map((lbl) => (
                                <span key={lbl} className="oshinagaki__contribWeekday">
                                  {lbl}
                                </span>
                              ))}
                            </div>
                            <div className="oshinagaki__contribGrid">
                              {block.weeks.map((week, colIdx) => (
                                <div key={week.start || colIdx} className="oshinagaki__contribWeek">
                                  {week.days.map((day, rowIdx) =>
                                    day ? (
                                      <span
                                        key={day.date}
                                        data-date={day.date}
                                        className={`oshinagaki__heatCell ${
                                          day.offGithub
                                            ? 'is-off'
                                            : HEATMAP_LEVEL_CLASSES[day.level] || 'is-0'
                                        }`}
                                        title={dayTitle(day)}
                                        aria-label={dayTitle(day)}
                                      />
                                    ) : (
                                      <span
                                        key={`pad-${colIdx}-${rowIdx}`}
                                        className="oshinagaki__heatCell is-empty"
                                      />
                                    )
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="oshinagaki__accountsGrid">
                  {accounts.map((acc) => (
                    <a
                      key={acc.login}
                      href={`https://github.com/${acc.login}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="oshinagaki__accountCard"
                      data-no-flip="true"
                    >
                      <span className="oshinagaki__accountLogin">{acc.login}</span>
                      <span className="oshinagaki__accountRole">{acc.label}</span>
                      <strong className="oshinagaki__accountTotal">
                        {Number(acc.total || 0).toLocaleString('en-US')}
                      </strong>
                    </a>
                  ))}
                </div>

                <div className="oshinagaki__yearStrip" aria-label="Yearly contribution totals">
                  {yearTotals.map((item) => (
                    <div key={item.year} className="oshinagaki__yearCell">
                      <span className="oshinagaki__yearLabel">{item.year}</span>
                      <strong className="oshinagaki__yearVal">
                        {item.total.toLocaleString('en-US')}
                      </strong>
                    </div>
                  ))}
                </div>

                <div className="oshinagaki__chefNote">
                  <div className="oshinagaki__chefNoteTop">
                    <span className="oshinagaki__chefNoteLabel" lang="ja">
                      店主の一言 · Chef&apos;s Note
                    </span>
                    <span className="oshinagaki__chefNoteBadge">
                      Off-GitHub · {offGithubDays} {offGithubDays === 1 ? 'day' : 'days'}
                    </span>
                  </div>
                  <p className="oshinagaki__chefNoteText">
                    {offGithubDays} {offGithubDays === 1 ? 'day' : 'days'} of verified local
                    QwerNFC &amp; TimeCapsule commits, UI builds, and architecture work outside
                    public GitHub push history.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )
      }

      case 2: {
        const greview = projectMap.get('greview')
        const timecapsule = projectMap.get('timecapsule')
        const featured = [greview, timecapsule].filter(Boolean)
        return (
          <div className="oshinagaki__pageInner">
            <div className="oshinagaki__frame">
              <header className="oshinagaki__head">
                <div className="oshinagaki__headLeft">
                  <span className="oshinagaki__courseJp" lang="ja">
                    三の膳 · 特選メニュー
                  </span>
                  <h2 className="oshinagaki__title">Chef&apos;s Specials</h2>
                </div>
                <div className="oshinagaki__headRight">
                  <span className="oshinagaki__hanko" lang="ja" aria-hidden="true">
                    特選
                  </span>
                </div>
              </header>

              <div className="oshinagaki__pageScroll">
                <div className="oshinagaki__featuredList">
                  {featured.map((proj) => (
                    <article key={proj.id} className="oshinagaki__featureCard">
                      <div className="oshinagaki__thumbWrap">
                        <img
                          src={proj.cardImage || proj.images[0]}
                          alt={`${proj.title} application showcase`}
                          className="oshinagaki__thumbImg"
                          loading="eager"
                          decoding="async"
                        />
                      </div>
                      <div className="oshinagaki__itemTop">
                        <h3 className="oshinagaki__itemTitle">{proj.title}</h3>
                        <span className="oshinagaki__statusBadge">{proj.status}</span>
                      </div>
                      <p className="oshinagaki__itemDesc">{proj.summary}</p>
                      <div className="oshinagaki__tagRow">
                        {proj.technologies.slice(0, 5).map((tech) => (
                          <span key={tech} className="oshinagaki__noteTag">
                            {tech}
                          </span>
                        ))}
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )
      }

      case 3:
        return (
          <div className="oshinagaki__pageInner">
            <div className="oshinagaki__frame">
              <header className="oshinagaki__head">
                <div className="oshinagaki__headLeft">
                  <span className="oshinagaki__courseJp" lang="ja">
                    四の膳 · 修行とAI工房
                  </span>
                  <h2 className="oshinagaki__title">Kitchen Service &amp; AI Lab</h2>
                </div>
                <div className="oshinagaki__headRight">
                  <span className="oshinagaki__folio">04</span>
                </div>
              </header>

              <div className="oshinagaki__pageScroll">
                <section className="oshinagaki__entryCard">
                  <div className="oshinagaki__itemTop">
                    <h3 className="oshinagaki__itemTitle">{experience.workplace}</h3>
                    <span className="oshinagaki__statusBadge">{experience.duration}</span>
                  </div>
                  <p className="oshinagaki__itemSub">{experience.role}</p>
                  <div className="oshinagaki__tagRow">
                    {experience.skills.map((s) => (
                      <span key={s.label} className="oshinagaki__noteTag">
                        {s.label}
                      </span>
                    ))}
                  </div>
                </section>

                <section className="oshinagaki__entryCard">
                  <div className="oshinagaki__itemTop">
                    <h3 className="oshinagaki__itemTitle">{internshipWork.title}</h3>
                    <span className="oshinagaki__statusBadge">Internship</span>
                  </div>
                  <p className="oshinagaki__itemDesc">{internshipWork.context}</p>
                </section>

                <section className="oshinagaki__entryCard">
                  <div className="oshinagaki__itemTop">
                    <h3 className="oshinagaki__itemTitle">{aiIntro.heading}</h3>
                    <span className="oshinagaki__folio">5 experiments</span>
                  </div>
                  <ul className="oshinagaki__expList">
                    {experiments.map((exp) => (
                      <li key={exp.index} className="oshinagaki__expItem">
                        <div className="oshinagaki__expRow">
                          <span className="oshinagaki__expNum">{exp.index}</span>
                          <span className="oshinagaki__expTitle">{exp.title}</span>
                        </div>
                        <div className="oshinagaki__tagRow">
                          {exp.tags.map((tag) => (
                            <span key={tag} className="oshinagaki__noteTag">
                              {tag}
                            </span>
                          ))}
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
            </div>
          </div>
        )

      case 4:
        return (
          <div className="oshinagaki__pageInner">
            <div className="oshinagaki__frame">
              <header className="oshinagaki__head">
                <div className="oshinagaki__headLeft">
                  <span className="oshinagaki__courseJp" lang="ja">
                    五の膳 · ご注文
                  </span>
                  <h2 className="oshinagaki__title">Place an Order</h2>
                </div>
                <div className="oshinagaki__headRight">
                  <span className="oshinagaki__folio">05</span>
                </div>
              </header>

              <div className="oshinagaki__pageScroll">
                <div className="oshinagaki__contactCard">
                  <span className="oshinagaki__metaKey">Direct email</span>
                  <a
                    href={`mailto:${profile.email}`}
                    className="oshinagaki__emailLink"
                    data-no-flip="true"
                  >
                    {profile.email}
                  </a>
                  <div className="oshinagaki__contactRow">
                    <button
                      type="button"
                      className="flipbook__btn flipbook__btn--outline"
                      onClick={handleCopyEmail}
                      data-no-flip="true"
                    >
                      {copiedEmail ? 'Copied!' : 'Copy Email'}
                    </button>
                    <span className="oshinagaki__liveNote" aria-live="polite">
                      {copiedEmail ? 'Address copied to clipboard' : 'Fastest response channel'}
                    </span>
                  </div>
                </div>

                <div className="oshinagaki__contactCard">
                  <span className="oshinagaki__metaKey">GitHub &amp; Public Code</span>
                  <a
                    href="https://github.com/KeiShirogane1/Nexora"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="oshinagaki__textLink"
                    data-no-flip="true"
                  >
                    github.com/KeiShirogane1/Nexora
                  </a>
                  <p className="oshinagaki__itemDesc">
                    Accounts: KeiShirogane1 &amp; TheNFCGuy. QwerNFC repositories remain private.
                  </p>
                </div>

                <div className="oshinagaki__orderActions">
                  <a
                    className="flipbook__btn flipbook__btn--vermilion"
                    href={profile.resumeHref}
                    download={profile.resumeFileName}
                    data-no-flip="true"
                  >
                    Download Resume PDF
                  </a>
                </div>

                <div className="oshinagaki__chefNote">
                  <div className="oshinagaki__chefNoteTop">
                    <span className="oshinagaki__chefNoteLabel" lang="ja">
                      店主の一言 · Chef&apos;s Special
                    </span>
                    <span className="oshinagaki__chefNoteBadge">{profile.location}</span>
                  </div>
                  <p className="oshinagaki__chefNoteText">{profile.status}.</p>
                </div>
              </div>
            </div>
          </div>
        )

      default:
        return null
    }
  }

  const renderRightPage = (idx) => {
    switch (idx) {
      case 0:
        return (
          <div className="oshinagaki__pageInner">
            <div className="oshinagaki__frame">
              <header className="oshinagaki__head">
                <div className="oshinagaki__headLeft">
                  <span className="oshinagaki__courseJp" lang="ja">
                    一の膳 · 店主紹介
                  </span>
                  <h2 className="oshinagaki__title">About the Chef</h2>
                </div>
                <div className="oshinagaki__headRight">
                  <span className="oshinagaki__hanko" lang="ja" aria-hidden="true">
                    お品書き
                  </span>
                </div>
              </header>

              <div className="oshinagaki__pageScroll">
                <h3 className="oshinagaki__subHeading">{about.heading}</h3>
                <p className="oshinagaki__leadCopy">{about.intro}</p>
                <p className="oshinagaki__bodyCopy">{about.paragraphs[2]}</p>

                <dl className="oshinagaki__leaderList">
                  {about.facts.map((fact) => (
                    <div key={fact.label} className="oshinagaki__leaderRow">
                      <dt className="oshinagaki__leaderKey">{fact.label}</dt>
                      <span className="oshinagaki__leaderDots" aria-hidden="true" />
                      <dd className="oshinagaki__leaderVal">{fact.value}</dd>
                    </div>
                  ))}
                </dl>

                <div className="oshinagaki__chefNote">
                  <div className="oshinagaki__chefNoteTop">
                    <span className="oshinagaki__chefNoteLabel" lang="ja">
                      店主の一言 · Current Focus
                    </span>
                    <span className="oshinagaki__chefNoteBadge">Open to work</span>
                  </div>
                  <ul className="oshinagaki__goalsList">
                    {goals.map((goal) => (
                      <li key={goal}>{goal}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        )

      case 1:
        return (
          <div className="oshinagaki__pageInner">
            <div className="oshinagaki__frame">
              <header className="oshinagaki__head">
                <div className="oshinagaki__headLeft">
                  <span className="oshinagaki__courseJp" lang="ja">
                    二の膳 · 技術献立
                  </span>
                  <h2 className="oshinagaki__title">Craft &amp; Skills</h2>
                </div>
                <div className="oshinagaki__headRight">
                  <span className="oshinagaki__folio">7 stacks</span>
                </div>
              </header>

              <div className="oshinagaki__pageScroll">
                <div
                  ref={skillsGridRef}
                  tabIndex={-1}
                  data-section="skills"
                  className={`oshinagaki__skillsGrid${
                    skillsHighlighted ? ' is-highlighted' : ''
                  }`}
                >
                  {skillCategories.map((cat) => (
                    <section key={cat.key} className="oshinagaki__skillCourse">
                      <div className="oshinagaki__skillHead">
                        <div className="oshinagaki__skillLeft">
                          <span className="oshinagaki__skillIdx">{cat.index}</span>
                          <h3 className="oshinagaki__skillTitle">{cat.title}</h3>
                        </div>
                        <span className="oshinagaki__skillCount">
                          {cat.tools.length} tools
                        </span>
                      </div>
                      <div className="oshinagaki__tagRow">
                        {cat.tools.map((t) => (
                          <span key={t.name} className="oshinagaki__noteTag">
                            {t.name}
                          </span>
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )

      case 2: {
        const showcaseIds = ['live-memories', 'qyorfoundme', 'qwernfc-music', 'nexora']
        const items = showcaseIds.map((id) => projectMap.get(id)).filter(Boolean)
        return (
          <div className="oshinagaki__pageInner">
            <div className="oshinagaki__frame">
              <header className="oshinagaki__head">
                <div className="oshinagaki__headLeft">
                  <span className="oshinagaki__courseJp" lang="ja">
                    三の膳 · 品書き一覧
                  </span>
                  <h2 className="oshinagaki__title">Course Lineup</h2>
                </div>
                <div className="oshinagaki__headRight">
                  <span className="oshinagaki__folio">03</span>
                </div>
              </header>

              <div className="oshinagaki__pageScroll">
                <div className="oshinagaki__compactList">
                  {items.map((proj) => (
                    <article key={proj.id} className="oshinagaki__compactCard">
                      <div className="oshinagaki__compactThumbWrap">
                        <img
                          src={proj.cardImage || proj.images[0]}
                          alt={`${proj.title} preview`}
                          className="oshinagaki__thumbImg"
                          loading="eager"
                          decoding="async"
                        />
                      </div>
                      <div className="oshinagaki__compactBody">
                        <div className="oshinagaki__itemTop">
                          <h3 className="oshinagaki__itemTitle">{proj.title}</h3>
                          <span className="oshinagaki__statusBadge">{proj.status}</span>
                        </div>
                        <p className="oshinagaki__itemDesc">{proj.summary}</p>
                        {proj.id === 'nexora' ? (
                          <a
                            href="https://github.com/KeiShirogane1/Nexora"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="oshinagaki__inlineLink"
                            data-no-flip="true"
                          >
                            Public Repo on GitHub
                          </a>
                        ) : null}
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )
      }

      case 3:
        return (
          <div className="oshinagaki__pageInner">
            <div className="oshinagaki__frame">
              <header className="oshinagaki__head">
                <div className="oshinagaki__headLeft">
                  <span className="oshinagaki__courseJp" lang="ja">
                    四の膳 · 修業と認定
                  </span>
                  <h2 className="oshinagaki__title">Training &amp; Certificates</h2>
                </div>
                <div className="oshinagaki__headRight">
                  <span className="oshinagaki__hanko" lang="ja" aria-hidden="true">
                    認証
                  </span>
                </div>
              </header>

              <div className="oshinagaki__pageScroll">
                <section className="oshinagaki__entryCard">
                  <div className="oshinagaki__itemTop">
                    <h3 className="oshinagaki__itemTitle">{education.degree}</h3>
                    <span className="oshinagaki__statusBadge">{education.standing}</span>
                  </div>
                  <p className="oshinagaki__itemSub">{education.school}</p>
                  <dl className="oshinagaki__leaderList">
                    <div className="oshinagaki__leaderRow">
                      <dt className="oshinagaki__leaderKey">OJT</dt>
                      <span className="oshinagaki__leaderDots" aria-hidden="true" />
                      <dd className="oshinagaki__leaderVal">{education.ojthours}</dd>
                    </div>
                  </dl>
                  <div className="oshinagaki__tagRow">
                    {education.courses.slice(0, 3).map((course) => (
                      <span key={course} className="oshinagaki__noteTag">
                        {course}
                      </span>
                    ))}
                  </div>
                </section>

                <div className="oshinagaki__certsList">
                  {certifications.map((cert) => (
                    <article key={cert.index} className="oshinagaki__entryCard">
                      <h3 className="oshinagaki__certTitle">
                        <span className="oshinagaki__expNum">{cert.index}</span>
                        {cert.title}
                      </h3>
                      <p className="oshinagaki__itemSub">{cert.issuer}</p>
                      <dl className="oshinagaki__leaderList">
                        {cert.facts.map((fact) => (
                          <div key={fact.label} className="oshinagaki__leaderRow">
                            <dt className="oshinagaki__leaderKey">{fact.label}</dt>
                            <span className="oshinagaki__leaderDots" aria-hidden="true" />
                            <dd className="oshinagaki__leaderVal">{fact.value}</dd>
                          </div>
                        ))}
                      </dl>
                    </article>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )

      case 4:
        return (
          <div className="oshinagaki__pageInner">
            <div className="oshinagaki__frame">
              <header className="oshinagaki__head">
                <div className="oshinagaki__headLeft">
                  <span className="oshinagaki__courseJp" lang="ja">
                    五の膳 · 奥付
                  </span>
                  <h2 className="oshinagaki__title">Colophon</h2>
                </div>
                <div className="oshinagaki__headRight">
                  <span className="oshinagaki__hanko" lang="ja" aria-hidden="true">
                    感謝
                  </span>
                </div>
              </header>

              <div className="oshinagaki__pageScroll">
                <div className="oshinagaki__colophonHero">
                  <div className="oshinagaki__colophonStamps" aria-hidden="true">
                    <span className="oshinagaki__hanko oshinagaki__hanko--lg" lang="ja">
                      白銀
                    </span>
                  </div>
                  <div className="oshinagaki__compactBody">
                    <p className="oshinagaki__colophonJp" lang="ja">
                      ご来訪ありがとうございます
                    </p>
                    <p className="oshinagaki__itemDesc">
                      Thank you for visiting Shirogane Ramen. Select any course below to revisit
                      a spread.
                    </p>
                  </div>
                </div>

                <nav className="oshinagaki__quickIndex" aria-label="Quick-jump spread index">
                  {SPREADS.map((sp, i) => (
                    <button
                      key={sp.id}
                      type="button"
                      className={`flipbook__indexBtn${
                        activeDotIndex === i ? ' is-active' : ''
                      }`}
                      onClick={() => goToSpread(i)}
                      data-no-flip="true"
                    >
                      <span className="flipbook__indexNum">{sp.num}</span>
                      <span className="flipbook__indexLabel">
                        {sp.course} · {sp.label}
                      </span>
                      <span className="flipbook__indexJp" lang="ja">
                        {sp.jp}
                      </span>
                    </button>
                  ))}
                </nav>
              </div>
            </div>
          </div>
        )

      default:
        return null
    }
  }

  return (
    <>
      <div
        ref={setOverlayNode}
        className={`flipbookOverlay${isInteractiveOpen ? ' is-open' : ''}${
          isTransitioning ? ' is-transitioning' : ''
        }`}
        role="dialog"
        aria-modal="true"
        aria-hidden={!isInteractiveOpen}
        aria-label="Shirogane Portfolio Menu Book"
        tabIndex={-1}
        onClick={(e) => {
          if (isInteractiveOpen && !offActivityOpen && e.target === overlayRef.current) onClose?.()
        }}
      >
        <div className="flipbookWrap">
          <div
            ref={setCardNode}
            className="flipbook"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            {/* Four metallic brass corner brackets */}
            <span className="flipbook__corner flipbook__corner--tl" aria-hidden="true" />
            <span className="flipbook__corner flipbook__corner--tr" aria-hidden="true" />
            <span className="flipbook__corner flipbook__corner--bl" aria-hidden="true" />
            <span className="flipbook__corner flipbook__corner--br" aria-hidden="true" />

            <div className="flipbook__stage">
              <div className="flipbook__spread">
                <section
                  className={`flipbook__page flipbook__page--left${
                    activeDotIndex > 0 ? ' is-clickable' : ''
                  }`}
                  aria-label={`Left page — ${SPREADS[underLeftIdx].label}`}
                  onClick={handlePageClick(-1)}
                >
                  {renderLeftPage(underLeftIdx)}
                </section>

                <section
                  className={`flipbook__page flipbook__page--right${
                    activeDotIndex < SPREADS.length - 1 ? ' is-clickable' : ''
                  }`}
                  aria-label={`Right page — ${SPREADS[underRightIdx].label}`}
                  onClick={handlePageClick(1)}
                >
                  {renderRightPage(underRightIdx)}
                </section>

                <div className="flipbook__spine" aria-hidden="true" />

                {flipState && !reducedMotion ? (
                  <div
                    key={flipState.id}
                    className={`flipbook__sheet flipbook__sheet--${flipState.dir}`}
                    aria-hidden="true"
                  >
                    <div className="flipbook__sheetFace flipbook__sheetFace--front">
                      <div className="flipbook__page flipbook__page--right">
                        {renderRightPage(sheetFrontIdx)}
                      </div>
                    </div>
                    <div className="flipbook__sheetFace flipbook__sheetFace--back">
                      <div className="flipbook__page flipbook__page--left">
                        {renderLeftPage(sheetBackIdx)}
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          <footer className="flipbookControls" aria-label="Flipbook navigation controls">
            <div className="flipbookControls__group">
              <button
                type="button"
                className="flipbookControls__btn"
                onClick={() => stepSpread(-1)}
                disabled={activeDotIndex <= 0}
              >
                Prev Page
              </button>

              <div className="flipbookControls__dots" role="tablist" aria-label="Menu spreads">
                {SPREADS.map((sp, i) => (
                  <button
                    key={sp.id}
                    type="button"
                    role="tab"
                    aria-selected={activeDotIndex === i}
                    aria-label={`Spread ${sp.num}: ${sp.label}`}
                    className={`flipbookControls__dot${
                      activeDotIndex === i ? ' is-active' : ''
                    }`}
                    onClick={() => goToSpread(i)}
                  />
                ))}
                <span className="flipbookControls__counter">
                  {SPREADS[activeDotIndex].num} / 0{SPREADS.length}
                </span>
              </div>

              <button
                type="button"
                className="flipbookControls__btn"
                onClick={() => stepSpread(1)}
                disabled={activeDotIndex >= SPREADS.length - 1}
              >
                Next Page
              </button>
            </div>

            <div className="flipbookControls__group">
              <button
                type="button"
                className="flipbookControls__btn flipbookControls__btn--close"
                onClick={() => onClose?.()}
              >
                Close Menu (Esc)
              </button>
            </div>
          </footer>
        </div>
      </div>

      <OffActivityModal
        open={offActivityOpen}
        onClose={handleCloseOffActivity}
      />
    </>
  )
})
