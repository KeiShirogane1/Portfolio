import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { BEDROOM_BOUNDS } from './constants.js'

const FOV_PAD_DEG = 10
const BOX_PAD_METERS = 0.35

const SCRATCH_CAM = new THREE.PerspectiveCamera()
const SCRATCH_PROJ_VIEW = new THREE.Matrix4()
const SCRATCH_FRUSTUM = new THREE.Frustum()
const SCRATCH_BOX = new THREE.Box3()
const SCRATCH_LOOK_DIR = new THREE.Vector3()

// Doorway opening portal separating Ramen Shop interior (z < 0) from Bedroom / Shelf (z > 0)
const DOORWAY_PORTAL_BOX = new THREE.Box3(
  new THREE.Vector3(-1.28, -0.05, -0.08),
  new THREE.Vector3(1.28, 2.70, 0.12)
)

const FIXED_ZONE_BOXES = {
  // Animated Chef walk range [0.35..1.15, 0..1.85, -3.80..-1.80]
  RamenChef: new THREE.Box3(
    new THREE.Vector3(0.35, 0.0, -3.80),
    new THREE.Vector3(1.15, 1.85, -1.80)
  ),
  // Animated particle/rain emitters
  SteamWisps: new THREE.Box3(
    new THREE.Vector3(0.02, 0.85, -3.55),
    new THREE.Vector3(1.22, 1.90, -1.40)
  ),
  ExteriorNightRain: new THREE.Box3(
    new THREE.Vector3(-2.50, 0.0, 0.30),
    new THREE.Vector3(2.50, 3.55, 2.70)
  ),
  SakuraPetals: new THREE.Box3(
    new THREE.Vector3(-2.70, 0.0, 0.10),
    new THREE.Vector3(2.70, 3.40, 2.50)
  ),
  MidnightTokyoMatteBackdrop: new THREE.Box3(
    new THREE.Vector3(-16.0, -4.0, -16.0),
    new THREE.Vector3(16.0, 11.0, 1.85)
  ),
  BedroomWindowRain: new THREE.Box3(
    new THREE.Vector3(-1.60, 0.80, 6.75),
    new THREE.Vector3(1.60, 2.70, 8.40)
  ),
  Bedroom_FloorCeiling: new THREE.Box3(
    new THREE.Vector3(-3.60, -0.05, BEDROOM_BOUNDS.zMin),
    new THREE.Vector3(3.60, BEDROOM_BOUNDS.ceilingY + 0.05, 6.65)
  ),
  Bedroom_BackWall: new THREE.Box3(
    new THREE.Vector3(-3.50, 0.0, 6.50),
    new THREE.Vector3(3.50, BEDROOM_BOUNDS.ceilingY, 6.75)
  ),
  Bedroom_LeftWall: new THREE.Box3(
    new THREE.Vector3(3.20, 0.0, BEDROOM_BOUNDS.zMin),
    new THREE.Vector3(3.55, BEDROOM_BOUNDS.ceilingY, 6.65)
  ),
  Bedroom_RightWall: new THREE.Box3(
    new THREE.Vector3(-3.55, 0.0, BEDROOM_BOUNDS.zMin),
    new THREE.Vector3(-3.20, BEDROOM_BOUNDS.ceilingY, 6.65)
  ),
}

