import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const TORII_Z = 0.30
const PILLAR_X = [-1.35, 1.35]
const TORII_NORMAL_SCALE = new THREE.Vector2(0.45, 0.45)
const STONE_NORMAL_SCALE = new THREE.Vector2(0.65, 0.65)

function kasagiLift(x) {
  const u = Math.min(1, Math.abs(x) / 1.72)
  return 0.072 * Math.pow(u, 2.35)
}

function createSweptKasagiGeometry(halfSpan, baseH, depth, yOffset = 0, taperTip = false) {
  const segments = 32
  const shape = new THREE.Shape()

  for (let i = 0; i <= segments; i += 1) {
    const frac = i / segments
    const x = -halfSpan + frac * (halfSpan * 2)
    const yBot = yOffset + kasagiLift(x)
    if (i === 0) shape.moveTo(x - 0.024, yBot)
    else shape.lineTo(x, yBot)
  }

  for (let i = segments; i >= 0; i -= 1) {
    const frac = i / segments
    const x = -halfSpan + frac * (halfSpan * 2)
    const u = Math.min(1, Math.abs(x) / halfSpan)
    const tipBoost = taperTip ? 0.008 * Math.pow(u, 3) : 0
    const yTop = yOffset + baseH + kasagiLift(x) + tipBoost
    const flare = i === segments ? 0.022 : i === 0 ? -0.022 : 0
    shape.lineTo(x + flare, yTop)
  }

  shape.closePath()

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.003,
    bevelSegments: 2,
    curveSegments: 1,
  })
  geom.translate(0, 0, -depth / 2)
  geom.computeVertexNormals()
  return geom
}

function createBeveledStoneBaseGeometry(width, height, depth) {
  const bevel = 0.007
  const hw = width / 2 - bevel
  const hd = depth / 2 - bevel
  const shape = new THREE.Shape()
  shape.moveTo(-hw, -hd)
  shape.lineTo(hw, -hd)
  shape.lineTo(hw, hd)
  shape.lineTo(-hw, hd)
  shape.closePath()

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, height - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 1,
  })
  geom.rotateX(-Math.PI / 2)
  geom.center()
  geom.computeVertexNormals()
  return geom
}

function mergeTransformedGeometries(parts) {
  const mat4 = new THREE.Matrix4()
  const quat = new THREE.Quaternion()
  const euler = new THREE.Euler()
  const posVec = new THREE.Vector3()
  const scaleVec = new THREE.Vector3(1, 1, 1)

  const hasNonIndexed = parts.some((p) => !p.geo.index)
  const prepared = []

  for (let i = 0; i < parts.length; i += 1) {
    const p = parts[i]
    let g = p.geo.clone()
    if (hasNonIndexed && g.index) {
      const nonIndexed = g.toNonIndexed()
      g.dispose()
      g = nonIndexed
    }
    posVec.set(p.pos[0], p.pos[1], p.pos[2])
    if (p.rot) {
      euler.set(p.rot[0], p.rot[1], p.rot[2])
      quat.setFromEuler(euler)
    } else {
      quat.identity()
    }
    mat4.compose(posVec, quat, scaleVec)
    g.applyMatrix4(mat4)
    prepared.push(g)
  }

  const merged = mergeGeometries(prepared, false)
  for (let i = 0; i < prepared.length; i += 1) {
    prepared[i].dispose()
  }
  return merged
}

