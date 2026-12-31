import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { profile, about, goals } from '../../data/profile.js'
import { projects } from '../../data/projects.js'
import { skillCategories } from '../../data/skills.js'
import { experience, internshipWork, education } from '../../data/experience.js'
import { certifications } from '../../data/certifications.js'
import { CONTRIBUTION_WINDOWS } from '../../data/contributions-years.js'
import { aiIntro, experiments } from '../../data/ai.js'

const SNAPSHOT_CACHE_KEY = 'portfolio:contributions:v4'
const SNAPSHOT_CACHE_TTL_MS = 15 * 60 * 1000
const LOCAL_OVERRIDES_KEY = 'portfolio:off-github-overrides:v1'
const FLIP_DURATION_MS = 420
const WHEEL_DEBOUNCE_MS = 260
const SWIPE_THRESHOLD_PX = 42

const SPREADS = [
  { id: 'cover', num: '01', label: 'Cover & About', jp: '表紙・紹介' },
  { id: 'activity', num: '02', label: 'Activity & Skills', jp: '記録・技術' },
  { id: 'projects', num: '03', label: 'QwerNFC & Nexora', jp: '特選・制作' },
  { id: 'craft', num: '04', label: 'Experience & Certs', jp: '経歴・資格' },
  { id: 'order', num: '05', label: 'Order & Colophon', jp: '注文・奥付' },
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

function readLocalOverrides() {
  try {
    const raw = window.localStorage.getItem(LOCAL_OVERRIDES_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    const hasAdded = parsed?.added && Object.keys(parsed.added).length > 0
    const hasRemoved = Array.isArray(parsed?.removed) && parsed.removed.length > 0
    if (!hasAdded && !hasRemoved) return null
    return {
      added: parsed?.added && typeof parsed.added === 'object' ? parsed.added : {},
      removed: Array.isArray(parsed?.removed) ? parsed.removed : [],
    }
  } catch {
    return null
  }
}

function applyOverrides(windowObj) {
  const overrides = typeof window !== 'undefined' ? readLocalOverrides() : null
  if (!overrides || !windowObj || !Array.isArray(windowObj.active)) return windowObj

  const removed = new Set(overrides.removed)
  const byDate = new Map()
  for (const entry of windowObj.active) {
    if (!entry?.date) continue
    if (entry.offGithub && removed.has(entry.date)) continue
    byDate.set(entry.date, { ...entry })
  }

  for (const [date, note] of Object.entries(overrides.added)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || removed.has(date)) continue
    const existing = byDate.get(date)
    if (existing && existing.count > 0) continue
    byDate.set(date, {
      date,
      weekday: new Date(`${date}T00:00:00Z`).getUTCDay(),
      count: 0,
      level: 0,
      offGithub: true,
      note: String(note || 'Off-GitHub local coding & design activity').slice(0, 180),
    })
  }

  const active = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))
  return {
    ...windowObj,
    activeDays: active.filter((e) => e.count > 0).length,
    offGithubDays: active.filter((e) => e.offGithub).length,
    active,
  }
}

