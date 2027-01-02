import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const PROJECT_ROOT = path.resolve(__dirname, '..')

const CHROME_PATH =
  process.env.CHROME_PATH ||
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

const QA_SHOTS_DIR =
  process.env.QA_SHOTS_DIR ||
  'C:\\Users\\VillianInGlasses\\.gemini\\antigravity\\brain\\2e593ab1-39f4-43a6-866e-64827195c60a\\scratch\\qa_shots'

const WALL_PAINTING_POS = [1.2, 1.5, -0.58]
const LUNA_WORLD_POS = [-0.28, 0.72, -1.54]
const DIANA_WORLD_POS = [0.12, 0.94, -1.26]
const OVERRIDES_KEY = 'portfolio:off-github-overrides:v1'
const PIN_CODE = '264356'

const args = new Set(process.argv.slice(2))
const staticOnly = args.has('--static-only')
const liveOnly = args.has('--live-only')

function fail(msg) {
  throw new Error(msg)
}

function logSection(title) {
  console.log(`\n=== ${title} ===`)
}

function logPass(msg) {
  console.log(`  [PASS] ${msg}`)
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

function parseGlbBounds(glbPath) {
  const buf = fs.readFileSync(glbPath)
  if (buf.length < 20) fail(`GLB too small: ${glbPath}`)
  const magic = buf.toString('ascii', 0, 4)
  if (magic !== 'glTF') fail(`Invalid GLB header "${magic}" in ${glbPath}`)
  const jsonLen = buf.readUInt32LE(12)
  const chunkType = buf.toString('ascii', 16, 20)
  if (chunkType !== 'JSON') fail(`Missing JSON chunk in ${glbPath}`)
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen))
  let minY = Infinity
  let maxY = -Infinity
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const mesh of gltf.meshes || []) {
    for (const prim of mesh.primitives || []) {
      const accIdx = prim.attributes?.POSITION
      if (accIdx === undefined) continue
      const acc = gltf.accessors?.[accIdx]
      if (!acc?.min || !acc?.max) continue
      minX = Math.min(minX, acc.min[0])
      minY = Math.min(minY, acc.min[1])
      minZ = Math.min(minZ, acc.min[2])
      maxX = Math.max(maxX, acc.max[0])
      maxY = Math.max(maxY, acc.max[1])
      maxZ = Math.max(maxZ, acc.max[2])
    }
  }
  return {
    bytes: buf.length,
    minX,
    maxX,
    minY,
    maxY,
    minZ,
    maxZ,
    width: maxX - minX,
    height: maxY - minY,
    depth: maxZ - minZ,
  }
}

async function runStaticChecks() {
  logSection('1. R1-R5 Static & Asset Preconditions')

  const requiredImages = [
    'public/images/wall-painting.jpg',
    'public/images/chef-portrait-painting.jpg',
    'public/images/chef-portrait-photo.jpg',
  ]
  for (const rel of requiredImages) {
    const abs = path.join(PROJECT_ROOT, rel)
    if (!fs.existsSync(abs)) fail(`Missing required image asset: ${rel}`)
    const size = fs.statSync(abs).size
    if (size < 2048) fail(`Image asset suspiciously small (${size}B): ${rel}`)
  }
  logPass(`Required R1/R2 image assets present (${requiredImages.join(', ')})`)

  for (const rel of ['src/styles/ramen.css', 'src/styles/oshinagaki.css']) {
    const raw = fs.readFileSync(path.join(PROJECT_ROOT, rel), 'utf8')
    if (/(?:-webkit-)?backdrop-filter\s*:/i.test(stripCssComments(raw))) {
      fail(`Forbidden backdrop-filter declaration in ${rel}`)
    }
  }
  logPass('Zero backdrop-filter in ramen.css & oshinagaki.css')

  for (const [label, rel, maxFootprint] of [
    ['Luna', 'public/models/luna-cat.glb', 0.34],
    ['Diana', 'public/models/diana-cat.glb', 0.28],
  ]) {
    const abs = path.join(PROJECT_ROOT, rel)
    if (!fs.existsSync(abs)) fail(`Missing cat GLB: ${rel}`)
    const bounds = parseGlbBounds(abs)
    if (bounds.bytes > 500 * 1024) {
      fail(`${rel} exceeds 500 KB (${(bounds.bytes / 1024).toFixed(1)} KB)`)
    }
    if (!Number.isFinite(bounds.minY) || bounds.minY < -0.005) {
      fail(`${label} GLB has below-floor vertices (minY=${bounds.minY})`)
    }
    if (bounds.width > maxFootprint || bounds.depth > maxFootprint) {
      fail(
        `${label} GLB footprint too wide (${bounds.width.toFixed(3)}x${bounds.depth.toFixed(3)} > ${maxFootprint}m)`
      )
    }
    logPass(
      `${label} GLB bounds OK (${(bounds.bytes / 1024).toFixed(1)} KB, minY=${bounds.minY.toFixed(
        4
      )}, size=${bounds.width.toFixed(3)}x${bounds.height.toFixed(3)}x${bounds.depth.toFixed(3)}m)`
    )
  }
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.unref()
    srv.on('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address()
      srv.close(() => resolve(port))
    })
  })
}

async function startVitePreview(port) {
  const viteBin = path.join(PROJECT_ROOT, 'node_modules', 'vite', 'bin', 'vite.js')
  if (!fs.existsSync(viteBin)) {
    fail(`Vite binary not found at ${viteBin}`)
  }
  const proc = spawn(
    process.execPath,
    [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: PROJECT_ROOT, stdio: ['ignore', 'pipe', 'pipe'] }
  )

  const url = `http://127.0.0.1:${port}/`
  const deadline = Date.now() + 15000
  let logs = ''
  proc.stdout.on('data', (c) => {
    logs += c.toString()
  })
  proc.stderr.on('data', (c) => {
    logs += c.toString()
  })

  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      fail(`vite preview exited prematurely (${proc.exitCode}):\n${logs}`)
    }
    try {
      const res = await fetch(url)
      if (res.ok) {
        return {
          url,
          stop: () =>
            new Promise((resolve) => {
              if (proc.exitCode !== null) return resolve()
              proc.once('exit', resolve)
              proc.kill()
              setTimeout(resolve, 1500)
            }),
        }
      }
    } catch {
      // Starting up
    }
    await sleep(150)
  }
  proc.kill()
  fail(`Timed out waiting for vite preview on ${url}\n${logs}`)
}

class CdpBrowser {
  constructor(proc, ws, userDataDir) {
    this.proc = proc
    this.ws = ws
    this.userDataDir = userDataDir
    this.seq = 1
    this.pending = new Map()
    this.listeners = new Map()

    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data)
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id)
        this.pending.delete(msg.id)
        if (msg.error) {
          reject(new Error(`${msg.error.message} (${msg.error.code})`))
        } else {
          resolve(msg.result)
        }
        return
      }
      if (msg.method) {
        const set = this.listeners.get(msg.method)
        if (set) {
          for (const cb of set) cb(msg.params, msg.sessionId)
        }
      }
    }
  }

  on(method, cb) {
    if (!this.listeners.has(method)) this.listeners.set(method, new Set())
    this.listeners.get(method).add(cb)
    return () => this.listeners.get(method)?.delete(cb)
  }

  send(method, params = {}, sessionId = undefined) {
    return new Promise((resolve, reject) => {
      const id = this.seq++
      this.pending.set(id, { resolve, reject })
      const payload = sessionId ? { id, method, params, sessionId } : { id, method, params }
      this.ws.send(JSON.stringify(payload))
    })
  }

  async newPage({ width, height, mobile = false, deviceScaleFactor = 1, initScript = null }) {
    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true })
    const page = new CdpPage(this, targetId, sessionId)
    await page.init({ width, height, mobile, deviceScaleFactor, initScript })
    return page
  }

  async close() {
    try {
      await this.send('Browser.close')
    } catch {
      // Ignore
    }
    try {
      this.ws.close()
    } catch {
      // Ignore
    }
    if (this.proc.exitCode === null) {
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          try {
            this.proc.kill('SIGKILL')
          } catch {
            // Ignore
          }
          resolve()
        }, 2500)
        this.proc.once('exit', () => {
          clearTimeout(timer)
          resolve()
        })
      })
    }
    for (let i = 0; i < 6; i++) {
      try {
        fs.rmSync(this.userDataDir, { recursive: true, force: true })
        break
      } catch {
        await sleep(200)
      }
    }
  }
}

