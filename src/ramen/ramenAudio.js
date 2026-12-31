export const RADIO_TRACKS = [
  {
    id: 'kataware',
    title: 'Kataware Twilight',
    jpTitle: 'かたわれの記憶',
    artist: 'extenz',
    license: 'CC0 1.0',
    src: '/audio/music/track-1-kataware-piano.mp3',
  },
  {
    id: 'midnight-noren',
    title: 'Midnight Noren',
    jpTitle: '深夜の暖簾',
    artist: 'cynicmusic',
    license: 'CC0 1.0',
    src: '/audio/music/track-2-midnight-noren-piano.mp3',
  },
  {
    id: 'sakura-rain',
    title: 'Sakura Rain',
    jpTitle: '桜雨の旋律',
    artist: 'Joth',
    license: 'CC0 1.0',
    src: '/audio/music/track-3-sakura-rain-piano.mp3',
  },
]

const SFX_URLS = {
  nightAmbience: '/audio/sfx/night-ambience.mp3',
  boilingSimmer: '/audio/sfx/boiling-simmer.mp3',
  potStirring: '/audio/sfx/pot-stirring.mp3',
  woodFootsteps: '/audio/sfx/wood-footsteps.mp3',
  knifeChopMeat: '/audio/sfx/knife-chop-meat.mp3',
  knifeChopVeg: '/audio/sfx/knife-chop-veg.mp3',
  catMeowAdult: '/audio/sfx/cat-meow-adult.mp3',
  catMeowKitten: '/audio/sfx/cat-meow-kitten.mp3',
  dogBark: '/audio/sfx/dog-bark.mp3',
}

const MAX_MUSIC_CACHE = 2
const MASTER_VOLUME = 0.72
const MUSIC_BUS_VOLUME = 0.34
const SFX_BUS_VOLUME = 0.85