// Zone registry specs: [primaryName, category, fallbackNames]
// category: 'bedroom' | 'exterior' | 'interior' | 'shadow_guarded'
const ZONE_SPECS = [
  // DarkRainyBedroom 13 child groups
  { name: 'Bedroom_Bed', category: 'bedroom' },
  { name: 'Bedroom_Desk', category: 'bedroom' },
  { name: 'Bedroom_Chair', category: 'bedroom' },
  { name: 'Bedroom_Laptop', category: 'bedroom' },
  { name: 'Bedroom_Dresser', category: 'bedroom' },
  { name: 'Bedroom_Bookshelf', category: 'bedroom' },
  { name: 'Bedroom_Lamp', category: 'bedroom' },
  { name: 'Bedroom_Plants', category: 'bedroom' },
  { name: 'BedroomWindowRain', category: 'bedroom' },
  { name: 'Bedroom_BackWall', category: 'bedroom' },
  { name: 'Bedroom_LeftWall', category: 'bedroom' },
  { name: 'Bedroom_RightWall', category: 'bedroom' },
  { name: 'Bedroom_FloorCeiling', category: 'bedroom' },

  // Exterior shelf, shrine & atmosphere zones
  { name: 'BookNook_ShelfFacade', category: 'exterior' },
  { name: 'BookNook_UpperOverhang', category: 'exterior' },
  { name: 'BookNook_LightboxAndAwning', category: 'exterior' },
  { name: 'NorenAssembly', category: 'exterior' },
  { name: 'ToriiGate', category: 'exterior' },
  { name: 'Komainu_ungyo', category: 'exterior' },
  { name: 'Komainu_agyo', category: 'exterior' },
  { name: 'FlankingBooks', category: 'exterior', isFlankingBooks: true },
  { name: 'CreepingIvyAndShrineMoss', category: 'exterior' },
  { name: 'ExteriorNightRain', category: 'exterior' },
  { name: 'SakuraPetals', category: 'exterior' },
  { name: 'MidnightTokyoMatteBackdrop', category: 'exterior', isBackdrop: true },

  // Interior sub-zones & companions
  { name: 'KomodaruAndDarumaCorner', category: 'interior' },
  { name: 'SakeDisplayShelf', category: 'interior' },
  { name: 'KitchenPrepShelf', category: 'interior' },
  { name: 'SteamWisps', category: 'interior' },
  { name: 'ShibaRonin', category: 'interior', fallbacks: ['Companion_ShibaRonin'] },
  { name: 'LunaCat', category: 'interior', fallbacks: ['Companion_LunaCat'] },
  { name: 'DianaCat', category: 'interior', fallbacks: ['Companion_DianaCat'] },
  { name: 'ArtemisCat', category: 'interior', fallbacks: ['Companion_ArtemisCat'] },

  // Shadow Integrity Guarded interior zones
  { name: 'RamenChef', category: 'shadow_guarded' },
  { name: 'CounterMenu', category: 'shadow_guarded' },
  { name: 'CounterStools', category: 'shadow_guarded' },
]

function computePaddedBox(obj, name) {
  const fixed = FIXED_ZONE_BOXES[name]
  if (fixed) {
    return fixed.clone().expandByScalar(BOX_PAD_METERS)
  }
  obj.updateWorldMatrix(true, true)
  const box = new THREE.Box3().setFromObject(obj)
  if (box.isEmpty()) {
    return null
  }
  return box.expandByScalar(BOX_PAD_METERS)
}