class CdpPage {
  constructor(browser, targetId, sessionId) {
    this.browser = browser
    this.targetId = targetId
    this.sessionId = sessionId
    this.errors = []
    this._unsubs = []
  }

  send(method, params = {}) {
    return this.browser.send(method, params, this.sessionId)
  }

  async init({ width, height, mobile, deviceScaleFactor, initScript }) {
    await this.send('Page.enable')
    await this.send('Runtime.enable')
    await this.send('Log.enable')
    if (initScript) {
      await this.send('Page.addScriptToEvaluateOnNewDocument', { source: initScript })
    }
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor,
      mobile,
    })
    if (mobile) {
      await this.send('Emulation.setTouchEmulationEnabled', {
        enabled: true,
        maxTouchPoints: 5,
      })
    }

    this._unsubs.push(
      this.browser.on('Runtime.consoleAPICalled', (params, sid) => {
        if (sid !== this.sessionId) return
        if (params.type === 'error') {
          const text = (params.args || [])
            .map((a) => a.value ?? a.description ?? JSON.stringify(a))
            .join(' ')
          this.errors.push(`console.error: ${text}`)
        }
      }),
      this.browser.on('Runtime.exceptionThrown', (params, sid) => {
        if (sid !== this.sessionId) return
        const det = params.exceptionDetails
        const text = det?.exception?.description || det?.text || 'Uncaught exception'
        this.errors.push(`pageerror: ${text}`)
      }),
      this.browser.on('Log.entryAdded', (params, sid) => {
        if (sid !== this.sessionId) return
        if (params.entry?.level === 'error') {
          const url = params.entry.url || ''
          if (
            params.entry.source === 'network' &&
            (url.startsWith('https://fonts.googleapis.com') ||
              url.startsWith('https://fonts.gstatic.com') ||
              /\/api\/contributions(?:\/off-github)?(?:\?|$)/.test(url))
          ) {
            return
          }
          this.errors.push(`log.error: ${params.entry.text} (${url})`)
        }
      })
    )
  }

  async goto(url) {
    const loadPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        off()
        reject(new Error(`Timed out waiting for Page.loadEventFired on ${url}`))
      }, 20000)
      const off = this.browser.on('Page.loadEventFired', (_p, sid) => {
        if (sid !== this.sessionId) return
        clearTimeout(timer)
        off()
        resolve()
      })
    })
    await this.send('Page.navigate', { url })
    await loadPromise
  }

  async eval(fnOrExpr, ...fnArgs) {
    const expression =
      typeof fnOrExpr === 'function'
        ? `(${fnOrExpr.toString()})(...${JSON.stringify(fnArgs)})`
        : fnOrExpr
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })
    if (res.exceptionDetails) {
      throw new Error(
        res.exceptionDetails.exception?.description ||
          res.exceptionDetails.text ||
          'Runtime.evaluate exception'
      )
    }
    return res.result?.value
  }

  async waitFor(predicateFn, { timeoutMs = 20000, intervalMs = 100, label = 'condition' } = {}) {
    const deadline = Date.now() + timeoutMs
    let lastVal = null
    while (Date.now() < deadline) {
      lastVal = await this.eval(predicateFn)
      if (lastVal) return lastVal
      await sleep(intervalMs)
    }
    fail(`Timed out waiting for ${label} after ${timeoutMs}ms (last=${JSON.stringify(lastVal)})`)
  }

  async moveMouse(x, y) {
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x,
      y,
    })
  }

  async hoverCenter(box, label = 'element') {
    if (!box) fail(`Cannot hover missing ${label}`)
    await this.moveMouse(box.x + box.width / 2, box.y + box.height / 2)
  }

  async clickCenter(box, label = 'element') {
    if (!box) fail(`Cannot click missing ${label}`)
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await this.moveMouse(x, y)
    await this.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x,
      y,
      button: 'left',
      clickCount: 1,
    })
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x,
      y,
      button: 'left',
      clickCount: 1,
    })
  }

  async pressKey(key, code, keyCode) {
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key,
      code,
      windowsVirtualKeyCode: keyCode,
      nativeVirtualKeyCode: keyCode,
    })
    await sleep(40)
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key,
      code,
      windowsVirtualKeyCode: keyCode,
      nativeVirtualKeyCode: keyCode,
    })
  }

  async drag(x0, y0, x1, y1, steps = 8) {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0, y: y0 })
    await this.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: x0,
      y: y0,
      button: 'left',
      clickCount: 1,
    })
    for (let i = 1; i <= steps; i += 1) {
      const f = i / steps
      await this.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: x0 + (x1 - x0) * f,
        y: y0 + (y1 - y0) * f,
        buttons: 1,
      })
      await sleep(16)
    }
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: x1,
      y: y1,
      button: 'left',
      clickCount: 1,
    })
  }

  async screenshot(filename) {
    let targetDir = QA_SHOTS_DIR
    try {
      fs.mkdirSync(targetDir, { recursive: true })
    } catch (err) {
      if (err && (err.code === 'EPERM' || err.code === 'EACCES') && !process.env.QA_SHOTS_DIR) {
        targetDir = path.join(os.tmpdir(), 'ramen-update-qa-shots')
        fs.mkdirSync(targetDir, { recursive: true })
      } else {
        throw err
      }
    }
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' })
    const outPath = path.join(targetDir, filename)
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'))
    return outPath
  }

  async close() {
    for (const off of this._unsubs) off()
    await this.browser.send('Target.closeTarget', { targetId: this.targetId }).catch(() => {})
  }
}

async function launchHeadlessChrome() {
  if (!fs.existsSync(CHROME_PATH)) {
    fail(`Chrome executable not found at ${CHROME_PATH}`)
  }
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ramen-update-chrome-'))
  const useGpu = process.env.USE_GPU === '1'
  const glFlags = useGpu
    ? ['--use-gl=angle', '--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist']
    : [
        '--disable-gpu-sandbox',
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-webgl',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
      ]
  const proc = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      '--no-sandbox',
      ...glFlags,
      '--autoplay-policy=no-user-gesture-required',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--window-size=1440,900',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  )

  const wsUrl = await new Promise((resolve, reject) => {
    let stderr = ''
    const timer = setTimeout(() => {
      proc.kill()
      reject(new Error(`Timed out waiting for Chrome DevTools WS:\n${stderr}`))
    }, 15000)

    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString()
      const m = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/)
      if (m) {
        clearTimeout(timer)
        resolve(m[1])
      }
    })
    proc.on('error', (err) => {
      clearTimeout(timer)
      reject(err)
    })
  })

  const ws = new WebSocket(wsUrl)
  await new Promise((resolve, reject) => {
    ws.onopen = resolve
    ws.onerror = reject
  })

  return new CdpBrowser(proc, ws, userDataDir)
}

async function assertNoBackdropFilter(page, contextLabel) {
  const offenders = await page.eval(() => {
    const bad = []
    for (const el of document.querySelectorAll(
      '.ramenHUD, .ramenHUD *, .flipbookOverlay, .flipbookOverlay *, .ramenIntro, .ramenIntro *, .shareSheet__backdrop, .shareSheet, .shareSheet *'
    )) {
      const style = window.getComputedStyle(el)
      const bf = style.backdropFilter || style.webkitBackdropFilter || 'none'
      if (bf && bf !== 'none') {
        bad.push(`${el.tagName}.${el.className}: ${bf}`)
      }
    }
    return bad
  })
  if (offenders.length > 0) {
    fail(`Found non-none backdropFilter in ${contextLabel}: ${offenders.join('; ')}`)
  }
}

