import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useTexture } from '@react-three/drei'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {
  WALL_PAINTING_DIMS,
  WALL_PAINTING_REST_POS,
  WALL_PAINTING_REST_ROT,
} from '../constants.js'

const WALL_PAINTING_TEXTURE_URL = '/images/wall-painting.jpg'
useTexture.preload(WALL_PAINTING_TEXTURE_URL)

const LIFT_DURATION_SEC = 0.48
const RETURN_DURATION_SEC = 0.46
const NO_RAYCAST = () => null
const GLOW_BASE_COLOR = new THREE.Color('#ffbd63')
const REST_SURFACE_TINT = new THREE.Color('#ffffff')
const OPEN_ART_TINT = new THREE.Color('#766e64')
const OPEN_MAT_TINT = new THREE.Color('#968d7e')
const OPEN_FRAME_TINT = new THREE.Color('#bcb3a6')
const FRAME_HOVER_EMISSIVE = new THREE.Color('#ffbe78')
const FRAME_OPEN_EMISSIVE = new THREE.Color('#3b2416')

const SCRATCH_FWD = new THREE.Vector3()
const SCRATCH_TARGET_POS = new THREE.Vector3()
const SCRATCH_POS = new THREE.Vector3()

function createOutlineFrameGeometry(width, height) {
  const outerW = width + 0.018
  const outerH = height + 0.018
  const innerW = Math.max(0.02, width - 0.002)
  const innerH = Math.max(0.02, height - 0.002)

  const outer = new THREE.Shape()
  outer.moveTo(-outerW / 2, -outerH / 2)
  outer.lineTo(outerW / 2, -outerH / 2)
  outer.lineTo(outerW / 2, outerH / 2)
  outer.lineTo(-outerW / 2, outerH / 2)
  outer.closePath()

  const hole = new THREE.Path()
  hole.moveTo(-innerW / 2, -innerH / 2)
  hole.lineTo(innerW / 2, -innerH / 2)
  hole.lineTo(innerW / 2, innerH / 2)
  hole.lineTo(-innerW / 2, innerH / 2)
  hole.closePath()
  outer.holes.push(hole)

  const geom = new THREE.ExtrudeGeometry(outer, {
    depth: 0.01,
    bevelEnabled: true,
    bevelThickness: 0.0012,
    bevelSize: 0.0012,
    bevelSegments: 2,
    curveSegments: 2,
  })
  geom.center()
  geom.computeVertexNormals()
  return geom
}

function makeColoredBox(w, h, d, x, y, z, hex) {
  const raw = new THREE.BoxGeometry(w, h, d)
  const geo = raw.toNonIndexed()
  raw.dispose()
  geo.translate(x, y, z)
  const color = new THREE.Color(hex)
  const count = geo.attributes.position.count
  const arr = new Float32Array(count * 3)
  for (let i = 0; i < count; i += 1) {
    const b = i * 3
    arr[b] = color.r
    arr[b + 1] = color.g
    arr[b + 2] = color.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3))
  return geo
}

