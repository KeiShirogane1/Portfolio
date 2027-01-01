import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { extend, useFrame, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { BlurPass } from '@react-three/drei/materials/BlurPass.js'
import { MeshReflectorMaterial as MeshReflectorMaterialImpl } from '@react-three/drei/materials/MeshReflectorMaterial.js'
import { SkeletonUtils } from 'three-stdlib'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import * as THREE from 'three'
import { NOOK_BOUNDS, STALL_Z } from '../constants.js'

extend({ MeshReflectorMaterialImpl })

const DRACO_PATH = '/draco/'
const DARUMA_MODEL_PATH = '/models/daruma.glb'

useGLTF.setDecoderPath(DRACO_PATH)
useGLTF.preload(DARUMA_MODEL_PATH, DRACO_PATH)

const BOWL_POSITIONS = [
  [0.12, NOOK_BOUNDS.counterTopY, -1.55],
  [0.12, NOOK_BOUNDS.counterTopY, -2.36],
  [0.12, NOOK_BOUNDS.counterTopY, -3.35],
]

const STALL_PLAQUE_Z = [-1.52, -2.06, -3.35]

const KIFUDA_Z = [-1.58, -1.98, -2.96, -3.36, -3.76]

const LANTERNS = [
  { id: 'front', x: -0.14, y: 1.66, z: -1.48, phase: 0.2 },
  { id: 'back', x: -0.08, y: 1.48, z: -2.98, phase: 1.9 },
]

const NOODLE_ANGLES = [0, 0.72, 1.45, 2.2, 2.95, 3.7, 4.45, 5.2]
const SCALLION_OFFSETS = [
  [-0.022, 0.012, 0.2],
  [0.014, -0.026, 0.9],
  [0.032, 0.018, 1.6],
  [-0.036, -0.015, 2.3],
  [0.004, 0.034, 0.5],
  [-0.01, -0.036, 1.2],
  [0.024, -0.006, 2.1],
]

const BAMBOO_CULMS_FLOOR = [
  { x: -0.035, z: -0.025, h: 0.92, leanX: -0.04, leanZ: 0.03 },
  { x: 0.028, z: -0.032, h: 1.08, leanX: 0.03, leanZ: -0.02 },
  { x: 0.005, z: 0.034, h: 0.78, leanX: -0.02, leanZ: 0.05 },
]

const BAMBOO_CULMS_COUNTER = [
  { x: -0.018, z: -0.014, h: 0.34, leanX: -0.05, leanZ: 0.03 },
  { x: 0.016, z: 0.012, h: 0.42, leanX: 0.04, leanZ: -0.03 },
  { x: 0.004, z: -0.02, h: 0.28, leanX: 0.02, leanZ: 0.04 },
]

const PILASTER_Z = [-0.08, -1.43, -2.78, -4.13, -5.72]

// Overhead timber rafters positioned strictly at y >= 2.51, clear of lantern cords (z=-1.48, -2.98)
// and stove hood chimney (x in [0.93, 1.21], y in [1.94, 2.52], z in [-1.825, -3.225])
const TRANSVERSE_BEAM_Z = [-0.45, -1.02, -1.7, -3.42, -4.15, -4.9, -5.45]
const LONGITUDINAL_BEAM_X = [-0.72, 0.42]

const PENDANT_LAMPS = [
  { id: 'pendantFront', x: 0.06, y: 1.98, z: -1.78 },
  { id: 'pendantBack', x: 0.06, y: 1.98, z: -3.18 },
]

const SAKE_DISPLAY_BOTTLES = [
  { z: -3.00, col: '#183C24', labelIdx: 0 },
  { z: -3.12, col: '#22283A', labelIdx: 1 },
  { z: -3.24, col: '#3B1E10', labelIdx: 2 },
  { z: -3.36, col: '#163420', labelIdx: 0 },
  { z: -3.48, col: '#261D2E', labelIdx: 1 },
]

const FAIRY_BULB_COORDS = (() => {
  const pts = []
  // Left wall upper eave catenary string (2 swags along z = -0.35..-5.15)
  const leftNodes = [-0.35, -1.55, -2.75, -3.95, -5.15]
  for (let s = 0; s < leftNodes.length - 1; s += 1) {
    const z0 = leftNodes[s]
    const z1 = leftNodes[s + 1]
    for (let k = 0; k < 3; k += 1) {
      const f = (k + 0.5) / 3
      const z = z0 + (z1 - z0) * f
      const sag = Math.sin(f * Math.PI) * 0.14
      pts.push([-1.06, 2.40 - sag, z])
    }
  }
  // Right wall upper eave fairy string (fore & aft of stove hood)
  const rightSegments = [
    [-0.45, -1.55, 4],
    [-3.55, -5.15, 5],
  ]
  for (const [z0, z1, count] of rightSegments) {
    for (let k = 0; k < count; k += 1) {
      const f = (k + 0.5) / count
      const z = z0 + (z1 - z0) * f
      const sag = Math.sin(f * Math.PI) * 0.13
      pts.push([0.96, 2.39 - sag, z])
    }
  }
  return pts
})()

const SCRATCH_OBJ = new THREE.Object3D()
const SCRATCH_COLOR = new THREE.Color()

const CEDAR_NORMAL_SCALE = new THREE.Vector2(0.42, 0.42)
const HINOKI_NORMAL_SCALE = new THREE.Vector2(0.32, 0.32)
const STEEL_NORMAL_SCALE = new THREE.Vector2(0.35, 0.35)
const GLAZE_NORMAL_SCALE = new THREE.Vector2(0.32, 0.32)
const TILE_NORMAL_SCALE = new THREE.Vector2(0.38, 0.38)

const NO_RAYCAST = () => null

const MERGE_MAT4 = new THREE.Matrix4()
const MERGE_CHILD_MAT4 = new THREE.Matrix4()
const MERGE_POS = new THREE.Vector3()
const MERGE_EULER = new THREE.Euler()
const MERGE_QUAT = new THREE.Quaternion()
const MERGE_SCALE = new THREE.Vector3(1, 1, 1)

function composeMatrix4(pos, rot, scale, out = new THREE.Matrix4()) {
  MERGE_POS.set(pos ? pos[0] : 0, pos ? pos[1] : 0, pos ? pos[2] : 0)
  if (rot) {
    MERGE_EULER.set(rot[0], rot[1], rot[2], 'XYZ')
    MERGE_QUAT.setFromEuler(MERGE_EULER)
  } else {
    MERGE_QUAT.identity()
  }
  MERGE_SCALE.set(scale ? scale[0] : 1, scale ? scale[1] : 1, scale ? scale[2] : 1)
  return out.compose(MERGE_POS, MERGE_QUAT, MERGE_SCALE)
}

function mergeTransformedGeometries(entries, disposeSourceGeos = false) {
  const prepared = []
  const allIndexed = entries.every((e) => e.geo.index !== null)

  let commonAttrs = null
  for (let i = 0; i < entries.length; i += 1) {
    const keys = Object.keys(entries[i].geo.attributes)
    if (!commonAttrs) {
      commonAttrs = new Set(keys)
    } else {
      for (const k of commonAttrs) {
        if (!entries[i].geo.attributes[k]) commonAttrs.delete(k)
      }
    }
  }

  for (let i = 0; i < entries.length; i += 1) {
    const { geo, pos, rot, scale, matrix } = entries[i]
    const g = allIndexed ? geo.clone() : geo.toNonIndexed()
    for (const k of Object.keys(g.attributes)) {
      if (!commonAttrs.has(k)) g.deleteAttribute(k)
    }
    if (matrix) {
      g.applyMatrix4(matrix)
    } else if (pos || rot || scale) {
      composeMatrix4(pos, rot, scale, MERGE_MAT4)
      g.applyMatrix4(MERGE_MAT4)
    }
    prepared.push(g)
  }

  const merged = mergeGeometries(prepared, false)
  for (let i = 0; i < prepared.length; i += 1) {
    prepared[i].dispose()
  }
  if (disposeSourceGeos) {
    const seen = new Set()
    for (let i = 0; i < entries.length; i += 1) {
      if (!seen.has(entries[i].geo)) {
        seen.add(entries[i].geo)
        entries[i].geo.dispose()
      }
    }
  }
  return merged
}

function createPrng(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function cloneRepeatedTexture(tex, rx, ry, created) {
  if (!tex) return null
  const cloned = tex.clone()
  cloned.wrapS = THREE.RepeatWrapping
  cloned.wrapT = THREE.RepeatWrapping
  cloned.repeat.set(rx, ry)
  cloned.needsUpdate = true
  created.push(cloned)
  return cloned
}

function createBowlGeometry() {
  const pts = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.046, 0.0),
    new THREE.Vector2(0.05, 0.012),
    new THREE.Vector2(0.072, 0.032),
    new THREE.Vector2(0.098, 0.062),
    new THREE.Vector2(0.114, 0.092),
    new THREE.Vector2(0.118, 0.098),
    new THREE.Vector2(0.111, 0.098),
    new THREE.Vector2(0.094, 0.065),
    new THREE.Vector2(0.064, 0.03),
    new THREE.Vector2(0.001, 0.022),
  ]
  return new THREE.LatheGeometry(pts, 32)
}

function createCushionGeometry() {
  const pts = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.168, 0.0),
    new THREE.Vector2(0.175, 0.014),
    new THREE.Vector2(0.176, 0.054),
    new THREE.Vector2(0.166, 0.071),
    new THREE.Vector2(0.132, 0.075),
    new THREE.Vector2(0.001, 0.075),
  ]
  return new THREE.LatheGeometry(pts, 32)
}

function createChochinGeometry() {
  const pts = []
  const segments = 24
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments
    const y = (t - 0.5) * 0.3
    const profile = Math.sin(t * Math.PI)
    const rib = 1 + 0.045 * Math.sin(t * Math.PI * 14)
    const r = Math.max(0.046, 0.134 * Math.pow(profile, 0.42) * rib)
    pts.push(new THREE.Vector2(r, y))
  }
  return new THREE.LatheGeometry(pts, 32)
}

function createNoodleStrandGeometry() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.042, 0.002, -0.01),
    new THREE.Vector3(-0.02, 0.012, 0.012),
    new THREE.Vector3(0.0, 0.016, -0.009),
    new THREE.Vector3(0.024, 0.011, 0.011),
    new THREE.Vector3(0.044, 0.002, -0.006),
  ])
  return new THREE.TubeGeometry(curve, 16, 0.0032, 6, false)
}

function createSakeBottleGeometry() {
  const pts = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.032, 0.0),
    new THREE.Vector2(0.033, 0.135),
    new THREE.Vector2(0.029, 0.165),
    new THREE.Vector2(0.013, 0.195),
    new THREE.Vector2(0.011, 0.242),
    new THREE.Vector2(0.014, 0.248),
    new THREE.Vector2(0.009, 0.252),
    new THREE.Vector2(0.001, 0.252),
  ]
  return new THREE.LatheGeometry(pts, 18)
}

function createTokkuriGeometry() {
  const pts = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.024, 0.0),
    new THREE.Vector2(0.034, 0.042),
    new THREE.Vector2(0.028, 0.088),
    new THREE.Vector2(0.014, 0.118),
    new THREE.Vector2(0.021, 0.142),
    new THREE.Vector2(0.017, 0.144),
    new THREE.Vector2(0.001, 0.134),
  ]
  return new THREE.LatheGeometry(pts, 18)
}

function createPendantShadeGeometry() {
  const pts = [
    new THREE.Vector2(0.014, 0.064),
    new THREE.Vector2(0.032, 0.058),
    new THREE.Vector2(0.068, 0.032),
    new THREE.Vector2(0.118, -0.022),
    new THREE.Vector2(0.126, -0.032),
  ]
  return new THREE.LatheGeometry(pts, 24)
}

function createFairyWireGeometry(nodes, baseX, sagDepth) {
  const curvePts = []
  for (let i = 0; i < nodes.length - 1; i += 1) {
    const z0 = nodes[i]
    const z1 = nodes[i + 1]
    curvePts.push(new THREE.Vector3(baseX, 2.40, z0))
    curvePts.push(new THREE.Vector3(baseX, 2.40 - sagDepth, (z0 + z1) * 0.5))
  }
  curvePts.push(new THREE.Vector3(baseX, 2.40, nodes[nodes.length - 1]))
  const curve = new THREE.CatmullRomCurve3(curvePts)
  return new THREE.TubeGeometry(curve, 36, 0.0022, 6, false)
}

function buildLeftWallSlatSpecs() {
  const rand = createPrng(91021)
  const specs = []
  for (let z = -0.17; z >= -5.63; z -= 0.088) {
    const nearPilaster = PILASTER_Z.some((pz) => Math.abs(z - pz) < 0.062)
    if (nearPilaster) continue
    const depthX = 0.01 + (rand() - 0.5) * 0.004
    const x = -1.216 + depthX * 0.5 + rand() * 0.005
    const tint = 0.78 + rand() * 0.24
    specs.push({
      x,
      y: 1.32,
      z: Number(z.toFixed(3)),
      sx: depthX,
      sy: 2.46,
      sz: 0.062,
      r: tint,
      g: tint * (0.93 + rand() * 0.06),
      b: tint * (0.87 + rand() * 0.06),
    })
  }
  return specs
}

function buildApronSlatSpecs() {
  const rand = createPrng(44217)
  const specs = []
  for (let z = -1.18; z >= -4.48; z -= 0.115) {
    const x = 0.018 + (rand() - 0.5) * 0.0045
    const tint = 0.78 + rand() * 0.24
    specs.push({
      x,
      y: 0.412,
      z: Number(z.toFixed(3)),
      sx: 0.016,
      sy: 0.78,
      sz: 0.074,
      r: tint,
      g: tint * (0.94 + rand() * 0.05),
      b: tint * (0.88 + rand() * 0.05),
    })
  }
  return specs
}

function buildCeilingBeamSpecs() {
  const rand = createPrng(33109)
  const specs = []
  for (const bz of TRANSVERSE_BEAM_Z) {
    const tint = 0.86 + rand() * 0.18
    specs.push({
      x: 0,
      y: 2.542,
      z: bz,
      sx: 2.42,
      sy: 0.06,
      sz: 0.058,
      r: tint,
      g: tint * 0.93,
      b: tint * 0.88,
    })
  }
  for (const bx of LONGITUDINAL_BEAM_X) {
    const tint = 0.84 + rand() * 0.18
    specs.push({
      x: bx,
      y: 2.538,
      z: -2.925,
      sx: 0.052,
      sy: 0.052,
      sz: 5.65,
      r: tint,
      g: tint * 0.92,
      b: tint * 0.86,
    })
  }
  return specs
}