async function findButtonRect(page, selectorOrRegex) {
  return page.eval((spec) => {
    let el = null
    if (spec.selector) {
      el = document.querySelector(spec.selector)
    }
    if (!el && spec.textRegex) {
      const re = new RegExp(spec.textRegex, 'i')
      for (const btn of document.querySelectorAll('button')) {
        const style = window.getComputedStyle(btn)
        if (style.display === 'none' || style.visibility === 'hidden') continue
        if (re.test(btn.textContent || '') || re.test(btn.getAttribute('aria-label') || '')) {
          el = btn
          break
        }
      }
    }
    if (!el) return null
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    return {
      x: rect.left,
      y: rect.top,
      width: rect.width,
      height: rect.height,
      text: (el.textContent || '').trim(),
    }
  }, selectorOrRegex)
}

async function waitForLoaderDone(page) {
  await page.waitFor(
    () => {
      const loader = document.querySelector('.ramenLoader')
      const chunkLoader = document.querySelector('[aria-label="Loading Shirogane Ramen 3D portfolio"]')
      if (chunkLoader) return false
      if (!loader) return true
      const style = window.getComputedStyle(loader)
      return loader.classList.contains('is-leaving') || style.opacity === '0' || style.display === 'none'
    },
    { timeoutMs: 90000, intervalMs: 150, label: 'loader completion (100%)' }
  )
}

async function skipIntroAndEnterShop(page) {
  await waitForLoaderDone(page)
  const skipBtn = await page.waitFor(
    () => {
      for (const btn of document.querySelectorAll('button')) {
        if (/skip\s*intro/i.test(btn.textContent || '')) {
          const r = btn.getBoundingClientRect()
          if (r.width > 0 && r.height > 0) {
            return { x: r.left, y: r.top, width: r.width, height: r.height }
          }
        }
      }
      return null
    },
    { timeoutMs: 12000, intervalMs: 80, label: 'Skip Intro button' }
  )
  await page.clickCenter(skipBtn, 'Skip Intro')

  const enterBtn = await page.waitFor(
    () => {
      const phase = document.querySelector('[data-intro-phase]')?.getAttribute('data-intro-phase')
      if (phase !== 'shelf_ready') return null
      for (const btn of document.querySelectorAll('button')) {
        if (/^\s*enter\s*shop\s*$/i.test(btn.textContent || '')) {
          const r = btn.getBoundingClientRect()
          if (r.width > 0 && r.height > 0) {
            return { x: r.left, y: r.top, width: r.width, height: r.height }
          }
        }
      }
      return null
    },
    { timeoutMs: 15000, intervalMs: 100, label: 'Enter Shop button' }
  )
  await page.clickCenter(enterBtn, 'Enter Shop')

  await page.waitFor(
    () =>
      Boolean(document.querySelector('.ramenHUD__backBtn')) &&
      Boolean(document.querySelector('.ramenHUD__readMenuBtn')),
    { timeoutMs: 30000, intervalMs: 150, label: 'seated counter state' }
  )
  await sleep(900)
}

async function aimAndProject(page, worldPos, { yawDir = 'right', maxTaps = 15, pitchDeltaY = 0 } = {}) {
  if (pitchDeltaY !== 0) {
    await page.drag(720, 420, 720, 420 + pitchDeltaY, 8)
    await sleep(320)
  }
  const trace = []
  for (let tap = 0; tap <= maxTaps; tap += 1) {
    const pt = await page.eval(
      ([wx, wy, wz]) => window.__RAMEN_SCENE_PROBE__?.projectWorldPoint(wx, wy, wz) || null,
      worldPos
    )
    if (pt) {
      trace.push({
        tap,
        inView: pt.inView,
        ndcX: Number(pt.ndcX.toFixed(3)),
        ndcY: Number(pt.ndcY.toFixed(3)),
        ndcZ: Number(pt.ndcZ.toFixed(3)),
      })
    }
    if (pt && pt.inView && Math.abs(pt.ndcX) <= 0.72 && Math.abs(pt.ndcY) <= 0.85) {
      return pt
    }
    if (tap === maxTaps || !yawDir) break
    if (yawDir === 'left') {
      await page.pressKey('a', 'KeyA', 65)
    } else {
      await page.pressKey('d', 'KeyD', 68)
    }
    await sleep(160)
  }
  const last = await page.eval(
    ([wx, wy, wz]) => window.__RAMEN_SCENE_PROBE__?.projectWorldPoint(wx, wy, wz) || null,
    worldPos
  )
  if (last) last._trace = trace
  return last
}

async function resetHeadYawToCounter(page) {
  const usedSrNav = await page.eval(() => {
    for (const btn of document.querySelectorAll('.ramenHUD__srBtn')) {
      if (/100%\s*counter/i.test(btn.textContent || '')) {
        btn.click()
        return true
      }
    }
    return false
  })
  if (!usedSrNav) {
    await page.pressKey('Home', 'Home', 36)
    await sleep(600)
    const enterBtn = await findButtonRect(page, { textRegex: '^\\s*enter\\s*shop\\s*$' })
    if (enterBtn) await page.clickCenter(enterBtn, 'Re-enter shop')
  }
  await page.waitFor(
    () => {
      const pt = window.__RAMEN_SCENE_PROBE__?.projectWorldPoint(0.46, 1.06, -2.56)
      return Boolean(pt && pt.inView && Math.abs(pt.ndcX) <= 0.15 && Math.abs(pt.ndcY) <= 0.15)
    },
    { timeoutMs: 4000, intervalMs: 80, label: 'head yaw/pitch reset to counter' }
  ).catch(() => {})
  await sleep(250)
}

async function openMenuSpread(page, expectedCounter = '01 / 05') {
  const isAlreadyOpen = await page.eval(() =>
    Boolean(document.querySelector('.flipbookOverlay.is-open'))
  )
  if (!isAlreadyOpen) {
    await page.pressKey('e', 'KeyE', 69)
    await page.waitFor(
      () => Boolean(document.querySelector('.flipbookOverlay.is-open')),
      { timeoutMs: 12000, intervalMs: 100, label: 'flipbook open' }
    )
  }

  for (let step = 0; step < 5; step += 1) {
    const cur = await page.eval(
      () => (document.querySelector('.flipbookControls__counter')?.textContent || '').trim()
    )
    if (cur === expectedCounter) return
    const curNum = Number(cur.split('/')[0]) || 1
    const targetNum = Number(expectedCounter.split('/')[0]) || 1
    const btnRect = await page.eval(
      (goNext) => {
        const re = goNext ? /next\s*page/i : /prev\s*page/i
        for (const b of document.querySelectorAll('.flipbookControls__btn')) {
          if (re.test(b.textContent || '') && !b.disabled) {
            const r = b.getBoundingClientRect()
            return { x: r.left, y: r.top, width: r.width, height: r.height }
          }
        }
        return null
      },
      targetNum > curNum
    )
    if (!btnRect) fail(`Cannot navigate from "${cur}" to "${expectedCounter}"`)
    await page.clickCenter(btnRect, 'Flipbook nav')
    await sleep(520)
  }

  const finalCounter = await page.eval(
    () => (document.querySelector('.flipbookControls__counter')?.textContent || '').trim()
  )
  if (finalCounter !== expectedCounter) {
    fail(`Expected spread "${expectedCounter}", got "${finalCounter}"`)
  }
}

async function fillControlledInput(page, selector, value) {
  const rect = await page.eval((sel) => {
    const el = document.querySelector(sel)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.left, y: r.top, width: r.width, height: r.height }
  }, selector)
  if (!rect) fail(`Missing input ${selector}`)
  await page.clickCenter(rect, selector)
  await page.eval(
    ({ sel, val }) => {
      const el = document.querySelector(sel)
      if (!el) throw new Error(`Missing input ${sel}`)
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      setter.call(el, val)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    },
    { sel: selector, val: value }
  )
}