function ToriiGate({ textures }) {
  const rootRef = useRef(null)

  const assets = useMemo(() => {
    // Twin tapered vermilion pillars (y in [0.16, 3.03] -> height 2.87)
    const pillarGeo = new THREE.CylinderGeometry(0.045, 0.052, 2.87, 20)
    const pillarsMergedGeo = mergeTransformedGeometries([
      { geo: pillarGeo, pos: [PILLAR_X[0], 1.595, 0] },
      { geo: pillarGeo, pos: [PILLAR_X[1], 1.595, 0] },
    ])
    pillarGeo.dispose()

    // Dark stone kamebara base plinth & beveled collar (merged across both pillars)
    const plinthGeo = createBeveledStoneBaseGeometry(0.16, 0.11, 0.16)
    const collarGeo = createBeveledStoneBaseGeometry(0.135, 0.055, 0.135)
    const stoneBasesMergedGeo = mergeTransformedGeometries([
      { geo: plinthGeo, pos: [PILLAR_X[0], 0.055, 0] },
      { geo: plinthGeo, pos: [PILLAR_X[1], 0.055, 0] },
      { geo: collarGeo, pos: [PILLAR_X[0], 0.1375, 0] },
      { geo: collarGeo, pos: [PILLAR_X[1], 0.1375, 0] },
    ])
    plinthGeo.dispose()
    collarGeo.dispose()

    const shadowGeo = new THREE.PlaneGeometry(0.28, 0.28)
    const shadowsMergedGeo = mergeTransformedGeometries([
      { geo: shadowGeo, pos: [PILLAR_X[0], 0.002, 0], rot: [-Math.PI / 2, 0, 0] },
      { geo: shadowGeo, pos: [PILLAR_X[1], 0.002, 0], rot: [-Math.PI / 2, 0, 0] },
    ])
    shadowGeo.dispose()

    // Upper vermilion beams & kasagi (merged)
    const nukiGeo = new THREE.BoxGeometry(3.12, 0.068, 0.05)
    const gakuzukaPostGeo = new THREE.BoxGeometry(0.075, 0.26, 0.048)
    const shimakiGeo = new THREE.BoxGeometry(3.2, 0.07, 0.09)
    const kasagiGeo = createSweptKasagiGeometry(1.7, 0.046, 0.114, 0, true)
    const upperVermilionMergedGeo = mergeTransformedGeometries([
      { geo: nukiGeo, pos: [0, 2.77, 0] },
      { geo: gakuzukaPostGeo, pos: [0, 2.9, -0.008] },
      { geo: shimakiGeo, pos: [0, 3.03, 0] },
      { geo: kasagiGeo, pos: [0, 3.065, 0] },
    ])
    nukiGeo.dispose()
    gakuzukaPostGeo.dispose()
    shimakiGeo.dispose()
    kasagiGeo.dispose()

    // Charcoal iron rings, kusabi wedges & kasagi cap (merged)
    const ringBandGeo = new THREE.CylinderGeometry(0.055, 0.056, 0.022, 20)
    const kusabiGeo = new THREE.BoxGeometry(0.145, 0.032, 0.064)
    const kasagiCapGeo = createSweptKasagiGeometry(1.72, 0.022, 0.13, 0.045, false)
    const charcoalMergedGeo = mergeTransformedGeometries([
      { geo: ringBandGeo, pos: [PILLAR_X[0], 0.174, 0] },
      { geo: ringBandGeo, pos: [PILLAR_X[1], 0.174, 0] },
      { geo: kusabiGeo, pos: [PILLAR_X[0], 2.79, 0] },
      { geo: kusabiGeo, pos: [PILLAR_X[1], 2.79, 0] },
      { geo: kasagiCapGeo, pos: [0, 3.065, 0] },
    ])
    ringBandGeo.dispose()
    kusabiGeo.dispose()
    kasagiCapGeo.dispose()

    // Plaque frame & face
    const plaqueFrameGeo = new THREE.BoxGeometry(0.26, 0.21, 0.04)
    const plaqueFaceGeo = new THREE.PlaneGeometry(0.224, 0.174)

    // Brass tip caps (merged)
    const tipCapGeo = new THREE.BoxGeometry(0.014, 0.048, 0.118)
    const tipCapsMergedGeo = mergeTransformedGeometries([
      { geo: tipCapGeo, pos: [-1.718, 3.16, 0], rot: [0, 0, 0.14] },
      { geo: tipCapGeo, pos: [1.718, 3.16, 0], rot: [0, 0, -0.14] },
    ])
    tipCapGeo.dispose()

    const toriiHasRough = Boolean(textures?.toriiWood?.roughnessMap)
    const vermilionMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: textures?.toriiWood?.map || null,
      normalMap: textures?.toriiWood?.normalMap || null,
      normalScale: TORII_NORMAL_SCALE,
      roughnessMap: textures?.toriiWood?.roughnessMap || null,
      roughness: toriiHasRough ? 1.0 : 0.58,
      metalness: 0.04,
    })

    const graniteHasRough = Boolean(textures?.komainuGranite?.roughnessMap)
    const stoneBaseMat = new THREE.MeshStandardMaterial({
      color: '#34363B',
      map: textures?.komainuGranite?.map || null,
      normalMap: textures?.komainuGranite?.normalMap || null,
      normalScale: STONE_NORMAL_SCALE,
      roughnessMap: textures?.komainuGranite?.roughnessMap || null,
      roughness: graniteHasRough ? 1.0 : 0.86,
      metalness: 0.04,
    })

    const charcoalCapMat = new THREE.MeshStandardMaterial({
      color: '#232124',
      normalMap: textures?.toriiWood?.normalMap || null,
      normalScale: TORII_NORMAL_SCALE,
      roughness: 0.64,
      metalness: 0.12,
    })

    const lacquerMat = new THREE.MeshStandardMaterial({
      color: '#1A1412',
      roughness: 0.42,
      metalness: 0.16,
    })

    const brassTrimMat = new THREE.MeshStandardMaterial({
      color: '#C79B46',
      roughness: 0.34,
      metalness: 0.82,
    })

    const plaqueFaceMat = new THREE.MeshStandardMaterial({
      map: textures?.toriiPlaque?.map || null,
      emissiveMap: textures?.toriiPlaque?.emissiveMap || null,
      emissive: '#FFE2A6',
      emissiveIntensity: 0.45,
      roughness: 0.36,
      metalness: 0.25,
    })

    const shadowMat = new THREE.MeshBasicMaterial({
      map: textures?.contactShadow || null,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })

    return {
      pillarsMergedGeo,
      stoneBasesMergedGeo,
      shadowsMergedGeo,
      upperVermilionMergedGeo,
      charcoalMergedGeo,
      plaqueFrameGeo,
      plaqueFaceGeo,
      tipCapsMergedGeo,
      vermilionMat,
      stoneBaseMat,
      charcoalCapMat,
      lacquerMat,
      brassTrimMat,
      plaqueFaceMat,
      shadowMat,
    }
  }, [textures])

  useEffect(() => {
    return () => {
      assets.pillarsMergedGeo.dispose()
      assets.stoneBasesMergedGeo.dispose()
      assets.shadowsMergedGeo.dispose()
      assets.upperVermilionMergedGeo.dispose()
      assets.charcoalMergedGeo.dispose()
      assets.plaqueFrameGeo.dispose()
      assets.plaqueFaceGeo.dispose()
      assets.tipCapsMergedGeo.dispose()
      assets.vermilionMat.dispose()
      assets.stoneBaseMat.dispose()
      assets.charcoalCapMat.dispose()
      assets.lacquerMat.dispose()
      assets.brassTrimMat.dispose()
      assets.plaqueFaceMat.dispose()
      assets.shadowMat.dispose()
    }
  }, [assets])

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    root.traverse((obj) => {
      obj.updateMatrix()
      obj.matrixAutoUpdate = false
    })
  }, [])

  return (
    <group ref={rootRef} name="ToriiGate" position={[0, 0, TORII_Z]}>
      {/* Baked contact shadows on shelf surface */}
      <mesh geometry={assets.shadowsMergedGeo} material={assets.shadowMat} />

      {/* Lower stone plinths & beveled collars */}
      <mesh geometry={assets.stoneBasesMergedGeo} material={assets.stoneBaseMat} receiveShadow />

      {/* Dark iron collar rings, kusabi wedges & kasagi charcoal cap */}
      <mesh geometry={assets.charcoalMergedGeo} material={assets.charcoalCapMat} receiveShadow />

      {/* Twin vermilion tapered pillars */}
      <mesh
        geometry={assets.pillarsMergedGeo}
        material={assets.vermilionMat}
        castShadow
        receiveShadow
      />

      {/* Upper vermilion beams (nuki, gakuzuka strut, shimaki & swept kasagi) */}
      <mesh
        geometry={assets.upperVermilionMergedGeo}
        material={assets.vermilionMat}
        receiveShadow
      />

      {/* Central Plaque ("白銀") at y = 2.91 */}
      <group position={[0, 2.91, 0.005]} name="ToriiGakuzukaPlaque">
        <mesh
          geometry={assets.plaqueFrameGeo}
          material={assets.lacquerMat}
          receiveShadow
        />
        <mesh
          geometry={assets.plaqueFaceGeo}
          material={assets.plaqueFaceMat}
          position={[0, 0, 0.021]}
        />
      </group>

      {/* Kiguchikanagu subtle brass end-caps on upturned wing tips */}
      <mesh geometry={assets.tipCapsMergedGeo} material={assets.brassTrimMat} />
    </group>
  )
}

export default memo(ToriiGate)