function buildStoolFrameGeometry() {
  const legAngles = [0.4, 1.97, 3.54, 5.11]
  const footGeo = new THREE.CylinderGeometry(0.145, 0.155, 0.022, 24)
  const poleGeo = new THREE.CylinderGeometry(0.022, 0.026, 0.51, 16)
  const strutGeo = new THREE.CylinderGeometry(0.009, 0.01, 0.51, 10)
  const ringGeo = new THREE.TorusGeometry(0.142, 0.009, 10, 28)
  const collarGeo = new THREE.CylinderGeometry(0.156, 0.132, 0.02, 24)

  const entries = [
    { geo: footGeo, pos: [0, 0.011, 0] },
    { geo: poleGeo, pos: [0, 0.275, 0] },
    { geo: ringGeo, pos: [0, 0.216, 0], rot: [Math.PI / 2, 0, 0] },
    { geo: collarGeo, pos: [0, 0.518, 0] },
  ]
  for (let i = 0; i < legAngles.length; i += 1) {
    const ang = legAngles[i]
    const rx = Math.cos(ang) * 0.125
    const rz = Math.sin(ang) * 0.125
    entries.push({
      geo: strutGeo,
      pos: [rx * 0.72, 0.27, rz * 0.72],
      rot: [rz * 0.42, 0, -rx * 0.42],
    })
  }
  return mergeTransformedGeometries(entries, true)
}

function LanternRibs({ ribGeo, ribMat }) {
  const ribsRef = useRef(null)

  useLayoutEffect(() => {
    const mesh = ribsRef.current
    if (!mesh) return
    const ribCount = 14
    for (let i = 0; i < ribCount; i += 1) {
      const t = (i + 0.5) / ribCount
      const y = (t - 0.5) * 0.3
      const profile = Math.sin(t * Math.PI)
      const rib = 1 + 0.045 * Math.sin(t * Math.PI * 14)
      const r = Math.max(0.046, 0.134 * Math.pow(profile, 0.42) * rib) + 0.0012
      SCRATCH_OBJ.position.set(0, y, 0)
      SCRATCH_OBJ.rotation.set(Math.PI / 2, 0, 0)
      SCRATCH_OBJ.scale.set(r, r, 0.11)
      SCRATCH_OBJ.updateMatrix()
      mesh.setMatrixAt(i, SCRATCH_OBJ.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  }, [])

  return (
    <instancedMesh
      ref={ribsRef}
      args={[ribGeo, ribMat, 14]}
      frustumCulled={false}
    />
  )
}

function DarumaDoll({ position, rotation, scale = 1 }) {
  const { scene } = useGLTF(DARUMA_MODEL_PATH, DRACO_PATH)
  const clonedScene = useMemo(() => {
    const cloned = SkeletonUtils.clone(scene)
    cloned.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true
        obj.receiveShadow = true
      }
    })
    return cloned
  }, [scene])

  return (
    <primitive
      object={clonedScene}
      position={position}
      rotation={rotation}
      scale={scale}
    />
  )
}

const GatedMeshReflectorMaterial = forwardRef(function GatedMeshReflectorMaterial(
  {
    mixBlur = 0,
    mixStrength = 1,
    resolution = 256,
    blur = [0, 0],
    minDepthThreshold = 0.9,
    maxDepthThreshold = 1,
    depthScale = 0,
    depthToBlurRatioBias = 0.25,
    mirror = 0,
    distortion = 1,
    mixContrast = 1,
    distortionMap,
    reflectorOffset = 0,
    reflectorActiveRef,
    ...props
  },
  ref
) {
  const gl = useThree((s) => s.gl)
  const camera = useThree((s) => s.camera)
  const scene = useThree((s) => s.scene)
  const blurArr = Array.isArray(blur) ? blur : [blur, blur]
  const hasBlur = blurArr[0] + blurArr[1] > 0
  const materialRef = useRef(null)
  useImperativeHandle(ref, () => materialRef.current, [])

  const [reflectorPlane] = useState(() => new THREE.Plane())
  const [normal] = useState(() => new THREE.Vector3())
  const [reflectorWorldPosition] = useState(() => new THREE.Vector3())
  const [cameraWorldPosition] = useState(() => new THREE.Vector3())
  const [rotationMatrix] = useState(() => new THREE.Matrix4())
  const [lookAtPosition] = useState(() => new THREE.Vector3(0, 0, -1))
  const [clipPlane] = useState(() => new THREE.Vector4())
  const [view] = useState(() => new THREE.Vector3())
  const [target] = useState(() => new THREE.Vector3())
  const [q] = useState(() => new THREE.Vector4())
  const [textureMatrix] = useState(() => new THREE.Matrix4())
  const [virtualCamera] = useState(() => new THREE.PerspectiveCamera())

  const beforeRender = useCallback(() => {
    const mat = materialRef.current
    const parent = mat?.parent || mat?.__r3f?.parent
    if (!parent) return
    reflectorWorldPosition.setFromMatrixPosition(parent.matrixWorld)
    cameraWorldPosition.setFromMatrixPosition(camera.matrixWorld)
    rotationMatrix.extractRotation(parent.matrixWorld)
    normal.set(0, 0, 1)
    normal.applyMatrix4(rotationMatrix)
    reflectorWorldPosition.addScaledVector(normal, reflectorOffset)
    view.subVectors(reflectorWorldPosition, cameraWorldPosition)
    if (view.dot(normal) > 0) return
    view.reflect(normal).negate()
    view.add(reflectorWorldPosition)
    rotationMatrix.extractRotation(camera.matrixWorld)
    lookAtPosition.set(0, 0, -1)
    lookAtPosition.applyMatrix4(rotationMatrix)
    lookAtPosition.add(cameraWorldPosition)
    target.subVectors(reflectorWorldPosition, lookAtPosition)
    target.reflect(normal).negate()
    target.add(reflectorWorldPosition)
    virtualCamera.position.copy(view)
    virtualCamera.up.set(0, 1, 0)
    virtualCamera.up.applyMatrix4(rotationMatrix)
    virtualCamera.up.reflect(normal)
    virtualCamera.lookAt(target)
    virtualCamera.far = camera.far
    virtualCamera.updateMatrixWorld()
    virtualCamera.projectionMatrix.copy(camera.projectionMatrix)

    textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    )
    textureMatrix.multiply(virtualCamera.projectionMatrix)
    textureMatrix.multiply(virtualCamera.matrixWorldInverse)
    textureMatrix.multiply(parent.matrixWorld)

    reflectorPlane.setFromNormalAndCoplanarPoint(normal, reflectorWorldPosition)
    reflectorPlane.applyMatrix4(virtualCamera.matrixWorldInverse)
    clipPlane.set(
      reflectorPlane.normal.x,
      reflectorPlane.normal.y,
      reflectorPlane.normal.z,
      reflectorPlane.constant
    )
    const projectionMatrix = virtualCamera.projectionMatrix
    q.x = (Math.sign(clipPlane.x) + projectionMatrix.elements[8]) / projectionMatrix.elements[0]
    q.y = (Math.sign(clipPlane.y) + projectionMatrix.elements[9]) / projectionMatrix.elements[5]
    q.z = -1.0
    q.w = (1.0 + projectionMatrix.elements[10]) / projectionMatrix.elements[14]
    clipPlane.multiplyScalar(2.0 / clipPlane.dot(q))
    projectionMatrix.elements[2] = clipPlane.x
    projectionMatrix.elements[6] = clipPlane.y
    projectionMatrix.elements[10] = clipPlane.z + 1.0
    projectionMatrix.elements[14] = clipPlane.w
  }, [
    camera,
    reflectorOffset,
    reflectorPlane,
    normal,
    reflectorWorldPosition,
    cameraWorldPosition,
    rotationMatrix,
    lookAtPosition,
    clipPlane,
    view,
    target,
    q,
    textureMatrix,
    virtualCamera,
  ])

  const [fbo1, fbo2, blurpass, reflectorProps] = useMemo(() => {
    const parameters = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.HalfFloatType,
    }
    const rt1 = new THREE.WebGLRenderTarget(resolution, resolution, parameters)
    rt1.depthBuffer = true
    rt1.depthTexture = new THREE.DepthTexture(resolution, resolution)
    rt1.depthTexture.format = THREE.DepthFormat
    rt1.depthTexture.type = THREE.UnsignedShortType
    const rt2 = new THREE.WebGLRenderTarget(resolution, resolution, parameters)
    const pass = new BlurPass({
      gl,
      resolution,
      width: blurArr[0],
      height: blurArr[1],
      minDepthThreshold,
      maxDepthThreshold,
      depthScale,
      depthToBlurRatioBias,
    })
    const nextProps = {
      mirror,
      textureMatrix,
      mixBlur,
      tDiffuse: rt1.texture,
      tDepth: rt1.depthTexture,
      tDiffuseBlur: rt2.texture,
      hasBlur,
      mixStrength,
      minDepthThreshold,
      maxDepthThreshold,
      depthScale,
      depthToBlurRatioBias,
      distortion,
      distortionMap,
      mixContrast,
      'defines-USE_BLUR': hasBlur ? '' : undefined,
      'defines-USE_DEPTH': depthScale > 0 ? '' : undefined,
      'defines-USE_DISTORTION': distortionMap ? '' : undefined,
    }
    return [rt1, rt2, pass, nextProps]
  }, [
    gl,
    blurArr[0],
    blurArr[1],
    textureMatrix,
    resolution,
    mirror,
    hasBlur,
    mixBlur,
    mixStrength,
    minDepthThreshold,
    maxDepthThreshold,
    depthScale,
    depthToBlurRatioBias,
    distortion,
    distortionMap,
    mixContrast,
  ])

  useEffect(() => {
    return () => {
      fbo1.depthTexture?.dispose()
      fbo1.dispose()
      fbo2.dispose()
      blurpass.renderTargetA?.dispose()
      blurpass.renderTargetB?.dispose()
      blurpass.convolutionMaterial?.dispose()
      blurpass.screen?.geometry?.dispose()
    }
  }, [fbo1, fbo2, blurpass])

  useFrame(() => {
    const mat = materialRef.current
    const parent = mat?.parent || mat?.__r3f?.parent
    if (!reflectorActiveRef?.current || !parent || !parent.visible) return

    parent.visible = false
    const currentXrEnabled = gl.xr.enabled
    const currentShadowAutoUpdate = gl.shadowMap.autoUpdate
    beforeRender()
    gl.xr.enabled = false
    gl.shadowMap.autoUpdate = false
    gl.setRenderTarget(fbo1)
    gl.state.buffers.depth.setMask(true)
    if (!gl.autoClear) gl.clear()
    gl.render(scene, virtualCamera)
    if (hasBlur) blurpass.render(gl, fbo1, fbo2)
    gl.xr.enabled = currentXrEnabled
    gl.shadowMap.autoUpdate = currentShadowAutoUpdate
    parent.visible = true
    gl.setRenderTarget(null)
  })

  return (
    <meshReflectorMaterialImpl
      attach="material"
      key={`key${reflectorProps['defines-USE_BLUR']}${reflectorProps['defines-USE_DEPTH']}${reflectorProps['defines-USE_DISTORTION']}`}
      ref={materialRef}
      {...reflectorProps}
      {...props}
    />
  )
})

