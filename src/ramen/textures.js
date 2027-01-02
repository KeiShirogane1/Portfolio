import * as THREE from 'three'
import { KIFUDA_ITEMS, LEFT_BOOKS, MENU_COURSES, RIGHT_BOOKS } from './constants.js'

function createPrng(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const IS_LITTLE_ENDIAN =
  new Uint32Array(new Uint8Array([1, 2, 3, 4]).buffer)[0] === 0x04030201

function packRgba(r, g, b, a = 255) {
  if (IS_LITTLE_ENDIAN) {
    return ((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)
  }
  return ((r & 255) << 24) | ((g & 255) << 16) | ((b & 255) << 8) | (a & 255)
}

function hexToPackedRgba(hex) {
  const n = parseInt(hex.slice(1), 16)
  return packRgba((n >> 16) & 255, (n >> 8) & 255, n & 255, 255)
}

function blendPixel32(buf32, idx, r, g, b, alpha255) {
  const prev = buf32[idx]
  const invA = 255 - alpha255
  let pr
  let pg
  let pb
  if (IS_LITTLE_ENDIAN) {
    pr = prev & 255
    pg = (prev >>> 8) & 255
    pb = (prev >>> 16) & 255
  } else {
    pr = (prev >>> 24) & 255
    pg = (prev >>> 16) & 255
    pb = (prev >>> 8) & 255
  }
  const nr = (pr * invA + r * alpha255) >> 8
  const ng = (pg * invA + g * alpha255) >> 8
  const nb = (pb * invA + b * alpha255) >> 8
  buf32[idx] = packRgba(nr, ng, nb, 255)
}

const FLAT_NORMAL_RGBA = packRgba(128, 128, 255, 255)

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

function getCpuContext(canvas) {
  return canvas.getContext('2d', { willReadFrequently: true })
}

function buildNormalFromHeight(heightCanvas, strength = 2.0, wrap = true) {
  const w = heightCanvas.width
  const h = heightCanvas.height
  const hCtx = getCpuContext(heightCanvas)
  const src = hCtx.getImageData(0, 0, w, h).data

  const outCanvas = makeCanvas(w, h)
  const outCtx = getCpuContext(outCanvas)
  const outImg = outCtx.createImageData(w, h)
  const dst32 = new Uint32Array(outImg.data.buffer)

  const scale = (strength * 0.25) / 255
  const wm1 = w - 1
  const hm1 = h - 1

  for (let y = 0; y < h; y += 1) {
    const yPrev = y > 0 ? y - 1 : wrap ? hm1 : 0
    const yNext = y < hm1 ? y + 1 : wrap ? 0 : hm1
    const rPrev = yPrev * w
    const rCurr = y * w
    const rNext = yNext * w

    for (let x = 0; x < w; x += 1) {
      const xPrev = x > 0 ? x - 1 : wrap ? wm1 : 0
      const xNext = x < wm1 ? x + 1 : wrap ? 0 : wm1

      const tl = src[(rPrev + xPrev) << 2]
      const t = src[(rPrev + x) << 2]
      const tr = src[(rPrev + xNext) << 2]
      const l = src[(rCurr + xPrev) << 2]
      const r = src[(rCurr + xNext) << 2]
      const bl = src[(rNext + xPrev) << 2]
      const b = src[(rNext + x) << 2]
      const br = src[(rNext + xNext) << 2]

      const gx = (tr + (r << 1) + br) - (tl + (l << 1) + bl)
      const gy = (bl + (b << 1) + br) - (tl + (t << 1) + tr)

      const pIdx = rCurr + x
      if (gx === 0 && gy === 0) {
        dst32[pIdx] = FLAT_NORMAL_RGBA
      } else {
        // Canvas Y increases downward while OpenGL UV V increases upward (flipY = true)
        const nx = -gx * scale
        const ny = gy * scale
        const invLen = 127.5 / Math.sqrt(nx * nx + ny * ny + 1.0)
        const nr = ((nx * invLen + 128) | 0) & 255
        const ng = ((ny * invLen + 128) | 0) & 255
        const nb = ((invLen + 128) | 0) & 255
        dst32[pIdx] = IS_LITTLE_ENDIAN
          ? (0xff000000 | (nb << 16) | (ng << 8) | nr)
          : ((nr << 24) | (ng << 16) | (nb << 8) | 0xff)
      }
    }
  }

  outCtx.putImageData(outImg, 0, 0)
  return outCanvas
}

function buildCedarWood(register, aniso) {
  const w = 512
  const h = 512
  const hw = 256
  const hh = 256
  const cColor = makeCanvas(w, h)
  const ctx = cColor.getContext('2d')
  const cBump = makeCanvas(hw, hh)
  const bCtx = getCpuContext(cBump)
  const cRough = makeCanvas(hw, hh)
  const rCtx = cRough.getContext('2d')
  const rand = createPrng(104729)

  ctx.fillStyle = '#57321D'
  ctx.fillRect(0, 0, w, h)
  bCtx.fillStyle = '#929292'
  bCtx.fillRect(0, 0, hw, hh)
  rCtx.fillStyle = 'rgb(189, 189, 189)'
  rCtx.fillRect(0, 0, hw, hh)

  const plankCount = 8
  const plankW = w / plankCount
  const hPlankW = hw / plankCount

  for (let p = 0; p < plankCount; p += 1) {
    const x0 = p * plankW
    const hx0 = p * hPlankW
    const toneShift = (rand() - 0.5) * 22
    const r = Math.round(90 + toneShift)
    const g = Math.round(50 + toneShift * 0.62)
    const b = Math.round(30 + toneShift * 0.38)

    const grad = ctx.createLinearGradient(x0, 0, x0 + plankW, 0)
    grad.addColorStop(0, `rgb(${r - 16}, ${g - 10}, ${b - 7})`)
    grad.addColorStop(0.25, `rgb(${r + 8}, ${g + 5}, ${b + 3})`)
    grad.addColorStop(0.55, `rgb(${r + 4}, ${g + 2}, ${b + 1})`)
    grad.addColorStop(0.82, `rgb(${r - 4}, ${g - 3}, ${b - 2})`)
    grad.addColorStop(1, `rgb(${r - 18}, ${g - 11}, ${b - 8})`)
    ctx.fillStyle = grad
    ctx.fillRect(x0, 0, plankW, h)

    const rGrad = rCtx.createLinearGradient(hx0, 0, hx0 + hPlankW, 0)
    rGrad.addColorStop(0, 'rgb(226, 226, 226)')
    rGrad.addColorStop(0.25, 'rgb(178, 178, 178)')
    rGrad.addColorStop(0.75, 'rgb(184, 184, 184)')
    rGrad.addColorStop(1, 'rgb(228, 228, 228)')
    rCtx.fillStyle = rGrad
    rCtx.fillRect(hx0, 0, hPlankW, hh)

    for (let s = 0; s < 40; s += 1) {
      const fracX = 3 + rand() * (plankW - 6)
      const gx = x0 + fracX
      const hgx = hx0 + fracX * 0.5
      const gw = 0.7 + rand() * 1.8
      const alpha = 0.09 + rand() * 0.16
      const isDark = rand() > 0.42
      ctx.fillStyle = isDark
        ? `rgba(28, 13, 6, ${alpha})`
        : `rgba(150, 94, 56, ${alpha * 0.72})`
      ctx.fillRect(gx, 0, gw, h)

      const bVal = isDark ? 102 : 164
      bCtx.fillStyle = `rgba(${bVal}, ${bVal}, ${bVal}, ${0.18 + rand() * 0.24})`
      bCtx.fillRect(hgx, 0, Math.max(0.7, gw * 0.5), hh)

      const rVal = isDark ? 236 : 168
      rCtx.fillStyle = `rgba(${rVal}, ${rVal}, ${rVal}, ${0.28 + rand() * 0.25})`
      rCtx.fillRect(hgx, 0, Math.max(0.7, gw * 0.5), hh)
    }

    for (let f = 0; f < 5; f += 1) {
      const fracFx = 6 + rand() * (plankW - 12)
      const fx = x0 + fracFx
      const fy = rand() * (h * 0.5)
      const fLen = 90 + rand() * 220
      const dx = (rand() - 0.5) * 3
      const ey = Math.min(h, fy + fLen)
      ctx.strokeStyle = 'rgba(18, 8, 4, 0.55)'
      ctx.lineWidth = 0.9 + rand() * 0.8
      ctx.beginPath()
      ctx.moveTo(fx, fy)
      ctx.lineTo(fx + dx, ey)
      ctx.stroke()

      const hfx = hx0 + fracFx * 0.5
      bCtx.strokeStyle = '#2A2A2A'
      bCtx.lineWidth = 1.0
      bCtx.beginPath()
      bCtx.moveTo(hfx, fy * 0.5)
      bCtx.lineTo(hfx + dx * 0.5, ey * 0.5)
      bCtx.stroke()

      rCtx.strokeStyle = 'rgb(244, 244, 244)'
      rCtx.lineWidth = 1.1
      rCtx.beginPath()
      rCtx.moveTo(hfx, fy * 0.5)
      rCtx.lineTo(hfx + dx * 0.5, ey * 0.5)
      rCtx.stroke()
    }

    if (rand() > 0.35) {
      const ky = 68 + rand() * (h - 136)
      const kFrac = 0.28 + rand() * 0.44
      const kx = x0 + plankW * kFrac
      const hkx = hx0 + hPlankW * kFrac
      const hky = ky * 0.5
      ctx.save()
      ctx.fillStyle = 'rgba(22, 10, 4, 0.48)'
      ctx.beginPath()
      ctx.ellipse(kx, ky, 3.2, 8.5, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = 'rgba(28, 13, 6, 0.34)'
      ctx.lineWidth = 1.4
      for (let ring = 1; ring <= 4; ring += 1) {
        ctx.beginPath()
        ctx.ellipse(kx, ky, ring * 2.5, ring * 10.5, 0, 0, Math.PI * 2)
        ctx.stroke()
      }
      ctx.restore()

      bCtx.strokeStyle = 'rgba(65, 65, 65, 0.45)'
      bCtx.lineWidth = 1.1
      for (let ring = 1; ring <= 3; ring += 1) {
        bCtx.beginPath()
        bCtx.ellipse(hkx, hky, ring * 1.25, ring * 5.25, 0, 0, Math.PI * 2)
        bCtx.stroke()
      }
    }

    const topAge = ctx.createLinearGradient(0, 0, 0, 62)
    topAge.addColorStop(0, 'rgba(18, 9, 5, 0.36)')
    topAge.addColorStop(1, 'rgba(18, 9, 5, 0)')
    ctx.fillStyle = topAge
    ctx.fillRect(x0, 0, plankW, 62)

    const botAge = ctx.createLinearGradient(0, h - 62, 0, h)
    botAge.addColorStop(0, 'rgba(18, 9, 5, 0)')
    botAge.addColorStop(1, 'rgba(18, 9, 5, 0.42)')
    ctx.fillStyle = botAge
    ctx.fillRect(x0, h - 62, plankW, 62)

    ctx.fillStyle = 'rgba(16, 7, 3, 0.82)'
    ctx.fillRect(x0, 0, 2.4, h)
    ctx.fillStyle = 'rgba(154, 100, 62, 0.22)'
    ctx.fillRect(x0 + 2.4, 0, 1.2, h)

    bCtx.fillStyle = '#141414'
    bCtx.fillRect(hx0, 0, 1.5, hh)
    bCtx.fillStyle = '#CECECE'
    bCtx.fillRect(hx0 + 1.5, 0, 1.0, hh)

    rCtx.fillStyle = 'rgb(245, 245, 245)'
    rCtx.fillRect(hx0, 0, 1.8, hh)
  }

  const cNormal = buildNormalFromHeight(cBump, 2.8, true)

  return {
    map: register(cColor, { colorSpace: THREE.SRGBColorSpace, repeat: true, aniso }),
    bumpMap: null,
    normalMap: register(cNormal, { colorSpace: THREE.NoColorSpace, repeat: true, aniso }),
    roughnessMap: register(cRough, { colorSpace: THREE.NoColorSpace, repeat: true, aniso }),
  }
}

function buildHinokiWood(register, aniso) {
  const w = 512
  const h = 512
  const hw = 256
  const hh = 256
  const cColor = makeCanvas(w, h)
  const ctx = cColor.getContext('2d')
  const cBump = makeCanvas(hw, hh)
  const bCtx = getCpuContext(cBump)
  const cRough = makeCanvas(hw, hh)
  const rCtx = cRough.getContext('2d')
  const rand = createPrng(209715)

  const baseGrad = ctx.createLinearGradient(0, 0, w, h)
  baseGrad.addColorStop(0, '#DFBE93')
  baseGrad.addColorStop(0.5, '#D7B384')
  baseGrad.addColorStop(1, '#CEAA79')
  ctx.fillStyle = baseGrad
  ctx.fillRect(0, 0, w, h)

  bCtx.fillStyle = '#8A8A8A'
  bCtx.fillRect(0, 0, hw, hh)
  rCtx.fillStyle = 'rgb(117, 117, 117)'
  rCtx.fillRect(0, 0, hw, hh)

  const oilPatinaL = ctx.createLinearGradient(0, 0, 140, 0)
  oilPatinaL.addColorStop(0, 'rgba(176, 122, 62, 0.24)')
  oilPatinaL.addColorStop(0.55, 'rgba(194, 140, 78, 0.10)')
  oilPatinaL.addColorStop(1, 'rgba(194, 140, 78, 0)')
  ctx.fillStyle = oilPatinaL
  ctx.fillRect(0, 0, 140, h)

  const rOilL = rCtx.createLinearGradient(0, 0, 80, 0)
  rOilL.addColorStop(0, 'rgb(72, 72, 72)')
  rOilL.addColorStop(0.65, 'rgb(96, 96, 96)')
  rOilL.addColorStop(1, 'rgb(118, 118, 118)')
  rCtx.fillStyle = rOilL
  rCtx.fillRect(0, 0, 80, hh)

  for (let i = 0; i < 200; i += 1) {
    const y = rand() * h
    const thickness = 0.7 + rand() * 2.2
    const wave = (rand() - 0.5) * 4
    const isDark = rand() > 0.38
    ctx.strokeStyle = isDark
      ? `rgba(166, 118, 66, ${0.09 + rand() * 0.14})`
      : `rgba(246, 226, 194, ${0.08 + rand() * 0.12})`
    ctx.lineWidth = thickness
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.bezierCurveTo(w * 0.33, y + wave, w * 0.66, y - wave, w, y)
    ctx.stroke()

    const hy = y * 0.5
    const hWave = wave * 0.5
    const hThick = Math.max(0.6, thickness * 0.5)
    const bv = isDark ? 122 : 154
    bCtx.strokeStyle = `rgba(${bv}, ${bv}, ${bv}, 0.22)`
    bCtx.lineWidth = hThick
    bCtx.beginPath()
    bCtx.moveTo(0, hy)
    bCtx.bezierCurveTo(hw * 0.33, hy + hWave, hw * 0.66, hy - hWave, hw, hy)
    bCtx.stroke()

    const rv = isDark ? 136 : 104
    rCtx.strokeStyle = `rgba(${rv}, ${rv}, ${rv}, 0.22)`
    rCtx.lineWidth = hThick
    rCtx.beginPath()
    rCtx.moveTo(0, hy)
    rCtx.bezierCurveTo(hw * 0.33, hy + hWave, hw * 0.66, hy - hWave, hw, hy)
    rCtx.stroke()
  }

  for (let k = 0; k < 44; k += 1) {
    const sx = 30 + rand() * (w - 60)
    const sy = 16 + rand() * (h - 32)
    const len = 10 + rand() * 34
    const ang = (rand() - 0.5) * 1.1
    const dx = Math.cos(ang) * len
    const dy = Math.sin(ang) * len
    ctx.strokeStyle = 'rgba(132, 90, 48, 0.16)'
    ctx.lineWidth = 0.7
    ctx.beginPath()
    ctx.moveTo(sx, sy)
    ctx.lineTo(sx + dx, sy + dy)
    ctx.stroke()

    bCtx.strokeStyle = 'rgba(92, 92, 92, 0.32)'
    bCtx.lineWidth = 0.7
    bCtx.beginPath()
    bCtx.moveTo(sx * 0.5, sy * 0.5)
    bCtx.lineTo((sx + dx) * 0.5, (sy + dy) * 0.5)
    bCtx.stroke()

    rCtx.strokeStyle = 'rgba(168, 168, 168, 0.38)'
    rCtx.lineWidth = 0.8
    rCtx.beginPath()
    rCtx.moveTo(sx * 0.5, sy * 0.5)
    rCtx.lineTo((sx + dx) * 0.5, (sy + dy) * 0.5)
    rCtx.stroke()
  }

  ctx.fillStyle = 'rgba(138, 92, 46, 0.28)'
  ctx.fillRect(0, 255, w, 1.5)
  bCtx.fillStyle = '#3A3A3A'
  bCtx.fillRect(0, 127, hw, 1.2)
  rCtx.fillStyle = 'rgb(185, 185, 185)'
  rCtx.fillRect(0, 127, hw, 1.4)

  const cNormal = buildNormalFromHeight(cBump, 2.0, true)

  return {
    map: register(cColor, { colorSpace: THREE.SRGBColorSpace, repeat: true, aniso }),
    bumpMap: null,
    normalMap: register(cNormal, { colorSpace: THREE.NoColorSpace, repeat: true, aniso }),
    roughnessMap: register(cRough, { colorSpace: THREE.NoColorSpace, repeat: true, aniso }),
  }
}

function buildTerrazzo(register, aniso) {
  const w = 512
  const h = 512
  const hw = 256
  const hh = 256
  const cColor = makeCanvas(w, h)
  const ctx = cColor.getContext('2d')
  const cBump = makeCanvas(hw, hh)
  const bCtx = getCpuContext(cBump)
  const cRough = makeCanvas(hw, hh)
  const rCtx = cRough.getContext('2d')
  const rand = createPrng(314159)

  ctx.fillStyle = '#252930'
  ctx.fillRect(0, 0, w, h)
  bCtx.fillStyle = '#808080'
  bCtx.fillRect(0, 0, hw, hh)
  rCtx.fillStyle = 'rgb(133, 133, 133)'
  rCtx.fillRect(0, 0, hw, hh)

  for (let i = 0; i < 48; i += 1) {
    const x = rand() * w
    const y = rand() * h
    const r = 22 + rand() * 58
    const isDamp = i % 3 === 0

    const grad = ctx.createRadialGradient(x, y, 2, x, y, r)
    grad.addColorStop(
      0,
      isDamp ? 'rgba(20, 23, 29, 0.26)' : rand() > 0.5 ? 'rgba(48, 53, 62, 0.16)' : 'rgba(18, 20, 25, 0.20)'
    )
    grad.addColorStop(1, 'rgba(37, 41, 48, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(x - r, y - r, r * 2, r * 2)

    // Calibrated damp/polished roughness patches strictly within 0.22–0.58 (56–148)
    const hx = x * 0.5
    const hy = y * 0.5
    const hr = r * 0.5
    const rTarget = isDamp ? 58 + Math.floor(rand() * 24) : 112 + Math.floor(rand() * 36)
    const rGrad = rCtx.createRadialGradient(hx, hy, 2, hx, hy, hr)
    rGrad.addColorStop(0, `rgba(${rTarget}, ${rTarget}, ${rTarget}, 0.85)`)
    rGrad.addColorStop(1, `rgba(${rTarget}, ${rTarget}, ${rTarget}, 0)`)
    rCtx.fillStyle = rGrad
    rCtx.fillRect(hx - hr, hy - hr, hr * 2, hr * 2)
  }

  const chipPalette = ['#7C838C', '#585E67', '#B8B0A2', '#3F444C', '#9A8C7A', '#1B1E23']
  for (let i = 0; i < 600; i += 1) {
    const cx = rand() * w
    const cy = rand() * h
    const rad = 1.1 + rand() * 4.2
    const sides = 4 + Math.floor(rand() * 3)
    const col = chipPalette[Math.floor(rand() * chipPalette.length)]
    ctx.fillStyle = col
    ctx.beginPath()
    for (let s = 0; s < sides; s += 1) {
      const a = (s / sides) * Math.PI * 2 + rand() * 0.45
      const rr = rad * (0.6 + rand() * 0.5)
      const px = cx + Math.cos(a) * rr
      const py = cy + Math.sin(a) * rr
      if (s === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
    ctx.fill()

    const hcx = cx * 0.5
    const hcy = cy * 0.5
    const hrad = rad * 0.5
    const bShade = 116 + Math.floor(rand() * 44)
    bCtx.fillStyle = `rgb(${bShade}, ${bShade}, ${bShade})`
    bCtx.fillRect(hcx - hrad * 0.5, hcy - hrad * 0.5, hrad, hrad)

    const rChip = 62 + Math.floor(rand() * 30)
    rCtx.fillStyle = `rgb(${rChip}, ${rChip}, ${rChip})`
    rCtx.fillRect(hcx - hrad * 0.5, hcy - hrad * 0.5, hrad, hrad)
  }

  const cNormal = buildNormalFromHeight(cBump, 2.2, true)

  return {
    map: register(cColor, { colorSpace: THREE.SRGBColorSpace, repeat: true, aniso }),
    bumpMap: register(cBump, { colorSpace: THREE.NoColorSpace, repeat: true, aniso }),
    normalMap: register(cNormal, { colorSpace: THREE.NoColorSpace, repeat: true, aniso }),
    roughnessMap: register(cRough, { colorSpace: THREE.NoColorSpace, repeat: true, aniso }),
  }
}

function buildSubwayTile(register, aniso) {
  const w = 512
  const h = 512
  const hw = 256
  const hh = 256
  const cColor = makeCanvas(w, h)
  const ctx = cColor.getContext('2d')
  const cBump = makeCanvas(hw, hh)
  const bCtx = getCpuContext(cBump)
  const cRough = makeCanvas(hw, hh)
  const rCtx = cRough.getContext('2d')
  const rand = createPrng(424242)

  ctx.fillStyle = '#36302A'
  ctx.fillRect(0, 0, w, h)
  bCtx.fillStyle = '#202020'
  bCtx.fillRect(0, 0, hw, hh)
  rCtx.fillStyle = 'rgb(224, 224, 224)'
  rCtx.fillRect(0, 0, hw, hh)

  const rows = 8
  const cols = 4
  const tileH = h / rows
  const tileW = w / cols
  const grout = 4
  const hTileH = hh / rows
  const hTileW = hw / cols
  const hGrout = 2

  for (let row = 0; row < rows; row += 1) {
    const offset = row % 2 === 1 ? tileW * 0.5 : 0
    const hOffset = row % 2 === 1 ? hTileW * 0.5 : 0
    for (let col = -1; col <= cols; col += 1) {
      const tx = col * tileW + offset + grout * 0.5
      const ty = row * tileH + grout * 0.5
      const tw = tileW - grout
      const th = tileH - grout
      const shade = Math.round((rand() - 0.5) * 12)

      const tGrad = ctx.createLinearGradient(tx, ty, tx, ty + th)
      tGrad.addColorStop(0, `rgb(${241 + shade}, ${234 + shade}, ${220 + shade})`)
      tGrad.addColorStop(0.18, `rgb(${234 + shade}, ${226 + shade}, ${210 + shade})`)
      tGrad.addColorStop(0.88, `rgb(${224 + shade}, ${215 + shade}, ${198 + shade})`)
      tGrad.addColorStop(1, `rgb(${208 + shade}, ${198 + shade}, ${180 + shade})`)
      ctx.fillStyle = tGrad
      ctx.fillRect(tx, ty, tw, th)

      ctx.strokeStyle = 'rgba(255, 252, 245, 0.5)'
      ctx.lineWidth = 1.2
      ctx.strokeRect(tx + 1, ty + 1, tw - 2, th - 2)

      const htx = col * hTileW + hOffset + hGrout * 0.5
      const hty = row * hTileH + hGrout * 0.5
      const htw = hTileW - hGrout
      const hth = hTileH - hGrout

      bCtx.fillStyle = '#E8E8E8'
      bCtx.fillRect(htx + 1, hty + 1, htw - 2, hth - 2)
      bCtx.strokeStyle = '#9C9C9C'
      bCtx.lineWidth = 1
      bCtx.strokeRect(htx + 0.5, hty + 0.5, htw - 1, hth - 1)

      const tileR = 44 + Math.round(rand() * 8)
      rCtx.fillStyle = `rgb(${tileR}, ${tileR}, ${tileR})`
      rCtx.fillRect(htx + 0.5, hty + 0.5, htw - 1, hth - 1)
    }
  }

  for (let i = 0; i < 28; i += 1) {
    const px = rand() * w
    const py = rand() * h
    const pr = 18 + rand() * 44
    const pGrad = ctx.createRadialGradient(px, py, 2, px, py, pr)
    pGrad.addColorStop(0, 'rgba(138, 108, 72, 0.085)')
    pGrad.addColorStop(1, 'rgba(138, 108, 72, 0)')
    ctx.fillStyle = pGrad
    ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2)

    const hpx = px * 0.5
    const hpy = py * 0.5
    const hpr = pr * 0.5
    const rPatina = rCtx.createRadialGradient(hpx, hpy, 1, hpx, hpy, hpr)
    rPatina.addColorStop(0, 'rgba(84, 84, 84, 0.35)')
    rPatina.addColorStop(1, 'rgba(84, 84, 84, 0)')
    rCtx.fillStyle = rPatina
    rCtx.fillRect(hpx - hpr, hpy - hpr, hpr * 2, hpr * 2)
  }

  const cNormal = buildNormalFromHeight(cBump, 3.2, true)

  return {
    map: register(cColor, { colorSpace: THREE.SRGBColorSpace, repeat: true, aniso }),
    bumpMap: null,
    normalMap: register(cNormal, { colorSpace: THREE.NoColorSpace, repeat: true, aniso }),
    roughnessMap: register(cRough, { colorSpace: THREE.NoColorSpace, repeat: true, aniso }),
  }
}

function buildShelfWood(register, aniso) {
  const w = 512
  const h = 512
  const hw = 128
  const hh = 128
  const cColor = makeCanvas(w, h)
  const ctx = cColor.getContext('2d')
  const cBump = makeCanvas(hw, hh)
  const bCtx = getCpuContext(cBump)
  const cRough = makeCanvas(hw, hh)
  const rCtx = cRough.getContext('2d')
  const rand = createPrng(515151)

  const grad = ctx.createLinearGradient(0, 0, w, h)
  grad.addColorStop(0, '#EEE7DA')
  grad.addColorStop(0.5, '#EAE3D5')
  grad.addColorStop(1, '#E3DAC9')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, w, h)

  bCtx.fillStyle = '#848484'
  bCtx.fillRect(0, 0, hw, hh)
  rCtx.fillStyle = 'rgb(143, 143, 143)'
  rCtx.fillRect(0, 0, hw, hh)

  for (let i = 0; i < 120; i += 1) {
    const y = rand() * h
    const lh = 1 + rand() * 1.5
    const bright = rand() > 0.5
    ctx.fillStyle = bright ? 'rgba(255, 252, 245, 0.16)' : 'rgba(202, 190, 168, 0.15)'
    ctx.fillRect(0, y, w, lh)

    const bv = bright ? 140 : 124
    bCtx.fillStyle = `rgba(${bv}, ${bv}, ${bv}, 0.2)`
    bCtx.fillRect(0, y * 0.25, hw, Math.max(0.7, lh * 0.25))

    const rv = bright ? 132 : 156
    rCtx.fillStyle = `rgba(${rv}, ${rv}, ${rv}, 0.22)`
    rCtx.fillRect(0, y * 0.25, hw, Math.max(0.7, lh * 0.25))
  }

  const cNormal = buildNormalFromHeight(cBump, 1.6, true)

  return {
    map: register(cColor, { colorSpace: THREE.SRGBColorSpace, repeat: true, aniso }),
    bumpMap: null,
    normalMap: register(cNormal, { colorSpace: THREE.NoColorSpace, repeat: true, aniso }),
    roughnessMap: register(cRough, { colorSpace: THREE.NoColorSpace, repeat: true, aniso }),
  }
}

function buildSignLightbox(register, aniso) {
  const w = 1024
  const h = 320
  const cColor = makeCanvas(w, h)
  const ctx = cColor.getContext('2d')
  const cEmissive = makeCanvas(w, h)
  const eCtx = cEmissive.getContext('2d')

  const bg = ctx.createRadialGradient(w * 0.5, h * 0.52, 30, w * 0.5, h * 0.52, w * 0.62)
  bg.addColorStop(0, '#F44E1C')
  bg.addColorStop(0.55, '#DF2C0E')
  bg.addColorStop(1, '#B31C08')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)

  const ledBleed = ctx.createLinearGradient(0, h, 0, h - 46)
  ledBleed.addColorStop(0, 'rgba(255, 232, 208, 0.52)')
  ledBleed.addColorStop(0.42, 'rgba(255, 130, 72, 0.2)')
  ledBleed.addColorStop(1, 'rgba(244, 78, 28, 0)')
  ctx.fillStyle = ledBleed
  ctx.fillRect(0, h - 46, w, 46)

  const eBg = eCtx.createRadialGradient(w * 0.5, h * 0.52, 30, w * 0.5, h * 0.52, w * 0.62)
  eBg.addColorStop(0, '#DC3410')
  eBg.addColorStop(0.62, '#AE2108')
  eBg.addColorStop(1, '#781304')
  eCtx.fillStyle = eBg
  eCtx.fillRect(0, 0, w, h)

  const eLed = eCtx.createLinearGradient(0, h, 0, h - 34)
  eLed.addColorStop(0, 'rgba(255, 218, 186, 0.5)')
  eLed.addColorStop(1, 'rgba(220, 52, 16, 0)')
  eCtx.fillStyle = eLed
  eCtx.fillRect(0, h - 34, w, 34)

  ctx.strokeStyle = 'rgba(72, 10, 4, 0.55)'
  ctx.lineWidth = 8
  ctx.strokeRect(4, 4, w - 8, h - 8)

  const drawSignType = (targetCtx, isEmissive) => {
    targetCtx.save()
    targetCtx.textAlign = 'center'
    targetCtx.textBaseline = 'middle'

    const jpText = 'シロガネ ラーメン'
    targetCtx.font = '900 92px "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", sans-serif'

    if (!isEmissive) {
      targetCtx.fillStyle = 'rgba(64, 8, 2, 0.52)'
      targetCtx.fillText(jpText, w / 2 + 4, 127)
    }

    targetCtx.lineJoin = 'round'
    targetCtx.shadowColor = isEmissive ? '#76E575' : 'rgba(118, 229, 117, 0.8)'
    targetCtx.shadowBlur = isEmissive ? 16 : 10
    targetCtx.strokeStyle = '#76E575'
    targetCtx.lineWidth = 15
    targetCtx.strokeText(jpText, w / 2, 122)

    targetCtx.shadowBlur = 0
    targetCtx.strokeStyle = '#FFE082'
    targetCtx.lineWidth = 6
    targetCtx.strokeText(jpText, w / 2, 122)

    targetCtx.fillStyle = isEmissive ? '#F2EAD8' : '#FFF8EB'
    targetCtx.fillText(jpText, w / 2, 122)

    targetCtx.fillStyle = 'rgba(58, 8, 2, 0.58)'
    targetCtx.font = '700 28px "Space Grotesk", "Inter", system-ui, sans-serif'
    targetCtx.fillText('S H I R O G A N E   R A M E N', w / 2 + 2, 225)

    targetCtx.fillStyle = isEmissive ? '#FFF0D6' : '#FFF8EB'
    targetCtx.fillText('S H I R O G A N E   R A M E N', w / 2, 223)

    targetCtx.strokeStyle = isEmissive ? 'rgba(255, 224, 130, 0.85)' : 'rgba(255, 240, 214, 0.85)'
    targetCtx.lineWidth = 2.5
    targetCtx.beginPath()
    targetCtx.moveTo(136, 223)
    targetCtx.lineTo(218, 223)
    targetCtx.moveTo(w - 218, 223)
    targetCtx.lineTo(w - 136, 223)
    targetCtx.stroke()
    targetCtx.restore()
  }

  drawSignType(ctx, false)
  drawSignType(eCtx, true)

  return {
    map: register(cColor, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso }),
    emissiveMap: register(cEmissive, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso }),
  }
}

function buildNorenTextures(register, aniso) {
  const w = 256
  const h = 384
  const hw = 128
  const hh = 192
  const chars = ['ラ', 'ー', 'メ', 'ン', '店']
  const randShared = createPrng(6011)

  const cBump = makeCanvas(hw, hh)
  const bCtx = getCpuContext(cBump)
  const cRough = makeCanvas(hw, hh)
  const rCtx = cRough.getContext('2d')

  bCtx.fillStyle = '#808080'
  bCtx.fillRect(0, 0, hw, hh)
  rCtx.fillStyle = 'rgb(224, 224, 224)'
  rCtx.fillRect(0, 0, hw, hh)

  for (let x = 0; x < hw; x += 2) {
    const high = x % 4 === 0
    bCtx.fillStyle = high ? 'rgba(216, 216, 216, 0.34)' : 'rgba(56, 56, 56, 0.34)'
    bCtx.fillRect(x, 0, 1, hh)

    rCtx.fillStyle = high ? 'rgba(208, 208, 208, 0.45)' : 'rgba(240, 240, 240, 0.45)'
    rCtx.fillRect(x, 0, 1, hh)
  }
  for (let y = 0; y < hh; y += 2) {
    const high = y % 4 === 0
    bCtx.fillStyle = high ? 'rgba(204, 204, 204, 0.30)' : 'rgba(64, 64, 64, 0.30)'
    bCtx.fillRect(0, y, hw, 1)

    rCtx.fillStyle = high ? 'rgba(214, 214, 214, 0.4)' : 'rgba(238, 238, 238, 0.4)'
    rCtx.fillRect(0, y, hw, 1)
  }

  bCtx.fillStyle = '#BEBEBE'
  bCtx.fillRect(0, 21, hw, 2)
  bCtx.fillStyle = '#A8A8A8'
  bCtx.fillRect(0, hh - 5, hw, 2)

  rCtx.fillStyle = 'rgb(196, 196, 196)'
  rCtx.fillRect(0, hh - 7, hw, 7)

  for (let i = 0; i < 80; i += 1) {
    const sx = randShared() * hw
    const sy = randShared() * hh
    bCtx.fillStyle = randShared() > 0.5 ? 'rgba(220, 220, 220, 0.25)' : 'rgba(60, 60, 60, 0.25)'
    bCtx.fillRect(sx, sy, 1 + randShared() * 4, 1)
  }

  const cNormal = buildNormalFromHeight(cBump, 2.2, false)

  const atlasW = 1280
  const atlasH = 384
  const atlasCanvas = makeCanvas(atlasW, atlasH)
  const atlasCtx = atlasCanvas.getContext('2d')

  const panels = chars.map((ch, idx) => {
    const c = makeCanvas(w, h)
    const ctx = c.getContext('2d')
    const rand = createPrng(6000 + idx * 137)

    const grad = ctx.createLinearGradient(0, 0, 0, h)
    grad.addColorStop(0, '#AE2519')
    grad.addColorStop(0.14, '#C62F20')
    grad.addColorStop(0.85, '#BC2A1B')
    grad.addColorStop(1, '#9E2115')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)

    for (let x = 0; x < w; x += 3) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(245, 150, 120, 0.09)' : 'rgba(75, 12, 8, 0.11)'
      ctx.fillRect(x, 0, 1.4, h)
    }
    for (let y = 0; y < h; y += 3) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(245, 155, 125, 0.07)' : 'rgba(65, 10, 6, 0.10)'
      ctx.fillRect(0, y, w, 1.4)
    }

    ctx.fillStyle = 'rgba(42, 8, 6, 0.35)'
    ctx.fillRect(0, 42, w, 3)
    ctx.strokeStyle = 'rgba(240, 210, 195, 0.25)'
    ctx.setLineDash([6, 5])
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(8, 36)
    ctx.lineTo(w - 8, 36)
    ctx.stroke()
    ctx.setLineDash([])

    ctx.fillStyle = 'rgba(48, 8, 6, 0.24)'
    ctx.fillRect(0, 0, 6, h)
    ctx.fillRect(w - 6, 0, 6, h)
    ctx.fillRect(0, h - 8, w, 8)
    const hemWear = ctx.createLinearGradient(0, h - 28, 0, h)
    hemWear.addColorStop(0, 'rgba(245, 195, 165, 0)')
    hemWear.addColorStop(1, 'rgba(245, 195, 165, 0.14)')
    ctx.fillStyle = hemWear
    ctx.fillRect(6, h - 28, w - 12, 20)
    for (let k = 0; k < 24; k += 1) {
      ctx.fillStyle = 'rgba(240, 200, 175, 0.12)'
      ctx.fillRect(8 + rand() * (w - 16), h - 10 + rand() * 8, 1.5 + rand() * 3, 2)
    }

    ctx.save()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '800 156px "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", sans-serif'
    ctx.fillStyle = 'rgba(22, 16, 15, 0.22)'
    ctx.fillText(ch, w / 2 + 2, h * 0.55 + 2)
    ctx.fillStyle = '#181414'
    ctx.fillText(ch, w / 2, h * 0.55)
    ctx.restore()

    drawTileToAtlas(atlasCtx, c, idx, 0, w, h, 4)

    return register(c, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso })
  })

  return {
    norenPanels: panels,
    norenAtlas: register(atlasCanvas, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso }),
    norenBump: null,
    norenNormal: register(cNormal, { colorSpace: THREE.NoColorSpace, repeat: false, aniso }),
    norenRoughness: register(cRough, { colorSpace: THREE.NoColorSpace, repeat: false, aniso }),
  }
}