function WallPainting({
  paintingPhase = 'closed',
  canInspectObjects = false,
  reducedMotion = false,
  onOpenPainting,
  onClosePainting,
  onPaintingLiftComplete,
  onPaintingReturnComplete,
  onHoverChange,
}) {
  const { gl } = useThree()
  const loadedTex = useTexture(WALL_PAINTING_TEXTURE_URL)

  const groupRef = useRef(null)
  const outlineFrameRef = useRef(null)
  const hoveredRef = useRef(false)
  const prevHoverReportedRef = useRef(false)
  const onHoverChangeRef = useRef(onHoverChange)
  const glowRef = useRef(0)
  const animProgressRef = useRef(0)
  const completedPhaseRef = useRef(null)

  const canHit = (canInspectObjects && paintingPhase === 'closed') || paintingPhase === 'open'

  useEffect(() => {
    onHoverChangeRef.current = onHoverChange
  }, [onHoverChange])

  const paintingMap = useMemo(() => {
    const tex = loadedTex.clone()
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy())
    tex.needsUpdate = true
    return tex
  }, [loadedTex, gl])

  useEffect(() => {
    return () => {
      paintingMap.dispose()
    }
  }, [paintingMap])

  const imgW = loadedTex?.image?.naturalWidth || loadedTex?.image?.width || 720
  const imgH = loadedTex?.image?.naturalHeight || loadedTex?.image?.height || 1280
  const imgAspect = imgW > 0 && imgH > 0 ? imgW / imgH : 720 / 1280

  const { restPos, restQuat } = useMemo(() => {
    const pos = new THREE.Vector3(...WALL_PAINTING_REST_POS)
    const quat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(...WALL_PAINTING_REST_ROT)
    )
    return { restPos: pos, restQuat: quat }
  }, [])

  const assets = useMemo(() => {
    const fw = WALL_PAINTING_DIMS.frameWidth
    const fh = WALL_PAINTING_DIMS.frameHeight
    const fd = WALL_PAINTING_DIMS.frameDepth
    const railW = 0.024
    const filletW = 0.005

    const innerW = fw - railW * 2
    const innerH = fh - railW * 2
    const matOuterW = innerW - filletW * 2
    const matOuterH = innerH - filletW * 2

    const artH = Math.min(WALL_PAINTING_DIMS.artHeight, matOuterH - 0.04)
    const artW = Math.min(artH * imgAspect, matOuterW - 0.04)
    const finalArtH = artW / imgAspect

    const frameParts = [
      // Dark cedar/walnut outer frame (#2e1b11)
      makeColoredBox(fw, railW, fd, 0, fh / 2 - railW / 2, -0.005, '#2e1b11'),
      makeColoredBox(fw, railW, fd, 0, -fh / 2 + railW / 2, -0.005, '#2e1b11'),
      makeColoredBox(railW, innerH, fd, -fw / 2 + railW / 2, 0, -0.005, '#2e1b11'),
      makeColoredBox(railW, innerH, fd, fw / 2 - railW / 2, 0, -0.005, '#2e1b11'),

      // Thin warm gold inner fillet (#b88c46)
      makeColoredBox(innerW, filletW, 0.015, 0, innerH / 2 - filletW / 2, -0.0085, '#b88c46'),
      makeColoredBox(innerW, filletW, 0.015, 0, -innerH / 2 + filletW / 2, -0.0085, '#b88c46'),
      makeColoredBox(filletW, matOuterH, 0.015, -innerW / 2 + filletW / 2, 0, -0.0085, '#b88c46'),
      makeColoredBox(filletW, matOuterH, 0.015, innerW / 2 - filletW / 2, 0, -0.0085, '#b88c46'),

      // Solid dark wood backing board (#22140d)
      makeColoredBox(innerW, innerH, 0.006, 0, 0, -0.013, '#22140d'),
    ]

    const matParts = [
      // Cream aged-paper mat (#ede2cb) framing the recessed artwork window
      makeColoredBox(
        matOuterW,
        (matOuterH - finalArtH) / 2,
        0.008,
        0,
        (matOuterH + finalArtH) / 4,
        -0.006,
        '#ede2cb'
      ),
      makeColoredBox(
        matOuterW,
        (matOuterH - finalArtH) / 2,
        0.008,
        0,
        -(matOuterH + finalArtH) / 4,
        -0.006,
        '#ede2cb'
      ),
      makeColoredBox(
        (matOuterW - artW) / 2,
        finalArtH,
        0.008,
        -(matOuterW + artW) / 4,
        0,
        -0.006,
        '#ede2cb'
      ),
      makeColoredBox(
        (matOuterW - artW) / 2,
        finalArtH,
        0.008,
        (matOuterW + artW) / 4,
        0,
        -0.006,
        '#ede2cb'
      ),
    ]

    const frameMatGeo = mergeGeometries(frameParts, false)
    for (let i = 0; i < frameParts.length; i += 1) {
      frameParts[i].dispose()
    }
    const matPaperGeo = mergeGeometries(matParts, false)
    for (let i = 0; i < matParts.length; i += 1) {
      matParts[i].dispose()
    }

    const artGeo = new THREE.PlaneGeometry(artW, finalArtH)
    const hitProxyGeo = new THREE.BoxGeometry(fw + 0.02, fh + 0.02, fd + 0.012)
    const outlineFrameGeo = createOutlineFrameGeometry(fw, fh)

    const frameMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.68,
      metalness: 0.08,
      emissive: '#ffbe78',
      emissiveIntensity: 0,
    })

    const matPaperMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.2,
      emissive: '#d8c5a4',
      emissiveIntensity: 0.02,
    })

    const artMat = new THREE.MeshStandardMaterial({
      map: paintingMap,
      emissiveMap: paintingMap,
      color: '#ffffff',
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.18,
      emissive: '#f2e2c8',
      emissiveIntensity: 0.05,
    })

    const hitProxyMat = new THREE.MeshBasicMaterial({ visible: false })

    const outlineMat = new THREE.MeshBasicMaterial({
      color: '#ffbd63',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    })

    return {
      frameMatGeo,
      matPaperGeo,
      artGeo,
      hitProxyGeo,
      outlineFrameGeo,
      frameMat,
      matPaperMat,
      artMat,
      hitProxyMat,
      outlineMat,
    }
  }, [imgAspect, paintingMap])

  useEffect(() => {
    return () => {
      assets.frameMatGeo.dispose()
      assets.matPaperGeo.dispose()
      assets.artGeo.dispose()
      assets.hitProxyGeo.dispose()
      assets.outlineFrameGeo.dispose()
      assets.frameMat.dispose()
      assets.matPaperMat.dispose()
      assets.artMat.dispose()
      assets.hitProxyMat.dispose()
      assets.outlineMat.dispose()
    }
  }, [assets])

  useLayoutEffect(() => {
    const group = groupRef.current
    if (!group) return
    group.userData.keepVisible = paintingPhase !== 'closed'
    if (paintingPhase === 'closed' && animProgressRef.current === 0) {
      group.position.copy(restPos)
      group.quaternion.copy(restQuat)
    }
  }, [restPos, restQuat, paintingPhase])

  const syncHoverReport = (active) => {
    if (prevHoverReportedRef.current === active) return
    prevHoverReportedRef.current = active
    const cb = onHoverChangeRef.current
    if (typeof cb === 'function') {
      cb(active)
    }
  }

  useEffect(() => {
    completedPhaseRef.current = null
    if (!canHit) {
      hoveredRef.current = false
      syncHoverReport(false)
    }
  }, [canHit, paintingPhase])

  useEffect(() => {
    return () => {
      if (prevHoverReportedRef.current) {
        prevHoverReportedRef.current = false
        onHoverChangeRef.current?.(false)
      }
    }
  }, [])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)

    const highlightNow = hoveredRef.current && canInspectObjects && paintingPhase === 'closed'
    if (paintingPhase !== 'closed' || !canInspectObjects) {
      glowRef.current = 0
    } else if (reducedMotion) {
      glowRef.current = highlightNow ? 1 : 0
    } else {
      const glowBlend = 1 - Math.exp(-12 * dt)
      glowRef.current += ((highlightNow ? 1 : 0) - glowRef.current) * glowBlend
    }

    const g = glowRef.current
    const showOutline = paintingPhase === 'closed' && canInspectObjects && (highlightNow || g > 0.01)

    if (outlineFrameRef.current) {
      outlineFrameRef.current.visible = showOutline
      if (showOutline) {
        assets.outlineMat.opacity = 0.9 * g
        assets.outlineMat.color.copy(GLOW_BASE_COLOR).multiplyScalar(1.36 + 0.16 * g)
      }
    }

    const syncSurfaceExposure = (uFactor) => {
      assets.artMat.color.lerpColors(REST_SURFACE_TINT, OPEN_ART_TINT, uFactor)
      assets.matPaperMat.color.lerpColors(REST_SURFACE_TINT, OPEN_MAT_TINT, uFactor)
      assets.frameMat.color.lerpColors(REST_SURFACE_TINT, OPEN_FRAME_TINT, uFactor)

      if (uFactor > 0.02) {
        assets.frameMat.emissive.copy(FRAME_OPEN_EMISSIVE)
        assets.frameMat.emissiveIntensity = 0.28 * uFactor
      } else {
        assets.frameMat.emissive.copy(FRAME_HOVER_EMISSIVE)
        assets.frameMat.emissiveIntensity = highlightNow ? 0.06 : 0
      }

      const targetMatEmissive = 0.02 + 0.42 * uFactor
      if (Math.abs(assets.matPaperMat.emissiveIntensity - targetMatEmissive) > 1e-4) {
        assets.matPaperMat.emissiveIntensity = targetMatEmissive
      }
      const targetArtEmissive = uFactor > 0.02 ? 0.05 + 0.54 * uFactor : highlightNow ? 0.09 : 0.05
      if (Math.abs(assets.artMat.emissiveIntensity - targetArtEmissive) > 1e-4) {
        assets.artMat.emissiveIntensity = targetArtEmissive
      }
    }

    const group = groupRef.current
    if (!group) return
    group.userData.keepVisible = paintingPhase !== 'closed'

    const camAspect = state.camera.aspect
    const inspectDist = camAspect > 1.85 ? 0.72 : camAspect < 0.78 ? 0.94 : 0.86
    const openScale = camAspect > 1.85 ? 0.68 : 1
    SCRATCH_FWD.set(0, 0, -1).applyQuaternion(state.camera.quaternion)
    SCRATCH_TARGET_POS.copy(state.camera.position).addScaledVector(SCRATCH_FWD, inspectDist)

    if (reducedMotion) {
      if (paintingPhase === 'closed') {
        animProgressRef.current = 0
        completedPhaseRef.current = null
        group.position.copy(restPos)
        group.quaternion.copy(restQuat)
      } else if (paintingPhase === 'open') {
        animProgressRef.current = 1
        completedPhaseRef.current = null
        group.position.copy(SCRATCH_TARGET_POS)
        group.quaternion.copy(state.camera.quaternion)
      } else if (paintingPhase === 'lifting') {
        animProgressRef.current = 1
        group.position.copy(SCRATCH_TARGET_POS)
        group.quaternion.copy(state.camera.quaternion)
        if (completedPhaseRef.current !== 'lifting') {
          completedPhaseRef.current = 'lifting'
          onPaintingLiftComplete?.()
        }
      } else if (paintingPhase === 'returning') {
        animProgressRef.current = 0
        group.position.copy(restPos)
        group.quaternion.copy(restQuat)
        if (completedPhaseRef.current !== 'returning') {
          completedPhaseRef.current = 'returning'
          onPaintingReturnComplete?.()
        }
      }
      group.scale.setScalar(1 + (openScale - 1) * animProgressRef.current)
      syncSurfaceExposure(animProgressRef.current)
      return
    }

    if (paintingPhase === 'closed') {
      animProgressRef.current = 0
      completedPhaseRef.current = null
      group.position.copy(restPos)
      group.quaternion.copy(restQuat)
      group.scale.setScalar(1)
      syncSurfaceExposure(0)
      return
    }

    if (paintingPhase === 'open') {
      animProgressRef.current = 1
      completedPhaseRef.current = null
      group.position.copy(SCRATCH_TARGET_POS)
      group.quaternion.copy(state.camera.quaternion)
      group.scale.setScalar(openScale)
      syncSurfaceExposure(1)
      return
    }

    let u = animProgressRef.current

    if (paintingPhase === 'lifting') {
      if (completedPhaseRef.current !== 'lifting') {
        u = Math.min(1, u + dt / LIFT_DURATION_SEC)
        animProgressRef.current = u
      }
    } else if (paintingPhase === 'returning') {
      if (completedPhaseRef.current !== 'returning') {
        u = Math.max(0, u - dt / RETURN_DURATION_SEC)
        animProgressRef.current = u
      }
    }

    const e = 1 - Math.pow(1 - u, 3)
    SCRATCH_POS.lerpVectors(restPos, SCRATCH_TARGET_POS, e)
    SCRATCH_POS.y += 0.045 * Math.sin(u * Math.PI)

    group.position.copy(SCRATCH_POS)
    group.quaternion.slerpQuaternions(restQuat, state.camera.quaternion, e)
    group.scale.setScalar(1 + (openScale - 1) * e)
    syncSurfaceExposure(e)

    if (paintingPhase === 'lifting' && u >= 1 && completedPhaseRef.current !== 'lifting') {
      completedPhaseRef.current = 'lifting'
      onPaintingLiftComplete?.()
    } else if (paintingPhase === 'returning' && u <= 0 && completedPhaseRef.current !== 'returning') {
      completedPhaseRef.current = 'returning'
      onPaintingReturnComplete?.()
    }
  })

  const handleClick = (e) => {
    e.stopPropagation()
    if (paintingPhase === 'closed' && canInspectObjects) {
      onOpenPainting?.()
    } else if (paintingPhase === 'open') {
      onClosePainting?.()
    }
  }

  const handlePointerOver = (e) => {
    if (e.pointerType === 'touch') return
    if (!canHit) return
    e.stopPropagation()
    hoveredRef.current = true
    syncHoverReport(true)
  }

  const handlePointerOut = (e) => {
    if (e.pointerType === 'touch') return
    e.stopPropagation()
    hoveredRef.current = false
    syncHoverReport(false)
  }

  return (
    <group
      ref={groupRef}
      name="WallPainting"
      position={WALL_PAINTING_REST_POS}
      rotation={WALL_PAINTING_REST_ROT}
    >
      {/* 1. Merged vertex-colored walnut frame, gold inner fillet & backing */}
      <mesh
        geometry={assets.frameMatGeo}
        material={assets.frameMat}
        castShadow={false}
        receiveShadow
        raycast={NO_RAYCAST}
      />

      {/* 1b. Cream aged-paper mat board with balanced backlit warmth on close inspection */}
      <mesh
        geometry={assets.matPaperGeo}
        material={assets.matPaperMat}
        castShadow={false}
        receiveShadow
        raycast={NO_RAYCAST}
      />

      {/* 2. Sumi-e portrait plane sized strictly to wall-painting.jpg aspect ratio */}
      <mesh
        geometry={assets.artGeo}
        material={assets.artMat}
        position={[0, 0, -0.005]}
        castShadow={false}
        receiveShadow
        raycast={NO_RAYCAST}
      />

      {/* 3. Zero-draw-call invisible hit-proxy */}
      <mesh
        name="WallPaintingHitProxy"
        geometry={assets.hitProxyGeo}
        material={assets.hitProxyMat}
        position={[0, 0, -0.005]}
        raycast={canHit ? THREE.Mesh.prototype.raycast : NO_RAYCAST}
        onClick={handleClick}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
      />

      {/* 4. Warm golden hover outline (visible only on hover at rest) */}
      <mesh
        ref={outlineFrameRef}
        geometry={assets.outlineFrameGeo}
        material={assets.outlineMat}
        position={[0, 0, -0.002]}
        visible={false}
        raycast={NO_RAYCAST}
      />
    </group>
  )
}

export default memo(WallPainting)
