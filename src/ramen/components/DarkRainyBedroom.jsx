import { memo, useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { SkeletonUtils } from 'three-stdlib'
import * as THREE from 'three'

const DRACO_PATH = '/draco/'
const DESK_TOP_Y = 0.75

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

const PLANK_NORMAL_SCALE = new THREE.Vector2(0.32, 0.32)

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

function cloneAndClampModel(sourceScene, { colorTint, roughnessFloor, metalnessCap } = {}) {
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
          next.envMapIntensity = Math.min(next.envMapIntensity ?? 1, 0.14)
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

function createWindowNightSkyTexture() {
  const w = 512
  const h = 256
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  const rand = createRng(408127)

  const skyGrad = ctx.createLinearGradient(0, 0, 0, h)
  skyGrad.addColorStop(0.0, '#040711')
  skyGrad.addColorStop(0.45, '#091224')
  skyGrad.addColorStop(0.76, '#12223e')
  skyGrad.addColorStop(1.0, '#060a14')
  ctx.fillStyle = skyGrad
  ctx.fillRect(0, 0, w, h)

  // Soft rainy overcast sky bloom
  const glow = ctx.createRadialGradient(w * 0.48, h * 0.42, 16, w * 0.48, h * 0.42, 230)
  glow.addColorStop(0, 'rgba(64, 102, 168, 0.22)')
  glow.addColorStop(1, 'rgba(12, 20, 42, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, w, h)

  // Distant dark city silhouettes + soft warm/cyan bokeh window pinpoints
  ctx.fillStyle = '#050812'
  let cx = 0
  while (cx < w) {
    const bw = 18 + Math.floor(rand() * 26)
    const topY = 128 + Math.floor(rand() * 68)
    ctx.fillRect(cx, topY, bw + 1, h - topY)

    const cols = Math.max(1, Math.floor((bw - 6) / 6))
    for (let c = 0; c < cols; c += 1) {
      for (let r = 0; r < 5; r += 1) {
        if (rand() > 0.72) {
          const wx = cx + 4 + c * 6
          const wy = topY + 6 + r * 8
          if (wy < h - 8) {
            ctx.fillStyle = rand() > 0.35 ? 'rgba(255, 204, 122, 0.62)' : 'rgba(142, 198, 255, 0.52)'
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

const SHELF_BOOKS = [
  { pos: [-0.24, 0.72, 0.02], size: [0.045, 0.20, 0.18], color: '#6b2c22' },
  { pos: [-0.18, 0.73, 0.02], size: [0.042, 0.22, 0.18], color: '#263a4a' },
  { pos: [-0.13, 0.71, 0.02], size: [0.038, 0.18, 0.17], color: '#394c38' },
  { pos: [0.16, 0.50, 0.02], size: [0.048, 0.21, 0.18], color: '#4d3224' },
  { pos: [0.22, 0.51, 0.02], size: [0.040, 0.22, 0.18], color: '#7d4a2a' },
  { pos: [-0.22, 0.28, 0.02], size: [0.046, 0.19, 0.17], color: '#2a2d38' },
  { pos: [-0.16, 0.29, 0.02], size: [0.042, 0.21, 0.18], color: '#843428' },
]

function DarkRainyBedroom({
  textures,
  visible = true,
  reducedMotion = false,
  quality,
  lightScaleRef,
}) {
  const rainRef = useRef(null)
  const simTimeRef = useRef(0)
  const rainStaticUploadedRef = useRef(false)
  const laptopLightRef = useRef(null)
  const lampLightRef = useRef(null)
  const windowFillLightRef = useRef(null)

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
      colorTint: '#4a3020',
      roughnessFloor: 0.78,
      metalnessCap: 0.08,
    })
    const chair = cloneAndClampModel(chairGltf.scene)
    const laptop = cloneAndClampModel(laptopGltf.scene, {
      colorTint: '#32363e',
      roughnessFloor: 0.68,
    })
    const dresser = cloneAndClampModel(dresserGltf.scene)
    const bookshelf = cloneAndClampModel(bookshelfGltf.scene)
    const lamp = cloneAndClampModel(lampGltf.scene)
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
  ])

  useEffect(() => {
    return () => {
      Object.values(clonedModels).forEach((entry) => {
        entry.dispose?.()
      })
    }
  }, [clonedModels])

  const rainSeeds = useMemo(() => createWindowRainSeeds(), [])
  const activeRainCount = quality?.isMobile ? 28 : MAX_WINDOW_RAIN

  const skyAndRainAssets = useMemo(() => {
    const skyTex = createWindowNightSkyTexture()
    const rainTex = createWindowRainTexture()
    const rainGeo = createWindowRainGeometry()
    const rainMat = new THREE.MeshBasicMaterial({
      color: '#b8d6ff',
      alphaMap: rainTex,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
    })
    return { skyTex, rainTex, rainGeo, rainMat }
  }, [])

  useEffect(() => {
    return () => {
      skyAndRainAssets.skyTex.dispose()
      skyAndRainAssets.rainTex.dispose()
      skyAndRainAssets.rainGeo.dispose()
      skyAndRainAssets.rainMat.dispose()
    }
  }, [skyAndRainAssets])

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
    const scale = lightScaleRef?.current ?? 1
    if (laptopLightRef.current) laptopLightRef.current.intensity = 0.78 * scale
    if (lampLightRef.current) lampLightRef.current.intensity = 1.45 * scale
    if (windowFillLightRef.current) windowFillLightRef.current.intensity = 0.75 * scale

    if (!visible) return
    const rainMesh = rainRef.current
    if (!rainMesh) return

    if (reducedMotion) {
      if (rainStaticUploadedRef.current) return
      rainStaticUploadedRef.current = true
    } else {
      rainStaticUploadedRef.current = false
      simTimeRef.current += Math.min(delta, 0.05)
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

  const shelfHasRough = Boolean(textures?.shelfWood?.roughnessMap)
  const hasLaptopTex = Boolean(textures?.windowsDesktop?.map)

  return (
    <group name="DarkRainyBedroom" visible={visible}>
      {/* Bedroom non-shadow lights scaled smoothly by lightScaleRef */}
      <pointLight
        ref={laptopLightRef}
        position={[-2.2, 1.15, 4.55]}
        color="#6eb8ff"
        intensity={0.78}
        distance={4.2}
        decay={2}
        castShadow={false}
      />
      <pointLight
        ref={lampLightRef}
        position={[-2.4, 1.18, 5.05]}
        color="#ffb662"
        intensity={1.45}
        distance={4.6}
        decay={2}
        castShadow={false}
      />
      <pointLight
        ref={windowFillLightRef}
        position={[0.0, 1.9, 6.15]}
        color="#3b5f9e"
        intensity={0.75}
        distance={5.8}
        decay={2}
        castShadow={false}
      />

      {/* Floor, threshold transition sill, ceiling & woven area rug */}
      <group name="Bedroom_FloorCeiling">
        {/* Hardwood bedroom floor (top flush at y = 0.000, z in [1.272, 6.65]) */}
        <mesh position={[0, -0.02, 3.961]} receiveShadow>
          <boxGeometry args={[7.2, 0.04, 5.378]} />
          <meshStandardMaterial
            map={textures?.shelfWood?.map || null}
            normalMap={textures?.shelfWood?.normalMap || null}
            normalScale={PLANK_NORMAL_SCALE}
            roughnessMap={textures?.shelfWood?.roughnessMap || null}
            color="#78543d"
            roughness={shelfHasRough ? 1.0 : 0.64}
            metalness={0.02}
            envMapIntensity={0.12}
          />
        </mesh>

        {/* Brushed transition sill bridging shelf plank z = 1.27 to bedroom floor */}
        <mesh position={[0, 0.003, 1.272]}>
          <boxGeometry args={[2.56, 0.006, 0.028]} />
          <meshStandardMaterial
            color="#545960"
            roughness={0.42}
            metalness={0.58}
            envMapIntensity={0.14}
          />
        </mesh>

        {/* Ceiling slab (bottom flush at y = 3.56, z in [1.26, 6.65]) */}
        <mesh position={[0, 3.64, 3.955]}>
          <boxGeometry args={[7.2, 0.16, 5.39]} />
          <meshStandardMaterial
            color="#15100e"
            roughness={0.94}
            metalness={0.02}
            envMapIntensity={0.1}
          />
        </mesh>

        {/* Warm woven area rug beside bed & center floor */}
        <group position={[0.65, 0.004, 4.95]}>
          <mesh receiveShadow>
            <boxGeometry args={[1.65, 0.008, 2.25]} />
            <meshStandardMaterial
              color="#523728"
              roughness={0.94}
              metalness={0.01}
              envMapIntensity={0.1}
            />
          </mesh>
          <mesh position={[0, 0.002, 0]}>
            <boxGeometry args={[1.45, 0.005, 2.02]} />
            <meshStandardMaterial
              color="#694835"
              roughness={0.94}
              metalness={0.01}
              envMapIntensity={0.1}
            />
          </mesh>
        </group>

        {/* Subtle wall baseboards */}
        <mesh position={[3.43, 0.045, 3.96]}>
          <boxGeometry args={[0.04, 0.09, 5.38]} />
          <meshStandardMaterial color="#140e0c" roughness={0.86} envMapIntensity={0.1} />
        </mesh>
        <mesh position={[-3.43, 0.045, 3.96]}>
          <boxGeometry args={[0.04, 0.09, 5.38]} />
          <meshStandardMaterial color="#140e0c" roughness={0.86} envMapIntensity={0.1} />
        </mesh>
        <mesh position={[0, 0.045, 6.58]}>
          <boxGeometry args={[6.9, 0.09, 0.04]} />
          <meshStandardMaterial color="#140e0c" roughness={0.86} envMapIntensity={0.1} />
        </mesh>
      </group>

      {/* Screen-left plaster wall (+X = +3.45 when looking out +Z) */}
      <group name="Bedroom_LeftWall">
        <mesh position={[3.45, 1.78, 3.96]} receiveShadow>
          <boxGeometry args={[0.08, 3.56, 5.38]} />
          <meshStandardMaterial
            color="#1c1512"
            roughness={0.92}
            metalness={0.02}
            envMapIntensity={0.12}
          />
        </mesh>
        {/* Cozy bedside shelf + framed poster */}
        <mesh position={[3.31, 1.68, 5.45]}>
          <boxGeometry args={[0.26, 0.03, 0.72]} />
          <meshStandardMaterial color="#2d1b12" roughness={0.68} envMapIntensity={0.12} />
        </mesh>
        <mesh position={[3.405, 1.88, 5.55]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[0.42, 0.56]} />
          <meshStandardMaterial
            map={textures?.ramenPosters?.[0] || null}
            color="#d8ccb8"
            roughness={0.78}
            envMapIntensity={0.12}
          />
        </mesh>
      </group>

      {/* Screen-right plaster wall (-X = -3.45 when looking out +Z) */}
      <group name="Bedroom_RightWall">
        <mesh position={[-3.45, 1.78, 3.96]} receiveShadow>
          <boxGeometry args={[0.08, 3.56, 5.38]} />
          <meshStandardMaterial
            color="#1c1512"
            roughness={0.92}
            metalness={0.02}
            envMapIntensity={0.12}
          />
        </mesh>
        {/* Cozy wall shelf & framed art above desk */}
        <mesh position={[-3.31, 1.74, 4.65]}>
          <boxGeometry args={[0.26, 0.03, 0.86]} />
          <meshStandardMaterial color="#2d1b12" roughness={0.68} envMapIntensity={0.12} />
        </mesh>
        <mesh position={[-3.405, 1.46, 5.15]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[0.42, 0.56]} />
          <meshStandardMaterial
            map={textures?.ramenPosters?.[1] || null}
            color="#d8ccb8"
            roughness={0.78}
            envMapIntensity={0.12}
          />
        </mesh>
      </group>

      {/* Segmented Back Wall (z = +6.60) + Double Bedroom Window + Rainy Night Sky Backdrop */}
      <group name="Bedroom_BackWall">
        {/* 1. Bottom sill wall (y in [0, 1.05]) */}
        <mesh position={[0, 0.525, 6.6]} receiveShadow>
          <boxGeometry args={[6.9, 1.05, 0.08]} />
          <meshStandardMaterial color="#1c1512" roughness={0.92} metalness={0.02} envMapIntensity={0.12} />
        </mesh>
        {/* 2. Header wall (y in [2.38, 3.56]) */}
        <mesh position={[0, 2.97, 6.6]} receiveShadow>
          <boxGeometry args={[6.9, 1.18, 0.08]} />
          <meshStandardMaterial color="#1c1512" roughness={0.92} metalness={0.02} envMapIntensity={0.12} />
        </mesh>
        {/* 3. Left pier (x in [1.25, 3.45]) */}
        <mesh position={[2.35, 1.715, 6.6]} receiveShadow>
          <boxGeometry args={[2.2, 1.33, 0.08]} />
          <meshStandardMaterial color="#1c1512" roughness={0.92} metalness={0.02} envMapIntensity={0.12} />
        </mesh>
        {/* 4. Right pier (x in [-3.45, -1.25]) */}
        <mesh position={[-2.35, 1.715, 6.6]} receiveShadow>
          <boxGeometry args={[2.2, 1.33, 0.08]} />
          <meshStandardMaterial color="#1c1512" roughness={0.92} metalness={0.02} envMapIntensity={0.12} />
        </mesh>

        {/* Walnut window frame + 2x2 mullions per sash (x in [-1.25, +1.25], y in [1.05, 2.38]) */}
        <group position={[0, 0, 6.58]}>
          {/* Top & bottom outer walnut sills */}
          <mesh position={[0, 2.365, 0]}>
            <boxGeometry args={[2.54, 0.05, 0.11]} />
            <meshStandardMaterial color="#382216" roughness={0.58} envMapIntensity={0.14} />
          </mesh>
          <mesh position={[0, 1.055, -0.01]}>
            <boxGeometry args={[2.58, 0.05, 0.14]} />
            <meshStandardMaterial color="#382216" roughness={0.58} envMapIntensity={0.14} />
          </mesh>
          {/* Outer vertical stiles & center double-window mullion */}
          <mesh position={[-1.24, 1.715, 0]}>
            <boxGeometry args={[0.05, 1.34, 0.11]} />
            <meshStandardMaterial color="#382216" roughness={0.58} envMapIntensity={0.14} />
          </mesh>
          <mesh position={[1.24, 1.715, 0]}>
            <boxGeometry args={[0.05, 1.34, 0.11]} />
            <meshStandardMaterial color="#382216" roughness={0.58} envMapIntensity={0.14} />
          </mesh>
          <mesh position={[0, 1.715, 0]}>
            <boxGeometry args={[0.055, 1.3, 0.1]} />
            <meshStandardMaterial color="#382216" roughness={0.58} envMapIntensity={0.14} />
          </mesh>
          {/* 2x2 inner mullions on each sash */}
          <mesh position={[0, 1.715, 0.01]}>
            <boxGeometry args={[2.44, 0.028, 0.05]} />
            <meshStandardMaterial color="#321e13" roughness={0.6} envMapIntensity={0.14} />
          </mesh>
          <mesh position={[-0.625, 1.715, 0.01]}>
            <boxGeometry args={[0.028, 1.28, 0.05]} />
            <meshStandardMaterial color="#321e13" roughness={0.6} envMapIntensity={0.14} />
          </mesh>
          <mesh position={[0.625, 1.715, 0.01]}>
            <boxGeometry args={[0.028, 1.28, 0.05]} />
            <meshStandardMaterial color="#321e13" roughness={0.6} envMapIntensity={0.14} />
          </mesh>
        </group>

        {/* Subtle dark window glass */}
        <mesh position={[0, 1.715, 6.59]}>
          <planeGeometry args={[2.44, 1.28]} />
          <meshStandardMaterial
            color="#0c1828"
            transparent
            opacity={0.14}
            roughness={0.18}
            metalness={0.1}
            depthWrite={false}
            envMapIntensity={0.14}
          />
        </mesh>

        {/* Dark rainy night backdrop plane outside bedroom window */}
        <mesh position={[0, 2.05, 8.95]} rotation={[0, Math.PI, 0]} raycast={() => null}>
          <planeGeometry args={[9.4, 6.4]} />
          <meshBasicMaterial
            map={skyAndRainAssets.skyTex}
            fog={false}
            toneMapped={true}
          />
        </mesh>
      </group>

      {/* Instanced rain streaks falling outside the bedroom window */}
      <instancedMesh
        ref={rainRef}
        name="BedroomWindowRain"
        args={[skyAndRainAssets.rainGeo, skyAndRainAssets.rainMat, MAX_WINDOW_RAIN]}
        renderOrder={2}
        frustumCulled={false}
        raycast={() => null}
      />

      {/* Downloaded & Blender-optimized 3D Furniture Assets */}
      <group name="Bedroom_Bed" position={[2.25, 0, 5.15]} rotation={[0, 0, 0]}>
        <primitive object={clonedModels.bed.scene} />
      </group>

      <group name="Bedroom_Desk" position={[-2.65, 0, 4.55]} rotation={[0, Math.PI / 2, 0]}>
        <primitive object={clonedModels.desk.scene} />
      </group>

      <group name="Bedroom_Chair" position={[-1.96, 0, 4.55]} rotation={[0, -Math.PI / 2 + 0.22, 0]}>
        <primitive object={clonedModels.chair.scene} />
      </group>

      <group name="Bedroom_Laptop" position={[-2.55, DESK_TOP_Y, 4.55]} rotation={[0, Math.PI / 2, 0]}>
        <primitive object={clonedModels.laptop.scene} />
        {/* Calibrated glowing Windows Desktop screen overlay flush on bezel */}
        <mesh position={[-0.001, 0.1834, -0.1125]}>
          <planeGeometry args={[0.244, 0.198]} />
          <meshStandardMaterial
            map={textures?.windowsDesktop?.map || null}
            emissiveMap={textures?.windowsDesktop?.emissiveMap || null}
            color={hasLaptopTex ? '#ffffff' : '#14467d'}
            emissive={hasLaptopTex ? '#ffffff' : '#14467d'}
            emissiveIntensity={1.65}
            roughness={0.22}
            metalness={0.04}
            toneMapped={false}
          />
        </mesh>
      </group>

      <group name="Bedroom_Dresser" position={[0.25, 0, 6.12]} rotation={[0, Math.PI, 0]}>
        <primitive object={clonedModels.dresser.scene} />
      </group>

      <group name="Bedroom_Bookshelf" position={[-1.05, 0, 6.15]} rotation={[0, Math.PI, 0]}>
        <primitive object={clonedModels.bookshelf.scene} />
        {SHELF_BOOKS.map((bk, idx) => (
          <mesh key={idx} position={bk.pos}>
            <boxGeometry args={bk.size} />
            <meshStandardMaterial color={bk.color} roughness={0.78} envMapIntensity={0.12} />
          </mesh>
        ))}
      </group>

      <group name="Bedroom_Lamp" position={[-2.68, DESK_TOP_Y, 5.05]} rotation={[0, Math.PI * 0.72, 0]}>
        <primitive object={clonedModels.lamp.scene} />
        {/* Warm bulb glow inside lamp shade */}
        <mesh position={[0.001, 0.37, 0.1]}>
          <sphereGeometry args={[0.022, 10, 8]} />
          <meshStandardMaterial
            color="#fff2d6"
            emissive="#ffbf70"
            emissiveIntensity={2.0}
            toneMapped={false}
          />
        </mesh>
      </group>

      <group name="Bedroom_Plants">
        {/* Hero floor potted plant beside dresser */}
        <group position={[1.22, 0, 5.95]} rotation={[0, -0.4, 0]}>
          <primitive object={clonedModels.plantFloor.scene} />
        </group>
        {/* Cloned accent plant on dresser top (y = 0.95) */}
        <group position={[0.62, 0.95, 6.12]} rotation={[0, 0.5, 0]} scale={0.34}>
          <primitive object={clonedModels.plantDresser.scene} />
        </group>
        {/* Cloned accent plant on bookshelf top (y = 1.05) */}
        <group position={[-1.05, 1.05, 6.15]} rotation={[0, -0.8, 0]} scale={0.32}>
          <primitive object={clonedModels.plantShelf.scene} />
        </group>
      </group>
    </group>
  )
}

export default memo(DarkRainyBedroom)