const FOOTSTEP_SPY_INIT = `
(() => {
  if (window.__RAMEN_FOOTSTEP_SPY__) return;
  const events = [];
  window.__RAMEN_FOOTSTEP_SPY__ = {
    events,
    clear() { events.length = 0; },
    snapshot() { return events.slice(); }
  };
  const origStart = window.AudioBufferSourceNode && window.AudioBufferSourceNode.prototype.start;
  if (!origStart) return;
  window.AudioBufferSourceNode.prototype.start = function(...args) {
    try {
      const phaseEl = document.querySelector('[data-intro-phase]');
      const phase = phaseEl ? phaseEl.getAttribute('data-intro-phase') : '';
      const buf = this.buffer;
      if (phase === 'intro_walk' && !this.loop && buf && buf.duration > 0.03 && buf.duration < 0.5) {
        const ch = buf.getChannelData(0);
        const headSamples = Math.min(ch.length, Math.max(1, Math.round(buf.sampleRate * 0.005)));
        let headPeak = 0;
        for (let i = 0; i < headSamples; i += 1) {
          const v = Math.abs(ch[i]);
          if (v > headPeak) headPeak = v;
        }
        events.push({
          tMs: performance.now(),
          duration: Number(buf.duration.toFixed(4)),
          sampleRate: buf.sampleRate,
          headPeak: Number(headPeak.toFixed(5)),
        });
      }
    } catch {
      // Never interfere with playback
    }
    return origStart.apply(this, args);
  };
})();
`

async function testR1WallPainting(page) {
  logSection('2. R1 — Interactive 3D Japanese Wall Painting')

  const hasWallPainting = await page.eval(
    () => window.__RAMEN_SCENE_PROBE__?.hasObject('WallPainting') ?? false
  )
  if (!hasWallPainting) fail('WallPainting object missing from runtime scene')

  // Verify coordinate lies between subway tile (z=-1.15) and red noren (z=0.02)
  if (!(WALL_PAINTING_POS[2] > -1.15 && WALL_PAINTING_POS[2] < 0.02)) {
    fail(`WALL_PAINTING_POS z=${WALL_PAINTING_POS[2]} not between subway tile (-1.15) and noren (0.02)`)
  }

  const pt = await aimAndProject(page, WALL_PAINTING_POS, { yawDir: 'right', maxTaps: 15 })
  if (!pt?.inView) fail(`WallPainting at ${JSON.stringify(WALL_PAINTING_POS)} not in view: ${JSON.stringify(pt)}`)

  await page.moveMouse(Math.max(4, pt.x - 180), Math.max(4, pt.y))
  await sleep(60)
  await page.moveMouse(pt.x, pt.y)
  await sleep(160)
  const hoverCursor = await page.eval(
    () => document.querySelector('.ramen__canvasWrap')?.style.cursor || ''
  )
  if (hoverCursor !== 'pointer') {
    fail(`Expected pointer cursor when hovering WallPainting, got "${hoverCursor}"`)
  }
  await page.screenshot('01a-wall-painting-rest.png')

  // Click painting -> smooth lift into open inspection view
  await page.clickCenter({ x: pt.x - 4, y: pt.y - 4, width: 8, height: 8 }, 'WallPainting')
  const returnBtnRect = await page.waitFor(
    () => {
      for (const btn of document.querySelectorAll('.ramenHUD button')) {
        const s = window.getComputedStyle(btn)
        if (s.display === 'none' || s.visibility === 'hidden') continue
        if (/return\s*painting/i.test(btn.textContent || '')) {
          const r = btn.getBoundingClientRect()
          if (r.width > 0 && r.height > 0) {
            return { x: r.left, y: r.top, width: r.width, height: r.height }
          }
        }
      }
      return null
    },
    { timeoutMs: 8000, intervalMs: 80, label: 'Return Painting HUD button (paintingPhase === open)' }
  )
  await sleep(150)
  await assertNoBackdropFilter(page, 'R1 WallPainting open')
  await page.screenshot('01b-wall-painting-open.png')

  // Verify [E] menu toggle is locked while painting is open
  await page.pressKey('e', 'KeyE', 69)
  await sleep(200)
  const menuOpenedWhilePainting = await page.eval(() =>
    Boolean(document.querySelector('.flipbookOverlay.is-open'))
  )
  if (menuOpenedWhilePainting) {
    fail('[E] opened Flipbook while WallPainting inspection was active')
  }

  // Close via Escape -> verify return to rest
  await page.pressKey('Escape', 'Escape', 27)
  await page.waitFor(
    () => {
      for (const btn of document.querySelectorAll('.ramenHUD button')) {
        if (/return\s*painting/i.test(btn.textContent || '')) return false
      }
      return true
    },
    { timeoutMs: 6000, intervalMs: 80, label: 'WallPainting close via Escape' }
  )
  await sleep(650)

  // Re-click at wall rest position [1.200, 1.50, -0.58] to prove it returned cleanly to wall
  const ptAfterReturn = await page.eval(
    ([wx, wy, wz]) => window.__RAMEN_SCENE_PROBE__?.projectWorldPoint(wx, wy, wz) || null,
    WALL_PAINTING_POS
  )
  if (!ptAfterReturn?.inView) fail('WallPainting rest projection lost after Escape close')
  await page.clickCenter(
    { x: ptAfterReturn.x - 4, y: ptAfterReturn.y - 4, width: 8, height: 8 },
    'WallPainting 2nd open'
  )
  const returnBtn2 = await page.waitFor(
    () => {
      for (const btn of document.querySelectorAll('.ramenHUD button')) {
        if (/return\s*painting/i.test(btn.textContent || '')) {
          const r = btn.getBoundingClientRect()
          if (r.width > 0 && r.height > 0) {
            return { x: r.left, y: r.top, width: r.width, height: r.height }
          }
        }
      }
      return null
    },
    { timeoutMs: 8000, intervalMs: 80, label: 'Return Painting HUD button on 2nd open' }
  )
  await page.clickCenter(returnBtn2, 'Return Painting HUD button')
  await page.waitFor(
    () => {
      for (const btn of document.querySelectorAll('.ramenHUD button')) {
        if (/return\s*painting/i.test(btn.textContent || '')) return false
      }
      return true
    },
    { timeoutMs: 6000, intervalMs: 80, label: 'WallPainting close via HUD button' }
  )
  await sleep(950)
  await page.screenshot('01c-wall-painting-returned.png')
  logPass('R1 verified: WallPainting mounted between subway tile & noren, lifts/closes via click, Escape & HUD button')
}

async function sampleCatTailWagVelocity(page, catName, windowMs = 500) {
  return page.eval(
    ({ targetCat, ms }) =>
      new Promise((resolve) => {
        let catObj = window.__RAMEN_SCENE_PROBE__?.findObject?.(targetCat) || null
        if (!catObj) {
          const wrap = document.querySelector('.ramen__canvasWrap')
          const fiberKey = wrap
            ? Object.keys(wrap).find((k) => k.startsWith('__reactFiber$'))
            : null
          let f = fiberKey ? wrap[fiberKey] : null
          let sceneObj = null
          while (f && !sceneObj) {
            let hook = f.memoizedState
            while (hook) {
              const cur = hook.memoizedState?.current
              if (cur && cur.isScene) {
                sceneObj = cur
                break
              }
              hook = hook.next
            }
            f = f.return
          }
          if (sceneObj && typeof sceneObj.getObjectByName === 'function') {
            catObj = sceneObj.getObjectByName(targetCat) || null
          }
        }

        const tailBone = catObj
          ? catObj.getObjectByName('Anim_Cat_Tail') ||
            catObj.getObjectByName('tail01_08') ||
            catObj.getObjectByName('tail.01_08')
          : null

        if (!tailBone) {
          resolve({ found: false, reason: catObj ? 'missing tail bone' : `missing ${targetCat}` })
          return
        }

        const rates = []
        let prevQ = tailBone.quaternion.clone()
        let prevT = performance.now()
        const endAt = prevT + ms

        const step = (now) => {
          const dtSec = (now - prevT) / 1000
          const curQ = tailBone.quaternion
          if (dtSec >= 0.004) {
            const dot = Math.min(
              1,
              Math.abs(
                prevQ.x * curQ.x + prevQ.y * curQ.y + prevQ.z * curQ.z + prevQ.w * curQ.w
              )
            )
            const angle = 2 * Math.acos(dot)
            rates.push(angle / dtSec)
            prevQ = curQ.clone()
            prevT = now
          }
          if (now < endAt && rates.length < 120) {
            requestAnimationFrame(step)
          } else {
            const peak = rates.length ? Math.max(...rates) : 0
            const avg = rates.length
              ? rates.reduce((a, b) => a + b, 0) / rates.length
              : 0
            resolve({
              found: true,
              boneName: tailBone.name,
              frames: rates.length,
              peakRadPerSec: Number(peak.toFixed(3)),
              avgRadPerSec: Number(avg.toFixed(3)),
            })
          }
        }

        requestAnimationFrame(step)
      }),
    { targetCat: catName, ms: windowMs }
  )
}

