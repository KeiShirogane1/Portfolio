import { memo, useEffect, useState } from 'react'

const NOREN_CHARS = ['ラ', 'ー', 'メ', 'ン', '店']
const NOREN_X = [108, 144, 180, 216, 252]
const AWNING_LINES_X = [94, 114, 134, 154, 174, 194, 214, 234, 254]
const COUNTER_SLATS_X = [110, 124, 138, 152, 166, 180, 194, 208, 222, 236, 250]
const BOWL_POSITIONS_X = [152, 204]

function RamenLoadingScreen({
  progress = 0,
  stageLabel = 'Preparing Shirogane Ramen...',
  ready = false,
  reducedMotion = false,
  onSkipToIde,
}) {
  const [phase, setPhase] = useState('visible')
  const pct = Math.max(0, Math.min(100, Math.round(progress)))

  useEffect(() => {
    if (!ready) {
      setPhase('visible')
      return undefined
    }

    if (reducedMotion) {
      setPhase('gone')
      return undefined
    }

    setPhase('leaving')
    const timer = window.setTimeout(() => {
      setPhase('gone')
    }, 420)
    return () => window.clearTimeout(timer)
  }, [ready, reducedMotion])

  if (phase === 'gone') {
    return null
  }

  const litFrame = pct >= 10
  const litSign = pct >= 25
  const litNoren = pct >= 42
  const litLanterns = pct >= 60
  const litBowls = pct >= 78
  const litFull = pct >= 92

  return (
    <div
      className={`ramenLoader${phase === 'leaving' ? ' is-leaving' : ''}${litFull ? ' is-full' : ''}`}
      role="status"
      aria-live="polite"
      aria-label={`Loading Shirogane Ramen 3D portfolio, ${pct}%`}
      style={phase === 'leaving' ? { pointerEvents: 'none' } : undefined}
    >
      <div className="ramenLoader__ambient" aria-hidden="true" />

      <div className="ramenLoader__card">
        <div className="ramenLoader__scene">
          <svg
            className="ramenLoader__svg"
            viewBox="0 0 360 236"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <defs>
              <radialGradient id="ramenShopAura" cx="50%" cy="60%" r="55%">
                <stop offset="0%" stopColor="#e5b060" stopOpacity="0.45" />
                <stop offset="55%" stopColor="#e84b26" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#0d0a09" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="lanternGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#f5efe4" stopOpacity="0.95" />
                <stop offset="38%" stopColor="#e5b060" stopOpacity="0.68" />
                <stop offset="72%" stopColor="#e84b26" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#0d0a09" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="signBg" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#e84b26" />
                <stop offset="100%" stopColor="#9c2410" />
              </linearGradient>
              <linearGradient id="hinokiTop" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#b98344" />
                <stop offset="50%" stopColor="#e5b060" />
                <stop offset="100%" stopColor="#b98344" />
              </linearGradient>
            </defs>

            {/* Full shop warm radial aura (>=92%) */}
            <ellipse
              cx="180"
              cy="142"
              rx="168"
              ry="102"
              fill="url(#ramenShopAura)"
              className={`ramenLoader__part ramenLoader__fullAura${litFull ? ' is-lit' : ''}`}
            />

            {/* Shelf base */}
            <rect
              x="14"
              y="208"
              width="332"
              height="10"
              rx="2"
              fill="#1b110d"
              stroke="#4d3123"
              strokeWidth="1"
              className={`ramenLoader__part ramenLoader__frame${litFrame ? ' is-lit' : ''}`}
            />

            {/* Flanking bookshelf book spines */}
            <g className={`ramenLoader__part ramenLoader__frame${litFrame ? ' is-lit' : ''}`}>
              <rect x="20" y="54" width="16" height="154" rx="1.5" fill="#1e130e" stroke="#452b1f" />
              <rect x="38" y="42" width="20" height="166" rx="1.5" fill="#2a1912" stroke="#5b3826" />
              <rect x="60" y="64" width="14" height="144" rx="1.5" fill="#22150f" stroke="#4b2f21" />
              <rect x="286" y="60" width="15" height="148" rx="1.5" fill="#22150f" stroke="#4b2f21" />
              <rect x="303" y="44" width="19" height="164" rx="1.5" fill="#2a1912" stroke="#5b3826" />
              <rect x="324" y="58" width="16" height="150" rx="1.5" fill="#1e130e" stroke="#452b1f" />
            </g>

            {/* Timber bookshelf alcove frame & corrugated awning (>=10%) */}
            <g className={`ramenLoader__part ramenLoader__frame${litFrame ? ' is-lit' : ''}`}>
              <rect x="78" y="24" width="204" height="184" rx="3" fill="#140d0a" stroke="#5c3927" strokeWidth="2" />
              <rect x="86" y="32" width="188" height="176" fill="#0f0a08" stroke="#3a2318" strokeWidth="1" />
              {/* Corrugated awning */}
              <path d="M84 74 L276 74 L282 88 L78 88 Z" fill="#2a1912" stroke="#633e2b" strokeWidth="1.2" />
              {AWNING_LINES_X.map((ax) => (
                <line key={ax} x1={ax} y1="74" x2={ax - 2} y2="88" stroke="#4e3021" strokeWidth="1.2" />
              ))}
            </g>

            {/* Lightbox Signboard: シロガネ ラーメン (>=25%) */}
            <g className={`ramenLoader__part ramenLoader__sign${litSign ? ' is-lit' : ''}`}>
              <rect
                x="92"
                y="38"
                width="176"
                height="30"
                rx="3"
                fill="url(#signBg)"
                stroke="#e5b060"
                strokeWidth="1.5"
              />
              <text
                x="180"
                y="57"
                textAnchor="middle"
                fill="#f5efe4"
                fontSize="13.5"
                fontWeight="800"
                letterSpacing="2"
                fontFamily="'Hiragino Kaku Gothic ProN', 'Yu Gothic', sans-serif"
              >
                シロガネ ラーメン
              </text>
            </g>

            {/* Interior counter & warm back wall */}
            <g className={`ramenLoader__part ramenLoader__lanterns${litLanterns ? ' is-lit' : ''}`}>
              <rect x="94" y="168" width="172" height="10" rx="1.5" fill="url(#hinokiTop)" />
              <rect x="98" y="178" width="164" height="30" fill="#2a1912" />
              {COUNTER_SLATS_X.map((sx) => (
                <line key={sx} x1={sx} y1="178" x2={sx} y2="208" stroke="#1b100b" strokeWidth="1.4" />
              ))}
            </g>

            {/* Twin hanging Chochin paper lanterns & counter radial aura (>=60%) */}
            <g className={`ramenLoader__part ramenLoader__lanterns${litLanterns ? ' is-lit' : ''}`}>
              <circle cx="122" cy="140" r="28" fill="url(#lanternGlow)" />
              <circle cx="238" cy="140" r="28" fill="url(#lanternGlow)" />

              {/* Left Chochin */}
              <line x1="122" y1="88" x2="122" y2="126" stroke="#2a1912" strokeWidth="1.5" />
              <ellipse cx="122" cy="140" rx="11" ry="15" fill="#e84b26" stroke="#e5b060" strokeWidth="1.1" />
              <line x1="112" y1="135" x2="132" y2="135" stroke="#2a1912" strokeWidth="0.9" />
              <line x1="111" y1="140" x2="133" y2="140" stroke="#2a1912" strokeWidth="0.9" />
              <line x1="112" y1="145" x2="132" y2="145" stroke="#2a1912" strokeWidth="0.9" />
              <rect x="116" y="124" width="12" height="3" rx="1" fill="#1a100b" />
              <rect x="116" y="153" width="12" height="3" rx="1" fill="#1a100b" />

              {/* Right Chochin */}
              <line x1="238" y1="88" x2="238" y2="126" stroke="#2a1912" strokeWidth="1.5" />
              <ellipse cx="238" cy="140" rx="11" ry="15" fill="#e84b26" stroke="#e5b060" strokeWidth="1.1" />
              <line x1="228" y1="135" x2="248" y2="135" stroke="#2a1912" strokeWidth="0.9" />
              <line x1="227" y1="140" x2="249" y2="140" stroke="#2a1912" strokeWidth="0.9" />
              <line x1="228" y1="145" x2="248" y2="145" stroke="#2a1912" strokeWidth="0.9" />
              <rect x="232" y="124" width="12" height="3" rx="1" fill="#1a100b" />
              <rect x="232" y="153" width="12" height="3" rx="1" fill="#1a100b" />
            </g>

            {/* Ramen bowls & rising steam wisps (>=78%) */}
            <g className={`ramenLoader__part ramenLoader__bowls${litBowls ? ' is-lit' : ''}`}>
              {/* Center & side ramen bowls */}
              {BOWL_POSITIONS_X.map((bx) => (
                <g key={bx}>
                  <path
                    d={`M ${bx - 12} 162 Q ${bx} 170 ${bx + 12} 162 L ${bx + 14} 158 L ${bx - 14} 158 Z`}
                    fill="#2a1912"
                    stroke="#e5b060"
                    strokeWidth="1"
                  />
                  <ellipse cx={bx} cy="158" rx="13" ry="2.6" fill="#e5b060" opacity="0.88" />
                  <path
                    d={`M ${bx - 4} 153 C ${bx - 7} 147, ${bx - 1} 142, ${bx - 4} 135`}
                    stroke="#f5efe4"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    className="ramenLoader__steam ramenLoader__steam--a"
                  />
                  <path
                    d={`M ${bx + 4} 153 C ${bx + 7} 146, ${bx + 1} 140, ${bx + 4} 133`}
                    stroke="#e5b060"
                    strokeWidth="1.2"
                    strokeLinecap="round"
                    className="ramenLoader__steam ramenLoader__steam--b"
                  />
                </g>
              ))}
            </g>

            {/* 5 hanging Noren curtains glowing sequentially (>=42%) */}
            <g className="ramenLoader__norenGroup">
              <line
                x1="90"
                y1="91"
                x2="270"
                y2="91"
                stroke="#e5b060"
                strokeWidth="1.8"
                className={`ramenLoader__part ramenLoader__frame${litFrame ? ' is-lit' : ''}`}
              />
              {NOREN_CHARS.map((ch, idx) => {
                const panelThreshold = 42 + idx * 3
                const isPanelLit = litNoren && pct >= panelThreshold
                return (
                  <g
                    key={ch + idx}
                    className={`ramenLoader__part ramenLoader__norenPanel${isPanelLit ? ' is-lit' : ''}`}
                    style={{ transitionDelay: `${idx * 45}ms` }}
                  >
                    <rect
                      x={NOREN_X[idx] - 15}
                      y="91"
                      width="30"
                      height="32"
                      rx="1.5"
                      fill="#e84b26"
                      stroke="#f5efe4"
                      strokeOpacity="0.35"
                      strokeWidth="0.8"
                    />
                    <text
                      x={NOREN_X[idx]}
                      y="112"
                      textAnchor="middle"
                      fill="#f5efe4"
                      fontSize="14"
                      fontWeight="700"
                      fontFamily="'Hiragino Kaku Gothic ProN', 'Yu Gothic', sans-serif"
                    >
                      {ch}
                    </text>
                  </g>
                )
              })}
            </g>

            {/* Outer Torii pillars & Komainu silhouettes (>=92%) */}
            <g className={`ramenLoader__part ramenLoader__torii${litFull ? ' is-lit' : ''}`}>
              {/* Torii kasagi & nuki lintels */}
              <path d="M52 16 Q180 23 308 16 L303 23 Q180 28 57 23 Z" fill="#e84b26" stroke="#e5b060" strokeWidth="1" />
              <rect x="66" y="30" width="228" height="5" rx="1" fill="#c93a23" />
              {/* Left & right Torii pillars */}
              <rect x="74" y="23" width="9" height="185" fill="#d93f22" />
              <rect x="277" y="23" width="9" height="185" fill="#d93f22" />
              <rect x="72" y="198" width="13" height="10" rx="1" fill="#2a1912" />
              <rect x="275" y="198" width="13" height="10" rx="1" fill="#2a1912" />

              {/* Komainu pedestals & guardian silhouettes */}
              <g>
                <rect x="36" y="182" width="26" height="26" rx="2" fill="#2a1912" stroke="#e5b060" strokeOpacity="0.55" />
                <path
                  d="M42 182 C42 168, 45 162, 50 162 C54 162, 57 167, 56 174 L59 182 Z"
                  fill="#f5efe4"
                  fillOpacity="0.82"
                />
                <circle cx="49" cy="160" r="4.8" fill="#f5efe4" fillOpacity="0.86" />

                <rect x="298" y="182" width="26" height="26" rx="2" fill="#2a1912" stroke="#e5b060" strokeOpacity="0.55" />
                <path
                  d="M301 182 L304 174 C303 167, 306 162, 310 162 C315 162, 318 168, 318 182 Z"
                  fill="#f5efe4"
                  fillOpacity="0.82"
                />
                <circle cx="311" cy="160" r="4.8" fill="#f5efe4" fillOpacity="0.86" />
              </g>
            </g>
          </svg>
        </div>

        <div className="ramenLoader__meta">
          <div className="ramenLoader__titleRow">
            <span className="ramenLoader__brand">Shirogane Ramen</span>
            <span className="ramenLoader__pct" data-progress={pct}>
              {pct}%
            </span>
          </div>

          <div
            className="ramenLoader__bar"
            role="progressbar"
            aria-label="3D Ramen Shop loading progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
          >
            <span
              className="ramenLoader__barFill"
              style={{ transform: `scaleX(${(pct / 100).toFixed(4)})` }}
            />
          </div>

          <div className="ramenLoader__footer">
            <span className="ramenLoader__stage">{stageLabel}</span>
            <button
              type="button"
              className="ramenLoader__skip"
              onClick={() => onSkipToIde?.()}
            >
              Skip to IDE
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default memo(RamenLoadingScreen)
