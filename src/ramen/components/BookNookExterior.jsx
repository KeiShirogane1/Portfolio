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

    if (p.color) {
      color.set(p.color)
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
  const geos = []

  for (let i = 0; i < parts.length; i += 1) {
    const p = parts[i]
    const g = p.geo
    posVec.set(p.pos[0], p.pos[1], p.pos[2])
    if (p.rot) {
      euler.set(p.rot[0], p.rot[1], p.rot[2])
      quat.setFromEuler(euler)
    } else {
      quat.identity()
    }
    mat4.compose(posVec, quat, scaleVec)
    g.applyMatrix4(mat4)
    geos.push(g)
  }

  const merged = mergeGeometries(geos, false)
  for (let i = 0; i < geos.length; i += 1) {
    geos[i].dispose()
  }
  return merged
}

function BookNookExterior({ textures, reducedMotion = false, exteriorActiveRef }) {
  const rootRef = useRef(null)
  const norenGroupRef = useRef(null)
  const norenRefs = useRef([])
  const awningRef = useRef(null)
  const bracketRef = useRef(null)
  const dowelRef = useRef(null)

  const instancedAssets = useMemo(() => {
    const awningGeo = new THREE.CylinderGeometry(0.014, 0.014, 1.04, 10)
    awningGeo.rotateX(Math.PI / 2)
    const awningMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.62,
      metalness: 0.42,
    })

    const bracketGeo = new THREE.BoxGeometry(1, 1, 1)
    const bracketMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.36,
      metalness: 0.78,
    })

    const dowelGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.022, 10)
    dowelGeo.rotateX(Math.PI / 2)
    const dowelMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.68,
      metalness: 0.05,
    })

    const lampHardwareGeo = mergeTransformedGeos([
      { geo: new THREE.CylinderGeometry(0.042, 0.048, 0.022, 16), pos: [0, 0.11, 0] },
      { geo: new THREE.CylinderGeometry(0.011, 0.011, 0.095, 10), pos: [0, 0.062, 0] },
      { geo: new THREE.ConeGeometry(0.115, 0.10, 20, 1, true), pos: [0, 0, 0], rot: [0.14, 0, -0.10] },
    ])
    const lampBulbGeo = new THREE.SphereGeometry(0.032, 14, 12)
    const lampHardwareMat = new THREE.MeshStandardMaterial({
      color: '#2d2119',
      roughness: 0.42,
      metalness: 0.72,
      side: THREE.DoubleSide,
    })
    const lampInnerMat = new THREE.MeshStandardMaterial({
      color: '#ffe2ad',
      emissive: '#ffb85c',
      emissiveIntensity: 0.9,
      roughness: 0.3,
      metalness: 0.1,
      toneMapped: true,
    })
    const lampBulbMat = new THREE.MeshStandardMaterial({
      color: '#fff4dc',
      emissive: '#ffd285',
      emissiveIntensity: 2.5,
      roughness: 0.18,
      toneMapped: false,
    })

    const shelfBottomPlankGeo = new THREE.BoxGeometry(17.0, 0.14, 2.12)
    const shelfTopOverhangGeo = new THREE.BoxGeometry(17.0, 0.16, 7.2)
    const antiVoidBackdropGeo = mergeBoxParts([
      { pos: [-5.14, 1.34, -0.8], size: [7.72, 2.68, 0.04] },
      { pos: [5.14, 1.34, -0.8], size: [7.72, 2.68, 0.04] },
      { pos: [0, 3.12, -0.8], size: [18.0, 0.88, 0.04] },
    ])
    const bookcaseBodiesGeo = mergeBoxParts([
      { pos: [0, -1.67, -0.35], size: [18.0, 3.06, 0.9], color: '#4b3223' },
      { pos: [0, 5.26, -0.35], size: [18.0, 3.08, 0.9], color: '#462f21' },
    ])
    const darkBookcaseTrimGeo = mergeBoxParts([
      { pos: [0, -0.17, 0.25], size: [18.0, 0.06, 0.3], color: '#362318' },
      { pos: [0, 3.76, 0.25], size: [18.0, 0.08, 0.3], color: '#3b2619' },
      { pos: [0, 1.34, -5.84], size: [2.56, 2.68, 0.04], color: '#3b2316' },
    ])
    const casingShellGeo = mergeBoxParts([
      { pos: [-1.25, 1.34, -2.895], size: [0.06, 2.68, 5.89], color: '#a97553' },
      { pos: [1.25, 1.34, -2.895], size: [0.06, 2.68, 5.89], color: '#a97553' },
      { pos: [0, 2.63, -2.895], size: [2.44, 0.1, 5.89], color: '#936243' },
    ])
    const walnutTrimGeo = mergeBoxParts([
      // Front vertical casing trim pilasters
      { pos: [-1.26, 1.34, 0.055], size: [0.04, 2.68, 0.03], color: '#593522' },
      { pos: [1.26, 1.34, 0.055], size: [0.04, 2.68, 0.03], color: '#593522' },
      // Lintel beam above noren & threshold sill
      { pos: [0, 2.05, 0.03], size: [2.44, 0.02, 0.06], color: '#4e2e1d' },
      { pos: [0, 0.007, 0.04], size: [2.44, 0.014, 0.05], color: '#3e2416' },
      // Lightbox back housing & walnut bezel frame
      { pos: [0, 2.34, 0.0525], size: [2.41, 0.49, 0.105], color: '#3d2215' },
      { pos: [0, 2.6025, 0.06], size: [2.48, 0.035, 0.12], color: '#59321e' },
      { pos: [0, 2.0775, 0.06], size: [2.48, 0.035, 0.12], color: '#59321e' },
      { pos: [-1.2225, 2.34, 0.06], size: [0.035, 0.49, 0.12], color: '#59321e' },
      { pos: [1.2225, 2.34, 0.06], size: [0.035, 0.49, 0.12], color: '#59321e' },
      // Dark mounting brackets at noren rod ends
      { pos: [-1.19, 2.035, NOOK_BOUNDS.norenZ], size: [0.024, 0.036, 0.036], color: '#271a14' },
      { pos: [1.19, 2.035, NOOK_BOUNDS.norenZ], size: [0.024, 0.036, 0.036], color: '#271a14' },
    ])

    return {
      awningGeo,
      awningMat,
      bracketGeo,
      bracketMat,
      dowelGeo,
      dowelMat,
      lampHardwareGeo,
      lampBulbGeo,
      lampHardwareMat,
      lampInnerMat,
      lampBulbMat,
      shelfBottomPlankGeo,
      shelfTopOverhangGeo,
      antiVoidBackdropGeo,
      bookcaseBodiesGeo,
      darkBookcaseTrimGeo,
      casingShellGeo,
      walnutTrimGeo,
    }
  }, [])

  useEffect(() => {
    return () => {
      instancedAssets.awningGeo.dispose()
      instancedAssets.awningMat.dispose()
      instancedAssets.bracketGeo.dispose()
      instancedAssets.bracketMat.dispose()
      instancedAssets.dowelGeo.dispose()
      instancedAssets.dowelMat.dispose()
      instancedAssets.lampHardwareGeo.dispose()
      instancedAssets.lampBulbGeo.dispose()
      instancedAssets.lampHardwareMat.dispose()
      instancedAssets.lampInnerMat.dispose()
      instancedAssets.lampBulbMat.dispose()
      instancedAssets.shelfBottomPlankGeo.dispose()
      instancedAssets.shelfTopOverhangGeo.dispose()
      instancedAssets.antiVoidBackdropGeo.dispose()
      instancedAssets.bookcaseBodiesGeo.dispose()
      instancedAssets.darkBookcaseTrimGeo.dispose()
      instancedAssets.casingShellGeo.dispose()
      instancedAssets.walnutTrimGeo.dispose()
    }
  }, [instancedAssets])

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    const pivotSet = new Set(norenRefs.current.filter(Boolean))
    root.traverse((obj) => {
      if (pivotSet.has(obj)) return
      obj.updateMatrix()
      obj.matrixAutoUpdate = false
    })
  }, [])

  // Populate corrugated entrance awning ribs (y >= 2.66 at z <= 0.28, rising toward z = -0.78)
  useEffect(() => {
    const mesh = awningRef.current
    if (!mesh) return

    const spanX = 2.48
    for (let i = 0; i < AWNING_RIB_COUNT; i += 1) {
      const frac = i / (AWNING_RIB_COUNT - 1)
      const x = -spanX / 2 + frac * spanX
      SCRATCH_OBJ.position.set(x, 2.742, -0.26)
      SCRATCH_OBJ.rotation.set(AWNING_PITCH, 0, 0)
      SCRATCH_OBJ.scale.set(1, 0.85, 1)
      SCRATCH_OBJ.updateMatrix()
      mesh.setMatrixAt(i, SCRATCH_OBJ.matrix)

      const shade = 0.22 + ((i * 7) % 5) * 0.015
      SCRATCH_COLOR.setRGB(shade * 1.08, shade * 0.96, shade * 0.90)
      mesh.setColorAt(i, SCRATCH_COLOR)
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [])

  // Populate brass corner brackets
  useEffect(() => {
    const mesh = bracketRef.current
    if (!mesh) return

    for (let i = 0; i < BRASS_BRACKETS.length; i += 1) {
      const item = BRASS_BRACKETS[i]
      SCRATCH_OBJ.position.set(item.pos[0], item.pos[1], item.pos[2])
      SCRATCH_OBJ.rotation.set(item.rot[0], item.rot[1], item.rot[2])
      SCRATCH_OBJ.scale.set(item.scale[0], item.scale[1], item.scale[2])
      SCRATCH_OBJ.updateMatrix()
      mesh.setMatrixAt(i, SCRATCH_OBJ.matrix)

      SCRATCH_COLOR.set(item.tint)
      mesh.setColorAt(i, SCRATCH_COLOR)
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [])

  // Populate shelf dowel pins (18) + casing pilaster joinery pegs (12)
  useEffect(() => {
    const mesh = dowelRef.current
    if (!mesh) return

    let idx = 0
    for (let i = 0; i < DOWEL_X.length; i += 1) {
      const x = DOWEL_X[i]
      // Bottom shelf front edge dowel pin
      SCRATCH_OBJ.position.set(x, -0.07, 1.272)
      SCRATCH_OBJ.rotation.set(0, 0, 0)
      SCRATCH_OBJ.scale.set(1.1, 1.1, 0.7)
      SCRATCH_OBJ.updateMatrix()
      mesh.setMatrixAt(idx, SCRATCH_OBJ.matrix)
      SCRATCH_COLOR.set(i % 2 === 0 ? '#785032' : '#6a4429')
      mesh.setColorAt(idx, SCRATCH_COLOR)
      idx += 1

      // Top shelf overhang front edge dowel pin
      SCRATCH_OBJ.position.set(x, 3.64, 1.252)
      SCRATCH_OBJ.rotation.set(0, 0, 0)
      SCRATCH_OBJ.scale.set(1.1, 1.1, 0.7)
      SCRATCH_OBJ.updateMatrix()
      mesh.setMatrixAt(idx, SCRATCH_OBJ.matrix)
      SCRATCH_COLOR.set(i % 2 === 0 ? '#70492c' : '#5e3c23')
      mesh.setColorAt(idx, SCRATCH_COLOR)
      idx += 1
    }

    for (let p = 0; p < PILASTER_PEG_Y.length; p += 1) {
      const y = PILASTER_PEG_Y[p]
      for (let side = -1; side <= 1; side += 2) {
        SCRATCH_OBJ.position.set(side * 1.26, y, 0.072)
        SCRATCH_OBJ.rotation.set(0, 0, 0)
        SCRATCH_OBJ.scale.set(0.8, 0.8, 0.65)
        SCRATCH_OBJ.updateMatrix()
        mesh.setMatrixAt(idx, SCRATCH_OBJ.matrix)
        SCRATCH_COLOR.set('#3d2315')
        mesh.setColorAt(idx, SCRATCH_COLOR)
        idx += 1
      }
    }

    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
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

    for (let i = 0; i < NOREN_X.length; i += 1) {
      const pivot = norenRefs.current[i]
      if (!pivot) continue

      if (reducedMotion) {
        if (Math.abs(pivot.rotation.x) < 1e-5 && Math.abs(pivot.rotation.z) < 1e-5) {
          if (pivot.rotation.x !== 0 || pivot.rotation.z !== 0) {
            pivot.rotation.x = 0
            pivot.rotation.z = 0
          }
          continue
        }
        pivot.rotation.x += (0 - pivot.rotation.x) * damp
        pivot.rotation.z += (0 - pivot.rotation.z) * damp
        continue
      }

      const sway =
        Math.sin(elapsed * 1.45 + i * 0.72) * 0.032 +
        Math.cos(elapsed * 0.88 + i * 1.15) * 0.014
      const targetX = sway + proximity * 0.55
      const targetZ = (i - 2) * 0.048 * proximity + Math.sin(elapsed * 0.95 + i * 0.9) * 0.008

      pivot.rotation.x += (targetX - pivot.rotation.x) * damp
      pivot.rotation.z += (targetZ - pivot.rotation.z) * damp
    }
  })

  const shelfHasRoughness = Boolean(textures?.shelfWood?.roughnessMap)
  const cedarHasRoughness = Boolean(textures?.cedarWood?.roughnessMap)
  const norenHasRoughness = Boolean(textures?.norenRoughness)
  const dowelCount = DOWEL_X.length * 2 + PILASTER_PEG_Y.length * 2

  return (
    <group ref={rootRef} name="BookNookExterior">
      {/* Cullable Sub-Zone 1: Main Bookshelf Facade, Bottom Plank, Lamp & Cabinets */}
      <group name="BookNook_ShelfFacade">
        <mesh position={[0, -0.07, 0.21]} geometry={instancedAssets.shelfBottomPlankGeo} receiveShadow>
          <meshStandardMaterial
            map={textures?.shelfWood?.map || null}
            normalMap={textures?.shelfWood?.normalMap || null}
            normalScale={SHELF_NORMAL_SCALE}
            roughnessMap={textures?.shelfWood?.roughnessMap || null}
            roughness={shelfHasRoughness ? 1.0 : 0.58}
            metalness={0.03}
          />
        </mesh>

        {/* Overhead Bookshelf Lamp Fixture under y = 3.56 overhang */}
        <group name="OverheadBookshelfLamp" position={[-0.38, 3.44, 0.92]}>
          <mesh geometry={instancedAssets.lampHardwareGeo} material={instancedAssets.lampHardwareMat} />
          <group rotation={[0.14, 0, -0.10]}>
            <mesh position={[0, -0.014, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.095, 16]} />
              <primitive object={instancedAssets.lampInnerMat} attach="material" />
            </mesh>
            <mesh position={[0, -0.024, 0]} geometry={instancedAssets.lampBulbGeo} material={instancedAssets.lampBulbMat} />
          </group>
        </group>

        {/* Merged Rear Shelf Anti-Void Backdrop: Left + Right + Upper Alcove */}
        <mesh geometry={instancedAssets.antiVoidBackdropGeo} receiveShadow>
          <meshStandardMaterial color="#211915" roughness={0.92} metalness={0.02} />
        </mesh>

        {/* Merged Lower & Upper Bookcase Cabinet Bodies */}
        <mesh geometry={instancedAssets.bookcaseBodiesGeo} receiveShadow>
          <meshStandardMaterial
            map={textures?.cedarWood?.map || null}
            normalMap={textures?.cedarWood?.normalMap || null}
            normalScale={CABINET_NORMAL_SCALE}
            roughnessMap={textures?.cedarWood?.roughnessMap || null}
            color="#ffffff"
            vertexColors
            roughness={cedarHasRoughness ? 1.0 : 0.85}
            metalness={0.02}
          />
        </mesh>

        {/* Merged Dark Bookcase Front Lips & Outer Back Cap */}
        <mesh geometry={instancedAssets.darkBookcaseTrimGeo} receiveShadow>
          <meshStandardMaterial color="#ffffff" vertexColors roughness={0.84} metalness={0.02} />
        </mesh>

        {/* Instanced Brass Corner Brackets & Shelf Edge Joinery Dowels */}
        <instancedMesh
          ref={bracketRef}
          name="BookshelfBrassBrackets"
          args={[instancedAssets.bracketGeo, instancedAssets.bracketMat, BRASS_BRACKETS.length]}
          frustumCulled={false}
        />
        <instancedMesh
          ref={dowelRef}
          name="BookshelfJoineryDowels"
          args={[instancedAssets.dowelGeo, instancedAssets.dowelMat, dowelCount]}
          frustumCulled={false}
        />
      </group>

      {/* Cullable Sub-Zone 2: Top Bookshelf Overhang */}
      <group name="BookNook_UpperOverhang">
        <mesh position={[0, 3.64, -2.35]} geometry={instancedAssets.shelfTopOverhangGeo} receiveShadow>
          <meshStandardMaterial
            map={textures?.shelfWood?.map || null}
            normalMap={textures?.shelfWood?.normalMap || null}
            normalScale={SHELF_NORMAL_SCALE}
            roughnessMap={textures?.shelfWood?.roughnessMap || null}
            roughness={shelfHasRoughness ? 1.0 : 0.58}
            metalness={0.03}
          />
        </mesh>
      </group>

      {/* Book Nook Cedar Outer Casing */}
      <group name="NookOuterCasing">
        {/* Merged Left/Right outer side walls + ceiling roof slab */}
        <mesh geometry={instancedAssets.casingShellGeo} receiveShadow>
          <meshStandardMaterial
            map={textures?.cedarWood?.map || null}
            normalMap={textures?.cedarWood?.normalMap || null}
            normalScale={CASING_WALL_NORMAL_SCALE}
            roughnessMap={textures?.cedarWood?.roughnessMap || null}
            color="#ffffff"
            vertexColors
            roughness={cedarHasRoughness ? 1.0 : 0.64}
            metalness={0.04}
          />
        </mesh>
      </group>

      {/* Cullable Sub-Zone 3: Front Awning, Walnut Trim & Lightbox Sign */}
      <group name="BookNook_LightboxAndAwning">
        {/* Pitched Entrance Awning Eave Base Plate (y >= 2.66 at z <= 0.28, rising toward z = -0.78) */}
        <mesh position={[0, 2.728, -0.26]} rotation={[AWNING_PITCH, 0, 0]} receiveShadow>
          <boxGeometry args={[2.56, 0.016, 1.05]} />
          <meshStandardMaterial color="#352b27" roughness={0.68} metalness={0.35} />
        </mesh>

        {/* Instanced Corrugated Awning Ribs above LightboxSign */}
        <instancedMesh
          ref={awningRef}
          name="CorrugatedAwningRibs"
          args={[instancedAssets.awningGeo, instancedAssets.awningMat, AWNING_RIB_COUNT]}
          frustumCulled={false}
          receiveShadow
        />

        {/* Merged Walnut Architectural Trims (Pilasters, Lintel, Sill, Lightbox Housing & Bezel, Noren Brackets) */}
        <mesh geometry={instancedAssets.walnutTrimGeo} receiveShadow>
          <meshStandardMaterial color="#ffffff" vertexColors roughness={0.54} metalness={0.06} />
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

          {/* Additive radial glow halo plane kept strictly below bloom threshold */}
          <mesh position={[0, 2.34, 0.126]} raycast={() => null}>
            <planeGeometry args={[3.12, 1.12]} />
            <meshBasicMaterial
              map={textures?.glowHalo || null}
              color="#d95826"
              transparent
              opacity={0.20}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        </group>
      </group>

      {/* Bamboo Rod & 5 Red Cloth Noren Panels ("ラ ー メ ン 店") */}
      <group ref={norenGroupRef} name="NorenAssembly">
        {/* Bamboo hanging rod */}
        <mesh position={[0, NOOK_BOUNDS.norenRodY, NOOK_BOUNDS.norenZ]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.016, 0.016, 2.38, 16]} />
          <meshStandardMaterial color="#b48952" roughness={0.5} metalness={0.04} />
        </mesh>

        {NOREN_X.map((xPos, idx) => (
          <group
            key={xPos}
            ref={(el) => {
              norenRefs.current[idx] = el
            }}
            position={[xPos, NOOK_BOUNDS.norenRodY, NOOK_BOUNDS.norenZ]}
          >
            {/* Fabric sleeve wrapped around bamboo rod */}
            <mesh position={[0, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.02, 0.02, NOREN_W - 0.006, 12]} />
              <meshStandardMaterial
                color="#a62217"
                normalMap={textures?.norenNormal || null}
                normalScale={NOREN_SLEEVE_NORMAL_SCALE}
                roughnessMap={textures?.norenRoughness || null}
                roughness={norenHasRoughness ? 1.0 : 0.88}
                metalness={0.01}
              />
            </mesh>

            {/* Split vermilion linen panel hanging y: [1.62, 2.02] */}
            <mesh position={[0, -NOREN_H / 2, 0]} castShadow receiveShadow>
              <planeGeometry args={[NOREN_W, NOREN_H]} />
              <meshStandardMaterial
                map={textures?.norenPanels?.[idx] || null}
                normalMap={textures?.norenNormal || null}
                normalScale={NOREN_PANEL_NORMAL_SCALE}
                roughnessMap={textures?.norenRoughness || null}
                roughness={norenHasRoughness ? 1.0 : 0.88}
                metalness={0.02}
                side={THREE.DoubleSide}
              />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  )
}

export default memo(BookNookExterior)