async function testR4SittingCats(page) {
  logSection('3. R4 — Sitting Cat Proportions & Moderate Tail-Wag')

  // Aim at Luna on front red stool [-0.28, 0.72, -1.54]
  await resetHeadYawToCounter(page)
  const openAfterReset = await page.eval(() => Boolean(document.querySelector('.flipbookOverlay.is-open')))
  if (openAfterReset) fail('Flipbook opened unexpectedly during resetHeadYawToCounter')
  const lunaPt0 = await aimAndProject(page, LUNA_WORLD_POS, {
    yawDir: 'right',
    maxTaps: 15,
    pitchDeltaY: 0,
  })
  if (!lunaPt0?.inView) {
    const diag = await page.eval(() => ({
      activeTag: document.activeElement?.tagName,
      activeClass: document.activeElement?.className,
      hasBackBtn: Boolean(document.querySelector('.ramenHUD__backBtn')),
      hasReturnPainting: Boolean(document.querySelector('[data-return-painting="true"]')),
      introPhase: document.querySelector('[data-intro-phase]')?.getAttribute('data-intro-phase'),
      counterPt: window.__RAMEN_SCENE_PROBE__?.projectWorldPoint(0.46, 1.06, -2.56) || null,
    }))
    fail(`LunaCat not in view: ${JSON.stringify(lunaPt0)}; diag=${JSON.stringify(diag)}`)
  }
  // Gently pitch down along empty left-edge canvas so Luna is centered vertically in close-up
  await page.drag(140, 520, 140, 430, 8)
  await sleep(320)
  const lunaPt = await page.eval(
    ([wx, wy, wz]) => window.__RAMEN_SCENE_PROBE__?.projectWorldPoint(wx, wy, wz) || null,
    LUNA_WORLD_POS
  )
  if (!lunaPt?.inView) fail(`LunaCat lost after pitch adjust: ${JSON.stringify(lunaPt)}`)
  await page.screenshot('04-luna-closeup.png')

  await page.clickCenter({ x: lunaPt.x - 4, y: lunaPt.y - 4, width: 8, height: 8 }, 'LunaCat')
  const lunaToast = await page.waitFor(
    () => {
      const t = document.querySelector('[data-inspect-toast="true"]')
      const txt = t ? (t.textContent || '').trim() : ''
      return /luna/i.test(txt) ? txt : null
    },
    { timeoutMs: 6000, intervalMs: 60, label: 'Luna pet toast' }
  )
  const lunaWag = await sampleCatTailWagVelocity(page, 'LunaCat', 500)
  if (!lunaWag?.found || lunaWag.frames < 4) {
    fail(`Could not sample Luna tail bone wag: ${JSON.stringify(lunaWag)}`)
  }
  if (lunaWag.peakRadPerSec < 0.3 || lunaWag.peakRadPerSec > 6.5) {
    fail(
      `Luna tail-wag peak angular velocity out of moderate [0.3, 6.5] rad/s range: ${JSON.stringify(
        lunaWag
      )}`
    )
  }
  await page.screenshot('04-luna-wag.png')
  logPass(
    `Luna close-up captured, toast="${lunaToast}", moderate tail-wag=${JSON.stringify(lunaWag)}`
  )

  // Aim at Diana on counter corner [0.12, 0.94, -1.26]
  await resetHeadYawToCounter(page)
  const dianaPt0 = await aimAndProject(page, DIANA_WORLD_POS, {
    yawDir: 'right',
    maxTaps: 15,
    pitchDeltaY: 0,
  })
  if (!dianaPt0?.inView) fail(`DianaCat not in view: ${JSON.stringify(dianaPt0)}`)
  await page.drag(140, 520, 140, 455, 8)
  await sleep(320)
  const dianaPt = await page.eval(
    ([wx, wy, wz]) => window.__RAMEN_SCENE_PROBE__?.projectWorldPoint(wx, wy, wz) || null,
    DIANA_WORLD_POS
  )
  if (!dianaPt?.inView) fail(`DianaCat lost after pitch adjust: ${JSON.stringify(dianaPt)}`)
  await page.screenshot('04-diana-closeup.png')

  await page.clickCenter({ x: dianaPt.x - 4, y: dianaPt.y - 4, width: 8, height: 8 }, 'DianaCat')
  const dianaToast = await page.waitFor(
    () => {
      const t = document.querySelector('[data-inspect-toast="true"]')
      const txt = t ? (t.textContent || '').trim() : ''
      return /diana/i.test(txt) ? txt : null
    },
    { timeoutMs: 6000, intervalMs: 60, label: 'Diana pet toast' }
  )
  const dianaWag = await sampleCatTailWagVelocity(page, 'DianaCat', 500)
  if (!dianaWag?.found || dianaWag.frames < 4) {
    fail(`Could not sample Diana tail bone wag: ${JSON.stringify(dianaWag)}`)
  }
  if (dianaWag.peakRadPerSec < 0.3 || dianaWag.peakRadPerSec > 6.5) {
    fail(
      `Diana tail-wag peak angular velocity out of moderate [0.3, 6.5] rad/s range: ${JSON.stringify(
        dianaWag
      )}`
    )
  }
  await page.screenshot('04-diana-wag.png')
  logPass(
    `Diana close-up captured, toast="${dianaToast}", moderate tail-wag=${JSON.stringify(dianaWag)}`
  )
}