const RamenInterior = memo(function RamenInterior({
  textures,
  reducedMotion = false,
  quality,
  perfDegraded = false,
  interiorActiveRef,
  reflectorActiveRef,
}) {
  const reflectorRef = useRef(null)
  const interiorRootRef = useRef(null)
  const reflectorResolution = perfDegraded ? 96 : (quality?.reflectorResolution ?? 384)
  const reflectorBlur = perfDegraded ? [0, 0] : (quality?.reflectorBlur ?? [260, 80])

  useEffect(() => {
    return () => {
      const mat = reflectorRef.current
      if (mat && typeof mat.dispose === 'function') {
        mat.dispose()
      }
    }
  }, [reflectorResolution])
  const lanternRefs = useRef([])
  const flameMatRefs = useRef([])

  const allCedarSlatsRef = useRef(null)
  const ceilingBeamsRef = useRef(null)
  const shelfBowlsRef = useRef(null)
  const shelfBottlesAndCapsRef = useRef(null)
  const allCupsRef = useRef(null)
  const shelfChopsticksRef = useRef(null)
  const sakeDisplayBottlesRef = useRef(null)
  const sakeDisplayTokkuriRef = useRef(null)
  const fairyBulbsRef = useRef(null)
  const stoolFramesRef = useRef(null)
  const stoolCushionsRef = useRef(null)
  const bowlsRef = useRef(null)

  const instancedSpecs = useMemo(() => {
    const leftWallSlats = buildLeftWallSlatSpecs()
    const apronSlats = buildApronSlatSpecs()
    const ceilingBeams = buildCeilingBeamSpecs()
    return { leftWallSlats, apronSlats, ceilingBeams }
  }, [])

  const assets = useMemo(() => {
    const createdTex = []
    const createdGeo = []
    const createdMat = []

    const bowlGeo = createBowlGeometry()
    const cushionGeo = createCushionGeometry()
    const chochinGeo = createChochinGeometry()
    const noodleGeo = createNoodleStrandGeometry()
    const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1)
    const unitCylGeo = new THREE.CylinderGeometry(1, 1, 1, 14)
    const cupGeo = new THREE.CylinderGeometry(0.025, 0.02, 0.056, 14, 1, true)
    const ribGeo = new THREE.TorusGeometry(1, 0.018, 8, 28)
    const sakeBottleGeo = createSakeBottleGeometry()
    const tokkuriGeo = createTokkuriGeometry()
    const pendantShadeGeo = createPendantShadeGeometry()
    const fairyWireLeftGeo = createFairyWireGeometry([-0.35, -1.55, -2.75, -3.95, -5.15], -1.06, 0.14)
    const fairyWireRightForeGeo = createFairyWireGeometry([-0.45, -1.55], 0.96, 0.13)
    const fairyWireRightAftGeo = createFairyWireGeometry([-3.55, -5.15], 0.96, 0.13)
    const fairyBulbGeo = new THREE.SphereGeometry(0.013, 10, 8)

    createdGeo.push(
      bowlGeo,
      cushionGeo,
      chochinGeo,
      noodleGeo,
      unitBoxGeo,
      unitCylGeo,
      cupGeo,
      ribGeo,
      sakeBottleGeo,
      tokkuriGeo,
      pendantShadeGeo,
      fairyWireLeftGeo,
      fairyWireRightForeGeo,
      fairyWireRightAftGeo,
      fairyBulbGeo
    )

    const floorMap = cloneRepeatedTexture(textures?.terrazzo?.map, 2.2, 5.8, createdTex)
    const floorBump = cloneRepeatedTexture(textures?.terrazzo?.bumpMap, 2.2, 5.8, createdTex)
    const floorRoughness = cloneRepeatedTexture(textures?.terrazzo?.roughnessMap, 2.2, 5.8, createdTex)

    const cedarWallMap = cloneRepeatedTexture(textures?.cedarWood?.map, 4.2, 1.8, createdTex)
    const cedarWallNormal = cloneRepeatedTexture(textures?.cedarWood?.normalMap, 4.2, 1.8, createdTex)
    const cedarWallRoughness = cloneRepeatedTexture(textures?.cedarWood?.roughnessMap, 4.2, 1.8, createdTex)

    const cedarBackMap = cloneRepeatedTexture(textures?.cedarWood?.map, 1.6, 1.8, createdTex)
    const cedarBackNormal = cloneRepeatedTexture(textures?.cedarWood?.normalMap, 1.6, 1.8, createdTex)
    const cedarBackRoughness = cloneRepeatedTexture(textures?.cedarWood?.roughnessMap, 1.6, 1.8, createdTex)

    const cedarCeilingMap = cloneRepeatedTexture(textures?.cedarWood?.map, 1.8, 4.2, createdTex)
    const cedarCeilingNormal = cloneRepeatedTexture(textures?.cedarWood?.normalMap, 1.8, 4.2, createdTex)
    const cedarCeilingRoughness = cloneRepeatedTexture(textures?.cedarWood?.roughnessMap, 1.8, 4.2, createdTex)

    const tileMap = cloneRepeatedTexture(textures?.subwayTile?.map, 3.8, 1.8, createdTex)
    const tileNormal = cloneRepeatedTexture(textures?.subwayTile?.normalMap, 3.8, 1.8, createdTex)
    const tileRoughness = cloneRepeatedTexture(textures?.subwayTile?.roughnessMap, 3.8, 1.8, createdTex)

    const hinokiMap = cloneRepeatedTexture(textures?.hinokiWood?.map, 1.0, 4.5, createdTex)
    const hinokiNormal = cloneRepeatedTexture(textures?.hinokiWood?.normalMap, 1.0, 4.5, createdTex)
    const hinokiRoughness = cloneRepeatedTexture(textures?.hinokiWood?.roughnessMap, 1.0, 4.5, createdTex)

    const stoveMap = cloneRepeatedTexture(textures?.stainlessSteel?.map, 1.2, 2.2, createdTex)
    const stoveNormal = cloneRepeatedTexture(textures?.stainlessSteel?.normalMap, 1.2, 2.2, createdTex)
    const stoveRoughness = cloneRepeatedTexture(textures?.stainlessSteel?.roughnessMap, 1.2, 2.2, createdTex)

    const glazeMap = textures?.ceramicGlaze?.map || null
    const glazeNormal = textures?.ceramicGlaze?.normalMap || null
    const glazeRoughness = textures?.ceramicGlaze?.roughnessMap || null

    const cedarWallMat = new THREE.MeshStandardMaterial({
      map: cedarWallMap,
      normalMap: cedarWallNormal,
      normalScale: CEDAR_NORMAL_SCALE,
      roughnessMap: cedarWallRoughness,
      roughness: cedarWallRoughness ? 0.92 : 0.72,
      metalness: 0.04,
    })
    const cedarSlatInstMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: cedarBackMap,
      normalMap: cedarBackNormal,
      normalScale: CEDAR_NORMAL_SCALE,
      roughnessMap: cedarBackRoughness,
      roughness: cedarBackRoughness ? 0.92 : 0.74,
      metalness: 0.04,
    })
    const cedarBackMat = new THREE.MeshStandardMaterial({
      map: cedarBackMap,
      normalMap: cedarBackNormal,
      normalScale: CEDAR_NORMAL_SCALE,
      roughnessMap: cedarBackRoughness,
      roughness: cedarBackRoughness ? 0.94 : 0.74,
      metalness: 0.04,
    })
    const cedarCeilingMat = new THREE.MeshStandardMaterial({
      map: cedarCeilingMap,
      normalMap: cedarCeilingNormal,
      normalScale: CEDAR_NORMAL_SCALE,
      roughnessMap: cedarCeilingRoughness,
      roughness: cedarCeilingRoughness ? 0.94 : 0.74,
    })
    const darkTrimMat = new THREE.MeshStandardMaterial({
      color: '#3A2114',
      normalMap: cedarBackNormal,
      normalScale: CEDAR_NORMAL_SCALE,
      roughnessMap: cedarBackRoughness,
      roughness: cedarBackRoughness ? 0.85 : 0.62,
      metalness: 0.06,
    })
    const beamInstMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: cedarBackMap,
      normalMap: cedarBackNormal,
      normalScale: CEDAR_NORMAL_SCALE,
      roughnessMap: cedarBackRoughness,
      roughness: cedarBackRoughness ? 0.88 : 0.66,
      metalness: 0.05,
    })
    const subfloorMat = new THREE.MeshStandardMaterial({
      color: '#14161B',
      roughness: 0.88,
      metalness: 0.05,
    })
    const metalMat = new THREE.MeshStandardMaterial({
      color: '#191B1F',
      roughness: 0.36,
      metalness: 0.76,
    })
    const ribMat = new THREE.MeshStandardMaterial({
      color: '#26110d',
      roughness: 0.68,
      metalness: 0.06,
    })
    const castIronMat = new THREE.MeshStandardMaterial({
      color: '#1D1F22',
      normalMap: stoveNormal,
      normalScale: STEEL_NORMAL_SCALE,
      roughnessMap: stoveRoughness,
      roughness: stoveRoughness ? 0.95 : 0.72,
      metalness: 0.45,
    })
    const cushionMat = new THREE.MeshStandardMaterial({
      color: '#C8261B',
      roughness: 0.24,
      metalness: 0.05,
      envMapIntensity: 0.85,
    })
    const hinokiMat = new THREE.MeshStandardMaterial({
      map: hinokiMap,
      normalMap: hinokiNormal,
      normalScale: HINOKI_NORMAL_SCALE,
      roughnessMap: hinokiRoughness,
      roughness: hinokiRoughness ? 0.74 : 0.38,
      metalness: 0.02,
    })
    const bowlMat = new THREE.MeshStandardMaterial({
      color: '#1E2228',
      map: glazeMap,
      normalMap: glazeNormal,
      normalScale: GLAZE_NORMAL_SCALE,
      roughnessMap: glazeRoughness,
      roughness: glazeRoughness ? 0.52 : 0.24,
      metalness: 0.08,
      envMapIntensity: 0.88,
    })
    const shelfBowlInstMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: glazeMap,
      normalMap: glazeNormal,
      normalScale: GLAZE_NORMAL_SCALE,
      roughnessMap: glazeRoughness,
      roughness: glazeRoughness ? 0.52 : 0.24,
      metalness: 0.08,
      envMapIntensity: 0.88,
    })
    const shelfBottleInstMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.18,
      metalness: 0.08,
      envMapIntensity: 0.92,
    })
    const shelfCupInstMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: glazeMap,
      normalMap: glazeNormal,
      normalScale: GLAZE_NORMAL_SCALE,
      roughnessMap: glazeRoughness,
      roughness: glazeRoughness ? 0.65 : 0.32,
      metalness: 0.04,
      side: THREE.DoubleSide,
    })
    const brothMat = new THREE.MeshStandardMaterial({
      color: '#C67626',
      roughness: 0.22,
      metalness: 0.04,
      envMapIntensity: 0.85,
    })
    const noodleMat = new THREE.MeshStandardMaterial({
      color: '#E7C574',
      roughness: 0.48,
    })
    const chopstickMat = new THREE.MeshStandardMaterial({
      color: '#C9A26B',
      roughness: 0.44,
    })
    const chopstickInstMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.46,
    })
    const potCeramicMat = new THREE.MeshStandardMaterial({
      color: '#222327',
      normalMap: glazeNormal,
      normalScale: GLAZE_NORMAL_SCALE,
      roughnessMap: glazeRoughness,
      roughness: glazeRoughness ? 0.68 : 0.34,
      metalness: 0.12,
    })
    const stoveMat = new THREE.MeshStandardMaterial({
      color: '#888E96',
      map: stoveMap,
      normalMap: stoveNormal,
      normalScale: STEEL_NORMAL_SCALE,
      roughnessMap: stoveRoughness,
      roughness: 0.44,
      metalness: 0.64,
    })
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#A9B0B8',
      map: stoveMap,
      normalMap: stoveNormal,
      normalScale: STEEL_NORMAL_SCALE,
      roughnessMap: stoveRoughness,
      roughness: stoveRoughness ? 0.62 : 0.28,
      metalness: 0.84,
    })
    // Simmering broth pots: weathered brushed steel with warm soot/heat-tint patina
    const potSteelMat = new THREE.MeshStandardMaterial({
      color: '#95918A',
      map: stoveMap,
      normalMap: stoveNormal,
      normalScale: STEEL_NORMAL_SCALE,
      roughnessMap: stoveRoughness,
      roughness: stoveRoughness ? 0.76 : 0.34,
      metalness: 0.78,
    })
    const potSootMat = new THREE.MeshStandardMaterial({
      color: '#2D2520',
      normalMap: stoveNormal,
      normalScale: STEEL_NORMAL_SCALE,
      roughnessMap: stoveRoughness,
      roughness: stoveRoughness ? 0.96 : 0.78,
      metalness: 0.32,
    })
    const hoodMat = new THREE.MeshStandardMaterial({
      color: '#968A7B',
      map: stoveMap,
      normalMap: stoveNormal,
      normalScale: STEEL_NORMAL_SCALE,
      roughnessMap: stoveRoughness,
      roughness: stoveRoughness ? 0.7 : 0.34,
      metalness: 0.72,
    })
    const spunBrassMat = new THREE.MeshStandardMaterial({
      color: '#CFA150',
      roughness: 0.28,
      metalness: 0.86,
      side: THREE.DoubleSide,
    })
    const warmDiffuserMat = new THREE.MeshStandardMaterial({
      color: '#FFF3D8',
      emissive: '#FFD080',
      emissiveIntensity: 2.05,
      roughness: 0.22,
      toneMapped: false,
    })
    const fairyBulbMat = new THREE.MeshStandardMaterial({
      color: '#FFF1D4',
      emissive: '#FFCC78',
      emissiveIntensity: 1.75,
      roughness: 0.2,
      toneMapped: false,
    })

    // Shared prop materials (replacing ~65 duplicate inline MeshStandardMaterial allocations)
    const chashuOuterMat = new THREE.MeshStandardMaterial({ color: '#874828', roughness: 0.55 })
    const chashuMidMat = new THREE.MeshStandardMaterial({ color: '#DFBE9B', roughness: 0.58 })
    const chashuInnerMat = new THREE.MeshStandardMaterial({ color: '#A35E3C', roughness: 0.52 })
    const eggWhiteMat = new THREE.MeshStandardMaterial({ color: '#F3EDE0', roughness: 0.45 })
    const eggYolkMat = new THREE.MeshStandardMaterial({ color: '#EB8616', roughness: 0.22 })
    const narutoWhiteMat = new THREE.MeshStandardMaterial({ color: '#F5EFE6', roughness: 0.48 })
    const narutoPinkMat = new THREE.MeshStandardMaterial({ color: '#E6647B', roughness: 0.45 })
    const noriMat = new THREE.MeshStandardMaterial({ color: '#1B241A', roughness: 0.78 })
    const scallionMat = new THREE.MeshStandardMaterial({ color: '#589E3C', roughness: 0.55 })
    const soilMat = new THREE.MeshStandardMaterial({ color: '#211A14', roughness: 0.92 })
    const bambooStalkMat = new THREE.MeshStandardMaterial({ color: '#4B7B3A', roughness: 0.46 })
    const bambooNodeMat = new THREE.MeshStandardMaterial({ color: '#365A28', roughness: 0.58 })
    const bambooLeafLightMat = new THREE.MeshStandardMaterial({ color: '#558E41', roughness: 0.48 })
    const bambooLeafDarkMat = new THREE.MeshStandardMaterial({ color: '#3E6F2F', roughness: 0.48 })
    const komodaruRopeMat = new THREE.MeshStandardMaterial({ color: '#8A6B3F', roughness: 0.88 })
    const contactShadowStoolMat = new THREE.MeshBasicMaterial({
      map: textures?.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.68,
    })
    const contactShadowBowlMat = new THREE.MeshBasicMaterial({
      map: textures?.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.56,
    })

    // --- Static Geometry Merging (slashing draw calls across main, reflector & shadow passes) ---

    // 1. CounterStool merged metal frame + merged contact shadows
    const stoolFrameGeo = buildStoolFrameGeometry()
    const baseStoolShadowGeo = new THREE.PlaneGeometry(0.46, 0.46)
    const stoolShadowsGeo = mergeTransformedGeometries(
      STALL_Z.map((sz) => ({
        geo: baseStoolShadowGeo,
        pos: [NOOK_BOUNDS.stoolX, NOOK_BOUNDS.floorY + 0.002, sz],
        rot: [-Math.PI / 2, 0, 0],
      })),
      true
    )

    // 2. RamenBowl & Stall 2 tableware merged geometries (across all 3 bowls)
    const baseBowlShadowGeo = new THREE.PlaneGeometry(0.25, 0.25)
    const bowlShadowsGeo = mergeTransformedGeometries(
      BOWL_POSITIONS.map(([bx, by, bz]) => ({
        geo: baseBowlShadowGeo,
        pos: [bx, by + 0.001, bz],
        rot: [-Math.PI / 2, 0, 0],
      })),
      true
    )

    // Broth discs (3 bowls + 2 simmering pots share brothMat)
    const bowlBrothBaseGeo = new THREE.CircleGeometry(0.096, 28)
    const pot1BrothBaseGeo = new THREE.CircleGeometry(0.145 - 0.008, 22)
    const pot2BrothBaseGeo = new THREE.CircleGeometry(0.135 - 0.008, 22)
    const allBrothsGeo = mergeTransformedGeometries(
      [
        ...BOWL_POSITIONS.map(([bx, by, bz]) => ({
          geo: bowlBrothBaseGeo,
          pos: [bx, by + 0.071, bz],
          rot: [-Math.PI / 2, 0, 0],
        })),
        {
          geo: pot1BrothBaseGeo,
          pos: [1.04, 0.84 + 0.24 - 0.02, -2.38],
          rot: [-Math.PI / 2, 0, 0],
        },
        {
          geo: pot2BrothBaseGeo,
          pos: [1.04, 0.84 + 0.22 - 0.02, -2.78],
          rot: [-Math.PI / 2, 0, 0],
        },
      ],
      true
    )

    // 24 wavy noodles across 3 bowls -> 1 geometry
    const noodleEntries = []
    for (let bIdx = 0; bIdx < BOWL_POSITIONS.length; bIdx += 1) {
      const [bx, by, bz] = BOWL_POSITIONS[bIdx]
      for (let idx = 0; idx < NOODLE_ANGLES.length; idx += 1) {
        const ang = NOODLE_ANGLES[idx]
        noodleEntries.push({
          geo: noodleGeo,
          pos: [
            bx + Math.cos(ang) * 0.014,
            by + 0.068 + (idx % 3) * 0.003,
            bz + Math.sin(ang) * 0.014,
          ],
          rot: [0.08 * (idx % 2 === 0 ? 1 : -1), ang, 0],
        })
      }
    }
    const allBowlNoodlesGeo = mergeTransformedGeometries(noodleEntries, false)

    // 21 chopped green scallions across 3 bowls -> 1 geometry
    const baseScallionGeo = new THREE.TorusGeometry(0.0042, 0.0014, 6, 10)
    const scallionEntries = []
    for (let bIdx = 0; bIdx < BOWL_POSITIONS.length; bIdx += 1) {
      const [bx, by, bz] = BOWL_POSITIONS[bIdx]
      for (let idx = 0; idx < SCALLION_OFFSETS.length; idx += 1) {
        const [sx, sz, rot] = SCALLION_OFFSETS[idx]
        scallionEntries.push({
          geo: baseScallionGeo,
          pos: [bx + sx, by + 0.083, bz + sz],
          rot: [0.2, rot, 0.15],
        })
      }
    }
    const bowlScallionsGeo = mergeTransformedGeometries(scallionEntries, true)

    // 6 Chashu pork medallions across 3 bowls -> 3 geometries (outer, mid, inner)
    const baseChashuOutGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.008, 18)
    const baseChashuMidGeo = new THREE.CylinderGeometry(0.021, 0.021, 0.0085, 16)
    const baseChashuInGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.009, 14)
    const chashuOutEntries = []
    const chashuMidEntries = []
    const chashuInEntries = []
    for (let bIdx = 0; bIdx < BOWL_POSITIONS.length; bIdx += 1) {
      const [bx, by, bz] = BOWL_POSITIONS[bIdx]
      for (const side of [-1, 1]) {
        const groupMat = composeMatrix4(
          [bx + side * 0.036 - 0.008, by + 0.082 + (side > 0 ? 0.003 : 0), bz - 0.024 + side * 0.012],
          [0.38, side * 0.35, side * -0.18],
          null,
          new THREE.Matrix4()
        )
        chashuOutEntries.push({ geo: baseChashuOutGeo, matrix: groupMat.clone() })
        chashuMidEntries.push({
          geo: baseChashuMidGeo,
          matrix: new THREE.Matrix4().multiplyMatrices(
            groupMat,
            composeMatrix4([0, 0.0005, 0], null, null, MERGE_CHILD_MAT4)
          ),
        })
        chashuInEntries.push({
          geo: baseChashuInGeo,
          matrix: new THREE.Matrix4().multiplyMatrices(
            groupMat,
            composeMatrix4([0, 0.001, 0], null, null, MERGE_CHILD_MAT4)
          ),
        })
      }
    }
    const bowlChashuOuterGeo = mergeTransformedGeometries(chashuOutEntries, true)
    const bowlChashuMidGeo = mergeTransformedGeometries(chashuMidEntries, true)
    const bowlChashuInnerGeo = mergeTransformedGeometries(chashuInEntries, true)

    // 3 halved ajitama eggs -> 2 geometries (white, yolk)
    const baseEggWhiteGeo = new THREE.SphereGeometry(0.019, 16, 12)
    const baseEggYolkGeo = new THREE.SphereGeometry(0.0115, 14, 10)
    const eggWhiteEntries = []
    const eggYolkEntries = []
    for (let bIdx = 0; bIdx < BOWL_POSITIONS.length; bIdx += 1) {
      const [bx, by, bz] = BOWL_POSITIONS[bIdx]
      const groupMat = composeMatrix4(
        [bx + 0.042, by + 0.082, bz + 0.028],
        [-0.28, 0.4, 0.22],
        null,
        new THREE.Matrix4()
      )
      eggWhiteEntries.push({
        geo: baseEggWhiteGeo,
        matrix: new THREE.Matrix4().multiplyMatrices(
          groupMat,
          composeMatrix4(null, null, [1.15, 0.55, 0.9], MERGE_CHILD_MAT4)
        ),
      })
      eggYolkEntries.push({
        geo: baseEggYolkGeo,
        matrix: new THREE.Matrix4().multiplyMatrices(
          groupMat,
          composeMatrix4([0, 0.007, 0], null, [1.0, 0.45, 0.88], MERGE_CHILD_MAT4)
        ),
      })
    }
    const bowlEggWhiteGeo = mergeTransformedGeometries(eggWhiteEntries, true)
    const bowlEggYolkGeo = mergeTransformedGeometries(eggYolkEntries, true)

    // 3 narutomaki + 3 nori sheets -> 3 geometries
    const baseNarutoWhiteGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.006, 14)
    const baseNarutoPinkGeo = new THREE.RingGeometry(0.004, 0.009, 16)
    const baseNoriGeo = new THREE.BoxGeometry(0.0025, 0.046, 0.054)
    const narutoWhiteEntries = []
    const narutoPinkEntries = []
    const noriEntries = []
    for (let bIdx = 0; bIdx < BOWL_POSITIONS.length; bIdx += 1) {
      const [bx, by, bz] = BOWL_POSITIONS[bIdx]
      const narutoGroupMat = composeMatrix4(
        [bx - 0.036, by + 0.081, bz + 0.034],
        [0.32, -0.5, -0.18],
        null,
        new THREE.Matrix4()
      )
      narutoWhiteEntries.push({ geo: baseNarutoWhiteGeo, matrix: narutoGroupMat.clone() })
      narutoPinkEntries.push({
        geo: baseNarutoPinkGeo,
        matrix: new THREE.Matrix4().multiplyMatrices(
          narutoGroupMat,
          composeMatrix4([0, 0.0034, 0], [-Math.PI / 2, 0, 0], null, MERGE_CHILD_MAT4)
        ),
      })
      noriEntries.push({
        geo: baseNoriGeo,
        pos: [bx + 0.062, by + 0.092, bz - 0.028],
        rot: [0.42, 0.35, -0.18],
      })
    }
    const bowlNarutoWhiteGeo = mergeTransformedGeometries(narutoWhiteEntries, true)
    const bowlNarutoPinkGeo = mergeTransformedGeometries(narutoPinkEntries, true)
    const bowlNoriGeo = mergeTransformedGeometries(noriEntries, true)

    // 6 bamboo chopsticks (bowls 0 & 2 + Stall 2) -> 1 geometry
    const baseChopstickGeo = new THREE.CylinderGeometry(0.0022, 0.0038, 0.22, 8)
    const chopstickEntries = []
    for (let bIdx = 0; bIdx < BOWL_POSITIONS.length; bIdx += 1) {
      if (bIdx === 1) continue
      const [bx, by, bz] = BOWL_POSITIONS[bIdx]
      const groupMat = composeMatrix4(
        [bx + 0.01, by + 0.101, bz + 0.055],
        [0.02, 0.34, 0],
        null,
        new THREE.Matrix4()
      )
      for (const offset of [-0.009, 0.009]) {
        chopstickEntries.push({
          geo: baseChopstickGeo,
          matrix: new THREE.Matrix4().multiplyMatrices(
            groupMat,
            composeMatrix4([0, 0, offset], [0, 0, Math.PI / 2], null, MERGE_CHILD_MAT4)
          ),
        })
      }
    }
    const stall2StickGroupMat = composeMatrix4(
      [0.02, NOOK_BOUNDS.counterTopY, -2.2],
      [0, 0.14, 0],
      null,
      new THREE.Matrix4()
    )
    for (const cz of [-0.01, 0.01]) {
      chopstickEntries.push({
        geo: baseChopstickGeo,
        matrix: new THREE.Matrix4().multiplyMatrices(
          stall2StickGroupMat,
          composeMatrix4([0.01, 0.016, cz], [0, 0, Math.PI / 2 + 0.03], null, MERGE_CHILD_MAT4)
        ),
      })
    }
    const counterChopsticksGeo = mergeTransformedGeometries(chopstickEntries, true)

    // 3. Two BambooPlanters merged per material (preserving #558E41 / #3E6F2F alternating leaves)
    const bambooPotConfigs = [
      { pos: [-1.02, NOOK_BOUNDS.floorY, -1.25], potSize: [0.2, 0.24, 0.2], culms: BAMBOO_CULMS_FLOOR },
      { pos: [0.24, NOOK_BOUNDS.counterTopY, -4.15], potSize: [0.11, 0.11, 0.11], culms: BAMBOO_CULMS_COUNTER },
    ]
    const potEntries = []
    const soilEntries = []
    const stalkEntries = []
    const nodeEntries = []
    const leafLightEntries = []
    const leafDarkEntries = []
    const baseNodeGeo = new THREE.CylinderGeometry(0.0125, 0.0125, 0.008, 8)
    const baseLeafGeo = new THREE.SphereGeometry(0.022, 8, 6)
    const tempPotGeos = []
    const tempSoilGeos = []
    const tempStalkGeos = []

    for (const bp of bambooPotConfigs) {
      const potGeo = new THREE.BoxGeometry(...bp.potSize)
      const soilGeo = new THREE.BoxGeometry(bp.potSize[0] * 0.86, 0.012, bp.potSize[2] * 0.86)
      tempPotGeos.push(potGeo)
      tempSoilGeos.push(soilGeo)
      const bpMat = composeMatrix4(bp.pos, null, null, new THREE.Matrix4())

      potEntries.push({
        geo: potGeo,
        matrix: new THREE.Matrix4().multiplyMatrices(
          bpMat,
          composeMatrix4([0, bp.potSize[1] * 0.5, 0], null, null, MERGE_CHILD_MAT4)
        ),
      })
      soilEntries.push({
        geo: soilGeo,
        matrix: new THREE.Matrix4().multiplyMatrices(
          bpMat,
          composeMatrix4([0, bp.potSize[1] - 0.006, 0], null, null, MERGE_CHILD_MAT4)
        ),
      })

      for (let idx = 0; idx < bp.culms.length; idx += 1) {
        const c = bp.culms[idx]
        const culmGeo = new THREE.CylinderGeometry(0.0095, 0.012, c.h, 8)
        tempStalkGeos.push(culmGeo)
        const culmMat = new THREE.Matrix4().multiplyMatrices(
          bpMat,
          composeMatrix4([c.x, bp.potSize[1], c.z], [c.leanZ, idx * 1.1, c.leanX], null, new THREE.Matrix4())
        )
        stalkEntries.push({
          geo: culmGeo,
          matrix: new THREE.Matrix4().multiplyMatrices(
            culmMat,
            composeMatrix4([0, c.h * 0.5, 0], null, null, MERGE_CHILD_MAT4)
          ),
        })
        for (const frac of [0.28, 0.56, 0.82]) {
          nodeEntries.push({
            geo: baseNodeGeo,
            matrix: new THREE.Matrix4().multiplyMatrices(
              culmMat,
              composeMatrix4([0, c.h * frac, 0], null, null, MERGE_CHILD_MAT4)
            ),
          })
        }
        const leafRots = [0, 2.1, 4.2]
        for (let li = 0; li < leafRots.length; li += 1) {
          const leafGroupMat = new THREE.Matrix4().multiplyMatrices(
            culmMat,
            composeMatrix4([0, c.h * (0.68 + li * 0.13), 0], [0.45, leafRots[li], 0.55], null, new THREE.Matrix4())
          )
          const leafMeshMat = new THREE.Matrix4().multiplyMatrices(
            leafGroupMat,
            composeMatrix4([0.032, 0.006, 0], null, [1.8, 0.25, 0.55], MERGE_CHILD_MAT4)
          )
          const target = li % 2 === 0 ? leafLightEntries : leafDarkEntries
          target.push({ geo: baseLeafGeo, matrix: leafMeshMat })
        }
      }
    }
    const bambooPotsGeo = mergeTransformedGeometries(potEntries, true)
    const bambooSoilGeo = mergeTransformedGeometries(soilEntries, true)
    const bambooStalksGeo = mergeTransformedGeometries(stalkEntries, true)
    const bambooNodesGeo = mergeTransformedGeometries(nodeEntries, true)
    const bambooLeavesLightGeo = mergeTransformedGeometries(leafLightEntries, false)
    const bambooLeavesDarkGeo = mergeTransformedGeometries(leafDarkEntries, true)

    // 4. Left & Right Cedar Wall segments (cedarWallMat, receiveShadow) -> 1 geometry
    const cedarWallSegs = [
      { pos: [-1.218, 1.29, -2.875], rot: [0, Math.PI / 2, 0], size: [5.85, 2.58] },
      { pos: [1.218, 0.425, -2.875], rot: [0, -Math.PI / 2, 0], size: [5.85, 0.85] },
      { pos: [1.218, 1.465, -0.55], rot: [0, -Math.PI / 2, 0], size: [1.2, 1.23] },
      { pos: [1.218, 1.465, -5.075], rot: [0, -Math.PI / 2, 0], size: [1.45, 1.23] },
      { pos: [1.218, 2.33, -2.875], rot: [0, -Math.PI / 2, 0], size: [5.85, 0.5] },
    ]
    const cedarWallsGeo = mergeTransformedGeometries(
      cedarWallSegs.map((w) => ({
        geo: new THREE.PlaneGeometry(w.size[0], w.size[1]),
        pos: w.pos,
        rot: w.rot,
      })),
      true
    )

    // 5. Static darkTrimMat non-shadow architectural trims & props (29 -> 1 geometry)
    const pilasterBoxGeo = new THREE.BoxGeometry(0.04, 2.58, 0.055)
    const plaqueHangerGeo = new THREE.BoxGeometry(0.014, 0.42, 0.014)
    const plaqueBackGeo = new THREE.BoxGeometry(0.13, 0.16, 0.016)
    const kifudaCordGeo = new THREE.CylinderGeometry(0.003, 0.003, 0.1, 6)
    const darkTrimEntries = [
      ...PILASTER_Z.map((pz) => ({ geo: pilasterBoxGeo, pos: [-1.195, 1.29, pz] })),
      { geo: new THREE.BoxGeometry(0.03, 0.085, 5.85), pos: [-1.19, 0.045, -2.875] },
      { geo: new THREE.BoxGeometry(0.88, 2.1, 0.03), pos: [-0.22, 1.054, -5.78] },
      { geo: new THREE.BoxGeometry(0.56, 0.02, 0.012), pos: [-0.22, 1.464, -5.752] },
      { geo: new THREE.BoxGeometry(0.02, 0.62, 0.012), pos: [-0.22, 1.464, -5.752] },
      { geo: new THREE.BoxGeometry(0.04, 0.03, 3.22), pos: [1.195, 0.85, -2.75] },
      { geo: new THREE.BoxGeometry(0.03, 0.07, 3.4), pos: [0.01, 0.04, -2.825] },
      { geo: new THREE.BoxGeometry(0.1, 0.014, 0.16), pos: [0.24, NOOK_BOUNDS.counterTopY + 0.007, -2.12] },
      { geo: new THREE.BoxGeometry(0.05, 0.055, 2.4), pos: [0.16, 2.04, -2.45] },
      { geo: new THREE.BoxGeometry(0.04, 0.045, 2.5), pos: [0.24, 1.98, -2.67] },
    ]
    for (let i = 0; i < STALL_PLAQUE_Z.length; i += 1) {
      const sz = STALL_PLAQUE_Z[i]
      darkTrimEntries.push({ geo: plaqueHangerGeo, pos: [0.16, 1.54 + 0.28, sz] })
      darkTrimEntries.push({ geo: plaqueBackGeo, pos: [0.16, 1.54, sz], rot: [0, -0.95, 0] })
    }
    for (let i = 0; i < KIFUDA_Z.length; i += 1) {
      darkTrimEntries.push({ geo: kifudaCordGeo, pos: [0.24, 1.78 + 0.15, KIFUDA_Z[i]] })
    }
    const kakejikuGroupMat = composeMatrix4([-1.198, 1.56, -0.92], [0, Math.PI / 2, 0], null, new THREE.Matrix4())
    darkTrimEntries.push({
      geo: new THREE.CylinderGeometry(0.009, 0.009, 0.39, 10),
      matrix: new THREE.Matrix4().multiplyMatrices(
        kakejikuGroupMat,
        composeMatrix4([0, 0.375, 0.004], [0, 0, Math.PI / 2], null, MERGE_CHILD_MAT4)
      ),
    })
    darkTrimEntries.push({
      geo: new THREE.CylinderGeometry(0.011, 0.011, 0.41, 10),
      matrix: new THREE.Matrix4().multiplyMatrices(
        kakejikuGroupMat,
        composeMatrix4([0, -0.375, 0.004], [0, 0, Math.PI / 2], null, MERGE_CHILD_MAT4)
      ),
    })
    const posterFrameDefs = [
      { pos: [-1.198, 1.54, -2.08], rotY: Math.PI / 2, size: [0.3, 0.4] },
      { pos: [-1.198, 1.56, -4.78], rotY: Math.PI / 2, size: [0.32, 0.42] },
      { pos: [0.66, 1.56, -5.784], rotY: 0, size: [0.34, 0.46] },
    ]
    for (const p of posterFrameDefs) {
      darkTrimEntries.push({
        geo: new THREE.BoxGeometry(p.size[0] + 0.024, p.size[1] + 0.024, 0.01),
        pos: p.pos,
        rot: [0, p.rotY, 0],
      })
    }
    const darkTrimStaticGeo = mergeTransformedGeometries(darkTrimEntries, true)

    // 6. Shadow-casting darkTrimMat (KitchenPrepShelf plank, SakeDisplayShelf plank, counter apron body) -> 1 geometry
    const darkTrimShadowGeo = mergeTransformedGeometries(
      [
        { geo: new THREE.BoxGeometry(0.2, 0.022, 2.1), pos: [1.1, 1.44, -2.5] },
        { geo: new THREE.BoxGeometry(0.16, 0.02, 0.76), pos: [-1.11, 1.48, -3.3] },
        { geo: new THREE.BoxGeometry(0.29, 0.816, 3.38), pos: [0.17, 0.412, -2.825] },
      ],
      true
    )

    // 7. castIronMat non-shadow (shelf brackets w/ castShadow pruned + stove collars + burner grates) -> 1 geometry
    const prepBracketGeo = new THREE.BoxGeometry(0.16, 0.088, 0.018)
    const sakeBracketGeo = new THREE.BoxGeometry(0.12, 0.072, 0.016)
    const knobCollarGeo = new THREE.CylinderGeometry(0.019, 0.019, 0.006, 12)
    const castIronEntries = [
      ...[-1.6, -2.5, -3.4].map((bz) => ({ geo: prepBracketGeo, pos: [1.12, 1.385, bz] })),
      ...[-3.02, -3.58].map((bz) => ({ geo: sakeBracketGeo, pos: [-1.13, 1.435, bz] })),
      ...[-2.24, -2.42, -2.68, -2.86].map((kz) => ({
        geo: knobCollarGeo,
        pos: [0.868, 0.76, kz],
        rot: [0, 0, Math.PI / 2],
      })),
    ]
    for (const pot of [
      { z: -2.38, r: 0.145 },
      { z: -2.78, r: 0.135 },
    ]) {
      castIronEntries.push({
        geo: new THREE.TorusGeometry(pot.r * 0.96, 0.011, 8, 24),
        pos: [1.04, 0.84 + 0.008, pot.z],
        rot: [Math.PI / 2, 0, 0],
      })
      castIronEntries.push({
        geo: new THREE.BoxGeometry(pot.r * 2.05, 0.012, 0.018),
        pos: [1.04, 0.84 + 0.01, pot.z],
      })
      castIronEntries.push({
        geo: new THREE.BoxGeometry(0.018, 0.012, pot.r * 2.05),
        pos: [1.04, 0.84 + 0.01, pot.z],
      })
    }
    const castIronMergedGeo = mergeTransformedGeometries(castIronEntries, true)

    // 8. steelMat non-shadow (stove knobs, pot rims, pot handles, pepper cap) -> 1 geometry
    const stoveKnobGeo = new THREE.CylinderGeometry(0.013, 0.015, 0.016, 12)
    const potHandleGeo = new THREE.TorusGeometry(0.024, 0.005, 8, 14, Math.PI)
    const steelEntries = [
      ...[-2.24, -2.42, -2.68, -2.86].map((kz) => ({
        geo: stoveKnobGeo,
        pos: [0.86, 0.76, kz],
        rot: [0, 0, Math.PI / 2],
      })),
      {
        geo: new THREE.CylinderGeometry(0.014, 0.014, 0.012, 16),
        pos: [0.24 + 0.014, NOOK_BOUNDS.counterTopY + 0.014 + 0.06, -2.12 + 0.048],
      },
    ]
    for (const pot of [
      { z: -2.38, r: 0.145, h: 0.24 },
      { z: -2.78, r: 0.135, h: 0.22 },
    ]) {
      steelEntries.push({
        geo: new THREE.TorusGeometry(pot.r, 0.006, 8, 24),
        pos: [1.04, 0.84 + pot.h + 0.014, pot.z],
        rot: [Math.PI / 2, 0, 0],
      })
      for (const side of [-1, 1]) {
        steelEntries.push({
          geo: potHandleGeo,
          pos: [1.04, 0.84 + pot.h * 0.78 + 0.004, pot.z + side * (pot.r + 0.012)],
          rot: [0, Math.PI / 2, 0],
        })
      }
    }
    const steelMergedGeo = mergeTransformedGeometries(steelEntries, true)

    // 9. metalMat static (3 fairy wires + 2 pendant cords + stove front recess) -> 1 geometry
    const pendantCordEntries = PENDANT_LAMPS.map((lamp) => {
      const cordLen = 2.578 - (lamp.y + 0.064)
      return {
        geo: new THREE.CylinderGeometry(0.0035, 0.0035, cordLen, 8),
        pos: [lamp.x, lamp.y + 0.064 + cordLen * 0.5, lamp.z],
      }
    })
    const metalStaticGeo = mergeTransformedGeometries(
      [
        { geo: fairyWireLeftGeo },
        { geo: fairyWireRightForeGeo },
        { geo: fairyWireRightAftGeo },
        { geo: new THREE.BoxGeometry(0.014, 0.1, 1.32), pos: [0.878, 0.76, -2.6] },
        ...pendantCordEntries,
      ],
      true
    )

    // 10. Pendant brass canopies, shades (castShadow) & warm bulbs -> 3 geometries
    const baseCanopyGeo = new THREE.CylinderGeometry(0.036, 0.042, 0.016, 16)
    const baseBulbGeo = new THREE.SphereGeometry(0.026, 12, 10)
    const pendantCanopiesGeo = mergeTransformedGeometries(
      PENDANT_LAMPS.map((lamp) => ({ geo: baseCanopyGeo, pos: [lamp.x, 2.578 - 0.008, lamp.z] })),
      true
    )
    const pendantShadesGeo = mergeTransformedGeometries(
      PENDANT_LAMPS.map((lamp) => ({ geo: pendantShadeGeo, pos: [lamp.x, lamp.y, lamp.z] })),
      true
    )
    const pendantBulbsGeo = mergeTransformedGeometries(
      PENDANT_LAMPS.map((lamp) => ({ geo: baseBulbGeo, pos: [lamp.x, lamp.y - 0.008, lamp.z] })),
      true
    )

    // 11. Hinoki counter slab + bullnose (castShadow receiveShadow) & 5 kifuda wooden slats -> 2 geometries
    const hinokiCounterGeo = mergeTransformedGeometries(
      [
        { geo: new THREE.BoxGeometry(0.42, 0.04, 3.45), pos: [0.13, 0.84, -2.825] },
        {
          geo: new THREE.CylinderGeometry(0.02, 0.02, 3.45, 14),
          pos: [-0.08, 0.84, -2.825],
          rot: [Math.PI / 2, 0, 0],
        },
      ],
      true
    )
    const baseKifudaSlatGeo = new THREE.BoxGeometry(0.09, 0.26, 0.014)
    const kifudaSlatsGeo = mergeTransformedGeometries(
      KIFUDA_Z.map((kz) => ({
        geo: baseKifudaSlatGeo,
        pos: [0.24, 1.78, kz],
        rot: [0, -1.05, 0],
      })),
      true
    )

    // 12. Komodaru rope rings + 2 pot soot skirts (castShadow) + 2 pot bodies (castShadow receiveShadow)
    const baseKomodaruRopeGeo = new THREE.TorusGeometry(0.174, 0.012, 8, 22)
    const komodaruRopesGeo = mergeTransformedGeometries(
      [0.032, 0.328].map((ry) => ({
        geo: baseKomodaruRopeGeo,
        pos: [0, ry, 0],
        rot: [Math.PI / 2, 0, 0],
      })),
      true
    )
    const potsSootGeo = mergeTransformedGeometries(
      [
        { z: -2.38, r: 0.145 },
        { z: -2.78, r: 0.135 },
      ].map((pot) => ({
        geo: new THREE.CylinderGeometry(pot.r * 0.974, pot.r * 0.964, 0.042, 24),
        pos: [1.04, 0.84 + 0.032, pot.z],
      })),
      true
    )
    const potsSteelGeo = mergeTransformedGeometries(
      [
        { z: -2.38, r: 0.145, h: 0.24 },
        { z: -2.78, r: 0.135, h: 0.22 },
      ].map((pot) => ({
        geo: new THREE.CylinderGeometry(pot.r, pot.r * 0.96, pot.h, 24),
        pos: [1.04, 0.84 + pot.h * 0.5 + 0.014, pot.z],
      })),
      true
    )

    // 13. Sake display bottle label planes merged per label texture (5 -> 3 draws)
    const baseSakeLabelGeo = new THREE.PlaneGeometry(0.036, 0.056)
    const sakeLabelBuckets = [[], [], []]
    for (let i = 0; i < SAKE_DISPLAY_BOTTLES.length; i += 1) {
      const b = SAKE_DISPLAY_BOTTLES[i]
      sakeLabelBuckets[b.labelIdx].push({
        geo: baseSakeLabelGeo,
        pos: [-1.066, 1.565, b.z],
        rot: [0, Math.PI / 2, 0],
      })
    }
    const sakeLabelGeos = sakeLabelBuckets.map((entries, idx) =>
      mergeTransformedGeometries(entries, idx === sakeLabelBuckets.length - 1)
    )

    // 14. Chochin lantern hardware (cord + top cap + bottom cap per lantern, 6 -> 2 draws)
    const lanternTopCapGeo = new THREE.CylinderGeometry(0.046, 0.056, 0.022, 20)
    const lanternBotCapGeo = new THREE.CylinderGeometry(0.056, 0.044, 0.022, 20)
    const lanternHardwareGeos = LANTERNS.map((lantern, idx) => {
      const cordLen = 2.578 - (lantern.y + 0.155)
      const localY = lantern.y - 2.578
      const isLast = idx === LANTERNS.length - 1
      const cordGeo = new THREE.CylinderGeometry(0.004, 0.004, cordLen, 8)
      const merged = mergeTransformedGeometries(
        [
          { geo: cordGeo, pos: [0, -cordLen / 2, 0] },
          { geo: lanternTopCapGeo, pos: [0, localY + 0.155, 0] },
          { geo: lanternBotCapGeo, pos: [0, localY - 0.155, 0] },
        ],
        isLast
      )
      if (!isLast) cordGeo.dispose()
      return merged
    })

    createdGeo.push(
      stoolFrameGeo,
      stoolShadowsGeo,
      bowlShadowsGeo,
      allBrothsGeo,
      allBowlNoodlesGeo,
      bowlScallionsGeo,
      bowlChashuOuterGeo,
      bowlChashuMidGeo,
      bowlChashuInnerGeo,
      bowlEggWhiteGeo,
      bowlEggYolkGeo,
      bowlNarutoWhiteGeo,
      bowlNarutoPinkGeo,
      bowlNoriGeo,
      counterChopsticksGeo,
      bambooPotsGeo,
      bambooSoilGeo,
      bambooStalksGeo,
      bambooNodesGeo,
      bambooLeavesLightGeo,
      bambooLeavesDarkGeo,
      cedarWallsGeo,
      darkTrimStaticGeo,
      darkTrimShadowGeo,
      castIronMergedGeo,
      steelMergedGeo,
      metalStaticGeo,
      pendantCanopiesGeo,
      pendantShadesGeo,
      pendantBulbsGeo,
      hinokiCounterGeo,
      kifudaSlatsGeo,
      komodaruRopesGeo,
      potsSootGeo,
      potsSteelGeo,
      ...sakeLabelGeos,
      ...lanternHardwareGeos
    )

    createdMat.push(
      cedarWallMat,
      cedarSlatInstMat,
      cedarBackMat,
      cedarCeilingMat,
      darkTrimMat,
      beamInstMat,
      subfloorMat,
      metalMat,
      ribMat,
      castIronMat,
      cushionMat,
      hinokiMat,
      bowlMat,
      shelfBowlInstMat,
      shelfBottleInstMat,
      shelfCupInstMat,
      brothMat,
      noodleMat,
      chopstickMat,
      chopstickInstMat,
      potCeramicMat,
      stoveMat,
      steelMat,
      potSteelMat,
      potSootMat,
      hoodMat,
      spunBrassMat,
      warmDiffuserMat,
      fairyBulbMat,
      chashuOuterMat,
      chashuMidMat,
      chashuInnerMat,
      eggWhiteMat,
      eggYolkMat,
      narutoWhiteMat,
      narutoPinkMat,
      noriMat,
      scallionMat,
      soilMat,
      bambooStalkMat,
      bambooNodeMat,
      bambooLeafLightMat,
      bambooLeafDarkMat,
      komodaruRopeMat,
      contactShadowStoolMat,
      contactShadowBowlMat
    )

    return {
      createdTex,
      createdGeo,
      createdMat,
      bowlGeo,
      cushionGeo,
      chochinGeo,
      noodleGeo,
      unitBoxGeo,
      unitCylGeo,
      cupGeo,
      ribGeo,
      sakeBottleGeo,
      tokkuriGeo,
      fairyBulbGeo,
      stoolFrameGeo,
      stoolShadowsGeo,
      bowlShadowsGeo,
      allBrothsGeo,
      allBowlNoodlesGeo,
      bowlScallionsGeo,
      bowlChashuOuterGeo,
      bowlChashuMidGeo,
      bowlChashuInnerGeo,
      bowlEggWhiteGeo,
      bowlEggYolkGeo,
      bowlNarutoWhiteGeo,
      bowlNarutoPinkGeo,
      bowlNoriGeo,
      counterChopsticksGeo,
      bambooPotsGeo,
      bambooSoilGeo,
      bambooStalksGeo,
      bambooNodesGeo,
      bambooLeavesLightGeo,
      bambooLeavesDarkGeo,
      cedarWallsGeo,
      darkTrimStaticGeo,
      darkTrimShadowGeo,
      castIronMergedGeo,
      steelMergedGeo,
      metalStaticGeo,
      pendantCanopiesGeo,
      pendantShadesGeo,
      pendantBulbsGeo,
      hinokiCounterGeo,
      kifudaSlatsGeo,
      komodaruRopesGeo,
      potsSootGeo,
      potsSteelGeo,
      sakeLabelGeos,
      lanternHardwareGeos,
      floorMap,
      floorBump,
      floorRoughness,
      tileMap,
      tileNormal,
      tileRoughness,
      cedarWallMat,
      cedarSlatInstMat,
      cedarBackMat,
      cedarCeilingMat,
      darkTrimMat,
      beamInstMat,
      subfloorMat,
      metalMat,
      ribMat,
      castIronMat,
      cushionMat,
      hinokiMat,
      bowlMat,
      shelfBowlInstMat,
      shelfBottleInstMat,
      shelfCupInstMat,
      brothMat,
      noodleMat,
      chopstickMat,
      chopstickInstMat,
      potCeramicMat,
      stoveMat,
      steelMat,
      potSteelMat,
      potSootMat,
      hoodMat,
      spunBrassMat,
      warmDiffuserMat,
      fairyBulbMat,
      chashuOuterMat,
      chashuMidMat,
      chashuInnerMat,
      eggWhiteMat,
      eggYolkMat,
      narutoWhiteMat,
      narutoPinkMat,
      noriMat,
      scallionMat,
      soilMat,
      bambooStalkMat,
      bambooNodeMat,
      bambooLeafLightMat,
      bambooLeafDarkMat,
      komodaruRopeMat,
      contactShadowStoolMat,
      contactShadowBowlMat,
    }
  }, [textures])

  useEffect(() => {
    return () => {
      assets.createdTex.forEach((t) => t.dispose())
      assets.createdGeo.forEach((g) => g.dispose())
      assets.createdMat.forEach((m) => m.dispose())
    }
  }, [assets])

  // Populate instanced architectural woodwork, ceiling beams & kitchen shelf props
  useLayoutEffect(() => {
    const slatsMesh = allCedarSlatsRef.current
    if (slatsMesh) {
      const combinedSlats = [...instancedSpecs.leftWallSlats, ...instancedSpecs.apronSlats]
      combinedSlats.forEach((s, i) => {
        SCRATCH_OBJ.position.set(s.x, s.y, s.z)
        SCRATCH_OBJ.rotation.set(0, 0, 0)
        SCRATCH_OBJ.scale.set(s.sx, s.sy, s.sz)
        SCRATCH_OBJ.updateMatrix()
        slatsMesh.setMatrixAt(i, SCRATCH_OBJ.matrix)
        SCRATCH_COLOR.setRGB(s.r, s.g, s.b)
        slatsMesh.setColorAt(i, SCRATCH_COLOR)
      })
      slatsMesh.instanceMatrix.needsUpdate = true
      if (slatsMesh.instanceColor) slatsMesh.instanceColor.needsUpdate = true
    }

    const beamMesh = ceilingBeamsRef.current
    if (beamMesh) {
      instancedSpecs.ceilingBeams.forEach((b, i) => {
        SCRATCH_OBJ.position.set(b.x, b.y, b.z)
        SCRATCH_OBJ.rotation.set(0, 0, 0)
        SCRATCH_OBJ.scale.set(b.sx, b.sy, b.sz)
        SCRATCH_OBJ.updateMatrix()
        beamMesh.setMatrixAt(i, SCRATCH_OBJ.matrix)
        SCRATCH_COLOR.setRGB(b.r, b.g, b.b)
        beamMesh.setColorAt(i, SCRATCH_COLOR)
      })
      beamMesh.instanceMatrix.needsUpdate = true
      if (beamMesh.instanceColor) beamMesh.instanceColor.needsUpdate = true
    }

    // Stacked ceramic ramen bowls on dark cedar kitchen prep shelf (yTop = 1.451)
    const bowlsMesh = shelfBowlsRef.current
    if (bowlsMesh) {
      const stacks = [
        { x: 1.09, z: -1.58, count: 4, color: '#272C34' },
        { x: 1.09, z: -1.8, count: 5, color: '#332824' },
        { x: 1.09, z: -3.32, count: 4, color: '#D7CEBD' },
      ]
      let idx = 0
      stacks.forEach((st, sIdx) => {
        for (let k = 0; k < st.count; k += 1) {
          SCRATCH_OBJ.position.set(
            st.x + ((k % 2) - 0.5) * 0.002,
            1.451 + k * 0.028,
            st.z + (((k + sIdx) % 2) - 0.5) * 0.002
          )
          SCRATCH_OBJ.rotation.set(0, sIdx * 0.8 + k * 0.35, 0)
          SCRATCH_OBJ.scale.set(0.76, 0.76, 0.76)
          SCRATCH_OBJ.updateMatrix()
          bowlsMesh.setMatrixAt(idx, SCRATCH_OBJ.matrix)
          SCRATCH_COLOR.set(st.color)
          bowlsMesh.setColorAt(idx, SCRATCH_COLOR)
          idx += 1
        }
      })
      bowlsMesh.instanceMatrix.needsUpdate = true
      if (bowlsMesh.instanceColor) bowlsMesh.instanceColor.needsUpdate = true
    }

    // Sake & tare condiment bottles + caps along shelf (16 cylinders -> 1 instancedMesh)
    const bottlesAndCapsMesh = shelfBottlesAndCapsRef.current
    if (bottlesAndCapsMesh) {
      const bottleDefs = [
        { x: 1.08, z: -2.06, r: 0.024, h: 0.14, col: '#2D1408', capCol: '#C82B1D' },
        { x: 1.12, z: -2.14, r: 0.022, h: 0.155, col: '#1B3A24', capCol: '#D8B979' },
        { x: 1.07, z: -2.23, r: 0.026, h: 0.135, col: '#3B2314', capCol: '#1C1B1A' },
        { x: 1.11, z: -2.36, r: 0.021, h: 0.15, col: '#1E2534', capCol: '#EAE2D2' },
        { x: 1.08, z: -2.52, r: 0.025, h: 0.145, col: '#47210D', capCol: '#C82B1D' },
        { x: 1.12, z: -2.66, r: 0.022, h: 0.16, col: '#193522', capCol: '#D8B979' },
        { x: 1.08, z: -2.8, r: 0.024, h: 0.13, col: '#242930', capCol: '#EAE2D2' },
        { x: 1.11, z: -2.96, r: 0.023, h: 0.148, col: '#3A1C0C', capCol: '#C82B1D' },
      ]
      bottleDefs.forEach((b, i) => {
        SCRATCH_OBJ.position.set(b.x, 1.451 + b.h * 0.5, b.z)
        SCRATCH_OBJ.rotation.set(0, 0, 0)
        SCRATCH_OBJ.scale.set(b.r, b.h, b.r)
        SCRATCH_OBJ.updateMatrix()
        bottlesAndCapsMesh.setMatrixAt(i, SCRATCH_OBJ.matrix)
        SCRATCH_COLOR.set(b.col)
        bottlesAndCapsMesh.setColorAt(i, SCRATCH_COLOR)

        SCRATCH_OBJ.position.set(b.x, 1.451 + b.h + 0.013, b.z)
        SCRATCH_OBJ.scale.set(b.r * 0.45, 0.026, b.r * 0.45)
        SCRATCH_OBJ.updateMatrix()
        bottlesAndCapsMesh.setMatrixAt(bottleDefs.length + i, SCRATCH_OBJ.matrix)
        SCRATCH_COLOR.set(b.capCol)
        bottlesAndCapsMesh.setColorAt(bottleDefs.length + i, SCRATCH_COLOR)
      })
      bottlesAndCapsMesh.instanceMatrix.needsUpdate = true
      if (bottlesAndCapsMesh.instanceColor) bottlesAndCapsMesh.instanceColor.needsUpdate = true
    }

    // Prep cups, utensil crocks & sake ochoko cups (9 -> 1 instancedMesh)
    const cupsMesh = allCupsRef.current
    if (cupsMesh) {
      const cupPositions = [
        { x: 1.09, y: 1.479, z: -1.94, sx: 1.35, sy: 1.45, col: '#2A2521' },
        { x: 1.09, y: 1.479, z: -3.14, sx: 1.35, sy: 1.45, col: '#28303B' },
        { x: 1.12, y: 1.479, z: -3.44, sx: 1.0, sy: 1.0, col: '#D9D0BE' },
        { x: 1.12, y: 1.505, z: -3.44, sx: 1.0, sy: 1.0, col: '#CFC5B2' },
        { x: 1.06, y: 1.479, z: -3.46, sx: 1.0, sy: 1.0, col: '#313740' },
        { x: 1.06, y: 1.505, z: -3.46, sx: 1.0, sy: 1.0, col: '#272C34' },
        { x: -1.06, y: 1.508, z: -3.54, sx: 0.68, sy: 0.62, col: '#E4DAC6' },
        { x: -1.06, y: 1.508, z: -3.58, sx: 0.68, sy: 0.62, col: '#27303C' },
        { x: -1.12, y: 1.508, z: -3.64, sx: 0.68, sy: 0.62, col: '#E4DAC6' },
      ]
      cupPositions.forEach((c, i) => {
        SCRATCH_OBJ.position.set(c.x, c.y, c.z)
        SCRATCH_OBJ.rotation.set(0, 0, 0)
        SCRATCH_OBJ.scale.set(c.sx, c.sy, c.sx)
        SCRATCH_OBJ.updateMatrix()
        cupsMesh.setMatrixAt(i, SCRATCH_OBJ.matrix)
        SCRATCH_COLOR.set(c.col)
        cupsMesh.setColorAt(i, SCRATCH_COLOR)
      })
      cupsMesh.instanceMatrix.needsUpdate = true
      if (cupsMesh.instanceColor) cupsMesh.instanceColor.needsUpdate = true
    }

    // Extra bamboo chopsticks resting in the 2 utensil crocks (16 chopsticks)
    const sticksMesh = shelfChopsticksRef.current
    if (sticksMesh) {
      const rand = createPrng(55103)
      const crocks = [
        { x: 1.09, z: -1.94 },
        { x: 1.09, z: -3.14 },
      ]
      let idx = 0
      crocks.forEach((cr) => {
        for (let s = 0; s < 8; s += 1) {
          const ang = (s / 8) * Math.PI * 2 + rand() * 0.25
          SCRATCH_OBJ.position.set(
            cr.x + Math.cos(ang) * 0.011,
            1.535 + rand() * 0.01,
            cr.z + Math.sin(ang) * 0.011
          )
          SCRATCH_OBJ.rotation.set(Math.sin(ang) * 0.16, 0, -Math.cos(ang) * 0.16)
          SCRATCH_OBJ.scale.set(0.0028, 0.18, 0.0028)
          SCRATCH_OBJ.updateMatrix()
          sticksMesh.setMatrixAt(idx, SCRATCH_OBJ.matrix)
          const shade = 0.72 + rand() * 0.2
          SCRATCH_COLOR.setRGB(shade, shade * 0.78, shade * 0.5)
          sticksMesh.setColorAt(idx, SCRATCH_COLOR)
          idx += 1
        }
      })
      sticksMesh.instanceMatrix.needsUpdate = true
      if (sticksMesh.instanceColor) sticksMesh.instanceColor.needsUpdate = true
    }

    // Illuminated Left-Wall Sake Display Shelf: bottles, tokkuri & ochoko cups (yTop = 1.49)
    const sakeBottlesMesh = sakeDisplayBottlesRef.current
    if (sakeBottlesMesh) {
      SAKE_DISPLAY_BOTTLES.forEach((b, i) => {
        SCRATCH_OBJ.position.set(-1.10, 1.49, b.z)
        SCRATCH_OBJ.rotation.set(0, 0, 0)
        SCRATCH_OBJ.scale.set(1, 0.96 + (i % 2) * 0.08, 1)
        SCRATCH_OBJ.updateMatrix()
        sakeBottlesMesh.setMatrixAt(i, SCRATCH_OBJ.matrix)
        SCRATCH_COLOR.set(b.col)
        sakeBottlesMesh.setColorAt(i, SCRATCH_COLOR)
      })
      sakeBottlesMesh.instanceMatrix.needsUpdate = true
      if (sakeBottlesMesh.instanceColor) sakeBottlesMesh.instanceColor.needsUpdate = true
    }

    const tokkuriMesh = sakeDisplayTokkuriRef.current
    if (tokkuriMesh) {
      const tokkuris = [
        { x: -1.12, z: -3.57, col: '#222A36' },
        { x: -1.07, z: -3.62, col: '#D6CCBA' },
      ]
      tokkuris.forEach((tk, i) => {
        SCRATCH_OBJ.position.set(tk.x, 1.49, tk.z)
        SCRATCH_OBJ.rotation.set(0, 0, 0)
        SCRATCH_OBJ.scale.set(1, 1, 1)
        SCRATCH_OBJ.updateMatrix()
        tokkuriMesh.setMatrixAt(i, SCRATCH_OBJ.matrix)
        SCRATCH_COLOR.set(tk.col)
        tokkuriMesh.setColorAt(i, SCRATCH_COLOR)
      })
      tokkuriMesh.instanceMatrix.needsUpdate = true
      if (tokkuriMesh.instanceColor) tokkuriMesh.instanceColor.needsUpdate = true
    }

    // Fairy string light warm bulbs along upper left & right eaves
    const bulbsMesh = fairyBulbsRef.current
    if (bulbsMesh) {
      FAIRY_BULB_COORDS.forEach(([bx, by, bz], i) => {
        SCRATCH_OBJ.position.set(bx, by, bz)
        SCRATCH_OBJ.rotation.set(0, 0, 0)
        SCRATCH_OBJ.scale.set(1, 1.2, 1)
        SCRATCH_OBJ.updateMatrix()
        bulbsMesh.setMatrixAt(i, SCRATCH_OBJ.matrix)
      })
      bulbsMesh.instanceMatrix.needsUpdate = true
    }

    // 3 CounterStools (frames + cushions instanced)
    const sFrames = stoolFramesRef.current
    const sCushions = stoolCushionsRef.current
    if (sFrames && sCushions) {
      STALL_Z.forEach((sz, i) => {
        SCRATCH_OBJ.position.set(NOOK_BOUNDS.stoolX, NOOK_BOUNDS.floorY, sz)
        SCRATCH_OBJ.rotation.set(0, 0, 0)
        SCRATCH_OBJ.scale.set(1, 1, 1)
        SCRATCH_OBJ.updateMatrix()
        sFrames.setMatrixAt(i, SCRATCH_OBJ.matrix)

        SCRATCH_OBJ.position.set(NOOK_BOUNDS.stoolX, NOOK_BOUNDS.floorY + 0.525, sz)
        SCRATCH_OBJ.updateMatrix()
        sCushions.setMatrixAt(i, SCRATCH_OBJ.matrix)
      })
      sFrames.instanceMatrix.needsUpdate = true
      sCushions.instanceMatrix.needsUpdate = true
    }

    // 3 Ceramic Ramen Bowls (instanced)
    const bMesh = bowlsRef.current
    if (bMesh) {
      BOWL_POSITIONS.forEach(([bx, by, bz], i) => {
        SCRATCH_OBJ.position.set(bx, by, bz)
        SCRATCH_OBJ.rotation.set(0, 0, 0)
        SCRATCH_OBJ.scale.set(1, 1, 1)
        SCRATCH_OBJ.updateMatrix()
        bMesh.setMatrixAt(i, SCRATCH_OBJ.matrix)
      })
      bMesh.instanceMatrix.needsUpdate = true
    }

    // Freeze static interior transforms (call updateMatrix() BEFORE matrixAutoUpdate = false; NEVER freeze lanternRefs)
    const root = interiorRootRef.current
    if (root) {
      const animatedNodes = new Set(lanternRefs.current.filter(Boolean))
      root.traverse((obj) => {
        if (animatedNodes.has(obj)) return
        obj.updateMatrix()
        obj.matrixAutoUpdate = false
      })
    }
  }, [instancedSpecs, assets])

  useFrame((state, delta) => {
    const active = !interiorActiveRef || Boolean(interiorActiveRef.current)
    if (interiorRootRef.current && interiorRootRef.current.visible !== active) {
      interiorRootRef.current.visible = active
    }
    if (!active) return
    if (interiorRootRef.current && !interiorRootRef.current.visible) return

    const dt = Math.min(delta, 0.05)
    const elapsed = state.clock.elapsedTime
    for (let i = 0; i < LANTERNS.length; i += 1) {
      const node = lanternRefs.current[i]
      if (!node) continue
      if (reducedMotion) {
        node.rotation.z = 0
        node.rotation.x = 0
      } else {
        const phase = LANTERNS[i].phase
        const targetZ = Math.sin(elapsed * 1.15 + phase) * 0.032
        const targetX = Math.cos(elapsed * 0.85 + phase) * 0.018
        const blend = 1 - Math.exp(-6 * dt)
        node.rotation.z += (targetZ - node.rotation.z) * blend
        node.rotation.x += (targetX - node.rotation.x) * blend
      }
    }

    // Subtle day-for-night hearth fire flicker on gas-stove burner flame rings
    for (let i = 0; i < flameMatRefs.current.length; i += 1) {
      const mat = flameMatRefs.current[i]
      if (!mat) continue
      if (reducedMotion) {
        mat.emissiveIntensity = 3.1
      } else {
        const t = elapsed + Math.floor(i / 2) * 1.35
        mat.emissiveIntensity = 3.1 + Math.sin(t * 7.5) * 0.45 + Math.cos(t * 13.0) * 0.22
      }
    }
  })

  return (
    <group ref={interiorRootRef} name="RamenInterior">
      {/* Dark Subfloor Slab beneath the Terrazzo Floor */}
      <mesh position={[0, -0.004, -2.88]} material={assets.subfloorMat} receiveShadow>
        <boxGeometry args={[2.44, 0.012, 5.86]} />
      </mesh>

      {/* Planar-Reflective Late-Night Slate / Terrazzo Shop Floor (top plane at y = NOOK_BOUNDS.floorY) */}
      <mesh position={[0, NOOK_BOUNDS.floorY, -2.88]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[2.44, 5.86]} />
        <GatedMeshReflectorMaterial
          ref={reflectorRef}
          reflectorActiveRef={reflectorActiveRef}
          resolution={reflectorResolution}
          blur={reflectorBlur}
          mixBlur={0.92}
          mixStrength={1.75}
          mirror={0.70}
          depthScale={0}
          minDepthThreshold={0.4}
          maxDepthThreshold={1.4}
          map={assets.floorMap}
          bumpMap={assets.floorBump}
          bumpScale={0.005}
          roughnessMap={assets.floorRoughness}
          roughness={0.34}
          metalness={0.18}
          color="#2B303B"
        />
      </mesh>

      {/* Merged Static Dark Cedar Trims, Pilasters, Frames & Rails (29 -> 1 draw) */}
      <mesh geometry={assets.darkTrimStaticGeo} material={assets.darkTrimMat} />

      {/* Merged Shadow-Casting Dark Cedar Shelves & Counter Apron Core (3 -> 1 draw) */}
      <mesh geometry={assets.darkTrimShadowGeo} material={assets.darkTrimMat} castShadow receiveShadow />

      {/* Merged Cast-Iron Shelf Brackets (castShadow pruned), Stove Collars & Burner Grates (15 -> 1 draw) */}
      <mesh geometry={assets.castIronMergedGeo} material={assets.castIronMat} />

      {/* Merged Brushed Steel Stove Knobs, Pot Rims, Handles & Shaker Cap (11 -> 1 draw) */}
      <mesh geometry={assets.steelMergedGeo} material={assets.steelMat} />

      {/* Merged Static Dark Metal Fairy Wires, Pendant Cords & Stove Recess (6 -> 1 draw) */}
      <mesh geometry={assets.metalStaticGeo} material={assets.metalMat} />

      {/* Merged Left & Right Cedar Wall Segments (5 -> 1 draw) */}
      <mesh geometry={assets.cedarWallsGeo} material={assets.cedarWallMat} receiveShadow />

      {/* Combined Instanced Left Wall Slats & Counter Apron Slats (2 -> 1 draw) */}
      <instancedMesh
        ref={allCedarSlatsRef}
        args={[
          assets.unitBoxGeo,
          assets.cedarSlatInstMat,
          instancedSpecs.leftWallSlats.length + instancedSpecs.apronSlats.length,
        ]}
        frustumCulled={false}
        receiveShadow
      />

      {/* Back Cedar Wall (z = -5.798) + Pantry Door Leaf, Window & Pull */}
      <mesh position={[0, 1.29, -5.798]} material={assets.cedarBackMat} receiveShadow>
        <planeGeometry args={[2.44, 2.58]} />
      </mesh>
      <group position={[-0.22, 0.004, -5.78]}>
        <mesh position={[0, 1.03, 0.012]}>
          <boxGeometry args={[0.78, 2.02, 0.022]} />
          <meshStandardMaterial color="#492B1B" roughness={0.68} />
        </mesh>
        {/* Inset warm frosted glass window (kept below bloom threshold so it doesn't blow out) */}
        <mesh position={[0, 1.46, 0.025]}>
          <planeGeometry args={[0.56, 0.62]} />
          <meshStandardMaterial color="#C89B62" emissive="#593312" emissiveIntensity={0.75} roughness={0.35} />
        </mesh>
        {/* Brass door pull */}
        <mesh position={[0.31, 0.96, 0.036]}>
          <boxGeometry args={[0.018, 0.12, 0.022]} />
          <meshStandardMaterial color="#C29B56" roughness={0.32} metalness={0.82} />
        </mesh>
      </group>

      {/* Right Wall 3D Subway Tile Backsplash */}
      <mesh position={[1.216, 1.465, -2.75]} rotation={[0, -Math.PI / 2, 0]} receiveShadow>
        <planeGeometry args={[3.2, 1.23]} />
        <meshStandardMaterial
          map={assets.tileMap}
          normalMap={assets.tileNormal}
          normalScale={TILE_NORMAL_SCALE}
          roughnessMap={assets.tileRoughness}
          roughness={0.55}
          metalness={0.04}
          envMapIntensity={0.85}
        />
      </mesh>

      {/* Dark Cedar Kitchen Prep/Storage Shelf Instanced Bowls/Bottles/Cups/Chopsticks */}
      <group name="KitchenPrepShelf">
        <instancedMesh
          ref={shelfBowlsRef}
          args={[assets.bowlGeo, assets.shelfBowlInstMat, 13]}
          frustumCulled={false}
          receiveShadow
        />
        <instancedMesh
          ref={shelfBottlesAndCapsRef}
          args={[assets.unitCylGeo, assets.shelfBottleInstMat, 16]}
          frustumCulled={false}
        />
        <instancedMesh
          ref={allCupsRef}
          args={[assets.cupGeo, assets.shelfCupInstMat, 9]}
          frustumCulled={false}
        />
        <instancedMesh
          ref={shelfChopsticksRef}
          args={[assets.unitCylGeo, assets.chopstickInstMat, 16]}
          frustumCulled={false}
        />
      </group>

      {/* Illuminated Sake Bottle & Ceramic Tokkuri Display Shelf (left cedar wall) */}
      <group name="SakeDisplayShelf">
        {/* Warm under-shelf LED bar */}
        <mesh position={[-1.12, 1.466, -3.3]}>
          <boxGeometry args={[0.022, 0.008, 0.68]} />
          <meshStandardMaterial
            color="#FFE8C2"
            emissive="#FFCB7A"
            emissiveIntensity={1.85}
            toneMapped={false}
          />
        </mesh>
        <instancedMesh
          ref={sakeDisplayBottlesRef}
          args={[assets.sakeBottleGeo, assets.shelfBottleInstMat, SAKE_DISPLAY_BOTTLES.length]}
          frustumCulled={false}
        />
        {assets.sakeLabelGeos.map((labelGeo, labelIdx) => (
          <mesh key={labelIdx} geometry={labelGeo}>
            <meshStandardMaterial
              map={textures?.sakeLabels?.[labelIdx] || null}
              roughness={0.62}
            />
          </mesh>
        ))}
        <instancedMesh
          ref={sakeDisplayTokkuriRef}
          args={[assets.tokkuriGeo, assets.shelfCupInstMat, 2]}
          frustumCulled={false}
        />
      </group>

      {/* Framed Vintage Calligraphy Scroll (Kakejiku) & Retro Ramen Posters */}
      <group name="WallArtAndPosters">
        <mesh position={[-1.196, 1.56, -0.92]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[0.36, 0.74]} />
          <meshStandardMaterial map={textures?.kakejikuScroll || null} roughness={0.78} />
        </mesh>
        {[
          { pos: [-1.192, 1.54, -2.08], rotY: Math.PI / 2, size: [0.30, 0.40], idx: 0 },
          { pos: [-1.192, 1.56, -4.78], rotY: Math.PI / 2, size: [0.32, 0.42], idx: 1 },
          { pos: [0.66, 1.56, -5.778], rotY: 0, size: [0.34, 0.46], idx: 2 },
        ].map((p) => (
          <mesh key={`poster_${p.idx}`} position={p.pos} rotation={[0, p.rotY, 0]}>
            <planeGeometry args={p.size} />
            <meshStandardMaterial map={textures?.ramenPosters?.[p.idx] || null} roughness={0.72} />
          </mesh>
        ))}
      </group>

      {/* Daruma Doll & Komodaru Sake Barrel Corner Accent */}
      <group name="KomodaruAndDarumaCorner" position={[-0.92, NOOK_BOUNDS.floorY, -5.35]}>
        <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={NO_RAYCAST}>
          <planeGeometry args={[0.48, 0.48]} />
          <meshBasicMaterial map={textures?.contactShadow} transparent depthWrite={false} opacity={0.6} />
        </mesh>
        <mesh position={[0, 0.18, 0]} rotation={[0, 0.55, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.175, 0.168, 0.36, 22]} />
          <meshStandardMaterial map={textures?.komodaruCrest || null} roughness={0.82} />
        </mesh>
        <mesh position={[0, 0.362, 0]} material={assets.hinokiMat} receiveShadow>
          <cylinderGeometry args={[0.172, 0.172, 0.012, 22]} />
        </mesh>
        <mesh geometry={assets.komodaruRopesGeo} material={assets.komodaruRopeMat} />
        <DarumaDoll
          position={[0.01, 0.368, 0.02]}
          rotation={[0, 0.56, 0]}
          scale={1.08}
        />
      </group>

      {/* Warm Cedar Ceiling Planks + Instanced Overhead Timber Beams */}
      <mesh position={[0, 2.578, -2.875]} rotation={[Math.PI / 2, 0, 0]} material={assets.cedarCeilingMat}>
        <planeGeometry args={[2.44, 5.85]} />
      </mesh>
      <instancedMesh
        ref={ceilingBeamsRef}
        args={[assets.unitBoxGeo, assets.beamInstMat, instancedSpecs.ceilingBeams.length]}
        frustumCulled={false}
      />

      {/* Hanging String Fairy Lights & Merged Spun-Brass Pendant Lamps */}
      <group name="FairyLightsAndPendants">
        <instancedMesh
          ref={fairyBulbsRef}
          args={[assets.fairyBulbGeo, assets.fairyBulbMat, FAIRY_BULB_COORDS.length]}
          frustumCulled={false}
        />
        <mesh geometry={assets.pendantCanopiesGeo} material={assets.spunBrassMat} />
        <mesh geometry={assets.pendantShadesGeo} material={assets.spunBrassMat} castShadow />
        <mesh geometry={assets.pendantBulbsGeo} material={assets.warmDiffuserMat} />
      </group>

      {/* 3 Glossy Red-Cushioned Counter Stools (27 -> 3 draws) */}
      <group name="CounterStools">
        <mesh
          geometry={assets.stoolShadowsGeo}
          material={assets.contactShadowStoolMat}
          raycast={NO_RAYCAST}
        />
        <instancedMesh
          ref={stoolFramesRef}
          args={[assets.stoolFrameGeo, assets.metalMat, STALL_Z.length]}
          frustumCulled={false}
          castShadow
          receiveShadow
        />
        <instancedMesh
          ref={stoolCushionsRef}
          args={[assets.cushionGeo, assets.cushionMat, STALL_Z.length]}
          frustumCulled={false}
          castShadow
          receiveShadow
        />
      </group>

      {/* Pale Hinoki Countertop Slab + Bullnose (2 -> 1 draw) */}
      <mesh geometry={assets.hinokiCounterGeo} material={assets.hinokiMat} castShadow receiveShadow />

      {/* 3 Detailed Steaming Ramen Bowls + Counter Chopsticks (91 -> 14 draws) */}
      <mesh
        geometry={assets.bowlShadowsGeo}
        material={assets.contactShadowBowlMat}
        raycast={NO_RAYCAST}
      />
      <instancedMesh
        ref={bowlsRef}
        args={[assets.bowlGeo, assets.bowlMat, BOWL_POSITIONS.length]}
        frustumCulled={false}
        castShadow
        receiveShadow
      />
      <mesh geometry={assets.allBrothsGeo} material={assets.brothMat} />
      <mesh geometry={assets.allBowlNoodlesGeo} material={assets.noodleMat} />
      <mesh geometry={assets.bowlChashuOuterGeo} material={assets.chashuOuterMat} />
      <mesh geometry={assets.bowlChashuMidGeo} material={assets.chashuMidMat} />
      <mesh geometry={assets.bowlChashuInnerGeo} material={assets.chashuInnerMat} />
      <mesh geometry={assets.bowlEggWhiteGeo} material={assets.eggWhiteMat} />
      <mesh geometry={assets.bowlEggYolkGeo} material={assets.eggYolkMat} />
      <mesh geometry={assets.bowlNarutoWhiteGeo} material={assets.narutoWhiteMat} />
      <mesh geometry={assets.bowlNarutoPinkGeo} material={assets.narutoPinkMat} />
      <mesh geometry={assets.bowlNoriGeo} material={assets.noriMat} />
      <mesh geometry={assets.bowlScallionsGeo} material={assets.scallionMat} />
      <mesh geometry={assets.counterChopsticksGeo} material={assets.chopstickMat} />

      {/* Stall 2 Ceramic Chopstick Rest ([+0.02, 0.86, -2.20]) */}
      <group position={[0.02, NOOK_BOUNDS.counterTopY, -2.2]} rotation={[0, 0.14, 0]}>
        <mesh position={[-0.07, 0.007, 0]}>
          <boxGeometry args={[0.014, 0.014, 0.046]} />
          <meshStandardMaterial color="#DFD6C7" roughness={0.32} />
        </mesh>
      </group>

      {/* Stall 2 Condiment Caddy ([+0.24, 0.86, -2.12]) */}
      <group position={[0.24, NOOK_BOUNDS.counterTopY, -2.12]}>
        {/* Shoyu bottle */}
        <group position={[0.016, 0.014, -0.042]}>
          <mesh position={[0, 0.036, 0]}>
            <cylinderGeometry args={[0.018, 0.021, 0.072, 16]} />
            <meshStandardMaterial color="#1A0904" roughness={0.22} envMapIntensity={0.85} />
          </mesh>
          <mesh position={[0, 0.082, 0]}>
            <cylinderGeometry args={[0.01, 0.013, 0.022, 14]} />
            <meshStandardMaterial color="#B8291D" roughness={0.32} />
          </mesh>
        </group>
        {/* Chili Rayu jar */}
        <group position={[-0.014, 0.014, 0.006]}>
          <mesh position={[0, 0.024, 0]}>
            <cylinderGeometry args={[0.018, 0.018, 0.048, 16]} />
            <meshStandardMaterial color="#A3230C" roughness={0.22} envMapIntensity={0.85} />
          </mesh>
          <mesh position={[0, 0.052, 0]}>
            <cylinderGeometry args={[0.019, 0.019, 0.01, 16]} />
            <meshStandardMaterial color="#1E1B1A" roughness={0.42} />
          </mesh>
        </group>
        {/* White pepper shaker body */}
        <mesh position={[0.014, 0.042, 0.048]}>
          <cylinderGeometry args={[0.014, 0.015, 0.056, 16]} />
          <meshStandardMaterial color="#EAE3D4" roughness={0.36} />
        </mesh>
      </group>

      {/* Merged Bamboo Accent Pots (46 -> 6 draws, preserving alternating leaf colors) */}
      <mesh geometry={assets.bambooPotsGeo} material={assets.potCeramicMat} castShadow receiveShadow />
      <mesh geometry={assets.bambooSoilGeo} material={assets.soilMat} />
      <mesh geometry={assets.bambooStalksGeo} material={assets.bambooStalkMat} />
      <mesh geometry={assets.bambooNodesGeo} material={assets.bambooNodeMat} />
      <mesh geometry={assets.bambooLeavesLightGeo} material={assets.bambooLeafLightMat} />
      <mesh geometry={assets.bambooLeavesDarkGeo} material={assets.bambooLeafDarkMat} />

      {/* Numbered Stall Marker Labels ("3", "2", "1") */}
      {STALL_PLAQUE_Z.map((sz, idx) => (
        <group key={sz} position={[0.16, 1.54, sz]} rotation={[0, -0.95, 0]}>
          <mesh position={[0, 0, 0.0088]}>
            <planeGeometry args={[0.122, 0.152]} />
            <meshStandardMaterial map={textures?.stallMarkers?.[idx]} roughness={0.62} />
          </mesh>
        </group>
      ))}

      {/* Hanging Kifuda Wooden Menu Plaques (merged slats + 5 label planes) */}
      <mesh geometry={assets.kifudaSlatsGeo} material={assets.hinokiMat} />
      {KIFUDA_Z.map((kz, idx) => (
        <group key={kz} position={[0.24, 1.78, kz]} rotation={[0, -1.05, 0]}>
          <mesh position={[0, 0, 0.0076]}>
            <planeGeometry args={[0.088, 0.256]} />
            <meshStandardMaterial map={textures?.kifuda?.[idx]} roughness={0.64} />
          </mesh>
        </group>
      ))}

      {/* 2 Glowing Ribbed Red Chochin Paper Lanterns with Swaying Instanced Bamboo Ribs */}
      {LANTERNS.map((lantern, idx) => (
        <group
          key={lantern.id}
          position={[lantern.x, 2.578, lantern.z]}
          ref={(el) => {
            lanternRefs.current[idx] = el
          }}
        >
          {/* Merged hanging cord + top & bottom lacquer caps (3 -> 1 draw per lantern) */}
          <mesh geometry={assets.lanternHardwareGeos[idx]} material={assets.metalMat} />
          <group position={[0, lantern.y - 2.578, 0]}>
            {/* Ribbed elliptical red paper body (vivid red without blowing out) */}
            <mesh geometry={assets.chochinGeo} rotation={[0, -Math.PI / 2, 0]}>
              <meshStandardMaterial
                map={textures?.chochin?.map}
                emissiveMap={textures?.chochin?.emissiveMap}
                bumpMap={textures?.chochin?.bumpMap}
                bumpScale={0.01}
                emissive="#ffd6c4"
                emissiveIntensity={2.05}
                roughness={0.55}
                toneMapped={false}
              />
            </mesh>
            {/* 14 instanced bamboo ribs hugging the swaying chochin profile */}
            <LanternRibs ribGeo={assets.ribGeo} ribMat={assets.ribMat} />
            {/* Subtle warm additive glow halo (raycast null so clicks pass through) */}
            <mesh position={[-0.08, 0, 0.09]} rotation={[0, -0.65, 0]} raycast={NO_RAYCAST}>
              <planeGeometry args={[0.42, 0.46]} />
              <meshBasicMaterial
                map={textures?.glowHalo}
                transparent
                opacity={0.24}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                toneMapped={true}
              />
            </mesh>
          </group>
        </group>
      ))}

      {/* Open Kitchen: Stainless Steel Stove / Prep Counter (x: [+0.88, +1.21], y: [0.004, 0.84], z: [-1.45, -3.75]) */}
      <group name="OpenKitchen">
        <mesh position={[1.045, 0.422, -2.6]} material={assets.stoveMat} castShadow receiveShadow>
          <boxGeometry args={[0.33, 0.836, 2.3]} />
        </mesh>

        {/* Merged simmering pot soot skirts & weathered steel bodies */}
        <mesh geometry={assets.potsSootGeo} material={assets.potSootMat} castShadow />
        <mesh geometry={assets.potsSteelGeo} material={assets.potSteelMat} castShadow receiveShadow />

        {/* Glowing gas-stove burner flame rings & embers */}
        {[
          { z: -2.38, r: 0.145 },
          { z: -2.78, r: 0.135 },
        ].map((pot, potIdx) => (
          <group key={pot.z} position={[1.04, 0.84, pot.z]}>
            <mesh position={[0, 0.006, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[pot.r * 0.68, 0.0085, 8, 24]} />
              <meshStandardMaterial
                ref={(mat) => {
                  flameMatRefs.current[potIdx * 2] = mat
                }}
                color="#FF6A22"
                emissive="#ff5218"
                emissiveIntensity={3.1}
                toneMapped={false}
              />
            </mesh>
            <mesh position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[pot.r * 0.28, pot.r * 0.62, 20]} />
              <meshStandardMaterial
                ref={(mat) => {
                  flameMatRefs.current[potIdx * 2 + 1] = mat
                }}
                color="#FF551A"
                emissive="#ff5218"
                emissiveIntensity={3.1}
                toneMapped={false}
              />
            </mesh>
          </group>
        ))}

        {/* Warm Brushed-Steel/Brass Stove Hood (x: [+0.78, +1.21], y: [1.74, 2.52], z: [-1.60, -3.45]) */}
        <mesh position={[0.995, 1.84, -2.525]} material={assets.hoodMat} castShadow>
          <boxGeometry args={[0.43, 0.2, 1.85]} />
        </mesh>
        <mesh position={[1.07, 2.23, -2.525]} material={assets.hoodMat}>
          <boxGeometry args={[0.28, 0.58, 1.4]} />
        </mesh>
        {/* Warm under-hood light diffuser bar */}
        <mesh position={[0.98, 1.738, -2.525]}>
          <boxGeometry args={[0.14, 0.01, 1.45]} />
          <meshStandardMaterial
            color="#FFE2B8"
            emissive="#ffbe72"
            emissiveIntensity={1.12}
            toneMapped={false}
          />
        </mesh>
      </group>
    </group>
  )
})

export default RamenInterior