function buildChochin(register, aniso) {
  const w = 512
  const h = 512
  const cColor = makeCanvas(w, h)
  const ctx = cColor.getContext('2d')
  const cEmissive = makeCanvas(w, h)
  const eCtx = cEmissive.getContext('2d')
  const cBump = makeCanvas(256, 256)
  const bCtx = cBump.getContext('2d')

  const bg = ctx.createLinearGradient(0, 0, 0, h)
  bg.addColorStop(0, '#9B1C12')
  bg.addColorStop(0.2, '#DB2F1D')
  bg.addColorStop(0.5, '#ED3D22')
  bg.addColorStop(0.8, '#D72B1A')
  bg.addColorStop(1, '#941910')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)

  const eBg = eCtx.createLinearGradient(0, 0, 0, h)
  eBg.addColorStop(0, '#4A0C06')
  eBg.addColorStop(0.22, '#CF3318')
  eBg.addColorStop(0.5, '#F24D22')
  eBg.addColorStop(0.78, '#CA2E16')
  eBg.addColorStop(1, '#440B05')
  eCtx.fillStyle = eBg
  eCtx.fillRect(0, 0, w, h)

  bCtx.fillStyle = '#707070'
  bCtx.fillRect(0, 0, 256, 256)

  const ribCount = 14
  for (let i = 0; i < ribCount; i += 1) {
    const y = (i + 0.5) * (h / ribCount)
    ctx.fillStyle = 'rgba(46, 8, 5, 0.55)'
    ctx.fillRect(0, y - 2, w, 4)
    eCtx.fillStyle = 'rgba(20, 4, 2, 0.72)'
    eCtx.fillRect(0, y - 2, w, 4)

    const hy = (i + 0.5) * (256 / ribCount)
    const rGrad = bCtx.createLinearGradient(0, hy - 5, 0, hy + 5)
    rGrad.addColorStop(0, '#505050')
    rGrad.addColorStop(0.5, '#F0F0F0')
    rGrad.addColorStop(1, '#505050')
    bCtx.fillStyle = rGrad
    bCtx.fillRect(0, hy - 5, 256, 10)
  }

  ctx.fillStyle = '#181311'
  ctx.fillRect(0, 0, w, 34)
  ctx.fillRect(0, h - 34, w, 34)
  eCtx.fillStyle = '#000000'
  eCtx.fillRect(0, 0, w, 34)
  eCtx.fillRect(0, h - 34, w, 34)

  const chars = ['ら', 'ー', 'め', 'ん']
  ;[w * 0.25, w * 0.75].forEach((cx) => {
    chars.forEach((ch, idx) => {
      const cy = 128 + idx * 82
      ctx.save()
      ctx.font = '800 58px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#171110'
      ctx.fillText(ch, cx, cy)
      ctx.restore()

      eCtx.save()
      eCtx.font = '800 58px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif'
      eCtx.textAlign = 'center'
      eCtx.textBaseline = 'middle'
      eCtx.fillStyle = '#120806'
      eCtx.fillText(ch, cx, cy)
      eCtx.restore()
    })
  })

  return {
    map: register(cColor, { colorSpace: THREE.SRGBColorSpace, repeat: true, aniso }),
    emissiveMap: register(cEmissive, { colorSpace: THREE.SRGBColorSpace, repeat: true, aniso }),
    bumpMap: register(cBump, { colorSpace: THREE.NoColorSpace, repeat: true, aniso }),
  }
}