async function testR2MenuPage1Portrait(page) {
  logSection('4. R2 — Menu Page 1 Portrait, Tooltip & 3s Painting Fade')

  await resetHeadYawToCounter(page)
  await openMenuSpread(page, '01 / 05')
  await assertNoBackdropFilter(page, 'R2 Menu Page 1 open')

  const initialPortrait = await page.eval(() => {
    const left = document.querySelector('.flipbook__page--left')
    if (!left) return null
    const paintingImg = left.querySelector('img[src*="chef-portrait-painting.jpg"]')
    if (!paintingImg) return null
    const btn = paintingImg.closest('button, [data-no-flip="true"]')
    const r = (btn || paintingImg).getBoundingClientRect()
    const style = window.getComputedStyle(paintingImg)
    return {
      ok:
        paintingImg.complete &&
        paintingImg.naturalWidth > 0 &&
        Number(style.opacity) > 0.8 &&
        r.width > 40 &&
        r.height > 40,
      hasNoFlip: Boolean(btn?.closest('[data-no-flip="true"]')),
      box: { x: r.left, y: r.top, width: r.width, height: r.height },
      naturalWidth: paintingImg.naturalWidth,
      naturalHeight: paintingImg.naturalHeight,
    }
  })
  if (!initialPortrait?.ok) {
    fail(`Menu Page 1 chef-portrait-painting.jpg not properly rendered: ${JSON.stringify(initialPortrait)}`)
  }
  await page.screenshot('02a-menu-p1-painting.png')

  // Hover portrait -> verify "Click to view original image" tooltip becomes visible
  await page.hoverCenter(initialPortrait.box, 'Chef Portrait')
  const tooltipInfo = await page.waitFor(
    () => {
      const left = document.querySelector('.flipbook__page--left')
      if (!left) return null
      for (const el of left.querySelectorAll('*')) {
        if (el.children.length > 0) continue
        const txt = (el.textContent || '').trim()
        if (/click to view original image/i.test(txt)) {
          const s = window.getComputedStyle(el)
          const r = el.getBoundingClientRect()
          if (
            s.display !== 'none' &&
            s.visibility !== 'hidden' &&
            Number(s.opacity) >= 0.7 &&
            r.width > 0 &&
            r.height > 0
          ) {
            return { text: txt, opacity: Number(s.opacity) }
          }
        }
      }
      return null
    },
    { timeoutMs: 3000, intervalMs: 60, label: 'portrait hover tooltip' }
  )
  await page.screenshot('02b-menu-p1-tooltip.png')
  logPass(`Hover tooltip visible: "${tooltipInfo.text}" (opacity=${tooltipInfo.opacity})`)

  // Click portrait -> reveal chef-portrait-photo.jpg without flipping page
  await page.clickCenter(initialPortrait.box, 'Chef Portrait click')
  const photoRevealed = await page.waitFor(
    () => {
      const left = document.querySelector('.flipbook__page--left')
      const photoImg = left?.querySelector('img[src*="chef-portrait-photo.jpg"]')
      if (!photoImg || !photoImg.complete || photoImg.naturalWidth <= 0) return null
      const s = window.getComputedStyle(photoImg)
      return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) >= 0.85
        ? { opacity: Number(s.opacity) }
        : null
    },
    { timeoutMs: 2500, intervalMs: 60, label: 'chef-portrait-photo.jpg reveal' }
  )
  const counterAfterClick = await page.eval(
    () => (document.querySelector('.flipbookControls__counter')?.textContent || '').trim()
  )
  if (counterAfterClick !== '01 / 05') {
    fail(`Clicking portrait flipped spread unexpectedly to "${counterAfterClick}"`)
  }
  await page.screenshot('02c-menu-p1-photo.png')
  logPass(`Photo revealed cleanly (${JSON.stringify(photoRevealed)}) while staying on 01 / 05`)

  // Wait ~3.4s for painting-style fade return to commence, then up to ~4.8s total for completion
  await sleep(3350)
  await page.screenshot('02d-menu-p1-fading.png')

  const restored = await page.waitFor(
    () => {
      const left = document.querySelector('.flipbook__page--left')
      const paintingImg = left?.querySelector('img[src*="chef-portrait-painting.jpg"]')
      const photoImg = left?.querySelector('img[src*="chef-portrait-photo.jpg"]')
      if (!paintingImg) return null
      const pOpacity = Number(window.getComputedStyle(paintingImg).opacity)
      const phOpacity = photoImg ? Number(window.getComputedStyle(photoImg).opacity) : 0
      const photoHidden =
        !photoImg ||
        window.getComputedStyle(photoImg).display === 'none' ||
        phOpacity <= 0.05
      return pOpacity >= 0.92 && photoHidden ? { pOpacity, phOpacity } : null
    },
    { timeoutMs: 3000, intervalMs: 80, label: 'painting fade-back completion' }
  )
  await page.screenshot('02e-menu-p1-restored.png')
  logPass(`Portrait transitioned back to painting cleanly (${JSON.stringify(restored)})`)
}

