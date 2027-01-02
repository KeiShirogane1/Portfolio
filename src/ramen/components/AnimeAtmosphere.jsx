import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

const IVY_COUNT = 84
const RESTING_PETAL_COUNT = 36
const DRIFTING_PETAL_COUNT = 28
const TOTAL_PETAL_COUNT = RESTING_PETAL_COUNT + DRIFTING_PETAL_COUNT
const MAX_RAIN_COUNT = 84

const RAIN_SLANT = -0.09
const RAIN_SLANT_TAN = Math.tan(Math.abs(RAIN_SLANT))

const SCRATCH_OBJ = new THREE.Object3D()
const SCRATCH_COLOR = new THREE.Color()
const SCRATCH_VEC = new THREE.Vector3()
const SCRATCH_LOOK_DIR = new THREE.Vector3()

const IVY_PALETTE = [
  '#193c28',
  '#214d33',
  '#2a5d3d',
  '#336e46',
  '#3c7a4f',
  '#1d462e',
]

const SAKURA_PALETTE = ['#F8C5D4', '#F2A7BE', '#FFE3EC']

const KOMAINU_BASES = [
  { x: -1.7, z: 0.59, rotY: 0.26 },
  { x: 1.7, z: 0.59, rotY: -0.26 },
]

function createRng(seed) {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}

function wrapRange(value, min, max) {
  const span = max - min
  return ((((value - min) % span) + span) % span) + min
}