export default function ViewConeCuller({ sceneReady = false, bedroomVisible = true }) {
  const { scene, camera } = useThree()
  const zonesRef = useRef([])
  const cameraRef = useRef(camera)
  const telemetryRef = useRef({
    drawCalls: 0,
    culledCount: 0,
    totalZones: 0,
  })
  const needsRescanRef = useRef(true)

  useEffect(() => {
    cameraRef.current = camera
  }, [camera])

  // Expose lightweight read-only performance telemetry getter on window (zero UI overlay)
  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const telemetry = telemetryRef.current
    Object.defineProperty(window, '__RAMEN_PERF_DEBUG__', {
      configurable: true,
      get() {
        return {
          drawCalls: telemetry.drawCalls,
          culledCount: telemetry.culledCount,
          totalZones: telemetry.totalZones,
        }
      },
    })
    return () => {
      try {
        delete window.__RAMEN_PERF_DEBUG__
      } catch {
        // Ignore non-configurable fallback
      }
    }
  }, [])

  // Capture true main-pass 3D draw calls BEFORE EffectComposer post-passes overwrite renderer.info.render
  useEffect(() => {
    const prevOnAfterRender = scene.onAfterRender
    scene.onAfterRender = (renderer, renderedScene, renderedCam, ...rest) => {
      if (renderedCam === cameraRef.current) {
        telemetryRef.current.drawCalls = renderer?.info?.render?.calls ?? 0
      }
      if (typeof prevOnAfterRender === 'function') {
        prevOnAfterRender.call(scene, renderer, renderedScene, renderedCam, ...rest)
      }
    }
    return () => {
      scene.onAfterRender = prevOnAfterRender
    }
  }, [scene])

  // Mark rescan when sceneReady or bedroomVisible changes so Suspense / GLB boxes are exact
  useEffect(() => {
    needsRescanRef.current = true
  }, [sceneReady, bedroomVisible])

  const collectZones = () => {
    const found = []
    for (let i = 0; i < ZONE_SPECS.length; i += 1) {
      const spec = ZONE_SPECS[i]
      let obj = scene.getObjectByName(spec.name)
      if (!obj && spec.fallbacks) {
        for (let f = 0; f < spec.fallbacks.length; f += 1) {
          obj = scene.getObjectByName(spec.fallbacks[f])
          if (obj) break
        }
      }
      if (!obj) continue
      const box = computePaddedBox(obj, spec.name)
      if (!box) continue
      found.push({
        name: spec.name,
        category: spec.category,
        isFlankingBooks: Boolean(spec.isFlankingBooks),
        isBackdrop: Boolean(spec.isBackdrop),
        obj,
        box,
      })
    }
    zonesRef.current = found
    telemetryRef.current.totalZones = found.length
    needsRescanRef.current = false
  }

  useFrame(() => {
    if (needsRescanRef.current || zonesRef.current.length === 0) {
      collectZones()
    }

    const zones = zonesRef.current

    // Keep ALL groups visible while sceneReady === false so SceneReadyProbe pre-warms every shader
    if (!sceneReady) {
      for (let i = 0; i < zones.length; i += 1) {
        zones[i].obj.visible = true
      }
      telemetryRef.current.culledCount = 0
      return
    }

    // Build padded view-cone frustum AFTER CameraRig updates camera transforms
    camera.updateMatrixWorld()
    SCRATCH_CAM.aspect = camera.aspect
    SCRATCH_CAM.near = camera.near
    SCRATCH_CAM.far = camera.far
    SCRATCH_CAM.zoom = camera.zoom
    SCRATCH_CAM.fov = Math.min(140, camera.fov + FOV_PAD_DEG)
    SCRATCH_CAM.updateProjectionMatrix()

    SCRATCH_PROJ_VIEW.multiplyMatrices(SCRATCH_CAM.projectionMatrix, camera.matrixWorldInverse)
    SCRATCH_FRUSTUM.setFromProjectionMatrix(SCRATCH_PROJ_VIEW)

    camera.getWorldDirection(SCRATCH_LOOK_DIR)

    const camX = camera.position.x
    const camZ = camera.position.z
    const insideNook = camZ < -0.20 && Math.abs(camX) < 1.24

    // Portal occlusion check: inside nook, exterior/bedroom can only be seen through doorway
    let doorwayVisible = true
    if (insideNook) {
      SCRATCH_BOX.copy(DOORWAY_PORTAL_BOX).expandByScalar(0.18)
      doorwayVisible = SCRATCH_FRUSTUM.intersectsBox(SCRATCH_BOX)
    }

    // Shadow Integrity Guard (SPEC.md § 5):
    // Keep RamenChef, CounterMenu, CounterStools exempt while inside shop looking toward kitchen/counter.
    // Allow culling them when turned away looking out at the bedroom (lookDir.z >= 0.35).
    const shadowGuardExempt = camZ < 0.2 && SCRATCH_LOOK_DIR.z < 0.35

    let culled = 0
    for (let i = 0; i < zones.length; i += 1) {
      const z = zones[i]

      if (z.category === 'bedroom' && !bedroomVisible) {
        culled += 1
        continue
      }

      if (z.category === 'shadow_guarded' && shadowGuardExempt) {
        z.obj.visible = true
        continue
      }

      let inCone = SCRATCH_FRUSTUM.intersectsBox(z.box)

      // Inside nook, if doorway portal is outside the padded frustum, exterior & bedroom are 100% occluded by solid walls
      if (inCone && insideNook && (z.category === 'bedroom' || z.category === 'exterior')) {
        inCone = doorwayVisible
      }

      // FlankingBooks sit at |x| >= 1.30 behind the nook casing walls when deep inside the shop
      if (inCone && z.isFlankingBooks && camZ < -0.35 && Math.abs(camX) < 1.22) {
        inCone = false
      }

      // MidnightTokyoMatteBackdrop sits behind the bookshelf (z <= 1.85); cull when inside enclosed bedroom looking away toward window
      if (inCone && z.isBackdrop && bedroomVisible && camZ > 1.27 && SCRATCH_LOOK_DIR.z > 0.1) {
        inCone = false
      }

      z.obj.visible = inCone
      if (!inCone) {
        culled += 1
      }
    }

    telemetryRef.current.culledCount = culled
  }, 0)

  return null
}
