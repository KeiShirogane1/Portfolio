export const RADIO_TRACKS = [
  {
    id: 'still-noren',
    title: 'Still Noren',
    jpTitle: '静かな暖簾',
    artist: 'Shirogane Original',
    license: 'CC0 1.0',
    src: '/audio/music/track-1-still-noren.mp3',
  },
  {
    id: 'midnight-lanterns',
    title: 'Midnight Lanterns',
    jpTitle: '深夜の提灯',
    artist: 'Shirogane Original',
    license: 'CC0 1.0',
    src: '/audio/music/track-2-midnight-lanterns.mp3',
  },
  {
    id: 'rain-on-hinoki',
    title: 'Rain on Hinoki',
    jpTitle: '檜の雨音',
    artist: 'Shirogane Original',
    license: 'CC0 1.0',
    src: '/audio/music/track-3-rain-on-hinoki.mp3',
  },
  {
    id: 'warm-broth-dawn',
    title: 'Warm Broth Dawn',
    jpTitle: '朝湯気の記憶',
    artist: 'Shirogane Original',
    license: 'CC0 1.0',
    src: '/audio/music/track-4-warm-broth-dawn.mp3',
  },
  {
    id: 'paper-moonlight',
    title: 'Paper Moonlight',
    jpTitle: '障子の月影',
    artist: 'Shirogane Original',
    license: 'CC0 1.0',
    src: '/audio/music/track-5-paper-moonlight.mp3',
  },
  {
    id: 'last-train-home',
    title: 'Last Train Home',
    jpTitle: '終電のあと',
    artist: 'Shirogane Original',
    license: 'CC0 1.0',
    src: '/audio/music/track-6-last-train-home.mp3',
  },
]

export const DEFAULT_MIXER_VOLUMES = {
  master: 0.85,
  music: 0.72,
  cooking: 0.85,
  ambience: 0.80,
  companions: 0.85,
}

const MIXER_STORAGE_KEY = 'ramen:audio-mixer:v1'
const MIXER_CHANNELS = ['master', 'music', 'cooking', 'ambience', 'companions']

const SFX_URLS = {
  nightAmbience: '/audio/sfx/night-ambience.mp3',
  boilingSimmer: '/audio/sfx/boiling-simmer.mp3',
  potStirring: '/audio/sfx/pot-stirring.mp3',
  knifeChopMeat: '/audio/sfx/knife-chop-meat.mp3',
  knifeChopVeg: '/audio/sfx/knife-chop-veg.mp3',
  catMeowAdult: '/audio/sfx/cat-meow-adult.mp3',
  catMeowKitten: '/audio/sfx/cat-meow-kitten.mp3',
  dogBark: '/audio/sfx/dog-bark.mp3',
}

const MAX_MUSIC_CACHE = 2
const MAX_PLAY_HISTORY = 24
const MASTER_VOLUME = 0.78
const MUSIC_BUS_CEILING = 0.42
const COOKING_BUS_CEILING = 1.0
const AMBIENCE_BUS_CEILING = 1.0
const COMPANIONS_BUS_CEILING = 1.0
const UI_SFX_BUS_VOLUME = 0.9

function clamp01(value, fallback) {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.max(0, Math.min(1, num))
}

function loadStoredVolumes() {
  const base = { ...DEFAULT_MIXER_VOLUMES }
  if (typeof window === 'undefined' || !window.localStorage) return base
  try {
    const raw = window.localStorage.getItem(MIXER_STORAGE_KEY)
    if (!raw) return base
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return base
    for (const ch of MIXER_CHANNELS) {
      if (ch in parsed) {
        base[ch] = clamp01(parsed[ch], DEFAULT_MIXER_VOLUMES[ch])
      }
    }
    return base
  } catch {
    return base
  }
}