// 3-leaf layered organic ivy sprig (~18 triangles total -> ultra-lean InstancedMesh)
function createIvyClusterGeometry() {
  const positions = []
  const leaves = [
    { rx: 0.22, ry: 0.0, rz: 0.0, ox: 0.0, oy: 0.0, oz: 0.0, sx: 1.0, sy: 1.0 },
    { rx: 0.34, ry: 2.08, rz: -0.18, ox: -0.011, oy: -0.004, oz: 0.004, sx: 0.84, sy: 0.86 },
    { rx: 0.30, ry: -2.12, rz: 0.16, ox: 0.011, oy: -0.003, oz: 0.003, sx: 0.78, sy: 0.80 },
  ]

  // Single pointed, gently cupped ovate ivy blade in local XZ/Y space
  const baseVerts = [
    [0.0, 0.0, 0.0], // 0: stem base
    [-0.022, 0.014, 0.004], // 1: lower-left lobe
    [0.022, 0.014, 0.004], // 2: lower-right lobe
    [-0.017, 0.036, 0.005], // 3: mid-left
    [0.017, 0.036, 0.005], // 4: mid-right
    [0.0, 0.056, -0.002], // 5: pointed tip
    [0.0, 0.026, -0.002], // 6: cupped central midrib
  ]
  const indices = [
    0, 1, 6,
    0, 6, 2,
    1, 3, 6,
    6, 4, 2,
    3, 5, 6,
    6, 5, 4,
  ]

  const euler = new THREE.Euler()
  const vec = new THREE.Vector3()

  for (let l = 0; l < leaves.length; l += 1) {
    const cfg = leaves[l]
    euler.set(cfg.rx, cfg.ry, cfg.rz)
    for (let i = 0; i < indices.length; i += 1) {
      const p = baseVerts[indices[i]]
      vec.set(p[0] * cfg.sx, p[1] * cfg.sy, p[2])
      vec.applyEuler(euler)
      positions.push(vec.x + cfg.ox, vec.y + cfg.oy, vec.z + cfg.oz)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.computeVertexNormals()
  return geo
}

// Delicate notched sakura cherry blossom petal (~8 triangles, gently cupped)
function createSakuraPetalGeometry() {
  const verts = [
    [0.0, 0.0, -0.015], // 0: petal base
    [-0.011, 0.0018, -0.003], // 1: mid-left
    [0.011, 0.0018, -0.003], // 2: mid-right
    [-0.010, 0.0024, 0.012], // 3: left tip lobe
    [0.010, 0.0024, 0.012], // 4: right tip lobe
    [0.0, 0.0005, 0.0085], // 5: signature sakura cleft notch
    [0.0, -0.0006, 0.0], // 6: gentle cupped center
  ]
  const indices = [
    0, 1, 6,
    0, 6, 2,
    1, 3, 6,
    6, 4, 2,
    3, 5, 6,
    6, 5, 4,
  ]

  const positions = []
  for (let i = 0; i < indices.length; i += 1) {
    const p = verts[indices[i]]
    positions.push(p[0], p[1], p[2])
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.computeVertexNormals()
  return geo
}

// Procedural 512x256 Digital Matte Extension: Makoto Shinkai twilight-indigo sky,
// luminous crescent moon, subtle night clouds, distant machiya/temple roofs & golden windows
function createMatteSkyTexture() {
  const w = 512
  const h = 256
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  const rand = createRng(90421)

  // 1. Twilight-indigo Makoto Shinkai sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h)
  skyGrad.addColorStop(0.0, '#040712')
  skyGrad.addColorStop(0.28, '#081128')
  skyGrad.addColorStop(0.56, '#12244a')
  skyGrad.addColorStop(0.73, '#1d3460')
  skyGrad.addColorStop(0.83, '#222d4a')
  skyGrad.addColorStop(1.0, '#060812')
  ctx.fillStyle = skyGrad
  ctx.fillRect(0, 0, w, h)

  // Subtle cool horizon atmospheric glow band
  const horizonGlow = ctx.createRadialGradient(w * 0.72, h * 0.64, 12, w * 0.72, h * 0.64, 220)
  horizonGlow.addColorStop(0, 'rgba(104, 148, 225, 0.20)')
  horizonGlow.addColorStop(0.5, 'rgba(52, 86, 152, 0.09)')
  horizonGlow.addColorStop(1, 'rgba(16, 28, 56, 0)')
  ctx.fillStyle = horizonGlow
  ctx.fillRect(0, 0, w, h)

  // 2. Pinpoint midnight starfield
  for (let i = 0; i < 96; i += 1) {
    const sx = rand() * w
    const sy = 6 + Math.pow(rand(), 1.35) * 136
    const sr = 0.45 + rand() * 1.15
    const alpha = 0.22 + rand() * 0.62
    const tint = rand()
    ctx.fillStyle =
      tint > 0.7
        ? `rgba(195, 222, 255, ${alpha.toFixed(2)})`
        : tint > 0.3
          ? `rgba(232, 240, 255, ${alpha.toFixed(2)})`
          : `rgba(255, 232, 198, ${(alpha * 0.85).toFixed(2)})`
    ctx.beginPath()
    ctx.arc(sx, sy, sr, 0, Math.PI * 2)
    ctx.fill()
  }

  // 3. Soft luminous crescent moon (upper-left viewer sky on BackSide cylinder, u ~ 0.72)
  const moonX = 368
  const moonY = 64

  const outerHalo = ctx.createRadialGradient(moonX, moonY, 6, moonX, moonY, 78)
  outerHalo.addColorStop(0, 'rgba(164, 206, 255, 0.36)')
  outerHalo.addColorStop(0.35, 'rgba(110, 158, 235, 0.14)')
  outerHalo.addColorStop(1, 'rgba(40, 70, 130, 0)')
  ctx.fillStyle = outerHalo
  ctx.beginPath()
  ctx.arc(moonX, moonY, 78, 0, Math.PI * 2)
  ctx.fill()

  const innerCorona = ctx.createRadialGradient(moonX, moonY, 4, moonX, moonY, 22)
  innerCorona.addColorStop(0, 'rgba(226, 240, 255, 0.52)')
  innerCorona.addColorStop(1, 'rgba(155, 198, 255, 0)')
  ctx.fillStyle = innerCorona
  ctx.beginPath()
  ctx.arc(moonX, moonY, 22, 0, Math.PI * 2)
  ctx.fill()

  // Carve crisp crescent on a scratch mini-canvas so the shadow limb stays transparent
  const moonCanvas = document.createElement('canvas')
  moonCanvas.width = 48
  moonCanvas.height = 48
  const mctx = moonCanvas.getContext('2d')
  mctx.fillStyle = '#eef5ff'
  mctx.beginPath()
  mctx.arc(24, 24, 11.5, 0, Math.PI * 2)
  mctx.fill()
  mctx.globalCompositeOperation = 'destination-out'
  mctx.beginPath()
  mctx.arc(29.5, 20.5, 10.6, 0, Math.PI * 2)
  mctx.fill()
  ctx.drawImage(moonCanvas, moonX - 24, moonY - 24)

  // 4. Subtle drifting silver-indigo night clouds
  const cloudBands = [
    { x: 96, y: 118, rx: 78, ry: 11, alpha: 0.24 },
    { x: 158, y: 132, rx: 92, ry: 13, alpha: 0.20 },
    { x: 288, y: 104, rx: 86, ry: 10, alpha: 0.22 },
    { x: 382, y: 116, rx: 96, ry: 14, alpha: 0.26 },
    { x: 446, y: 134, rx: 74, ry: 11, alpha: 0.22 },
    { x: 46, y: 142, rx: 68, ry: 10, alpha: 0.19 },
  ]
  for (let i = 0; i < cloudBands.length; i += 1) {
    const c = cloudBands[i]
    const grad = ctx.createRadialGradient(c.x, c.y - c.ry * 0.3, 4, c.x, c.y, c.rx)
    grad.addColorStop(0, `rgba(148, 186, 244, ${(c.alpha * 0.72).toFixed(2)})`)
    grad.addColorStop(0.42, `rgba(42, 68, 118, ${c.alpha.toFixed(2)})`)
    grad.addColorStop(1, 'rgba(18, 32, 64, 0)')
    ctx.save()
    ctx.translate(c.x, c.y)
    ctx.scale(1, c.ry / c.rx)
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(0, 0, c.rx, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // 5. Distant ridge & temple pagoda silhouette layer
  ctx.fillStyle = '#0b1226'
  ctx.beginPath()
  ctx.moveTo(0, h)
  ctx.lineTo(0, 184)
  for (let x = 0; x <= w; x += 16) {
    const ridgeY = 176 + Math.sin(x * 0.024) * 7 + Math.cos(x * 0.055 + 1.2) * 4
    ctx.lineTo(x, ridgeY)
  }
  ctx.lineTo(w, h)
  ctx.closePath()
  ctx.fill()

  // Two distant Japanese temple/pagoda silhouettes with upturned eaves
  const drawTempleRoof = (cx, baseY, width, tiers) => {
    ctx.fillStyle = '#091022'
    for (let t = 0; t < tiers; t += 1) {
      const tw = width * (1 - t * 0.22)
      const ty = baseY - t * 11
      ctx.beginPath()
      ctx.moveTo(cx - tw * 0.62, ty)
      ctx.quadraticCurveTo(cx - tw * 0.28, ty - 2, cx, ty - 9)
      ctx.quadraticCurveTo(cx + tw * 0.28, ty - 2, cx + tw * 0.62, ty)
      ctx.lineTo(cx + tw * 0.44, ty + 4)
      ctx.lineTo(cx - tw * 0.44, ty + 4)
      ctx.closePath()
      ctx.fill()
      ctx.fillRect(cx - tw * 0.28, ty + 2, tw * 0.56, 9)
    }
    // Finial spire
    ctx.fillRect(cx - 1, baseY - tiers * 11 - 7, 2, 10)
  }
  drawTempleRoof(118, 178, 36, 3)
  drawTempleRoof(404, 176, 42, 2)

  // 6. Midground clustered Japanese machiya rooftops silhouette
  ctx.fillStyle = '#060914'
  ctx.fillRect(0, 206, w, h - 206)

  const windows = []
  let cursorX = -6
  while (cursorX < w + 12) {
    const bw = 18 + Math.floor(rand() * 24)
    const roofY = 184 + Math.floor(rand() * 20)
    const roofH = 6 + Math.floor(rand() * 7)
    const overhang = 3 + Math.floor(rand() * 3)

    // Machiya body
    ctx.fillStyle = '#060914'
    ctx.fillRect(cursorX, roofY, bw, h - roofY)

    // Swept pitched tile gable/eave
    ctx.beginPath()
    ctx.moveTo(cursorX - overhang, roofY + 2)
    ctx.quadraticCurveTo(cursorX + bw * 0.25, roofY - roofH * 0.45, cursorX + bw * 0.5, roofY - roofH)
    ctx.quadraticCurveTo(cursorX + bw * 0.75, roofY - roofH * 0.45, cursorX + bw + overhang, roofY + 2)
    ctx.closePath()
    ctx.fill()

    // Collect warm distant shoji window pinpoints
    const cols = Math.max(1, Math.floor((bw - 6) / 6))
    for (let c = 0; c < cols; c += 1) {
      if (rand() > 0.56) {
        const wx = cursorX + 4 + c * 6 + (rand() - 0.5) * 1.2
        const wy = roofY + 6 + Math.floor(rand() * 22)
        if (wy < 236) {
          windows.push({
            x: wx,
            y: wy,
            w: rand() > 0.5 ? 2.6 : 1.9,
            h: rand() > 0.4 ? 3.2 : 2.1,
            warm: rand(),
            glow: rand() > 0.62,
          })
        }
      }
    }

    cursorX += bw - 2 + Math.floor(rand() * 5)
  }

  // 7. Tiny glowing warm golden distant window pinpoints
  for (let i = 0; i < windows.length; i += 1) {
    const win = windows[i]
    if (win.glow) {
      const wg = ctx.createRadialGradient(
        win.x + win.w * 0.5,
        win.y + win.h * 0.5,
        0.5,
        win.x + win.w * 0.5,
        win.y + win.h * 0.5,
        5.5
      )
      wg.addColorStop(0, 'rgba(255, 200, 108, 0.42)')
      wg.addColorStop(1, 'rgba(255, 160, 64, 0)')
      ctx.fillStyle = wg
      ctx.fillRect(win.x - 5, win.y - 5, 12, 12)
    }
    ctx.fillStyle =
      win.warm > 0.65 ? '#ffe4a8' : win.warm > 0.25 ? '#ffca6e' : '#ffab4e'
    ctx.fillRect(win.x, win.y, win.w, win.h)
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.ClampToEdgeWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.needsUpdate = true
  return texture
}

// Soft vertical tapered alpha gradient so rain streaks glisten instead of showing hard bar edges
function createRainStreakTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 8
  canvas.height = 64
  const ctx = canvas.getContext('2d')

  const grad = ctx.createLinearGradient(0, 0, 0, 64)
  grad.addColorStop(0.0, 'rgba(255,255,255,0)')
  grad.addColorStop(0.28, 'rgba(255,255,255,0.45)')
  grad.addColorStop(0.68, 'rgba(255,255,255,1.0)')
  grad.addColorStop(0.92, 'rgba(255,255,255,0.55)')
  grad.addColorStop(1.0, 'rgba(255,255,255,0)')

  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 8, 64)

  const texture = new THREE.CanvasTexture(canvas)
  texture.needsUpdate = true
  return texture
}

// Crossed 2-plane rain streak (4 triangles) so glistening streaks remain visible from all camera angles
function createRainStreakGeometry() {
  const hw = 0.0026
  const hh = 0.12
  const positions = new Float32Array([
    // Plane 1 (XY)
    -hw, -hh, 0,  hw, -hh, 0,  hw, hh, 0,
    -hw, -hh, 0,  hw, hh, 0,  -hw, hh, 0,
    // Plane 2 (ZY)
    0, -hh, -hw,  0, -hh, hw,  0, hh, hw,
    0, -hh, -hw,  0, hh, hw,   0, hh, -hw,
  ])
  const uvs = new Float32Array([
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1,
  ])
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  return geo
}

// Deterministically generate 84 creeping ivy & shrine moss transforms aligned to real scene props:
// - Torii lower pillars & stone plinths: x = ±1.35, z = 0.30 (44 clusters)
// - Komainu rotated granite plinths: x = ±1.70, z = 0.59, rotY = ±0.26 (26 clusters)
// - Outer Book Nook cedar casing front corners: x = ±1.28, z = 0.04..0.13 (14 clusters)
function createIvyPlacements() {
  const rand = createRng(314159)
  const items = []

  // 1. Torii Gate lower pillars & kamebara stone plinths (22 per side = 44)
  for (const side of [-1, 1]) {
    const px = side * 1.35
    const pz = 0.30

    // 7 mossy tufts around the beveled stone plinth & collar (y in [0.015, 0.165])
    for (let i = 0; i < 7; i += 1) {
      const frac = i / 7
      // Hug front, outer, and angled faces cleanly without entering doorway |x| < 1.24
      const angle =
        side < 0
          ? -Math.PI * 0.18 + frac * Math.PI * 1.35
          : Math.PI * 1.18 - frac * Math.PI * 1.35
      const r = 0.078 + rand() * 0.022
      const y = 0.018 + rand() * 0.145
      const x = px + Math.cos(angle) * r
      const z = pz + Math.sin(angle) * r

      items.push({
        pos: [Math.abs(x) < 1.255 ? side * 1.255 : x, y, z],
        rot: [
          0.35 + (rand() - 0.5) * 0.5,
          -angle + Math.PI * 0.5 + (rand() - 0.5) * 0.6,
          (rand() - 0.5) * 0.6,
        ],
        scale: 0.92 + rand() * 0.62,
        colorIndex: i % 3, // deeper shrine moss shades at stone base
      })
    }

    // 15 helical climbing ivy clusters wrapping up the lower vermilion pillar (y in [0.17, 1.44])
    for (let i = 0; i < 15; i += 1) {
      const frac = i / 14
      const y = 0.17 + frac * 1.26 + (rand() - 0.5) * 0.04
      // Spiral organically around the outer/front arc of the pillar
      const spiralAngle =
        side < 0
          ? 0.25 + frac * Math.PI * 2.45 + (rand() - 0.5) * 0.3
          : Math.PI - 0.25 - frac * Math.PI * 2.45 + (rand() - 0.5) * 0.3
      const radius = 0.056 + (1 - frac) * 0.008 + rand() * 0.008
      const rawX = px + Math.cos(spiralAngle) * radius
      const clampedX = Math.abs(rawX) < 1.27 ? side * 1.27 : rawX
      const z = pz + Math.sin(spiralAngle) * radius

      items.push({
        pos: [clampedX, y, z],
        rot: [
          0.18 + (rand() - 0.5) * 0.45,
          Math.atan2(clampedX - px, z - pz) + (rand() - 0.5) * 0.45,
          (rand() - 0.5) * 0.55,
        ],
        scale: (1.05 - frac * 0.28) * (0.85 + rand() * 0.42),
        colorIndex: 1 + Math.floor(rand() * 4),
      })
    }
  }

  // 2. Komainu Stone Plinths (13 per statue = 26)
  for (let s = 0; s < KOMAINU_BASES.length; s += 1) {
    const st = KOMAINU_BASES[s]
    const cosY = Math.cos(st.rotY)
    const sinY = Math.sin(st.rotY)
    const toWorld = (lx, ly, lz) => [
      st.x + lx * cosY + lz * sinY,
      ly,
      st.z - lx * sinY + lz * cosY,
    ]

    // 5 base-plinth moss clusters hugging bottom corners & shelf seam (y in [0.015, 0.085])
    const baseSpots = [
      [-0.182, 0.028, 0.145],
      [0.182, 0.032, 0.148],
      [-0.185, 0.048, -0.045],
      [0.185, 0.042, -0.038],
      [s === 0 ? -0.145 : 0.145, 0.022, 0.182],
    ]
    for (let i = 0; i < baseSpots.length; i += 1) {
      const [lx, ly, lz] = baseSpots[i]
      items.push({
        pos: toWorld(lx + (rand() - 0.5) * 0.02, ly + rand() * 0.02, lz + (rand() - 0.5) * 0.02),
        rot: [0.42 + (rand() - 0.5) * 0.35, st.rotY + Math.atan2(lx, lz), (rand() - 0.5) * 0.45],
        scale: 1.05 + rand() * 0.55,
        colorIndex: i % 3,
      })
    }

    // 5 climbing sprigs on left/right shaft faces (keeping front "献" tablet clear!)
    const shaftSpots = [
      [-0.146, 0.14, 0.06],
      [-0.148, 0.25, -0.02],
      [-0.144, 0.35, 0.07],
      [0.146, 0.17, 0.05],
      [0.148, 0.31, -0.03],
    ]
    for (let i = 0; i < shaftSpots.length; i += 1) {
      const [lx, ly, lz] = shaftSpots[i]
      items.push({
        pos: toWorld(lx, ly + (rand() - 0.5) * 0.03, lz + (rand() - 0.5) * 0.03),
        rot: [0.22 + (rand() - 0.5) * 0.4, st.rotY + (lx < 0 ? -Math.PI / 2 : Math.PI / 2), (rand() - 0.5) * 0.5],
        scale: 0.85 + rand() * 0.45,
        colorIndex: 1 + Math.floor(rand() * 4),
      })
    }

    // 3 cascading moss/ivy drapes along overhanging mossy cap corners (y in [0.41, 0.47])
    const capSpots = [
      [-0.178, 0.435, 0.135],
      [0.178, 0.442, 0.132],
      [s === 0 ? -0.176 : 0.176, 0.425, -0.04],
    ]
    for (let i = 0; i < capSpots.length; i += 1) {
      const [lx, ly, lz] = capSpots[i]
      items.push({
        pos: toWorld(lx, ly, lz),
        rot: [0.58 + (rand() - 0.5) * 0.35, st.rotY + Math.atan2(lx, lz), (rand() - 0.5) * 0.45],
        scale: 0.92 + rand() * 0.42,
        colorIndex: 2 + Math.floor(rand() * 3),
      })
    }
  }

  // 3. Lower outer Book Nook cedar casing corners (7 per side = 14)
  // Strictly outside doorway opening (|x| >= 1.255, z in [0.03, 0.13], y in [0.018, 0.65])
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i += 1) {
      const frac = i / 6
      const y = 0.02 + frac * 0.61 + (rand() - 0.5) * 0.025
      const x = side * (1.268 + rand() * 0.042)
      const z = 0.038 + rand() * 0.088
      items.push({
        pos: [x, y, z],
        rot: [
          0.26 + (rand() - 0.5) * 0.4,
          side < 0 ? -0.45 + (rand() - 0.5) * 0.6 : 0.45 + (rand() - 0.5) * 0.6,
          (rand() - 0.5) * 0.48,
        ],
        scale: (0.98 - frac * 0.25) * (0.82 + rand() * 0.42),
        colorIndex: Math.floor(rand() * IVY_PALETTE.length),
      })
    }
  }

  return items.slice(0, IVY_COUNT)
}

function isInsideStoneFootprint(x, z) {
  // Torii stone plinth footprints at (±1.35, 0.30)
  if (Math.abs(Math.abs(x) - 1.35) < 0.12 && Math.abs(z - 0.30) < 0.12) return true
  // Komainu granite pedestal footprints at (±1.70, 0.59)
  if (Math.abs(Math.abs(x) - 1.70) < 0.24 && Math.abs(z - 0.59) < 0.24) return true
  return false
}

function createPetalSeeds() {
  const rand = createRng(528491)
  const resting = []

  // 4 resting petals perched on Komainu overhanging mossy caps (y = 0.484)
  for (let s = 0; s < KOMAINU_BASES.length; s += 1) {
    const st = KOMAINU_BASES[s]
    const cosY = Math.cos(st.rotY)
    const sinY = Math.sin(st.rotY)
    for (let k = 0; k < 2; k += 1) {
      const lx = (k === 0 ? -0.11 : 0.12) + (rand() - 0.5) * 0.03
      const lz = (k === 0 ? 0.11 : -0.09) + (rand() - 0.5) * 0.03
      resting.push({
        pos: [st.x + lx * cosY + lz * sinY, 0.484, st.z - lx * sinY + lz * cosY],
        rot: [(rand() - 0.5) * 0.16, rand() * Math.PI * 2, (rand() - 0.5) * 0.16],
        scale: 0.95 + rand() * 0.42,
        colorIndex: Math.floor(rand() * SAKURA_PALETTE.length),
      })
    }
  }

  // 2 resting petals perched on Torii stone plinth ledges (y = 0.114)
  for (const side of [-1, 1]) {
    resting.push({
      pos: [side * 1.35 + (rand() - 0.5) * 0.06, 0.114, 0.355 + rand() * 0.015],
      rot: [(rand() - 0.5) * 0.12, rand() * Math.PI * 2, (rand() - 0.5) * 0.12],
      scale: 0.9 + rand() * 0.38,
      colorIndex: Math.floor(rand() * SAKURA_PALETTE.length),
    })
  }

  // 30 resting petals scattered organically across the bookshelf wood threshold & Torii approach
  let attempts = 0
  while (resting.length < RESTING_PETAL_COUNT && attempts < 240) {
    attempts += 1
    const cluster = rand()
    let x = 0
    let z = 0
    if (cluster < 0.48) {
      // Warm central approach threshold between Torii pillars & front shelf edge
      x = (rand() - 0.5) * 2.35
      z = 0.16 + rand() * 1.00
    } else if (cluster < 0.80) {
      // Drifted naturally alongside Torii bases and Komainu approaches
      const side = rand() > 0.5 ? 1 : -1
      x = side * (1.05 + rand() * 1.18)
      z = 0.18 + rand() * 0.98
    } else {
      // Outer shelf edges near flanking books
      const side = rand() > 0.5 ? 1 : -1
      x = side * (1.90 + rand() * 0.72)
      z = 0.36 + rand() * 0.80
    }
    if (isInsideStoneFootprint(x, z)) continue

    resting.push({
      pos: [x, 0.0045 + rand() * 0.002, z],
      rot: [(rand() - 0.5) * 0.14, rand() * Math.PI * 2, (rand() - 0.5) * 0.14],
      scale: 0.85 + rand() * 0.55,
      colorIndex: Math.floor(rand() * SAKURA_PALETTE.length),
    })
  }

  // 28 gently drifting petals in exterior moonlit air (z in [+0.25, +2.4])
  const drifting = []
  for (let i = 0; i < DRIFTING_PETAL_COUNT; i += 1) {
    drifting.push({
      baseX: -2.25 + rand() * 4.5,
      baseY: 0.18 + rand() * 3.12,
      baseZ: 0.28 + rand() * 2.08,
      speedY: 0.14 + rand() * 0.16,
      speedX: -(0.12 + rand() * 0.14),
      swayAmpX: 0.07 + rand() * 0.11,
      swayAmpZ: 0.05 + rand() * 0.09,
      swayFreq: 0.75 + rand() * 0.95,
      phase: rand() * Math.PI * 2,
      tumbleX: 0.9 + rand() * 1.3,
      tumbleY: 0.6 + rand() * 1.1,
      tumbleZ: 0.7 + rand() * 1.2,
      scale: 0.95 + rand() * 0.52,
      colorIndex: Math.floor(rand() * SAKURA_PALETTE.length),
    })
  }

  return { resting, drifting }
}

function createRainSeeds() {
  const rand = createRng(771239)
  const seeds = []
  for (let i = 0; i < MAX_RAIN_COUNT; i += 1) {
    seeds.push({
      baseX: -2.38 + rand() * 4.76,
      baseY: 0.12 + rand() * 3.30,
      baseZ: 0.38 + rand() * 2.24, // strictly outside nook entrance (z in [+0.35, +2.65])
      speed: 2.75 + rand() * 1.55,
      lengthScale: 0.78 + rand() * 0.58,
      widthScale: 0.75 + rand() * 0.45,
      phase: rand(),
    })
  }
  return seeds
}

function AnimeAtmosphere({ reducedMotion = false, quality, exteriorActiveRef }) {
  const rootRef = useRef(null)
  const ivyRef = useRef(null)
  const petalsRef = useRef(null)
  const rainRef = useRef(null)
  const simTimeRef = useRef(0)
  const petalsStaticUploadedRef = useRef(false)
  const lastRainStateRef = useRef({
    valid: false,
    activeCount: -1,
    pos: new THREE.Vector3(),
    quat: new THREE.Quaternion(),
  })

  const activeRainCount = quality?.isMobile ? 42 : MAX_RAIN_COUNT

  const ivyPlacements = useMemo(() => createIvyPlacements(), [])
  const petalSeeds = useMemo(() => createPetalSeeds(), [])
  const rainSeeds = useMemo(() => createRainSeeds(), [])

  const assets = useMemo(() => {
    const ivyGeo = createIvyClusterGeometry()
    const ivyMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.62,
      metalness: 0.04,
      side: THREE.DoubleSide,
    })

    const petalGeo = createSakuraPetalGeometry()
    const petalMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#381824',
      emissiveIntensity: 0.24,
      roughness: 0.48,
      metalness: 0.02,
      side: THREE.DoubleSide,
    })

    // Curved digital matte backdrop cylinder arc: radius 16m, y in [-4, 11], z < 4
    const matteTex = createMatteSkyTexture()
    const matteGeo = new THREE.CylinderGeometry(
      16,
      16,
      15,
      48,
      1,
      true,
      Math.PI * 0.47,
      Math.PI * 1.06
    )
    const matteMat = new THREE.MeshBasicMaterial({
      map: matteTex,
      side: THREE.BackSide,
      fog: false,
      depthWrite: true,
      toneMapped: true,
    })

    // Subtle glistening night rain streak geometry & tapered alpha material
    const rainTex = createRainStreakTexture()
    const rainGeo = createRainStreakGeometry()
    const rainMat = new THREE.MeshBasicMaterial({
      color: '#B8D6FF',
      alphaMap: rainTex,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
    })

    return {
      ivyGeo,
      ivyMat,
      petalGeo,
      petalMat,
      matteTex,
      matteGeo,
      matteMat,
      rainTex,
      rainGeo,
      rainMat,
    }
  }, [])

  useEffect(() => {
    return () => {
      assets.ivyGeo.dispose()
      assets.ivyMat.dispose()
      assets.petalGeo.dispose()
      assets.petalMat.dispose()
      assets.matteTex.dispose()
      assets.matteGeo.dispose()
      assets.matteMat.dispose()
      assets.rainTex.dispose()
      assets.rainGeo.dispose()
      assets.rainMat.dispose()
    }
  }, [assets])

  // Populate static creeping ivy & shrine moss once
  useEffect(() => {
    const mesh = ivyRef.current
    if (!mesh) return

    mesh.count = ivyPlacements.length
    for (let i = 0; i < ivyPlacements.length; i += 1) {
      const item = ivyPlacements[i]
      SCRATCH_OBJ.position.set(item.pos[0], item.pos[1], item.pos[2])
      SCRATCH_OBJ.rotation.set(item.rot[0], item.rot[1], item.rot[2])
      SCRATCH_OBJ.scale.setScalar(item.scale)
      SCRATCH_OBJ.updateMatrix()
      mesh.setMatrixAt(i, SCRATCH_OBJ.matrix)

      SCRATCH_COLOR.set(IVY_PALETTE[item.colorIndex % IVY_PALETTE.length])
      mesh.setColorAt(i, SCRATCH_COLOR)
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [ivyPlacements])

  // Populate static resting sakura petals & per-instance blossom colors for all 64 petals
  useEffect(() => {
    const mesh = petalsRef.current
    if (!mesh) return

    const { resting, drifting } = petalSeeds
    mesh.count = resting.length + drifting.length

    for (let i = 0; i < resting.length; i += 1) {
      const p = resting[i]
      SCRATCH_OBJ.position.set(p.pos[0], p.pos[1], p.pos[2])
      SCRATCH_OBJ.rotation.set(p.rot[0], p.rot[1], p.rot[2])
      SCRATCH_OBJ.scale.setScalar(p.scale)
      SCRATCH_OBJ.updateMatrix()
      mesh.setMatrixAt(i, SCRATCH_OBJ.matrix)

      SCRATCH_COLOR.set(SAKURA_PALETTE[p.colorIndex % SAKURA_PALETTE.length])
      mesh.setColorAt(i, SCRATCH_COLOR)
    }

    for (let i = 0; i < drifting.length; i += 1) {
      const d = drifting[i]
      const idx = resting.length + i
      SCRATCH_OBJ.position.set(d.baseX, d.baseY, d.baseZ)
      SCRATCH_OBJ.rotation.set(d.phase, d.phase * 0.7, d.phase * 0.4)
      SCRATCH_OBJ.scale.setScalar(d.scale)
      SCRATCH_OBJ.updateMatrix()
      mesh.setMatrixAt(idx, SCRATCH_OBJ.matrix)

      SCRATCH_COLOR.set(SAKURA_PALETTE[d.colorIndex % SAKURA_PALETTE.length])
      mesh.setColorAt(idx, SCRATCH_COLOR)
    }

    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [petalSeeds])

  // Initialize rain instance count & initial frame matrices (avoid any 1-frame flash at origin)
  useEffect(() => {
    const mesh = rainRef.current
    if (!mesh) return
    mesh.count = activeRainCount
    for (let i = 0; i < activeRainCount; i += 1) {
      const r = rainSeeds[i]
      SCRATCH_OBJ.position.set(r.baseX, r.baseY, r.baseZ)
      SCRATCH_OBJ.rotation.set(0, 0, RAIN_SLANT)
      SCRATCH_OBJ.scale.set(r.widthScale, r.lengthScale, 1)
      SCRATCH_OBJ.updateMatrix()
      mesh.setMatrixAt(i, SCRATCH_OBJ.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
    lastRainStateRef.current.valid = false
  }, [activeRainCount, rainSeeds])

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    root.traverse((obj) => {
      obj.updateMatrix()
      obj.matrixAutoUpdate = false
    })
  }, [])

  useFrame((state, delta) => {
    if (exteriorActiveRef && !exteriorActiveRef.current) return
    if (rootRef.current && !rootRef.current.visible) return
    const dt = Math.min(delta, 0.05)
    if (!reducedMotion) {
      simTimeRef.current += dt
      petalsStaticUploadedRef.current = false
      lastRainStateRef.current.valid = false
    } else if (simTimeRef.current === 0) {
      simTimeRef.current = 1.6
    }

    const t = simTimeRef.current
    const camPos = state.camera.position
    const camQuat = state.camera.quaternion

    state.camera.getWorldDirection(SCRATCH_LOOK_DIR)
    if (camPos.z < 0.2 && SCRATCH_LOOK_DIR.z >= 0.25) return

    // 1. Animate 28 drifting sakura petals in exterior moonlit air (z in [+0.25, +2.4])
    const petalMesh = petalsRef.current
    if (petalMesh && petalMesh.visible && (!reducedMotion || !petalsStaticUploadedRef.current)) {
      const { resting, drifting } = petalSeeds
      const offset = resting.length
      for (let i = 0; i < drifting.length; i += 1) {
        const d = drifting[i]
        const y = wrapRange(d.baseY - t * d.speedY, 0.16, 3.32)
        const rawX = wrapRange(d.baseX + t * d.speedX, -2.35, 2.35)
        const x = rawX + Math.sin(t * d.swayFreq + d.phase) * d.swayAmpX
        const z = THREE.MathUtils.clamp(
          d.baseZ + Math.cos(t * (d.swayFreq * 0.85) + d.phase * 1.3) * d.swayAmpZ,
          0.25,
          2.4
        )

        // Smooth edge fade near top spawn and floor threshold
        const edgeFade =
          THREE.MathUtils.smoothstep(y, 0.16, 0.42) *
          (1 - THREE.MathUtils.smoothstep(y, 3.02, 3.32))

        SCRATCH_OBJ.position.set(x, y, z)
        SCRATCH_OBJ.rotation.set(
          t * d.tumbleX + d.phase,
          t * d.tumbleY + d.phase * 1.4,
          Math.sin(t * d.tumbleZ + d.phase) * 0.85
        )
        SCRATCH_OBJ.scale.setScalar(Math.max(0.0001, d.scale * edgeFade))
        SCRATCH_OBJ.updateMatrix()
        petalMesh.setMatrixAt(offset + i, SCRATCH_OBJ.matrix)
      }
      petalMesh.instanceMatrix.needsUpdate = true
      if (reducedMotion) {
        petalsStaticUploadedRef.current = true
      }
    }

    // 2. Animate glistening exterior night rain streaks (strictly outside z in [+0.35, +2.65])
    const rainMesh = rainRef.current
    if (rainMesh && rainMesh.visible) {
      const lastRain = lastRainStateRef.current
      const skipRain =
        reducedMotion &&
        lastRain.valid &&
        lastRain.activeCount === activeRainCount &&
        lastRain.pos.distanceToSquared(camPos) < 1e-9 &&
        Math.abs(lastRain.quat.dot(camQuat)) > 0.9999999

      if (!skipRain) {
        rainMesh.count = activeRainCount
        for (let i = 0; i < activeRainCount; i += 1) {
          const r = rainSeeds[i]
          const travel = t * r.speed
          const y = wrapRange(r.baseY - travel, 0.10, 3.45)
          const x = wrapRange(r.baseX - travel * RAIN_SLANT_TAN, -2.4, 2.4)
          const z = r.baseZ

          const vFade =
            THREE.MathUtils.smoothstep(y, 0.10, 0.36) *
            (1 - THREE.MathUtils.smoothstep(y, 3.18, 3.45))

          SCRATCH_VEC.set(x, y, z)
          const camFade = THREE.MathUtils.smoothstep(SCRATCH_VEC.distanceTo(camPos), 0.28, 0.65)
          const visibleScale = Math.max(0.0001, vFade * camFade)

          SCRATCH_OBJ.position.set(x, y, z)
          SCRATCH_OBJ.rotation.set(0, 0, RAIN_SLANT)
          SCRATCH_OBJ.scale.set(r.widthScale * visibleScale, r.lengthScale * visibleScale, 1)
          SCRATCH_OBJ.updateMatrix()
          rainMesh.setMatrixAt(i, SCRATCH_OBJ.matrix)
        }
        rainMesh.instanceMatrix.needsUpdate = true
        if (reducedMotion) {
          lastRain.valid = true
          lastRain.activeCount = activeRainCount
          lastRain.pos.copy(camPos)
          lastRain.quat.copy(camQuat)
        }
      }
    }
  })

  return (
    <group ref={rootRef} name="AnimeAtmosphere">
      {/* Digital Matte Extension: Curved Midnight Tokyo / Shrine Alley Sky & Distant Rooftops */}
      <mesh
        name="MidnightTokyoMatteBackdrop"
        position={[0, 3.5, 0.2]}
        geometry={assets.matteGeo}
        material={assets.matteMat}
        raycast={() => null}
      />

      {/* Procedural Creeping Ivy & Shrine Moss (84 instanced 3-leaf clusters) */}
      <instancedMesh
        ref={ivyRef}
        name="CreepingIvyAndShrineMoss"
        args={[assets.ivyGeo, assets.ivyMat, IVY_COUNT]}
        receiveShadow
        frustumCulled={false}
        raycast={() => null}
      />

      {/* Procedural Sakura Petals (36 resting on threshold/plinths + 28 drifting in moonlight) */}
      <instancedMesh
        ref={petalsRef}
        name="SakuraPetals"
        args={[assets.petalGeo, assets.petalMat, TOTAL_PETAL_COUNT]}
        frustumCulled={false}
        raycast={() => null}
      />

      {/* Subtle Glistening Night Rain Streaks (strictly exterior z in [+0.35, +2.65]) */}
      <instancedMesh
        ref={rainRef}
        name="ExteriorNightRain"
        args={[assets.rainGeo, assets.rainMat, MAX_RAIN_COUNT]}
        renderOrder={2}
        frustumCulled={false}
        raycast={() => null}
      />
    </group>
  )
}

export default memo(AnimeAtmosphere)
