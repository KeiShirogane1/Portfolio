import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const PROJECT_ROOT = path.resolve(__dirname, '..')

const AUDIT_SCRIPT =
  process.env.AUDIT_3D_SCRIPT ||
  'C:\\Users\\VillianInGlasses\\.gemini\\config\\skills\\3d-web-perf-audit\\scripts\\audit-3d-project.mjs'

const CHROME_PATH =
  process.env.CHROME_PATH ||
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

const QA_SHOTS_DIR =
  process.env.QA_SHOTS_DIR ||
  'C:\\Users\\VillianInGlasses\\.gemini\\antigravity\\brain\\6e9a7182-58ac-4413-8e26-327447989cd9\\scratch\\qa_shots'

const EXISTING_GLBS = [
  'artemis-cat.glb',
  'daruma.glb',
  'diana-cat.glb',
  'komainu-agyo.glb',
  'komainu-ungyo.glb',
  'luna-cat.glb',
  'ramen-chef.glb',
  'shiba-ronin.glb',
]

const BEDROOM_GLBS = [
  'bedroom-bed.glb',
  'bedroom-desk.glb',
  'bedroom-chair.glb',
  'bedroom-laptop.glb',
  'bedroom-dresser.glb',
  'bedroom-bookshelf.glb',
  'bedroom-lamp.glb',
  'bedroom-plants.glb',
  'bedroom-mouse.glb',
]

const MAX_GLB_BYTES = 500 * 1024
const MAX_TOTAL_GLB_BYTES = 2 * 1024 * 1024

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

function runCommand(cmd, cmdArgs, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, cmdArgs, {
      cwd: options.cwd || PROJECT_ROOT,
      shell: Boolean(options.shell),
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString()
    })
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString()
    })
    child.on('error', reject)
    child.on('close', (code) => {
      resolve({ code, stdout, stderr })
    })
  })
}

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