function drawTileToAtlas(aCtx, srcCanvas, col, row, slotW, slotH, pad) {
  const sx = col * slotW
  const sy = row * slotH
  const ix = sx + pad
  const iy = sy + pad
  const innerW = slotW - pad * 2
  const innerH = slotH - pad * 2
  const sw = srcCanvas.width
  const sh = srcCanvas.height

  aCtx.drawImage(srcCanvas, 0, 0, sw, sh, ix, iy, innerW, innerH)
  aCtx.drawImage(srcCanvas, 0, 0, sw, 1, ix, sy, innerW, pad)
  aCtx.drawImage(srcCanvas, 0, sh - 1, sw, 1, ix, iy + innerH, innerW, pad)
  aCtx.drawImage(srcCanvas, 0, 0, 1, sh, sx, iy, pad, innerH)
  aCtx.drawImage(srcCanvas, sw - 1, 0, 1, sh, ix + innerW, iy, pad, innerH)
  aCtx.drawImage(srcCanvas, 0, 0, 1, 1, sx, sy, pad, pad)
  aCtx.drawImage(srcCanvas, sw - 1, 0, 1, 1, ix + innerW, sy, pad, pad)
  aCtx.drawImage(srcCanvas, 0, sh - 1, 1, 1, sx, iy + innerH, pad, pad)
  aCtx.drawImage(srcCanvas, sw - 1, sh - 1, 1, 1, ix + innerW, iy + innerH, pad, pad)
}

function computeAtlasUvRect(atlasW, atlasH, col, row, slotW, slotH, pad) {
  const ix = col * slotW + pad
  const iy = row * slotH + pad
  const innerW = slotW - pad * 2
  const innerH = slotH - pad * 2
  const u0 = ix / atlasW
  const u1 = (ix + innerW) / atlasW
  const v0 = 1 - (iy + innerH) / atlasH
  const v1 = 1 - iy / atlasH
  return {
    u0,
    v0,
    u1,
    v1,
    uOffset: u0,
    vOffset: v0,
    uScale: u1 - u0,
    vScale: v1 - v0,
  }
}

const BOOK_SPINE_ATLAS_W = 2048
const BOOK_SPINE_ATLAS_H = 2048
const BOOK_SPINE_COLS = 8
const BOOK_SPINE_SLOT_W = 256
const BOOK_SPINE_SLOT_H = 512
const BOOK_SPINE_PAD = 4

export function getBookSpineUvRect(spineIndex) {
  const total = Math.max(1, LEFT_BOOKS.length + RIGHT_BOOKS.length)
  const idx = ((Math.trunc(Number(spineIndex) || 0) % total) + total) % total
  const col = idx % BOOK_SPINE_COLS
  const row = Math.floor(idx / BOOK_SPINE_COLS)
  return {
    atlasIndex: 0,
    slotIndex: idx,
    col,
    row,
    ...computeAtlasUvRect(
      BOOK_SPINE_ATLAS_W,
      BOOK_SPINE_ATLAS_H,
      col,
      row,
      BOOK_SPINE_SLOT_W,
      BOOK_SPINE_SLOT_H,
      BOOK_SPINE_PAD
    ),
  }
}

const POSTER_ATLAS_W = 1024
const POSTER_ATLAS_H = 1024
const POSTER_COLS = 2
const POSTER_SLOT_W = 512
const POSTER_SLOT_H = 512
const POSTER_PAD = 4

export function getPosterUvRect(index) {
  const idx = ((Math.trunc(Number(index) || 0) % 3) + 3) % 3
  const col = idx % POSTER_COLS
  const row = Math.floor(idx / POSTER_COLS)
  return {
    index: idx,
    col,
    row,
    ...computeAtlasUvRect(
      POSTER_ATLAS_W,
      POSTER_ATLAS_H,
      col,
      row,
      POSTER_SLOT_W,
      POSTER_SLOT_H,
      POSTER_PAD
    ),
  }
}

const STALL_ATLAS_W = 1024
const STALL_ATLAS_H = 256
const STALL_SLOT_W = 256
const STALL_SLOT_H = 256
const STALL_PAD = 4

export function getStallMarkerUvRect(index) {
  const idx = ((Math.trunc(Number(index) || 0) % 3) + 3) % 3
  return {
    index: idx,
    col: idx,
    row: 0,
    ...computeAtlasUvRect(STALL_ATLAS_W, STALL_ATLAS_H, idx, 0, STALL_SLOT_W, STALL_SLOT_H, STALL_PAD),
  }
}

const KIFUDA_ATLAS_W = 1024
const KIFUDA_ATLAS_H = 512
const KIFUDA_SLOT_W = 200
const KIFUDA_SLOT_H = 512
const KIFUDA_PAD = 4

export function getKifudaUvRect(index) {
  const count = Math.max(1, KIFUDA_ITEMS.length)
  const idx = ((Math.trunc(Number(index) || 0) % count) + count) % count
  return {
    index: idx,
    col: idx,
    row: 0,
    ...computeAtlasUvRect(KIFUDA_ATLAS_W, KIFUDA_ATLAS_H, idx, 0, KIFUDA_SLOT_W, KIFUDA_SLOT_H, KIFUDA_PAD),
  }
}

function buildStallMarkers(register, aniso) {
  const labels = ['3', '2', '1']
  const atlasCanvas = makeCanvas(STALL_ATLAS_W, STALL_ATLAS_H)
  const aCtx = atlasCanvas.getContext('2d')

  const stallMarkers = labels.map((num, idx) => {
    const w = 256
    const h = 256
    const c = makeCanvas(w, h)
    const ctx = c.getContext('2d')
    const rand = createPrng(7100 + idx * 59)

    const grad = ctx.createLinearGradient(0, 0, w, h)
    grad.addColorStop(0, '#6E4126')
    grad.addColorStop(0.5, '#5E361E')
    grad.addColorStop(1, '#4C2B17')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)

    for (let i = 0; i < 40; i += 1) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(30, 14, 6, 0.14)' : 'rgba(155, 102, 62, 0.12)'
      ctx.fillRect(rand() * w, 0, 2 + rand() * 3, h)
    }

    ctx.strokeStyle = 'rgba(232, 206, 168, 0.35)'
    ctx.lineWidth = 6
    ctx.strokeRect(12, 12, w - 24, h - 24)

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '700 144px "Space Grotesk", Georgia, serif'
    ctx.fillStyle = 'rgba(20, 10, 4, 0.45)'
    ctx.fillText(num, w / 2 + 3, h / 2 + 7)
    ctx.fillStyle = '#F3E7D2'
    ctx.fillText(num, w / 2, h / 2 + 3)

    drawTileToAtlas(aCtx, c, idx, 0, STALL_SLOT_W, STALL_SLOT_H, STALL_PAD)

    return register(c, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso })
  })

  const stallMarkersAtlas = register(atlasCanvas, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso })
  return { stallMarkers, stallMarkersAtlas }
}

function buildKifuda(register, aniso) {
  const atlasCanvas = makeCanvas(KIFUDA_ATLAS_W, KIFUDA_ATLAS_H)
  const aCtx = atlasCanvas.getContext('2d')

  const kifuda = KIFUDA_ITEMS.map((item, idx) => {
    const w = 192
    const h = 512
    const c = makeCanvas(w, h)
    const ctx = c.getContext('2d')
    const rand = createPrng(8200 + idx * 71)

    const grad = ctx.createLinearGradient(0, 0, w, 0)
    grad.addColorStop(0, '#C79F6D')
    grad.addColorStop(0.5, '#D7B282')
    grad.addColorStop(1, '#BE9563')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)

    for (let i = 0; i < 45; i += 1) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(130, 88, 42, 0.12)' : 'rgba(248, 224, 188, 0.12)'
      ctx.fillRect(rand() * w, 0, 1.5 + rand() * 2, h)
    }

    ctx.strokeStyle = '#733822'
    ctx.lineWidth = 4
    ctx.strokeRect(12, 16, w - 24, h - 32)

    ctx.fillStyle = '#2B1B12'
    ctx.beginPath()
    ctx.arc(w / 2, 34, 8, 0, Math.PI * 2)
    ctx.fill()

    const jpText = item.jp || item.kanji
    const chars = [...jpText]
    const charStep = chars.length >= 5 ? 50 : 60
    const startY = chars.length >= 5 ? 88 : 98
    ctx.fillStyle = '#1E1612'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `700 ${chars.length >= 5 ? 38 : 42}px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif`
    chars.forEach((ch, ci) => {
      ctx.fillText(ch, w / 2, startY + ci * charStep)
    })

    // Divider + crisp section label
    ctx.strokeStyle = 'rgba(115, 56, 34, 0.55)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(26, h - 102)
    ctx.lineTo(w - 26, h - 102)
    ctx.stroke()

    const labelText = (item.label || item.romaji || '').toUpperCase()
    let fontSize = 24
    ctx.font = `800 ${fontSize}px "Space Grotesk", "Inter", system-ui, sans-serif`
    while (fontSize > 14 && ctx.measureText(labelText).width > w - 34) {
      fontSize -= 1
      ctx.font = `800 ${fontSize}px "Space Grotesk", "Inter", system-ui, sans-serif`
    }
    ctx.fillStyle = '#9E2419'
    ctx.fillText(labelText, w / 2, h - 60)

    drawTileToAtlas(aCtx, c, idx, 0, KIFUDA_SLOT_W, KIFUDA_SLOT_H, KIFUDA_PAD)

    return register(c, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso })
  })

  const kifudaAtlas = register(atlasCanvas, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso })
  return { kifuda, kifudaAtlas }
}

function makeBookGrainOverlay(w, h) {
  const c = makeCanvas(w, h)
  const ctx = c.getContext('2d')
  const rand = createPrng(9301)
  for (let i = 0; i < 300; i += 1) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 255, 255, 0.028)' : 'rgba(0, 0, 0, 0.045)'
    ctx.fillRect(rand() * w, rand() * h, 2 + rand() * 8, 1.5)
  }
  return c
}

function createBookSpinesBuilder(register, aniso) {
  const ATLAS_W = BOOK_SPINE_ATLAS_W
  const ATLAS_H = BOOK_SPINE_ATLAS_H
  const COLS = BOOK_SPINE_COLS
  const SLOT_W = BOOK_SPINE_SLOT_W // 256
  const SLOT_H = BOOK_SPINE_SLOT_H // 512
  const PAD = BOOK_SPINE_PAD

  const w = 512
  const h = 1024
  const hw = 128
  const hh = 256
  const books = [...LEFT_BOOKS, ...RIGHT_BOOKS]
  const randCloth = createPrng(9317)

  const atlasCanvases = [makeCanvas(ATLAS_W, ATLAS_H)]
  const atlasContexts = atlasCanvases.map((canvas) => canvas.getContext('2d'))
  const spineScratch = makeCanvas(w, h)
  const ctx = spineScratch.getContext('2d')
  const grainOverlay = makeBookGrainOverlay(w, h)
  const bookSpineAtlasLayout = new Array(books.length)

  let clothNormalTex = null
  let clothRoughnessTex = null

  const buildClothMaps = () => {
    // Shared aged cloth linen bump & roughness map at 128x256
    const cBump = makeCanvas(hw, hh)
    const bCtx = getCpuContext(cBump)
    const cRough = makeCanvas(hw, hh)
    const rCtx = cRough.getContext('2d')

    bCtx.fillStyle = '#808080'
    bCtx.fillRect(0, 0, hw, hh)
    rCtx.fillStyle = 'rgb(199, 199, 199)'
    rCtx.fillRect(0, 0, hw, hh)

    for (let x = 0; x < hw; x += 2) {
      const high = x % 4 === 0
      bCtx.fillStyle = high ? 'rgba(210, 210, 210, 0.28)' : 'rgba(60, 60, 60, 0.28)'
      bCtx.fillRect(x, 0, 1, hh)

      rCtx.fillStyle = high ? 'rgba(182, 182, 182, 0.35)' : 'rgba(216, 216, 216, 0.35)'
      rCtx.fillRect(x, 0, 1, hh)
    }
    for (let y = 0; y < hh; y += 2) {
      const high = y % 4 === 0
      bCtx.fillStyle = high ? 'rgba(202, 202, 202, 0.24)' : 'rgba(68, 68, 68, 0.24)'
      bCtx.fillRect(0, y, hw, 1)

      rCtx.fillStyle = high ? 'rgba(186, 186, 186, 0.32)' : 'rgba(214, 214, 214, 0.32)'
      rCtx.fillRect(0, y, hw, 1)
    }

    // Spine hinge crease grooves & micro-cracks
    bCtx.fillStyle = '#303030'
    bCtx.fillRect(6.5, 0, 2, hh)
    bCtx.fillRect(hw - 8.5, 0, 2, hh)
    rCtx.fillStyle = 'rgb(232, 232, 232)'
    rCtx.fillRect(6, 0, 3, hh)
    rCtx.fillRect(hw - 9, 0, 3, hh)

    for (let c = 0; c < 38; c += 1) {
      const side = c % 2 === 0 ? 7.25 : hw - 7.25
      const cy = 5 + randCloth() * (hh - 10)
      const ch = 3 + randCloth() * 8
      bCtx.strokeStyle = 'rgba(24, 24, 24, 0.55)'
      bCtx.lineWidth = 0.8
      bCtx.beginPath()
      bCtx.moveTo(side + (randCloth() - 0.5) * 1.5, cy)
      bCtx.lineTo(side + (randCloth() - 0.5) * 1.5, cy + ch)
      bCtx.stroke()
    }

    // Subtle shelf-wear scuffing at top/bottom caps
    rCtx.fillStyle = 'rgb(164, 164, 164)'
    rCtx.fillRect(0, 0, hw, 9)
    rCtx.fillRect(0, hh - 10, hw, 10)

    const cNormal = buildNormalFromHeight(cBump, 2.4, false)
    clothNormalTex = register(cNormal, { colorSpace: THREE.NoColorSpace, repeat: false, aniso })
    clothRoughnessTex = register(cRough, { colorSpace: THREE.NoColorSpace, repeat: false, aniso })
  }

  const renderBook = (idx) => {
    const book = books[idx]
    const rand = createPrng(9300 + idx * 97)

    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = book.palette
    ctx.fillRect(0, 0, w, h)

    const cylShade = ctx.createLinearGradient(0, 0, w, 0)
    cylShade.addColorStop(0, 'rgba(0, 0, 0, 0.34)')
    cylShade.addColorStop(0.16, 'rgba(255, 255, 255, 0.08)')
    cylShade.addColorStop(0.5, 'rgba(255, 255, 255, 0.04)')
    cylShade.addColorStop(0.86, 'rgba(0, 0, 0, 0.08)')
    cylShade.addColorStop(1, 'rgba(0, 0, 0, 0.38)')
    ctx.fillStyle = cylShade
    ctx.fillRect(0, 0, w, h)

    ctx.drawImage(grainOverlay, 0, 0)

    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)'
    ctx.fillRect(26, 0, 4, h)
    ctx.fillRect(w - 30, 0, 4, h)
    for (let k = 0; k < 20; k += 1) {
      const hx = k % 2 === 0 ? 28 : w - 28
      const hy = 30 + rand() * (h - 60)
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)'
      ctx.lineWidth = 1.1
      ctx.beginPath()
      ctx.moveTo(hx - 3, hy)
      ctx.lineTo(hx + 3, hy + 10 + rand() * 18)
      ctx.stroke()
    }

    const wearTint = book.lightText ? 'rgba(235, 224, 205, 0.14)' : 'rgba(65, 52, 40, 0.14)'
    const topWear = ctx.createLinearGradient(0, 0, 0, 34)
    topWear.addColorStop(0, wearTint)
    topWear.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = topWear
    ctx.fillRect(0, 0, w, 34)

    const botWear = ctx.createLinearGradient(0, h - 38, 0, h)
    botWear.addColorStop(0, 'rgba(0, 0, 0, 0)')
    botWear.addColorStop(1, wearTint)
    ctx.fillStyle = botWear
    ctx.fillRect(0, h - 38, w, 38)

    for (let s = 0; s < 26; s += 1) {
      const sy = s % 2 === 0 ? rand() * 26 : h - 32 + rand() * 28
      ctx.fillStyle = wearTint
      ctx.fillRect(36 + rand() * (w - 72), sy, 8 + rand() * 28, 1.5)
    }

    const primaryText = book.lightText ? '#F3EEE4' : '#1E1B18'
    const secondaryText = book.lightText ? 'rgba(243, 238, 228, 0.72)' : 'rgba(30, 27, 24, 0.72)'

    if (book.layout === 'illustrated') {
      ctx.fillStyle = '#2C513B'
      for (let k = 0; k < 10; k += 1) {
        ctx.beginPath()
        ctx.ellipse(60 + k * 42, 46 + (k % 2) * 18, 18, 30, (k % 2 === 0 ? 0.5 : -0.5), 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.fillStyle = '#D94B38'
      ctx.beginPath()
      ctx.arc(w / 2, 86, 18, 0, Math.PI * 2)
      ctx.fill()
    } else if (book.layout === 'classic' || book.layout === 'editorial') {
      ctx.fillStyle = book.accent
      ctx.fillRect(0, 48, w, 14)
      ctx.fillRect(0, 856, w, 8)
    } else {
      ctx.fillStyle = book.accent
      ctx.fillRect(48, 52, w - 96, 8)
      ctx.fillRect(48, 856, w - 96, 5)
    }

    ctx.save()
    ctx.translate(w / 2, h / 2)
    ctx.rotate(-Math.PI / 2)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    const titleFamily = book.layout === 'serif' || book.layout === 'classic'
      ? 'Georgia, "Times New Roman", serif'
      : '"Space Grotesk", "Inter", system-ui, sans-serif'

    let titleSize = book.layout === 'serif' || book.layout === 'classic' ? 54 : 50
    ctx.font = `700 ${titleSize}px ${titleFamily}`
    while (titleSize > 24 && ctx.measureText(book.title).width > 520) {
      titleSize -= 2
      ctx.font = `700 ${titleSize}px ${titleFamily}`
    }
    ctx.fillStyle = primaryText
    ctx.fillText(book.title, 120, -16, 530)

    let subSize = 26
    ctx.font = `600 ${subSize}px "Space Grotesk", system-ui, sans-serif`
    while (subSize > 16 && ctx.measureText(book.subtitle).width > 465) {
      subSize -= 1
      ctx.font = `600 ${subSize}px "Space Grotesk", system-ui, sans-serif`
    }
    ctx.fillStyle = book.accent
    ctx.fillText(book.subtitle, 120, 26, 475)

    let authorSize = 20
    ctx.font = `500 ${authorSize}px "JetBrains Mono", monospace`
    while (authorSize > 13 && ctx.measureText(book.author).width > 126) {
      authorSize -= 1
      ctx.font = `500 ${authorSize}px "JetBrains Mono", monospace`
    }
    ctx.fillStyle = secondaryText
    ctx.fillText(book.author, -262, 2, 130)
    ctx.restore()

    ctx.save()
    ctx.strokeStyle = primaryText
    ctx.lineWidth = 4
    ctx.strokeRect(108, 882, w - 216, 82)
    ctx.fillStyle = primaryText
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    let pubSize = 30
    ctx.font = `700 ${pubSize}px "Space Grotesk", sans-serif`
    while (pubSize > 18 && ctx.measureText(book.publisher).width > w - 248) {
      pubSize -= 2
      ctx.font = `700 ${pubSize}px "Space Grotesk", sans-serif`
    }
    ctx.fillText(book.publisher, w / 2, 923, w - 240)
    ctx.restore()

    const uvRect = getBookSpineUvRect(idx)
    const aCtx = atlasContexts[uvRect.atlasIndex]
    drawTileToAtlas(aCtx, spineScratch, uvRect.col, uvRect.row, SLOT_W, SLOT_H, PAD)
    bookSpineAtlasLayout[idx] = uvRect
  }

  const finalize = () => {
    const bookSpineAtlases = atlasCanvases.map((atlasCanvas) =>
      register(atlasCanvas, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso })
    )
    return {
      bookSpineAtlases,
      bookSpineAtlasLayout,
      clothBump: null,
      clothNormal: clothNormalTex,
      clothRoughness: clothRoughnessTex,
    }
  }

  return {
    totalBooks: books.length,
    buildClothMaps,
    renderBook,
    finalize,
  }
}