async function testR3ActivityBowlAndStealthEditor(page, baseUrl) {
  logSection('5. R3 — Activity Bowl Calendar, Dec 31 & Stealth 追加 Editor')

  await openMenuSpread(page, '02 / 05')

  const calAudit = await page.eval(() => {
    const left = document.querySelector('.flipbook__page--left')
    if (!left) return { ok: false, reason: 'missing left page' }
    const text = left.innerText || ''
    const years = ['2023', '2024', '2025', '2026', '2027']
    const missingYears = years.filter((y) => !text.includes(y))
    const hasMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'].some((m) =>
      new RegExp(`\\b${m}\\b`).test(text)
    )

    // Find horizontal scroll strip
    let scrollEl = left.querySelector('.oshinagaki__contribGraph')
    if (!scrollEl) {
      for (const el of left.querySelectorAll('div')) {
        if (el.scrollWidth > el.clientWidth + 10) {
          scrollEl = el
          break
        }
      }
    }
    const scrollInfo = scrollEl
      ? {
          found: true,
          scrollWidth: scrollEl.scrollWidth,
          clientWidth: scrollEl.clientWidth,
          overflowsHorizontally: scrollEl.scrollWidth > scrollEl.clientWidth,
        }
      : { found: false }

    // Find 2026-12-31 Off-GitHub cell
    let dec31 = null
    for (const el of left.querySelectorAll('[title], [aria-label], [data-date]')) {
      const t = `${el.getAttribute('title') || ''} ${el.getAttribute('aria-label') || ''} ${
        el.getAttribute('data-date') || ''
      }`
      if (/Dec(?:ember)?\s*31,\s*2026|2026-12-31/i.test(t)) {
        const s = window.getComputedStyle(el)
        dec31 = {
          text: t.trim(),
          className: el.className,
          isOff: /is-off|off-github/i.test(el.className),
          backgroundColor: s.backgroundColor,
        }
        break
      }
    }

    // Find stealth 追加 beside 2023-2027
    const folio = left.querySelector('.oshinagaki__folio')
    const stealthBtn =
      left.querySelector('.oshinagaki__stealthAdd') ||
      [...left.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '追加')
    let stealthInfo = null
    if (stealthBtn) {
      const s = window.getComputedStyle(stealthBtn)
      const r = stealthBtn.getBoundingClientRect()
      const fRect = folio?.getBoundingClientRect()
      stealthInfo = {
        found: true,
        text: (stealthBtn.textContent || '').trim(),
        hasTitle: Boolean(stealthBtn.getAttribute('title')),
        besideFolio: fRect ? r.left >= fRect.right - 2 && Math.abs(r.top - fRect.top) < 20 : true,
        box: { x: r.left, y: r.top, width: r.width, height: r.height },
        styles: {
          cursor: s.cursor,
          color: s.color,
          backgroundColor: s.backgroundColor,
          textDecorationLine: s.textDecorationLine,
          borderColor: s.borderColor,
          boxShadow: s.boxShadow,
          transform: s.transform,
          opacity: s.opacity,
        },
      }
    }

    return {
      ok: true,
      missingYears,
      hasMonths,
      scrollInfo,
      dec31,
      stealthInfo,
    }
  })

  if (!calAudit.ok) fail(`Activity Bowl audit failed: ${calAudit.reason}`)
  if (calAudit.missingYears.length > 0) {
    fail(`Activity Bowl missing year headers: ${calAudit.missingYears.join(', ')}`)
  }
  if (!calAudit.hasMonths) fail('Activity Bowl missing month labels')
  if (!calAudit.scrollInfo?.found || !calAudit.scrollInfo?.overflowsHorizontally) {
    fail(`Activity Bowl missing horizontally scrollable strip: ${JSON.stringify(calAudit.scrollInfo)}`)
  }
  if (!calAudit.dec31 || !calAudit.dec31.isOff) {
    fail(`2026-12-31 yellow Off-GitHub cell missing or not marked off-github: ${JSON.stringify(calAudit.dec31)}`)
  }
  if (!calAudit.stealthInfo?.found) fail('Stealth red 追加 button not found')
  if (!calAudit.stealthInfo.besideFolio) fail('追加 is not positioned directly right of 2023-2027')
  if (calAudit.stealthInfo.hasTitle) fail('Stealth 追加 must not expose a title tooltip')
  if (calAudit.stealthInfo.styles.cursor !== 'default') {
    fail(`Expected 追加 cursor === 'default', got '${calAudit.stealthInfo.styles.cursor}'`)
  }
  const rgbMatch = calAudit.stealthInfo.styles.color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
  if (!rgbMatch || Number(rgbMatch[1]) < 120 || Number(rgbMatch[1]) <= Number(rgbMatch[2]) * 1.6) {
    fail(`Expected 追加 color to be red, got ${calAudit.stealthInfo.styles.color}`)
  }

  // Hover 追加 and confirm zero computed style change
  await page.hoverCenter(calAudit.stealthInfo.box, 'Stealth 追加')
  await sleep(160)
  const hoverStyles = await page.eval(() => {
    const left = document.querySelector('.flipbook__page--left')
    const stealthBtn =
      left?.querySelector('.oshinagaki__stealthAdd') ||
      [...left.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '追加')
    const s = window.getComputedStyle(stealthBtn)
    return {
      cursor: s.cursor,
      color: s.color,
      backgroundColor: s.backgroundColor,
      textDecorationLine: s.textDecorationLine,
      borderColor: s.borderColor,
      boxShadow: s.boxShadow,
      transform: s.transform,
      opacity: s.opacity,
    }
  })
  for (const [k, v] of Object.entries(calAudit.stealthInfo.styles)) {
    if (hoverStyles[k] !== v) {
      fail(`Stealth 追加 changed computed ${k} on hover: "${v}" -> "${hoverStyles[k]}"`)
    }
  }
  await page.screenshot('03a-activity-bowl-calendar.png')
  logPass('Activity Bowl layout (2023-2027 headers, months, horizontal strip, Dec 31 off-github, stealth 追加) verified')

  // Click 追加 -> open OffActivityModal
  await page.clickCenter(calAudit.stealthInfo.box, 'Stealth 追加 click')
  await page.waitFor(
    () => Boolean(document.querySelector('[role="dialog"][aria-labelledby="offcal-title"]')),
    { timeoutMs: 4000, intervalMs: 60, label: 'OffActivityModal open' }
  )
  await assertNoBackdropFilter(page, 'R3 OffActivityModal open')

  const hasYear2027 = await page.eval(() =>
    [...document.querySelectorAll('.offCal__yearBtn')].some(
      (b) => (b.textContent || '').trim() === '2027'
    )
  )
  if (!hasYear2027) fail('OffActivityModal missing 2027 year selector button')

  // Verify Escape precedence: Escape closes ONLY OffActivityModal, keeping Flipbook open
  await page.pressKey('Escape', 'Escape', 27)
  await page.waitFor(
    () => !document.querySelector('[role="dialog"][aria-labelledby="offcal-title"]'),
    { timeoutMs: 3000, intervalMs: 60, label: 'OffActivityModal close on Escape' }
  )
  const flipbookStillOpen = await page.eval(() =>
    Boolean(document.querySelector('.flipbookOverlay.is-open'))
  )
  if (!flipbookStillOpen) {
    fail('Escape closed PortfolioFlipbook instead of closing only OffActivityModal')
  }

  // Re-open 追加, add an Off-GitHub entry on an empty 2026 day using PIN 264356
  await page.clickCenter(calAudit.stealthInfo.box, 'Stealth 追加 reopen')
  await page.waitFor(
    () => Boolean(document.querySelector('[role="dialog"][aria-labelledby="offcal-title"]')),
    { timeoutMs: 4000, intervalMs: 60, label: 'OffActivityModal reopen' }
  )

  const year2026Btn = await findButtonRect(page, {
    selector: '.offCal__yearBtn',
    textRegex: '^2026$',
  })
  if (year2026Btn) {
    await page.clickCenter(year2026Btn, 'Year 2026')
    await sleep(120)
  }

  const emptyCell = await page.eval(() => {
    for (const btn of document.querySelectorAll('.offCal__cell.is-empty')) {
      const r = btn.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) {
        return {
          x: r.left,
          y: r.top,
          width: r.width,
          height: r.height,
          title: btn.getAttribute('title') || '',
        }
      }
    }
    return null
  })
  if (!emptyCell) fail('Could not find an empty calendar day cell in OffActivityModal')
  const testDateMatch = emptyCell.title.match(/(\d{4}-\d{2}-\d{2})/)
  const testDateIso = testDateMatch ? testDateMatch[1] : null
  if (!testDateIso) fail(`Could not parse ISO date from empty cell title: "${emptyCell.title}"`)

  await page.clickCenter(emptyCell, `Empty day ${testDateIso}`)
  const testNote = 'QA Acceptance Off-GitHub Activity Entry'
  await fillControlledInput(page, '.offCal__controlsPane input[type="text"]', testNote)
  await fillControlledInput(page, '.offCal__controlsPane input[type="password"]', PIN_CODE)

  const addBtn = await findButtonRect(page, { selector: '.offCal__addBtn' })
  await page.clickCenter(addBtn, 'Add Off-GitHub Activity')
  await page.waitFor(
    () => {
      const st = document.querySelector('.offCal__status.is-ok')
      return st ? (st.textContent || '').trim() : null
    },
    { timeoutMs: 5000, intervalMs: 60, label: 'Off-GitHub saved status' }
  )
  await page.screenshot('03b-off-activity-modal.png')

  const storedAfterAdd = await page.eval((key) => {
    try {
      return JSON.parse(window.localStorage.getItem(key) || 'null')
    } catch {
      return null
    }
  }, OVERRIDES_KEY)
  if (!storedAfterAdd?.added?.[testDateIso]) {
    fail(`localStorage did not persist added entry for ${testDateIso}: ${JSON.stringify(storedAfterAdd)}`)
  }

  // Close modal and verify persistence across full page reload
  await page.pressKey('Escape', 'Escape', 27)
  await page.waitFor(
    () => !document.querySelector('[role="dialog"][aria-labelledby="offcal-title"]'),
    { timeoutMs: 3000, intervalMs: 60, label: 'OffActivityModal close before reload' }
  )

  await page.goto(baseUrl)
  await skipIntroAndEnterShop(page)
  await openMenuSpread(page, '02 / 05')

  const persistedAfterReload = await page.eval((noteText) => {
    const left = document.querySelector('.flipbook__page--left')
    if (!left) return false
    for (const el of left.querySelectorAll('[title], [aria-label]')) {
      const txt = `${el.getAttribute('title') || ''} ${el.getAttribute('aria-label') || ''}`
      if (txt.includes(noteText) && /is-off|off-github/i.test(el.className)) {
        return true
      }
    }
    return false
  }, testNote)
  if (!persistedAfterReload) {
    fail(`Added Off-GitHub entry "${testNote}" did not persist in Activity Bowl after reload`)
  }
  logPass(`Added Off-GitHub entry on ${testDateIso} persisted across page reload`)

  // Reopen 追加 and Undo/Remove the test entry
  const stealthRect2 = await page.eval(() => {
    const left = document.querySelector('.flipbook__page--left')
    if (!left) return null
    const btn =
      left.querySelector('.oshinagaki__stealthAdd') ||
      [...left.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '追加')
    const r = btn?.getBoundingClientRect()
    return r ? { x: r.left, y: r.top, width: r.width, height: r.height } : null
  })
  await page.clickCenter(stealthRect2, 'Stealth 追加 after reload')
  await page.waitFor(
    () => Boolean(document.querySelector('[role="dialog"][aria-labelledby="offcal-title"]')),
    { timeoutMs: 4000, intervalMs: 60, label: 'OffActivityModal open for undo' }
  )

  const targetMonthIdx = Number(testDateIso.slice(5, 7)) - 1
  const targetYear = testDateIso.slice(0, 4)
  const yBtn = await findButtonRect(page, {
    selector: '.offCal__yearBtn',
    textRegex: `^${targetYear}$`,
  })
  if (yBtn) await page.clickCenter(yBtn, `Year ${targetYear}`)
  await page.eval((mIdx) => {
    const sel = document.querySelector('.offCal__monthSelect')
    if (sel) {
      sel.value = String(mIdx)
      sel.dispatchEvent(new Event('change', { bubbles: true }))
    }
  }, targetMonthIdx)
  await sleep(120)

  const offCellRect = await page.eval((iso) => {
    for (const btn of document.querySelectorAll('.offCal__cell.is-off-github')) {
      if ((btn.getAttribute('title') || '').includes(iso)) {
        const r = btn.getBoundingClientRect()
        return { x: r.left, y: r.top, width: r.width, height: r.height }
      }
    }
    return null
  }, testDateIso)
  if (!offCellRect) fail(`Could not locate added off-github cell ${testDateIso} in modal`)
  await page.clickCenter(offCellRect, `Select ${testDateIso} for undo`)
  await fillControlledInput(page, '.offCal__controlsPane input[type="password"]', PIN_CODE)

  const undoBtn = await findButtonRect(page, { selector: '.offCal__undoBtn' })
  if (!undoBtn) fail('Undo / Remove button not shown for added Off-GitHub entry')
  await page.clickCenter(undoBtn, 'Undo / Remove Off-GitHub entry')
  await page.waitFor(
    () => {
      const st = document.querySelector('.offCal__status.is-ok')
      return st && /removed/i.test(st.textContent || '') ? st.textContent.trim() : null
    },
    { timeoutMs: 5000, intervalMs: 60, label: 'Off-GitHub undo status' }
  )

  const storedAfterUndo = await page.eval((key) => {
    try {
      return JSON.parse(window.localStorage.getItem(key) || 'null')
    } catch {
      return null
    }
  }, OVERRIDES_KEY)
  if (storedAfterUndo?.added?.[testDateIso]) {
    fail(`localStorage still retains added entry ${testDateIso} after undo`)
  }

  // Clean up test localStorage key and close modal + menu
  await page.eval((key) => window.localStorage.removeItem(key), OVERRIDES_KEY)
  await page.pressKey('Escape', 'Escape', 27)
  await sleep(150)
  await page.pressKey('Escape', 'Escape', 27)
  await page.waitFor(
    () => !document.querySelector('.flipbookOverlay.is-open'),
    { timeoutMs: 6000, intervalMs: 100, label: 'flipbook close after R3' }
  )
  logPass('R3 verified: PIN 264356 add/undo flow works, persists across reload, and Escape closes only modal')
}