async function runStaticChecks() {
  logSection('1. Static Invariants')

  // 1a. audit-3d-project.mjs
  if (!fs.existsSync(AUDIT_SCRIPT)) {
    fail(`Missing audit script at ${AUDIT_SCRIPT}`)
  }
  const auditRes = await runCommand(process.execPath, [AUDIT_SCRIPT, PROJECT_ROOT, '--json'])
  let auditJson = null
  try {
    auditJson = JSON.parse(auditRes.stdout)
  } catch {
    fail(`audit-3d-project.mjs did not return valid JSON:\n${auditRes.stdout}\n${auditRes.stderr}`)
  }

  const high = Number(auditJson?.counts?.HIGH ?? -1)
  const medium = Number(auditJson?.counts?.MEDIUM ?? -1)
  const low = Number(auditJson?.counts?.LOW ?? -1)
  if (auditRes.code !== 0 || high !== 0 || medium !== 0 || low !== 0) {
    fail(
      `audit-3d-project.mjs failed (exit=${auditRes.code}, HIGH=${high}, MEDIUM=${medium}, LOW=${low}):\n${JSON.stringify(
        auditJson.findings || auditJson,
        null,
        2
      )}`
    )
  }
  logPass(`audit-3d-project.mjs passed (0 HIGH, 0 MEDIUM, 0 LOW)`)

  // 1b. 17 GLB count + per-file <= 500KB + total <= 2.0MB
  const modelsDir = path.join(PROJECT_ROOT, 'public', 'models')
  if (!fs.existsSync(modelsDir)) {
    fail(`Missing models directory: ${modelsDir}`)
  }
  const requiredGlbs = [...EXISTING_GLBS, ...BEDROOM_GLBS]
  const foundGlbs = fs
    .readdirSync(modelsDir)
    .filter((f) => f.toLowerCase().endsWith('.glb'))
    .sort()

  for (const file of requiredGlbs) {
    if (!foundGlbs.includes(file)) {
      fail(`Missing required GLB in public/models/: ${file}`)
    }
  }
  if (foundGlbs.length !== 17) {
    fail(`Expected exactly 17 GLBs in public/models/, found ${foundGlbs.length}: ${foundGlbs.join(', ')}`)
  }

  let totalBytes = 0
  for (const file of foundGlbs) {
    const size = fs.statSync(path.join(modelsDir, file)).size
    if (size <= 0) {
      fail(`Empty GLB file: ${file}`)
    }
    if (size > MAX_GLB_BYTES) {
      fail(`${file} exceeds 500 KB budget (${(size / 1024).toFixed(1)} KB)`)
    }
    totalBytes += size
  }
  if (totalBytes > MAX_TOTAL_GLB_BYTES) {
    fail(`Total GLB size exceeds 2.0 MB budget (${(totalBytes / (1024 * 1024)).toFixed(2)} MB)`)
  }
  logPass(
    `All 17 GLBs present, each <= 500 KB, total ${(totalBytes / (1024 * 1024)).toFixed(2)} MB <= 2.00 MB`
  )

  // 1c. CREDITS.md credits all 9 bedroom-*.glb files
  const creditsPath = path.join(PROJECT_ROOT, 'CREDITS.md')
  if (!fs.existsSync(creditsPath)) {
    fail(`Missing CREDITS.md`)
  }
  const creditsText = fs.readFileSync(creditsPath, 'utf8')
  for (const file of BEDROOM_GLBS) {
    if (!creditsText.includes(file)) {
      fail(`CREDITS.md is missing attribution for ${file}`)
    }
  }
  logPass(`CREDITS.md attributes all 9 bedroom-*.glb assets`)

  // 1c2. Verify Bedroom_PcTower & pcTowerPos are completely removed from bedroom source files
  const pcTowerCheckTargets = [
    path.join(PROJECT_ROOT, 'src', 'ramen', 'constants.js'),
    path.join(PROJECT_ROOT, 'src', 'ramen', 'viewConeCuller.js'),
    path.join(PROJECT_ROOT, 'src', 'ramen', 'components', 'DarkRainyBedroom.jsx'),
  ]
  for (const filePath of pcTowerCheckTargets) {
    const content = fs.readFileSync(filePath, 'utf8')
    if (/\bBedroom_PcTower\b/.test(content) || /\bpcTowerPos\b/.test(content)) {
      fail(`Forbidden PC tower reference found in ${path.relative(PROJECT_ROOT, filePath)}`)
    }
  }
  logPass('Bedroom_PcTower & pcTowerPos absent from constants.js, viewConeCuller.js, and DarkRainyBedroom.jsx')

  // 1d. Zero backdrop-filter in ramen.css & oshinagaki.css
  const cssTargets = [
    path.join(PROJECT_ROOT, 'src', 'styles', 'ramen.css'),
    path.join(PROJECT_ROOT, 'src', 'styles', 'oshinagaki.css'),
  ]
  for (const cssPath of cssTargets) {
    const raw = fs.readFileSync(cssPath, 'utf8')
    const stripped = stripCssComments(raw)
    if (/(?:-webkit-)?backdrop-filter\s*:/i.test(stripped)) {
      fail(`Found forbidden backdrop-filter declaration in ${path.relative(PROJECT_ROOT, cssPath)}`)
    }
  }
  logPass(`Zero backdrop-filter / -webkit-backdrop-filter in ramen.css & oshinagaki.css`)

    // 1d2. Verify INTRO_TIMINGS total duration is smoothly within 12s..15s
  const constantsText = fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'ramen', 'constants.js'), 'utf8')
  const timingBlock = constantsText.match(/export\s+const\s+INTRO_TIMINGS\s*=\s*\{([\s\S]*?)\}/)
  if (!timingBlock) fail('Missing INTRO_TIMINGS in src/ramen/constants.js')
  const timingNums = [...timingBlock[1].matchAll(/:\s*([\d.]+)/g)].map((m) => Number(m[1]))
  const totalIntroSec = timingNums.reduce((a, b) => a + b, 0)
  if (totalIntroSec < 12 || totalIntroSec > 15) {
    fail(`INTRO_TIMINGS total duration ${totalIntroSec.toFixed(2)}s outside 12s..15s target`)
  }
  logPass(`INTRO_TIMINGS total duration = ${totalIntroSec.toFixed(2)}s (within 12s..15s)`)

  // 1e. Production build
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm'
  const buildRes = await runCommand(npmCmd, ['run', 'build'], { shell: process.platform === 'win32' })
  if (buildRes.code !== 0) {
    fail(`npm run build failed (exit=${buildRes.code}):\n${buildRes.stdout}\n${buildRes.stderr}`)
  }
  if (!fs.existsSync(path.join(PROJECT_ROOT, 'dist', 'index.html'))) {
    fail(`dist/index.html missing after build`)
  }
  logPass(`npm run build succeeded (exit 0)`)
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
      // Server still starting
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

  async newPage({ width, height, mobile = false, deviceScaleFactor = 1 }) {
    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true })
    const page = new CdpPage(this, targetId, sessionId)
    await page.init({ width, height, mobile, deviceScaleFactor })
    return page
  }

  async close() {
    try {
      await this.send('Browser.close')
    } catch {
      // Ignore if already closed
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

  async init({ width, height, mobile, deviceScaleFactor }) {
    await this.send('Page.enable')
    await this.send('Runtime.enable')
    await this.send('Log.enable')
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
              /\/api\/contributions(?:\?|$)/.test(url))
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

  async clickCenter(box, label = 'element') {
    if (!box) fail(`Cannot click missing ${label}`)
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x,
      y,
    })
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
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: x0,
      y: y0,
    })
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

  async holdKey(key, code, keyCode, durationMs) {
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key,
      code,
      windowsVirtualKeyCode: keyCode,
      nativeVirtualKeyCode: keyCode,
    })
    await sleep(durationMs)
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key,
      code,
      windowsVirtualKeyCode: keyCode,
      nativeVirtualKeyCode: keyCode,
    })
  }

  async screenshot(filename) {
    let targetDir = QA_SHOTS_DIR
    try {
      fs.mkdirSync(targetDir, { recursive: true })
    } catch (err) {
      if (err && (err.code === 'EPERM' || err.code === 'EACCES') && !process.env.QA_SHOTS_DIR) {
        targetDir = path.join(os.tmpdir(), 'ramen-qa-shots')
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
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ramen-qa-chrome-'))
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
    for (const el of document.querySelectorAll('.ramenHUD, .ramenHUD *, .flipbookOverlay, .flipbookOverlay *, .ramenIntro, .ramenIntro *')) {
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
  try {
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
  } catch (err) {
    const diag = await page
      .eval(() => ({
        pct: document.querySelector('.ramenLoader__pct')?.textContent,
        stage: document.querySelector('.ramenLoader__stage')?.textContent,
        alert: document.querySelector('[role="alert"]')?.innerText,
      }))
      .catch(() => null)
    fail(`${err.message}; diag=${JSON.stringify(diag)}; errors=${JSON.stringify(page.errors)}`)
  }
}

async function getPerfDebug(page) {
  return page.eval(() => window.__RAMEN_PERF_DEBUG__ || null)
}

async function sampleFrameStats(page, windowMs = 1500) {
  return page.eval(
    (ms) =>
      new Promise((resolve) => {
        const deltas = []
        let prev = performance.now()
        const tEnd = prev + ms
        const step = (now) => {
          deltas.push(now - prev)
          prev = now
          if (now < tEnd && deltas.length < 180) {
            requestAnimationFrame(step)
          } else {
            const sorted = [...deltas].sort((a, b) => a - b)
            const avg = deltas.reduce((a, b) => a + b, 0) / Math.max(1, deltas.length)
            const p50 = sorted[Math.floor(sorted.length * 0.5)] || 0
            const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] || 0
            resolve({
              frames: deltas.length,
              fps: Number((1000 / Math.max(1, avg)).toFixed(1)),
              p50Ms: Number(p50.toFixed(1)),
              p95Ms: Number(p95.toFixed(1)),
            })
          }
        }
        requestAnimationFrame(step)
      }),
    windowMs
  )
}

async function runDesktopSuite(browser, baseUrl) {
  logSection('2. Desktop Live WebGL QA (1440x900)')
  const page = await browser.newPage({ width: 1440, height: 900, mobile: false, deviceScaleFactor: 1 })

  try {
    await page.goto(baseUrl)
    await waitForLoaderDone(page)
    logPass('Desktop loader reached 100% and dismissed')

    // Confirm WebGL canvas is mounted
    const hasCanvas = await page.eval(() => {
      const c = document.querySelector('.ramen__canvasWrap canvas')
      return Boolean(c && c.width > 0 && c.height > 0)
    })
    if (!hasCanvas) fail('WebGL canvas not mounted or zero-sized on desktop')

    // Observe intro start (Skip Intro button visible)
    await page.waitFor(
      () => {
        for (const btn of document.querySelectorAll('button')) {
          if (/skip\s*intro/i.test(btn.textContent || '')) return true
        }
        return Boolean(document.querySelector('[data-skip-intro="true"]'))
      },
      { timeoutMs: 10000, intervalMs: 80, label: 'Skip Intro visibility during opening cinematic' }
    )

    // Measure live WebGL frame rate (SwiftShader CPU vs GPU), discarding 1st warmup frame
    const measuredFps = await page.eval(
      () =>
        new Promise((resolve) => {
          let t0 = 0
          let frames = 0
          const tick = () => {
            if (frames === 0) {
              t0 = performance.now()
            }
            frames += 1
            if (frames >= 6) {
              const dtMs = Math.max(16, performance.now() - t0)
              resolve(((frames - 1) * 1000) / dtMs)
            } else {
              requestAnimationFrame(tick)
            }
          }
          requestAnimationFrame(tick)
        })
    )
    const simScale = Math.max(1, 1 / Math.max(0.02, Math.min(1, measuredFps * 0.05)))
    logPass(`Live WebGL rate ~${measuredFps.toFixed(1)} FPS (simScale=${simScale.toFixed(1)}x)`)

    // Capture 01-intro-laptop.png during Beat 2 (intro_seated: admiring glowing Windows 11 laptop)
    await page.waitFor(
      () => document.querySelector('[data-intro-phase]')?.getAttribute('data-intro-phase') === 'intro_seated',
      { timeoutMs: Math.max(40000, Math.round(10000 * simScale)), intervalMs: 50, label: 'Beat 2 intro_seated (open laptop)' }
    )
    const introSeatedPerf = await getPerfDebug(page)
    if (!introSeatedPerf || typeof introSeatedPerf.activeLights !== 'number') {
      fail(`window.__RAMEN_PERF_DEBUG__ missing or invalid during intro_seated: ${JSON.stringify(introSeatedPerf)}`)
    }
    if (introSeatedPerf.activeLights > 6) {
      fail(`Exceeded <=6 active lights during intro_seated: ${JSON.stringify(introSeatedPerf)}`)
    }
    const pcTowerAtIntro = await page.eval(() => window.__RAMEN_SCENE_PROBE__?.hasObject('Bedroom_PcTower') ?? null)
    if (pcTowerAtIntro !== false) {
      fail(`Expected Bedroom_PcTower absent from runtime scene during intro_seated, got ${pcTowerAtIntro}`)
    }
    const introSeatedStats = await sampleFrameStats(page, 1200)
    await page.screenshot('01-intro-laptop.png')
    logPass(`Captured 01-intro-laptop.png (Beat 2 open laptop), perf=${JSON.stringify(introSeatedPerf)}, pacing=${JSON.stringify(introSeatedStats)}`)

    // Capture 01b-intro-lid-closed.png near end of Beat 3 (intro_lid_close)
    await page.waitFor(
      () => document.querySelector('[data-intro-phase]')?.getAttribute('data-intro-phase') === 'intro_lid_close',
      { timeoutMs: Math.max(45000, Math.round(12000 * simScale)), intervalMs: 60, label: 'Beat 3 intro_lid_close' }
    )
    await sleep(Math.min(10000, Math.round(1350 * simScale)))
    await page.screenshot('01b-intro-lid-closed.png')
    logPass('Captured 01b-intro-lid-closed.png (Beat 3 laptop lid closing/closed)')

    // Capture 02-intro-walk.png during Beat 4 (intro_walk: standing & walking toward human-scale bookshelf + left door)
    await page.waitFor(
      () => document.querySelector('[data-intro-phase]')?.getAttribute('data-intro-phase') === 'intro_walk',
      { timeoutMs: Math.max(40000, Math.round(10000 * simScale)), intervalMs: 60, label: 'Beat 4 intro_walk' }
    )
    await sleep(Math.min(12000, Math.round(1400 * simScale)))
    const walkPerf = await getPerfDebug(page)
    if (!walkPerf || typeof walkPerf.drawCalls !== 'number' || typeof walkPerf.culledCount !== 'number') {
      fail(`window.__RAMEN_PERF_DEBUG__ missing or invalid during intro_walk: ${JSON.stringify(walkPerf)}`)
    }
    if (walkPerf.activeLights > 6) {
      fail(`Exceeded <=6 active lights during intro_walk: ${JSON.stringify(walkPerf)}`)
    }
    if (walkPerf.culledCount <= 0) {
      fail(`Expected culledCount > 0 during intro_walk (full-scale shop culled): ${JSON.stringify(walkPerf)}`)
    }
    const walkStats = await sampleFrameStats(page, 550)
    await page.screenshot('02-intro-walk.png')
    logPass(`Captured 02-intro-walk.png (Beat 4 walk), perf=${JSON.stringify(walkPerf)}, pacing=${JSON.stringify(walkStats)}`)

    // Capture 02b-intro-gaze.png during Beat 5 (intro_gaze: standing eye-level facing bookshelf & toy ramen diorama)
    await page.waitFor(
      () => document.querySelector('[data-intro-phase]')?.getAttribute('data-intro-phase') === 'intro_gaze',
      { timeoutMs: Math.max(60000, Math.round(14000 * simScale)), intervalMs: 60, label: 'Beat 5 intro_gaze' }
    )
    await sleep(Math.min(10000, Math.round(700 * simScale)))
    const gazePerf = await getPerfDebug(page)
    if (!gazePerf || typeof gazePerf.drawCalls !== 'number' || typeof gazePerf.culledCount !== 'number') {
      fail(`window.__RAMEN_PERF_DEBUG__ missing or invalid during intro_gaze: ${JSON.stringify(gazePerf)}`)
    }
    if (gazePerf.activeLights > 6) {
      fail(`Exceeded <=6 active lights during intro_gaze: ${JSON.stringify(gazePerf)}`)
    }
    if (gazePerf.culledCount <= 0) {
      fail(`Expected culledCount > 0 during intro_gaze (full-scale shop culled): ${JSON.stringify(gazePerf)}`)
    }
    const gazeStats = await sampleFrameStats(page, 550)
    await page.screenshot('02b-intro-gaze.png')
    logPass(`Captured 02b-intro-gaze.png (Beat 5 gaze), perf=${JSON.stringify(gazePerf)}, pacing=${JSON.stringify(gazeStats)}`)

    // Start continuous rAF delta listener across Beat 5->6 eye-close swap -> shelf_ready (no screenshot interference)
    await page.eval(() => {
      const deltas = []
      let prev = performance.now()
      let active = true
      window.__ramenSwapMonitor = {
        stop() {
          active = false
          const sorted = [...deltas].sort((a, b) => a - b)
          const avg = deltas.reduce((a, b) => a + b, 0) / Math.max(1, deltas.length)
          const p50 = sorted[Math.floor(sorted.length * 0.5)] || 0
          const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] || 0
          const maxDelta = sorted[sorted.length - 1] || 0
          return {
            frames: deltas.length,
            fps: Number((1000 / Math.max(1, avg)).toFixed(1)),
            p50Ms: Number(p50.toFixed(1)),
            p95Ms: Number(p95.toFixed(1)),
            maxDeltaMs: Number(maxDelta.toFixed(1)),
          }
        },
      }
      const tick = (now) => {
        if (!active) return
        deltas.push(now - prev)
        prev = now
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })

    // Wait deterministically for Beat 6 intro_shrink -> shelf_ready
    await page.waitFor(
      () => {
        const phase = document.querySelector('[data-intro-phase]')?.getAttribute('data-intro-phase')
        if (phase !== 'shelf_ready') return false
        for (const btn of document.querySelectorAll('button')) {
          if (/skip\s*intro/i.test(btn.textContent || '')) return false
        }
        for (const btn of document.querySelectorAll('button')) {
          if (/enter\s*shop/i.test(btn.textContent || '')) return true
        }
        return false
      },
      { timeoutMs: Math.max(90000, Math.round(16000 * simScale)), intervalMs: 150, label: 'Beat 6 intro_shrink -> shelf_ready' }
    )
    const swapStats = await page.eval(() => window.__ramenSwapMonitor?.stop?.() || null)
    await sleep(600)
    await assertNoBackdropFilter(page, 'desktop shelf_ready')
    await page.screenshot('03-shelf-landing.png')
    logPass(`Intro completed cleanly into shelf_ready & captured 03-shelf-landing.png (swapPacing=${JSON.stringify(swapStats)})`)

    const shelfPerf = await getPerfDebug(page)
    if (!shelfPerf || typeof shelfPerf.drawCalls !== 'number' || typeof shelfPerf.totalZones !== 'number') {
      fail(`window.__RAMEN_PERF_DEBUG__ missing or invalid at shelf: ${JSON.stringify(shelfPerf)}`)
    }
    if (shelfPerf.activeLights > 6) {
      fail(`Exceeded <=6 active lights at shelf: ${JSON.stringify(shelfPerf)}`)
    }
    if (shelfPerf.drawCalls > 125) {
      fail(`shelf_ready drawCalls=${shelfPerf.drawCalls} exceeds hard gate <= 125 (target <= 120)`)
    }
    if (walkPerf.drawCalls >= shelfPerf.drawCalls || gazePerf.drawCalls >= shelfPerf.drawCalls) {
      fail(
        `Expected intro walk/gaze drawCalls < shelfPerf.drawCalls (no full-scale shop draw-call spike): walk=${walkPerf.drawCalls}, gaze=${gazePerf.drawCalls}, shelf=${shelfPerf.drawCalls}`
      )
    }
    const shelfStats = await sampleFrameStats(page, 1200)
    logPass(`Shelf telemetry (drawCalls=${shelfPerf.drawCalls}, target <= 120, gate <= 125): ${JSON.stringify(shelfPerf)}, pacing=${JSON.stringify(shelfStats)}`)

    if (process.env.USE_GPU === '1') {
      const baselineGpuP95 = Math.max(introSeatedStats.p95Ms, shelfStats.p95Ms, 18)
      const smoothGpuCeilingMs = Math.min(85, Math.max(50, Number((baselineGpuP95 * 2.2).toFixed(1))))
      if (walkStats.p95Ms > smoothGpuCeilingMs) {
        fail(
          `GPU frame-pacing stall during intro_walk (p95Ms=${walkStats.p95Ms} > ${smoothGpuCeilingMs}ms, baseline=${baselineGpuP95}ms): ${JSON.stringify(
            walkStats
          )}`
        )
      }
      if (gazeStats.p95Ms > smoothGpuCeilingMs) {
        fail(
          `GPU frame-pacing stall during intro_gaze (p95Ms=${gazeStats.p95Ms} > ${smoothGpuCeilingMs}ms, baseline=${baselineGpuP95}ms): ${JSON.stringify(
            gazeStats
          )}`
        )
      }
      if (swapStats && swapStats.frames >= 5 && swapStats.p95Ms > smoothGpuCeilingMs) {
        fail(
          `GPU frame-pacing stall during Beat 6 eye-close swap (p95Ms=${swapStats.p95Ms} > ${smoothGpuCeilingMs}ms, baseline=${baselineGpuP95}ms): ${JSON.stringify(
            swapStats
          )}`
        )
      }
      if (swapStats && swapStats.frames >= 5 && swapStats.maxDeltaMs > 250) {
        fail(
          `GPU single-frame stall during Beat 6 eye-close swap (maxDeltaMs=${swapStats.maxDeltaMs} > 250ms): ${JSON.stringify(
            swapStats
          )}`
        )
      }
      logPass(
        `GPU frame pacing smooth across intro_walk/intro_gaze/eye-close swap (ceiling=${smoothGpuCeilingMs}ms, walk=${walkStats.p95Ms}ms, gaze=${gazeStats.p95Ms}ms, swap=${swapStats?.p95Ms ?? 'n/a'}ms, maxDelta=${swapStats?.maxDeltaMs ?? 'n/a'}ms)`
      )
    }

    // Enter Shop -> Seated Counter
    const enterBtn = await findButtonRect(page, { textRegex: '^\\s*enter\\s*shop\\s*$' })
    await page.clickCenter(enterBtn, 'Enter Shop button')

    await page.waitFor(
      () =>
        Boolean(document.querySelector('.ramenHUD__backBtn')) &&
        Boolean(document.querySelector('.ramenHUD__readMenuBtn')) &&
        Boolean(document.querySelector('.ramenHUD__menuPrompt')),
      { timeoutMs: Math.max(45000, Math.round(6000 * simScale)), intervalMs: 200, label: 'seated counter transition' }
    )
    await sleep(Math.min(18000, Math.round(1200 * simScale)))

    // Assert all 6 Image-1 HUD elements are visible
    const hudAudit = await page.eval(() => {
      const checkVis = (sel, textRe) => {
        let el = sel ? document.querySelector(sel) : null
        if (!el && textRe) {
          const re = new RegExp(textRe, 'i')
          el = [...document.querySelectorAll('button, div, span')].find((n) => re.test(n.textContent || '')) || null
        }
        if (!el) return { ok: false, reason: 'missing' }
        const s = window.getComputedStyle(el)
        const r = el.getBoundingClientRect()
        return {
          ok: s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0.2 && r.width > 0 && r.height > 0,
          text: (el.textContent || '').trim().slice(0, 80),
        }
      }
      return {
        plaque: checkVis('.ramenHUD__plaque'),
        topRight: checkVis('.ramenHUD__topRight'),
        menuPrompt: checkVis('.ramenHUD__menuPrompt'),
        backBtn: checkVis('.ramenHUD__backBtn', 'back\\s*to\\s*shelf'),
        readMenuBtn: checkVis('.ramenHUD__readMenuBtn', 'read\\s*menu'),
        controlsPill: checkVis('.ramenHUD__controlsPill', 'look\\s*around'),
      }
    })
    for (const [key, res] of Object.entries(hudAudit)) {
      if (!res?.ok) {
        fail(`Image-1 HUD element "${key}" not visible: ${JSON.stringify(res)}`)
      }
    }
    if (
      !hudAudit.plaque.text.toUpperCase().includes('SHIROGANE RAMEN') ||
      !hudAudit.plaque.text.includes('白銀ラーメン')
    ) {
      fail(`Plaque missing expected English/Japanese title: "${hudAudit.plaque.text}"`)
    }
    await assertNoBackdropFilter(page, 'desktop seated HUD')
    await page.screenshot('04-seated-hud.png')
    logPass('All 6 Image-1 HUD elements verified & captured 04-seated-hud.png')

    const seatedPerf = await getPerfDebug(page)
    if (!seatedPerf || seatedPerf.culledCount <= 0) {
      fail(`Expected culledCount > 0 at seated counter, got ${JSON.stringify(seatedPerf)}`)
    }
    if (seatedPerf.activeLights > 6) {
      fail(`Exceeded <=6 active lights at seated counter: ${JSON.stringify(seatedPerf)}`)
    }
    const seatedStats = await sampleFrameStats(page, 1200)
    logPass(`Seated telemetry (culling active): ${JSON.stringify(seatedPerf)}, pacing=${JSON.stringify(seatedStats)}`)

    // Look right toward red noren curtains / dark rainy bedroom using 'D' key (14 taps * 0.14 rad = full -105 deg clamp)
    for (let i = 0; i < 14; i++) {
      await page.pressKey('d', 'KeyD', 68)
      await sleep(70)
    }
    await sleep(Math.min(18000, Math.round(1200 * simScale)))
    await page.screenshot('05-bedroom-lookout.png')
    logPass('Looked right into dark rainy bedroom & captured 05-bedroom-lookout.png')

    const lookoutPerf = await getPerfDebug(page)
    if (!lookoutPerf || lookoutPerf.culledCount <= 0) {
      fail(`Expected culledCount > 0 when looking out toward bedroom, got ${JSON.stringify(lookoutPerf)}`)
    }
    if (lookoutPerf.activeLights > 6) {
      fail(`Exceeded <=6 active lights during bedroom lookout: ${JSON.stringify(lookoutPerf)}`)
    }
    const pcTowerAtLookout = await page.eval(() => window.__RAMEN_SCENE_PROBE__?.hasObject('Bedroom_PcTower') ?? null)
    if (pcTowerAtLookout !== false) {
      fail(`Expected Bedroom_PcTower absent from runtime scene during lookout, got ${pcTowerAtLookout}`)
    }
    const lookoutStats = await sampleFrameStats(page, 1200)
    logPass(`Lookout telemetry (culling active): ${JSON.stringify(lookoutPerf)}, pacing=${JSON.stringify(lookoutStats)}`)

    // Assert measurable draw-call reduction (>= 20% per SPEC.md § 5) across views with active culling
    const maxDraw = Math.max(shelfPerf.drawCalls, seatedPerf.drawCalls, lookoutPerf.drawCalls)
    const minDraw = Math.min(shelfPerf.drawCalls, seatedPerf.drawCalls, lookoutPerf.drawCalls)
    const reductionPct = maxDraw > 0 ? ((maxDraw - minDraw) / maxDraw) * 100 : 0
    if (seatedPerf.culledCount <= 0 || lookoutPerf.culledCount <= 0 || reductionPct < 20) {
      fail(
        `Insufficient culling telemetry reduction (${reductionPct.toFixed(1)}% < 20%): shelf=${JSON.stringify(
          shelfPerf
        )}, seated=${JSON.stringify(seatedPerf)}, lookout=${JSON.stringify(lookoutPerf)}`
      )
    }
    logPass(`Measurable draw-call reduction confirmed (${reductionPct.toFixed(1)}% >= 20% across views)`)

    // Turn back left to face counter
    for (let i = 0; i < 14; i++) {
      await page.pressKey('a', 'KeyA', 65)
      await sleep(70)
    }
    await sleep(Math.min(18000, Math.round(1200 * simScale)))

    // Press [E] to open Oshinagaki 5-spread flipbook
    await page.pressKey('e', 'KeyE', 69)
    await page.waitFor(
      () => {
        const overlay = document.querySelector('.flipbookOverlay')
        if (!overlay) return false
        const s = window.getComputedStyle(overlay)
        return s.visibility !== 'hidden' && Number(s.opacity) > 0.9 && Boolean(document.querySelector('.flipbook'))
      },
      { timeoutMs: Math.max(20000, Math.round(5000 * simScale)), intervalMs: 120, label: 'menu open via [E] key' }
    )
    await sleep(500)
    await assertNoBackdropFilter(page, 'menu open')
    await page.screenshot('06-menu-open.png')
    logPass('Opened 5-spread Oshinagaki menu via [E] & captured 06-menu-open.png')

    // Close menu via [E] and wait for full menuPhase === 'closed' (seated HUD buttons remounted)
    await page.pressKey('e', 'KeyE', 69)
    await page.waitFor(
      () => {
        const overlay = document.querySelector('.flipbookOverlay')
        const overlayHidden =
          !overlay ||
          window.getComputedStyle(overlay).visibility === 'hidden' ||
          window.getComputedStyle(overlay).display === 'none' ||
          Number(window.getComputedStyle(overlay).opacity) < 0.05
        return overlayHidden && Boolean(document.querySelector('.ramenHUD__readMenuBtn'))
      },
      { timeoutMs: Math.max(20000, Math.round(5000 * simScale)), intervalMs: 120, label: 'menu close via [E] key' }
    )
    await sleep(400)

    // Exercise interactive shop counter & wall objects (Bowl, Companion, Daruma, all 5 Kifuda plaques)
    const aimAndProject = async (worldPos, { pitchUp = false, yawDir = null, maxTaps = 14 } = {}) => {
      if (pitchUp) {
        await page.drag(720, 300, 720, 480, 8)
        await sleep(Math.min(2500, Math.round(350 * simScale)))
      }
      for (let tap = 0; tap <= maxTaps; tap += 1) {
        const pt = await page.eval(
          ([wx, wy, wz]) => window.__RAMEN_SCENE_PROBE__?.projectWorldPoint(wx, wy, wz) || null,
          worldPos
        )
        if (pt && pt.inView && Math.abs(pt.ndcX) <= 0.80 && Math.abs(pt.ndcY) <= 0.80) {
          return pt
        }
        if (tap === maxTaps || !yawDir) break
        if (yawDir === 'left') {
          await page.pressKey('a', 'KeyA', 65)
        } else {
          await page.pressKey('d', 'KeyD', 68)
        }
        await sleep(Math.min(1800, Math.round(160 * simScale)))
      }
      return page.eval(
        ([wx, wy, wz]) => window.__RAMEN_SCENE_PROBE__?.projectWorldPoint(wx, wy, wz) || null,
        worldPos
      )
    }

    // 1. Ramen Bowl click -> inspect toast
    const bowlPt = await aimAndProject([0.12, 0.91, -2.36], { yawDir: 'left', maxTaps: 4 })
    if (!bowlPt?.inView) fail(`Ramen Bowl not in view for click check: ${JSON.stringify(bowlPt)}`)
    await page.clickCenter({ x: bowlPt.x - 4, y: bowlPt.y - 4, width: 8, height: 8 }, 'Ramen Bowl')
    const bowlToast = await page.waitFor(
      () => {
        const t = document.querySelector('[data-inspect-toast="true"]')
        return t ? (t.textContent || '').trim() : null
      },
      { timeoutMs: 5000, intervalMs: 60, label: 'Ramen Bowl inspect tooltip' }
    )
    if (!/ramen|broth|bowl/i.test(bowlToast)) {
      fail(`Unexpected Ramen Bowl tooltip text: "${bowlToast}"`)
    }
    logPass(`Verified Ramen Bowl click & tooltip: "${bowlToast}"`)

    // 2. Companion petting (ArtemisCat on counter deck) -> inspect toast
    const artemisPt = await aimAndProject([1.03, 0.98, -1.59], { yawDir: 'right', maxTaps: 8 })
    if (!artemisPt?.inView) fail(`ArtemisCat not in view for click check: ${JSON.stringify(artemisPt)}`)
    await page.clickCenter({ x: artemisPt.x - 4, y: artemisPt.y - 4, width: 8, height: 8 }, 'ArtemisCat companion')
    const companionToast = await page.waitFor(
      () => {
        const t = document.querySelector('[data-inspect-toast="true"]')
        const txt = t ? (t.textContent || '').trim() : ''
        return /artemis|cat|purr|watch/i.test(txt) ? txt : null
      },
      { timeoutMs: 5000, intervalMs: 60, label: 'Companion petting tooltip' }
    )
    logPass(`Verified Companion petting click & tooltip: "${companionToast}"`)

    // 3. Daruma Doll click -> eye painting tooltip
    const darumaPt = await aimAndProject([-0.91, 0.472, -5.33], { yawDir: 'left', maxTaps: 16 })
    if (!darumaPt?.inView) fail(`Daruma Doll not in view for click check: ${JSON.stringify(darumaPt)}`)
    await page.clickCenter({ x: darumaPt.x - 4, y: darumaPt.y - 4, width: 8, height: 8 }, 'Daruma Doll')
    const darumaToast = await page.waitFor(
      () => {
        const t = document.querySelector('[data-inspect-toast="true"]')
        const txt = t ? (t.textContent || '').trim() : ''
        return /daruma|eye|wish/i.test(txt) ? txt : null
      },
      { timeoutMs: 5000, intervalMs: 60, label: 'Daruma eye painting tooltip' }
    )
    logPass(`Verified Daruma Doll click & eye painting tooltip: "${darumaToast}"`)

    // 4. All 5 Kifuda wooden menu plaques -> direct section jump
    const kifudaSpecs = [
      { label: 'About', pos: [0.24, 1.78, -1.58], yawDir: 'right', expectedCounter: '01 / 05' },
      { label: 'Activity Bowl', pos: [0.24, 1.78, -1.98], yawDir: 'right', expectedCounter: '02 / 05' },
      { label: 'QwerNFC', pos: [0.24, 1.78, -2.96], yawDir: 'left', expectedCounter: '03 / 05' },
      { label: 'Skills', pos: [0.24, 1.78, -3.36], yawDir: 'left', expectedCounter: '02 / 05', checkSkills: true },
      { label: 'Contact', pos: [0.24, 1.78, -3.76], yawDir: 'left', expectedCounter: '05 / 05' },
    ]
    for (const kif of kifudaSpecs) {
      const kPt = await aimAndProject(kif.pos, { pitchUp: true, yawDir: kif.yawDir, maxTaps: 16 })
      if (!kPt?.inView) fail(`Kifuda "${kif.label}" not in view for click check: ${JSON.stringify(kPt)}`)
      await page.clickCenter({ x: kPt.x - 4, y: kPt.y - 4, width: 8, height: 8 }, `Kifuda ${kif.label}`)
      await page.waitFor(
        () => {
          const overlay = document.querySelector('.flipbookOverlay')
          return Boolean(overlay && overlay.classList.contains('is-open'))
        },
        { timeoutMs: Math.max(15000, Math.round(4500 * simScale)), intervalMs: 100, label: `Kifuda ${kif.label} open` }
      )
      const counter = await page.eval(
        () => (document.querySelector('.flipbookControls__counter')?.textContent || '').trim()
      )
      if (counter !== kif.expectedCounter) {
        fail(`Kifuda "${kif.label}" opened spread "${counter}", expected "${kif.expectedCounter}"`)
      }
      if (kif.checkSkills) {
        const hasSkills = await page.eval(() => Boolean(document.querySelector('[data-section="skills"], .oshinagaki__skillsGrid')))
        if (!hasSkills) fail('Kifuda "Skills" did not render .oshinagaki__skillsGrid')
      }
      await page.pressKey('Escape', 'Escape', 27)
      await page.waitFor(
        () => {
          const overlay = document.querySelector('.flipbookOverlay')
          return !overlay || (!overlay.classList.contains('is-open') && !overlay.classList.contains('is-transitioning'))
        },
        { timeoutMs: Math.max(15000, Math.round(4500 * simScale)), intervalMs: 100, label: `Kifuda ${kif.label} close` }
      )
      await sleep(200)
    }
    logPass('Verified all 5 Kifuda plaque section jumps (About, Activity Bowl, QwerNFC, Skills, Contact)')

    // Open unified Sound/EQ/Settings popover
    const gearBtn = await findButtonRect(page, { selector: 'button[aria-controls="ramen-sound-mixer"]' })
    await page.clickCenter(gearBtn, 'Settings gear button')
    await page.waitFor(
      () => Boolean(document.querySelector('#ramen-sound-mixer')),
      { timeoutMs: 8000, intervalMs: 100, label: '#ramen-sound-mixer popover' }
    )
    await sleep(250)
    await assertNoBackdropFilter(page, 'mixer popover open')
    await page.screenshot('07-mixer-open.png')
    logPass('Opened unified settings/mixer popover & captured 07-mixer-open.png')

    // Verify 5 channel sliders + sound toggle + radio controls + Replay Intro
    const mixerCheck = await page.eval(() => {
      const mixer = document.querySelector('#ramen-sound-mixer')
      if (!mixer) return { ok: false, reason: 'missing mixer' }
      const sliders = mixer.querySelectorAll('.ramenHUD__slider')
      const soundBtn = document.querySelector('[data-sound-toggle="true"]')
      const radioPlay = document.querySelector('[data-radio-toggle="true"]')
      const replayBtn =
        mixer.querySelector('[data-replay-intro="true"]') ||
        [...mixer.querySelectorAll('button')].find((b) => /replay\s*intro/i.test(b.textContent || ''))
      return {
        ok: sliders.length === 5 && Boolean(soundBtn) && Boolean(radioPlay) && Boolean(replayBtn),
        sliderCount: sliders.length,
        hasSoundBtn: Boolean(soundBtn),
        hasRadioPlay: Boolean(radioPlay),
        hasReplayBtn: Boolean(replayBtn),
      }
    })
    if (!mixerCheck.ok) {
      fail(`Mixer controls check failed: ${JSON.stringify(mixerCheck)}`)
    }

    // Exercise internal Mute toggle inside #ramen-sound-mixer (without closing popover)
    const mixerMuteRect = await findButtonRect(page, { selector: '#ramen-sound-mixer .ramenHUD__mixerMute' })
    await page.clickCenter(mixerMuteRect, 'Mixer Mute toggle')
    await sleep(150)
    await page.clickCenter(mixerMuteRect, 'Mixer Unmute toggle')
    await sleep(150)

    // Exercise Radio Prev / Play-Pause / Next inside #ramen-sound-mixer
    const initialTrack = await page.eval(
      () => document.querySelector('#ramen-sound-mixer .ramenHUD__radioTitle')?.textContent || ''
    )
    const prevBtnRect = await findButtonRect(page, { selector: '#ramen-sound-mixer button[aria-label*="Previous" i]' })
    if (!prevBtnRect) fail('Radio Previous button not found')
    const nextBtnRect = await findButtonRect(page, { selector: '#ramen-sound-mixer button[aria-label*="Next" i]' })
    if (!nextBtnRect) fail('Radio Next button not found')
    await page.clickCenter(nextBtnRect, 'Radio Next')
    await sleep(200)
    const nextTrack = await page.eval(
      () => document.querySelector('#ramen-sound-mixer .ramenHUD__radioTitle')?.textContent || ''
    )
    if (nextTrack === initialTrack) {
      fail(`Radio Next did not change track display ("${initialTrack}")`)
    }
    await page.clickCenter(prevBtnRect, 'Radio Previous')
    await sleep(200)
    const playBtnRect = await findButtonRect(page, { selector: '[data-radio-toggle="true"]' })
    await page.clickCenter(playBtnRect, 'Radio Play/Pause')
    await sleep(150)
    await page.clickCenter(playBtnRect, 'Radio Resume')
    await sleep(150)

    // Exercise a slider change
    await page.eval(() => {
      const slider = document.querySelector('#ramen-mixer-music')
      if (!slider) throw new Error('Missing #ramen-mixer-music')
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      setter.call(slider, '45')
      slider.dispatchEvent(new Event('input', { bubbles: true }))
      slider.dispatchEvent(new Event('change', { bubbles: true }))
    })

    // Exercise top-right Sound toggle ([data-sound-toggle="true"]) -> OFF then ON, then reopen mixer for Replay Intro
    const soundBtnRect = await findButtonRect(page, { selector: '[data-sound-toggle="true"]' })
    await page.clickCenter(soundBtnRect, 'Top-right Sound toggle OFF')
    await sleep(150)
    const mutedLabel = await page.eval(() => document.querySelector('[data-sound-toggle="true"]')?.textContent || '')
    if (!/OFF/i.test(mutedLabel)) fail(`Expected SOUND: OFF after toggle, got "${mutedLabel}"`)
    await page.clickCenter(soundBtnRect, 'Top-right Sound toggle ON')
    await sleep(150)
    const gearBtnReopen = await findButtonRect(page, { selector: 'button[aria-controls="ramen-sound-mixer"]' })
    await page.clickCenter(gearBtnReopen, 'Reopen Settings gear for Replay Intro')
    await page.waitFor(
      () => Boolean(document.querySelector('#ramen-sound-mixer')),
      { timeoutMs: 4000, intervalMs: 80, label: 'reopened #ramen-sound-mixer' }
    )
    logPass('Verified Sound toggle, 5 sliders, and Radio Prev/Play/Next controls')

    // Exercise Replay Intro -> Skip Intro
    const replayRect = await findButtonRect(page, {
      selector: '[data-replay-intro="true"]',
      textRegex: 'replay\\s*intro',
    })
    await page.clickCenter(replayRect, 'Replay Intro button')
    const skipRect = await page.waitFor(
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
      { timeoutMs: 10000, intervalMs: 100, label: 'Replay Intro restarted cinematic' }
    )
    await sleep(300)
    await page.clickCenter(skipRect, 'Skip Intro button')
    await page.waitFor(
      () => {
        for (const btn of document.querySelectorAll('button')) {
          if (/enter\s*shop/i.test(btn.textContent || '')) return true
        }
        return false
      },
      { timeoutMs: 10000, intervalMs: 100, label: 'Skip Intro snap to shelf_ready' }
    )
    logPass('Verified Replay Intro -> Skip Intro transition')

    // Exercise Enter Shop -> Back to Shelf
    const enterBtn2 = await findButtonRect(page, { textRegex: '^\\s*enter\\s*shop\\s*$' })
    await page.clickCenter(enterBtn2, 'Enter Shop (2nd)')
    await page.waitFor(
      () =>
        Boolean(document.querySelector('.ramenHUD__backBtn')) &&
        Boolean(document.querySelector('.ramenHUD__readMenuBtn')),
      { timeoutMs: Math.max(45000, Math.round(6000 * simScale)), intervalMs: 200, label: 'seated before Back to Shelf check' }
    )
    await sleep(Math.min(10000, Math.round(800 * simScale)))
    const backBtn = await findButtonRect(page, { selector: '.ramenHUD__backBtn', textRegex: 'back\\s*to\\s*shelf' })
    await page.clickCenter(backBtn, '← Back to Shelf')
    await page.waitFor(
      () => {
        for (const btn of document.querySelectorAll('button')) {
          if (/enter\s*shop/i.test(btn.textContent || '')) return true
        }
        return false
      },
      { timeoutMs: Math.max(45000, Math.round(6000 * simScale)), intervalMs: 200, label: 'return to shelf_ready via Back to Shelf' }
    )
    logPass('Verified ← Back to Shelf returns to Image-3 shelf view')

    if (page.errors.length > 0) {
      fail(`Desktop console/page errors encountered:\n${page.errors.join('\n')}`)
    }
    logPass('Desktop QA completed with 0 console errors & 0 page errors')
  } catch (err) {
    if (page.errors.length > 0) {
      console.error('  [PAGE ERRORS CAPTURED]:\n  ' + page.errors.join('\n  '))
    }
    throw err
  } finally {
    await page.close()
  }
}

async function runMobileSuite(browser, baseUrl) {
  logSection('3. Mobile Live WebGL QA (390x844)')
  const page = await browser.newPage({
    width: 390,
    height: 844,
    mobile: true,
    deviceScaleFactor: 2,
  })

  try {
    await page.goto(baseUrl)
    await waitForLoaderDone(page)

    // Verify Skip Intro mounts on mobile and measure mobile live frame rate for Beat scaling
    await page.waitFor(
      () => {
        for (const btn of document.querySelectorAll('button')) {
          if (/skip\s*intro/i.test(btn.textContent || '')) {
            const r = btn.getBoundingClientRect()
            if (r.width > 0 && r.height > 0) return true
          }
        }
        return false
      },
      { timeoutMs: 8000, intervalMs: 80, label: 'mobile Skip Intro visibility' }
    )

    const mobileFps = await page.eval(
      () =>
        new Promise((resolve) => {
          let t0 = 0
          let frames = 0
          const tick = () => {
            if (frames === 0) t0 = performance.now()
            frames += 1
            if (frames >= 6) {
              const dtMs = Math.max(16, performance.now() - t0)
              resolve(((frames - 1) * 1000) / dtMs)
            } else {
              requestAnimationFrame(tick)
            }
          }
          requestAnimationFrame(tick)
        })
    )
    const mobileSimScale = Math.max(1, 1 / Math.max(0.02, Math.min(1, mobileFps * 0.05)))

    // Capture 02m-mobile-gaze.png during intro_gaze BEFORE clicking Skip Intro
    await page.waitFor(
      () => document.querySelector('[data-intro-phase]')?.getAttribute('data-intro-phase') === 'intro_gaze',
      { timeoutMs: Math.max(90000, Math.round(18000 * mobileSimScale)), intervalMs: 60, label: 'mobile Beat 5 intro_gaze' }
    )
    await sleep(Math.min(5000, Math.round(450 * mobileSimScale)))

    const mobileGazePerf = await getPerfDebug(page)
    if (!mobileGazePerf || typeof mobileGazePerf.activeLights !== 'number') {
      fail(`window.__RAMEN_PERF_DEBUG__ missing on mobile intro_gaze: ${JSON.stringify(mobileGazePerf)}`)
    }
    if (mobileGazePerf.activeLights > 6) {
      fail(`Exceeded <=6 active lights during mobile intro_gaze: ${JSON.stringify(mobileGazePerf)}`)
    }

    const mobileGazeCheck = await page.eval(() => {
      const overflow = document.documentElement.scrollWidth > window.innerWidth + 1
      const boxes = []
      for (const el of document.querySelectorAll('.ramenIntro button, .ramenHUD button, .ramenHUD__plaque, .ramenHUD__topRight, .ramenIntro__caption')) {
        const style = window.getComputedStyle(el)
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) <= 0.05) continue
        const r = el.getBoundingClientRect()
        if (r.width <= 0 || r.height <= 0) continue
        if (r.width >= window.innerWidth * 0.95 && r.height >= window.innerHeight * 0.95) continue
        if (r.left < -1 || r.right > window.innerWidth + 1) {
          return { overflow: true, outOfBounds: el.className || el.tagName, rect: { left: r.left, right: r.right } }
        }
        boxes.push({ el, label: el.className || el.tagName, r })
      }
      for (let i = 0; i < boxes.length; i += 1) {
        for (let j = i + 1; j < boxes.length; j += 1) {
          if (boxes[i].el.contains(boxes[j].el) || boxes[j].el.contains(boxes[i].el)) continue
          const a = boxes[i].r
          const b = boxes[j].r
          const overlaps = !(a.right <= b.left + 2 || b.right <= a.left + 2 || a.bottom <= b.top + 2 || b.bottom <= a.top + 2)
          if (overlaps) {
            return { overflow, overlapPair: [boxes[i].label, boxes[j].label] }
          }
        }
      }
      return { overflow, overlapPair: null, checkedCount: boxes.length }
    })
    if (mobileGazeCheck.overflow) {
      fail(`Horizontal overflow detected on mobile intro_gaze: ${JSON.stringify(mobileGazeCheck)}`)
    }
    if (mobileGazeCheck.overlapPair) {
      fail(`HUD overlap detected on mobile intro_gaze: ${JSON.stringify(mobileGazeCheck)}`)
    }
    await assertNoBackdropFilter(page, 'mobile intro gaze')
    await page.screenshot('02m-mobile-gaze.png')
    logPass(`Captured 02m-mobile-gaze.png (zero overflow, zero HUD overlap, activeLights=${mobileGazePerf.activeLights})`)

    // Skip intro cleanly on mobile if still in intro
    const skipRect = await findButtonRect(page, { textRegex: 'skip\\s*intro' })
    if (skipRect) {
      await page.clickCenter(skipRect, 'Mobile Skip Intro')
    }
    await page.waitFor(
      () => {
        const phase = document.querySelector('[data-intro-phase]')?.getAttribute('data-intro-phase')
        if (phase !== 'shelf_ready') return false
        for (const btn of document.querySelectorAll('button')) {
          if (/enter\s*shop/i.test(btn.textContent || '')) return true
        }
        return false
      },
      { timeoutMs: Math.max(15000, Math.round(8000 * mobileSimScale)), intervalMs: 80, label: 'mobile shelf_ready' }
    )
    await sleep(600)

    const mobileOverflowShelf = await page.eval(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    if (mobileOverflowShelf) fail('Horizontal overflow detected on mobile shelf view')
    await assertNoBackdropFilter(page, 'mobile shelf')
    await page.screenshot('09-mobile-shelf.png')
    logPass('Captured 09-mobile-shelf.png (zero overflow)')

    // Enter shop -> Mobile Seated HUD
    const enterBtn = await findButtonRect(page, { textRegex: '^\\s*enter\\s*shop\\s*$' })
    await page.clickCenter(enterBtn, 'Mobile Enter Shop')
    await page.waitFor(
      () =>
        Boolean(document.querySelector('.ramenHUD__backBtn')) &&
        Boolean(document.querySelector('.ramenHUD__readMenuBtn')),
      { timeoutMs: 30000, intervalMs: 120, label: 'mobile seated counter' }
    )
    await sleep(2200)

    const mobileLayoutCheck = await page.eval(() => {
      const overflow = document.documentElement.scrollWidth > window.innerWidth + 1
      const plaque = document.querySelector('.ramenHUD__plaque')?.getBoundingClientRect()
      const topRight = document.querySelector('.ramenHUD__topRight')?.getBoundingClientRect()
      const overlapTop =
        plaque &&
        topRight &&
        !(
          plaque.right <= topRight.left + 2 ||
          topRight.right <= plaque.left + 2 ||
          plaque.bottom <= topRight.top + 2 ||
          topRight.bottom <= plaque.top + 2
        )
      return { overflow, overlapTop }
    })
    if (mobileLayoutCheck.overflow) fail('Horizontal overflow detected on mobile seated HUD')
    if (mobileLayoutCheck.overlapTop) fail('Top-left plaque and top-right pill overlap on 390x844 mobile')

    await assertNoBackdropFilter(page, 'mobile seated HUD')
    await page.screenshot('08-mobile-seated.png')
    logPass('Captured 08-mobile-seated.png (zero overflow, zero overlap)')

    if (page.errors.length > 0) {
      fail(`Mobile console/page errors encountered:\n${page.errors.join('\n')}`)
    }
    logPass('Mobile QA completed with 0 console errors & 0 page errors')
  } finally {
    await page.close()
  }
}

async function main() {
  if (!liveOnly) {
    await runStaticChecks()
  }
  if (staticOnly) {
    console.log('\nALL STATIC CHECKS PASSED')
    return
  }

  const port = await getFreePort()
  const preview = await startVitePreview(port)
  let browser = null
  try {
    browser = await launchHeadlessChrome()
    await runDesktopSuite(browser, preview.url)
    await runMobileSuite(browser, preview.url)
    console.log('\nALL STATIC & LIVE QA CHECKS PASSED')
  } finally {
    if (browser) await browser.close()
    await preview.stop()
  }
}

main().catch((err) => {
  console.error(`\n[FAIL] ${err?.stack || err}`)
  process.exit(1)
})
