import { memo, useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { SkeletonUtils } from 'three-stdlib'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import * as THREE from 'three'
import { BEDROOM_BOUNDS, INTRO_SHELF_LAYOUT } from '../constants.js'

const DRACO_PATH = '/draco/'

const MODEL_PATHS = {
  bed: '/models/bedroom-bed.glb',
  desk: '/models/bedroom-desk.glb',
  chair: '/models/bedroom-chair.glb',
  laptop: '/models/bedroom-laptop.glb',
  dresser: '/models/bedroom-dresser.glb',
  bookshelf: '/models/bedroom-bookshelf.glb',
  lamp: '/models/bedroom-lamp.glb',
  plants: '/models/bedroom-plants.glb',
}

useGLTF.setDecoderPath(DRACO_PATH)
Object.values(MODEL_PATHS).forEach((path) => {
  useGLTF.preload(path, DRACO_PATH)
})

const MAX_WINDOW_RAIN = 48
const RAIN_SLANT = -0.09
const RAIN_SLANT_TAN = Math.tan(Math.abs(RAIN_SLANT))
const SCRATCH_OBJ = new THREE.Object3D()

const SCREEN_OPEN_COLOR = new THREE.Color('#ffffff')
const SCREEN_FALLBACK_COLOR = new THREE.Color('#14467d')
const SCREEN_CLOSED_COLOR = new THREE.Color('#090c12')
const PLANK_NORMAL_SCALE = new THREE.Vector2(0.32, 0.32)

const LAPTOP_SEATED_ROT_Y = Math.PI * 0.50
const LAPTOP_LOOKOUT_ROT_Y = Math.PI * 0.72
const LAPTOP_LID_CLOSED_X = 1.805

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

function mergePreparedParts(parts) {
  if (!parts || parts.length === 0) return null
  const mat4 = new THREE.Matrix4()
  const quat = new THREE.Quaternion()
  const euler = new THREE.Euler()
  const posVec = new THREE.Vector3()
  const scaleVec = new THREE.Vector3(1, 1, 1)
  const color = new THREE.Color()
  const prepared = []

  for (let i = 0; i < parts.length; i += 1) {
    const p = parts[i]
    const raw = p.geo
    const g = raw.index ? raw.toNonIndexed() : raw.clone()
    if (p.disposeSource !== false) {
      raw.dispose()
    }

    if (!g.attributes.normal) {
      g.computeVertexNormals()
    }
    const vertCount = g.attributes.position.count
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vertCount * 2), 2))
    }

    posVec.set(p.pos?.[0] ?? 0, p.pos?.[1] ?? 0, p.pos?.[2] ?? 0)
    if (p.rot) {
      euler.set(p.rot[0] ?? 0, p.rot[1] ?? 0, p.rot[2] ?? 0)
      quat.setFromEuler(euler)
    } else {
      quat.identity()
    }
    scaleVec.set(p.scale?.[0] ?? 1, p.scale?.[1] ?? 1, p.scale?.[2] ?? 1)
    mat4.compose(posVec, quat, scaleVec)
    g.applyMatrix4(mat4)

    if (p.color) {
      color.set(p.color)
      const colors = new Float32Array(vertCount * 3)
      for (let v = 0; v < vertCount; v += 1) {
        const base = v * 3
        colors[base] = color.r
        colors[base + 1] = color.g
        colors[base + 2] = color.b
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    }

    prepared.push(g)
  }

  const merged = mergeGeometries(prepared, false)
  for (let i = 0; i < prepared.length; i += 1) {
    prepared[i].dispose()
  }
  return merged
}

function makeBoxPart(size, pos, { rot, color } = {}) {
  return {
    geo: new THREE.BoxGeometry(size[0], size[1], size[2]),
    pos,
    rot,
    color,
  }
}

function cloneAndClampModel(
  sourceScene,
  { colorTint, roughnessFloor, metalnessCap, mapOverride, normalOverride } = {}
) {
  const cloned = SkeletonUtils.clone(sourceScene)
  const clonedMats = new Map()
  const tintColor = colorTint ? new THREE.Color(colorTint) : null

  cloned.traverse((obj) => {
    if (!obj.isMesh) return
    obj.castShadow = false
    obj.receiveShadow = true

    const wrapMaterial = (mat) => {
      if (!mat) return mat
      if (clonedMats.has(mat)) return clonedMats.get(mat)
      const next = mat.clone()
      const hasEmissive =
        Boolean(next.emissiveMap) ||
        (next.emissive && next.emissive.getHex() !== 0 && (next.emissiveIntensity ?? 1) > 0)
      if (!hasEmissive) {
        if ('envMapIntensity' in next) {
          next.envMapIntensity = Math.min(next.envMapIntensity ?? 1, 0.16)
        }
        if (mapOverride) {
          next.map = mapOverride
          if (normalOverride) next.normalMap = normalOverride
          if (next.color) next.color.set('#ffffff')
        }
        if (tintColor && next.color) {
          next.color.multiply(tintColor)
        }
        if (roughnessFloor != null && 'roughness' in next) {
          next.roughness = Math.max(next.roughness ?? roughnessFloor, roughnessFloor)
        }
        if (metalnessCap != null && 'metalness' in next) {
          next.metalness = Math.min(next.metalness ?? metalnessCap, metalnessCap)
        }
        next.needsUpdate = true
      }
      clonedMats.set(mat, next)
      return next
    }

    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map(wrapMaterial)
    } else if (obj.material) {
      obj.material = wrapMaterial(obj.material)
    }
  })

  return {
    scene: cloned,
    dispose: () => {
      for (const mat of clonedMats.values()) {
        mat.dispose?.()
      }
      clonedMats.clear()
    },
  }
}

function cloneLaptopRig(sourceScene, textures) {
  const cloned = SkeletonUtils.clone(sourceScene)
  const clonedMats = new Map()
  const screenMats = []
  const screenMeshes = []
  const deckMats = []
  const chassisTint = new THREE.Color('#3f444e')

  const winMap = textures?.windowsDesktop?.map || null
  const winEmissiveMap = textures?.windowsDesktop?.emissiveMap || null
  const deckMap = textures?.laptopDeck?.map || null
  const deckEmissiveMap = textures?.laptopDeck?.emissiveMap || null

  cloned.traverse((obj) => {
    if (!obj.isMesh) return
    obj.castShadow = false
    obj.receiveShadow = true

    const objName = obj.name || ''

    // Lift Laptop_Deck 1.4mm above Laptop_Base top (0.0137) so backlit keys & trackpad render cleanly
    if (objName === 'Laptop_Deck') {
      obj.position.y += 0.0014
    }
    if (objName === 'Laptop_Screen' || objName === 'classic_laptop_screen') {
      screenMeshes.push(obj)
    }

    const wrapMaterial = (mat) => {
      if (!mat) return mat
      if (clonedMats.has(mat)) return clonedMats.get(mat)
      const next = mat.clone()
      const matName = next.name || ''

      const isScreen =
        matName === 'Laptop_Screen' ||
        matName === 'classic_laptop_screen' ||
        objName === 'Laptop_Screen' ||
        objName === 'classic_laptop_screen'

      const isDeck = matName === 'Laptop_Deck' || objName === 'Laptop_Deck'

      if (isScreen) {
        next.map = winMap
        next.emissiveMap = winEmissiveMap
        next.color = new THREE.Color(winMap ? '#ffffff' : '#14467d')
        next.emissive = new THREE.Color(winMap ? '#ffffff' : '#14467d')
        next.emissiveIntensity = 1.45
        next.toneMapped = false
        next.roughness = 0.22
        next.metalness = 0.05
        if ('envMapIntensity' in next) {
          next.envMapIntensity = 0.22
        }
        next.needsUpdate = true
        screenMats.push(next)
      } else if (isDeck) {
        if (deckMap) {
          next.map = deckMap
          next.emissiveMap = deckEmissiveMap
          next.color = new THREE.Color('#ffffff')
          next.emissive = new THREE.Color('#ffffff')
        } else {
          next.color = new THREE.Color('#2d323b')
          next.emissive = new THREE.Color('#78c4ff')
        }
        next.emissiveIntensity = 0.65
        next.roughness = 0.46
        next.metalness = 0.12
        if ('envMapIntensity' in next) {
          next.envMapIntensity = 0.18
        }
        next.needsUpdate = true
        deckMats.push(next)
      } else {
        if ('envMapIntensity' in next) {
          next.envMapIntensity = Math.min(next.envMapIntensity ?? 1, 0.18)
        }
        if (next.color) {
          next.color.multiply(chassisTint)
        }
        if ('roughness' in next) {
          next.roughness = Math.max(next.roughness ?? 0.56, 0.56)
        }
        if ('metalness' in next) {
          next.metalness = Math.min(next.metalness ?? 0.24, 0.24)
        }
      }

      clonedMats.set(mat, next)
      return next
    }

    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map(wrapMaterial)
    } else if (obj.material) {
      obj.material = wrapMaterial(obj.material)
    }
  })

  const lidPivot = cloned.getObjectByName('Anim_Laptop_Lid') || null
  if (lidPivot) {
    // Micro-lift pivot 1.8mm so closed lid rests cleanly on base bumpers with zero edge z-fighting
    lidPivot.position.y = 0.0168
  }

  return {
    scene: cloned,
    lidPivot,
    screenMats,
    screenMeshes,
    deckMats,
    hasScreenTex: Boolean(winMap),
    dispose: () => {
      for (const mat of clonedMats.values()) {
        mat.dispose?.()
      }
      clonedMats.clear()
    },
  }
}

