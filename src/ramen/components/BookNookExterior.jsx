import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { NOOK_BOUNDS } from '../constants.js'

const NOREN_X = [-0.92, -0.46, 0.0, 0.46, 0.92]
const NOREN_W = 0.43
const NOREN_H = 0.40

const AWNING_RIB_COUNT = 25
const AWNING_PITCH = 0.105 // Rises toward z = -0.78 while keeping front z <= 0.28 at y >= 2.66

const SCRATCH_OBJ = new THREE.Object3D()
const SCRATCH_COLOR = new THREE.Color()
const SLEEVE_ALIGN_QUAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2)
const NO_RAYCAST = () => null

const SHELF_NORMAL_SCALE = new THREE.Vector2(0.42, 0.42)
const CABINET_NORMAL_SCALE = new THREE.Vector2(0.45, 0.45)
const CASING_WALL_NORMAL_SCALE = new THREE.Vector2(0.55, 0.55)
const CASING_ROOF_NORMAL_SCALE = new THREE.Vector2(0.5, 0.5)
const NOREN_SLEEVE_NORMAL_SCALE = new THREE.Vector2(0.45, 0.45)
const NOREN_PANEL_NORMAL_SCALE = new THREE.Vector2(0.55, 0.55)

const BRASS_BRACKETS = [
  // Nook outer casing front corner L-plates (below & above lightbox/pilasters)
  { pos: [-1.255, 0.04, 0.072], scale: [0.055, 0.065, 0.028], rot: [0, 0, 0], tint: '#c99b49' },
  { pos: [1.255, 0.04, 0.072], scale: [0.055, 0.065, 0.028], rot: [0, 0, 0], tint: '#c99b49' },
  { pos: [-1.255, 2.64, 0.072], scale: [0.055, 0.055, 0.028], rot: [0, 0, 0], tint: '#c99b49' },
  { pos: [1.255, 2.64, 0.072], scale: [0.055, 0.055, 0.028], rot: [0, 0, 0], tint: '#c99b49' },
  // Lightbox walnut bezel corner brass guards
  { pos: [-1.228, 2.603, 0.122], scale: [0.046, 0.038, 0.016], rot: [0, 0, 0], tint: '#d8ae5c' },
  { pos: [1.228, 2.603, 0.122], scale: [0.046, 0.038, 0.016], rot: [0, 0, 0], tint: '#d8ae5c' },
  { pos: [-1.228, 2.078, 0.122], scale: [0.046, 0.038, 0.016], rot: [0, 0, 0], tint: '#d8ae5c' },
  { pos: [1.228, 2.078, 0.122], scale: [0.046, 0.038, 0.016], rot: [0, 0, 0], tint: '#d8ae5c' },
  // Outer bookshelf plank front edge corner plates (y = -0.07, z = 1.27; y = 3.64, z = 1.25)
  { pos: [-8.46, -0.07, 1.272], scale: [0.09, 0.135, 0.022], rot: [0, 0, 0], tint: '#b5883c' },
  { pos: [8.46, -0.07, 1.272], scale: [0.09, 0.135, 0.022], rot: [0, 0, 0], tint: '#b5883c' },
  { pos: [-8.46, 3.64, 1.252], scale: [0.09, 0.155, 0.022], rot: [0, 0, 0], tint: '#b5883c' },
  { pos: [8.46, 3.64, 1.252], scale: [0.09, 0.155, 0.022], rot: [0, 0, 0], tint: '#b5883c' },
  // Center shelf-edge brass inlay strips flanking the Book Nook entrance threshold
  { pos: [-1.29, -0.07, 1.272], scale: [0.06, 0.132, 0.014], rot: [0, 0, 0], tint: '#c59544' },
  { pos: [1.29, -0.07, 1.272], scale: [0.06, 0.132, 0.014], rot: [0, 0, 0], tint: '#c59544' },
  { pos: [-1.29, 3.64, 1.252], scale: [0.06, 0.152, 0.014], rot: [0, 0, 0], tint: '#c59544' },
  { pos: [1.29, 3.64, 1.252], scale: [0.06, 0.152, 0.014], rot: [0, 0, 0], tint: '#c59544' },
]

