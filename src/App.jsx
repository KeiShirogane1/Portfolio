/* Active portfolio entry: Shirogane Ramen Book Nook 3D experience.
   Legacy IDE portfolio is archived in src/legacy/OldIdePortfolio.jsx (not bundled). */
import { Suspense, lazy, useEffect } from 'react'
import ErrorBoundary from './components/ErrorBoundary.jsx'

const RamenExperience = lazy(() => import('./ramen/RamenExperience.jsx'))

function RamenChunkLoader() {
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
        boxSizing: 'border-box',
        padding:
          'calc(env(safe-area-inset-top, 0px) + 0.85rem) calc(env(safe-area-inset-right, 0px) + 0.85rem) calc(env(safe-area-inset-bottom, 0px) + 0.85rem) calc(env(safe-area-inset-left, 0px) + 0.85rem)',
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
          maxHeight: 'calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 1.7rem)',
          overflowY: 'auto',
          boxSizing: 'border-box',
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
            height: 'clamp(88px, 26dvh, 210px)',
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

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.65rem' }}>
            <span
              style={{
                fontFamily: 'var(--font-mono, ui-monospace, monospace)',
                fontSize: '0.68rem',
                color: 'rgba(245, 239, 228, 0.72)'
              }}
            >
              Preparing 3D scene module...
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function App() {
  useEffect(() => {
    if (window.location.pathname === '/ide' || window.location.pathname.startsWith('/ide/')) {
      window.history.replaceState(null, '', '/')
    }
  }, [])

  return (
    <ErrorBoundary
      fallback={(error, reset) => (
        <div
          role="alert"
          style={{
            minHeight: '100dvh',
            boxSizing: 'border-box',
            padding:
              'calc(env(safe-area-inset-top, 0px) + 1.5rem) calc(env(safe-area-inset-right, 0px) + 1.5rem) calc(env(safe-area-inset-bottom, 0px) + 1.5rem) calc(env(safe-area-inset-left, 0px) + 1.5rem)',
            background: '#0D0A09',
            color: '#F5EFE4',
            fontFamily: 'var(--font-display, system-ui, sans-serif)',
            display: 'grid',
            placeItems: 'center'
          }}
        >
          <div style={{ maxWidth: '460px', width: '100%', maxHeight: '100%', overflowY: 'auto', display: 'grid', gap: '1rem' }}>
            <span
              style={{
                color: '#E5B060',
                fontFamily: 'var(--font-mono, ui-monospace, monospace)',
                fontSize: '0.78rem'
              }}
            >
              SHIROGANE RAMEN SHOP
            </span>
            <h1 style={{ margin: 0, fontSize: '1.5rem' }}>3D scene unavailable</h1>
            <p style={{ margin: 0, color: '#B7AA98', fontSize: '0.92rem', lineHeight: 1.5 }}>
              {error?.message || 'WebGL could not be initialized on this device.'}
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
              <button
                type="button"
                onClick={reset}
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
                Retry 3D
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                style={{
                  padding: '0.65rem 1.1rem',
                  borderRadius: '0.5rem',
                  border: '1px solid rgba(245, 239, 228, 0.18)',
                  background: 'transparent',
                  color: '#B7AA98',
                  cursor: 'pointer'
                }}
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      )}
    >
      <Suspense fallback={<RamenChunkLoader />}>
        <RamenExperience />
      </Suspense>
    </ErrorBoundary>
  )
}