function createWindowNightSkyTexture() {
  const w = 512
  const h = 256
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  const rand = createRng(408127)

  const skyGrad = ctx.createLinearGradient(0, 0, 0, h)
  skyGrad.addColorStop(0.0, '#040712')
  skyGrad.addColorStop(0.45, '#0a1428')
  skyGrad.addColorStop(0.78, '#142644')
  skyGrad.addColorStop(1.0, '#060a14')
  ctx.fillStyle = skyGrad
  ctx.fillRect(0, 0, w, h)

  // Soft rainy overcast sky bloom
  const glow = ctx.createRadialGradient(w * 0.48, h * 0.46, 16, w * 0.48, h * 0.46, 235)
  glow.addColorStop(0, 'rgba(72, 114, 182, 0.28)')
  glow.addColorStop(1, 'rgba(12, 20, 42, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, w, h)

  // Soft distant city bokeh lights (warm amber & cool cyan-white, no violet)
  for (let i = 0; i < 24; i += 1) {
    const bx = rand() * w
    const by = 134 + rand() * 102
    const br = 4 + rand() * 10
    const isWarm = rand() > 0.35
    const bGrad = ctx.createRadialGradient(bx, by, 0, bx, by, br)
    bGrad.addColorStop(
      0,
      isWarm ? 'rgba(255, 198, 118, 0.36)' : 'rgba(138, 204, 255, 0.30)'
    )
    bGrad.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = bGrad
    ctx.fillRect(bx - br, by - br, br * 2, br * 2)
  }

  // Distant dark city silhouettes + crisp window pinpoints
  ctx.fillStyle = '#050812'
  let cx = 0
  while (cx < w) {
    const bw = 18 + Math.floor(rand() * 26)
    const topY = 122 + Math.floor(rand() * 70)
    ctx.fillRect(cx, topY, bw + 1, h - topY)

    const cols = Math.max(1, Math.floor((bw - 6) / 6))
    for (let c = 0; c < cols; c += 1) {
      for (let r = 0; r < 6; r += 1) {
        if (rand() > 0.68) {
          const wx = cx + 4 + c * 6
          const wy = topY + 6 + r * 8
          if (wy < h - 8) {
            ctx.fillStyle =
              rand() > 0.32 ? 'rgba(255, 204, 122, 0.72)' : 'rgba(142, 198, 255, 0.58)'
            ctx.fillRect(wx, wy, 2.5, 3.2)
          }
        }
      }
    }
    ctx.fillStyle = '#050812'
    cx += bw - 1
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function createWovenRugFallbackTexture() {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  const rand = createRng(712349)

  ctx.fillStyle = '#5c3c2a'
  ctx.fillRect(0, 0, size, size)

  // Warm woven weft stripes
  for (let y = 0; y < size; y += 3) {
    const shade = (rand() - 0.5) * 18
    ctx.fillStyle = `rgb(${94 + shade}, ${62 + shade * 0.7}, ${44 + shade * 0.5})`
    ctx.fillRect(0, y, size, 2)
  }
  for (let x = 0; x < size; x += 4) {
    ctx.fillStyle = x % 8 === 0 ? 'rgba(220, 178, 128, 0.08)' : 'rgba(30, 16, 10, 0.10)'
    ctx.fillRect(x, 0, 2, size)
  }

  // Cozy geometric border frame
  ctx.strokeStyle = '#9a6b48'
  ctx.lineWidth = 14
  ctx.strokeRect(18, 18, size - 36, size - 36)
  ctx.strokeStyle = '#c89460'
  ctx.lineWidth = 3
  ctx.strokeRect(28, 28, size - 56, size - 56)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function createCalendarTexture() {
  const w = 128
  const h = 160
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')

  ctx.fillStyle = '#e7dfd0'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#a83c2b'
  ctx.fillRect(0, 0, w, 34)

  ctx.fillStyle = '#f8f0e2'
  ctx.font = '700 14px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('NOV · NIGHT', w * 0.5, 22)

  ctx.fillStyle = '#38302a'
  for (let r = 0; r < 5; r += 1) {
    for (let c = 0; c < 7; c += 1) {
      const gx = 12 + c * 15.5
      const gy = 48 + r * 19
      ctx.fillStyle = c === 0 ? '#a83c2b' : '#3a322c'
      ctx.fillRect(gx, gy, 10, 10)
    }
  }
  ctx.strokeStyle = '#c43e2b'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(12 + 4 * 15.5 + 5, 48 + 2 * 19 + 5, 8, 0, Math.PI * 2)
  ctx.stroke()

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function createRadialGlowTexture() {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2)
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)')
  grad.addColorStop(0.35, 'rgba(255, 232, 195, 0.48)')
  grad.addColorStop(0.72, 'rgba(255, 196, 128, 0.14)')
  grad.addColorStop(1, 'rgba(255, 180, 100, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.generateMipmaps = false
  tex.minFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

function createWindowRainTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 8
  canvas.height = 64
  const ctx = canvas.getContext('2d')

  const grad = ctx.createLinearGradient(0, 0, 0, 64)
  grad.addColorStop(0.0, 'rgba(255,255,255,0)')
  grad.addColorStop(0.28, 'rgba(255,255,255,0.45)')
  grad.addColorStop(0.7, 'rgba(255,255,255,1.0)')
  grad.addColorStop(0.94, 'rgba(255,255,255,0.55)')
  grad.addColorStop(1.0, 'rgba(255,255,255,0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 8, 64)

  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

function createWindowRainGeometry() {
  const hw = 0.0024
  const hh = 0.11
  const positions = new Float32Array([
    -hw, -hh, 0, hw, -hh, 0, hw, hh, 0,
    -hw, -hh, 0, hw, hh, 0, -hw, hh, 0,
    0, -hh, -hw, 0, -hh, hw, 0, hh, hw,
    0, -hh, -hw, 0, hh, hw, 0, hh, -hw,
  ])
  const uvs = new Float32Array([
    0, 0, 1, 0, 1, 1,
    0, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1,
    0, 0, 1, 1, 0, 1,
  ])
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  return geo
}

function createWindowRainSeeds() {
  const rand = createRng(931741)
  const seeds = []
  for (let i = 0; i < MAX_WINDOW_RAIN; i += 1) {
    seeds.push({
      baseX: -1.52 + rand() * 3.04,
      baseY: 0.88 + rand() * 1.72,
      baseZ: 6.82 + rand() * 1.50,
      speed: 2.6 + rand() * 1.45,
      lengthScale: 0.78 + rand() * 0.56,
      widthScale: 0.75 + rand() * 0.45,
    })
  }
  return seeds
}

function createScaledFloorGeo(width, height, depth, repeatX, repeatZ) {
  const geo = new THREE.BoxGeometry(width, height, depth)
  const uv = geo.attributes.uv
  if (uv) {
    for (let i = 0; i < uv.count; i += 1) {
      uv.setXY(i, uv.getX(i) * repeatX, uv.getY(i) * repeatZ)
    }
    uv.needsUpdate = true
  }
  return geo
}

function buildWainscotingPartsForSpan({ start, end, fixedAxis, fixedCoord, outwardSign }) {
  const parts = []
  const length = Math.abs(end - start)
  const center = (start + end) * 0.5
  const railColor = '#28170e'
  const panelColor = '#22130b'
  const stileColor = '#2e1b11'

  const isZWall = fixedAxis === 'z'
  const panelOffset = fixedCoord + outwardSign * 0.044
  const railOffset = fixedCoord + outwardSign * 0.054

  // Baseboard + Chair rail + Middle backing
  if (isZWall) {
    parts.push(makeBoxPart([length, 0.09, 0.032], [center, 0.045, railOffset], { color: '#1b100a' }))
    parts.push(makeBoxPart([length, 0.046, 0.036], [center, 0.92, railOffset], { color: railColor }))
    parts.push(makeBoxPart([length, 0.79, 0.018], [center, 0.50, panelOffset], { color: panelColor }))
  } else {
    parts.push(makeBoxPart([0.032, 0.09, length], [railOffset, 0.045, center], { color: '#1b100a' }))
    parts.push(makeBoxPart([0.036, 0.046, length], [railOffset, 0.92, center], { color: railColor }))
    parts.push(makeBoxPart([0.018, 0.79, length], [panelOffset, 0.50, center], { color: panelColor }))
  }

  // Vertical stiles dividing wainscoting into warm wood panels
  const panelCount = Math.max(2, Math.round(length / 0.72))
  const step = length / panelCount
  for (let i = 0; i <= panelCount; i += 1) {
    const c = Math.min(start, end) + i * step
    if (isZWall) {
      parts.push(makeBoxPart([0.045, 0.80, 0.024], [c, 0.50, panelOffset + outwardSign * 0.008], { color: stileColor }))
    } else {
      parts.push(makeBoxPart([0.024, 0.80, 0.045], [panelOffset + outwardSign * 0.008, 0.50, c], { color: stileColor }))
    }
  }
  return parts
}

function buildStaticBedroomGeometries() {
  const { xMin, xMax, zMin, zMax, ceilingY, windowXMin, windowXMax, windowYMin, windowYMax } =
    BEDROOM_BOUNDS
  const roomW = xMax - xMin
  const roomD = zMax - zMin
  const xCenter = (xMin + xMax) * 0.5
  const zCenter = (zMin + zMax) * 0.5

  // 1. Floor geometry with scaled UVs so wood planks don't stretch
  const floorGeo = createScaledFloorGeo(roomW + 0.16, 0.04, roomD + 0.05, 4.2, 3.8)

  // 2. Back wall upper plaster (4 segments around window opening)
  const backWallPlasterGeo = mergePreparedParts([
    // Sill wall (y in [0, windowYMin])
    makeBoxPart([roomW, windowYMin, 0.08], [xCenter, windowYMin * 0.5, zMax]),
    // Header wall (y in [windowYMax, ceilingY])
    makeBoxPart(
      [roomW, ceilingY - windowYMax, 0.08],
      [xCenter, (windowYMax + ceilingY) * 0.5, zMax]
    ),
    // Left pier (+X side: x in [windowXMax, xMax])
    makeBoxPart(
      [xMax - windowXMax, windowYMax - windowYMin, 0.08],
      [(windowXMax + xMax) * 0.5, (windowYMin + windowYMax) * 0.5, zMax]
    ),
    // Right pier (-X side: x in [xMin, windowXMin])
    makeBoxPart(
      [windowXMin - xMin, windowYMax - windowYMin, 0.08],
      [(xMin + windowXMin) * 0.5, (windowYMin + windowYMax) * 0.5, zMax]
    ),
  ])

  const backWallWainscotGeo = mergePreparedParts(
    buildWainscotingPartsForSpan({
      start: xMin + 0.04,
      end: xMax - 0.04,
      fixedAxis: 'z',
      fixedCoord: zMax,
      outwardSign: -1,
    })
  )

  // 3. Left wall (+X = xMax): wainscoting + floating shelf [2.95, 1.58, 5.25] + poster frame [3.05, 1.75, 5.35]
  const leftWallWoodParts = [
    ...buildWainscotingPartsForSpan({
      start: zMin,
      end: zMax,
      fixedAxis: 'x',
      fixedCoord: xMax,
      outwardSign: -1,
    }),
    // Floating shelf at [2.95, 1.58, 5.25]
    makeBoxPart([0.22, 0.028, 0.78], [2.95, 1.58, 5.25], { color: '#3b2416' }),
    // Poster frame backing & rails at [3.05, 1.75, 5.35]
    makeBoxPart([0.022, 0.58, 0.44], [3.048, 1.75, 5.35], { color: '#26170e' }),
  ]
  const leftWallWoodGeo = mergePreparedParts(leftWallWoodParts)

  const leftShelfDecorGeo = mergePreparedParts([
    makeBoxPart([0.14, 0.032, 0.19], [2.94, 1.612, 5.02], { color: '#7a3328' }),
    makeBoxPart([0.13, 0.028, 0.18], [2.94, 1.642, 5.03], { rot: [0, 0.14, 0], color: '#2f495c' }),
    { geo: new THREE.CylinderGeometry(0.036, 0.03, 0.085, 10), pos: [2.94, 1.638, 5.44], color: '#d8ccb8' },
  ])

  // 4. Right wall (-X = xMin): wainscoting + floating shelf [-2.42, 1.72, 4.85] + 2 poster frames
  const rightWallWoodParts = [
    ...buildWainscotingPartsForSpan({
      start: zMin,
      end: zMax,
      fixedAxis: 'x',
      fixedCoord: xMin,
      outwardSign: 1,
    }),
    // Floating wood shelf at [-2.42, 1.72, 4.85]
    makeBoxPart([0.24, 0.03, 0.94], [-2.42, 1.72, 4.85], { color: '#3e2517' }),
    // Poster frame 1 at [-2.53, 1.48, 5.40]
    makeBoxPart([0.022, 0.58, 0.44], [-2.53, 1.48, 5.40], { color: '#26170e' }),
    // Poster frame 2 at [-2.53, 1.52, 3.70]
    makeBoxPart([0.022, 0.58, 0.44], [-2.53, 1.52, 3.70], { color: '#26170e' }),
  ]
  const rightWallWoodGeo = mergePreparedParts(rightWallWoodParts)

  // Floating shelf books + pot on right wall
  const rightShelfPropsGeo = mergePreparedParts([
    makeBoxPart([0.16, 0.19, 0.042], [-2.42, 1.83, 4.54], { color: '#8a372a' }),
    makeBoxPart([0.16, 0.21, 0.038], [-2.42, 1.84, 4.585], { color: '#2d4758' }),
    makeBoxPart([0.15, 0.17, 0.04], [-2.42, 1.82, 4.628], { color: '#c4833b' }),
    makeBoxPart([0.16, 0.20, 0.042], [-2.42, 1.835, 4.672], { color: '#3b5743' }),
    makeBoxPart([0.15, 0.18, 0.038], [-2.42, 1.825, 4.718], { rot: [0.16, 0, 0], color: '#6b3b28' }),
    // Terracotta pot for trailing ivy at [-2.40, 1.795, 5.14]
    { geo: new THREE.CylinderGeometry(0.055, 0.042, 0.11, 10), pos: [-2.40, 1.79, 5.14], color: '#9c5638' },
  ])

  // Trailing green ivy vine cascading from right floating shelf
  const ivyParts = []
  const vineRand = createRng(88421)
  for (let s = 0; s < 3; s += 1) {
    const baseZ = 5.08 + s * 0.055
    const dropCount = 7 + (s % 2) * 2
    for (let k = 0; k < dropCount; k += 1) {
      const y = 1.82 - k * 0.052
      const x = -2.35 + Math.sin(k * 0.7 + s) * 0.028
      const z = baseZ + (vineRand() - 0.5) * 0.035
      ivyParts.push(
        makeBoxPart([0.028, 0.036, 0.012], [x, y, z], {
          rot: [0.25, (vineRand() - 0.5) * 0.8, (vineRand() - 0.5) * 0.5],
          color: k % 2 === 0 ? '#326639' : '#457c4a',
        })
      )
    }
  }
  const rightWallIvyGeo = mergePreparedParts(ivyParts)

  // Wall AC unit at [-2.40, 2.52, 5.70]
  const acUnitGeo = mergePreparedParts([
    // Main matte cream-white body
    makeBoxPart([0.24, 0.24, 0.84], [-2.42, 2.52, 5.70], { color: '#dcd7cd' }),
    // Top intake trim
    makeBoxPart([0.22, 0.02, 0.80], [-2.42, 2.642, 5.70], { color: '#b8b2a6' }),
    // Dark lower vent recess
    makeBoxPart([0.06, 0.05, 0.74], [-2.32, 2.425, 5.70], { color: '#26282e' }),
    // Angled louver flap
    makeBoxPart([0.04, 0.016, 0.72], [-2.30, 2.415, 5.70], { rot: [0, 0, -0.35], color: '#cec8bc' }),
  ])

  // 5. Window: dark walnut outer frame, 2 side-by-side 6-pane mullions (2 cols x 3 rows each), deep sill
  const winW = windowXMax - windowXMin
  const winH = windowYMax - windowYMin
  const winMidY = (windowYMin + windowYMax) * 0.5
  const winZ = zMax - 0.02
  const windowFrameParts = [
    // Top header lintel
    makeBoxPart([winW + 0.08, 0.055, 0.12], [0, windowYMax - 0.015, winZ], { color: '#352014' }),
    // Deep interior windowsill
    makeBoxPart([winW + 0.14, 0.048, 0.24], [0, windowYMin + 0.01, winZ - 0.06], { color: '#3c2416' }),
    // Outer left & right stiles + center double-sash mullion
    makeBoxPart([0.055, winH, 0.12], [windowXMin + 0.015, winMidY, winZ], { color: '#352014' }),
    makeBoxPart([0.055, winH, 0.12], [windowXMax - 0.015, winMidY, winZ], { color: '#352014' }),
    makeBoxPart([0.06, winH - 0.04, 0.11], [0, winMidY, winZ], { color: '#352014' }),
    // 2 horizontal muntins across both sashes -> 3 rows per sash
    makeBoxPart([winW - 0.06, 0.026, 0.05], [0, windowYMin + winH * 0.34, winZ + 0.01], { color: '#2f1c11' }),
    makeBoxPart([winW - 0.06, 0.026, 0.05], [0, windowYMin + winH * 0.67, winZ + 0.01], { color: '#2f1c11' }),
    // Vertical muntin in each sash -> 2 cols x 3 rows = 6 panes per sash
    makeBoxPart([0.026, winH - 0.06, 0.05], [-0.625, winMidY, winZ + 0.01], { color: '#2f1c11' }),
    makeBoxPart([0.026, winH - 0.06, 0.05], [0.625, winMidY, winZ + 0.01], { color: '#2f1c11' }),
  ]
  const windowFrameGeo = mergePreparedParts(windowFrameParts)

  // Deep windowsill tiny plant & mini book stack
  const windowSillDecorGeo = mergePreparedParts([
    // Tiny terracotta pot + succulent leaves at [-0.82, windowYMin + 0.034, winZ - 0.10]
    { geo: new THREE.CylinderGeometry(0.038, 0.028, 0.064, 8), pos: [-0.82, windowYMin + 0.066, winZ - 0.10], color: '#9c5234' },
    { geo: new THREE.DodecahedronGeometry(0.042, 0), pos: [-0.82, windowYMin + 0.115, winZ - 0.10], color: '#3e6e42' },
    // Small cozy stacked books on right sill [0.76, windowYMin + 0.046, winZ - 0.10]
    makeBoxPart([0.19, 0.028, 0.13], [0.76, windowYMin + 0.048, winZ - 0.10], { color: '#6e3226' }),
    makeBoxPart([0.17, 0.024, 0.12], [0.77, windowYMin + 0.074, winZ - 0.10], { rot: [0, -0.18, 0], color: '#344c5c' }),
  ])

  // 6. Bed pillows & folded warm orange-ochre throw blanket (local to Bedroom_Bed)
  const bedSoftParts = [
    // Left plump cream pillow leaning gently against headboard (+Z)
    {
      geo: new THREE.SphereGeometry(0.18, 12, 8),
      pos: [-0.25, 0.56, 0.62],
      rot: [0.34, 0.08, 0],
      scale: [1.32, 0.48, 0.95],
      color: '#ebe0ce',
    },
    // Right plump cream pillow
    {
      geo: new THREE.SphereGeometry(0.18, 12, 8),
      pos: [0.25, 0.56, 0.62],
      rot: [0.34, -0.06, 0],
      scale: [1.32, 0.48, 0.95],
      color: '#e2d5c1',
    },
    // Folded warm orange-ochre throw blanket draped across foot of bed
    makeBoxPart([1.27, 0.048, 0.62], [0, 0.535, -0.50], { color: '#d4762c' }),
    // Thick top fold cuff along blanket edge
    makeBoxPart([1.28, 0.052, 0.14], [0, 0.558, -0.24], { color: '#df8238' }),
    // Left & right side drapes hugging the mattress edge
    makeBoxPart([0.042, 0.24, 0.61], [-0.625, 0.425, -0.50], { color: '#be6421' }),
    makeBoxPart([0.042, 0.24, 0.61], [0.625, 0.425, -0.50], { color: '#be6421' }),
    // Foot end drape
    makeBoxPart([1.26, 0.22, 0.04], [0, 0.435, -0.80], { color: '#b85e1e' }),
  ]
  const bedSoftGeo = mergePreparedParts(bedSoftParts)

  // 7. Packed bookshelf: 26 colorful merged book spines (local to Bedroom_Bookshelf)
  const shelfPalette = [
    '#7c2e24', '#2a4254', '#3c543e', '#b8682e', '#262b36',
    '#8c3c2a', '#4a3225', '#d4b88e', '#324e4b', '#6d352e',
  ]
  const bookParts = []
  const bookRand = createRng(552103)
  const shelfRows = [
    { yBase: 0.62, count: 9 },
    { yBase: 0.395, count: 9 },
    { yBase: 0.185, count: 8 },
  ]
  for (let r = 0; r < shelfRows.length; r += 1) {
    const row = shelfRows[r]
    let cursorX = -0.32
    for (let b = 0; b < row.count; b += 1) {
      const bw = 0.032 + bookRand() * 0.022
      const bh = 0.165 + bookRand() * 0.055
      const bd = 0.16 + bookRand() * 0.025
      if (cursorX + bw > 0.33) break
      const lean = b === row.count - 1 && r === 2 ? -0.22 : 0
      const bx = cursorX + bw * 0.5 + (lean ? 0.025 : 0)
      const by = row.yBase + bh * 0.5
      const color = shelfPalette[(r * 9 + b) % shelfPalette.length]
      bookParts.push(
        makeBoxPart([bw, bh, bd], [bx, by, 0.02 + (bookRand() - 0.5) * 0.014], {
          rot: [0, 0, lean],
          color,
        })
      )
      cursorX += bw + 0.005
    }
  }
  const bookshelfBooksGeo = mergePreparedParts(bookParts)

  // 8. Dresser tabletop book stack (local to Bedroom_Dresser, top at y = 0.95)
  const dresserBooksGeo = mergePreparedParts([
    makeBoxPart([0.22, 0.034, 0.16], [-0.24, 0.967, 0.02], { rot: [0, 0.12, 0], color: '#7a3326' }),
    makeBoxPart([0.20, 0.030, 0.15], [-0.23, 0.999, 0.02], { rot: [0, -0.08, 0], color: '#2b4456' }),
    makeBoxPart([0.18, 0.026, 0.14], [-0.24, 1.027, 0.02], { rot: [0, 0.24, 0], color: '#c48a46' }),
  ])

  // 9. Nightstand + Bedside Lamp (local to Bedroom_Nightstand at [1.48, 0, 5.95])
  const nightstandWoodGeo = mergePreparedParts([
    // Walnut cabinet body (0.44 x 0.50 x 0.42)
    makeBoxPart([0.44, 0.42, 0.40], [0, 0.27, 0], { color: '#382215' }),
    // Beveled top surface (y = 0.50)
    makeBoxPart([0.47, 0.03, 0.43], [0, 0.495, 0], { color: '#472b1b' }),
    // 4 short tapered legs
    makeBoxPart([0.04, 0.07, 0.04], [-0.18, 0.035, -0.16], { color: '#26160d' }),
    makeBoxPart([0.04, 0.07, 0.04], [0.18, 0.035, -0.16], { color: '#26160d' }),
    makeBoxPart([0.04, 0.07, 0.04], [-0.18, 0.035, 0.16], { color: '#26160d' }),
    makeBoxPart([0.04, 0.07, 0.04], [0.18, 0.035, 0.16], { color: '#26160d' }),
    // Drawer fronts facing -Z (toward camera/room)
    makeBoxPart([0.36, 0.14, 0.022], [0, 0.36, -0.205], { color: '#4a2e1d' }),
    makeBoxPart([0.36, 0.14, 0.022], [0, 0.18, -0.205], { color: '#4a2e1d' }),
    // Brass knobs
    makeBoxPart([0.032, 0.018, 0.02], [0, 0.36, -0.222], { color: '#c99b4a' }),
    makeBoxPart([0.032, 0.018, 0.02], [0, 0.18, -0.222], { color: '#c99b4a' }),
    // Bedside lamp wooden base & brass stem on top (y = 0.51)
    { geo: new THREE.CylinderGeometry(0.055, 0.068, 0.035, 12), pos: [0.02, 0.528, 0.02], color: '#2d1c12' },
    { geo: new THREE.CylinderGeometry(0.012, 0.014, 0.14, 8), pos: [0.02, 0.60, 0.02], color: '#b58a42' },
  ])
  const bedsideShadeGeo = new THREE.CylinderGeometry(0.075, 0.115, 0.15, 16, 1, false)

  // 10. PC Tower (0.20m x 0.44m x 0.42m at [-1.84, 0, 4.00], oriented 0.42m along X, 0.20m along Z)
  const pcChassisGeo = mergePreparedParts([
    // Main matte slate aluminum shell (left open on -Z for tinted glass window)
    makeBoxPart([0.42, 0.022, 0.20], [0, 0.429, 0], { color: '#2b3038' }), // Top panel
    makeBoxPart([0.42, 0.026, 0.20], [0, 0.022, 0], { color: '#242830' }), // Bottom PSU shroud base
    makeBoxPart([0.026, 0.42, 0.20], [0.197, 0.225, 0], { color: '#2e343d' }), // Front +X bezel
    makeBoxPart([0.024, 0.42, 0.20], [-0.198, 0.225, 0], { color: '#22262d' }), // Rear -X panel
    makeBoxPart([0.40, 0.42, 0.022], [0, 0.225, 0.089], { color: '#22262e' }), // Motherboard tray (+Z)
    // Rubber feet
    makeBoxPart([0.04, 0.012, 0.04], [-0.15, 0.006, -0.07], { color: '#14161a' }),
    makeBoxPart([0.04, 0.012, 0.04], [0.15, 0.006, -0.07], { color: '#14161a' }),
    makeBoxPart([0.04, 0.012, 0.04], [-0.15, 0.006, 0.07], { color: '#14161a' }),
    makeBoxPart([0.04, 0.012, 0.04], [0.15, 0.006, 0.07], { color: '#14161a' }),
    // Internal GPU shroud & CPU heatsink block visible through glass
    makeBoxPart([0.21, 0.042, 0.095], [-0.02, 0.19, 0.01], { color: '#1d2128' }),
    makeBoxPart([0.075, 0.075, 0.06], [-0.04, 0.30, 0.03], { color: '#282d36' }),
    // PSU basement cover
    makeBoxPart([0.38, 0.09, 0.15], [0, 0.075, 0.005], { color: '#1b1f25' }),
  ])

  const pcGlowGeo = mergePreparedParts([
    // Warm amber GPU edge light bar
    makeBoxPart([0.17, 0.012, 0.012], [-0.02, 0.198, -0.038], { color: '#ff9d42' }),
    // Cyan-ice-blue CPU cooler ring & RAM accent strips (NO violet/lavender)
    { geo: new THREE.TorusGeometry(0.028, 0.007, 8, 18), pos: [-0.04, 0.30, -0.003], color: '#58c8ff' },
    makeBoxPart([0.008, 0.056, 0.01], [0.035, 0.30, 0.02], { color: '#78d8ff' }),
    makeBoxPart([0.008, 0.056, 0.01], [0.052, 0.30, 0.02], { color: '#78d8ff' }),
    // Front subtle amber power indicator
    makeBoxPart([0.008, 0.024, 0.008], [0.211, 0.39, -0.06], { color: '#ffb052' }),
  ])

  // Cozy desk accessories merged into 1 single draw call (desk mat, wireless mouse, ceramic mug, pen cup)
  const deskPropsGeo = mergePreparedParts([
    // Dark charcoal felt desk mat under laptop + mouse
    makeBoxPart([0.38, 0.003, 0.72], [-1.92, 0.7515, 4.82], { color: '#22262e' }),
    // Ergonomic matte wireless mouse right of laptop
    makeBoxPart([0.095, 0.024, 0.058], [-1.84, 0.764, 4.54], { rot: [0, 0.08, 0], color: '#2d323b' }),
    makeBoxPart([0.018, 0.008, 0.007], [-1.87, 0.777, 4.54], { color: '#4c5462' }),
    // Matte glazed stoneware coffee mug + dark coffee surface on left of laptop
    { geo: new THREE.CylinderGeometry(0.036, 0.032, 0.082, 14), pos: [-1.82, 0.793, 5.13], color: '#5c4638' },
    { geo: new THREE.CylinderGeometry(0.031, 0.031, 0.006, 12), pos: [-1.82, 0.834, 5.13], color: '#241309' },
    // Wooden pen cup + 3 angled pens back-left of desk
    { geo: new THREE.CylinderGeometry(0.032, 0.028, 0.088, 12), pos: [-2.16, 0.796, 5.12], color: '#6b4428' },
    { geo: new THREE.CylinderGeometry(0.004, 0.004, 0.135, 6), pos: [-2.15, 0.842, 5.11], rot: [0.14, 0, -0.10], color: '#c8422b' },
    { geo: new THREE.CylinderGeometry(0.004, 0.004, 0.13, 6), pos: [-2.17, 0.838, 5.13], rot: [-0.12, 0, 0.08], color: '#2b4a68' },
    { geo: new THREE.CylinderGeometry(0.004, 0.004, 0.125, 6), pos: [-2.16, 0.836, 5.12], rot: [0.06, 0, 0.14], color: '#d8b468' },
  ])

  // Intro-only -Z front wall (z = 1.29), left-side door, human-scale 3-tier bookshelf & miniature toy ramen diorama
  const {
    frontWallZ,
    doorOpeningXMin,
    doorOpeningXMax,
    doorOpeningTopY,
    doorPos,
    bookshelfPos,
    bookshelfWidth,
    bookshelfHeight,
    bookshelfDepth,
  } = INTRO_SHELF_LAYOUT

  const introFrontWallPlasterGeo = mergePreparedParts([
    // Right pier (-X side of door: x in [xMin, doorOpeningXMin])
    makeBoxPart(
      [doorOpeningXMin - xMin, ceilingY, 0.08],
      [(xMin + doorOpeningXMin) * 0.5, ceilingY * 0.5, frontWallZ]
    ),
    // Left pier (+X side of door: x in [doorOpeningXMax, xMax])
    makeBoxPart(
      [xMax - doorOpeningXMax, ceilingY, 0.08],
      [(doorOpeningXMax + xMax) * 0.5, ceilingY * 0.5, frontWallZ]
    ),
    // Header above door opening
    makeBoxPart(
      [doorOpeningXMax - doorOpeningXMin, ceilingY - doorOpeningTopY, 0.08],
      [(doorOpeningXMin + doorOpeningXMax) * 0.5, (doorOpeningTopY + ceilingY) * 0.5, frontWallZ]
    ),
  ])

  // Disjoint wainscoting spans outside the door architrave so zero rail/baseboard crosses Bedroom_IntroDoor
  const introFrontWallWainscotGeo = mergePreparedParts([
    ...buildWainscotingPartsForSpan({
      start: xMin + 0.04,
      end: doorOpeningXMin,
      fixedAxis: 'z',
      fixedCoord: frontWallZ,
      outwardSign: 1,
    }),
    ...buildWainscotingPartsForSpan({
      start: doorOpeningXMax,
      end: xMax - 0.04,
      fixedAxis: 'z',
      fixedCoord: frontWallZ,
      outwardSign: 1,
    }),
  ])

  // Bedroom_IntroDoor (x = -1.16, z = 1.325)
  const dx = doorPos[0]
  const dz = doorPos[2]
  const introDoorWoodGeo = mergePreparedParts([
    // Outer dark walnut architrave frame
    makeBoxPart([0.06, 2.14, 0.055], [dx - 0.45, 1.07, dz], { color: '#341f12' }),
    makeBoxPart([0.06, 2.14, 0.055], [dx + 0.45, 1.07, dz], { color: '#341f12' }),
    makeBoxPart([0.96, 0.08, 0.058], [dx, 2.10, dz + 0.002], { color: '#341f12' }),
    // Floor threshold strip
    makeBoxPart([0.88, 0.014, 0.06], [dx, 0.007, dz], { color: '#26160d' }),
    // Recessed Shaker door leaf backing slab
    makeBoxPart([0.84, 2.05, 0.026], [dx, 1.035, dz - 0.012], { color: '#3c2314' }),
    // Raised Shaker stiles & rails (4-panel profile)
    makeBoxPart([0.11, 2.05, 0.020], [dx - 0.365, 1.035, dz], { color: '#4c2e1c' }),
    makeBoxPart([0.11, 2.05, 0.020], [dx + 0.365, 1.035, dz], { color: '#4c2e1c' }),
    makeBoxPart([0.07, 1.84, 0.018], [dx, 1.035, dz], { color: '#4c2e1c' }),
    makeBoxPart([0.84, 0.14, 0.020], [dx, 1.99, dz], { color: '#4c2e1c' }),
    makeBoxPart([0.84, 0.16, 0.020], [dx, 0.98, dz], { color: '#4c2e1c' }),
    makeBoxPart([0.84, 0.18, 0.020], [dx, 0.10, dz], { color: '#4c2e1c' }),
  ])

  const introDoorHardwareGeo = mergePreparedParts([
    // Brushed brass lever handle + backplate rosette on right stile
    makeBoxPart([0.036, 0.145, 0.012], [dx + 0.34, 1.01, dz + 0.015], { color: '#c89b4a' }),
    {
      geo: new THREE.CylinderGeometry(0.009, 0.009, 0.034, 10),
      pos: [dx + 0.34, 1.01, dz + 0.031],
      rot: [Math.PI / 2, 0, 0],
      color: '#d4a654',
    },
    makeBoxPart([0.115, 0.016, 0.016], [dx + 0.29, 1.01, dz + 0.047], { color: '#d4a654' }),
    makeBoxPart([0.012, 0.024, 0.008], [dx + 0.34, 0.96, dz + 0.017], { color: '#b4883a' }),
    // Two brushed brass butt hinge plates on left stile
    makeBoxPart([0.016, 0.085, 0.014], [dx - 0.412, 0.42, dz + 0.014], { color: '#c89b4a' }),
    makeBoxPart([0.016, 0.085, 0.014], [dx - 0.412, 1.68, dz + 0.014], { color: '#c89b4a' }),
  ])

  // Bedroom_IntroBookshelf (x = 0.36, z = 1.50, 1.44m W x 1.86m H x 0.34m D)
  const bx = bookshelfPos[0]
  const bz = bookshelfPos[2]
  const introShelfCarcassGeo = mergePreparedParts([
    // Base plinth
    makeBoxPart([bookshelfWidth - 0.02, 0.08, bookshelfDepth - 0.03], [bx, 0.04, bz - 0.01], { color: '#a89682' }),
    // Left & right side panels
    makeBoxPart([0.036, bookshelfHeight - 0.08, bookshelfDepth], [bx - bookshelfWidth * 0.5 + 0.018, 0.97, bz], { color: '#cbb9a4' }),
    makeBoxPart([0.036, bookshelfHeight - 0.08, bookshelfDepth], [bx + bookshelfWidth * 0.5 - 0.018, 0.97, bz], { color: '#cbb9a4' }),
    // Dark walnut backing board
    makeBoxPart([bookshelfWidth - 0.04, bookshelfHeight - 0.08, 0.018], [bx, 0.97, bz - bookshelfDepth * 0.5 + 0.009], { color: '#7a6652' }),
    // Bottom shelf (y = 0.08..0.11), middle divider (y = 0.62..0.65), upper divider (y = 1.19..1.22)
    makeBoxPart([bookshelfWidth - 0.072, 0.03, bookshelfDepth - 0.02], [bx, 0.095, bz], { color: '#d4c3ae' }),
    makeBoxPart([bookshelfWidth - 0.072, 0.03, bookshelfDepth - 0.02], [bx, 0.635, bz], { color: '#d4c3ae' }),
    makeBoxPart([bookshelfWidth - 0.072, 0.03, bookshelfDepth - 0.02], [bx, 1.205, bz], { color: '#d4c3ae' }),
    // Top crown cap & under-crown trim (y = 1.80..1.86)
    makeBoxPart([bookshelfWidth + 0.04, 0.04, bookshelfDepth + 0.02], [bx, 1.84, bz + 0.005], { color: '#bfa992' }),
    makeBoxPart([bookshelfWidth, 0.024, bookshelfDepth], [bx, 1.808, bz], { color: '#ad9780' }),
  ])

  // ~75 normal-sized books packed across Tier 1, Tier 2, and flanking Tier 3 bays
  const introBookPalette = [
    '#7c2b22', '#263f54', '#2e4b38', '#b8682c', '#232833',
    '#8f3a29', '#4a3124', '#d8c5a3', '#2e4c49', '#6e2d31',
    '#c79a4c', '#1e2c3e', '#573628', '#9c4328', '#3a4a36',
  ]
  const introBookParts = []
  const introBookRand = createRng(678109)

  const addNormalBook = (xPos, yBase, bw, bh, bd, col, rotZ = 0, addBand = false) => {
    const zFront = bz + 0.145
    const zCenter = zFront - bd * 0.5 + (introBookRand() - 0.5) * 0.014
    const yCenter = yBase + bh * 0.5
    introBookParts.push(
      makeBoxPart([bw, bh, bd], [xPos, yCenter, zCenter], {
        rot: [0, 0, rotZ],
        color: col,
      })
    )
    if (addBand) {
      introBookParts.push(
        makeBoxPart([bw * 0.86, 0.022, 0.006], [xPos, yBase + bh * 0.72, zCenter + bd * 0.5 + 0.002], {
          rot: [0, 0, rotZ],
          color: '#e5cf9e',
        })
      )
    }
  }

  // Tier 1 (y = 0.11..0.62): ~28 books across full 1.36m width (x in [-0.315, +1.035])
  let t1X = bx - 0.672
  let t1Idx = 0
  while (t1X < bx + 0.58 && t1Idx < 28) {
    const bw = 0.032 + introBookRand() * 0.016
    const bh = 0.22 + introBookRand() * 0.11
    const bd = 0.175 + introBookRand() * 0.04
    const col = introBookPalette[t1Idx % introBookPalette.length]
    addNormalBook(t1X + bw * 0.5, 0.11, bw, bh, bd, col, 0, t1Idx % 3 === 0)
    t1X += bw + 0.003
    t1Idx += 1
  }
  // Small leaning pair at Tier 1 right end
  addNormalBook(bx + 0.62, 0.11, 0.036, 0.27, 0.19, '#8f3a29', 0.16, true)

  // Tier 2 (y = 0.65..1.19): ~25 upright books + 3-book horizontal stack on right = ~28 books
  let t2X = bx - 0.672
  let t2Idx = 0
  while (t2X < bx + 0.36 && t2Idx < 25) {
    const bw = 0.032 + introBookRand() * 0.016
    const bh = 0.22 + introBookRand() * 0.12
    const bd = 0.175 + introBookRand() * 0.04
    const col = introBookPalette[(t2Idx + 5) % introBookPalette.length]
    addNormalBook(t2X + bw * 0.5, 0.65, bw, bh, bd, col, 0, t2Idx % 4 === 1)
    t2X += bw + 0.003
    t2Idx += 1
  }
  // 3-book horizontal stack on Tier 2 right side
  introBookParts.push(makeBoxPart([0.23, 0.036, 0.17], [bx + 0.53, 0.668, bz + 0.03], { color: '#263f54' }))
  introBookParts.push(makeBoxPart([0.21, 0.032, 0.16], [bx + 0.53, 0.702, bz + 0.03], { rot: [0, 0.09, 0], color: '#7c2b22' }))
  introBookParts.push(makeBoxPart([0.19, 0.028, 0.15], [bx + 0.53, 0.732, bz + 0.03], { rot: [0, -0.07, 0], color: '#d8c5a3' }))

  // Tier 3 flanking bays (y = 1.22..1.80) leaving center x in [+0.08, +0.64] open for ToyRamenDiorama
  let t3LX = bx - 0.672
  let t3LIdx = 0
  while (t3LX + 0.036 <= bx - 0.305 && t3LIdx < 9) {
    const bw = 0.033 + introBookRand() * 0.013
    const bh = 0.25 + introBookRand() * 0.09
    const bd = 0.18 + introBookRand() * 0.035
    addNormalBook(t3LX + bw * 0.5, 1.22, bw, bh, bd, introBookPalette[(t3LIdx + 2) % introBookPalette.length], 0, t3LIdx % 2 === 0)
    t3LX += bw + 0.003
    t3LIdx += 1
  }
  let t3RX = bx + 0.312
  let t3RIdx = 0
  while (t3RX + 0.036 <= bx + 0.672 && t3RIdx < 9) {
    const bw = 0.033 + introBookRand() * 0.013
    const bh = 0.25 + introBookRand() * 0.09
    const bd = 0.18 + introBookRand() * 0.035
    addNormalBook(t3RX + bw * 0.5, 1.22, bw, bh, bd, introBookPalette[(t3RIdx + 9) % introBookPalette.length], 0, t3RIdx % 2 === 1)
    t3RX += bw + 0.003
    t3RIdx += 1
  }
  const introShelfBooksGeo = mergePreparedParts(introBookParts)

  // Miniature eye-level ToyRamenDiorama static parts (local to [0.36, 1.22, 1.50])
  const toyDioramaWoodGeo = mergePreparedParts([
    // Miniature cedar alcove casing (0.48m W x 0.44m H x 0.26m D)
    makeBoxPart([0.022, 0.44, 0.26], [-0.229, 0.22, -0.01], { color: '#8c5636' }),
    makeBoxPart([0.022, 0.44, 0.26], [0.229, 0.22, -0.01], { color: '#8c5636' }),
    makeBoxPart([0.48, 0.024, 0.26], [0, 0.428, -0.01], { color: '#7d4b2d' }),
    // Dark tiled miniature floor
    makeBoxPart([0.436, 0.012, 0.25], [0, 0.006, -0.01], { color: '#2b2f38' }),
    // Dark interior back wall & cozy wood lower wainscoting
    makeBoxPart([0.44, 0.42, 0.016], [0, 0.21, -0.132], { color: '#2a1a12' }),
    // Walnut lightbox bezel housing & awning roof
    makeBoxPart([0.44, 0.11, 0.032], [0, 0.37, 0.106], { color: '#4f2c1a' }),
    makeBoxPart([0.49, 0.012, 0.12], [0, 0.446, 0.108], { rot: [0.16, 0, 0], color: '#352b27' }),
    // Miniature bamboo noren rod
    {
      geo: new THREE.CylinderGeometry(0.004, 0.004, 0.42, 8),
      pos: [0, 0.315, 0.115],
      rot: [0, 0, Math.PI / 2],
      color: '#b48952',
    },
    // Miniature hinoki L-counter inside diorama
    makeBoxPart([0.075, 0.11, 0.16], [0.045, 0.06, -0.02], { color: '#dfb886' }),
    makeBoxPart([0.14, 0.014, 0.06], [0.01, 0.112, -0.085], { color: '#e6c598' }),
    // 2 tiny red-topped stools
    { geo: new THREE.CylinderGeometry(0.017, 0.017, 0.012, 8), pos: [-0.042, 0.078, -0.01], color: '#b82c1e' },
    { geo: new THREE.CylinderGeometry(0.005, 0.006, 0.07, 6), pos: [-0.042, 0.038, -0.01], color: '#2b1d14' },
    { geo: new THREE.CylinderGeometry(0.017, 0.017, 0.012, 8), pos: [-0.042, 0.078, -0.065], color: '#b82c1e' },
    { geo: new THREE.CylinderGeometry(0.005, 0.006, 0.07, 6), pos: [-0.042, 0.038, -0.065], color: '#2b1d14' },
  ])

  const toyDioramaToriiStoneGeo = mergePreparedParts([
    // Miniature vermilion Torii gate at front (z_local = 0.145)
    makeBoxPart([0.042, 0.024, 0.042], [-0.242, 0.012, 0.145], { color: '#646870' }),
    makeBoxPart([0.042, 0.024, 0.042], [0.242, 0.012, 0.145], { color: '#646870' }),
    { geo: new THREE.CylinderGeometry(0.010, 0.012, 0.45, 10), pos: [-0.242, 0.245, 0.145], color: '#b82419' },
    { geo: new THREE.CylinderGeometry(0.010, 0.012, 0.45, 10), pos: [0.242, 0.245, 0.145], color: '#b82419' },
    makeBoxPart([0.53, 0.018, 0.016], [0, 0.40, 0.145], { color: '#b82419' }),
    makeBoxPart([0.58, 0.022, 0.028], [0, 0.475, 0.145], { color: '#c4281c' }),
    makeBoxPart([0.59, 0.010, 0.032], [0, 0.488, 0.145], { color: '#221a18' }),
    makeBoxPart([0.036, 0.044, 0.014], [0, 0.435, 0.147], { color: '#261812' }),
    // 2 tiny stone Komainu plinth/statue silhouettes flanking Torii
    makeBoxPart([0.046, 0.052, 0.046], [-0.266, 0.026, 0.155], { rot: [0, 0.24, 0], color: '#6a6e75' }),
    makeBoxPart([0.034, 0.038, 0.038], [-0.266, 0.071, 0.155], { rot: [0, 0.24, 0], color: '#8a8f96' }),
    makeBoxPart([0.046, 0.052, 0.046], [0.266, 0.026, 0.155], { rot: [0, -0.24, 0], color: '#6a6e75' }),
    makeBoxPart([0.034, 0.038, 0.038], [0.266, 0.071, 0.155], { rot: [0, -0.24, 0], color: '#8a8f96' }),
  ])

  return {
    floorGeo,
    backWallPlasterGeo,
    backWallWainscotGeo,
    leftWallWoodGeo,
    leftShelfDecorGeo,
    rightWallWoodGeo,
    rightShelfPropsGeo,
    rightWallIvyGeo,
    acUnitGeo,
    windowFrameGeo,
    windowSillDecorGeo,
    bedSoftGeo,
    bookshelfBooksGeo,
    introFrontWallPlasterGeo,
    introFrontWallWainscotGeo,
    introDoorWoodGeo,
    introDoorHardwareGeo,
    introShelfCarcassGeo,
    introShelfBooksGeo,
    toyDioramaWoodGeo,
    toyDioramaToriiStoneGeo,
    dresserBooksGeo,
    nightstandWoodGeo,
    bedsideShadeGeo,
    pcChassisGeo,
    pcGlowGeo,
    deskPropsGeo,
  }
}

function DarkRainyBedroom({
  textures,
  visible = true,
  introWallVisible = true,
  introWallGroupRef,
  reducedMotion = false,
  quality = 'high',
  lightScaleRef,
  laptopCloseProgressRef,
  laptopLookoutRef,
}) {
  const rootGroupRef = useRef(null)
  const rainGroupRef = useRef(null)
  const rainRef = useRef(null)
  const laptopGroupRef = useRef(null)
  const simTimeRef = useRef(0)
  const rainStaticUploadedRef = useRef(false)
  const laptopRotYRef = useRef(LAPTOP_SEATED_ROT_Y)
  const lampGlowMatRef = useRef(null)
  const bedsideGlowMatRef = useRef(null)
  const laptopGlowMatRef = useRef(null)
  const windowGlowMatRef = useRef(null)
  const pcGlowMatRef = useRef(null)

  const bedGltf = useGLTF(MODEL_PATHS.bed, DRACO_PATH)
  const deskGltf = useGLTF(MODEL_PATHS.desk, DRACO_PATH)
  const chairGltf = useGLTF(MODEL_PATHS.chair, DRACO_PATH)
  const laptopGltf = useGLTF(MODEL_PATHS.laptop, DRACO_PATH)
  const dresserGltf = useGLTF(MODEL_PATHS.dresser, DRACO_PATH)
  const bookshelfGltf = useGLTF(MODEL_PATHS.bookshelf, DRACO_PATH)
  const lampGltf = useGLTF(MODEL_PATHS.lamp, DRACO_PATH)
  const plantsGltf = useGLTF(MODEL_PATHS.plants, DRACO_PATH)

  const clonedModels = useMemo(() => {
    const bed = cloneAndClampModel(bedGltf.scene)
    const desk = cloneAndClampModel(deskGltf.scene, {
      colorTint: '#7a5236',
      roughnessFloor: 0.78,
      metalnessCap: 0.05,
      mapOverride: textures?.bedroomFloor?.map || null,
      normalOverride: textures?.bedroomFloor?.normalMap || null,
    })
    const chair = cloneAndClampModel(chairGltf.scene)
    const laptop = cloneLaptopRig(laptopGltf.scene, textures)
    const dresser = cloneAndClampModel(dresserGltf.scene)
    const bookshelf = cloneAndClampModel(bookshelfGltf.scene)
    const lamp = cloneAndClampModel(lampGltf.scene, {
      colorTint: '#36302c',
      roughnessFloor: 0.58,
      metalnessCap: 0.28,
    })
    const plantFloor = cloneAndClampModel(plantsGltf.scene)
    const plantDresser = cloneAndClampModel(plantsGltf.scene)
    const plantShelf = cloneAndClampModel(plantsGltf.scene)

    return {
      bed,
      desk,
      chair,
      laptop,
      dresser,
      bookshelf,
      lamp,
      plantFloor,
      plantDresser,
      plantShelf,
    }
  }, [
    bedGltf.scene,
    deskGltf.scene,
    chairGltf.scene,
    laptopGltf.scene,
    dresserGltf.scene,
    bookshelfGltf.scene,
    lampGltf.scene,
    plantsGltf.scene,
    textures,
  ])

  useEffect(() => {
    return () => {
      Object.values(clonedModels).forEach((entry) => {
        entry.dispose?.()
      })
    }
  }, [clonedModels])

  const staticGeos = useMemo(() => buildStaticBedroomGeometries(), [])

  useEffect(() => {
    return () => {
      Object.values(staticGeos).forEach((geo) => {
        geo?.dispose?.()
      })
    }
  }, [staticGeos])

  const proceduralAssets = useMemo(() => {
    const skyTex = createWindowNightSkyTexture()
    const rainTex = createWindowRainTexture()
    const rainGeo = createWindowRainGeometry()
    const rainMat = new THREE.MeshBasicMaterial({
      color: '#b8d6ff',
      alphaMap: rainTex,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
    })
    const rugFallbackTex = textures?.wovenRug?.map ? null : createWovenRugFallbackTexture()
    const calendarTex = createCalendarTexture()
    const glowFallbackTex = textures?.glowHalo ? null : createRadialGlowTexture()
    return {
      skyTex,
      rainTex,
      rainGeo,
      rainMat,
      rugFallbackTex,
      calendarTex,
      glowFallbackTex,
    }
  }, [textures?.wovenRug?.map, textures?.glowHalo])

  useEffect(() => {
    return () => {
      proceduralAssets.skyTex.dispose()
      proceduralAssets.rainTex.dispose()
      proceduralAssets.rainGeo.dispose()
      proceduralAssets.rainMat.dispose()
      proceduralAssets.rugFallbackTex?.dispose()
      proceduralAssets.calendarTex.dispose()
      proceduralAssets.glowFallbackTex?.dispose()
    }
  }, [proceduralAssets])

  const rainSeeds = useMemo(() => createWindowRainSeeds(), [])
  const isMobileQuality =
    typeof quality === 'object' ? Boolean(quality?.isMobile) : quality === 'low'
  const activeRainCount = isMobileQuality ? 28 : MAX_WINDOW_RAIN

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
    rainStaticUploadedRef.current = false
  }, [activeRainCount, rainSeeds])

  useFrame((_state, delta) => {
    const dt = Math.min(delta, 0.05)
    const rootVisible =
      visible &&
      rootGroupRef.current?.visible !== false &&
      rootGroupRef.current?.parent?.visible !== false
    const scale = lightScaleRef?.current ?? 1
    const closeP = THREE.MathUtils.clamp(laptopCloseProgressRef?.current ?? 0, 0, 1)

    if (rootVisible) {
      // 1. Update 3D Laptop Rig lid pivot, screen/deck emissive & lookout yaw
      const { lidPivot, screenMats, screenMeshes, deckMats, hasScreenTex } = clonedModels.laptop
      if (lidPivot) {
        lidPivot.rotation.x = closeP * LAPTOP_LID_CLOSED_X
      }
      const screenVis = closeP < 0.90
      for (let i = 0; i < screenMeshes.length; i += 1) {
        screenMeshes[i].visible = screenVis
      }
      const openBaseColor = hasScreenTex ? SCREEN_OPEN_COLOR : SCREEN_FALLBACK_COLOR
      for (let i = 0; i < screenMats.length; i += 1) {
        const sm = screenMats[i]
        sm.emissiveIntensity = 1.45 * (1 - closeP) * scale
        if (sm.color) {
          sm.color.copy(openBaseColor).lerp(SCREEN_CLOSED_COLOR, closeP)
        }
        if (!hasScreenTex && sm.emissive) {
          sm.emissive.copy(SCREEN_FALLBACK_COLOR).lerp(SCREEN_CLOSED_COLOR, closeP)
        }
      }
      for (let i = 0; i < deckMats.length; i += 1) {
        deckMats[i].emissiveIntensity = (0.62 * (1 - closeP) + 0.04) * scale
      }

      if (laptopGroupRef.current) {
        const targetRotY = laptopLookoutRef?.current
          ? LAPTOP_LOOKOUT_ROT_Y
          : LAPTOP_SEATED_ROT_Y
        if (reducedMotion) {
          laptopRotYRef.current = targetRotY
        } else {
          const blend = 1 - Math.exp(-9 * dt)
          laptopRotYRef.current += (targetRotY - laptopRotYRef.current) * blend
        }
        laptopGroupRef.current.rotation.y = laptopRotYRef.current
      }

      // 2. Modulate additive glow pools with bedroom lightScaleRef & laptop state
      if (lampGlowMatRef.current) lampGlowMatRef.current.opacity = 0.28 * scale
      if (bedsideGlowMatRef.current) bedsideGlowMatRef.current.opacity = 0.24 * scale
      if (laptopGlowMatRef.current) laptopGlowMatRef.current.opacity = 0.22 * (1 - closeP) * scale
      if (windowGlowMatRef.current) windowGlowMatRef.current.opacity = 0.14 * scale
      if (pcGlowMatRef.current) pcGlowMatRef.current.opacity = 0.16 * scale
    }

    // 3. Early-out window rain simulation if bedroom or rain zone is culled/hidden
    const rainMesh = rainRef.current
    if (!rootVisible || !rainMesh || !rainMesh.visible || rainGroupRef.current?.visible === false) {
      return
    }

    if (reducedMotion) {
      if (rainStaticUploadedRef.current) return
      rainStaticUploadedRef.current = true
    } else {
      rainStaticUploadedRef.current = false
      simTimeRef.current += dt
    }

    const t = simTimeRef.current
    rainMesh.count = activeRainCount
    for (let i = 0; i < activeRainCount; i += 1) {
      const r = rainSeeds[i]
      const travel = t * r.speed
      const y = wrapRange(r.baseY - travel, 0.85, 2.65)
      const x = wrapRange(r.baseX - travel * RAIN_SLANT_TAN, -1.55, 1.55)
      const vFade =
        THREE.MathUtils.smoothstep(y, 0.85, 1.08) *
        (1 - THREE.MathUtils.smoothstep(y, 2.40, 2.65))
      const visScale = Math.max(0.0001, vFade)

      SCRATCH_OBJ.position.set(x, y, r.baseZ)
      SCRATCH_OBJ.rotation.set(0, 0, RAIN_SLANT)
      SCRATCH_OBJ.scale.set(r.widthScale * visScale, r.lengthScale * visScale, 1)
      SCRATCH_OBJ.updateMatrix()
      rainMesh.setMatrixAt(i, SCRATCH_OBJ.matrix)
    }
    rainMesh.instanceMatrix.needsUpdate = true
  })

  const {
    xMin,
    xMax,
    zMin,
    zMax,
    ceilingY,
    deskPos,
    laptopPos,
    lampPos,
    pcTowerPos,
    chairPos,
    bookshelfPos,
    dresserPos,
    plantsPos,
    nightstandPos,
    bedPos,
    windowYMin,
    windowYMax,
  } = BEDROOM_BOUNDS

  const roomW = xMax - xMin
  const roomD = zMax - zMin
  const xCenter = (xMin + xMax) * 0.5
  const zCenter = (zMin + zMax) * 0.5
  const winMidY = (windowYMin + windowYMax) * 0.5

  const floorTex = textures?.bedroomFloor || textures?.shelfWood || null
  const floorHasRough = Boolean(floorTex?.roughnessMap)
  const floorColor = textures?.bedroomFloor?.map ? '#ffffff' : '#c89b6e'
  const rugTex = textures?.wovenRug?.map || proceduralAssets.rugFallbackTex
  const glowTex = textures?.glowHalo || proceduralAssets.glowFallbackTex

  return (
    <group ref={rootGroupRef} name="DarkRainyBedroom" visible={visible}>
      {/* Floor, threshold transition sill, ceiling & woven area rug */}
      <group name="Bedroom_FloorCeiling">
        {/* Honey-oak / walnut hardwood floor (top flush at y = 0.000) */}
        <mesh position={[xCenter, -0.02, zCenter]} geometry={staticGeos.floorGeo} receiveShadow>
          <meshStandardMaterial
            map={floorTex?.map || null}
            normalMap={floorTex?.normalMap || null}
            normalScale={PLANK_NORMAL_SCALE}
            roughnessMap={floorTex?.roughnessMap || null}
            color={floorColor}
            roughness={floorHasRough ? 1.0 : 0.62}
            metalness={0.02}
            envMapIntensity={0.14}
          />
        </mesh>

        {/* Brushed transition sill bridging shelf plank z = 1.27 to bedroom floor */}
        <mesh position={[0, 0.003, 1.272]}>
          <boxGeometry args={[2.56, 0.006, 0.028]} />
          <meshStandardMaterial
            color="#5a5f66"
            roughness={0.42}
            metalness={0.58}
            envMapIntensity={0.14}
          />
        </mesh>

        {/* Ceiling slab (bottom flush at y = 3.56) */}
        <mesh position={[xCenter, ceilingY + 0.08, zCenter]}>
          <boxGeometry args={[roomW + 0.16, 0.16, roomD + 0.05]} />
          <meshStandardMaterial
            color="#2b211a"
            roughness={0.94}
            metalness={0.02}
            envMapIntensity={0.1}
          />
        </mesh>

        {/* Cozy woven area rug (2.20m x 2.50m at [0.22, 0.004, 4.85]) */}
        <mesh position={[0.22, 0.004, 4.85]} receiveShadow>
          <boxGeometry args={[2.20, 0.008, 2.50]} />
          <meshStandardMaterial
            map={rugTex}
            normalMap={textures?.wovenRug?.normalMap || null}
            roughnessMap={textures?.wovenRug?.roughnessMap || null}
            color={textures?.wovenRug?.map ? '#ffffff' : '#d8c2a6'}
            roughness={0.92}
            metalness={0.01}
            envMapIntensity={0.1}
          />
        </mesh>
      </group>

      {/* Segmented Back Wall (z = +6.60) with warm plaster + walnut wainscoting */}
      <group name="Bedroom_BackWall">
        <mesh geometry={staticGeos.backWallPlasterGeo} receiveShadow>
          <meshStandardMaterial
            color="#685442"
            roughness={0.90}
            metalness={0.02}
            envMapIntensity={0.12}
          />
        </mesh>
        <mesh geometry={staticGeos.backWallWainscotGeo} receiveShadow>
          <meshStandardMaterial
            vertexColors
            roughness={0.72}
            metalness={0.04}
            envMapIntensity={0.12}
          />
        </mesh>
      </group>

      {/* Screen-left wall (+X = 3.10) */}
      <group name="Bedroom_LeftWall">
        <mesh position={[xMax, ceilingY * 0.5, zCenter]} receiveShadow>
          <boxGeometry args={[0.08, ceilingY, roomD + 0.04]} />
          <meshStandardMaterial
            color="#685442"
            roughness={0.90}
            metalness={0.02}
            envMapIntensity={0.12}
          />
        </mesh>
        <mesh geometry={staticGeos.leftWallWoodGeo} receiveShadow>
          <meshStandardMaterial
            vertexColors
            roughness={0.72}
            metalness={0.04}
            envMapIntensity={0.12}
          />
        </mesh>
        <mesh geometry={staticGeos.leftShelfDecorGeo}>
          <meshStandardMaterial
            vertexColors
            roughness={0.76}
            metalness={0.04}
            envMapIntensity={0.12}
          />
        </mesh>
        {/* Framed poster on left wall at [3.05, 1.75, 5.35] */}
        <mesh position={[3.035, 1.75, 5.35]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[0.38, 0.52]} />
          <meshStandardMaterial
            map={textures?.ramenPosters?.[0] || null}
            color="#e2d6c2"
            roughness={0.76}
            envMapIntensity={0.12}
          />
        </mesh>
      </group>

      {/* Screen-right wall (-X = -2.58): floating shelf + trailing vine + 2 posters + calendar + AC */}
      <group name="Bedroom_RightWall">
        <mesh position={[xMin, ceilingY * 0.5, zCenter]} receiveShadow>
          <boxGeometry args={[0.08, ceilingY, roomD + 0.04]} />
          <meshStandardMaterial
            color="#685442"
            roughness={0.90}
            metalness={0.02}
            envMapIntensity={0.12}
          />
        </mesh>
        <mesh geometry={staticGeos.rightWallWoodGeo} receiveShadow>
          <meshStandardMaterial
            vertexColors
            roughness={0.72}
            metalness={0.04}
            envMapIntensity={0.12}
          />
        </mesh>
        <mesh geometry={staticGeos.rightShelfPropsGeo}>
          <meshStandardMaterial
            vertexColors
            roughness={0.76}
            metalness={0.04}
            envMapIntensity={0.12}
          />
        </mesh>
        <mesh geometry={staticGeos.rightWallIvyGeo}>
          <meshStandardMaterial
            vertexColors
            roughness={0.72}
            metalness={0.02}
            envMapIntensity={0.14}
          />
        </mesh>
        {/* Framed poster 1 at [-2.53, 1.48, 5.40] */}
        <mesh position={[-2.517, 1.48, 5.40]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[0.38, 0.52]} />
          <meshStandardMaterial
            map={textures?.ramenPosters?.[1] || null}
            color="#e2d6c2"
            roughness={0.76}
            envMapIntensity={0.12}
          />
        </mesh>
        {/* Framed poster 2 at [-2.53, 1.52, 3.70] */}
        <mesh position={[-2.517, 1.52, 3.70]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[0.38, 0.52]} />
          <meshStandardMaterial
            map={textures?.ramenPosters?.[0] || null}
            color="#dfd2bc"
            roughness={0.76}
            envMapIntensity={0.12}
          />
        </mesh>
        {/* Wall calendar beside desk */}
        <mesh position={[-2.534, 1.32, 4.30]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[0.24, 0.30]} />
          <meshStandardMaterial
            map={proceduralAssets.calendarTex}
            roughness={0.82}
            envMapIntensity={0.12}
          />
        </mesh>
        {/* Japanese split-AC unit high on right wall [-2.40, 2.52, 5.70] */}
        <mesh geometry={staticGeos.acUnitGeo}>
          <meshStandardMaterial
            vertexColors
            roughness={0.48}
            metalness={0.06}
            envMapIntensity={0.16}
          />
        </mesh>
        <mesh position={[-2.298, 2.46, 5.34]}>
          <boxGeometry args={[0.008, 0.012, 0.022]} />
          <meshBasicMaterial color="#6ce68e" toneMapped={false} />
        </mesh>
      </group>

      {/* Detailed double 6-pane walnut window with deep sill decor & wet glass */}
      <group name="Bedroom_Window">
        <mesh geometry={staticGeos.windowFrameGeo} receiveShadow>
          <meshStandardMaterial
            vertexColors
            roughness={0.58}
            metalness={0.04}
            envMapIntensity={0.14}
          />
        </mesh>
        <mesh geometry={staticGeos.windowSillDecorGeo}>
          <meshStandardMaterial
            vertexColors
            roughness={0.76}
            metalness={0.02}
            envMapIntensity={0.12}
          />
        </mesh>
        {/* Dark rainy glass pane */}
        <mesh position={[0, winMidY, zMax - 0.01]}>
          <planeGeometry args={[2.44, 1.30]} />
          <meshStandardMaterial
            color="#0d1b2c"
            transparent
            opacity={0.16}
            roughness={0.16}
            metalness={0.12}
            depthWrite={false}
            envMapIntensity={0.16}
          />
        </mesh>
        {/* Subtle cool rainy night glow pool at window */}
        <mesh position={[0, winMidY, zMax - 0.08]} rotation={[0, Math.PI, 0]} raycast={() => null}>
          <planeGeometry args={[2.9, 1.8]} />
          <meshBasicMaterial
            ref={windowGlowMatRef}
            map={glowTex}
            color="#5c8ce0"
            transparent
            opacity={0.14}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* Rainy city night sky & bokeh backdrop outside window */}
      <group name="Bedroom_CityBackdrop">
        <mesh position={[0, 2.05, 8.95]} rotation={[0, Math.PI, 0]} raycast={() => null}>
          <planeGeometry args={[9.4, 6.4]} />
          <meshBasicMaterial map={proceduralAssets.skyTex} fog={false} toneMapped={true} />
        </mesh>
      </group>

      {/* Instanced rain streaks falling outside the bedroom window */}
      <group ref={rainGroupRef} name="Bedroom_Rain">
        <instancedMesh
          ref={rainRef}
          name="BedroomWindowRain"
          args={[proceduralAssets.rainGeo, proceduralAssets.rainMat, MAX_WINDOW_RAIN]}
          renderOrder={2}
          frustumCulled={false}
          raycast={() => null}
        />
      </group>

      {/* Bed + merged plump cream pillows & folded orange-ochre throw blanket */}
      <group name="Bedroom_Bed" position={bedPos}>
        <primitive object={clonedModels.bed.scene} />
        <mesh geometry={staticGeos.bedSoftGeo} receiveShadow>
          <meshStandardMaterial
            vertexColors
            roughness={0.88}
            metalness={0.01}
            envMapIntensity={0.12}
          />
        </mesh>
      </group>

      {/* Nightstand + glowing bedside lamp (zero Three.js pointLights) */}
      <group name="Bedroom_Nightstand" position={nightstandPos}>
        <mesh geometry={staticGeos.nightstandWoodGeo} receiveShadow>
          <meshStandardMaterial
            vertexColors
            roughness={0.68}
            metalness={0.06}
            envMapIntensity={0.14}
          />
        </mesh>
        {/* Warm glowing fabric bedside lamp shade */}
        <mesh position={[0.02, 0.72, 0.02]} geometry={staticGeos.bedsideShadeGeo}>
          <meshStandardMaterial
            color="#ffe5be"
            emissive="#ffac52"
            emissiveIntensity={1.55}
            roughness={0.65}
            toneMapped={false}
          />
        </mesh>
        {/* Additive radial glow pool around bedside lamp */}
        <mesh position={[0.02, 0.74, -0.02]} raycast={() => null}>
          <planeGeometry args={[0.92, 0.92]} />
          <meshBasicMaterial
            ref={bedsideGlowMatRef}
            map={glowTex}
            color="#ffaa4c"
            transparent
            opacity={0.24}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* Study Desk + merged desk mat, wireless mouse, coffee mug & pen cup */}
      <group name="Bedroom_Desk">
        <group position={deskPos} rotation={[0, Math.PI / 2, 0]}>
          <primitive object={clonedModels.desk.scene} />
        </group>
        <mesh geometry={staticGeos.deskPropsGeo} receiveShadow>
          <meshStandardMaterial
            vertexColors
            roughness={0.68}
            metalness={0.06}
            envMapIntensity={0.14}
          />
        </mesh>
      </group>

      {/* Swivel Chair */}
      <group name="Bedroom_Chair" position={chairPos} rotation={[0, -Math.PI / 2 + 0.24, 0]}>
        <primitive object={clonedModels.chair.scene} />
      </group>

      {/* Matte Slate Floor PC Tower with tinted glass & warm amber + cyan GPU/cooler glow */}
      <group name="Bedroom_PcTower" position={pcTowerPos}>
        <mesh geometry={staticGeos.pcChassisGeo} receiveShadow>
          <meshStandardMaterial
            vertexColors
            roughness={0.56}
            metalness={0.28}
            envMapIntensity={0.16}
          />
        </mesh>
        <mesh geometry={staticGeos.pcGlowGeo}>
          <meshBasicMaterial vertexColors toneMapped={false} />
        </mesh>
        {/* Tinted glass side panel facing doorway (-Z) */}
        <mesh position={[0, 0.225, -0.095]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[0.37, 0.37]} />
          <meshStandardMaterial
            color="#0e141e"
            transparent
            opacity={0.42}
            roughness={0.14}
            metalness={0.25}
            depthWrite={false}
            envMapIntensity={0.22}
          />
        </mesh>
        {/* Subtle internal cyan-amber glow pool */}
        <mesh position={[-0.01, 0.25, -0.105]} rotation={[0, Math.PI, 0]} raycast={() => null}>
          <planeGeometry args={[0.42, 0.42]} />
          <meshBasicMaterial
            ref={pcGlowMatRef}
            map={glowTex}
            color="#6cc8ff"
            transparent
            opacity={0.16}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* 3D Animated Laptop Rig (Anim_Laptop_Lid + Laptop_Screen + Laptop_Deck) */}
      <group
        ref={laptopGroupRef}
        name="Bedroom_Laptop"
        position={laptopPos}
        rotation={[0, LAPTOP_SEATED_ROT_Y, 0]}
      >
        <primitive object={clonedModels.laptop.scene} />
        {/* Soft additive screen glow pool onto desk & bezel */}
        <mesh position={[0, 0.17, 0.14]} rotation={[-0.18, 0, 0]} raycast={() => null}>
          <planeGeometry args={[0.56, 0.44]} />
          <meshBasicMaterial
            ref={laptopGlowMatRef}
            map={glowTex}
            color="#66b8ff"
            transparent
            opacity={0.22}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* Dresser + stacked tabletop books */}
      <group name="Bedroom_Dresser" position={dresserPos} rotation={[0, Math.PI, 0]}>
        <primitive object={clonedModels.dresser.scene} />
        <mesh geometry={staticGeos.dresserBooksGeo}>
          <meshStandardMaterial
            vertexColors
            roughness={0.78}
            metalness={0.02}
            envMapIntensity={0.12}
          />
        </mesh>
      </group>

      {/* Packed Bookshelf with 26 colorful merged book spines */}
      <group name="Bedroom_Bookshelf" position={bookshelfPos} rotation={[0, Math.PI, 0]}>
        <primitive object={clonedModels.bookshelf.scene} />
        <mesh geometry={staticGeos.bookshelfBooksGeo}>
          <meshStandardMaterial
            vertexColors
            roughness={0.78}
            metalness={0.02}
            envMapIntensity={0.12}
          />
        </mesh>
      </group>

      {/* Amber Desk Lamp + glowing bulb + additive radial glow pool */}
      <group name="Bedroom_Lamp" position={lampPos} rotation={[0, Math.PI * 0.72, 0]}>
        <primitive object={clonedModels.lamp.scene} />
        <mesh position={[0.001, 0.37, 0.1]}>
          <sphereGeometry args={[0.022, 10, 8]} />
          <meshStandardMaterial
            color="#fff2d6"
            emissive="#ffbf70"
            emissiveIntensity={2.2}
            toneMapped={false}
          />
        </mesh>
        <mesh position={[0.0, 0.34, 0.12]} rotation={[0.45, 0, 0]} raycast={() => null}>
          <planeGeometry args={[1.05, 1.05]} />
          <meshBasicMaterial
            ref={lampGlowMatRef}
            map={glowTex}
            color="#ffb458"
            transparent
            opacity={0.28}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* Potted Plants */}
      <group name="Bedroom_Plants">
        {/* Hero floor potted plant */}
        <group position={plantsPos} rotation={[0, -0.4, 0]}>
          <primitive object={clonedModels.plantFloor.scene} />
        </group>
        {/* Accent plant on dresser top (y = 0.95) */}
        <group position={[dresserPos[0] + 0.34, 0.95, dresserPos[2]]} rotation={[0, 0.5, 0]} scale={0.34}>
          <primitive object={clonedModels.plantDresser.scene} />
        </group>
        {/* Accent plant on bookshelf top (y = 1.05) */}
        <group position={[bookshelfPos[0], 1.05, bookshelfPos[2]]} rotation={[0, -0.8, 0]} scale={0.32}>
          <primitive object={clonedModels.plantShelf.scene} />
        </group>
      </group>

      {/* Intro-Only -Z Front Wall, Left-Side Bedroom Door, Human-Scale 3-Tier Bookshelf & Toy Ramen Diorama */}
      <group ref={introWallGroupRef} name="Bedroom_IntroWallAndShelf" visible={introWallVisible}>
        <group name="Bedroom_IntroFrontWall">
          <mesh geometry={staticGeos.introFrontWallPlasterGeo} receiveShadow>
            <meshStandardMaterial
              color="#685442"
              roughness={0.90}
              metalness={0.02}
              envMapIntensity={0.12}
            />
          </mesh>
          <mesh geometry={staticGeos.introFrontWallWainscotGeo} receiveShadow>
            <meshStandardMaterial
              vertexColors
              roughness={0.72}
              metalness={0.04}
              envMapIntensity={0.12}
            />
          </mesh>
        </group>

        <group name="Bedroom_IntroDoor">
          <mesh geometry={staticGeos.introDoorWoodGeo} receiveShadow>
            <meshStandardMaterial
              vertexColors
              roughness={0.62}
              metalness={0.04}
              envMapIntensity={0.14}
            />
          </mesh>
          <mesh geometry={staticGeos.introDoorHardwareGeo}>
            <meshStandardMaterial
              vertexColors
              roughness={0.34}
              metalness={0.80}
              envMapIntensity={0.28}
            />
          </mesh>
        </group>

        <group name="Bedroom_IntroBookshelf">
          <mesh geometry={staticGeos.introShelfCarcassGeo} receiveShadow>
            <meshStandardMaterial
              map={textures?.shelfWood?.map || floorTex?.map || null}
              normalMap={textures?.shelfWood?.normalMap || null}
              color="#6e4429"
              vertexColors
              roughness={0.68}
              metalness={0.03}
              envMapIntensity={0.14}
            />
          </mesh>
          <mesh geometry={staticGeos.introShelfBooksGeo} receiveShadow>
            <meshStandardMaterial
              vertexColors
              roughness={0.76}
              metalness={0.02}
              envMapIntensity={0.12}
            />
          </mesh>

          <group name="ToyRamenDiorama" position={INTRO_SHELF_LAYOUT.dioramaCenter}>
            <mesh geometry={staticGeos.toyDioramaWoodGeo} receiveShadow>
              <meshStandardMaterial
                vertexColors
                roughness={0.68}
                metalness={0.04}
                envMapIntensity={0.14}
              />
            </mesh>
            <mesh geometry={staticGeos.toyDioramaToriiStoneGeo} receiveShadow>
              <meshStandardMaterial
                vertexColors
                roughness={0.62}
                metalness={0.04}
                envMapIntensity={0.14}
              />
            </mesh>
            {/* Warm cozy interior backdrop inside miniature shop */}
            <mesh position={[0, 0.16, -0.118]}>
              <planeGeometry args={[0.41, 0.28]} />
              <meshStandardMaterial
                color="#4a2512"
                emissive="#cc6822"
                emissiveIntensity={0.28}
                roughness={0.85}
                envMapIntensity={0.12}
              />
            </mesh>
            {/* Tiny glowing red chochin lantern */}
            <mesh position={[0.14, 0.24, 0.06]} scale={[1, 1.35, 1]}>
              <sphereGeometry args={[0.018, 10, 8]} />
              <meshStandardMaterial
                color="#ff5a2a"
                emissive="#ff4518"
                emissiveIntensity={1.15}
                toneMapped={false}
              />
            </mesh>
            {/* Miniature backlit "シロガネ ラーメン" lightbox sign */}
            <mesh position={[0, 0.37, 0.125]}>
              <planeGeometry args={[0.41, 0.088]} />
              <meshStandardMaterial
                map={textures?.signLightbox?.map || null}
                emissiveMap={textures?.signLightbox?.emissiveMap || null}
                emissive="#ffe2cf"
                emissiveIntensity={1.05}
                roughness={0.24}
                metalness={0.02}
                toneMapped={false}
              />
            </mesh>
            {/* 5 miniature vermilion noren curtains */}
            {[-0.16, -0.08, 0, 0.08, 0.16].map((nx, idx) => (
              <mesh key={nx} position={[nx, 0.278, 0.115]}>
                <planeGeometry args={[0.074, 0.072]} />
                <meshStandardMaterial
                  map={textures?.norenPanels?.[idx] || null}
                  color={textures?.norenPanels?.[idx] ? '#d8a69e' : '#9e1e16'}
                  roughness={0.88}
                  metalness={0.02}
                  side={THREE.DoubleSide}
                />
              </mesh>
            ))}
            {/* Subtle warm additive glow halo */}
            <mesh position={[0, 0.37, 0.152]} raycast={() => null}>
              <planeGeometry args={[0.56, 0.28]} />
              <meshBasicMaterial
                map={glowTex}
                color="#d95826"
                transparent
                opacity={0.11}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  )
}

export default memo(DarkRainyBedroom)
