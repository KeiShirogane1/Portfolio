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

const EQ_BARS = [0, 1, 2, 3, 4, 5]

function RamenCrestIcon() {
  return (
    <svg
      className="ramenHUD__crestSvg"
      viewBox="0 0 36 36"
      width="36"
      height="36"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="18" cy="18" r="16.5" stroke="#d8aa62" strokeWidth="1.2" fill="#18100c" />
      <circle cx="18" cy="18" r="14" stroke="rgba(216, 170, 98, 0.35)" strokeWidth="0.75" />
      {/* Diagonal chopsticks */}
      <line x1="12" y1="9.5" x2="27" y2="14.5" stroke="#e5c384" strokeWidth="1.35" strokeLinecap="round" />
      <line x1="11" y1="12" x2="26.5" y2="16.2" stroke="#d8aa62" strokeWidth="1.2" strokeLinecap="round" />
      {/* Steam wisps */}
      <path d="M13 15.2C12.2 13.7 13.8 12.6 13.1 11" stroke="#e5c384" strokeWidth="1.1" strokeLinecap="round" />
      <path d="M17.5 14.8C16.7 13.3 18.3 12.1 17.6 10.6" stroke="#e5c384" strokeWidth="1.1" strokeLinecap="round" />
      {/* Bowl & base */}
      <path
        d="M8.5 18.5H27.5C27.1 23.2 23.3 26.4 18 26.4C12.7 26.4 8.9 23.2 8.5 18.5Z"
        stroke="#e5c384"
        strokeWidth="1.35"
        fill="rgba(216, 170, 98, 0.14)"
      />
      <path d="M10.5 21.1Q14.2 19.8 18 21.1T25.5 21.1" stroke="#d8aa62" strokeWidth="1.05" strokeLinecap="round" />
      <path d="M14.2 26.4L13.5 28.4H22.5L21.8 26.4" stroke="#e5c384" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function SpeakerIcon({ enabled }) {
  return (
    <svg
      className="ramenHUD__iconSvg"
      viewBox="0 0 18 18"
      width="14"
      height="14"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M3.2 6.8H6.1L10.1 3.6V14.4L6.1 11.2H3.2C2.65 11.2 2.2 10.75 2.2 10.2V7.8C2.2 7.25 2.65 6.8 3.2 6.8Z"
        fill="currentColor"
      />
      {enabled ? (
        <>
          <path d="M12.4 6.5C13.3 7.4 13.3 10.6 12.4 11.5" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" />
          <path d="M14.4 4.7C16.1 6.7 16.1 11.3 14.4 13.3" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" />
        </>
      ) : (
        <path d="M12.2 6.3L15.8 11.7M15.8 6.3L12.2 11.7" stroke="#e84b26" strokeWidth="1.6" strokeLinecap="round" />
      )}
    </svg>
  )
}

function GearIcon() {
  return (
    <svg
      className="ramenHUD__iconSvg"
      viewBox="0 0 20 20"
      width="15"
      height="15"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="10" cy="10" r="2.6" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M10 2.6V4.4M10 15.6V17.4M2.6 10H4.4M15.6 10H17.4M4.8 4.8L6.1 6.1M13.9 13.9L15.2 15.2M15.2 4.8L13.9 6.1M6.1 13.9L4.8 15.2"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinecap="round"
      />
      <circle cx="10" cy="10" r="5.5" stroke="currentColor" strokeWidth="1.25" strokeDasharray="2.8 1.9" />
    </svg>
  )
}

function BookIcon() {
  return (
    <svg
      className="ramenHUD__iconSvg"
      viewBox="0 0 20 20"
      width="15"
      height="15"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M2.8 4.5C2.8 3.95 3.25 3.5 3.8 3.5H8.2C9.2 3.5 10 4.3 10 5.3V16.2C9.3 15.55 8.4 15.2 7.4 15.2H3.8C3.25 15.2 2.8 14.75 2.8 14.2V4.5Z"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinejoin="round"
      />
      <path
        d="M17.2 4.5C17.2 3.95 16.75 3.5 16.2 3.5H11.8C10.8 3.5 10 4.3 10 5.3V16.2C10.7 15.55 11.6 15.2 12.6 15.2H16.2C16.75 15.2 17.2 14.75 17.2 14.2V4.5Z"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function MouseIcon() {
  return (
    <svg
      className="ramenHUD__iconSvg"
      viewBox="0 0 16 20"
      width="12"
      height="15"
      fill="none"
      aria-hidden="true"
    >
      <rect x="2.5" y="1.5" width="11" height="17" rx="5.5" stroke="currentColor" strokeWidth="1.35" />
      <line x1="8" y1="4.8" x2="8" y2="8.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

function PlaqueBadge() {
  return (
    <div className="ramenHUD__plaque">
      <div className="ramenHUD__plaqueCrest">
        <RamenCrestIcon />
      </div>
      <div className="ramenHUD__plaqueText">
        <span className="ramenHUD__plaqueTitle">SHIROGANE RAMEN</span>
        <span className="ramenHUD__plaqueJp" lang="ja">
          白銀ラーメン
        </span>
        <span className="ramenHUD__plaqueStatus">
          <span className="ramenHUD__statusDot" aria-hidden="true" />
          <span>OPEN · LATE NIGHT</span>
        </span>
      </div>
    </div>
  )
}

export default memo(function RamenHUD({
  introPhase = 'shelf_ready',
  progress = 0,
  isSeated: isSeatedProp,
  canHeadTurn: canHeadTurnProp,
  canInspectMenu: canInspectMenuProp,
  currentProgressRef,
  progressRef,
  progressFillRef,
  menuPromptRef,
  menuOpen = false,
  paintingPhase = 'closed',
  paintingActive = false,
  inspectTooltip = null,
  soundEnabled = true,
  radioState = null,
  volumes: volumesProp,
  webglLost = false,
  reducedMotion = false,
  onEnterShop,
  onBackToShelf,
  onOpenMenu,
  onToggleMenu,
  onClosePainting,
  onToggleSound,
  onVolumeChange,
  onUnlockAudio,
  onToggleRadio,
  onNextTrack,
  onPrevTrack,
  onJumpProgress,
  onSkipIntro,
  onReplayIntro,
}) {
  const localProgressRef = useRef(null)
  const localProgressFillRef = useRef(null)
  const mixerRef = useRef(null)
  const gearTriggerRef = useRef(null)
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

  const isLoading = introPhase === 'loading'
  const isIntro = introPhase !== 'loading' && introPhase !== 'shelf_ready'
  const isShelfReady = introPhase === 'shelf_ready'
  const isSeated = isSeatedProp ?? progress >= 0.85
  const canHeadTurn = canHeadTurnProp ?? progress >= 0.88
  const canInspectMenu = canInspectMenuProp ?? progress >= 0.80
  const seedProgress = Math.max(0, Math.min(1, currentProgressRef?.current ?? progress))
  const pct = Math.round(seedProgress * 100)
  const isRadioLive = Boolean(soundEnabled && radioState?.radioPlaying)
  const trackTitle = radioState?.track?.title || 'Warm Broth Dawn'
  const trackArtist = radioState?.track?.artist || ''
  const volumes = volumesProp ?? radioState?.volumes ?? DEFAULT_MIXER_VOLUMES

  useLayoutEffect(() => {
    if (menuOpen || paintingActive || !isShelfReady || isSeated) return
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
  }, [menuOpen, paintingActive, isShelfReady, isSeated, currentProgressRef, progress])

  useEffect(() => {
    if (menuOpen || paintingActive || !isShelfReady) {
      setMixerOpen(false)
    }
  }, [menuOpen, paintingActive, isShelfReady])

  useEffect(() => {
    if (!mixerOpen || menuOpen || paintingActive) return undefined
    const handlePointerDown = (e) => {
      const target = e.target
      if (mixerRef.current?.contains(target)) return
      if (gearTriggerRef.current?.contains(target)) return
      setMixerOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown, true)
    return () => document.removeEventListener('pointerdown', handlePointerDown, true)
  }, [mixerOpen, menuOpen, paintingActive])

  useEffect(() => {
    if (!mixerOpen || menuOpen || paintingActive) return undefined
    const handleKeyDown = (e) => {
      if (
        e.key === 'Escape' &&
        !e.defaultPrevented &&
        !document.querySelector('[aria-labelledby="offcal-title"]')
      ) {
        e.preventDefault()
        setMixerOpen(false)
        gearTriggerRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [mixerOpen, menuOpen, paintingActive])

  const handleGearClick = useCallback(() => {
    const nextOpen = !mixerOpen
    setMixerOpen(nextOpen)
    if (nextOpen && soundEnabled) {
      onUnlockAudio?.()
    }
  }, [mixerOpen, soundEnabled, onUnlockAudio])

  const handleSoundPillClick = useCallback(() => {
    if (!soundEnabled) {
      onUnlockAudio?.()
    }
    onToggleSound?.()
  }, [soundEnabled, onUnlockAudio, onToggleSound])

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

  const handleReplayClick = useCallback(() => {
    setMixerOpen(false)
    onReplayIntro?.()
  }, [onReplayIntro])

  if (isLoading) {
    return null
  }

  return (
    <div
      className={`ramenHUD${isIntro ? ' is-intro' : ''}`}
      data-intro-phase={introPhase}
      aria-label="Shirogane Ramen controls"
    >
      {isShelfReady && (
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
      )}

      <header className="ramenHUD__top">
        <PlaqueBadge />

        {isIntro ? (
          <div className="ramenHUD__topRight">
            <button
              type="button"
              className={`ramenHUD__ctrl ramenHUD__ctrl--sound${!soundEnabled ? ' is-muted' : ''}`}
              data-sound-toggle="true"
              aria-pressed={!soundEnabled}
              onClick={handleSoundPillClick}
              title={soundEnabled ? 'Mute sound' : 'Unmute sound'}
            >
              <SpeakerIcon enabled={soundEnabled} />
              <span>{soundEnabled ? 'SOUND: ON' : 'SOUND: OFF'}</span>
            </button>
          </div>
        ) : (
          <div className="ramenHUD__topRight">
            <div className="ramenHUD__audioBar">
              <button
                type="button"
                className={`ramenHUD__soundBtn${!soundEnabled ? ' is-muted' : ''}`}
                data-sound-toggle="true"
                aria-pressed={!soundEnabled}
                onClick={handleSoundPillClick}
                title={soundEnabled ? 'Mute all audio' : 'Unmute audio'}
              >
                <SpeakerIcon enabled={soundEnabled} />
                <span>{soundEnabled ? 'SOUND: ON' : 'SOUND: OFF'}</span>
              </button>

              <span className="ramenHUD__audioSep" aria-hidden="true" />

              <div
                className="ramenHUD__nowPlaying"
                title={trackArtist ? `${trackTitle} — ${trackArtist}` : trackTitle}
              >
                <span className="ramenHUD__musicNote" aria-hidden="true">
                  ♪
                </span>
                <span className="ramenHUD__nowLabel">NOW PLAYING:</span>
                <span className="ramenHUD__trackName">{trackTitle}</span>
                <span
                  className={`ramenHUD__eq${isRadioLive && !reducedMotion ? ' is-playing' : ''}`}
                  aria-hidden="true"
                >
                  {EQ_BARS.map((idx) => (
                    <span
                      key={idx}
                      className="ramenHUD__eqBar"
                      style={{ '--eq-delay': `${idx * 110}ms` }}
                    />
                  ))}
                </span>
              </div>
            </div>

            <button
              ref={gearTriggerRef}
              type="button"
              className={`ramenHUD__gearBtn${mixerOpen ? ' is-open' : ''}`}
              aria-expanded={mixerOpen}
              aria-controls="ramen-sound-mixer"
              aria-label="Open sound mixer and intro settings"
              title="Settings & Sound Mixer"
              onClick={handleGearClick}
            >
              <GearIcon />
            </button>

            {mixerOpen && !menuOpen && !paintingActive && (
              <div
                id="ramen-sound-mixer"
                ref={mixerRef}
                className="ramenHUD__mixer"
                data-sound-mixer="true"
                role="dialog"
                aria-label="Settings and Audio Volume Mixer"
              >
                <div className="ramenHUD__mixerHead">
                  <div className="ramenHUD__mixerHeading">
                    <span className="ramenHUD__mixerJp" lang="ja">
                      音響調整
                    </span>
                    <span className="ramenHUD__mixerSep" aria-hidden="true">
                      ·
                    </span>
                    <span className="ramenHUD__mixerTitle">Settings & Sound</span>
                  </div>
                  <button
                    type="button"
                    className={`ramenHUD__mixerMute${!soundEnabled ? ' is-muted' : ''}`}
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
                    const pctVal = Math.round(
                      Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0)) * 100
                    )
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

                <div className="ramenHUD__mixerRadio" role="region" aria-label="Counter radio player">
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
                    <span
                      className={`ramenHUD__radioDot${isRadioLive ? ' is-playing' : ''}`}
                      aria-hidden="true"
                    />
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

                <div className="ramenHUD__mixerFooter">
                  <button
                    type="button"
                    className="ramenHUD__replayBtn"
                    data-replay-intro="true"
                    onClick={handleReplayClick}
                  >
                    <span aria-hidden="true">↺</span>
                    <span>Replay Intro</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </header>

      {isShelfReady && canInspectMenu && !menuOpen && !paintingActive && !mixerOpen && (
        <button
          ref={menuPromptRef}
          type="button"
          className="ramenHUD__menuPrompt"
          onClick={onOpenMenu || onToggleMenu}
          aria-label="Click to read menu (shortcut E)"
        >
          <span className="ramenHUD__menuPromptInner">
            <BookIcon />
            <span>CLICK TO READ MENU</span>
          </span>
          <kbd className="ramenHUD__keycap">E</kbd>
        </button>
      )}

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

      {isShelfReady && !menuOpen && !paintingActive && inspectTooltip?.title && (
        <div
          key={inspectTooltip.nonce || inspectTooltip.id}
          className="ramenHUD__inspectToast"
          role="status"
          aria-live="polite"
          data-inspect-toast="true"
          data-inspect-id={inspectTooltip.id || ''}
        >
          <div className="ramenHUD__inspectHead">
            {inspectTooltip.jp ? (
              <span className="ramenHUD__inspectJp" lang="ja">
                {inspectTooltip.jp}
              </span>
            ) : null}
            <strong className="ramenHUD__inspectTitle">{inspectTooltip.title}</strong>
          </div>
          {inspectTooltip.subtitle ? (
            <span className="ramenHUD__inspectSub">{inspectTooltip.subtitle}</span>
          ) : null}
        </div>
      )}

      {isIntro && (
        <footer className="ramenHUD__introFooter">
          <button
            type="button"
            className="ramenHUD__skipBtn"
            data-skip-intro="true"
            onClick={onSkipIntro}
          >
            <span>Skip Intro</span>
            <span aria-hidden="true">→</span>
          </button>
        </footer>
      )}

      {isShelfReady && !menuOpen && paintingPhase === 'open' && (
        <footer className="ramenHUD__bottom ramenHUD__bottom--painting">
          <button
            type="button"
            className="ramenHUD__returnPaintingBtn"
            data-return-painting="true"
            onClick={onClosePainting}
          >
            <span aria-hidden="true">←</span>
            <span>Return Painting (Esc)</span>
          </button>
        </footer>
      )}

      {isShelfReady && !menuOpen && !paintingActive && !isSeated && (
        <footer className="ramenHUD__bottom ramenHUD__bottom--shelf">
          <div className="ramenHUD__actions">
            <button
              type="button"
              className="ramenHUD__pill ramenHUD__pill--primary"
              onClick={onEnterShop}
            >
              Enter Shop
            </button>
          </div>

          <div className="ramenHUD__hint" aria-live="polite">
            {reducedMotion
              ? 'Use Enter Shop or arrows to step inside'
              : 'Scroll to step inside ↓'}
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

      {isShelfReady && !menuOpen && !paintingActive && isSeated && (
        <footer className="ramenHUD__bottom ramenHUD__bottom--seated">
          <div className="ramenHUD__seatedLeft">
            <button
              type="button"
              className="ramenHUD__backBtn"
              onClick={onBackToShelf}
            >
              <span aria-hidden="true">←</span>
              <span>BACK TO SHELF</span>
            </button>
          </div>

          <div className="ramenHUD__seatedCenter">
            <button
              type="button"
              className="ramenHUD__readMenuBtn"
              onClick={onOpenMenu || onToggleMenu}
            >
              <span className="ramenHUD__readMenuTop">
                <BookIcon />
                <span>READ MENU</span>
              </span>
              <span className="ramenHUD__readMenuSub">[ Click to open ]</span>
            </button>
          </div>

          <div className="ramenHUD__seatedRight">
            <div className="ramenHUD__controlsPill" aria-live="polite">
              <span className="ramenHUD__controlsDesktop">
                <MouseIcon />
                <span>DRAG OR</span>
                <kbd className="ramenHUD__keycap ramenHUD__keycap--sm">A</kbd>
                <kbd className="ramenHUD__keycap ramenHUD__keycap--sm">D</kbd>
                <span>{canHeadTurn ? 'TO LOOK AROUND ·' : 'TO SETTLE IN ·'}</span>
                <MouseIcon />
                <span>CLICK OBJECTS TO INSPECT</span>
              </span>
              <span className="ramenHUD__controlsMobile">
                <MouseIcon />
                <span>DRAG TO LOOK · TAP OBJECTS</span>
              </span>
            </div>
          </div>
        </footer>
      )}
    </div>
  )
})
