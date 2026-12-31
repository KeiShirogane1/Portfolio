import { memo, useCallback, useLayoutEffect, useRef } from 'react'

export default memo(function RamenHUD({
  progress = 0,
  isSeated: isSeatedProp,
  canHeadTurn: canHeadTurnProp,
  currentProgressRef,
  progressRef,
  progressFillRef,
  menuOpen = false,
  soundEnabled = true,
  radioState = null,
  webglLost = false,
  reducedMotion = false,
  onEnterShop,
  onBackToShelf,
  onOpenMenu,
  onToggleMenu,
  onToggleSound,
  onToggleRadio,
  onNextTrack,
  onPrevTrack,
  onSwitchToIde,
  onJumpProgress,
}) {
  const localProgressRef = useRef(null)
  const localProgressFillRef = useRef(null)

  const setProgressNode = useCallback(
    (node) => {
      localProgressRef.current = node
      if (progressRef) progressRef.current = node
    },
    [progressRef]
  )

  const setProgressFillNode = useCallback(
    (node) => {
      localProgressFillRef.current = node
      if (progressFillRef) progressFillRef.current = node
    },
    [progressFillRef]
  )

  const isSeated = isSeatedProp ?? progress >= 0.85
  const canHeadTurn = canHeadTurnProp ?? progress >= 0.88
  const seedProgress = Math.max(0, Math.min(1, currentProgressRef?.current ?? progress))
  const pct = Math.round(seedProgress * 100)
  const isRadioLive = Boolean(soundEnabled && radioState?.radioPlaying)
  const trackTitle = radioState?.track?.title || 'Kataware Twilight'
  const trackArtist = radioState?.track?.artist || 'extenz'

  useLayoutEffect(() => {
    if (menuOpen) return
    const val = Math.max(0, Math.min(1, currentProgressRef?.current ?? progress))
    const bar = localProgressRef.current
    const fill = localProgressFillRef.current
    if (bar) {
      bar.setAttribute('data-progress', val.toFixed(3))
      bar.setAttribute('aria-valuenow', String(Math.round(val * 100)))
    }
    if (fill) {
      fill.style.transform = `scaleX(${val.toFixed(4)})`
    }
  }, [menuOpen, currentProgressRef, progress])

  return (
    <div className="ramenHUD" aria-label="Shirogane Ramen controls">
      <nav className="ramenHUD__srNav" aria-label="Quick camera waypoints">
        <button
          type="button"
          className="ramenHUD__srBtn"
          onClick={() => (onJumpProgress ? onJumpProgress(0) : onBackToShelf?.())}
        >
          0% Shelf
        </button>
        <button
          type="button"
          className="ramenHUD__srBtn"
          onClick={() => onJumpProgress?.(0.45)}
        >
          45% Noren
        </button>
        <button
          type="button"
          className="ramenHUD__srBtn"
          onClick={() => (onJumpProgress ? onJumpProgress(1) : onEnterShop?.())}
        >
          100% Counter
        </button>
      </nav>

      <header className="ramenHUD__top">
        <div className="ramenHUD__brand">
          <span className="ramenHUD__brandDot" aria-hidden="true" />
          <span className="ramenHUD__brandName">Shirogane Ramen</span>
          <span className="ramenHUD__brandJp" lang="ja">
            シロガネ ラーメン
          </span>
        </div>

        <div className="ramenHUD__controls">
          <button
            type="button"
            className="ramenHUD__ctrl"
            data-sound-toggle="true"
            aria-pressed={soundEnabled}
            onClick={onToggleSound}
            title={soundEnabled ? 'Mute ramen shop ambience' : 'Enable ramen shop ambience'}
          >
            {soundEnabled ? 'Sound On' : 'Sound'}
          </button>
          <button
            type="button"
            className="ramenHUD__ctrl ramenHUD__ctrl--ide"
            onClick={() => onSwitchToIde?.()}
            title="Switch to IDE portfolio mode"
          >
            IDE Mode
          </button>
        </div>
      </header>

      {webglLost && (
        <div className="ramenHUD__recovery" role="alert">
          <p>Graphics context paused on this device. Switch to IDE Mode or reload to restore 3D.</p>
          <button
            type="button"
            className="ramenHUD__pill ramenHUD__pill--primary"
            onClick={() => onSwitchToIde?.()}
          >
            Switch to IDE Mode
          </button>
        </div>
      )}

      {!menuOpen && (
        <footer className="ramenHUD__bottom">
          <div className="ramenHUD__radio" role="region" aria-label="Counter radio player">
            <button
              type="button"
              className="ramenHUD__radioBtn"
              onClick={onPrevTrack}
              aria-label="Previous piano track"
              title="Previous track"
            >
              ‹
            </button>
            <button
              type="button"
              className={`ramenHUD__radioBtn ramenHUD__radioBtn--play${isRadioLive ? ' is-playing' : ''}`}
              data-radio-toggle="true"
              onClick={onToggleRadio}
              aria-pressed={isRadioLive}
              aria-label={isRadioLive ? 'Pause counter radio' : 'Play counter radio'}
              title={isRadioLive ? 'Pause radio' : 'Play radio'}
            >
              {isRadioLive ? '❚❚' : '▶'}
            </button>
            <span className="ramenHUD__radioTrack" title={`${trackTitle} — ${trackArtist}`}>
              <span className={`ramenHUD__radioDot${isRadioLive ? ' is-playing' : ''}`} aria-hidden="true" />
              <span className="ramenHUD__radioTitle">{trackTitle}</span>
            </span>
            <button
              type="button"
              className="ramenHUD__radioBtn"
              onClick={onNextTrack}
              aria-label="Next piano track"
              title="Next track"
            >
              ›
            </button>
          </div>

          <div className="ramenHUD__actions">
            {!isSeated ? (
              <button
                type="button"
                className="ramenHUD__pill ramenHUD__pill--primary"
                onClick={onEnterShop}
              >
                Enter Shop
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="ramenHUD__pill"
                  onClick={onBackToShelf}
                >
                  ← Back to Shelf
                </button>
                <button
                  type="button"
                  className="ramenHUD__pill ramenHUD__pill--primary"
                  onClick={onOpenMenu || onToggleMenu}
                >
                  Click Menu to read
                </button>
              </>
            )}
          </div>

          <div className="ramenHUD__hint" aria-live="polite">
            {!isSeated
              ? reducedMotion
                ? 'Use Enter Shop or arrows to step inside'
                : 'Scroll to step inside ↓'
              : canHeadTurn
                ? 'Drag or A/D to look around · Click Menu to open'
                : 'Click the counter menu to inspect'}
          </div>

          <div
            ref={setProgressNode}
            className="ramenHUD__progress"
            role="progressbar"
            aria-label="Shop entry progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            data-progress={seedProgress.toFixed(3)}
          >
            <span
              ref={setProgressFillNode}
              className="ramenHUD__progressFill"
              style={{ transform: `scaleX(${seedProgress.toFixed(4)})` }}
            />
          </div>
        </footer>
      )}
    </div>
  )
})