function formatShortDate(iso) {
  if (!iso) return ''
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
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
  overlayRef: externalOverlayRef,
  cardRef: externalCardRef,
  onClose,
  onSwitchToIde,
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
  const hasHydratedContribRef = useRef(false)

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
  const [contribWindow, setContribWindow] = useState(() =>
    applyOverrides(CONTRIBUTION_WINDOWS[0])
  )

  // Enforce inert on hidden/transitioning flipbook shell so hidden links/buttons never trap Tab focus
  useLayoutEffect(() => {
    const node = overlayRef.current
    if (!node) return
    node.inert = !isInteractiveOpen
  }, [isInteractiveOpen, shouldRender])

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

  // Reset spread when closed so every fresh open starts cleanly at Spread 1
  useEffect(() => {
    if (isClosed) {
      if (flipTimerRef.current) {
        window.clearTimeout(flipTimerRef.current)
        flipTimerRef.current = null
      }
      spreadRef.current = 0
      flipRef.current = null
      setSpreadIndex(0)
      setFlipState(null)
      setCopiedEmail(false)
    }
  }, [isClosed])

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (flipTimerRef.current) window.clearTimeout(flipTimerRef.current)
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current)
    }
  }, [])

  // Defer live GitHub contribution hydration until 'open' so 'lifting' suffers zero fetch/decode hitch
  useEffect(() => {
    if (!isInteractiveOpen || hasHydratedContribRef.current) return undefined
    let active = true
    const controller = new AbortController()

    const applyData = (data) => {
      if (!active || !isValidSnapshot(data)) return
      hasHydratedContribRef.current = true
      setContribWindow(applyOverrides(data.windows[0]))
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

  // Wheel navigation when open (debounced so one flick = one clean turn)
  useEffect(() => {
    if (!isInteractiveOpen) return undefined
    const node = overlayRef.current
    if (!node) return undefined

    const onWheel = (e) => {
      e.preventDefault()
      const delta =
        Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX
      if (Math.abs(delta) < 4) return

      const now = performance.now()
      if (now - lastWheelAtRef.current < WHEEL_DEBOUNCE_MS) return
      lastWheelAtRef.current = now

      stepSpread(delta > 0 ? 1 : -1)
    }

    node.addEventListener('wheel', onWheel, { passive: false })
    return () => node.removeEventListener('wheel', onWheel)
  }, [isInteractiveOpen, stepSpread])

  // Keyboard navigation when open
  useEffect(() => {
    if (!isInteractiveOpen) return undefined

    const onKeyDown = (e) => {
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
  }, [isInteractiveOpen, stepSpread, goToSpread, onClose])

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

  if (!shouldRender) return null

  const spread3Eager = spreadIndex === 2 || flipState?.to === 2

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
    if (e.touches.length !== 1) return
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    }
  }

  const handleTouchEnd = (e) => {
    const start = touchStartRef.current
    touchStartRef.current = null
    if (!start || e.changedTouches.length === 0) return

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
          <div className="flipbook__pageInner flipbook__coverPlate">
            <div className="flipbook__coverFrame">
              <div className="flipbook__coverTop">
                <span className="flipbook__jpLabel" lang="ja">
                  品書
                </span>
                <span className="flipbook__coverBrand">SHIROGANE PORTFOLIO</span>
              </div>

              <div className="flipbook__coverMain">
                <h2 className="flipbook__coverName">{profile.name}</h2>
                <p className="flipbook__coverRole">{profile.resumeHeadline}</p>
                <p className="flipbook__coverTagline">{profile.tagline}</p>
              </div>

              <div className="flipbook__coverMeta">
                <div className="flipbook__coverRow">
                  <span className="flipbook__coverKey">Status</span>
                  <span className="flipbook__coverVal">{profile.status}</span>
                </div>
                <div className="flipbook__coverRow">
                  <span className="flipbook__coverKey">Location</span>
                  <span className="flipbook__coverVal">{profile.location}</span>
                </div>
              </div>

              <div className="flipbook__coverActions">
                <a
                  className="flipbook__btn flipbook__btn--vermilion"
                  href={profile.resumeHref}
                  download={profile.resumeFileName}
                  data-no-flip="true"
                >
                  Download Resume PDF
                </a>
                <span className="flipbook__coverFolio">Updated {profile.resumeUpdated}</span>
              </div>
            </div>
          </div>
        )

      case 1: {
        const accounts = contribWindow?.accounts || []
        const bestDay = contribWindow?.bestDay
        return (
          <div className="flipbook__pageInner">
            <header className="flipbook__pageHead">
              <h2 className="flipbook__pageTitle">Activity Bowl</h2>
              <span className="flipbook__folio">
                {contribWindow.windowStart.slice(0, 4)}–{contribWindow.windowEnd.slice(0, 4)}
              </span>
            </header>

            <div className="flipbook__statHero">
              <div className="flipbook__statPrimary">
                <span className="flipbook__statBig">
                  {Number(contribWindow.total || 0).toLocaleString('en-US')}
                </span>
                <span className="flipbook__statUnit">
                  GitHub contributions · {contribWindow.activeDays} active days
                </span>
              </div>
              {bestDay ? (
                <div className="flipbook__statBest">
                  <span className="flipbook__metaKey">Busiest day</span>
                  <strong className="flipbook__metaStrong">
                    {bestDay.count} on {formatShortDate(bestDay.date)}
                  </strong>
                </div>
              ) : null}
            </div>

            <div className="flipbook__accountsGrid">
              {accounts.map((acc) => (
                <a
                  key={acc.login}
                  href={`https://github.com/${acc.login}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flipbook__accountCard"
                  data-no-flip="true"
                >
                  <span className="flipbook__accountLogin">{acc.login}</span>
                  <span className="flipbook__accountRole">{acc.label}</span>
                  <strong className="flipbook__accountTotal">
                    {Number(acc.total || 0).toLocaleString('en-US')}
                  </strong>
                </a>
              ))}
            </div>

            <div className="flipbook__yearStrip" aria-label="Yearly contribution totals">
              {yearTotals.map((item) => (
                <div key={item.year} className="flipbook__yearCell">
                  <span className="flipbook__yearLabel">{item.year}</span>
                  <strong className="flipbook__yearVal">
                    {item.total.toLocaleString('en-US')}
                  </strong>
                </div>
              ))}
            </div>

            <div className="flipbook__ochreNote">
              <div className="flipbook__ochreTop">
                <span className="flipbook__ochreBadge">
                  Off-GitHub · {contribWindow.offGithubDays || 16} days
                </span>
                <span className="flipbook__ochreTag">Verified local logs</span>
              </div>
              <p className="flipbook__ochreText">
                {contribWindow.offGithubDays || 16} days of local QwerNFC &amp; TimeCapsule commits,
                UI builds, and architecture work outside public GitHub push history.
              </p>
            </div>
          </div>
        )
      }

      case 2: {
        const greview = projectMap.get('greview')
        const timecapsule = projectMap.get('timecapsule')
        const featured = [greview, timecapsule].filter(Boolean)
        return (
          <div className="flipbook__pageInner">
            <header className="flipbook__pageHead">
              <h2 className="flipbook__pageTitle">QwerNFC Specials</h2>
              <span className="flipbook__folio">Featured</span>
            </header>

            <div className="flipbook__featuredList">
              {featured.map((proj) => (
                <article key={proj.id} className="flipbook__featureCard">
                  <div className="flipbook__thumbWrap">
                    <img
                      src={proj.cardImage || proj.images[0]}
                      alt={`${proj.title} application showcase`}
                      className="flipbook__thumbImg"
                      loading={spread3Eager ? 'eager' : 'lazy'}
                    />
                  </div>
                  <div className="flipbook__featureBody">
                    <div className="flipbook__featureTop">
                      <h3 className="flipbook__itemTitle">{proj.title}</h3>
                      <span className="flipbook__statusBadge">{proj.status}</span>
                    </div>
                    <p className="flipbook__itemDesc">{proj.summary}</p>
                    <p className="flipbook__techLine">
                      {proj.technologies.slice(0, 5).join(' · ')}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )
      }

      case 3:
        return (
          <div className="flipbook__pageInner">
            <header className="flipbook__pageHead">
              <h2 className="flipbook__pageTitle">Experience &amp; AI Craft</h2>
              <span className="flipbook__folio">04</span>
            </header>

            <div className="flipbook__stackBlocks">
              <section className="flipbook__entry">
                <div className="flipbook__entryTop">
                  <h3 className="flipbook__itemTitle">{experience.workplace}</h3>
                  <span className="flipbook__statusBadge">{experience.duration}</span>
                </div>
                <p className="flipbook__itemSub">{experience.role}</p>
                <p className="flipbook__itemDesc">
                  Transferable habits: {experience.skills.map((s) => s.label).join(', ')}.
                </p>
              </section>

              <section className="flipbook__entry">
                <div className="flipbook__entryTop">
                  <h3 className="flipbook__itemTitle">{internshipWork.title}</h3>
                  <span className="flipbook__statusBadge">Internship</span>
                </div>
                <p className="flipbook__itemDesc">
                  Full-stack Flask platform with 3-role RBAC (Student, Supervisor, Admin), daily OJT
                  logbooks, grading, and automated validation.
                </p>
              </section>

              <section className="flipbook__aiBlock">
                <div className="flipbook__entryTop">
                  <h3 className="flipbook__itemTitle">{aiIntro.heading}</h3>
                  <span className="flipbook__folio">5 experiments</span>
                </div>
                <ul className="flipbook__expList">
                  {experiments.map((exp) => (
                    <li key={exp.index} className="flipbook__expItem">
                      <span className="flipbook__expNum">{exp.index}</span>
                      <span className="flipbook__expTitle">{exp.title}</span>
                      <span className="flipbook__expTags">{exp.tags.join(' / ')}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </div>
        )

      case 4:
        return (
          <div className="flipbook__pageInner">
            <header className="flipbook__pageHead">
              <h2 className="flipbook__pageTitle">Order &amp; Contact</h2>
              <span className="flipbook__folio">05</span>
            </header>

            <div className="flipbook__contactStack">
              <div className="flipbook__contactCard">
                <span className="flipbook__metaKey">Direct email</span>
                <a
                  href={`mailto:${profile.email}`}
                  className="flipbook__emailLink"
                  data-no-flip="true"
                >
                  {profile.email}
                </a>
                <div className="flipbook__contactRow">
                  <button
                    type="button"
                    className="flipbook__btn flipbook__btn--outline"
                    onClick={handleCopyEmail}
                    data-no-flip="true"
                  >
                    {copiedEmail ? 'Copied!' : 'Copy Email'}
                  </button>
                  <span className="flipbook__liveNote" aria-live="polite">
                    {copiedEmail ? 'Address copied to clipboard' : 'Fastest response channel'}
                  </span>
                </div>
              </div>

              <div className="flipbook__contactCard">
                <span className="flipbook__metaKey">GitHub &amp; Public Code</span>
                <div className="flipbook__linkGroup">
                  <a
                    href="https://github.com/KeiShirogane1/Nexora"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flipbook__textLink"
                    data-no-flip="true"
                  >
                    github.com/KeiShirogane1/Nexora
                  </a>
                  <p className="flipbook__itemDesc">
                    Accounts: KeiShirogane1 &amp; TheNFCGuy. QwerNFC repositories remain private.
                  </p>
                </div>
              </div>

              <div className="flipbook__orderActions">
                <a
                  className="flipbook__btn flipbook__btn--vermilion"
                  href={profile.resumeHref}
                  download={profile.resumeFileName}
                  data-no-flip="true"
                >
                  Download Resume PDF
                </a>
                <button
                  type="button"
                  className="flipbook__btn flipbook__btn--dark"
                  onClick={() => onSwitchToIde?.()}
                  data-no-flip="true"
                >
                  Full IDE Mode
                </button>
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
          <div className="flipbook__pageInner">
            <header className="flipbook__pageHead">
              <h2 className="flipbook__pageTitle">About the Chef</h2>
              <span className="flipbook__folio">01</span>
            </header>

            <h3 className="flipbook__subHeading">{about.heading}</h3>
            <p className="flipbook__leadCopy">{about.intro}</p>
            <p className="flipbook__bodyCopy">{about.paragraphs[2]}</p>

            <dl className="flipbook__factsGrid">
              {about.facts.map((fact) => (
                <div key={fact.label} className="flipbook__factCard">
                  <dt className="flipbook__factLabel">{fact.label}</dt>
                  <dd className="flipbook__factValue">{fact.value}</dd>
                </div>
              ))}
            </dl>

            <div className="flipbook__goalsBlock">
              <span className="flipbook__metaKey">Current focus</span>
              <ul className="flipbook__goalsList">
                {goals.map((goal) => (
                  <li key={goal}>{goal}</li>
                ))}
              </ul>
            </div>
          </div>
        )

      case 1:
        return (
          <div className="flipbook__pageInner">
            <header className="flipbook__pageHead">
              <h2 className="flipbook__pageTitle">Craft &amp; Skills</h2>
              <span className="flipbook__folio">7 stacks</span>
            </header>

            <div className="flipbook__skillsGrid">
              {skillCategories.map((cat) => (
                <section key={cat.key} className="flipbook__skillRow">
                  <div className="flipbook__skillHead">
                    <span className="flipbook__skillIdx">{cat.index}</span>
                    <h3 className="flipbook__skillTitle">{cat.title}</h3>
                  </div>
                  <p className="flipbook__skillTools">
                    {cat.tools.map((t) => t.name).join(' · ')}
                  </p>
                </section>
              ))}
            </div>
          </div>
        )

      case 2: {
        const showcaseIds = ['live-memories', 'qyorfoundme', 'qwernfc-music', 'nexora']
        const items = showcaseIds.map((id) => projectMap.get(id)).filter(Boolean)
        return (
          <div className="flipbook__pageInner">
            <header className="flipbook__pageHead">
              <h2 className="flipbook__pageTitle">Ecosystem &amp; Nexora</h2>
              <span className="flipbook__folio">03</span>
            </header>

            <div className="flipbook__compactList">
              {items.map((proj) => (
                <article key={proj.id} className="flipbook__compactCard">
                  <div className="flipbook__compactThumbWrap">
                    <img
                      src={proj.cardImage || proj.images[0]}
                      alt={`${proj.title} preview`}
                      className="flipbook__thumbImg"
                      loading={spread3Eager ? 'eager' : 'lazy'}
                    />
                  </div>
                  <div className="flipbook__compactBody">
                    <div className="flipbook__featureTop">
                      <h3 className="flipbook__itemTitle">{proj.title}</h3>
                      <span className="flipbook__statusBadge">{proj.status}</span>
                    </div>
                    <p className="flipbook__itemDesc">
                      {proj.id === 'nexora'
                        ? 'Flask platform with 3-role RBAC & Naive Bayes ML-assisted feedback.'
                        : proj.summary}
                    </p>
                    {proj.id === 'nexora' ? (
                      <a
                        href="https://github.com/KeiShirogane1/Nexora"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flipbook__inlineLink"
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
        )
      }

      case 3:
        return (
          <div className="flipbook__pageInner">
            <header className="flipbook__pageHead">
              <h2 className="flipbook__pageTitle">Education &amp; Certs</h2>
              <span className="flipbook__folio">Verified</span>
            </header>

            <section className="flipbook__eduCard">
              <div className="flipbook__entryTop">
                <h3 className="flipbook__itemTitle">{education.degree}</h3>
                <span className="flipbook__statusBadge">{education.standing}</span>
              </div>
              <p className="flipbook__itemSub">{education.school}</p>
              <p className="flipbook__itemDesc">
                {education.ojthours} · {education.courses.slice(0, 3).join(', ')}.
              </p>
            </section>

            <div className="flipbook__certsList">
              {certifications.map((cert) => (
                <article key={cert.index} className="flipbook__certCard">
                  <div className="flipbook__entryTop">
                    <h3 className="flipbook__certTitle">
                      <span className="flipbook__expNum">{cert.index}</span>
                      {cert.title}
                    </h3>
                  </div>
                  <p className="flipbook__itemSub">{cert.issuer}</p>
                  <p className="flipbook__certFacts">
                    {cert.facts.map((f) => `${f.label}: ${f.value}`).join(' · ')}
                  </p>
                </article>
              ))}
            </div>
          </div>
        )

      case 4:
        return (
          <div className="flipbook__pageInner flipbook__colophonPage">
            <header className="flipbook__pageHead">
              <h2 className="flipbook__pageTitle">Colophon</h2>
              <span className="flipbook__folio">奥付</span>
            </header>

            <div className="flipbook__colophonHero">
              <div className="flipbook__hanko" aria-hidden="true">
                <span lang="ja">白銀</span>
              </div>
              <div className="flipbook__colophonWords">
                <p className="flipbook__colophonJp" lang="ja">
                  ご来訪ありがとうございます
                </p>
                <p className="flipbook__itemDesc">
                  Thank you for visiting Shirogane Ramen. Jump back to any spread below.
                </p>
              </div>
            </div>

            <nav className="flipbook__quickIndex" aria-label="Quick-jump spread index">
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
                  <span className="flipbook__indexLabel">{sp.label}</span>
                  <span className="flipbook__indexJp" lang="ja">
                    {sp.jp}
                  </span>
                </button>
              ))}
            </nav>
          </div>
        )

      default:
        return null
    }
  }

  return (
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
        if (isInteractiveOpen && e.target === overlayRef.current) onClose?.()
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
              className="flipbookControls__btn flipbookControls__btn--accent"
              onClick={() => onSwitchToIde?.()}
            >
              Full IDE Mode
            </button>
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
  )
})