export function createRamenAudio() {
  let ctx = null
  let masterGain = null
  let ambienceGain = null
  let simmerGain = null
  let sfxGain = null
  let musicGain = null

  let enabled = true
  let radioPlaying = true
  let hasUserToggledRadio = false
  let trackIndex = 0
  let sceneProgress = 0
  let chefStirring = true
  let disposed = false
  let isActivated = false

  let suspendTimer = 0
  let startRaceTimer = 0
  let startRaceResolve = null
  let unlockRaceTimer = 0
  let unlockRaceResolve = null
  let unlockPromise = null
  let gestureAttached = false
  let musicGeneration = 0
  let currentMusicNode = null
  let currentMusicFade = null
  let currentMusicSrc = null

  let ambienceLoopNode = null
  let simmerLoopNode = null
  let fallbackSimmerNodes = null
  let noiseBuffer = null
  let prewarmStarted = false
  let prewarmTimer = 0
  let prewarmIdleId = 0

  const GESTURE_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart']
  const GESTURE_LISTENER_OPTIONS = { passive: true, capture: true }

  const sfxPromises = new Map()
  const sfxBuffers = new Map()
  const musicCache = new Map()
  const musicPromises = new Map()
  const warnedUrls = new Set()
  const listeners = new Set()

  function getRadioState() {
    return {
      soundEnabled: enabled,
      radioPlaying,
      trackIndex,
      track: RADIO_TRACKS[trackIndex],
      tracks: RADIO_TRACKS,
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
    const simmerTarget = (0.012 + 0.092 * indoorMix) * stirBoost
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
    const now = ctx.currentTime
    const { nightTarget, simmerTarget } = computeAmbienceTargets()

    ambienceGain.gain.cancelScheduledValues(now)
    ambienceGain.gain.setValueAtTime(Math.max(0.0001, ambienceGain.gain.value), now)
    ambienceGain.gain.linearRampToValueAtTime(nightTarget, now + rampSec)

    simmerGain.gain.cancelScheduledValues(now)
    simmerGain.gain.setValueAtTime(Math.max(0.0001, simmerGain.gain.value), now)
    simmerGain.gain.linearRampToValueAtTime(simmerTarget, now + rampSec)
  }

  function initGraph() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return null
    ctx = new AudioCtx()

    masterGain = ctx.createGain()
    masterGain.gain.value = 0.0001
    masterGain.connect(ctx.destination)

    ambienceGain = ctx.createGain()
    ambienceGain.gain.value = 0.112
    ambienceGain.connect(masterGain)

    simmerGain = ctx.createGain()
    simmerGain.gain.value = 0.02
    simmerGain.connect(masterGain)

    sfxGain = ctx.createGain()
    sfxGain.gain.value = SFX_BUS_VOLUME
    sfxGain.connect(masterGain)

    musicGain = ctx.createGain()
    musicGain.gain.value = 0.0001
    musicGain.connect(masterGain)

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
      SFX_URLS.woodFootsteps,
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
    currentMusicNode = null
    currentMusicFade = null
    currentMusicSrc = null

    if (!oldNode || !ctx) return
    const now = ctx.currentTime
    if (oldFade) {
      oldFade.gain.cancelScheduledValues(now)
      oldFade.gain.setValueAtTime(Math.max(0.0001, oldFade.gain.value), now)
      oldFade.gain.linearRampToValueAtTime(0.0001, now + fadeSec)
    }
    window.setTimeout(() => {
      try {
        oldNode.stop()
      } catch {
        // Ignore already stopped
      }
      try {
        oldNode.disconnect()
        oldFade?.disconnect()
      } catch {
        // Ignore disconnect errors
      }
    }, Math.round(fadeSec * 1000) + 25)
  }

  async function startTrackPlayback(index, fadeSec = 0.18) {
    if (disposed || !ctx || !musicGain) return
    const track = RADIO_TRACKS[index]
    if (!track) return

    const gen = ++musicGeneration
    const prevSrc = currentMusicSrc
    if (prevSrc && prevSrc === track.src && currentMusicNode) {
      const now = ctx.currentTime
      musicGain.gain.cancelScheduledValues(now)
      musicGain.gain.setValueAtTime(Math.max(0.0001, musicGain.gain.value), now)
      musicGain.gain.linearRampToValueAtTime(MUSIC_BUS_VOLUME, now + fadeSec)
      return
    }

    stopCurrentMusicNode(fadeSec)
    const buffer = await loadMusicBuffer(track.src)
    if (
      disposed ||
      !ctx ||
      !enabled ||
      !radioPlaying ||
      ctx.state !== 'running' ||
      gen !== musicGeneration ||
      !buffer
    ) {
      return
    }

    const now = ctx.currentTime
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true

    const trackFade = ctx.createGain()
    trackFade.gain.setValueAtTime(0.0001, now)
    trackFade.gain.linearRampToValueAtTime(1.0, now + fadeSec)

    source.connect(trackFade)
    trackFade.connect(musicGain)

    musicGain.gain.cancelScheduledValues(now)
    musicGain.gain.setValueAtTime(Math.max(0.0001, musicGain.gain.value), now)
    musicGain.gain.linearRampToValueAtTime(MUSIC_BUS_VOLUME, now + fadeSec)

    source.start(now)
    currentMusicNode = source
    currentMusicFade = trackFade
    currentMusicSrc = track.src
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

  async function unlockAndEnable() {
    if (disposed || !enabled) return false
    if (unlockPromise) {
      if (ctx && ctx.state !== 'running') {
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
      if (ctx.state !== 'running') {
        let resumeFailed = false
        const resumeAttempt = ctx.resume().catch(() => {
          resumeFailed = true
        })
        await Promise.race([
          resumeAttempt,
          new Promise((resolve) => {
            unlockRaceResolve = resolve
            unlockRaceTimer = window.setTimeout(() => {
              unlockRaceTimer = 0
              unlockRaceResolve = null
              resolve()
            }, 50)
          }),
        ])
        if (unlockRaceTimer) {
          window.clearTimeout(unlockRaceTimer)
          unlockRaceTimer = 0
        }
        unlockRaceResolve = null
        if (resumeFailed) return false
      }

      if (disposed || !enabled || ctx.state !== 'running') {
        return false
      }

      cleanupGestureUnlock()

      if (!isActivated) {
        isActivated = true
        const now = ctx.currentTime
        masterGain.gain.cancelScheduledValues(now)
        masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), now)
        masterGain.gain.linearRampToValueAtTime(MASTER_VOLUME, now + 0.35)

        prewarmAudio()
        ensureAmbientLoops()
        updateEnvironmentGains(0.25)

        if (radioPlaying) {
          startTrackPlayback(trackIndex, 0.25)
        } else if (musicGain) {
          musicGain.gain.cancelScheduledValues(now)
          musicGain.gain.setValueAtTime(0.0001, now)
        }
      }

      notify()
      return true
    })()

    try {
      return await unlockPromise
    } finally {
      unlockPromise = null
    }
  }

  async function start() {
    if (disposed || !enabled) return false
    if (!ctx) {
      const created = initGraph()
      if (!created) return false
    }

    const resumeAttempt =
      ctx.state === 'suspended' ? ctx.resume().catch(() => {}) : Promise.resolve()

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

  async function toggle() {
    if (disposed) return false
    if (!enabled) {
      enabled = true
      if (!hasUserToggledRadio) {
        radioPlaying = true
      }
      const ok = await unlockAndEnable()
      if (!ok && !disposed) {
        notify()
      }
      return ok
    }

    enabled = false
    isActivated = false
    cleanupGestureUnlock()
    musicGeneration += 1
    if (ctx && masterGain) {
      const now = ctx.currentTime
      masterGain.gain.cancelScheduledValues(now)
      masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), now)
      masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.18)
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

  async function toggleRadio() {
    if (disposed) return getRadioState()
    hasUserToggledRadio = true
    if (!enabled) {
      enabled = true
      radioPlaying = true
      await unlockAndEnable()
      notify()
      return getRadioState()
    }

    if (!ctx || ctx.state !== 'running') {
      radioPlaying = !radioPlaying
      if (!radioPlaying) {
        musicGeneration += 1
      }
      await unlockAndEnable()
      notify()
      return getRadioState()
    }

    cleanupGestureUnlock()
    radioPlaying = !radioPlaying
    if (radioPlaying) {
      await startTrackPlayback(trackIndex, 0.15)
    } else {
      musicGeneration += 1
      if (ctx && musicGain) {
        const now = ctx.currentTime
        musicGain.gain.cancelScheduledValues(now)
        musicGain.gain.setValueAtTime(Math.max(0.0001, musicGain.gain.value), now)
        musicGain.gain.linearRampToValueAtTime(0.0001, now + 0.15)
      }
      stopCurrentMusicNode(0.15)
    }
    notify()
    return getRadioState()
  }

  async function selectTrack(index) {
    if (disposed) return getRadioState()
    const count = RADIO_TRACKS.length
    trackIndex = ((index % count) + count) % count
    hasUserToggledRadio = true
    radioPlaying = true

    if (!enabled || !ctx || ctx.state !== 'running') {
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

  function nextTrack() {
    return selectTrack(trackIndex + 1)
  }

  function prevTrack() {
    return selectTrack(trackIndex - 1)
  }

  function playProceduralClick(freqStart, freqEnd, gainPeak, duration = 0.08) {
    if (disposed || !enabled || !ctx || !sfxGain || ctx.state !== 'running') return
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
    gain.connect(sfxGain)
    osc.start(now)
    osc.stop(now + duration + 0.02)
  }

  function playBufferOneShot(url, volume, playbackRate = 1.0, fallbackFn = null) {
    if (disposed || !enabled || !ctx || !sfxGain || ctx.state !== 'running') return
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
      gain.connect(sfxGain)
      source.start(now)
      return
    }

    loadSfxBuffer(url).then((buffer) => {
      if (disposed || !enabled || !ctx || !sfxGain || ctx.state !== 'running') return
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
      gain.connect(sfxGain)
      source.start(now)
    })
  }

  function playChefEvent(type) {
    if (disposed || !enabled || !ctx || ctx.state !== 'running') return
    const prox = computeProximityGain()
    if (prox <= 0) return

    const jitter = 0.95 + Math.random() * 0.1
    if (type === 'footstep') {
      playBufferOneShot(SFX_URLS.woodFootsteps, 0.136 * prox, jitter, () =>
        playProceduralClick(140, 70, 0.024 * prox, 0.07)
      )
    } else if (type === 'stir_tick') {
      playBufferOneShot(SFX_URLS.potStirring, 0.112 * prox, jitter, () =>
        playProceduralClick(260, 180, 0.012 * prox, 0.14)
      )
    } else if (type === 'chop_meat') {
      playBufferOneShot(SFX_URLS.knifeChopMeat, 0.15 * prox, 0.95 + Math.random() * 0.08, () =>
        playProceduralClick(220, 95, 0.032 * prox, 0.06)
      )
    } else if (type === 'chop_veg') {
      playBufferOneShot(SFX_URLS.knifeChopVeg, 0.14 * prox, 0.97 + Math.random() * 0.09, () =>
        playProceduralClick(420, 170, 0.028 * prox, 0.05)
      )
    }
  }

  function playCompanionSfx(who) {
    if (disposed || !enabled || !ctx || ctx.state !== 'running') return
    const prox = computeProximityGain()
    if (prox <= 0) return

    if (who === 'luna') {
      playBufferOneShot(SFX_URLS.catMeowAdult, 0.22 * prox, 0.96)
    } else if (who === 'artemis') {
      playBufferOneShot(SFX_URLS.catMeowAdult, 0.2 * prox, 1.07)
    } else if (who === 'diana') {
      playBufferOneShot(SFX_URLS.catMeowKitten, 0.22 * prox, 1.02)
    } else if (who === 'shiba') {
      playBufferOneShot(SFX_URLS.dogBark, 0.24 * prox, 0.98 + Math.random() * 0.05)
    }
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
    if (disposed || !enabled || !ctx || !sfxGain || ctx.state !== 'running') return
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
    gain.connect(sfxGain)
    src.start(now, Math.random() * 0.6, 0.28)
  }

  function playMenuLift(opening = true) {
    if (disposed || !enabled || !ctx || !sfxGain || ctx.state !== 'running') return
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
    gain.connect(sfxGain)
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
    pGain.connect(sfxGain)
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
    try {
      ambienceLoopNode?.stop()
      simmerLoopNode?.stop()
      currentMusicNode?.stop()
    } catch {
      // Ignore already-stopped nodes
    }
    stopProceduralSimmerFallback()
    if (ctx) {
      ctx.close().catch(() => {})
      ctx = null
    }
    masterGain = null
    ambienceGain = null
    simmerGain = null
    sfxGain = null
    musicGain = null
    ambienceLoopNode = null
    simmerLoopNode = null
    currentMusicNode = null
    currentMusicFade = null
    currentMusicSrc = null
    noiseBuffer = null
    sfxPromises.clear()
    sfxBuffers.clear()
    musicCache.clear()
    musicPromises.clear()
    listeners.clear()
  }

  return {
    start,
    toggle,
    playNorenRustle,
    playMenuLift,
    playChefEvent,
    setChefStirring,
    setSceneProgress,
    playCompanionSfx,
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