function saveStoredVolumes(volumes) {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    window.localStorage.setItem(MIXER_STORAGE_KEY, JSON.stringify(volumes))
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function createSeededRandom(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function buildWoodFootstepBuffer(audioCtx, variant) {
  const sampleRate = audioCtx.sampleRate || 44100
  const durationSec = 0.14
  const length = Math.max(1024, Math.round(sampleRate * durationSec))
  const buffer = audioCtx.createBuffer(1, length, sampleRate)
  const data = buffer.getChannelData(0)

  const isRight = variant === 1
  const rand = createSeededRandom(isRight ? 0x89c3 : 0x51a7)
  const dt = 1 / sampleRate

  // Soft indoor heel-strike (75-155 Hz warm body thud + damped wooden floorboard resonances)
  const heelFStart = isRight ? 155 : 148
  const heelFEnd = isRight ? 82 : 76
  const heelTau = isRight ? 0.016 : 0.017
  const boardF1 = isRight ? 128 : 118
  const boardF2 = isRight ? 252 : 236
  const boardTau1 = isRight ? 0.026 : 0.028
  const boardTau2 = isRight ? 0.017 : 0.018

  // Subtle ~65ms-offset toe roll (110-195 Hz + soft 1.2 kHz filtered brush)
  const toeOffset = isRight ? 0.066 : 0.064
  const toeFStart = isRight ? 194 : 186
  const toeFEnd = isRight ? 118 : 112
  const toeBrushDur = 0.052
  const tailFadeStart = durationSec - 0.014

  // 2-pole bandpass coefficients for soft 1.2 kHz toe brush
  const w0 = (2 * Math.PI * 1200) / sampleRate
  const alpha = Math.sin(w0) / (2 * 1.4)
  const b0 = alpha / (1 + alpha)
  const b2 = -alpha / (1 + alpha)
  const a1 = (-2 * Math.cos(w0)) / (1 + alpha)
  const a2 = (1 - alpha) / (1 + alpha)
  let bpX1 = 0
  let bpX2 = 0
  let bpY1 = 0
  let bpY2 = 0

  // 1-pole band-limited contact scuff states for heel strike
  let lpFast = 0
  let lpSlow = 0
  const alphaFast = Math.min(1, (2 * Math.PI * 950) * dt)
  const alphaSlow = Math.min(1, (2 * Math.PI * 220) * dt)

  let heelPhase = 0
  let toePhase = 0
  let maxAbs = 0

  for (let i = 0; i < length; i += 1) {
    const t = i * dt
    const white = rand() * 2 - 1

    // Zero leading silence: sample 0 starts immediately on contact onset
    const heelOnset = Math.min(1, (t + dt) / 0.0012)
    const heelSweep = Math.exp(-t / 0.014)
    const heelFreq = heelFEnd + (heelFStart - heelFEnd) * heelSweep
    heelPhase += 2 * Math.PI * heelFreq * dt
    const heelEnv = heelOnset * Math.exp(-t / heelTau)
    const heelThud = heelEnv * (Math.sin(heelPhase) + 0.22 * Math.sin(heelPhase * 2))

    const board1 = Math.sin(2 * Math.PI * boardF1 * t) * Math.exp(-t / boardTau1)
    const board2 = Math.sin(2 * Math.PI * boardF2 * t) * Math.exp(-t / boardTau2)
    const woodRes = heelOnset * (0.42 * board1 + 0.22 * board2)

    lpFast += alphaFast * (white - lpFast)
    lpSlow += alphaSlow * (white - lpSlow)
    const scuff = (lpFast - lpSlow) * heelOnset * Math.exp(-t / 0.0055) * 0.16

    // Bandpass noise state runs continuously so there is no filter transient at toe onset
    const bpOut = b0 * white + b2 * bpX2 - a1 * bpY1 - a2 * bpY2
    bpX2 = bpX1
    bpX1 = white
    bpY2 = bpY1
    bpY1 = bpOut

    let toeSample = 0
    const tToe = t - toeOffset
    if (tToe >= 0) {
      const toeOnset = Math.min(1, (tToe + dt) / 0.003)
      const toeSweep = Math.exp(-tToe / 0.014)
      const toeFreq = toeFEnd + (toeFStart - toeFEnd) * toeSweep
      toePhase += 2 * Math.PI * toeFreq * dt
      const toeEnv = toeOnset * Math.exp(-tToe / 0.016)
      const toeThud = 0.45 * toeEnv * Math.sin(toePhase)
      const toeBoard = 0.16 * toeOnset * Math.sin(2 * Math.PI * boardF2 * tToe) * Math.exp(-tToe / 0.013)
      const brushEnv = tToe <= toeBrushDur ? Math.sin((Math.PI * tToe) / toeBrushDur) : 0
      const toeBrush = 0.16 * brushEnv * bpOut
      toeSample = toeThud + toeBoard + toeBrush
    }

    let tailEnv = 1
    if (t >= tailFadeStart) {
      const rem = Math.max(0, (durationSec - t) / 0.014)
      tailEnv = rem * rem
    }

    const sample = (heelThud + woodRes + scuff + toeSample) * tailEnv
    data[i] = sample
    const abs = Math.abs(sample)
    if (abs > maxAbs) maxAbs = abs
  }

  // Clean anti-clipping normalization (target peak 0.84)
  if (maxAbs > 0) {
    const scale = 0.84 / maxAbs
    for (let i = 0; i < length; i += 1) {
      data[i] *= scale
    }
  }
  data[length - 1] = 0
  return buffer
}

export function createRamenAudio() {
  let ctx = null
  let masterGain = null
  let musicGain = null
  let cookingGain = null
  let simmerGain = null
  let kitchenSfxGain = null
  let ambienceBusGain = null
  let ambienceMuffleFilter = null
  let ambienceGain = null
  let companionsGain = null
  let uiSfxGain = null

  const volumes = loadStoredVolumes()

  // Always start unmuted on initial page load
  let enabled = true
  let radioPlaying = true
  let hasUserToggledRadio = false
  let trackIndex = Math.floor(Math.random() * RADIO_TRACKS.length)
  let playHistory = [trackIndex]
  let historyCursor = 0
  let sceneProgress = 0
  let chefStirring = true
  let introAudioMode = 'bedroom'
  let introMusicScale = 0.22
  let introStepCounter = 0
  let chefStepCounter = 0
  let footstepBuffers = null
  let lastInteractiveCompanionAt = 0
  let disposed = false
  let isActivated = false

  const audioDebugState =
    typeof window !== 'undefined'
      ? (window.__RAMEN_AUDIO_DEBUG__ = {
          bufferReady: false,
          lastMode: introAudioMode,
          introStepCounter: 0,
          introFootsteps: [],
          chefFootstepCount: 0,
          disposed: false,
        })
      : null

  let suspendTimer = 0
  let startRaceTimer = 0
  let startRaceResolve = null
  let unlockRaceTimer = 0
  let unlockRaceResolve = null
  let unlockPromise = null
  let gestureAttached = false
  let foregroundAttached = false
  let musicGeneration = 0
  let currentMusicNode = null
  let currentMusicFade = null
  let currentMusicSrc = null

  let ambienceLoopNode = null
  let simmerLoopNode = null
  let fallbackSimmerNodes = null
  const pendingFadeEntries = new Set()
  let noiseBuffer = null
  let prewarmStarted = false
  let prewarmTimer = 0
  let prewarmIdleId = 0

  const GESTURE_EVENTS = ['pointerdown', 'touchend', 'click', 'keydown', 'wheel', 'touchstart']
  const GESTURE_LISTENER_OPTIONS = { passive: true, capture: true }

  const sfxPromises = new Map()
  const sfxBuffers = new Map()
  const musicCache = new Map()
  const musicPromises = new Map()
  const warnedUrls = new Set()
  const listeners = new Set()

  function getMasterTargetGain() {
    if (!enabled || volumes.master <= 0.001) return 0.0001
    return Math.max(0.0001, MASTER_VOLUME * volumes.master)
  }

  function getMusicTargetGain() {
    if (!enabled || !radioPlaying || volumes.music <= 0.001) return 0.0001
    return Math.max(0.0001, MUSIC_BUS_CEILING * volumes.music * introMusicScale)
  }

  function getIntroFilterTargetHz(mode) {
    if (mode === 'shrink_close') return 320
    if (mode === 'bedroom') return 680
    return 18000
  }

  function getIntroMusicScale(mode) {
    return mode === 'bedroom' || mode === 'shrink_close' ? 0.22 : 1.0
  }

  function rampFilterFreq(filterNode, targetHz, rampSec = 0.2) {
    if (!ctx || !filterNode) return
    const now = ctx.currentTime
    const safeTarget = Math.max(80, Math.min(20000, targetHz))
    filterNode.frequency.cancelScheduledValues(now)
    filterNode.frequency.setValueAtTime(Math.max(80, filterNode.frequency.value), now)
    filterNode.frequency.exponentialRampToValueAtTime(safeTarget, now + Math.max(0.01, rampSec))
  }

  function rampGain(gainNode, target, rampSec = 0.04) {
    if (!ctx || !gainNode) return
    const now = ctx.currentTime
    const safeTarget = Math.max(0.0001, target)
    gainNode.gain.cancelScheduledValues(now)
    gainNode.gain.setValueAtTime(Math.max(0.0001, gainNode.gain.value), now)
    gainNode.gain.linearRampToValueAtTime(safeTarget, now + rampSec)
  }

  function getRadioState() {
    return {
      soundEnabled: enabled,
      radioPlaying,
      trackIndex,
      track: RADIO_TRACKS[trackIndex],
      tracks: RADIO_TRACKS,
      volumes: { ...volumes },
    }
  }

  function notify() {
    const state = getRadioState()
    listeners.forEach((fn) => {
      try {
        fn(state)
      } catch {
        // Ignore subscriber errors
      }
    })
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return () => {}
    listeners.add(fn)
    return () => listeners.delete(fn)
  }

  function warnOnce(url, err) {
    if (warnedUrls.has(url)) return
    warnedUrls.add(url)
    console.warn(`[ramenAudio] Failed to load "${url}", using silent/procedural fallback.`, err)
  }

  function getOrCreateNoiseBuffer(audioCtx) {
    if (noiseBuffer) return noiseBuffer
    const length = audioCtx.sampleRate * 2
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate)
    const data = buffer.getChannelData(0)
    let lastOut = 0
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1
      lastOut = (lastOut + 0.03 * white) / 1.03
      data[i] = lastOut * 2.8
    }
    noiseBuffer = buffer
    return buffer
  }

  function computeAmbienceTargets() {
    const p = Math.max(0, Math.min(1, sceneProgress))
    // Outdoors (<0.45): night rain prominent; Indoors (>=0.45): kitchen simmer prominent
    const indoorMix = p <= 0.35 ? 0 : p >= 0.65 ? 1 : (p - 0.35) / 0.3
    const nightTarget = 0.112 * (1 - indoorMix * 0.62)
    const stirBoost = chefStirring ? 1.22 : 1.0
    const isBedroomMuffled = introAudioMode === 'bedroom' || introAudioMode === 'shrink_close'
    const simmerTarget = isBedroomMuffled
      ? 0.0001
      : (0.012 + 0.092 * indoorMix) * stirBoost
    return { nightTarget, simmerTarget }
  }

  function computeProximityGain() {
    if (sceneProgress < 0.1) return 0
    if (sceneProgress < 0.45) {
      const t = (sceneProgress - 0.1) / 0.35
      return 0.18 + t * 0.17
    }
    if (sceneProgress < 0.62) {
      const t = (sceneProgress - 0.45) / 0.17
      return 0.58 + t * 0.42
    }
    return 1.0
  }

  function updateEnvironmentGains(rampSec = 0.18) {
    if (!ctx || !ambienceGain || !simmerGain) return
    const { nightTarget, simmerTarget } = computeAmbienceTargets()
    rampGain(ambienceGain, nightTarget, rampSec)
    rampGain(simmerGain, simmerTarget, rampSec)
  }

  function initGraph() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return null
    try {
      ctx = new AudioCtx()
    } catch {
      ctx = null
      return null
    }
    ctx.addEventListener?.('statechange', onCtxStateChange)

    masterGain = ctx.createGain()
    masterGain.gain.value = 0.0001
    masterGain.connect(ctx.destination)

    musicGain = ctx.createGain()
    musicGain.gain.value = 0.0001
    musicGain.connect(masterGain)

    cookingGain = ctx.createGain()
    cookingGain.gain.value = Math.max(0.0001, COOKING_BUS_CEILING * volumes.cooking)
    cookingGain.connect(masterGain)

    introMusicScale = getIntroMusicScale(introAudioMode)

    simmerGain = ctx.createGain()
    simmerGain.gain.value = computeAmbienceTargets().simmerTarget
    simmerGain.connect(cookingGain)

    kitchenSfxGain = ctx.createGain()
    kitchenSfxGain.gain.value = 0.85
    kitchenSfxGain.connect(cookingGain)

    ambienceBusGain = ctx.createGain()
    ambienceBusGain.gain.value = Math.max(0.0001, AMBIENCE_BUS_CEILING * volumes.ambience)
    ambienceBusGain.connect(masterGain)

    ambienceMuffleFilter = ctx.createBiquadFilter()
    ambienceMuffleFilter.type = 'lowpass'
    ambienceMuffleFilter.Q.value = 0.7
    ambienceMuffleFilter.frequency.value = getIntroFilterTargetHz(introAudioMode)
    ambienceMuffleFilter.connect(ambienceBusGain)

    ambienceGain = ctx.createGain()
    ambienceGain.gain.value = 0.112
    ambienceGain.connect(ambienceMuffleFilter)

    companionsGain = ctx.createGain()
    companionsGain.gain.value = Math.max(0.0001, COMPANIONS_BUS_CEILING * volumes.companions)
    companionsGain.connect(masterGain)

    uiSfxGain = ctx.createGain()
    uiSfxGain.gain.value = UI_SFX_BUS_VOLUME
    uiSfxGain.connect(masterGain)

    footstepBuffers = [
      buildWoodFootstepBuffer(ctx, 0),
      buildWoodFootstepBuffer(ctx, 1),
    ]
    if (audioDebugState) {
      audioDebugState.bufferReady = true
    }

    updateEnvironmentGains(0.02)
    return ctx
  }

  async function fetchAndDecode(url) {
    if (disposed || !ctx) return null
    try {
      const response = await fetch(url)
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      const arrayBuffer = await response.arrayBuffer()
      if (disposed || !ctx) return null
      return await ctx.decodeAudioData(arrayBuffer)
    } catch (err) {
      warnOnce(url, err)
      return null
    }
  }

  function loadSfxBuffer(url) {
    if (disposed || !ctx) return Promise.resolve(null)
    if (sfxBuffers.has(url)) return Promise.resolve(sfxBuffers.get(url))
    if (sfxPromises.has(url)) return sfxPromises.get(url)

    const promise = fetchAndDecode(url).then((buffer) => {
      if (!disposed && buffer) {
        sfxBuffers.set(url, buffer)
      } else {
        sfxPromises.delete(url)
      }
      return buffer
    })
    sfxPromises.set(url, promise)
    return promise
  }

  function touchMusicLru(url, buffer) {
    if (musicCache.has(url)) {
      musicCache.delete(url)
    }
    musicCache.set(url, buffer)

    while (musicCache.size > MAX_MUSIC_CACHE) {
      let evictKey = null
      for (const key of musicCache.keys()) {
        if (key !== currentMusicSrc) {
          evictKey = key
          break
        }
      }
      if (!evictKey) {
        evictKey = musicCache.keys().next().value
      }
      if (!evictKey) break
      musicCache.delete(evictKey)
      musicPromises.delete(evictKey)
    }
  }

  function loadMusicBuffer(url) {
    if (disposed || !ctx) return Promise.resolve(null)
    if (musicCache.has(url)) {
      const buf = musicCache.get(url)
      touchMusicLru(url, buf)
      return Promise.resolve(buf)
    }
    if (musicPromises.has(url)) return musicPromises.get(url)

    const promise = fetchAndDecode(url).then((buffer) => {
      if (!disposed && buffer) {
        touchMusicLru(url, buffer)
      } else {
        musicPromises.delete(url)
      }
      return buffer
    })
    musicPromises.set(url, promise)
    return promise
  }

  function startProceduralSimmerFallback() {
    if (disposed || !ctx || !simmerGain || fallbackSimmerNodes) return
    const src = ctx.createBufferSource()
    src.buffer = getOrCreateNoiseBuffer(ctx)
    src.loop = true

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 320
    filter.Q.value = 0.8

    const gain = ctx.createGain()
    gain.gain.value = 0.35

    src.connect(filter)
    filter.connect(gain)
    gain.connect(simmerGain)
    src.start()
    fallbackSimmerNodes = { src, filter, gain }
  }

  function stopProceduralSimmerFallback() {
    if (!fallbackSimmerNodes) return
    try {
      fallbackSimmerNodes.src.stop()
    } catch {
      // Ignore already stopped
    }
    fallbackSimmerNodes = null
  }

  function ensureAmbientLoops() {
    if (disposed || !ctx) return

    if (!ambienceLoopNode) {
      loadSfxBuffer(SFX_URLS.nightAmbience).then((buffer) => {
        if (disposed || !enabled || !ctx || !ambienceGain || ambienceLoopNode || !buffer) return
        const src = ctx.createBufferSource()
        src.buffer = buffer
        src.loop = true
        src.connect(ambienceGain)
        src.start()
        ambienceLoopNode = src
      })
    }

    if (!simmerLoopNode) {
      loadSfxBuffer(SFX_URLS.boilingSimmer).then((buffer) => {
        if (disposed || !enabled || !ctx || !simmerGain || simmerLoopNode) return
        if (!buffer) {
          startProceduralSimmerFallback()
          return
        }
        stopProceduralSimmerFallback()
        const src = ctx.createBufferSource()
        src.buffer = buffer
        src.loop = true
        src.connect(simmerGain)
        src.start()
        simmerLoopNode = src
      })
    }
  }

  function scheduleIdlePrewarm(fn) {
    if (disposed || !ctx) return
    if (typeof window.requestIdleCallback === 'function') {
      prewarmIdleId = window.requestIdleCallback(() => {
        prewarmIdleId = 0
        fn()
      }, { timeout: 240 })
    } else {
      prewarmTimer = window.setTimeout(() => {
        prewarmTimer = 0
        fn()
      }, 90)
    }
  }

  function prewarmAudio() {
    if (prewarmStarted || disposed || !ctx) return
    prewarmStarted = true

    const activeTrack = RADIO_TRACKS[trackIndex]
    const priorityTasks = []
    if (activeTrack && radioPlaying) {
      priorityTasks.push(loadMusicBuffer(activeTrack.src))
    }
    priorityTasks.push(loadSfxBuffer(SFX_URLS.nightAmbience))
    priorityTasks.push(loadSfxBuffer(SFX_URLS.boilingSimmer))

    const deferredUrls = [
      SFX_URLS.potStirring,
      SFX_URLS.knifeChopMeat,
      SFX_URLS.knifeChopVeg,
      SFX_URLS.catMeowAdult,
      SFX_URLS.catMeowKitten,
      SFX_URLS.dogBark,
    ]
    if (activeTrack && !radioPlaying) {
      deferredUrls.push(activeTrack.src)
    }

    let nextIdx = 0
    const stepDeferred = () => {
      if (disposed || !ctx || nextIdx >= deferredUrls.length) return
      const url = deferredUrls[nextIdx]
      nextIdx += 1
      const loader = url.includes('/audio/music/') ? loadMusicBuffer : loadSfxBuffer
      loader(url).finally(() => {
        if (disposed || !ctx || nextIdx >= deferredUrls.length) return
        prewarmTimer = window.setTimeout(() => {
          prewarmTimer = 0
          scheduleIdlePrewarm(stepDeferred)
        }, 90)
      })
    }

    Promise.allSettled(priorityTasks).then(() => {
      if (disposed || !ctx) return
      prewarmTimer = window.setTimeout(() => {
        prewarmTimer = 0
        scheduleIdlePrewarm(stepDeferred)
      }, 90)
    })
  }

  function stopCurrentMusicNode(fadeSec = 0.18) {
    const oldNode = currentMusicNode
    const oldFade = currentMusicFade

    if (oldNode) {
      oldNode.onended = null
    }

    if (!ctx || fadeSec <= 0) {
      try {
        oldNode?.stop()
      } catch {
        // Ignore already stopped
      }
      try {
        oldNode?.disconnect()
      } catch {
        // Ignore disconnect errors
      }
      try {
        oldFade?.disconnect()
      } catch {
        // Ignore disconnect errors
      }
      currentMusicNode = null
      currentMusicFade = null
      currentMusicSrc = null
      return
    }

    if (oldFade) {
      const now = ctx.currentTime
      oldFade.gain.cancelScheduledValues(now)
      oldFade.gain.setValueAtTime(Math.max(0.0001, oldFade.gain.value), now)
      oldFade.gain.linearRampToValueAtTime(0.0001, now + fadeSec)
    }

    currentMusicNode = null
    currentMusicFade = null
    currentMusicSrc = null

    if (!oldNode && !oldFade) return

    const entry = {
      timerId: 0,
      node: oldNode,
      fade: oldFade,
    }
    entry.timerId = window.setTimeout(() => {
      pendingFadeEntries.delete(entry)
      try {
        entry.node?.stop()
      } catch {
        // Ignore already stopped
      }
      try {
        entry.node?.disconnect()
      } catch {
        // Ignore disconnect errors
      }
      try {
        entry.fade?.disconnect()
      } catch {
        // Ignore disconnect errors
      }
    }, Math.round(fadeSec * 1000) + 25)
    pendingFadeEntries.add(entry)
  }

  async function startTrackPlayback(index, fadeSec = 0.18) {
    if (disposed || !ctx || !musicGain) return false
    const track = RADIO_TRACKS[index]
    if (!track) return false

    const gen = ++musicGeneration
    const prevSrc = currentMusicSrc
    if (prevSrc && prevSrc === track.src && currentMusicNode) {
      rampGain(musicGain, getMusicTargetGain(), fadeSec)
      return true
    }

    stopCurrentMusicNode(fadeSec)
    const buffer = await loadMusicBuffer(track.src)
    if (
      disposed ||
      !ctx ||
      !enabled ||
      !radioPlaying ||
      ctx.state !== 'running' ||
      gen !== musicGeneration
    ) {
      return false
    }
    if (!buffer) {
      return false
    }

    const now = ctx.currentTime
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = false

    const trackFade = ctx.createGain()
    trackFade.gain.setValueAtTime(0.0001, now)
    trackFade.gain.linearRampToValueAtTime(1.0, now + fadeSec)

    source.connect(trackFade)
    trackFade.connect(musicGain)

    rampGain(musicGain, getMusicTargetGain(), fadeSec)

    source.onended = () => {
      if (currentMusicNode === source) {
        currentMusicNode = null
        currentMusicFade = null
        currentMusicSrc = null
      }
      try {
        source.disconnect()
      } catch {
        // Ignore disconnect errors
      }
      try {
        trackFade.disconnect()
      } catch {
        // Ignore disconnect errors
      }
      if (gen === musicGeneration && !disposed && enabled && radioPlaying) {
        nextTrack()
      }
    }

    source.start(now)
    currentMusicNode = source
    currentMusicFade = trackFade
    currentMusicSrc = track.src
    return true
  }

  function cleanupGestureUnlock() {
    if (!gestureAttached) return
    gestureAttached = false
    if (typeof window === 'undefined') return
    for (const evt of GESTURE_EVENTS) {
      window.removeEventListener(evt, onFirstGesture, GESTURE_LISTENER_OPTIONS)
    }
  }

  function onFirstGesture(event) {
    if (disposed || !enabled) {
      cleanupGestureUnlock()
      return
    }
    if (
      typeof Element !== 'undefined' &&
      event?.target instanceof Element &&
      event.target.closest('[data-sound-toggle], [data-radio-toggle]')
    ) {
      return
    }
    unlockAndEnable()
  }

  function attachGestureUnlock() {
    if (gestureAttached || disposed || !enabled || typeof window === 'undefined') return
    gestureAttached = true
    for (const evt of GESTURE_EVENTS) {
      window.addEventListener(evt, onFirstGesture, GESTURE_LISTENER_OPTIONS)
    }
  }

  function cleanupForegroundRecovery() {
    if (!foregroundAttached) return
    foregroundAttached = false
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onForegroundResume)
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pageshow', onForegroundResume)
    }
  }

  function attachForegroundRecovery() {
    if (foregroundAttached || disposed) return
    foregroundAttached = true
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onForegroundResume)
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pageshow', onForegroundResume)
    }
  }

  function onForegroundResume() {
    if (disposed || !enabled || !ctx) return
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
      ctx.resume().catch(() => {})
    }
  }

  function onCtxStateChange() {
    if (disposed || !ctx) return
    if (ctx.state === 'running') {
      if (!enabled) {
        ctx.suspend().catch(() => {})
        return
      }
      if (!isActivated) {
        activateAudio()
      }
      return
    }
    if (
      enabled &&
      typeof document !== 'undefined' &&
      document.visibilityState === 'visible' &&
      (ctx.state === 'suspended' || ctx.state === 'interrupted')
    ) {
      ctx.resume().catch(() => {})
    }
  }

  function activateAudio() {
    if (disposed || !enabled || !ctx || ctx.state !== 'running') return
    cleanupGestureUnlock()

    if (!isActivated) {
      isActivated = true
      introMusicScale = getIntroMusicScale(introAudioMode)
      if (ambienceMuffleFilter) {
        ambienceMuffleFilter.frequency.setValueAtTime(
          getIntroFilterTargetHz(introAudioMode),
          ctx.currentTime
        )
      }
      rampGain(masterGain, getMasterTargetGain(), 0.35)
      rampGain(cookingGain, COOKING_BUS_CEILING * volumes.cooking, 0.05)
      rampGain(ambienceBusGain, AMBIENCE_BUS_CEILING * volumes.ambience, 0.05)
      rampGain(companionsGain, COMPANIONS_BUS_CEILING * volumes.companions, 0.05)

      prewarmAudio()
      ensureAmbientLoops()
      updateEnvironmentGains(0.25)

      if (radioPlaying) {
        startTrackPlayback(trackIndex, 0.25)
      } else if (musicGain) {
        rampGain(musicGain, 0.0001, 0.02)
      }
    }

    notify()
  }

  async function unlockAndEnable() {
    if (disposed || !enabled) return false
    if (unlockPromise) {
      if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') {
        ctx.resume().catch(() => {})
      }
      return unlockPromise
    }

    unlockPromise = (async () => {
      if (suspendTimer) {
        window.clearTimeout(suspendTimer)
        suspendTimer = 0
      }
      if (!ctx) {
        const created = initGraph()
        if (!created) return false
      }
      attachForegroundRecovery()
      if (ctx.state === 'closed') return false
      if (ctx.state !== 'running') {
        let resumeFailed = false
        let onState = null
        const resumeAttempt = ctx.resume().catch(() => {
          resumeFailed = true
        })
        await Promise.race([
          resumeAttempt,
          new Promise((resolve) => {
            let settled = false
            const finish = () => {
              if (settled) return
              settled = true
              if (unlockRaceTimer) {
                window.clearTimeout(unlockRaceTimer)
                unlockRaceTimer = 0
              }
              if (onState) {
                ctx?.removeEventListener?.('statechange', onState)
                onState = null
              }
              unlockRaceResolve = null
              resolve()
            }
            onState = () => {
              if (ctx && ctx.state === 'running') {
                finish()
              }
            }
            unlockRaceResolve = finish
            ctx?.addEventListener?.('statechange', onState)
            unlockRaceTimer = window.setTimeout(finish, 350)
          }),
        ])
        if (onState) {
          ctx?.removeEventListener?.('statechange', onState)
          onState = null
        }
        if (unlockRaceTimer) {
          window.clearTimeout(unlockRaceTimer)
          unlockRaceTimer = 0
        }
        unlockRaceResolve = null
        if (resumeFailed && ctx.state !== 'running') return false
      }

      if (disposed || !enabled || ctx.state !== 'running') {
        return false
      }

      activateAudio()
      return true
    })()

    try {
      return await unlockPromise
    } finally {
      unlockPromise = null
    }
  }

  async function unlockIfGesture() {
    if (disposed || !enabled) return false
    if (!ctx || ctx.state !== 'running') {
      return unlockAndEnable()
    }
    return true
  }

  async function start() {
    if (disposed || !enabled) return false
    if (!ctx) {
      const created = initGraph()
      if (!created) return false
    }
    attachForegroundRecovery()

    const resumeAttempt =
      ctx.state === 'suspended' || ctx.state === 'interrupted'
        ? ctx.resume().catch(() => {})
        : Promise.resolve()

    await Promise.race([
      resumeAttempt,
      new Promise((resolve) => {
        startRaceResolve = resolve
        startRaceTimer = window.setTimeout(() => {
          startRaceTimer = 0
          startRaceResolve = null
          resolve()
        }, 50)
      }),
    ])
    if (startRaceTimer) {
      window.clearTimeout(startRaceTimer)
      startRaceTimer = 0
    }
    startRaceResolve = null

    if (disposed || !enabled) {
      cleanupGestureUnlock()
      return false
    }

    if (ctx.state === 'running') {
      return await unlockAndEnable()
    }

    prewarmAudio()
    attachGestureUnlock()
    notify()
    return false
  }

  async function setSoundEnabled(nextEnabled) {
    if (disposed) return false
    const wantEnabled = Boolean(nextEnabled)

    if (wantEnabled) {
      if (volumes.master <= 0.001) {
        volumes.master = DEFAULT_MIXER_VOLUMES.master
        saveStoredVolumes(volumes)
      }
      enabled = true
      if (!hasUserToggledRadio) {
        radioPlaying = true
      }
      const ok = await unlockAndEnable()
      if (ctx && masterGain && ctx.state === 'running') {
        rampGain(masterGain, getMasterTargetGain(), 0.18)
      }
      if (!disposed) {
        notify()
      }
      return ok
    }

    enabled = false
    isActivated = false
    cleanupGestureUnlock()
    musicGeneration += 1
    if (ctx && masterGain) {
      rampGain(masterGain, 0.0001, 0.18)
      if (suspendTimer) window.clearTimeout(suspendTimer)
      suspendTimer = window.setTimeout(() => {
        suspendTimer = 0
        if (!enabled && ctx && ctx.state === 'running') {
          ctx.suspend().catch(() => {})
        }
      }, 220)
    }
    notify()
    return false
  }

  async function toggle() {
    if (disposed) return false
    return setSoundEnabled(!enabled)
  }

  function setChannelVolume(channel, value) {
    if (disposed || !MIXER_CHANNELS.includes(channel)) return getRadioState()
    const num = Number(value)
    if (!Number.isFinite(num)) return getRadioState()
    const clamped = Math.max(0, Math.min(1, num))
    volumes[channel] = clamped
    saveStoredVolumes(volumes)

    if (channel === 'master') {
      if (clamped > 0.001) {
        if (!enabled) {
          enabled = true
          if (!hasUserToggledRadio) {
            radioPlaying = true
          }
          unlockAndEnable()
        } else if (ctx && masterGain) {
          rampGain(masterGain, MASTER_VOLUME * clamped, 0.04)
          if (ctx.state !== 'running') {
            unlockAndEnable()
          }
        }
      } else if (ctx && masterGain) {
        rampGain(masterGain, 0.0001, 0.04)
      }
    } else if (channel === 'music') {
      if (ctx && musicGain) {
        rampGain(musicGain, getMusicTargetGain(), 0.04)
      }
    } else if (channel === 'cooking') {
      if (ctx && cookingGain) {
        rampGain(cookingGain, COOKING_BUS_CEILING * clamped, 0.04)
      }
    } else if (channel === 'ambience') {
      if (ctx && ambienceBusGain) {
        rampGain(ambienceBusGain, AMBIENCE_BUS_CEILING * clamped, 0.04)
      }
    } else if (channel === 'companions') {
      if (ctx && companionsGain) {
        rampGain(companionsGain, COMPANIONS_BUS_CEILING * clamped, 0.04)
      }
    }

    notify()
    return getRadioState()
  }

  async function toggleRadio() {
    if (disposed) return getRadioState()
    hasUserToggledRadio = true
    if (!enabled) {
      if (volumes.master <= 0.001) {
        volumes.master = DEFAULT_MIXER_VOLUMES.master
        saveStoredVolumes(volumes)
      }
      enabled = true
      radioPlaying = true
      notify()
      await unlockAndEnable()
      if (!disposed) {
        notify()
      }
      return getRadioState()
    }

    if (!ctx || ctx.state !== 'running') {
      radioPlaying = !radioPlaying
      if (!radioPlaying) {
        musicGeneration += 1
      }
      notify()
      await unlockAndEnable()
      if (!disposed) {
        notify()
      }
      return getRadioState()
    }

    cleanupGestureUnlock()
    const nextPlaying = !radioPlaying
    radioPlaying = nextPlaying
    notify()

    if (nextPlaying) {
      const genBefore = musicGeneration
      const started = await startTrackPlayback(trackIndex, 0.15)
      if (!disposed && !started && radioPlaying && musicGeneration === genBefore + 1) {
        radioPlaying = false
        notify()
      }
    } else {
      musicGeneration += 1
      if (ctx && musicGain) {
        rampGain(musicGain, 0.0001, 0.15)
      }
      stopCurrentMusicNode(0.15)
    }
    return getRadioState()
  }

  function pickRandomTrackIndex() {
    const count = RADIO_TRACKS.length
    if (count <= 1) return 0

    const excluded = new Set([trackIndex])
    if (count >= 4 && historyCursor >= 1) {
      excluded.add(playHistory[historyCursor - 1])
    }

    const candidates = []
    for (let i = 0; i < count; i += 1) {
      if (!excluded.has(i)) candidates.push(i)
    }
    const pool = candidates.length > 0
      ? candidates
      : Array.from({ length: count }, (_, i) => i).filter((i) => i !== trackIndex)

    return pool[Math.floor(Math.random() * pool.length)]
  }

  async function playTrackAtIndex(index) {
    const count = RADIO_TRACKS.length
    trackIndex = ((index % count) + count) % count
    hasUserToggledRadio = true
    radioPlaying = true

    if (!enabled || !ctx || ctx.state !== 'running') {
      if (!enabled && volumes.master <= 0.001) {
        volumes.master = DEFAULT_MIXER_VOLUMES.master
        saveStoredVolumes(volumes)
      }
      enabled = true
      await unlockAndEnable()
      notify()
      return getRadioState()
    }

    cleanupGestureUnlock()
    notify()
    await startTrackPlayback(trackIndex, 0.18)
    return getRadioState()
  }

  async function selectTrack(index) {
    if (disposed) return getRadioState()
    const count = RADIO_TRACKS.length
    const normalized = ((index % count) + count) % count
    playHistory = playHistory.slice(0, historyCursor + 1)
    playHistory.push(normalized)
    if (playHistory.length > MAX_PLAY_HISTORY) {
      playHistory = playHistory.slice(playHistory.length - MAX_PLAY_HISTORY)
    }
    historyCursor = playHistory.length - 1
    return playTrackAtIndex(normalized)
  }

  async function nextTrack() {
    if (disposed) return getRadioState()
    if (historyCursor < playHistory.length - 1) {
      historyCursor += 1
      return playTrackAtIndex(playHistory[historyCursor])
    }
    const nextIdx = pickRandomTrackIndex()
    playHistory.push(nextIdx)
    if (playHistory.length > MAX_PLAY_HISTORY) {
      playHistory = playHistory.slice(playHistory.length - MAX_PLAY_HISTORY)
    }
    historyCursor = playHistory.length - 1
    return playTrackAtIndex(nextIdx)
  }

  async function prevTrack() {
    if (disposed) return getRadioState()
    if (historyCursor > 0) {
      historyCursor -= 1
      return playTrackAtIndex(playHistory[historyCursor])
    }
    const prevIdx = pickRandomTrackIndex()
    playHistory = [prevIdx, ...playHistory].slice(0, MAX_PLAY_HISTORY)
    historyCursor = 0
    return playTrackAtIndex(prevIdx)
  }

  function playProceduralClick(freqStart, freqEnd, gainPeak, duration = 0.08, targetBus = kitchenSfxGain) {
    if (disposed || !enabled || !ctx || !targetBus || ctx.state !== 'running') return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(freqStart, now)
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    osc.connect(gain)
    gain.connect(targetBus)
    osc.start(now)
    osc.stop(now + duration + 0.02)
  }

  function playBufferOneShot(url, volume, playbackRate = 1.0, fallbackFn = null, targetBus = kitchenSfxGain) {
    if (disposed || !enabled || !ctx || !targetBus || ctx.state !== 'running') return
    if (volume <= 0.001) return

    const cached = sfxBuffers.get(url)
    if (cached) {
      const now = ctx.currentTime
      const source = ctx.createBufferSource()
      source.buffer = cached
      source.playbackRate.value = playbackRate

      const gain = ctx.createGain()
      gain.gain.value = volume
      source.connect(gain)
      gain.connect(targetBus)
      source.start(now)
      return
    }

    loadSfxBuffer(url).then((buffer) => {
      if (disposed || !enabled || !ctx || !targetBus || ctx.state !== 'running') return
      if (!buffer) {
        fallbackFn?.()
        return
      }
      const now = ctx.currentTime
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.playbackRate.value = playbackRate

      const gain = ctx.createGain()
      gain.gain.value = volume
      source.connect(gain)
      gain.connect(targetBus)
      source.start(now)
    })
  }

  function playChefEvent(type) {
    if (disposed || !enabled || !ctx || ctx.state !== 'running') return
    const prox = computeProximityGain()
    if (prox <= 0) return

    const jitter = 0.95 + Math.random() * 0.1
    if (type === 'footstep') {
      if (!footstepBuffers) {
        footstepBuffers = [
          buildWoodFootstepBuffer(ctx, 0),
          buildWoodFootstepBuffer(ctx, 1),
        ]
      }
      const buf = footstepBuffers[chefStepCounter % 2]
      chefStepCounter = (chefStepCounter + 1) % 2
      if (buf && kitchenSfxGain) {
        const rate = 0.97 + Math.random() * 0.06
        const now = ctx.currentTime
        const source = ctx.createBufferSource()
        source.buffer = buf
        source.playbackRate.value = rate
        const gain = ctx.createGain()
        gain.gain.value = 0.145 * prox
        source.connect(gain)
        gain.connect(kitchenSfxGain)
        source.onended = () => {
          try {
            source.disconnect()
          } catch {
            // Ignore disconnect errors
          }
          try {
            gain.disconnect()
          } catch {
            // Ignore disconnect errors
          }
        }
        source.start(now)
        if (audioDebugState) {
          audioDebugState.chefFootstepCount += 1
        }
      }
    } else if (type === 'stir_tick') {
      playBufferOneShot(
        SFX_URLS.potStirring,
        0.112 * prox,
        jitter,
        () => playProceduralClick(260, 180, 0.012 * prox, 0.14, kitchenSfxGain),
        kitchenSfxGain
      )
    } else if (type === 'chop_meat') {
      playBufferOneShot(
        SFX_URLS.knifeChopMeat,
        0.15 * prox,
        0.95 + Math.random() * 0.08,
        () => playProceduralClick(220, 95, 0.032 * prox, 0.06, kitchenSfxGain),
        kitchenSfxGain
      )
    } else if (type === 'chop_veg') {
      playBufferOneShot(
        SFX_URLS.knifeChopVeg,
        0.14 * prox,
        0.97 + Math.random() * 0.09,
        () => playProceduralClick(420, 170, 0.028 * prox, 0.05, kitchenSfxGain),
        kitchenSfxGain
      )
    }
  }

  function playCompanionSfx(who, { interactive = false } = {}) {
    if (disposed || !enabled || !ctx || ctx.state !== 'running') return
    let prox
    if (interactive) {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
      if (nowMs - lastInteractiveCompanionAt < 350) return
      lastInteractiveCompanionAt = nowMs
      prox = Math.max(0.75, computeProximityGain())
    } else {
      prox = computeProximityGain()
      if (prox <= 0) return
    }

    if (who === 'luna') {
      playBufferOneShot(SFX_URLS.catMeowAdult, 0.22 * prox, 0.96, null, companionsGain)
    } else if (who === 'artemis') {
      playBufferOneShot(SFX_URLS.catMeowAdult, 0.2 * prox, 1.07, null, companionsGain)
    } else if (who === 'diana') {
      playBufferOneShot(SFX_URLS.catMeowKitten, 0.22 * prox, 1.02, null, companionsGain)
    } else if (who === 'shiba') {
      playBufferOneShot(SFX_URLS.dogBark, 0.24 * prox, 0.98 + Math.random() * 0.05, null, companionsGain)
    }
  }

  function playDreamTransitionChime() {
    if (disposed || !enabled || !ctx || !uiSfxGain || ctx.state !== 'running') return
    const now = ctx.currentTime

    // Soft warm bell-pad harmonic chord
    const freqs = [523.25, 659.25, 783.99, 987.77]
    for (let i = 0; i < freqs.length; i += 1) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      const onset = now + i * 0.045
      osc.type = i % 2 === 0 ? 'sine' : 'triangle'
      osc.frequency.setValueAtTime(freqs[i], onset)
      gain.gain.setValueAtTime(0.0001, onset)
      gain.gain.linearRampToValueAtTime(0.032 / (1 + i * 0.22), onset + 0.09)
      gain.gain.exponentialRampToValueAtTime(0.0001, onset + 1.35)
      osc.connect(gain)
      gain.connect(uiSfxGain)
      osc.start(onset)
      osc.stop(onset + 1.42)
    }

    // Filtered airy breath envelope
    const breathSrc = ctx.createBufferSource()
    breathSrc.buffer = getOrCreateNoiseBuffer(ctx)
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.Q.value = 1.2
    bp.frequency.setValueAtTime(780, now)
    bp.frequency.exponentialRampToValueAtTime(320, now + 0.85)
    const bGain = ctx.createGain()
    bGain.gain.setValueAtTime(0.0001, now)
    bGain.gain.linearRampToValueAtTime(0.048, now + 0.14)
    bGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.88)
    breathSrc.connect(bp)
    bp.connect(bGain)
    bGain.connect(uiSfxGain)
    breathSrc.start(now, Math.random() * 0.4, 0.92)
  }

  function setIntroAudioMode(mode) {
    if (
      mode !== 'bedroom' &&
      mode !== 'shrink_close' &&
      mode !== 'shrink_open' &&
      mode !== 'shop'
    ) {
      return
    }
    if (mode === 'bedroom') {
      introStepCounter = 0
      if (audioDebugState) {
        audioDebugState.introStepCounter = 0
      }
    }
    if (introAudioMode === mode) return
    introAudioMode = mode
    if (audioDebugState) {
      audioDebugState.lastMode = mode
    }
    introMusicScale = getIntroMusicScale(mode)

    if (disposed || !ctx) return

    if (mode === 'bedroom') {
      rampFilterFreq(ambienceMuffleFilter, 680, 0.25)
      updateEnvironmentGains(0.25)
      if (musicGain && radioPlaying && enabled) {
        rampGain(musicGain, getMusicTargetGain(), 0.25)
      }
    } else if (mode === 'shrink_close') {
      rampFilterFreq(ambienceMuffleFilter, 320, 0.45)
      updateEnvironmentGains(0.25)
      if (musicGain && radioPlaying && enabled) {
        rampGain(musicGain, getMusicTargetGain(), 0.35)
      }
      playDreamTransitionChime()
    } else {
      rampFilterFreq(ambienceMuffleFilter, 18000, 0.55)
      updateEnvironmentGains(0.22)
      if (musicGain && radioPlaying && enabled) {
        rampGain(musicGain, getMusicTargetGain(), 0.65)
      }
    }
  }

  function playBowlInspectSfx() {
    if (disposed || !enabled || !ctx || ctx.state !== 'running') return
    const targetBus = kitchenSfxGain || uiSfxGain
    if (!targetBus) return
    const now = ctx.currentTime

    // Warm broth simmer/sizzle burst
    const src = ctx.createBufferSource()
    src.buffer = getOrCreateNoiseBuffer(ctx)
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.Q.value = 1.15
    bp.frequency.setValueAtTime(1650, now)
    bp.frequency.exponentialRampToValueAtTime(860, now + 0.38)
    const nGain = ctx.createGain()
    nGain.gain.setValueAtTime(0.0001, now)
    nGain.gain.linearRampToValueAtTime(0.095, now + 0.045)
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42)
    src.connect(bp)
    bp.connect(nGain)
    nGain.connect(targetBus)
    src.start(now, Math.random() * 0.5, 0.44)

    // Subtle warm ceramic bowl resonance
    const osc = ctx.createOscillator()
    const oGain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(640, now)
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.14)
    oGain.gain.setValueAtTime(0.0001, now)
    oGain.gain.linearRampToValueAtTime(0.028, now + 0.01)
    oGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15)
    osc.connect(oGain)
    oGain.connect(targetBus)
    osc.start(now)
    osc.stop(now + 0.16)
  }

  function playDarumaSfx(eyeStage = 1) {
    if (disposed || !enabled || !ctx || !uiSfxGain || ctx.state !== 'running') return
    const now = ctx.currentTime

    // Crisp wooden clack
    const clackOsc = ctx.createOscillator()
    const clackGain = ctx.createGain()
    clackOsc.type = 'triangle'
    clackOsc.frequency.setValueAtTime(420, now)
    clackOsc.frequency.exponentialRampToValueAtTime(135, now + 0.045)
    clackGain.gain.setValueAtTime(0.0001, now)
    clackGain.gain.linearRampToValueAtTime(0.09, now + 0.004)
    clackGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055)
    clackOsc.connect(clackGain)
    clackGain.connect(uiSfxGain)
    clackOsc.start(now)
    clackOsc.stop(now + 0.065)

    // Warm chime (resolved fifth when both eyes painted)
    const chimeNotes = eyeStage === 2 ? [783.99, 1174.66] : eyeStage === 1 ? [783.99] : [587.33]
    for (let i = 0; i < chimeNotes.length; i += 1) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      const onset = now + 0.02 + i * 0.065
      osc.type = 'sine'
      osc.frequency.setValueAtTime(chimeNotes[i], onset)
      gain.gain.setValueAtTime(0.0001, onset)
      gain.gain.linearRampToValueAtTime(0.05, onset + 0.014)
      gain.gain.exponentialRampToValueAtTime(0.0001, onset + 0.62)
      osc.connect(gain)
      gain.connect(uiSfxGain)
      osc.start(onset)
      osc.stop(onset + 0.66)
    }
  }

  function playIntroFootstep(stepIndex) {
    const hasExplicitIndex = Number.isInteger(stepIndex) && stepIndex >= 0
    const resolvedIndex = hasExplicitIndex ? stepIndex : introStepCounter
    introStepCounter = resolvedIndex + 1
    const footIdx = ((resolvedIndex % 2) + 2) % 2
    const foot = footIdx === 0 ? 'L' : 'R'

    if (disposed || !enabled || !ctx || ctx.state !== 'running') {
      if (audioDebugState) {
        audioDebugState.introStepCounter = introStepCounter
        audioDebugState.introFootsteps.push({
          stepIndex: resolvedIndex,
          foot,
          played: false,
          ctxState: ctx?.state || 'none',
          currentTime: ctx?.currentTime ?? null,
        })
        if (audioDebugState.introFootsteps.length > 32) {
          audioDebugState.introFootsteps.shift()
        }
      }
      return { stepIndex: resolvedIndex, foot, played: false }
    }

    const targetBus = uiSfxGain || ambienceBusGain
    if (!targetBus) return { stepIndex: resolvedIndex, foot, played: false }

    if (!footstepBuffers) {
      footstepBuffers = [
        buildWoodFootstepBuffer(ctx, 0),
        buildWoodFootstepBuffer(ctx, 1),
      ]
      if (audioDebugState) {
        audioDebugState.bufferReady = true
      }
    }

    const buffer = footstepBuffers[footIdx]
    if (!buffer) return { stepIndex: resolvedIndex, foot, played: false }

    const now = ctx.currentTime
    const rate = 0.97 + Math.random() * 0.06
    const vol = 0.23 * (0.97 + Math.random() * 0.06)

    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = rate

    const gain = ctx.createGain()
    gain.gain.value = vol

    source.connect(gain)
    gain.connect(targetBus)
    source.onended = () => {
      try {
        source.disconnect()
      } catch {
        // Ignore disconnect errors
      }
      try {
        gain.disconnect()
      } catch {
        // Ignore disconnect errors
      }
    }
    source.start(now)

    if (audioDebugState) {
      audioDebugState.introStepCounter = introStepCounter
      audioDebugState.introFootsteps.push({
        stepIndex: resolvedIndex,
        foot,
        played: true,
        ctxState: ctx.state,
        currentTime: now,
        rate,
      })
      if (audioDebugState.introFootsteps.length > 32) {
        audioDebugState.introFootsteps.shift()
      }
    }

    return { stepIndex: resolvedIndex, foot, played: true }
  }

  function playLaptopClose() {
    if (disposed || !enabled || !ctx || ctx.state !== 'running') return
    const targetBus = uiSfxGain || ambienceBusGain
    if (!targetBus) return
    const now = ctx.currentTime

    // Soft cushioned lid contact thud
    const osc = ctx.createOscillator()
    const oscGain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(240, now)
    osc.frequency.exponentialRampToValueAtTime(78, now + 0.055)
    oscGain.gain.setValueAtTime(0.0001, now)
    oscGain.gain.linearRampToValueAtTime(0.055, now + 0.006)
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065)
    osc.connect(oscGain)
    oscGain.connect(targetBus)
    osc.start(now)
    osc.stop(now + 0.075)

    // Subtle mechanical latch click
    const noiseSrc = ctx.createBufferSource()
    noiseSrc.buffer = getOrCreateNoiseBuffer(ctx)
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(1450, now)
    bp.Q.value = 2.4
    const nGain = ctx.createGain()
    nGain.gain.setValueAtTime(0.0001, now)
    nGain.gain.linearRampToValueAtTime(0.042, now + 0.004)
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.038)
    noiseSrc.connect(bp)
    bp.connect(nGain)
    nGain.connect(targetBus)
    noiseSrc.start(now, Math.random() * 0.4, 0.045)
  }

  function setChefStirring(stirring) {
    const next = Boolean(stirring)
    if (chefStirring === next) return
    chefStirring = next
    updateEnvironmentGains(0.22)
  }

  function setSceneProgress(progress) {
    const clamped = Math.max(0, Math.min(1, Number(progress) || 0))
    if (Math.abs(clamped - sceneProgress) < 0.005) return
    sceneProgress = clamped
    updateEnvironmentGains(0.14)
  }

  function playNorenRustle() {
    if (disposed || !enabled || !ctx || !uiSfxGain || ctx.state !== 'running') return
    const now = ctx.currentTime

    const src = ctx.createBufferSource()
    src.buffer = getOrCreateNoiseBuffer(ctx)

    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(860, now)
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.24)
    filter.Q.value = 1.4

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(0.12, now + 0.05)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26)

    src.connect(filter)
    filter.connect(gain)
    gain.connect(uiSfxGain)
    src.start(now, Math.random() * 0.6, 0.28)
  }

  function playMenuLift(opening = true) {
    if (disposed || !enabled || !ctx || !uiSfxGain || ctx.state !== 'running') return
    const now = ctx.currentTime

    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(opening ? 520 : 390, now)
    osc.frequency.exponentialRampToValueAtTime(opening ? 640 : 310, now + 0.12)

    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(0.12, now + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16)

    osc.connect(gain)
    gain.connect(uiSfxGain)
    osc.start(now)
    osc.stop(now + 0.18)

    const paperSrc = ctx.createBufferSource()
    paperSrc.buffer = getOrCreateNoiseBuffer(ctx)
    const bp = ctx.createBiquadFilter()
    bp.type = 'highpass'
    bp.frequency.value = 1200
    const pGain = ctx.createGain()
    pGain.gain.setValueAtTime(0.0001, now)
    pGain.gain.linearRampToValueAtTime(0.055, now + 0.03)
    pGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15)

    paperSrc.connect(bp)
    bp.connect(pGain)
    pGain.connect(uiSfxGain)
    paperSrc.start(now, Math.random() * 0.4, 0.16)
  }

  function isEnabled() {
    return enabled
  }

  function dispose() {
    if (disposed) return
    disposed = true
    enabled = false
    isActivated = false
    cleanupGestureUnlock()
    cleanupForegroundRecovery()
    musicGeneration += 1
    if (startRaceTimer) {
      window.clearTimeout(startRaceTimer)
      startRaceTimer = 0
    }
    if (startRaceResolve) {
      const resolveRace = startRaceResolve
      startRaceResolve = null
      resolveRace()
    }
    if (unlockRaceTimer) {
      window.clearTimeout(unlockRaceTimer)
      unlockRaceTimer = 0
    }
    if (unlockRaceResolve) {
      const resolveUnlockRace = unlockRaceResolve
      unlockRaceResolve = null
      resolveUnlockRace()
    }
    if (suspendTimer) {
      window.clearTimeout(suspendTimer)
      suspendTimer = 0
    }
    if (prewarmTimer) {
      window.clearTimeout(prewarmTimer)
      prewarmTimer = 0
    }
    if (prewarmIdleId && typeof window.cancelIdleCallback === 'function') {
      window.cancelIdleCallback(prewarmIdleId)
      prewarmIdleId = 0
    }
    for (const entry of pendingFadeEntries) {
      window.clearTimeout(entry.timerId)
      try {
        entry.node?.stop()
      } catch {
        // Ignore already-stopped nodes
      }
      try {
        entry.node?.disconnect()
      } catch {
        // Ignore disconnect errors
      }
      try {
        entry.fade?.disconnect()
      } catch {
        // Ignore disconnect errors
      }
    }
    pendingFadeEntries.clear()

    if (currentMusicNode) {
      currentMusicNode.onended = null
    }
    try {
      ambienceLoopNode?.stop()
    } catch {
      // Ignore already-stopped nodes
    }
    try {
      simmerLoopNode?.stop()
    } catch {
      // Ignore already-stopped nodes
    }
    try {
      currentMusicNode?.stop()
    } catch {
      // Ignore already-stopped nodes
    }
    try {
      ambienceLoopNode?.disconnect()
    } catch {
      // Ignore disconnect errors
    }
    try {
      simmerLoopNode?.disconnect()
    } catch {
      // Ignore disconnect errors
    }
    try {
      currentMusicNode?.disconnect()
    } catch {
      // Ignore disconnect errors
    }
    try {
      currentMusicFade?.disconnect()
    } catch {
      // Ignore disconnect errors
    }
    stopProceduralSimmerFallback()

    const gainNodes = [
      masterGain,
      musicGain,
      cookingGain,
      simmerGain,
      kitchenSfxGain,
      ambienceBusGain,
      ambienceMuffleFilter,
      ambienceGain,
      companionsGain,
      uiSfxGain,
    ]
    for (const node of gainNodes) {
      try {
        node?.disconnect()
      } catch {
        // Ignore disconnect errors
      }
    }

    if (ctx) {
      ctx.removeEventListener?.('statechange', onCtxStateChange)
      ctx.close().catch(() => {})
      ctx = null
    }

    masterGain = null
    musicGain = null
    cookingGain = null
    simmerGain = null
    kitchenSfxGain = null
    ambienceBusGain = null
    ambienceMuffleFilter = null
    ambienceGain = null
    companionsGain = null
    uiSfxGain = null

    ambienceLoopNode = null
    simmerLoopNode = null
    currentMusicNode = null
    currentMusicFade = null
    currentMusicSrc = null
    noiseBuffer = null
    footstepBuffers = null
    if (audioDebugState) {
      audioDebugState.disposed = true
      audioDebugState.bufferReady = false
    }
    sfxPromises.clear()
    sfxBuffers.clear()
    musicCache.clear()
    musicPromises.clear()
    listeners.clear()
  }

  return {
    start,
    toggle,
    setSoundEnabled,
    setChannelVolume,
    unlockIfGesture,
    playNorenRustle,
    playMenuLift,
    playChefEvent,
    setChefStirring,
    setSceneProgress,
    setIntroAudioMode,
    playDreamTransitionChime,
    playBowlInspectSfx,
    playDarumaSfx,
    playCompanionSfx,
    playIntroFootstep,
    playLaptopClose,
    toggleRadio,
    nextTrack,
    prevTrack,
    selectTrack,
    getRadioState,
    subscribe,
    isEnabled,
    dispose,
  }
}
