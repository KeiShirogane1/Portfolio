import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

const DEFAULT_MIXER_VOLUMES = {
  master: 0.85,
  music: 0.72,
  cooking: 0.85,
  ambience: 0.80,
  companions: 0.85,
}

const MIXER_CHANNELS = [
  { key: 'master', label: 'Master Volume' },
  { key: 'music', label: 'Piano Music' },
  { key: 'cooking', label: 'Cooking & Kitchen SFX' },
  { key: 'ambience', label: 'Night Rain' },
  { key: 'companions', label: 'Companions' },
]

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
  volumes: volumesProp,
  webglLost = false,
  reducedMotion = false,
  onEnterShop,
  onBackToShelf,
  onOpenMenu,
  onToggleMenu,
  onToggleSound,
  onVolumeChange,
  onUnlockAudio,
  onToggleRadio,
  onNextTrack,
  onPrevTrack,
  onJumpProgress,
}) {
  const localProgressRef = useRef(null)
  const localProgressFillRef = useRef(null)
  const mixerRef = useRef(null)
  const soundTriggerRef = useRef(null)
  const [mixerOpen, setMixerOpen] = useState(false)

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
  const trackTitle = radioState?.track?.title || 'Shirogane Radio'
  const trackArtist = radioState?.track?.artist || ''
  const volumes = volumesProp ?? radioState?.volumes ?? DEFAULT_MIXER_VOLUMES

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

  useEffect(() => {
    if (menuOpen) {
      setMixerOpen(false)
    }
  }, [menuOpen])

  useEffect(() => {
    if (!mixerOpen || menuOpen) return undefined
    const handlePointerDown = (e) => {
      const target = e.target
      if (mixerRef.current?.contains(target)) return
      if (soundTriggerRef.current?.contains(target)) return
      setMixerOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown, true)
    return () => document.removeEventListener('pointerdown', handlePointerDown, true)
  }, [mixerOpen, menuOpen])

  useEffect(() => {
    if (!mixerOpen || menuOpen) return undefined
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setMixerOpen(false)
        soundTriggerRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [mixerOpen, menuOpen])

  const handleSoundTriggerClick = useCallback(() => {
    const nextOpen = !mixerOpen
    setMixerOpen(nextOpen)
    if (nextOpen && soundEnabled) {
      onUnlockAudio?.()
    }
  }, [mixerOpen, soundEnabled, onUnlockAudio])

  const handleSliderInput = useCallback(
    (channel, rawPercent) => {
      const clamped = Math.max(0, Math.min(1, Number(rawPercent) / 100))
      if (soundEnabled) {
        onUnlockAudio?.()
      }
      onVolumeChange?.(channel, clamped)
    },
    [soundEnabled, onUnlockAudio, onVolumeChange]
  )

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
            ref={soundTriggerRef}
            type="button"
            className={`ramenHUD__ctrl ramenHUD__ctrl--sound${mixerOpen ? ' is-open' : ''}${!soundEnabled ? ' is-muted' : ''}`}
            aria-expanded={mixerOpen}
            aria-controls="ramen-sound-mixer"
            onClick={handleSoundTriggerClick}
            title={soundEnabled ? 'Open audio volume mixer' : 'Audio muted — open volume mixer'}
          >
            <span
              className={`ramenHUD__soundDot${soundEnabled ? ' is-active' : ''}`}
              aria-hidden="true"
            />
            <span>{soundEnabled ? 'Sound' : 'Muted'}</span>
          </button>

          {mixerOpen && !menuOpen && (
            <div
              id="ramen-sound-mixer"
              ref={mixerRef}
              className="ramenHUD__mixer"
              data-sound-mixer="true"
              role="dialog"
              aria-label="Audio Volume Mixer"
            >
              <div className="ramenHUD__mixerHead">
                <div className="ramenHUD__mixerHeading">
                  <span className="ramenHUD__mixerJp" lang="ja">
                    音響調整
                  </span>
                  <span className="ramenHUD__mixerSep" aria-hidden="true">
                    ·
                  </span>
                  <span className="ramenHUD__mixerTitle">Sound Mixer</span>
                </div>
                <button
                  type="button"
                  className={`ramenHUD__mixerMute${!soundEnabled ? ' is-muted' : ''}`}
                  data-sound-toggle="true"
                  aria-pressed={!soundEnabled}
                  onClick={() => onToggleSound?.()}
                >
                  <span className="ramenHUD__mixerMuteDot" aria-hidden="true" />
                  <span>{soundEnabled ? 'Mute' : 'Unmute'}</span>
                </button>
              </div>

              <div className="ramenHUD__mixerBody">
                {MIXER_CHANNELS.map((ch) => {
                  const raw = Number(volumes?.[ch.key] ?? DEFAULT_MIXER_VOLUMES[ch.key])
                  const pctVal = Math.round(Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0)) * 100)
                  const sliderId = `ramen-mixer-${ch.key}`
                  return (
                    <div key={ch.key} className="ramenHUD__mixerRow">
                      <div className="ramenHUD__mixerMeta">
                        <label htmlFor={sliderId} className="ramenHUD__mixerLabel">
                          {ch.label}
                        </label>
                        <output htmlFor={sliderId} className="ramenHUD__mixerVal">
                          {pctVal}%
                        </output>
                      </div>
                      <input
                        id={sliderId}
                        type="range"
                        className="ramenHUD__slider"
                        min={0}
                        max={100}
                        step={1}
                        value={pctVal}
                        style={{ '--slider-pct': `${pctVal}%` }}
                        aria-label={`${ch.label} (${pctVal}%)`}
                        onPointerDown={() => {
                          if (soundEnabled) onUnlockAudio?.()
                        }}
                        onChange={(e) => handleSliderInput(ch.key, e.target.value)}
                      />
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </header>

      {webglLost && (
        <div className="ramenHUD__recovery" role="alert">
          <p>Graphics context paused on this device. Reload to restore the 3D ramen shop.</p>
          <button
            type="button"
            className="ramenHUD__pill ramenHUD__pill--primary"
            onClick={() => window.location.reload()}
          >
            Reload Shop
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
            <span
              className="ramenHUD__radioTrack"
              title={trackArtist ? `${trackTitle} — ${trackArtist}` : trackTitle}
            >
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