function buildBookSpines(register, aniso) {
  const builder = createBookSpinesBuilder(register, aniso)
  builder.buildClothMaps()
  for (let i = 0; i < builder.totalBooks; i += 1) {
    builder.renderBook(i)
  }
  return builder.finalize()
}

function buildPageEdges(register, aniso) {
  const w = 256
  const h = 512
  const cColor = makeCanvas(w, h)
  const ctx = cColor.getContext('2d')
  const cBump = makeCanvas(128, 256)
  const bCtx = cBump.getContext('2d')
  const rand = createPrng(101010)

  ctx.fillStyle = '#E8DFCC'
  ctx.fillRect(0, 0, w, h)
  bCtx.fillStyle = '#888888'
  bCtx.fillRect(0, 0, 128, 256)

  for (let x = 0; x < w; x += 2) {
    const shade = Math.round((rand() - 0.5) * 26)
    ctx.fillStyle = `rgb(${232 + shade}, ${222 + shade}, ${201 + shade})`
    ctx.fillRect(x, 0, 1.5, h)

    const bv = 100 + Math.round(rand() * 80)
    bCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`
    bCtx.fillRect(x * 0.5, 0, 1, 256)
  }

  return {
    map: register(cColor, { colorSpace: THREE.SRGBColorSpace, repeat: true, aniso }),
    bumpMap: register(cBump, { colorSpace: THREE.NoColorSpace, repeat: true, aniso }),
  }
}

function buildWashiMenu(register, aniso) {
  const w = 1024
  const h = 1440
  const hw = 128
  const hh = 180
  const cColor = makeCanvas(w, h)
  const ctx = cColor.getContext('2d')
  const cBump = makeCanvas(hw, hh)
  const bCtx = getCpuContext(cBump)
  const cRough = makeCanvas(hw, hh)
  const rCtx = cRough.getContext('2d')
  const rand = createPrng(121212)

  // Warm cream handmade washi paper (1024x1440 crisp typography)
  const bg = ctx.createLinearGradient(0, 0, w, h)
  bg.addColorStop(0, '#F5EFE2')
  bg.addColorStop(0.5, '#F2E9D8')
  bg.addColorStop(1, '#EADEC9')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)

  bCtx.fillStyle = '#848484'
  bCtx.fillRect(0, 0, hw, hh)
  rCtx.fillStyle = 'rgb(214, 214, 214)'
  rCtx.fillRect(0, 0, hw, hh)

  const vignette = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.34, w * 0.5, h * 0.5, h * 0.65)
  vignette.addColorStop(0, 'rgba(182, 146, 98, 0)')
  vignette.addColorStop(0.75, 'rgba(182, 146, 98, 0.06)')
  vignette.addColorStop(1, 'rgba(148, 112, 68, 0.19)')
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, w, h)

  // Mulberry fibers on color canvas
  for (let i = 0; i < 560; i += 1) {
    const x1 = rand() * w
    const y1 = rand() * h
    const ang = rand() * Math.PI * 2
    const len = 8 + rand() * 34
    const lightFiber = rand() > 0.45
    ctx.strokeStyle = lightFiber ? 'rgba(255, 252, 245, 0.5)' : 'rgba(176, 152, 122, 0.18)'
    ctx.lineWidth = 0.8 + rand() * 1.2
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x1 + Math.cos(ang) * len, y1 + Math.sin(ang) * len)
    ctx.stroke()
  }

  // Mulberry fibers on 128x180 height & roughness canvases
  for (let i = 0; i < 240; i += 1) {
    const x1 = rand() * hw
    const y1 = rand() * hh
    const ang = rand() * Math.PI * 2
    const len = 2 + rand() * 6
    const dx = Math.cos(ang) * len
    const dy = Math.sin(ang) * len
    const lightFiber = rand() > 0.45

    const bv = lightFiber ? 156 : 108
    bCtx.strokeStyle = `rgba(${bv}, ${bv}, ${bv}, 0.34)`
    bCtx.lineWidth = 0.7
    bCtx.beginPath()
    bCtx.moveTo(x1, y1)
    bCtx.lineTo(x1 + dx, y1 + dy)
    bCtx.stroke()

    const rv = lightFiber ? 204 : 228
    rCtx.strokeStyle = `rgba(${rv}, ${rv}, ${rv}, 0.38)`
    rCtx.lineWidth = 0.8
    rCtx.beginPath()
    rCtx.moveTo(x1, y1)
    rCtx.lineTo(x1 + dx, y1 + dy)
    rCtx.stroke()
  }

  // Double hairline border frame
  ctx.strokeStyle = '#332924'
  ctx.lineWidth = 3
  ctx.strokeRect(48, 52, w - 96, h - 104)
  ctx.strokeStyle = 'rgba(51, 41, 36, 0.45)'
  ctx.lineWidth = 1.2
  ctx.strokeRect(60, 64, w - 120, h - 128)

  // Header
  ctx.textAlign = 'center'
  ctx.fillStyle = '#201815'
  ctx.font = '700 44px "Hiragino Kaku Gothic ProN", "Yu Gothic", Georgia, serif'
  ctx.fillText('品書  ·  SHIROGANE MENU', w / 2, 162)

  ctx.fillStyle = '#735B4C'
  ctx.font = '500 22px "JetBrains Mono", monospace'
  ctx.fillText('LATE-NIGHT PORTFOLIO COUNTER  ·  PHASE 1', w / 2, 212)

  ctx.strokeStyle = '#B83324'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.moveTo(106, 250)
  ctx.lineTo(w - 106, 250)
  ctx.stroke()

  // 5 Menu Courses
  const startY = 340
  const rowStep = 186
  MENU_COURSES.forEach((course, idx) => {
    const y = startY + idx * rowStep

    ctx.textAlign = 'left'
    ctx.fillStyle = '#1F1714'
    ctx.font = '700 38px "Space Grotesk", Georgia, serif'
    ctx.fillText(course.title, 106, y)

    ctx.textAlign = 'right'
    ctx.fillStyle = '#9E2B1E'
    ctx.font = '600 26px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif'
    ctx.fillText(course.jp, w - 106, y)

    ctx.textAlign = 'left'
    ctx.fillStyle = '#57483E'
    ctx.font = '400 23px "Space Grotesk", system-ui, sans-serif'
    ctx.fillText(course.note, 112, y + 48)

    if (idx < MENU_COURSES.length - 1) {
      ctx.strokeStyle = 'rgba(51, 41, 36, 0.22)'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(106, y + 96)
      ctx.lineTo(w - 106, y + 96)
      ctx.stroke()
    }
  })

  // Red Hanko Seal ("白銀") bottom-right inside frame
  const sealX = w - 216
  const sealY = h - 224
  ctx.save()
  ctx.fillStyle = '#BD281B'
  ctx.fillRect(sealX, sealY, 94, 94)
  ctx.strokeStyle = '#F5EFE2'
  ctx.lineWidth = 3
  ctx.strokeRect(sealX + 7, sealY + 7, 80, 80)
  ctx.fillStyle = '#F5EFE2'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '800 34px "Hiragino Kaku Gothic ProN", serif'
  ctx.fillText('白', sealX + 47, sealY + 32)
  ctx.fillText('銀', sealX + 47, sealY + 66)
  ctx.restore()

  // Slightly satin hanko ink roughness (~0.45 = 115) mapped to 128x180
  const hsx = sealX * 0.125
  const hsy = sealY * 0.125
  const hss = 94 * 0.125
  rCtx.fillStyle = 'rgb(115, 115, 115)'
  rCtx.fillRect(hsx, hsy, hss, hss)
  bCtx.fillStyle = '#929292'
  bCtx.fillRect(hsx, hsy, hss, hss)

  // Footer note
  ctx.textAlign = 'left'
  ctx.fillStyle = '#6E5A4C'
  ctx.font = '500 21px "JetBrains Mono", monospace'
  ctx.fillText('CHEF ON DUTY  ·  PRESS ESC OR CLICK OUTSIDE TO PUT DOWN', 106, h - 156)

  const cNormal = buildNormalFromHeight(cBump, 1.8, false)

  return {
    map: register(cColor, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso }),
    bumpMap: null,
    normalMap: register(cNormal, { colorSpace: THREE.NoColorSpace, repeat: false, aniso }),
    roughnessMap: register(cRough, { colorSpace: THREE.NoColorSpace, repeat: false, aniso }),
  }
}

function buildStainlessSteel(register, aniso) {
  const w = 512
  const h = 512
  const hw = 256
  const hh = 256
  const cColor = makeCanvas(w, h)
  const ctx = cColor.getContext('2d')
  const cBump = makeCanvas(hw, hh)
  const bCtx = getCpuContext(cBump)
  const cRough = makeCanvas(hw, hh)
  const rCtx = cRough.getContext('2d')
  const rand = createPrng(141414)

  const metalGrad = ctx.createLinearGradient(0, 0, w, h)
  metalGrad.addColorStop(0, '#9DA4AB')
  metalGrad.addColorStop(0.45, '#B6BDC4')
  metalGrad.addColorStop(0.7, '#A4ACB3')
  metalGrad.addColorStop(1, '#8D949B')
  ctx.fillStyle = metalGrad
  ctx.fillRect(0, 0, w, h)

  bCtx.fillStyle = '#808080'
  bCtx.fillRect(0, 0, hw, hh)
  rCtx.fillStyle = 'rgb(82, 82, 82)'
  rCtx.fillRect(0, 0, hw, hh)

  for (let i = 0; i < 620; i += 1) {
    const y = rand() * h
    const x = rand() * (w * 0.4)
    const len = w * (0.4 + rand() * 0.6)
    const bright = rand() > 0.5
    ctx.fillStyle = bright
      ? `rgba(236, 242, 248, ${0.04 + rand() * 0.08})`
      : `rgba(54, 58, 64, ${0.04 + rand() * 0.07})`
    ctx.fillRect(x, y, len, 0.8 + rand() * 1.1)

    const hx = x * 0.5
    const hy = y * 0.5
    const hlen = len * 0.5
    const bv = bright ? 150 : 110
    bCtx.fillStyle = `rgba(${bv}, ${bv}, ${bv}, 0.25)`
    bCtx.fillRect(hx, hy, hlen, 0.8)

    const rv = bright ? 68 : 102
    rCtx.fillStyle = `rgba(${rv}, ${rv}, ${rv}, 0.22)`
    rCtx.fillRect(hx, hy, hlen, 0.8)
  }

  const heatSpots = [
    { x: 120, y: 80, r: 125, col: 'rgba(182, 122, 54, 0.16)' },
    { x: 148, y: 92, r: 78, col: 'rgba(68, 78, 138, 0.14)' },
    { x: 390, y: 420, r: 135, col: 'rgba(168, 108, 48, 0.15)' },
    { x: 368, y: 432, r: 85, col: 'rgba(64, 72, 128, 0.13)' },
  ]
  heatSpots.forEach((hs) => {
    const hGrad = ctx.createRadialGradient(hs.x, hs.y, 4, hs.x, hs.y, hs.r)
    hGrad.addColorStop(0, hs.col)
    hGrad.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = hGrad
    ctx.fillRect(hs.x - hs.r, hs.y - hs.r, hs.r * 2, hs.r * 2)
  })

  for (let i = 0; i < 16; i += 1) {
    const sx = rand() * w
    const sy = rand() > 0.5 ? rand() * 88 : h - 88 + rand() * 88
    const sr = 24 + rand() * 52
    const sGrad = ctx.createRadialGradient(sx, sy, 2, sx, sy, sr)
    sGrad.addColorStop(0, 'rgba(24, 22, 20, 0.24)')
    sGrad.addColorStop(1, 'rgba(24, 22, 20, 0)')
    ctx.fillStyle = sGrad
    ctx.fillRect(sx - sr, sy - sr, sr * 2, sr * 2)

    const hsx = sx * 0.5
    const hsy = sy * 0.5
    const hsr = sr * 0.5
    const rSoot = rCtx.createRadialGradient(hsx, hsy, 1, hsx, hsy, hsr)
    rSoot.addColorStop(0, 'rgba(184, 184, 184, 0.45)')
    rSoot.addColorStop(1, 'rgba(184, 184, 184, 0)')
    rCtx.fillStyle = rSoot
    rCtx.fillRect(hsx - hsr, hsy - hsr, hsr * 2, hsr * 2)
  }

  for (let f = 0; f < 56; f += 1) {
    const rx = rand() * w
    const ry = f % 3 === 0 ? 168 + (rand() - 0.5) * 14 : f % 3 === 1 ? 340 + (rand() - 0.5) * 14 : rand() * h
    const rr = 1.2 + rand() * 3.4
    ctx.fillStyle = `rgba(${112 + Math.round(rand() * 34)}, ${52 + Math.round(rand() * 18)}, 24, ${0.18 + rand() * 0.24})`
    ctx.beginPath()
    ctx.arc(rx, ry, rr, 0, Math.PI * 2)
    ctx.fill()

    const hrx = rx * 0.5
    const hry = ry * 0.5
    const hrr = rr * 0.5
    bCtx.fillStyle = 'rgba(72, 72, 72, 0.4)'
    bCtx.fillRect(hrx - hrr, hry - hrr, hrr * 2, hrr * 2)
    rCtx.fillStyle = 'rgba(196, 196, 196, 0.55)'
    rCtx.fillRect(hrx - hrr, hry - hrr, hrr * 2, hrr * 2)
  }

  ;[168, 340].forEach((sy) => {
    ctx.fillStyle = 'rgba(34, 38, 44, 0.55)'
    ctx.fillRect(0, sy, w, 2.5)
    ctx.fillStyle = 'rgba(242, 246, 252, 0.35)'
    ctx.fillRect(0, sy + 2.5, w, 1.5)

    const hsy = sy * 0.5
    bCtx.fillStyle = '#202020'
    bCtx.fillRect(0, hsy, hw, 1.5)
    bCtx.fillStyle = '#CFCFCF'
    bCtx.fillRect(0, hsy + 1.5, hw, 1.0)
    rCtx.fillStyle = 'rgb(168, 168, 168)'
    rCtx.fillRect(0, hsy, hw, 1.8)
  })

  ;[256].forEach((sx) => {
    ctx.fillStyle = 'rgba(34, 38, 44, 0.48)'
    ctx.fillRect(sx, 0, 2, h)
    ctx.fillStyle = 'rgba(242, 246, 252, 0.3)'
    ctx.fillRect(sx + 2, 0, 1.5, h)

    const hsx = sx * 0.5
    bCtx.fillStyle = '#262626'
    bCtx.fillRect(hsx, 0, 1.5, hh)
    rCtx.fillStyle = 'rgb(168, 168, 168)'
    rCtx.fillRect(hsx, 0, 1.5, hh)
  })

  const cNormal = buildNormalFromHeight(cBump, 2.2, true)

  return {
    map: register(cColor, { colorSpace: THREE.SRGBColorSpace, repeat: true, aniso }),
    bumpMap: null,
    normalMap: register(cNormal, { colorSpace: THREE.NoColorSpace, repeat: true, aniso }),
    roughnessMap: register(cRough, { colorSpace: THREE.NoColorSpace, repeat: true, aniso }),
  }
}

function buildCeramicGlaze(register, aniso) {
  const w = 512
  const h = 512
  const hw = 128
  const hh = 128
  const cColor = makeCanvas(w, h)
  const ctx = cColor.getContext('2d')
  const cBump = makeCanvas(hw, hh)
  const bCtx = getCpuContext(cBump)
  const cRough = makeCanvas(hw, hh)
  const rCtx = cRough.getContext('2d')
  const rand = createPrng(161616)

  const baseGrad = ctx.createLinearGradient(0, 0, 0, h)
  baseGrad.addColorStop(0, '#272B36')
  baseGrad.addColorStop(0.22, '#1C2029')
  baseGrad.addColorStop(0.78, '#171B23')
  baseGrad.addColorStop(1, '#23262E')
  ctx.fillStyle = baseGrad
  ctx.fillRect(0, 0, w, h)

  bCtx.fillStyle = '#888888'
  bCtx.fillRect(0, 0, hw, hh)
  rCtx.fillStyle = 'rgb(61, 61, 61)'
  rCtx.fillRect(0, 0, hw, hh)

  for (let i = 0; i < 34; i += 1) {
    const px = rand() * w
    const py = rand() * h
    const pr = 16 + rand() * 42
    const pGrad = ctx.createRadialGradient(px, py, 2, px, py, pr)
    pGrad.addColorStop(0, rand() > 0.5 ? 'rgba(42, 48, 62, 0.22)' : 'rgba(14, 16, 22, 0.26)')
    pGrad.addColorStop(1, 'rgba(26, 30, 40, 0)')
    ctx.fillStyle = pGrad
    ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2)
  }

  for (let f = 0; f < 220; f += 1) {
    const fx = rand() * w
    const fy = rand() * h
    ctx.fillStyle = rand() > 0.45 ? 'rgba(72, 68, 64, 0.25)' : 'rgba(12, 14, 18, 0.3)'
    ctx.fillRect(fx, fy, 1.2 + rand() * 2.2, 1.2 + rand() * 2.2)
  }

  for (let c = 0; c < 115; c += 1) {
    let cx = rand() * w
    let cy = rand() * h
    let ang = rand() * Math.PI * 2
    const segs = 4 + Math.floor(rand() * 4)

    ctx.strokeStyle = rand() > 0.4 ? 'rgba(10, 12, 16, 0.46)' : 'rgba(84, 92, 108, 0.22)'
    ctx.lineWidth = 0.75
    ctx.beginPath()
    ctx.moveTo(cx, cy)

    bCtx.strokeStyle = 'rgba(54, 54, 54, 0.42)'
    bCtx.lineWidth = 0.75
    bCtx.beginPath()
    bCtx.moveTo(cx * 0.25, cy * 0.25)

    rCtx.strokeStyle = 'rgba(142, 142, 142, 0.45)'
    rCtx.lineWidth = 0.85
    rCtx.beginPath()
    rCtx.moveTo(cx * 0.25, cy * 0.25)

    for (let s = 0; s < segs; s += 1) {
      ang += (rand() - 0.5) * 1.15
      const step = 10 + rand() * 22
      cx += Math.cos(ang) * step
      cy += Math.sin(ang) * step
      ctx.lineTo(cx, cy)
      bCtx.lineTo(cx * 0.25, cy * 0.25)
      rCtx.lineTo(cx * 0.25, cy * 0.25)
    }
    ctx.stroke()
    bCtx.stroke()
    rCtx.stroke()
  }

  const topRim = ctx.createLinearGradient(0, 0, 0, 26)
  topRim.addColorStop(0, 'rgba(92, 74, 58, 0.62)')
  topRim.addColorStop(1, 'rgba(92, 74, 58, 0)')
  ctx.fillStyle = topRim
  ctx.fillRect(0, 0, w, 26)

  const botRim = ctx.createLinearGradient(0, h - 22, 0, h)
  botRim.addColorStop(0, 'rgba(84, 68, 54, 0)')
  botRim.addColorStop(1, 'rgba(84, 68, 54, 0.58)')
  ctx.fillStyle = botRim
  ctx.fillRect(0, h - 22, w, 22)

  const rTop = rCtx.createLinearGradient(0, 0, 0, 7)
  rTop.addColorStop(0, 'rgba(156, 156, 156, 0.9)')
  rTop.addColorStop(1, 'rgba(156, 156, 156, 0)')
  rCtx.fillStyle = rTop
  rCtx.fillRect(0, 0, hw, 7)

  const cNormal = buildNormalFromHeight(cBump, 2.0, true)

  return {
    map: register(cColor, { colorSpace: THREE.SRGBColorSpace, repeat: true, aniso }),
    bumpMap: null,
    normalMap: register(cNormal, { colorSpace: THREE.NoColorSpace, repeat: true, aniso }),
    roughnessMap: register(cRough, { colorSpace: THREE.NoColorSpace, repeat: true, aniso }),
  }
}

function buildContactShadow(register) {
  const size = 128
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2)
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)')
  grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.32)')
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  return register(c, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso: 1, mipmaps: false })
}

function buildGlowHalo(register) {
  const size = 256
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')
  const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2)
  grad.addColorStop(0, 'rgba(255, 118, 52, 0.92)')
  grad.addColorStop(0.38, 'rgba(255, 76, 26, 0.45)')
  grad.addColorStop(0.75, 'rgba(220, 46, 12, 0.14)')
  grad.addColorStop(1, 'rgba(220, 46, 12, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  return register(c, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso: 1, mipmaps: false })
}

function buildSteamWisp(register) {
  const size = 128
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')
  const blobs = [
    { x: 64, y: 64, r: 44, a: 0.34 },
    { x: 48, y: 58, r: 30, a: 0.24 },
    { x: 80, y: 70, r: 28, a: 0.24 },
    { x: 62, y: 46, r: 26, a: 0.2 },
  ]
  blobs.forEach((b) => {
    const grad = ctx.createRadialGradient(b.x, b.y, 2, b.x, b.y, b.r)
    grad.addColorStop(0, `rgba(255, 246, 236, ${b.a})`)
    grad.addColorStop(0.6, `rgba(255, 240, 224, ${b.a * 0.4})`)
    grad.addColorStop(1, 'rgba(255, 240, 224, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  })
  return register(c, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso: 1, mipmaps: false })
}

function buildEmberMote(register) {
  const size = 64
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')
  const half = size / 2
  const grad = ctx.createRadialGradient(half, half, 1, half, half, half)
  grad.addColorStop(0, 'rgba(255, 244, 210, 1.0)')
  grad.addColorStop(0.22, 'rgba(255, 198, 108, 0.85)')
  grad.addColorStop(0.55, 'rgba(246, 134, 42, 0.28)')
  grad.addColorStop(1, 'rgba(246, 134, 42, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  return register(c, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso: 1, mipmaps: false })
}

function buildToriiWood(register, aniso) {
  const w = 512
  const h = 512
  const hw = 128
  const hh = 128
  const cColor = makeCanvas(w, h)
  const ctx = cColor.getContext('2d')
  const cBump = makeCanvas(hw, hh)
  const bCtx = getCpuContext(cBump)
  const cRough = makeCanvas(hw, hh)
  const rCtx = cRough.getContext('2d')
  const rand = createPrng(171717)

  const baseGrad = ctx.createLinearGradient(0, 0, w, 0)
  baseGrad.addColorStop(0, '#BC2614')
  baseGrad.addColorStop(0.32, '#D3321B')
  baseGrad.addColorStop(0.68, '#DA381E')
  baseGrad.addColorStop(1, '#B82412')
  ctx.fillStyle = baseGrad
  ctx.fillRect(0, 0, w, h)

  bCtx.fillStyle = '#848484'
  bCtx.fillRect(0, 0, hw, hh)
  rCtx.fillStyle = 'rgb(148, 148, 148)' // ~0.58 base satin lacquer
  rCtx.fillRect(0, 0, hw, hh)

  // Vertical painted wood grain streaks
  for (let i = 0; i < 240; i += 1) {
    const x = rand() * w
    const gw = 0.8 + rand() * 2.4
    const isDark = rand() > 0.44
    ctx.fillStyle = isDark
      ? `rgba(116, 18, 10, ${0.08 + rand() * 0.14})`
      : `rgba(235, 92, 54, ${0.06 + rand() * 0.10})`
    ctx.fillRect(x, 0, gw, h)

    const bv = isDark ? 108 : 152
    bCtx.fillStyle = `rgba(${bv}, ${bv}, ${bv}, 0.24)`
    bCtx.fillRect(x * 0.25, 0, Math.max(0.7, gw * 0.25), hh)

    const rv = isDark ? 176 : 132
    rCtx.fillStyle = `rgba(${rv}, ${rv}, ${rv}, 0.28)`
    rCtx.fillRect(x * 0.25, 0, Math.max(0.7, gw * 0.25), hh)
  }

  // Subtle weather-worn joint patina & sun-aged mottling (roughness kept in 0.48-0.76 -> 122-194)
  for (let i = 0; i < 36; i += 1) {
    const px = rand() * w
    const py = rand() * h
    const pr = 14 + rand() * 38
    const pGrad = ctx.createRadialGradient(px, py, 2, px, py, pr)
    pGrad.addColorStop(0, i % 3 === 0 ? 'rgba(64, 14, 9, 0.16)' : 'rgba(222, 74, 42, 0.10)')
    pGrad.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = pGrad
    ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2)

    const rTarget = i % 3 === 0 ? 190 : 126
    const rGrad = rCtx.createRadialGradient(px * 0.25, py * 0.25, 1, px * 0.25, py * 0.25, pr * 0.25)
    rGrad.addColorStop(0, `rgba(${rTarget}, ${rTarget}, ${rTarget}, 0.6)`)
    rGrad.addColorStop(1, `rgba(${rTarget}, ${rTarget}, ${rTarget}, 0)`)
    rCtx.fillStyle = rGrad
    rCtx.fillRect((px - pr) * 0.25, (py - pr) * 0.25, pr * 0.5, pr * 0.5)
  }

  // Subtle base-joint weathering gradient at top/bottom edges
  const topPatina = ctx.createLinearGradient(0, 0, 0, 44)
  topPatina.addColorStop(0, 'rgba(54, 12, 8, 0.34)')
  topPatina.addColorStop(1, 'rgba(54, 12, 8, 0)')
  ctx.fillStyle = topPatina
  ctx.fillRect(0, 0, w, 44)

  const botPatina = ctx.createLinearGradient(0, h - 54, 0, h)
  botPatina.addColorStop(0, 'rgba(42, 12, 8, 0)')
  botPatina.addColorStop(1, 'rgba(42, 12, 8, 0.38)')
  ctx.fillStyle = botPatina
  ctx.fillRect(0, h - 54, w, 54)

  rCtx.fillStyle = 'rgba(194, 194, 194, 0.65)'
  rCtx.fillRect(0, 0, hw, 10)
  rCtx.fillRect(0, hh - 12, hw, 12)

  const cNormal = buildNormalFromHeight(cBump, 2.2, true)

  return {
    map: register(cColor, { colorSpace: THREE.SRGBColorSpace, repeat: true, aniso }),
    normalMap: register(cNormal, { colorSpace: THREE.NoColorSpace, repeat: true, aniso }),
    roughnessMap: register(cRough, { colorSpace: THREE.NoColorSpace, repeat: true, aniso }),
  }
}

function buildToriiPlaque(register, aniso) {
  const w = 512
  const h = 416
  const cColor = makeCanvas(w, h)
  const ctx = cColor.getContext('2d')
  const cEmissive = makeCanvas(w, h)
  const eCtx = cEmissive.getContext('2d')
  const rand = createPrng(181818)

  // Deep lacquered ebony/cedar tablet
  const bg = ctx.createLinearGradient(0, 0, w, h)
  bg.addColorStop(0, '#1C1613')
  bg.addColorStop(0.5, '#14100E')
  bg.addColorStop(1, '#100C0A')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)

  eCtx.fillStyle = '#060403'
  eCtx.fillRect(0, 0, w, h)

  // Fine dark wood grain
  for (let i = 0; i < 80; i += 1) {
    const x = rand() * w
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 224, 180, 0.03)' : 'rgba(0, 0, 0, 0.16)'
    ctx.fillRect(x, 0, 1.5 + rand() * 2, h)
  }

  // Ornate inner gold border trim
  ctx.strokeStyle = '#C99E4E'
  ctx.lineWidth = 8
  ctx.strokeRect(22, 22, w - 44, h - 44)
  ctx.strokeStyle = 'rgba(232, 194, 114, 0.45)'
  ctx.lineWidth = 2
  ctx.strokeRect(36, 36, w - 72, h - 72)

  eCtx.strokeStyle = '#523A16'
  eCtx.lineWidth = 6
  eCtx.strokeRect(22, 22, w - 44, h - 44)

  // Crisp gold-leaf "白銀" kanji
  const drawKanji = (target, fill, shadow) => {
    target.save()
    target.textAlign = 'center'
    target.textBaseline = 'middle'
    target.font = '900 162px "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", serif'
    if (shadow) {
      target.fillStyle = shadow
      target.fillText('白', w * 0.31 + 3, h * 0.52 + 4)
      target.fillText('銀', w * 0.69 + 3, h * 0.52 + 4)
    }
    target.fillStyle = fill
    target.fillText('白', w * 0.31, h * 0.52)
    target.fillText('銀', w * 0.69, h * 0.52)
    target.restore()
  }

  drawKanji(ctx, '#E5BF73', 'rgba(0, 0, 0, 0.65)')
  drawKanji(eCtx, '#5A4119', null)

  return {
    map: register(cColor, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso }),
    emissiveMap: register(cEmissive, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso }),
  }
}

function buildKomainuGranite(register, aniso) {
  const w = 512
  const h = 512
  const hw = 256
  const hh = 256
  const cColor = makeCanvas(w, h)
  const ctx = getCpuContext(cColor)
  const cBump = makeCanvas(hw, hh)
  const bCtx = getCpuContext(cBump)
  const cRough = makeCanvas(hw, hh)
  const rCtx = getCpuContext(cRough)
  const rand = createPrng(191919)

  // Pale weathered Japanese granite base
  const grad = ctx.createLinearGradient(0, 0, 0, h)
  grad.addColorStop(0, '#B9B6AE')
  grad.addColorStop(0.55, '#AEABA2')
  grad.addColorStop(1, '#96938B')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, w, h)

  bCtx.fillStyle = '#848484'
  bCtx.fillRect(0, 0, hw, hh)
  rCtx.fillStyle = 'rgb(212, 212, 212)' // ~0.83 base rough stone
  rCtx.fillRect(0, 0, hw, hh)

  // Subtle mineral clouding & weathered patina
  for (let i = 0; i < 65; i += 1) {
    const px = rand() * w
    const py = rand() * h
    const pr = 18 + rand() * 52
    const isDark = rand() > 0.42
    const pGrad = ctx.createRadialGradient(px, py, 2, px, py, pr)
    pGrad.addColorStop(0, isDark ? 'rgba(54, 57, 60, 0.18)' : 'rgba(222, 219, 210, 0.16)')
    pGrad.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = pGrad
    ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2)

    const rTarget = isDark ? 236 : 188
    const rGrad = rCtx.createRadialGradient(px * 0.5, py * 0.5, 1, px * 0.5, py * 0.5, pr * 0.5)
    rGrad.addColorStop(0, `rgba(${rTarget}, ${rTarget}, ${rTarget}, 0.55)`)
    rGrad.addColorStop(1, `rgba(${rTarget}, ${rTarget}, ${rTarget}, 0)`)
    rCtx.fillStyle = rGrad
    rCtx.fillRect((px - pr) * 0.5, (py - pr) * 0.5, pr, pr)
  }

  // Dense salt-and-pepper granite flecks via direct Uint32Array writes
  const flecks = ['#36393D', '#4A4D4E', '#6C6E6B', '#D6D4CC', '#C4C1B8', '#8F8D84'].map(hexToPackedRgba)
  const cImg = ctx.getImageData(0, 0, w, h)
  const c32 = new Uint32Array(cImg.data.buffer)
  const bImg = bCtx.getImageData(0, 0, hw, hh)
  const b32 = new Uint32Array(bImg.data.buffer)
  const rImg = rCtx.getImageData(0, 0, hw, hh)
  const r32 = new Uint32Array(rImg.data.buffer)

  for (let i = 0; i < 5200; i += 1) {
    const fx = (rand() * w) | 0
    const fy = (rand() * h) | 0
    const sz = Math.max(1, (1 + rand() * 2.4) | 0)
    const col32 = flecks[(rand() * flecks.length) | 0]
    const xEnd = Math.min(w, fx + sz)
    const yEnd = Math.min(h, fy + sz)
    for (let yy = fy; yy < yEnd; yy += 1) {
      const row = yy * w
      for (let xx = fx; xx < xEnd; xx += 1) {
        c32[row + xx] = col32
      }
    }

    if ((i & 1) === 0) {
      const bv = 92 + ((rand() * 88) | 0)
      const rv = 184 + ((rand() * 56) | 0) // 0.72 - 0.94
      const bCol = packRgba(bv, bv, bv, 255)
      const rCol = packRgba(rv, rv, rv, 255)
      const hfx = fx >> 1
      const hfy = fy >> 1
      const hsz = sz >= 2 ? 2 : 1
      const hxEnd = Math.min(hw, hfx + hsz)
      const hyEnd = Math.min(hh, hfy + hsz)
      for (let yy = hfy; yy < hyEnd; yy += 1) {
        const row = yy * hw
        for (let xx = hfx; xx < hxEnd; xx += 1) {
          b32[row + xx] = bCol
          r32[row + xx] = rCol
        }
      }
    }
  }

  ctx.putImageData(cImg, 0, 0)
  bCtx.putImageData(bImg, 0, 0)
  rCtx.putImageData(rImg, 0, 0)

  const cNormal = buildNormalFromHeight(cBump, 2.5, true)

  return {
    map: register(cColor, { colorSpace: THREE.SRGBColorSpace, repeat: true, aniso }),
    normalMap: register(cNormal, { colorSpace: THREE.NoColorSpace, repeat: true, aniso }),
    roughnessMap: register(cRough, { colorSpace: THREE.NoColorSpace, repeat: true, aniso }),
  }
}

function buildKomainuPedestal(register, aniso) {
  const w = 512
  const h = 512
  const hw = 256
  const hh = 256
  const rand = createPrng(202020)

  // 1) Recessed front shaft tablet engraved with "献"
  const cShaft = makeCanvas(w, h)
  const sCtx = getCpuContext(cShaft)
  const cShaftBump = makeCanvas(hw, hh)
  const sbCtx = getCpuContext(cShaftBump)
  const cShaftRough = makeCanvas(hw, hh)
  const srCtx = cShaftRough.getContext('2d')

  const sGrad = sCtx.createLinearGradient(0, 0, 0, h)
  sGrad.addColorStop(0, '#9E9C94')
  sGrad.addColorStop(0.25, '#B4B1A8')
  sGrad.addColorStop(0.8, '#A5A29A')
  sGrad.addColorStop(1, '#797770')
  sCtx.fillStyle = sGrad
  sCtx.fillRect(0, 0, w, h)

  sbCtx.fillStyle = '#8C8C8C'
  sbCtx.fillRect(0, 0, hw, hh)
  srCtx.fillStyle = 'rgb(214, 214, 214)'
  srCtx.fillRect(0, 0, hw, hh)

  // Damp moss/lichen wash near top & bottom of shaft
  const topDamp = sCtx.createLinearGradient(0, 0, 0, 68)
  topDamp.addColorStop(0, 'rgba(34, 38, 36, 0.55)')
  topDamp.addColorStop(1, 'rgba(34, 38, 36, 0)')
  sCtx.fillStyle = topDamp
  sCtx.fillRect(0, 0, w, 68)

  const botDamp = sCtx.createLinearGradient(0, h - 76, 0, h)
  botDamp.addColorStop(0, 'rgba(30, 34, 32, 0)')
  botDamp.addColorStop(1, 'rgba(30, 34, 32, 0.62)')
  sCtx.fillStyle = botDamp
  sCtx.fillRect(0, h - 76, w, 76)

  // Salt-and-pepper granite speckles on shaft via direct Uint32Array writes
  const sFlecks = ['#34373A', '#4F5253', '#737470', '#D4D2CA', '#BDBAB0'].map(hexToPackedRgba)
  const sImg = sCtx.getImageData(0, 0, w, h)
  const s32 = new Uint32Array(sImg.data.buffer)
  const sbImg = sbCtx.getImageData(0, 0, hw, hh)
  const sb32 = new Uint32Array(sbImg.data.buffer)

  for (let i = 0; i < 4200; i += 1) {
    const fx = (rand() * w) | 0
    const fy = (rand() * h) | 0
    const sz = Math.max(1, (1 + rand() * 2.3) | 0)
    const col32 = sFlecks[(rand() * sFlecks.length) | 0]
    const xEnd = Math.min(w, fx + sz)
    const yEnd = Math.min(h, fy + sz)
    for (let yy = fy; yy < yEnd; yy += 1) {
      const row = yy * w
      for (let xx = fx; xx < xEnd; xx += 1) {
        s32[row + xx] = col32
      }
    }
    if ((i & 1) === 0) {
      const bv = 96 + ((rand() * 82) | 0)
      const bCol = packRgba(bv, bv, bv, 255)
      const hfx = fx >> 1
      const hfy = fy >> 1
      const hsz = sz >= 2 ? 2 : 1
      const hxEnd = Math.min(hw, hfx + hsz)
      const hyEnd = Math.min(hh, hfy + hsz)
      for (let yy = hfy; yy < hyEnd; yy += 1) {
        const row = yy * hw
        for (let xx = hfx; xx < hxEnd; xx += 1) {
          sb32[row + xx] = bCol
        }
      }
    }
  }
  sCtx.putImageData(sImg, 0, 0)
  sbCtx.putImageData(sbImg, 0, 0)

  // Moss/lichen speckles creeping along outer frame & base
  const lichenColors = ['#7B885E', '#9EA475', '#68744E', '#B5BC8E']
  for (let i = 0; i < 160; i += 1) {
    const lx = rand() * w
    const ly = rand() > 0.5 ? rand() * 92 : h - 96 + rand() * 96
    const lr = 1.6 + rand() * 4.2
    sCtx.fillStyle = lichenColors[Math.floor(rand() * lichenColors.length)]
    sCtx.beginPath()
    sCtx.arc(lx, ly, lr, 0, Math.PI * 2)
    sCtx.fill()

    srCtx.fillStyle = 'rgb(236, 236, 236)'
    srCtx.beginPath()
    srCtx.arc(lx * 0.5, ly * 0.5, lr * 0.5, 0, Math.PI * 2)
    srCtx.fill()
  }

  // Recessed rectangular panel groove
  sCtx.strokeStyle = 'rgba(42, 44, 46, 0.68)'
  sCtx.lineWidth = 7
  sCtx.strokeRect(58, 62, w - 116, h - 124)
  sCtx.strokeStyle = 'rgba(224, 220, 210, 0.42)'
  sCtx.lineWidth = 3
  sCtx.strokeRect(63, 67, w - 126, h - 134)

  sbCtx.strokeStyle = '#383838'
  sbCtx.lineWidth = 4
  sbCtx.strokeRect(29, 31, hw - 58, hh - 62)

  // Deeply chiseled "献" kanji in center
  sCtx.save()
  sCtx.textAlign = 'center'
  sCtx.textBaseline = 'middle'
  sCtx.font = '800 220px "Hiragino Kaku Gothic ProN", "Yu Gothic", Georgia, serif'
  sCtx.fillStyle = 'rgba(228, 224, 212, 0.38)'
  sCtx.fillText('献', w / 2 + 3, h * 0.53 + 3)
  sCtx.fillStyle = '#252729'
  sCtx.fillText('献', w / 2, h * 0.53)
  sCtx.restore()

  sbCtx.save()
  sbCtx.textAlign = 'center'
  sbCtx.textBaseline = 'middle'
  sbCtx.font = '800 110px "Hiragino Kaku Gothic ProN", "Yu Gothic", Georgia, serif'
  sbCtx.fillStyle = '#181818'
  sbCtx.fillText('献', hw / 2, hh * 0.53)
  sbCtx.restore()

  srCtx.save()
  srCtx.textAlign = 'center'
  srCtx.textBaseline = 'middle'
  srCtx.font = '800 110px "Hiragino Kaku Gothic ProN", "Yu Gothic", Georgia, serif'
  srCtx.fillStyle = 'rgb(242, 242, 242)'
  srCtx.fillText('献', hw / 2, hh * 0.53)
  srCtx.restore()

  const cShaftNormal = buildNormalFromHeight(cShaftBump, 3.0, false)

  // 2) Dark damp mossy cap slab texture (matching Image 3's dark lichen-speckled ledge)
  const cCap = makeCanvas(w, h)
  const cCtx = getCpuContext(cCap)
  const cCapBump = makeCanvas(hw, hh)
  const cbCtx = getCpuContext(cCapBump)
  const cCapRough = makeCanvas(hw, hh)
  const crCtx = cCapRough.getContext('2d')

  const capGrad = cCtx.createLinearGradient(0, 0, 0, h)
  capGrad.addColorStop(0, '#32353B')
  capGrad.addColorStop(0.5, '#25282D')
  capGrad.addColorStop(1, '#1E2125')
  cCtx.fillStyle = capGrad
  cCtx.fillRect(0, 0, w, h)

  cbCtx.fillStyle = '#7E7E7E'
  cbCtx.fillRect(0, 0, hw, hh)
  crCtx.fillStyle = 'rgb(198, 198, 198)'
  crCtx.fillRect(0, 0, hw, hh)

  // Subtle dark granite grain via direct Uint32Array writes
  const capImg = cCtx.getImageData(0, 0, w, h)
  const cap32 = new Uint32Array(capImg.data.buffer)
  const cbImg = cbCtx.getImageData(0, 0, hw, hh)
  const cb32 = new Uint32Array(cbImg.data.buffer)

  for (let i = 0; i < 2400; i += 1) {
    const fx = (rand() * w) | 0
    const fy = (rand() * h) | 0
    const sz = Math.max(1, (1 + rand() * 2.2) | 0)
    const isDarkFleck = rand() > 0.45
    const xEnd = Math.min(w, fx + sz)
    const yEnd = Math.min(h, fy + sz)
    for (let yy = fy; yy < yEnd; yy += 1) {
      const row = yy * w
      for (let xx = fx; xx < xEnd; xx += 1) {
        if (isDarkFleck) {
          blendPixel32(cap32, row + xx, 18, 20, 22, 115)
        } else {
          blendPixel32(cap32, row + xx, 92, 96, 102, 87)
        }
      }
    }
    if ((i & 1) === 0) {
      const bv = 94 + ((rand() * 78) | 0)
      const bCol = packRgba(bv, bv, bv, 255)
      const hfx = fx >> 1
      const hfy = fy >> 1
      const hsz = sz >= 2 ? 2 : 1
      const hxEnd = Math.min(hw, hfx + hsz)
      const hyEnd = Math.min(hh, hfy + hsz)
      for (let yy = hfy; yy < hyEnd; yy += 1) {
        const row = yy * hw
        for (let xx = hfx; xx < hxEnd; xx += 1) {
          cb32[row + xx] = bCol
        }
      }
    }
  }
  cCtx.putImageData(capImg, 0, 0)
  cbCtx.putImageData(cbImg, 0, 0)

  // Crustose lichen & moss speckles across the dark granite cap
  for (let i = 0; i < 420; i += 1) {
    const lx = rand() * w
    const ly = rand() * h
    const lr = 1.8 + rand() * 7.2
    const col = lichenColors[Math.floor(rand() * lichenColors.length)]
    cCtx.fillStyle = col
    cCtx.beginPath()
    const lobes = 5
    for (let k = 0; k < lobes; k += 1) {
      const ang = (k / lobes) * Math.PI * 2 + rand() * 0.5
      const rad = lr * (0.62 + rand() * 0.48)
      const px = lx + Math.cos(ang) * rad
      const py = ly + Math.sin(ang) * rad
      if (k === 0) cCtx.moveTo(px, py)
      else cCtx.lineTo(px, py)
    }
    cCtx.closePath()
    cCtx.fill()

    cbCtx.fillStyle = 'rgba(176, 176, 176, 0.65)'
    cbCtx.beginPath()
    cbCtx.arc(lx * 0.5, ly * 0.5, lr * 0.45, 0, Math.PI * 2)
    cbCtx.fill()

    crCtx.fillStyle = 'rgba(238, 238, 238, 0.8)'
    crCtx.beginPath()
    crCtx.arc(lx * 0.5, ly * 0.5, lr * 0.48, 0, Math.PI * 2)
    crCtx.fill()
  }

  const cCapNormal = buildNormalFromHeight(cCapBump, 2.4, true)

  return {
    map: register(cShaft, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso }),
    normalMap: register(cShaftNormal, { colorSpace: THREE.NoColorSpace, repeat: false, aniso }),
    roughnessMap: register(cShaftRough, { colorSpace: THREE.NoColorSpace, repeat: false, aniso }),
    capMap: register(cCap, { colorSpace: THREE.SRGBColorSpace, repeat: true, aniso }),
    capNormalMap: register(cCapNormal, { colorSpace: THREE.NoColorSpace, repeat: true, aniso }),
    capRoughnessMap: register(cCapRough, { colorSpace: THREE.NoColorSpace, repeat: true, aniso }),
  }
}

function buildKakejikuScroll(register, aniso) {
  const w = 384
  const h = 768
  const c = makeCanvas(w, h)
  const ctx = c.getContext('2d')
  const rand = createPrng(232323)

  // Silk brocade mounting (deep indigo-slate with subtle woven gold thread)
  const silkGrad = ctx.createLinearGradient(0, 0, w, h)
  silkGrad.addColorStop(0, '#272E3B')
  silkGrad.addColorStop(0.5, '#1F2632')
  silkGrad.addColorStop(1, '#191E28')
  ctx.fillStyle = silkGrad
  ctx.fillRect(0, 0, w, h)

  for (let y = 0; y < h; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(182, 152, 92, 0.08)' : 'rgba(12, 16, 22, 0.16)'
    ctx.fillRect(0, y, w, 1.5)
  }
  for (let x = 0; x < w; x += 6) {
    ctx.fillStyle = 'rgba(204, 178, 120, 0.04)'
    ctx.fillRect(x, 0, 1.5, h)
  }

  // Inner gold silk border (chumawashi)
  ctx.fillStyle = '#9D8658'
  ctx.fillRect(36, 78, w - 72, h - 156)
  ctx.strokeStyle = '#6A5834'
  ctx.lineWidth = 2
  ctx.strokeRect(36, 78, w - 72, h - 156)

  // Aged washi paper calligraphy panel (honshi)
  const px = 48
  const py = 96
  const pw = w - 96
  const ph = h - 192
  const paperGrad = ctx.createLinearGradient(px, py, px + pw, py + ph)
  paperGrad.addColorStop(0, '#EFE4CF')
  paperGrad.addColorStop(0.5, '#E9DBC2')
  paperGrad.addColorStop(1, '#DFCEB0')
  ctx.fillStyle = paperGrad
  ctx.fillRect(px, py, pw, ph)

  for (let i = 0; i < 220; i += 1) {
    const fx = px + rand() * pw
    const fy = py + rand() * ph
    const ang = rand() * Math.PI * 2
    const len = 5 + rand() * 18
    ctx.strokeStyle = rand() > 0.5 ? 'rgba(255, 250, 240, 0.35)' : 'rgba(148, 122, 88, 0.15)'
    ctx.lineWidth = 0.8
    ctx.beginPath()
    ctx.moveTo(fx, fy)
    ctx.lineTo(fx + Math.cos(ang) * len, fy + Math.sin(ang) * len)
    ctx.stroke()
  }

  // Subtle top & bottom wind-strips (futai)
  ctx.fillStyle = '#8C7448'
  ctx.fillRect(108, 12, 22, 74)
  ctx.fillRect(w - 130, 12, 22, 74)

  // Sumi-e vertical calligraphy: "一期一会"
  const mainChars = ['一', '期', '一', '会']
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '900 84px "Hiragino Kaku Gothic ProN", "Yu Mincho", Georgia, serif'
  mainChars.forEach((ch, idx) => {
    const cy = py + 92 + idx * 112
    ctx.fillStyle = 'rgba(28, 22, 18, 0.16)'
    ctx.fillText(ch, w / 2 + 2, cy + 2)
    ctx.fillStyle = '#181412'
    ctx.fillText(ch, w / 2, cy)
  })

  // Vertical shop signature "白銀麺処"
  const sigChars = ['白', '銀', '麺', '処']
  ctx.font = '700 22px "Hiragino Kaku Gothic ProN", "Yu Mincho", serif'
  ctx.fillStyle = '#3B3028'
  sigChars.forEach((ch, idx) => {
    ctx.fillText(ch, px + 34, py + ph - 160 + idx * 28)
  })
  ctx.restore()

  // Vermilion hanko seal
  ctx.fillStyle = '#B82A1C'
  ctx.fillRect(px + 20, py + ph - 52, 28, 28)
  ctx.fillStyle = '#EFE4CF'
  ctx.font = '800 13px "Hiragino Kaku Gothic ProN", serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('銀', px + 34, py + ph - 38)

  return register(c, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso })
}

function buildRamenPosters(register, aniso) {
  const specs = [
    {
      seed: 24101,
      bg: '#E8DEC8',
      accent: '#B9291B',
      ink: '#1E222B',
      jp: '特製醤油',
      sub: 'SHOYU RAMEN',
      foot: '秘伝濃口たれ · 自家製麺',
      motif: 'bowl',
    },
    {
      seed: 24102,
      bg: '#232834',
      accent: '#E2A648',
      ink: '#F2E7D2',
      jp: '深夜営業',
      sub: 'OPEN LATE · 20-04',
      foot: '白銀ラーメン · 心温まる一杯',
      motif: 'lantern',
    },
    {
      seed: 24103,
      bg: '#DFD2BA',
      accent: '#A8261B',
      ink: '#221C18',
      jp: '白銀豚骨',
      sub: 'RICH TONKOTSU',
      foot: '十八時間強火炊き · 魂の一杯',
      motif: 'crest',
    },
  ]

  const atlasCanvas = makeCanvas(POSTER_ATLAS_W, POSTER_ATLAS_H)
  const aCtx = atlasCanvas.getContext('2d')

  const ramenPosters = specs.map((p, idx) => {
    const w = 384
    const h = 512
    const c = makeCanvas(w, h)
    const ctx = getCpuContext(c)
    const rand = createPrng(p.seed)

    ctx.fillStyle = p.bg
    ctx.fillRect(0, 0, w, h)

    // Vintage paper speckling & edge aging via direct Uint32Array writes
    const pImg = ctx.getImageData(0, 0, w, h)
    const p32 = new Uint32Array(pImg.data.buffer)
    for (let i = 0; i < 420; i += 1) {
      const fx = (rand() * w) | 0
      const fy = (rand() * h) | 0
      const sz = Math.max(1, (1 + rand() * 3) | 0)
      const light = rand() > 0.5
      const xEnd = Math.min(w, fx + sz)
      const yEnd = Math.min(h, fy + sz)
      for (let yy = fy; yy < yEnd; yy += 1) {
        const row = yy * w
        for (let xx = fx; xx < xEnd; xx += 1) {
          if (light) {
            blendPixel32(p32, row + xx, 255, 250, 240, 20)
          } else {
            blendPixel32(p32, row + xx, 38, 28, 18, 18)
          }
        }
      }
    }
    ctx.putImageData(pImg, 0, 0)

    const edge = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.3, w * 0.5, h * 0.5, h * 0.65)
    edge.addColorStop(0, 'rgba(0,0,0,0)')
    edge.addColorStop(1, 'rgba(24, 16, 10, 0.24)')
    ctx.fillStyle = edge
    ctx.fillRect(0, 0, w, h)

    // Double poster border
    ctx.strokeStyle = p.accent
    ctx.lineWidth = 8
    ctx.strokeRect(18, 18, w - 36, h - 36)
    ctx.strokeStyle = p.ink
    ctx.lineWidth = 2
    ctx.strokeRect(30, 30, w - 60, h - 60)

    // Top banner title
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = p.accent
    ctx.fillRect(42, 44, w - 84, 72)
    ctx.fillStyle = '#F7EFE2'
    ctx.font = '900 46px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif'
    ctx.fillText(p.jp, w / 2, 81)

    // Central vintage illustration motif
    const cx = w / 2
    const cy = 258
    if (p.motif === 'bowl') {
      ctx.fillStyle = p.accent
      ctx.beginPath()
      ctx.arc(cx, cy - 12, 88, 0, Math.PI * 2)
      ctx.fill()

      // Stylized ceramic bowl silhouette
      ctx.fillStyle = p.ink
      ctx.beginPath()
      ctx.arc(cx, cy + 6, 62, 0, Math.PI, false)
      ctx.closePath()
      ctx.fill()
      ctx.fillRect(cx - 26, cy + 64, 52, 10)

      // Rising steam arcs
      ctx.strokeStyle = '#F7EFE2'
      ctx.lineWidth = 4;
      [-26, 0, 26].forEach((ox) => {
        ctx.beginPath()
        ctx.moveTo(cx + ox, cy - 8)
        ctx.bezierCurveTo(cx + ox - 10, cy - 34, cx + ox + 10, cy - 52, cx + ox, cy - 72)
        ctx.stroke()
      })
    } else if (p.motif === 'lantern') {
      ctx.fillStyle = '#C93221'
      ctx.beginPath()
      ctx.ellipse(cx, cy, 56, 78, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#181412'
      ctx.fillRect(cx - 24, cy - 86, 48, 14)
      ctx.fillRect(cx - 24, cy + 72, 48, 14)
      ctx.strokeStyle = 'rgba(24, 12, 8, 0.45)'
      ctx.lineWidth = 2.5
      for (let ry = -50; ry <= 50; ry += 25) {
        ctx.beginPath()
        ctx.moveTo(cx - 50, cy + ry)
        ctx.lineTo(cx + 50, cy + ry)
        ctx.stroke()
      }
      ctx.fillStyle = '#F5E7CE'
      ctx.font = '900 44px "Hiragino Kaku Gothic ProN", serif'
      ctx.fillText('麺', cx, cy + 2)
    } else {
      ctx.strokeStyle = p.ink
      ctx.lineWidth = 8
      ctx.beginPath()
      ctx.arc(cx, cy, 80, 0, Math.PI * 2)
      ctx.stroke()
      ctx.strokeStyle = p.accent
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(cx, cy, 66, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = p.ink
      ctx.font = '900 64px "Hiragino Kaku Gothic ProN", serif'
      ctx.fillText('銀', cx, cy + 4)
    }

    // Subtitles & footer
    ctx.fillStyle = p.ink
    ctx.font = '700 24px "Space Grotesk", sans-serif'
    ctx.fillText(p.sub, w / 2, 396)

    ctx.fillStyle = p.accent
    ctx.font = '600 18px "Hiragino Kaku Gothic ProN", sans-serif'
    ctx.fillText(p.foot, w / 2, 438)

    const col = idx % POSTER_COLS
    const row = Math.floor(idx / POSTER_COLS)
    drawTileToAtlas(aCtx, c, col, row, POSTER_SLOT_W, POSTER_SLOT_H, POSTER_PAD)

    return register(c, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso })
  })

  const ramenPostersAtlas = register(atlasCanvas, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso })
  return { ramenPosters, ramenPostersAtlas }
}

function buildKomodaruCrest(register, aniso) {
  const w = 512
  const h = 512
  const c = makeCanvas(w, h)
  const ctx = c.getContext('2d')
  const rand = createPrng(252525)

  // Woven straw matting base
  const strawGrad = ctx.createLinearGradient(0, 0, 0, h)
  strawGrad.addColorStop(0, '#C8A874')
  strawGrad.addColorStop(0.5, '#D2B480')
  strawGrad.addColorStop(1, '#B3925E')
  ctx.fillStyle = strawGrad
  ctx.fillRect(0, 0, w, h)

  for (let y = 0; y < h; y += 6) {
    ctx.fillStyle = y % 12 === 0 ? 'rgba(116, 82, 38, 0.25)' : 'rgba(246, 224, 178, 0.16)'
    ctx.fillRect(0, y, w, 2.5)
  }
  for (let x = 0; x < w; x += 10) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(104, 72, 32, 0.18)' : 'rgba(244, 218, 172, 0.14)'
    ctx.fillRect(x, 0, 2, h)
  }

  // Traditional white cotton crest wrapper belly band
  ctx.fillStyle = '#EFE6D2'
  ctx.fillRect(0, 96, w, 320)
  ctx.fillStyle = '#1E2534'
  ctx.fillRect(0, 96, w, 26)
  ctx.fillRect(0, 390, w, 26)
  ctx.fillStyle = '#C42C1D'
  ctx.fillRect(0, 128, w, 10)
  ctx.fillRect(0, 374, w, 10)

  // Front crest emblem ("白銀")
  const cx = w * 0.5
  const cy = h * 0.5
  ctx.strokeStyle = '#C42C1D'
  ctx.lineWidth = 10
  ctx.beginPath()
  ctx.arc(cx, cy, 88, 0, Math.PI * 2)
  ctx.stroke()

  ctx.strokeStyle = '#1B1A19'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.arc(cx, cy, 74, 0, Math.PI * 2)
  ctx.stroke()

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#181513'
  ctx.font = '900 72px "Hiragino Kaku Gothic ProN", serif'
  ctx.fillText('白銀', cx, cy - 10)
  ctx.fillStyle = '#B8281A'
  ctx.font = '700 26px "Hiragino Kaku Gothic ProN", serif'
  ctx.fillText('特製清酒', cx, cy + 44)

  return register(c, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso })
}

function buildSakeLabels(register, aniso) {
  const defs = [
    { name: '白銀', sub: '大吟醸', accent: '#B82A1C', bg: '#F4ECDA' },
    { name: '夜桜', sub: '純米酒', accent: '#233554', bg: '#EFE6D4' },
    { name: '月光', sub: '本醸造', accent: '#9B6C28', bg: '#F2E9D6' },
  ]

  return defs.map((d) => {
    const w = 128
    const h = 192
    const c = makeCanvas(w, h)
    const ctx = c.getContext('2d')

    ctx.fillStyle = d.bg
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = d.accent
    ctx.lineWidth = 4
    ctx.strokeRect(8, 8, w - 16, h - 16)

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#1A1715'
    ctx.font = '900 34px "Hiragino Kaku Gothic ProN", serif'
    ;[...d.name].forEach((ch, idx) => {
      ctx.fillText(ch, w / 2, 54 + idx * 42)
    })

    ctx.fillStyle = d.accent
    ctx.font = '700 16px "Hiragino Kaku Gothic ProN", sans-serif'
    ctx.fillText(d.sub, w / 2, h - 32)

    return register(c, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso })
  })
}

function buildWindowsDesktop(register, aniso) {
  const w = 1024
  const h = 640

  const renderDesktop = (isEmissive) => {
    const c = makeCanvas(w, h)
    const ctx = getCpuContext(c)
    ctx.scale(2, 2)
    const lw = 512
    const lh = 320

    // 1. Midnight-blue -> ocean-cyan Windows 11 bloom background (zero violet/lavender)
    const bg = ctx.createLinearGradient(0, 0, lw, lh)
    bg.addColorStop(0, '#071732')
    bg.addColorStop(0.52, '#0e3260')
    bg.addColorStop(1, '#071732')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, lw, lh)

    const bloomOuter = ctx.createRadialGradient(lw * 0.56, lh * 0.48, 18, lw * 0.56, lh * 0.48, 220)
    bloomOuter.addColorStop(0, isEmissive ? 'rgba(56, 168, 216, 0.42)' : 'rgba(56, 168, 216, 0.48)')
    bloomOuter.addColorStop(0.45, 'rgba(20, 70, 125, 0.35)')
    bloomOuter.addColorStop(1, 'rgba(8, 26, 56, 0)')
    ctx.fillStyle = bloomOuter
    ctx.fillRect(0, 0, lw, lh)

    // Layered flowing Windows 11 petal folds in cyan / cobalt
    const drawFold = (cx, cy, rx, ry, rot, c0, c1) => {
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(rot)
      const g = ctx.createRadialGradient(0, -ry * 0.15, 6, 0, 0, Math.max(rx, ry))
      g.addColorStop(0, c0)
      g.addColorStop(0.65, c1)
      g.addColorStop(1, 'rgba(8, 26, 56, 0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    drawFold(278, 165, 138, 76, -0.36, 'rgba(56, 168, 216, 0.68)', 'rgba(20, 70, 125, 0.24)')
    drawFold(232, 138, 112, 62, 0.28, 'rgba(84, 194, 240, 0.60)', 'rgba(20, 70, 125, 0.18)')
    drawFold(316, 134, 96, 54, 0.72, 'rgba(30, 116, 184, 0.62)', 'rgba(10, 40, 86, 0.15)')
    drawFold(262, 196, 108, 48, -0.14, 'rgba(20, 70, 125, 0.75)', 'rgba(8, 26, 56, 0)')

    // 2. Desktop Shortcut Icons (left column)
    const icons = [
      { label: 'Portfolio', accent: '#38a8d8', kind: 'folder' },
      { label: 'Shirogane', accent: '#e8903c', kind: 'ramen' },
      { label: 'Projects', accent: '#62c4eb', kind: 'code' },
      { label: 'Terminal', accent: '#4cd4a8', kind: 'term' },
    ]
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    icons.forEach((ic, idx) => {
      const ix = 34
      const iy = 22 + idx * 62
      ctx.fillStyle = 'rgba(10, 28, 58, 0.76)'
      ctx.fillRect(ix - 13, iy, 26, 26)
      ctx.strokeStyle = 'rgba(98, 196, 235, 0.42)'
      ctx.lineWidth = 1
      ctx.strokeRect(ix - 13, iy, 26, 26)

      if (ic.kind === 'folder') {
        ctx.fillStyle = ic.accent
        ctx.fillRect(ix - 9, iy + 6, 9, 4)
        ctx.fillRect(ix - 9, iy + 9, 18, 12)
      } else if (ic.kind === 'ramen') {
        ctx.fillStyle = ic.accent
        ctx.beginPath()
        ctx.arc(ix, iy + 13, 7, 0, Math.PI, false)
        ctx.fill()
        ctx.fillStyle = '#ffe5b0'
        ctx.fillRect(ix - 5, iy + 8, 10, 2)
      } else if (ic.kind === 'code') {
        ctx.strokeStyle = ic.accent
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(ix - 4, iy + 9)
        ctx.lineTo(ix - 8, iy + 13)
        ctx.lineTo(ix - 4, iy + 17)
        ctx.moveTo(ix + 4, iy + 9)
        ctx.lineTo(ix + 8, iy + 13)
        ctx.lineTo(ix + 4, iy + 17)
        ctx.stroke()
      } else {
        ctx.fillStyle = '#091526'
        ctx.fillRect(ix - 9, iy + 6, 18, 14)
        ctx.fillStyle = ic.accent
        ctx.font = '700 9px monospace'
        ctx.fillText('>_', ix, iy + 8)
      }

      ctx.fillStyle = 'rgba(4, 10, 22, 0.85)'
      ctx.font = '600 9px "Segoe UI", system-ui, sans-serif'
      ctx.fillText(ic.label, ix + 1, iy + 30)
      ctx.fillStyle = '#e8f4ff'
      ctx.fillText(ic.label, ix, iy + 29)
    })

    // 3. Crisp Glowing Terminal Window
    const wx = 136
    const wy = 34
    const ww = 330
    const wh = 216

    if (isEmissive) {
      const termGlow = ctx.createRadialGradient(wx + ww * 0.5, wy + wh * 0.5, 20, wx + ww * 0.5, wy + wh * 0.5, 200)
      termGlow.addColorStop(0, 'rgba(56, 168, 216, 0.28)')
      termGlow.addColorStop(1, 'rgba(8, 26, 56, 0)')
      ctx.fillStyle = termGlow
      ctx.fillRect(wx - 24, wy - 24, ww + 48, wh + 48)
    }

    ctx.fillStyle = 'rgba(7, 19, 38, 0.92)'
    ctx.fillRect(wx, wy, ww, wh)
    ctx.strokeStyle = 'rgba(72, 184, 232, 0.52)'
    ctx.lineWidth = 1.5
    ctx.strokeRect(wx, wy, ww, wh)

    ctx.fillStyle = 'rgba(14, 38, 72, 0.96)'
    ctx.fillRect(wx + 1, wy + 1, ww - 2, 24)
    ctx.fillStyle = '#38a8d8'
    ctx.fillRect(wx + 10, wy + 8, 10, 10)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#cfe8ff'
    ctx.font = '600 10px "Segoe UI", system-ui, sans-serif'
    ctx.fillText('Windows Terminal — shirogane@nook', wx + 26, wy + 13)

    ctx.fillStyle = '#9ac6ea'
    ctx.fillRect(wx + ww - 54, wy + 13, 8, 1.5)
    ctx.strokeStyle = '#9ac6ea'
    ctx.lineWidth = 1.2
    ctx.strokeRect(wx + ww - 36, wy + 9, 8, 8)
    ctx.beginPath()
    ctx.moveTo(wx + ww - 18, wy + 9)
    ctx.lineTo(wx + ww - 10, wy + 17)
    ctx.moveTo(wx + ww - 10, wy + 9)
    ctx.lineTo(wx + ww - 18, wy + 17)
    ctx.stroke()

    const promptPrefix = 'PS D:\\.PORTFOLIO\\portfolio> '
    const lines = [
      { text: 'PS D:\\.PORTFOLIO\\portfolio> npm run dev', color: '#7dd4f8' },
      { text: '  VITE v6.4.6  ready in 312 ms', color: '#5ee08a' },
      { text: '  -> Local:   http://localhost:5173/', color: '#e6f3ff' },
      { text: '  [scene]   shirogane-ramen · 17 glb · 1.2MB', color: '#9ec4e6' },
      { text: '  [bedroom] rainy-night · laptop-key-light', color: '#9ec4e6' },
      { text: '  [culler]  view-cone frustum active (60fps)', color: '#38a8d8' },
      { text: promptPrefix, color: '#f3d18a' },
    ]
    ctx.font = '500 11px Consolas, "Cascadia Mono", monospace'
    lines.forEach((ln, idx) => {
      ctx.fillStyle = ln.color
      ctx.fillText(ln.text, wx + 14, wy + 46 + idx * 23)
    })

    const cursorX = wx + 14 + ctx.measureText(promptPrefix).width
    const cursorY = wy + 46 + (lines.length - 1) * 23

    // 4. Centered Windows 11 Taskbar + 11:42 PM Clock
    const tbY = lh - 34
    ctx.fillStyle = 'rgba(6, 15, 32, 0.94)'
    ctx.fillRect(0, tbY, lw, 34)
    ctx.fillStyle = 'rgba(84, 188, 236, 0.30)'
    ctx.fillRect(0, tbY, lw, 1)

    const centerX = lw * 0.5
    const iconY = tbY + 9

    const sx = centerX - 64
    ctx.fillStyle = '#38a8d8'
    ctx.fillRect(sx, iconY, 7, 7)
    ctx.fillStyle = '#5ac2ec'
    ctx.fillRect(sx + 8, iconY, 7, 7)
    ctx.fillStyle = '#1d7ab8'
    ctx.fillRect(sx, iconY + 8, 7, 7)
    ctx.fillStyle = '#38a8d8'
    ctx.fillRect(sx + 8, iconY + 8, 7, 7)

    const qx = centerX - 30
    ctx.strokeStyle = '#cfe8ff'
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.arc(qx + 6, iconY + 6, 4.5, 0, Math.PI * 2)
    ctx.moveTo(qx + 9.5, iconY + 9.5)
    ctx.lineTo(qx + 13.5, iconY + 13.5)
    ctx.stroke()

    const ex = centerX - 2
    ctx.fillStyle = '#e6b24c'
    ctx.fillRect(ex, iconY + 3, 15, 11)
    ctx.fillStyle = '#38a8d8'
    ctx.fillRect(ex + 2, iconY + 1, 7, 3)

    const vx = centerX + 28
    ctx.strokeStyle = '#38a8d8'
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.moveTo(vx + 2, iconY + 4)
    ctx.lineTo(vx + 12, iconY + 12)
    ctx.moveTo(vx + 2, iconY + 12)
    ctx.lineTo(vx + 12, iconY + 4)
    ctx.lineTo(vx + 12, iconY + 13)
    ctx.stroke()

    const tx = centerX + 56
    ctx.fillStyle = '#122c4f'
    ctx.fillRect(tx, iconY + 1, 16, 13)
    ctx.strokeStyle = '#4cd4a8'
    ctx.lineWidth = 1.2
    ctx.strokeRect(tx, iconY + 1, 16, 13)
    ctx.fillStyle = '#e8f4ff'
    ctx.font = '700 8px monospace'
    ctx.fillText('>_', tx + 3, iconY + 8)

    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#e6f3ff'
    ctx.font = '600 10px "Segoe UI", system-ui, sans-serif'
    ctx.fillText('11:42 PM', lw - 12, tbY + 17)

    // Snapshot clean patch under cursor in physical canvas pixels
    const patchW = 28
    const patchH = 36
    const patchX = Math.max(0, Math.min(w - patchW, Math.floor((cursorX - 2) * 2)))
    const patchY = Math.max(0, Math.min(h - patchH, Math.floor((cursorY - 8) * 2)))
    const cleanPatch = ctx.getImageData(patchX, patchY, patchW, patchH)

    return { canvas: c, ctx, cursorX, cursorY, patchX, patchY, cleanPatch }
  }

  const mapEntry = renderDesktop(false)
  const emissiveEntry = renderDesktop(true)
  const mapTex = register(mapEntry.canvas, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso, flipY: false })
  const emissiveTex = register(emissiveEntry.canvas, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso, flipY: false })
  let lastVisible = false

  const setCursorVisible = (visible) => {
    const next = Boolean(visible)
    if (next === lastVisible) return
    lastVisible = next
    const entries = [mapEntry, emissiveEntry]
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i]
      entry.ctx.putImageData(entry.cleanPatch, entry.patchX, entry.patchY)
      if (next) {
        entry.ctx.fillStyle = '#f3d18a'
        entry.ctx.font = '500 11px Consolas, "Cascadia Mono", monospace'
        entry.ctx.textAlign = 'left'
        entry.ctx.textBaseline = 'middle'
        entry.ctx.fillText('_', entry.cursorX, entry.cursorY)
      }
    }
    mapTex.needsUpdate = true
    emissiveTex.needsUpdate = true
  }

  return {
    map: mapTex,
    emissiveMap: emissiveTex,
    setCursorVisible,
  }
}

function buildLaptopDeck(register, aniso) {
  const w = 512
  const h = 384

  const renderDeck = (isEmissive) => {
    const c = makeCanvas(w, h)
    const ctx = c.getContext('2d')

    ctx.fillStyle = isEmissive ? '#000000' : '#262b33'
    ctx.fillRect(0, 0, w, h)

    // Subtle speaker micro-grilles flanking keyboard
    if (!isEmissive) {
      ctx.fillStyle = '#171b21'
      for (let gx = 16; gx <= 40; gx += 6) {
        for (let gy = 36; gy <= 206; gy += 6) {
          ctx.fillRect(gx, gy, 2, 2)
          ctx.fillRect(w - gx - 2, gy, 2, 2)
        }
      }
      // Keyboard well recess
      ctx.fillStyle = '#161a20'
      ctx.fillRect(54, 28, w - 108, 192)
    }

    const rowCounts = [14, 14, 13, 12, 10]
    const rowY0 = 36
    const rowH = 31
    const gap = 4
    const kbX = 62
    const kbW = w - 124

    for (let r = 0; r < rowCounts.length; r += 1) {
      const cols = rowCounts[r]
      const y = rowY0 + r * (rowH + gap)
      const hKey = r === 0 ? 22 : rowH
      const yKey = r === 0 ? y + 6 : y

      if (r === 4) {
        // Bottom row with wide spacebar
        const widths = [1.1, 1.1, 1.1, 5.2, 1.1, 1.1, 1.3]
        const totalUnits = widths.reduce((a, b) => a + b, 0)
        let curX = kbX
        for (let k = 0; k < widths.length; k += 1) {
          const kw = ((kbW - (widths.length - 1) * gap) * widths[k]) / totalUnits
          if (isEmissive) {
            ctx.strokeStyle = 'rgba(132, 212, 255, 0.52)'
            ctx.lineWidth = 1.4
            ctx.strokeRect(curX + 1.5, yKey + 1.5, kw - 3, hKey - 3)
          } else {
            ctx.fillStyle = '#1f242c'
            ctx.fillRect(curX, yKey, kw, hKey)
            ctx.strokeStyle = 'rgba(132, 212, 255, 0.28)'
            ctx.lineWidth = 1
            ctx.strokeRect(curX + 0.5, yKey + 0.5, kw - 1, hKey - 1)
          }
          curX += kw + gap
        }
      } else {
        const kw = (kbW - (cols - 1) * gap) / cols
        for (let col = 0; col < cols; col += 1) {
          const x = kbX + col * (kw + gap)
          if (isEmissive) {
            ctx.strokeStyle = 'rgba(132, 212, 255, 0.48)'
            ctx.lineWidth = 1.3
            ctx.strokeRect(x + 1.5, yKey + 1.5, kw - 3, hKey - 3)
            ctx.fillStyle = 'rgba(176, 228, 255, 0.34)'
            ctx.fillRect(x + kw * 0.36, yKey + hKey * 0.38, kw * 0.28, 3)
          } else {
            ctx.fillStyle = '#1f242c'
            ctx.fillRect(x, yKey, kw, hKey)
            ctx.strokeStyle = 'rgba(132, 212, 255, 0.24)'
            ctx.lineWidth = 1
            ctx.strokeRect(x + 0.5, yKey + 0.5, kw - 1, hKey - 1)
            ctx.fillStyle = 'rgba(205, 224, 240, 0.45)'
            ctx.fillRect(x + kw * 0.36, yKey + hKey * 0.38, kw * 0.28, 2.5)
          }
        }
      }
    }

    // Centered precision glass trackpad
    const tpW = 164
    const tpH = 112
    const tpX = (w - tpW) * 0.5
    const tpY = 244
    if (!isEmissive) {
      ctx.fillStyle = '#20252d'
      ctx.fillRect(tpX, tpY, tpW, tpH)
      ctx.strokeStyle = 'rgba(150, 170, 195, 0.26)'
      ctx.lineWidth = 1.5
      ctx.strokeRect(tpX, tpY, tpW, tpH)
    }

    return c
  }

  return {
    map: register(renderDeck(false), { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso, flipY: false }),
    emissiveMap: register(renderDeck(true), { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso, flipY: false }),
  }
}

function buildBedroomFloor(register, aniso) {
  const size = 512
  const hSize = 128
  const hScale = hSize / size
  const rand = createPrng(99142)
  const cMap = makeCanvas(size, size)
  const ctx = cMap.getContext('2d')
  const cHeight = makeCanvas(hSize, hSize)
  const hCtx = getCpuContext(cHeight)
  const cRough = makeCanvas(hSize, hSize)
  const rCtx = cRough.getContext('2d')

  // Warm rich honey-oak / walnut hardwood planks matching Image 2
  ctx.fillStyle = '#7b4f2f'
  ctx.fillRect(0, 0, size, size)
  hCtx.fillStyle = '#888888'
  hCtx.fillRect(0, 0, hSize, hSize)
  rCtx.fillStyle = 'rgb(138, 138, 138)'
  rCtx.fillRect(0, 0, hSize, hSize)

  const plankCount = 8
  const plankH = size / plankCount
  const hPlankH = hSize / plankCount
  const palette = ['#8f5d38', '#7d4e2d', '#9a6740', '#704426', '#865634', '#93603a']

  for (let p = 0; p < plankCount; p += 1) {
    const y0 = p * plankH
    const hy0 = p * hPlankH
    const baseHex = palette[p % palette.length]
    const grad = ctx.createLinearGradient(0, y0, size, y0)
    grad.addColorStop(0, baseHex)
    grad.addColorStop(0.5, palette[(p + 2) % palette.length])
    grad.addColorStop(1, baseHex)
    ctx.fillStyle = grad
    ctx.fillRect(0, y0, size, plankH)

    // Subtle per-plank satin lacquer roughness variance (0.46–0.58)
    const plankRough = Math.round(118 + (p % 3) * 12)
    rCtx.fillStyle = `rgb(${plankRough}, ${plankRough}, ${plankRough})`
    rCtx.fillRect(0, hy0, hSize, hPlankH)

    // Longitudinal wood grain streaks
    for (let g = 0; g < 18; g += 1) {
      const gy = y0 + 3 + rand() * (plankH - 6)
      const darkGrain = rand() > 0.45
      ctx.strokeStyle = darkGrain ? 'rgba(42, 22, 10, 0.24)' : 'rgba(214, 158, 102, 0.14)'
      ctx.lineWidth = 0.8 + rand() * 1.4
      ctx.beginPath()
      ctx.moveTo(0, gy)
      ctx.bezierCurveTo(size * 0.33, gy + (rand() - 0.5) * 4, size * 0.66, gy + (rand() - 0.5) * 4, size, gy)
      ctx.stroke()

      const hgy = gy * hScale
      hCtx.strokeStyle = darkGrain ? '#767676' : '#969696'
      hCtx.lineWidth = 1
      hCtx.beginPath()
      hCtx.moveTo(0, hgy)
      hCtx.lineTo(hSize, hgy)
      hCtx.stroke()

      const rv = darkGrain ? 156 : 122
      rCtx.fillStyle = `rgba(${rv}, ${rv}, ${rv}, 0.25)`
      rCtx.fillRect(0, hgy, hSize, 0.9)
    }

    // Plank seams
    ctx.fillStyle = 'rgba(24, 13, 7, 0.68)'
    ctx.fillRect(0, y0, size, 2)
    hCtx.fillStyle = '#202020'
    hCtx.fillRect(0, hy0, hSize, 1)
    rCtx.fillStyle = 'rgb(208, 208, 208)'
    rCtx.fillRect(0, hy0, hSize, 1)

    // Staggered butt joint
    const jointX = Math.floor(((p * 173 + 64) % (size - 80)) + 40)
    ctx.fillRect(jointX, y0, 2, plankH)
    hCtx.fillRect(jointX * hScale, hy0, 1, hPlankH)
    rCtx.fillRect(jointX * hScale, hy0, 1, hPlankH)
  }

  const normalCanvas = buildNormalFromHeight(cHeight, 1.35, true)

  const map = register(cMap, { colorSpace: THREE.SRGBColorSpace, repeat: true, aniso })
  const normalMap = register(normalCanvas, { colorSpace: THREE.NoColorSpace, repeat: true, aniso })
  const roughnessMap = register(cRough, { colorSpace: THREE.NoColorSpace, repeat: true, aniso })
  map.repeat.set(3.2, 3.2)
  normalMap.repeat.set(3.2, 3.2)
  roughnessMap.repeat.set(3.2, 3.2)

  return { map, normalMap, roughnessMap }
}

function buildWovenRug(register, aniso) {
  const size = 256
  const hSize = 128
  const hScale = hSize / size
  const rand = createPrng(55219)
  const cMap = makeCanvas(size, size)
  const ctx = cMap.getContext('2d')
  const cHeight = makeCanvas(hSize, hSize)
  const hCtx = getCpuContext(cHeight)
  const cRough = makeCanvas(hSize, hSize)
  const rCtx = cRough.getContext('2d')

  ctx.fillStyle = '#b99b7c'
  ctx.fillRect(0, 0, size, size)
  hCtx.fillStyle = '#808080'
  hCtx.fillRect(0, 0, hSize, hSize)
  rCtx.fillStyle = 'rgb(226, 226, 226)'
  rCtx.fillRect(0, 0, hSize, hSize)

  // Warm horizontal tatami / cotton-weave bands
  for (let y = 0; y < size; y += 4) {
    const shade = (y % 16 === 0) ? 'rgba(92, 62, 42, 0.28)' : 'rgba(235, 212, 182, 0.16)'
    ctx.fillStyle = shade
    ctx.fillRect(0, y, size, 2)
    hCtx.fillStyle = y % 8 === 0 ? '#686868' : '#969696'
    hCtx.fillRect(0, y * hScale, hSize, 1)
    rCtx.fillStyle = y % 8 === 0 ? 'rgb(238, 238, 238)' : 'rgb(214, 214, 214)'
    rCtx.fillRect(0, y * hScale, hSize, 1)
  }
  for (let x = 0; x < size; x += 6) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(72, 48, 32, 0.12)' : 'rgba(245, 226, 200, 0.10)'
    ctx.fillRect(x, 0, 2, size)
  }

  // Subtle woven border frame
  ctx.strokeStyle = '#6f4830'
  ctx.lineWidth = 10
  ctx.strokeRect(10, 10, size - 20, size - 20)
  ctx.strokeStyle = '#d8b78e'
  ctx.lineWidth = 2
  ctx.strokeRect(18, 18, size - 36, size - 36)

  const normalCanvas = buildNormalFromHeight(cHeight, 1.1, false)
  return {
    map: register(cMap, { colorSpace: THREE.SRGBColorSpace, repeat: false, aniso }),
    normalMap: register(normalCanvas, { colorSpace: THREE.NoColorSpace, repeat: false, aniso }),
    roughnessMap: register(cRough, { colorSpace: THREE.NoColorSpace, repeat: false, aniso }),
  }
}

function createTextureRegistry(maxAnisotropy = 4) {
  const clampedMaxAniso = Math.min(4, Math.max(1, Number(maxAnisotropy) || 1))
  const allTextures = []

  const register = (canvas, { colorSpace, repeat, aniso, mipmaps = true, flipY = true }) => {
    const tex = new THREE.CanvasTexture(canvas)
    tex.flipY = flipY
    tex.colorSpace = colorSpace
    tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
    tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
    if (!mipmaps) {
      tex.generateMipmaps = false
      tex.minFilter = THREE.LinearFilter
      tex.anisotropy = 1
    } else {
      tex.anisotropy = Math.min(clampedMaxAniso, Math.max(1, aniso || 1))
    }
    tex.needsUpdate = true
    allTextures.push(tex)
    return tex
  }

  const dispose = () => {
    for (const tex of allTextures) {
      tex.dispose()
    }
    allTextures.length = 0
  }

  return {
    register,
    dispose,
    highAniso: clampedMaxAniso,
    medAniso: clampedMaxAniso,
    lowAniso: Math.min(4, clampedMaxAniso),
  }
}

export function createRamenTextures(maxAnisotropy = 4) {
  const { register, dispose, highAniso, medAniso, lowAniso } = createTextureRegistry(maxAnisotropy)

  const cedarWood = buildCedarWood(register, highAniso)
  const hinokiWood = buildHinokiWood(register, highAniso)
  const terrazzo = buildTerrazzo(register, highAniso)
  const subwayTile = buildSubwayTile(register, medAniso)
  const shelfWood = buildShelfWood(register, lowAniso)
  const stainlessSteel = buildStainlessSteel(register, medAniso)
  const ceramicGlaze = buildCeramicGlaze(register, medAniso)
  const signLightbox = buildSignLightbox(register, highAniso)
  const { norenPanels, norenAtlas, norenBump, norenNormal, norenRoughness } = buildNorenTextures(register, medAniso)
  const chochin = buildChochin(register, medAniso)
  const { stallMarkers, stallMarkersAtlas } = buildStallMarkers(register, medAniso)
  const { kifuda, kifudaAtlas } = buildKifuda(register, medAniso)
  const { bookSpineAtlases, bookSpineAtlasLayout, clothBump, clothNormal, clothRoughness } = buildBookSpines(register, highAniso)
  const pageEdges = buildPageEdges(register, medAniso)
  const washiMenu = buildWashiMenu(register, highAniso)
  const contactShadow = buildContactShadow(register)
  const glowHalo = buildGlowHalo(register)
  const steamWisp = buildSteamWisp(register)
  const emberMote = buildEmberMote(register)
  const toriiWood = buildToriiWood(register, highAniso)
  const toriiPlaque = buildToriiPlaque(register, highAniso)
  const komainuGranite = buildKomainuGranite(register, highAniso)
  const komainuPedestal = buildKomainuPedestal(register, highAniso)
  const kakejikuScroll = buildKakejikuScroll(register, highAniso)
  const { ramenPosters, ramenPostersAtlas } = buildRamenPosters(register, medAniso)
  const komodaruCrest = buildKomodaruCrest(register, medAniso)
  const sakeLabels = buildSakeLabels(register, medAniso)
  const windowsDesktop = buildWindowsDesktop(register, highAniso)
  const laptopDeck = buildLaptopDeck(register, medAniso)
  const bedroomFloor = buildBedroomFloor(register, highAniso)
  const wovenRug = buildWovenRug(register, medAniso)

  return {
    cedarWood,
    hinokiWood,
    terrazzo,
    subwayTile,
    shelfWood,
    stainlessSteel,
    ceramicGlaze,
    signLightbox,
    norenPanels,
    norenAtlas,
    norenBump,
    norenNormal,
    norenRoughness,
    chochin,
    stallMarkers,
    stallMarkersAtlas,
    getStallMarkerUvRect,
    kifuda,
    kifudaAtlas,
    getKifudaUvRect,
    bookSpineAtlases,
    bookSpineAtlasLayout,
    getBookSpineUvRect,
    clothBump,
    clothNormal,
    clothRoughness,
    pageEdges,
    washiMenu,
    contactShadow,
    glowHalo,
    steamWisp,
    emberMote,
    toriiWood,
    toriiPlaque,
    komainuGranite,
    komainuPedestal,
    kakejikuScroll,
    ramenPosters,
    ramenPostersAtlas,
    getPosterUvRect,
    komodaruCrest,
    sakeLabels,
    windowsDesktop,
    laptopDeck,
    bedroomFloor,
    wovenRug,
    dispose,
  }
}

function yieldToMain() {
  return new Promise((resolve) => {
    setTimeout(resolve, 0)
  })
}

export async function createRamenTexturesAsync(maxAnisotropy = 4, { onProgress, signal } = {}) {
  if (signal?.aborted) return null

  const { register, dispose, highAniso, medAniso, lowAniso } = createTextureRegistry(maxAnisotropy)
  const bookBuilder = createBookSpinesBuilder(register, highAniso)
  const bookBatchSize = 6
  const bookBatchCount = Math.ceil(bookBuilder.totalBooks / bookBatchSize)

  const out = {}
  const steps = [
    () => { out.cedarWood = buildCedarWood(register, highAniso) },
    () => { out.hinokiWood = buildHinokiWood(register, highAniso) },
    () => { out.terrazzo = buildTerrazzo(register, highAniso) },
    () => { out.subwayTile = buildSubwayTile(register, medAniso) },
    () => {
      out.shelfWood = buildShelfWood(register, lowAniso)
      out.stainlessSteel = buildStainlessSteel(register, medAniso)
    },
    () => {
      out.ceramicGlaze = buildCeramicGlaze(register, medAniso)
      out.signLightbox = buildSignLightbox(register, highAniso)
    },
    () => {
      const noren = buildNorenTextures(register, medAniso)
      out.norenPanels = noren.norenPanels
      out.norenAtlas = noren.norenAtlas
      out.norenBump = noren.norenBump
      out.norenNormal = noren.norenNormal
      out.norenRoughness = noren.norenRoughness
    },
    () => {
      out.chochin = buildChochin(register, medAniso)
      const markers = buildStallMarkers(register, medAniso)
      out.stallMarkers = markers.stallMarkers
      out.stallMarkersAtlas = markers.stallMarkersAtlas
      out.getStallMarkerUvRect = getStallMarkerUvRect
      const kif = buildKifuda(register, medAniso)
      out.kifuda = kif.kifuda
      out.kifudaAtlas = kif.kifudaAtlas
      out.getKifudaUvRect = getKifudaUvRect
    },
    () => {
      bookBuilder.buildClothMaps()
    },
  ]

  for (let b = 0; b < bookBatchCount; b += 1) {
    const startIdx = b * bookBatchSize
    const endIdx = Math.min(bookBuilder.totalBooks, startIdx + bookBatchSize)
    steps.push(() => {
      for (let i = startIdx; i < endIdx; i += 1) {
        bookBuilder.renderBook(i)
      }
    })
  }

  steps.push(
    () => {
      const spines = bookBuilder.finalize()
      out.bookSpineAtlases = spines.bookSpineAtlases
      out.bookSpineAtlasLayout = spines.bookSpineAtlasLayout
      out.getBookSpineUvRect = getBookSpineUvRect
      out.clothBump = spines.clothBump
      out.clothNormal = spines.clothNormal
      out.clothRoughness = spines.clothRoughness
    },
    () => {
      out.pageEdges = buildPageEdges(register, medAniso)
      out.washiMenu = buildWashiMenu(register, highAniso)
    },
    () => {
      out.contactShadow = buildContactShadow(register)
      out.glowHalo = buildGlowHalo(register)
      out.steamWisp = buildSteamWisp(register)
      out.emberMote = buildEmberMote(register)
      out.toriiWood = buildToriiWood(register, highAniso)
      out.toriiPlaque = buildToriiPlaque(register, highAniso)
    },
    () => {
      out.komainuGranite = buildKomainuGranite(register, highAniso)
    },
    () => {
      out.komainuPedestal = buildKomainuPedestal(register, highAniso)
    },
    () => {
      out.kakejikuScroll = buildKakejikuScroll(register, highAniso)
      const posters = buildRamenPosters(register, medAniso)
      out.ramenPosters = posters.ramenPosters
      out.ramenPostersAtlas = posters.ramenPostersAtlas
      out.getPosterUvRect = getPosterUvRect
      out.komodaruCrest = buildKomodaruCrest(register, medAniso)
      out.sakeLabels = buildSakeLabels(register, medAniso)
      out.windowsDesktop = buildWindowsDesktop(register, highAniso)
      out.laptopDeck = buildLaptopDeck(register, medAniso)
    },
    () => {
      out.bedroomFloor = buildBedroomFloor(register, highAniso)
      out.wovenRug = buildWovenRug(register, medAniso)
    },
  )

  const totalSteps = steps.length
  for (let i = 0; i < totalSteps; i += 1) {
    if (signal?.aborted) {
      dispose()
      return null
    }
    steps[i]()
    onProgress?.(Math.min(1, (i + 1) / totalSteps))
    if (i < totalSteps - 1) {
      await yieldToMain()
      if (signal?.aborted) {
        dispose()
        return null
      }
    }
  }

  out.dispose = dispose
  return out
}

export function disposeRamenTextures(textures) {
  if (!textures) return
  if (typeof textures.dispose === 'function') {
    textures.dispose()
    return
  }
  textures.windowsDesktop?.map?.dispose?.()
  textures.windowsDesktop?.emissiveMap?.dispose?.()
  textures.laptopDeck?.map?.dispose?.()
  textures.laptopDeck?.emissiveMap?.dispose?.()
  textures.bedroomFloor?.map?.dispose?.()
  textures.bedroomFloor?.normalMap?.dispose?.()
  textures.bedroomFloor?.roughnessMap?.dispose?.()
  textures.wovenRug?.map?.dispose?.()
  textures.wovenRug?.normalMap?.dispose?.()
  textures.wovenRug?.roughnessMap?.dispose?.()
}
