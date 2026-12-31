import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import IDEShell from './components/IDEShell.jsx'
import Hero from './components/Hero.jsx'
import About from './components/About.jsx'
import ContributionGraph from './components/ContributionGraph.jsx'
import Skills from './components/Skills.jsx'
import Projects from './components/Projects.jsx'
import SystemFlow from './components/SystemFlow.jsx'
import Experience from './components/Experience.jsx'
import Education from './components/Education.jsx'
import AIExperiments from './components/AIExperiments.jsx'
import Certifications from './components/Certifications.jsx'
import Contact from './components/Contact.jsx'
import BootScreen from './components/BootScreen.jsx'
import CursorCat from './components/CursorCat.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { sections } from './data/sections.js'

const RamenExperience = lazy(() => import('./ramen/RamenExperience.jsx'))

function resolveMode(pathname = '/') {
  if (pathname === '/ide' || pathname.startsWith('/ide/')) {
    return 'ide'
  }
  return 'ramen'
}

function RamenChunkLoader({ onSkipToIde }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading Shirogane Ramen 3D portfolio"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        background: '#0d0a09',
        color: '#f5efe4',
        display: 'grid',
        placeItems: 'center',
        padding: '1rem',
        fontFamily: 'var(--font-display, system-ui, sans-serif)'
      }}
    >
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background:
            'radial-gradient(circle at 50% 42%, rgba(232, 75, 38, 0.14), transparent 56%), radial-gradient(circle at 50% 56%, rgba(229, 176, 96, 0.06), transparent 64%)'
        }}
      />
      <div
        style={{
          position: 'relative',
          width: 'min(100%, 420px)',
          display: 'grid',
          gap: '1rem',
          padding: '1.15rem 1.15rem 1.05rem',
          borderRadius: '14px',
          border: '1px solid rgba(229, 176, 96, 0.24)',
          background: 'linear-gradient(180deg, rgba(24, 16, 13, 0.96) 0%, rgba(13, 10, 9, 0.98) 100%)',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.72)'
        }}
      >
        <div
          aria-hidden="true"
          style={{
            height: '210px',
            borderRadius: '10px',
            border: '1px solid rgba(42, 25, 18, 0.9)',
            background: '#0d0a09',
            display: 'grid',
            placeItems: 'center'
          }}
        >
          <span
            style={{
              fontFamily: 'var(--font-mono, ui-monospace, monospace)',
              fontSize: '0.72rem',
              letterSpacing: '0.14em',
              color: 'rgba(229, 176, 96, 0.65)'
            }}
          >
            シロガネ ラーメン
          </span>
        </div>

        <div style={{ display: 'grid', gap: '0.55rem' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '0.75rem' }}>
            <span style={{ fontSize: '0.92rem', fontWeight: 600, letterSpacing: '-0.01em', color: '#f5efe4' }}>
              Shirogane Ramen
            </span>
            <span
              style={{
                fontFamily: 'var(--font-mono, ui-monospace, monospace)',
                fontSize: '0.95rem',
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
                color: '#e5b060'
              }}
            >
              0%
            </span>
          </div>

          <div
            style={{
              width: '100%',
              height: '5px',
              borderRadius: '9999px',
              background: 'rgba(245, 239, 228, 0.12)',
              overflow: 'hidden'
            }}
          >
            <span
              style={{
                display: 'block',
                width: '100%',
                height: '100%',
                transformOrigin: 'left center',
                transform: 'scaleX(0.03)',
                background: 'linear-gradient(90deg, #e84b26 0%, #e5b060 100%)'
              }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.65rem', flexWrap: 'wrap' }}>
            <span
              style={{
                fontFamily: 'var(--font-mono, ui-monospace, monospace)',
                fontSize: '0.68rem',
                color: 'rgba(245, 239, 228, 0.72)'
              }}
            >
              Preparing 3D scene module...
            </span>
            <button
              type="button"
              onClick={onSkipToIde}
              style={{
                padding: '0.36rem 0.72rem',
                borderRadius: '9999px',
                border: '1px solid rgba(229, 176, 96, 0.45)',
                background: 'rgba(42, 25, 18, 0.85)',
                color: '#f5efe4',
                fontFamily: 'var(--font-mono, ui-monospace, monospace)',
                fontSize: '0.66rem',
                fontWeight: 600,
                letterSpacing: '0.03em',
                cursor: 'pointer'
              }}
            >
              Skip to IDE
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function App() {
  const [mode, setMode] = useState(() => resolveMode(window.location.pathname))
  const [ready, setReady] = useState(() => resolveMode(window.location.pathname) !== 'ide')
  const [activeSection, setActiveSection] = useState('home')
  const progressBarRef = useRef(null)

  const navigateTo = useCallback((targetMode, { hash = '', skipBoot = false } = {}) => {
    const cleanHash = hash ? `#${hash.replace(/^#/, '')}` : ''
    const targetUrl = targetMode === 'ide' ? `/ide${cleanHash}` : '/'
    if (`${window.location.pathname}${window.location.hash}` !== targetUrl) {
      window.history.pushState(null, '', targetUrl)
    }
    if (targetMode === 'ide' && skipBoot) {
      setReady(true)
    }
    setMode(targetMode)
  }, [])

  useEffect(() => {
    const onPopState = () => {
      const nextMode = resolveMode(window.location.pathname)
      setMode(nextMode)
      if (nextMode === 'ide' && ready) {
        const hashId = window.location.hash.replace(/^#/, '')
        if (hashId) {
          window.requestAnimationFrame(() => {
            document.getElementById(hashId)?.scrollIntoView({ behavior: 'auto', block: 'start' })
          })
        }
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [ready])

  /* Track the current section for the explorer, plus scroll progress.
     Both observe the editor pane, because that is what scrolls now — the
     window itself never moves. */
  useEffect(() => {
    /* The editor pane only exists once we are in IDE mode and the boot screen is gone. */
    if (mode !== 'ide' || !ready) return

    const hashId = window.location.hash.replace(/^#/, '')
    let hashFrame = 0
    if (hashId) {
      hashFrame = window.requestAnimationFrame(() => {
        document.getElementById(hashId)?.scrollIntoView({ behavior: 'auto', block: 'start' })
      })
    }

    const pane = document.querySelector('.ide__viewport')
    const sectionEls = sections
      .map((link) => document.getElementById(link.id))
      .filter(Boolean)

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0]
        if (visible) setActiveSection(visible.target.id)
      },
      {
        root: pane || null,
        rootMargin: '-30% 0px -45% 0px',
        threshold: [0.05, 0.25, 0.5]
      }
    )

    sectionEls.forEach((section) => observer.observe(section))

    let frame = 0
    const onScroll = () => {
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        // The page content now scrolls inside the editor pane, so progress
        // has to be read from that element, not from the window.
        const currentPane = document.querySelector('.ide__viewport')
        const max = currentPane ? currentPane.scrollHeight - currentPane.clientHeight : 0
        const ratio = max > 0 ? Math.min(1, currentPane.scrollTop / max) : 0
        if (progressBarRef.current) {
          progressBarRef.current.style.transform = `scaleX(${ratio})`
        }
      })
    }
    onScroll()

    if (pane) pane.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('scroll', onScroll, { passive: true })

    return () => {
      observer.disconnect()
      if (pane) pane.removeEventListener('scroll', onScroll)
      window.removeEventListener('scroll', onScroll)
      if (frame) window.cancelAnimationFrame(frame)
      if (hashFrame) window.cancelAnimationFrame(hashFrame)
    }
  }, [mode, ready])

  if (mode === 'ramen') {
    return (
      <ErrorBoundary
        fallback={(error, reset) => (
          <div
            role="alert"
            style={{
              minHeight: '100dvh',
              padding: '2rem',
              background: '#0D0A09',
              color: '#F5EFE4',
              fontFamily: 'var(--font-display, system-ui, sans-serif)',
              display: 'grid',
              placeItems: 'center'
            }}
          >
            <div style={{ maxWidth: '460px', width: '100%', display: 'grid', gap: '1rem' }}>
              <span
                style={{
                  color: '#E5B060',
                  fontFamily: 'var(--font-mono, ui-monospace, monospace)',
                  fontSize: '0.78rem'
                }}
              >
                3D RAMEN SHOP FALLBACK
              </span>
              <h1 style={{ margin: 0, fontSize: '1.5rem' }}>3D scene unavailable</h1>
              <p style={{ margin: 0, color: '#B7AA98', fontSize: '0.92rem', lineHeight: 1.5 }}>
                {error?.message || 'WebGL could not be initialized on this device.'}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                <button
                  type="button"
                  onClick={() => navigateTo('ide', { skipBoot: true })}
                  style={{
                    padding: '0.65rem 1.1rem',
                    borderRadius: '0.5rem',
                    border: '1px solid rgba(229, 176, 96, 0.55)',
                    background: 'rgba(232, 75, 38, 0.22)',
                    color: '#F5EFE4',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  Open IDE Mode
                </button>
                <button
                  type="button"
                  onClick={reset}
                  style={{
                    padding: '0.65rem 1.1rem',
                    borderRadius: '0.5rem',
                    border: '1px solid rgba(245, 239, 228, 0.18)',
                    background: 'transparent',
                    color: '#B7AA98',
                    cursor: 'pointer'
                  }}
                >
                  Retry 3D
                </button>
              </div>
            </div>
          </div>
        )}
      >
        <Suspense fallback={<RamenChunkLoader onSkipToIde={() => navigateTo('ide', { skipBoot: true })} />}>
          <RamenExperience onSwitchToIde={(hash) => navigateTo('ide', { hash, skipBoot: true })} />
        </Suspense>
      </ErrorBoundary>
    )
  }

  return (
    <>
      {!ready ? (
        <BootScreen onReady={() => setReady(true)} />
      ) : (
        <ErrorBoundary>
          <>
            <CursorCat />
            <IDEShell
              activeSection={activeSection}
              onSwitchToIsland={() => navigateTo('ramen')}
              progressBar={
                <div className="progress" aria-hidden="true">
                  <span ref={progressBarRef} style={{ transform: 'scaleX(0)' }} />
                </div>
              }
            >
              <Hero />
              <About />
              <ContributionGraph />
              <Projects />
              <SystemFlow />
              <Skills />
              <Experience />
              <AIExperiments />
              <Education />
              <Certifications />
              <Contact />
            </IDEShell>
          </>
        </ErrorBoundary>
      )}
    </>
  )
}