async function testR5ReplayIntroFootsteps(page) {
  logSection('6. R5 — Replay Intro Stride-Synced Footsteps')

  const gearBtn = await findButtonRect(page, { selector: 'button[aria-controls="ramen-sound-mixer"]' })
  await page.clickCenter(gearBtn, 'Settings gear')
  await page.waitFor(
    () => Boolean(document.querySelector('#ramen-sound-mixer')),
    { timeoutMs: 5000, intervalMs: 80, label: 'mixer open' }
  )

  await page.eval(() => window.__RAMEN_FOOTSTEP_SPY__?.clear?.())
  const replayBtn = await findButtonRect(page, {
    selector: '[data-replay-intro="true"]',
    textRegex: 'replay\\s*intro',
  })
  await page.clickCenter(replayBtn, 'Replay Intro')

  // Wait for intro_walk to begin and complete into intro_gaze
  await page.waitFor(
    () => document.querySelector('[data-intro-phase]')?.getAttribute('data-intro-phase') === 'intro_walk',
    { timeoutMs: 45000, intervalMs: 80, label: 'Replay Intro intro_walk start' }
  )
  await page.waitFor(
    () => document.querySelector('[data-intro-phase]')?.getAttribute('data-intro-phase') === 'intro_gaze',
    { timeoutMs: 45000, intervalMs: 80, label: 'Replay Intro intro_walk -> intro_gaze' }
  )

  const footsteps = await page.eval(() => window.__RAMEN_FOOTSTEP_SPY__?.snapshot?.() || [])
  if (footsteps.length < 4 || footsteps.length > 7) {
    fail(`Expected 4..7 stride-synced footsteps during intro_walk, got ${footsteps.length}: ${JSON.stringify(footsteps)}`)
  }
  for (let i = 0; i < footsteps.length; i += 1) {
    if (footsteps[i].headPeak <= 0.001) {
      fail(`Footstep #${i} has leading silence in first 5ms (headPeak=${footsteps[i].headPeak})`)
    }
    if (i > 0) {
      const gapMs = footsteps[i].tMs - footsteps[i - 1].tMs
      if (gapMs < 180) {
        fail(`Footstep #${i} bunched too closely after #${i - 1} (${gapMs.toFixed(1)}ms)`)
      }
    }
  }
  logPass(
    `R5 verified: ${footsteps.length} zero-lag footsteps dispatched during intro_walk (${JSON.stringify(
      footsteps.map((f) => ({ dur: f.duration, headPeak: f.headPeak }))
    )})`
  )

  const skipBtn = await findButtonRect(page, { textRegex: 'skip\\s*intro' })
  if (skipBtn) {
    await page.clickCenter(skipBtn, 'Skip Intro after R5')
    await page.waitFor(
      () => document.querySelector('[data-intro-phase]')?.getAttribute('data-intro-phase') === 'shelf_ready',
      { timeoutMs: 10000, intervalMs: 80, label: 'shelf_ready after R5' }
    )
  }
}

async function runDesktopSuite(browser, baseUrl) {
  logSection('Desktop Live WebGL Acceptance (1440x900)')
  const page = await browser.newPage({
    width: 1440,
    height: 900,
    mobile: false,
    deviceScaleFactor: 1,
    initScript: FOOTSTEP_SPY_INIT,
  })
  try {
    await page.goto(baseUrl)
    await skipIntroAndEnterShop(page)

    await testR1WallPainting(page)
    await testR4SittingCats(page)
    await testR2MenuPage1Portrait(page)
    await testR3ActivityBowlAndStealthEditor(page, baseUrl)
    await testR5ReplayIntroFootsteps(page)

    if (page.errors.length > 0) {
      fail(`Desktop console/page errors:\n${page.errors.join('\n')}`)
    }
    logPass('Desktop R1-R5 acceptance passed with 0 console/page errors')
  } catch (err) {
    if (page.errors.length > 0) {
      console.error('  [PAGE ERRORS]:\n  ' + page.errors.join('\n  '))
    }
    throw err
  } finally {
    await page.close()
  }
}

async function runMobileSmokeSuite(browser, baseUrl) {
  logSection('7. Mobile Responsive Smoke Check (390x844)')
  const page = await browser.newPage({
    width: 390,
    height: 844,
    mobile: true,
    deviceScaleFactor: 2,
  })
  try {
    await page.goto(baseUrl)
    await skipIntroAndEnterShop(page)

    await openMenuSpread(page, '01 / 05')
    const p1MobileOk = await page.eval(() => {
      const overflow = document.documentElement.scrollWidth > window.innerWidth + 1
      const img = document.querySelector('.flipbook__page--left img[src*="chef-portrait-painting.jpg"]')
      return {
        overflow,
        hasPortrait: Boolean(img && img.complete && img.naturalWidth > 0),
      }
    })
    if (p1MobileOk.overflow || !p1MobileOk.hasPortrait) {
      fail(`Mobile Menu Page 1 check failed: ${JSON.stringify(p1MobileOk)}`)
    }

    await openMenuSpread(page, '02 / 05')
    const p2MobileOk = await page.eval(() => {
      const overflow = document.documentElement.scrollWidth > window.innerWidth + 1
      const scrollEl = document.querySelector('.flipbook__page--left .oshinagaki__contribGraph')
      return {
        overflow,
        hasHScroll: Boolean(scrollEl && scrollEl.scrollWidth > scrollEl.clientWidth),
      }
    })
    if (p2MobileOk.overflow || !p2MobileOk.hasHScroll) {
      fail(`Mobile Menu Page 2 Activity Bowl check failed: ${JSON.stringify(p2MobileOk)}`)
    }
    await page.screenshot('03m-mobile-activity-bowl.png')

    if (page.errors.length > 0) {
      fail(`Mobile console/page errors:\n${page.errors.join('\n')}`)
    }
    logPass('Mobile R2/R3 smoke check passed with 0 overflow and 0 errors')
  } finally {
    await page.close()
  }
}

async function main() {
  if (!liveOnly) {
    await runStaticChecks()
  }
  if (staticOnly) {
    console.log('\nALL STATIC ACCEPTANCE CHECKS PASSED')
    return
  }

  const port = await getFreePort()
  const preview = await startVitePreview(port)
  let browser = null
  try {
    browser = await launchHeadlessChrome()
    await runDesktopSuite(browser, preview.url)
    await runMobileSmokeSuite(browser, preview.url)
    console.log('\nALL R1-R5 ACCEPTANCE CHECKS PASSED')
  } finally {
    if (browser) await browser.close()
    await preview.stop()
  }
}

main().catch((err) => {
  console.error(`\n[FAIL] ${err.stack || err.message}`)
  process.exit(1)
})