const DOWEL_X = [-7.2, -6.0, -4.8, -3.6, -2.4, -1.2, 0.0, 1.2, 2.4, 3.6, 4.8, 6.0, 7.2]
const PILASTER_PEG_Y = [0.28, 0.72, 1.16, 1.60, 2.04, 2.44]

function mergeBoxParts(parts) {
  const mat4 = new THREE.Matrix4()
  const quat = new THREE.Quaternion()
  const euler = new THREE.Euler()
  const posVec = new THREE.Vector3()
  const scaleVec = new THREE.Vector3(1, 1, 1)
  const color = new THREE.Color()
  const useColor = parts.some((p) => Boolean(p.color))
  const geos = []

  for (let i = 0; i < parts.length; i += 1) {
    const p = parts[i]
    const g = new THREE.BoxGeometry(p.size[0], p.size[1], p.size[2])
    posVec.set(p.pos[0], p.pos[1], p.pos[2])
    if (p.rot) {
      euler.set(p.rot[0], p.rot[1], p.rot[2])
      quat.setFromEuler(euler)
    } else {
      quat.identity()
    }
    mat4.compose(posVec, quat, scaleVec)
    g.applyMatrix4(mat4)

    if (p.uvScale && g.attributes.uv) {
      const uvAttr = g.attributes.uv
      for (let v = 0; v < uvAttr.count; v += 1) {
        uvAttr.setXY(v, uvAttr.getX(v) * p.uvScale[0], uvAttr.getY(v) * p.uvScale[1])
      }
      uvAttr.needsUpdate = true
    }

    if (useColor) {
      color.set(p.color || '#ffffff')
      const count = g.attributes.position.count
      const colors = new Float32Array(count * 3)
      for (let v = 0; v < count; v += 1) {
        const base = v * 3
        colors[base] = color.r
        colors[base + 1] = color.g
        colors[base + 2] = color.b
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    }

    geos.push(g)
  }

  const merged = mergeGeometries(geos, false)
  for (let i = 0; i < geos.length; i += 1) {
    geos[i].dispose()
  }
  return merged
}

function mergeTransformedGeos(parts) {
  const mat4 = new THREE.Matrix4()
  const quat = new THREE.Quaternion()
  const euler = new THREE.Euler()
  const posVec = new THREE.Vector3()
  const scaleVec = new THREE.Vector3(1, 1, 1)
  const color = new THREE.Color()
  const useColor = parts.some((p) => Boolean(p.color))
  const allIndexed = parts.every((p) => p.geo.index !== null)
  const geos = []

  for (let i = 0; i < parts.length; i += 1) {
    const p = parts[i]
    const g = allIndexed ? p.geo : p.geo.toNonIndexed()
    if (!allIndexed && p.geo.index) p.geo.dispose()
    posVec.set(p.pos[0], p.pos[1], p.pos[2])
    if (p.rot) {
      euler.set(p.rot[0], p.rot[1], p.rot[2])
      quat.setFromEuler(euler)
    } else {
      quat.identity()
    }
    scaleVec.set(p.scale?.[0] ?? 1, p.scale?.[1] ?? 1, p.scale?.[2] ?? 1)
    mat4.compose(posVec, quat, scaleVec)
    g.applyMatrix4(mat4)
    if (useColor) {
      color.set(p.color || '#ffffff')
      const count = g.attributes.position.count
      const colors = new Float32Array(count * 3)
      for (let v = 0; v < count; v += 1) {
        const base = v * 3
        colors[base] = color.r
        colors[base + 1] = color.g
        colors[base + 2] = color.b
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    }
    geos.push(g)
  }

  const merged = mergeGeometries(geos, false)
  for (let i = 0; i < geos.length; i += 1) {
    geos[i].dispose()
  }
  return merged
}

const SCRATCH_PANEL_QUAT = new THREE.Quaternion()
const SCRATCH_PANEL_EULER = new THREE.Euler()
const SCRATCH_PANEL_OFFSET = new THREE.Vector3()

function BookNookExterior({ textures, reducedMotion = false, exteriorActiveRef }) {
  const rootRef = useRef(null)
  const norenGroupRef = useRef(null)
  const norenPanelsRef = useRef(null)
  const norenSleevesRef = useRef(null)
  const norenAnglesRef = useRef(NOREN_X.map(() => ({ rx: 0, rz: 0 })))

  const instancedAssets = useMemo(() => {
    const lampPos = [-0.38, 3.44, 0.92]
    const exteriorMetalParts = [
      { geo: new THREE.CylinderGeometry(0.042, 0.048, 0.022, 16), pos: [lampPos[0], lampPos[1] + 0.11, lampPos[2]], color: '#2d2119' },
      { geo: new THREE.CylinderGeometry(0.011, 0.011, 0.095, 10), pos: [lampPos[0], lampPos[1] + 0.062, lampPos[2]], color: '#2d2119' },
      { geo: new THREE.ConeGeometry(0.115, 0.10, 20, 1, true), pos: lampPos, rot: [0.14, 0, -0.10], color: '#2d2119' },
      ...BRASS_BRACKETS.map((b) => ({
        geo: new THREE.BoxGeometry(b.scale[0], b.scale[1], b.scale[2]),
        pos: b.pos,
        rot: b.rot,
        color: b.tint,
      })),
    ]
    const exteriorMetalGeo = mergeTransformedGeos(exteriorMetalParts)
    const exteriorMetalMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.40,
      metalness: 0.75,
      side: THREE.DoubleSide,
    })

    const lampBulbGeo = new THREE.SphereGeometry(0.044, 14, 12)
    const lampBulbMat = new THREE.MeshStandardMaterial({
      color: '#fff4dc',
      emissive: '#ffd285',
      emissiveIntensity: 2.35,
      roughness: 0.18,
      toneMapped: false,
    })

    const shelfPlanksGeo = mergeBoxParts([
      { pos: [0, -0.07, 0.21], size: [17.0, 0.14, 2.12], uvScale: [14, 2] },
      { pos: [0, 3.64, -2.35], size: [17.0, 0.16, 7.2], uvScale: [14, 6] },
    ])
    const cedarBodiesAndCasingGeo = mergeBoxParts([
      { pos: [0, -1.67, -0.35], size: [18.0, 3.06, 0.9], color: '#4b3223' },
      { pos: [0, 5.26, -0.35], size: [18.0, 3.08, 0.9], color: '#462f21' },
      { pos: [-1.25, 1.34, -2.895], size: [0.06, 2.68, 5.89], color: '#a97553' },
      { pos: [1.25, 1.34, -2.895], size: [0.06, 2.68, 5.89], color: '#a97553' },
      { pos: [0, 2.63, -2.895], size: [2.44, 0.1, 5.89], color: '#936243' },
    ])

    const backdropParts = [
      { geo: new THREE.BoxGeometry(7.72, 2.68, 0.04), pos: [-5.14, 1.34, -0.8], color: '#211915' },
      { geo: new THREE.BoxGeometry(7.72, 2.68, 0.04), pos: [5.14, 1.34, -0.8], color: '#211915' },
      { geo: new THREE.BoxGeometry(18.0, 0.88, 0.04), pos: [0, 3.12, -0.8], color: '#211915' },
      { geo: new THREE.BoxGeometry(18.0, 0.06, 0.3), pos: [0, -0.17, 0.25], color: '#362318' },
      { geo: new THREE.BoxGeometry(18.0, 0.08, 0.3), pos: [0, 3.76, 0.25], color: '#3b2619' },
      { geo: new THREE.BoxGeometry(2.56, 2.68, 0.04), pos: [0, 1.34, -5.84], color: '#3b2316' },
    ]
    for (let i = 0; i < DOWEL_X.length; i += 1) {
      const x = DOWEL_X[i]
      backdropParts.push(
        { geo: new THREE.CylinderGeometry(0.012, 0.012, 0.015, 8), pos: [x, -0.07, 1.272], rot: [Math.PI / 2, 0, 0], color: i % 2 === 0 ? '#785032' : '#6a4429' },
        { geo: new THREE.CylinderGeometry(0.012, 0.012, 0.015, 8), pos: [x, 3.64, 1.252], rot: [Math.PI / 2, 0, 0], color: i % 2 === 0 ? '#70492c' : '#5e3c23' }
      )
    }
    for (let p = 0; p < PILASTER_PEG_Y.length; p += 1) {
      const y = PILASTER_PEG_Y[p]
      backdropParts.push(
        { geo: new THREE.CylinderGeometry(0.0088, 0.0088, 0.014, 8), pos: [-1.26, y, 0.072], rot: [Math.PI / 2, 0, 0], color: '#3d2315' },
        { geo: new THREE.CylinderGeometry(0.0088, 0.0088, 0.014, 8), pos: [1.26, y, 0.072], rot: [Math.PI / 2, 0, 0], color: '#3d2315' }
      )
    }
    const bookcaseBackdropAndTrimGeo = mergeTransformedGeos(backdropParts)

    const walnutTrimParts = [
      // Pitched Entrance Awning Eave Base Plate merged into trim
      { geo: new THREE.BoxGeometry(2.56, 0.016, 1.05), pos: [0, 2.728, -0.26], rot: [AWNING_PITCH, 0, 0], color: '#352b27' },
      // Front vertical casing trim pilasters
      { geo: new THREE.BoxGeometry(0.04, 2.68, 0.03), pos: [-1.26, 1.34, 0.055], color: '#593522' },
      { geo: new THREE.BoxGeometry(0.04, 2.68, 0.03), pos: [1.26, 1.34, 0.055], color: '#593522' },
      // Lintel beam above noren & threshold sill
      { geo: new THREE.BoxGeometry(2.44, 0.02, 0.06), pos: [0, 2.05, 0.03], color: '#4e2e1d' },
      { geo: new THREE.BoxGeometry(2.44, 0.014, 0.05), pos: [0, 0.007, 0.04], color: '#3e2416' },
      // Lightbox back housing & walnut bezel frame
      { geo: new THREE.BoxGeometry(2.41, 0.49, 0.105), pos: [0, 2.34, 0.0525], color: '#3d2215' },
      { geo: new THREE.BoxGeometry(2.48, 0.035, 0.12), pos: [0, 2.6025, 0.06], color: '#59321e' },
      { geo: new THREE.BoxGeometry(2.48, 0.035, 0.12), pos: [0, 2.0775, 0.06], color: '#59321e' },
      { geo: new THREE.BoxGeometry(0.035, 0.49, 0.12), pos: [-1.2225, 2.34, 0.06], color: '#59321e' },
      { geo: new THREE.BoxGeometry(0.035, 0.49, 0.12), pos: [1.2225, 2.34, 0.06], color: '#59321e' },
      // Dark mounting brackets at noren rod ends + bamboo hanging rod
      { geo: new THREE.BoxGeometry(0.024, 0.036, 0.036), pos: [-1.19, 2.035, NOOK_BOUNDS.norenZ], color: '#271a14' },
      { geo: new THREE.BoxGeometry(0.024, 0.036, 0.036), pos: [1.19, 2.035, NOOK_BOUNDS.norenZ], color: '#271a14' },
      { geo: new THREE.CylinderGeometry(0.016, 0.016, 2.38, 12), pos: [0, NOOK_BOUNDS.norenRodY, NOOK_BOUNDS.norenZ], rot: [0, 0, Math.PI / 2], color: '#b48952' },
    ]
    const spanX = 2.48
    for (let i = 0; i < AWNING_RIB_COUNT; i += 1) {
      const frac = i / (AWNING_RIB_COUNT - 1)
      const x = -spanX / 2 + frac * spanX
      const ribG = new THREE.CylinderGeometry(0.014, 0.014, 1.04, 8)
      ribG.rotateX(Math.PI / 2)
      const shade = 0.22 + ((i * 7) % 5) * 0.015
      SCRATCH_COLOR.setRGB(shade * 1.08, shade * 0.96, shade * 0.90)
      walnutTrimParts.push({
        geo: ribG,
        pos: [x, 2.742, -0.26],
        rot: [AWNING_PITCH, 0, 0],
        scale: [1, 0.85, 1],
        color: `#${SCRATCH_COLOR.getHexString()}`,
      })
    }
    const walnutTrimGeo = mergeTransformedGeos(walnutTrimParts)

    const norenSleeveGeo = new THREE.CylinderGeometry(0.02, 0.02, NOREN_W - 0.006, 12)

    const exteriorHaloGeo = mergeTransformedGeos([
      {
        geo: new THREE.PlaneGeometry(3.12, 1.12),
        pos: [0, 2.34, 0.126],
        color: '#d95826',
      },
      {
        geo: new THREE.PlaneGeometry(2.55, 1.25),
        pos: [0, 0.006, 0.42],
        rot: [-Math.PI / 2, 0, 0],
        color: '#ff9c42',
      },
    ])

    // 5 swaying Noren panels batched into 1 InstancedMesh sampling textures.norenAtlas
    const norenPanelGeo = new THREE.PlaneGeometry(NOREN_W, NOREN_H)
    const uvRects = new Float32Array(NOREN_X.length * 4)
    const padU = 4 / 1280
    const padV = 4 / 384
    const slotU = 256 / 1280
    for (let i = 0; i < NOREN_X.length; i += 1) {
      const base = i * 4
      uvRects[base] = i * slotU + padU
      uvRects[base + 1] = padV
      uvRects[base + 2] = slotU - padU * 2
      uvRects[base + 3] = 1 - padV * 2
    }
    norenPanelGeo.setAttribute('instanceUvRect', new THREE.InstancedBufferAttribute(uvRects, 4))

    return {
      exteriorMetalGeo,
      exteriorMetalMat,
      lampBulbGeo,
      lampBulbMat,
      shelfPlanksGeo,
      cedarBodiesAndCasingGeo,
      bookcaseBackdropAndTrimGeo,
      walnutTrimGeo,
      norenSleeveGeo,
      norenPanelGeo,
      exteriorHaloGeo,
    }
  }, [])

  const norenPanelMat = useMemo(() => {
    const norenHasRough = Boolean(textures?.norenRoughness)
    const norenAtlasTex = textures?.norenAtlas || null
    const mat = new THREE.MeshStandardMaterial({
      map: norenAtlasTex || textures?.norenPanels?.[0] || null,
      emissiveMap: norenAtlasTex,
      emissive: norenAtlasTex ? '#7d1f0d' : '#000000',
      emissiveIntensity: norenAtlasTex ? 0.24 : 0,
      normalMap: textures?.norenNormal || null,
      normalScale: NOREN_PANEL_NORMAL_SCALE,
      roughnessMap: textures?.norenRoughness || null,
      roughness: norenHasRough ? 1.0 : 0.88,
      metalness: 0.02,
      side: THREE.DoubleSide,
    })
    mat.customProgramCacheKey = () => 'noren-atlas-instanced-v2'
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <uv_pars_vertex>',
          'attribute vec4 instanceUvRect;\n#include <uv_pars_vertex>'
        )
        .replace(
          '#include <uv_vertex>',
          '#include <uv_vertex>\n#ifdef USE_MAP\n  vMapUv = instanceUvRect.xy + vMapUv * instanceUvRect.zw;\n#endif\n#ifdef USE_EMISSIVEMAP\n  vEmissiveMapUv = instanceUvRect.xy + vEmissiveMapUv * instanceUvRect.zw;\n#endif'
        )
    }
    return mat
  }, [textures])

  useEffect(() => {
    return () => {
      norenPanelMat.dispose()
    }
  }, [norenPanelMat])

  useEffect(() => {
    return () => {
      instancedAssets.exteriorMetalGeo.dispose()
      instancedAssets.exteriorMetalMat.dispose()
      instancedAssets.lampBulbGeo.dispose()
      instancedAssets.lampBulbMat.dispose()
      instancedAssets.shelfPlanksGeo.dispose()
      instancedAssets.cedarBodiesAndCasingGeo.dispose()
      instancedAssets.bookcaseBackdropAndTrimGeo.dispose()
      instancedAssets.walnutTrimGeo.dispose()
      instancedAssets.norenSleeveGeo.dispose()
      instancedAssets.norenPanelGeo.dispose()
      instancedAssets.exteriorHaloGeo.dispose()
    }
  }, [instancedAssets])

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    root.traverse((obj) => {
      obj.updateMatrix()
      obj.matrixAutoUpdate = false
    })
  }, [])

  // Populate initial instanced noren rod sleeves & hanging panels
  useEffect(() => {
    const sleeves = norenSleevesRef.current
    const panels = norenPanelsRef.current
    for (let i = 0; i < NOREN_X.length; i += 1) {
      if (sleeves) {
        SCRATCH_OBJ.position.set(NOREN_X[i], NOOK_BOUNDS.norenRodY, NOOK_BOUNDS.norenZ)
        SCRATCH_OBJ.quaternion.copy(SLEEVE_ALIGN_QUAT)
        SCRATCH_OBJ.scale.set(1, 1, 1)
        SCRATCH_OBJ.updateMatrix()
        sleeves.setMatrixAt(i, SCRATCH_OBJ.matrix)
      }
      if (panels) {
        SCRATCH_OBJ.position.set(NOREN_X[i], NOOK_BOUNDS.norenRodY - NOREN_H / 2, NOOK_BOUNDS.norenZ)
        SCRATCH_OBJ.quaternion.identity()
        SCRATCH_OBJ.scale.set(1, 1, 1)
        SCRATCH_OBJ.updateMatrix()
        panels.setMatrixAt(i, SCRATCH_OBJ.matrix)
      }
    }
    if (sleeves) sleeves.instanceMatrix.needsUpdate = true
    if (panels) panels.instanceMatrix.needsUpdate = true
  }, [])

  useFrame((state, delta) => {
    if (exteriorActiveRef && !exteriorActiveRef.current) return
    if (norenGroupRef.current && !norenGroupRef.current.visible) return

    const dt = Math.min(delta, 0.05)
    const elapsed = state.clock.elapsedTime
    const damp = 1 - Math.exp(-7.0 * dt)

    const camZ = state.camera.position.z
    const camX = state.camera.position.x
    const distZ = Math.abs(camZ - NOOK_BOUNDS.norenZ)
    const nearDoor = distZ < 1.15 && Math.abs(camX) < 1.45
    const proximity = nearDoor ? Math.pow(1 - distZ / 1.15, 1.35) : 0

    const sleeves = norenSleevesRef.current
    const panels = norenPanelsRef.current
    const angles = norenAnglesRef.current
    let dirty = false

    for (let i = 0; i < NOREN_X.length; i += 1) {
      const st = angles[i]
      if (reducedMotion) {
        if (Math.abs(st.rx) < 1e-5 && Math.abs(st.rz) < 1e-5) {
          if (st.rx !== 0 || st.rz !== 0) {
            st.rx = 0
            st.rz = 0
            dirty = true
          }
        } else {
          st.rx += (0 - st.rx) * damp
          st.rz += (0 - st.rz) * damp
          dirty = true
        }
      } else {
        const sway =
          Math.sin(elapsed * 1.45 + i * 0.72) * 0.032 +
          Math.cos(elapsed * 0.88 + i * 1.15) * 0.014
        const targetX = sway + proximity * 0.55
        const targetZ = (i - 2) * 0.048 * proximity + Math.sin(elapsed * 0.95 + i * 0.9) * 0.008

        st.rx += (targetX - st.rx) * damp
        st.rz += (targetZ - st.rz) * damp
        dirty = true
      }

      if (dirty) {
        SCRATCH_PANEL_EULER.set(st.rx, 0, st.rz, 'XYZ')
        SCRATCH_PANEL_QUAT.setFromEuler(SCRATCH_PANEL_EULER)

        if (sleeves) {
          SCRATCH_OBJ.position.set(NOREN_X[i], NOOK_BOUNDS.norenRodY, NOOK_BOUNDS.norenZ)
          SCRATCH_OBJ.quaternion.copy(SCRATCH_PANEL_QUAT).multiply(SLEEVE_ALIGN_QUAT)
          SCRATCH_OBJ.scale.set(1, 1, 1)
          SCRATCH_OBJ.updateMatrix()
          sleeves.setMatrixAt(i, SCRATCH_OBJ.matrix)
        }
        if (panels) {
          SCRATCH_PANEL_OFFSET.set(0, -NOREN_H / 2, 0).applyQuaternion(SCRATCH_PANEL_QUAT)
          SCRATCH_OBJ.position.set(
            NOREN_X[i] + SCRATCH_PANEL_OFFSET.x,
            NOOK_BOUNDS.norenRodY + SCRATCH_PANEL_OFFSET.y,
            NOOK_BOUNDS.norenZ + SCRATCH_PANEL_OFFSET.z
          )
          SCRATCH_OBJ.quaternion.copy(SCRATCH_PANEL_QUAT)
          SCRATCH_OBJ.scale.set(1, 1, 1)
          SCRATCH_OBJ.updateMatrix()
          panels.setMatrixAt(i, SCRATCH_OBJ.matrix)
        }
      }
    }

    if (dirty) {
      if (sleeves) sleeves.instanceMatrix.needsUpdate = true
      if (panels) panels.instanceMatrix.needsUpdate = true
    }
  })

  const cedarHasRoughness = Boolean(textures?.cedarWood?.roughnessMap)
  const norenHasRoughness = Boolean(textures?.norenRoughness)

  return (
    <group ref={rootRef} name="BookNookExterior">
      {/* Cullable Sub-Zone 1: Main Bookshelf Facade, Merged Planks, Lamp & Merged Cedar Bodies */}
      <group name="BookNook_ShelfFacade">
        {/* Merged Bottom & Top Shelf Planks (2 -> 1 draw) */}
        <mesh geometry={instancedAssets.shelfPlanksGeo} receiveShadow>
          <meshStandardMaterial
            map={textures?.shelfWood?.map || null}
            normalMap={textures?.shelfWood?.normalMap || null}
            normalScale={SHELF_NORMAL_SCALE}
            color="#6d523c"
            roughness={0.85}
            metalness={0.02}
            envMapIntensity={0.12}
          />
        </mesh>

        {/* Merged Overhead Bookshelf Lamp Hardware & Brass Corner Brackets (2 -> 1 draw) */}
        <mesh geometry={instancedAssets.exteriorMetalGeo} material={instancedAssets.exteriorMetalMat} />
        <mesh position={[-0.38, 3.416, 0.92]} geometry={instancedAssets.lampBulbGeo} material={instancedAssets.lampBulbMat} />

        {/* Merged Rear Shelf Anti-Void Backdrop, Dark Bookcase Trim & Joinery Dowels (3 -> 1 draw) */}
        <mesh geometry={instancedAssets.bookcaseBackdropAndTrimGeo} receiveShadow>
          <meshStandardMaterial color="#ffffff" vertexColors roughness={0.84} metalness={0.03} />
        </mesh>

        {/* Merged Bookcase Cabinet Bodies & Cedar Outer Casing */}
        <mesh geometry={instancedAssets.cedarBodiesAndCasingGeo} receiveShadow>
          <meshStandardMaterial
            map={textures?.cedarWood?.map || null}
            normalMap={textures?.cedarWood?.normalMap || null}
            normalScale={CASING_WALL_NORMAL_SCALE}
            roughnessMap={textures?.cedarWood?.roughnessMap || null}
            color="#ffffff"
            vertexColors
            roughness={cedarHasRoughness ? 1.0 : 0.74}
            metalness={0.03}
          />
        </mesh>
      </group>

      {/* Cullable Sub-Zone 3: Front Awning, Walnut Trim, Noren Rod & Lightbox Sign */}
      <group name="BookNook_LightboxAndAwning">
        {/* Merged Awning Eave + Corrugated Ribs + Walnut Trims + Lightbox Housing + Noren Rod (3 -> 1 draw) */}
        <mesh geometry={instancedAssets.walnutTrimGeo} receiveShadow>
          <meshStandardMaterial color="#ffffff" vertexColors roughness={0.56} metalness={0.14} />
        </mesh>

        {/* Lightbox Sign: "シロガネ ラーメン" / "SHIROGANE RAMEN" */}
        <group name="LightboxSign">
          {/* Backlit acrylic face calibrated for warm emerald-gold glow without white clipping */}
          <mesh position={[0, 2.34, 0.115]}>
            <planeGeometry args={[2.41, 0.49]} />
            <meshStandardMaterial
              map={textures?.signLightbox?.map || null}
              emissiveMap={textures?.signLightbox?.emissiveMap || null}
              emissive="#ffe2cf"
              emissiveIntensity={1.75}
              roughness={0.24}
              metalness={0.02}
              toneMapped={false}
            />
          </mesh>

          {/* Bottom white LED hotspot strip */}
          <mesh position={[0, 2.085, 0.118]}>
            <boxGeometry args={[2.38, 0.018, 0.004]} />
            <meshStandardMaterial
              color="#fff6ea"
              emissive="#ffebd2"
              emissiveIntensity={2.2}
              roughness={0.2}
              toneMapped={false}
            />
          </mesh>

          {/* Merged additive radial glow halos (lightbox glow + doorway threshold floor spill) */}
          <mesh geometry={instancedAssets.exteriorHaloGeo} renderOrder={1} raycast={NO_RAYCAST}>
            <meshBasicMaterial
              map={textures?.glowHalo || null}
              color="#ffffff"
              vertexColors
              transparent
              opacity={0.20}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        </group>
      </group>

      {/* Instanced Sleeves (5 -> 1) & 5 Swaying Red Cloth Noren Panels Batched into 1 InstancedMesh ("ラ ー メ ン 店") */}
      <group ref={norenGroupRef} name="NorenAssembly">
        <instancedMesh
          ref={norenSleevesRef}
          name="NorenRodSleeves"
          args={[instancedAssets.norenSleeveGeo, undefined, NOREN_X.length]}
          frustumCulled={false}
        >
          <meshStandardMaterial
            color="#a62217"
            normalMap={textures?.norenNormal || null}
            normalScale={NOREN_SLEEVE_NORMAL_SCALE}
            roughnessMap={textures?.norenRoughness || null}
            roughness={norenHasRoughness ? 1.0 : 0.88}
            metalness={0.01}
          />
        </instancedMesh>

        <instancedMesh
          ref={norenPanelsRef}
          name="NorenClothPanels"
          args={[instancedAssets.norenPanelGeo, norenPanelMat, NOREN_X.length]}
          frustumCulled={false}
          receiveShadow
        />
      </group>
    </group>
  )
}

export default memo(BookNookExterior)
