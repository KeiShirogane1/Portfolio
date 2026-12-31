import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useGLTF } from '@react-three/drei'
import { SkeletonUtils } from 'three-stdlib'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const DRACO_PATH = '/draco/'

const MODEL_PATHS = {
  'un-gyo': '/models/komainu-ungyo.glb',
  'a-gyo': '/models/komainu-agyo.glb',
}

useGLTF.setDecoderPath(DRACO_PATH)
useGLTF.preload(MODEL_PATHS['un-gyo'], DRACO_PATH)
useGLTF.preload(MODEL_PATHS['a-gyo'], DRACO_PATH)

const STATUE_CONFIGS = [
  { id: 'un-gyo', x: -1.7, z: 0.59, rotY: 0.26 },
  { id: 'a-gyo', x: 1.7, z: 0.59, rotY: -0.26 },
]

const STATUE_MOUNT_Y = 0.48
const STATUE_SCALE = 1.04

const GRANITE_NORMAL_SCALE = new THREE.Vector2(0.75, 0.75)
const PEDESTAL_NORMAL_SCALE = new THREE.Vector2(0.85, 0.85)
const CAP_NORMAL_SCALE = new THREE.Vector2(0.72, 0.72)

function createBeveledSlabGeometry(width, height, depth, bevel = 0.008) {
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

function cloneStatueScene(sourceScene) {
  const cloned = SkeletonUtils.clone(sourceScene)
  cloned.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = false
      obj.receiveShadow = true
    }
  })
  return cloned
}

function mergePedestalParts(parts) {
  const parentMat = new THREE.Matrix4()
  const localMat = new THREE.Matrix4()
  const finalMat = new THREE.Matrix4()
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
    euler.set(0, p.rotY, 0)
    quat.setFromEuler(euler)
    posVec.set(p.baseX, 0, p.baseZ)
    parentMat.compose(posVec, quat, scaleVec)

    if (p.localRot) {
      euler.set(p.localRot[0], p.localRot[1], p.localRot[2])
      quat.setFromEuler(euler)
    } else {
      quat.identity()
    }
    posVec.set(p.localPos[0], p.localPos[1], p.localPos[2])
    localMat.compose(posVec, quat, scaleVec)

    finalMat.multiplyMatrices(parentMat, localMat)
    g.applyMatrix4(finalMat)
    prepared.push(g)
  }

  const merged = mergeGeometries(prepared, false)
  for (let i = 0; i < prepared.length; i += 1) {
    prepared[i].dispose()
  }
  return merged
}

const KomainuModels = memo(function KomainuModels() {
  const modelsRootRef = useRef(null)
  const ungyoGltf = useGLTF(MODEL_PATHS['un-gyo'], DRACO_PATH)
  const agyoGltf = useGLTF(MODEL_PATHS['a-gyo'], DRACO_PATH)

  const statueScenes = useMemo(
    () => ({
      'un-gyo': cloneStatueScene(ungyoGltf.scene),
      'a-gyo': cloneStatueScene(agyoGltf.scene),
    }),
    [ungyoGltf.scene, agyoGltf.scene]
  )

  useLayoutEffect(() => {
    const root = modelsRootRef.current
    if (!root) return
    root.traverse((obj) => {
      obj.updateMatrix()
      obj.matrixAutoUpdate = false
    })
  }, [statueScenes])

  return (
    <group ref={modelsRootRef} name="KomainuModelsRoot">
      {STATUE_CONFIGS.map((st) => (
        <group
          key={st.id}
          name={`KomainuSculpture_${st.id}`}
          position={[st.x, 0, st.z]}
          rotation={[0, st.rotY, 0]}
        >
          <primitive
            object={statueScenes[st.id]}
            position={[0, STATUE_MOUNT_Y, 0]}
            scale={STATUE_SCALE}
          />
        </group>
      ))}
    </group>
  )
})

function KomainuStatues({ textures }) {
  const rootRef = useRef(null)

  const assets = useMemo(() => {
    // 3-tier pedestal geometries merged across both statues (y in [0.000, 0.480])
    const shadowGeo = new THREE.PlaneGeometry(0.48, 0.48)
    const bottomPlinthGeo = createBeveledSlabGeometry(0.36, 0.07, 0.36, 0.008)
    const shaftGeo = new THREE.BoxGeometry(0.28, 0.33, 0.28)
    const plaqueGeo = new THREE.PlaneGeometry(0.258, 0.305)
    const mossyCapGeo = createBeveledSlabGeometry(0.35, 0.08, 0.35, 0.007)

    const shadowsMergedGeo = mergePedestalParts(
      STATUE_CONFIGS.map((st) => ({
        geo: shadowGeo,
        baseX: st.x,
        baseZ: st.z,
        rotY: st.rotY,
        localPos: [0, 0.002, 0],
        localRot: [-Math.PI / 2, 0, 0],
      }))
    )

    const mossyCapsMergedGeo = mergePedestalParts(
      STATUE_CONFIGS.flatMap((st) => [
        {
          geo: bottomPlinthGeo,
          baseX: st.x,
          baseZ: st.z,
          rotY: st.rotY,
          localPos: [0, 0.035, 0],
        },
        {
          geo: mossyCapGeo,
          baseX: st.x,
          baseZ: st.z,
          rotY: st.rotY,
          localPos: [0, 0.44, 0],
        },
      ])
    )

    const shaftsMergedGeo = mergePedestalParts(
      STATUE_CONFIGS.map((st) => ({
        geo: shaftGeo,
        baseX: st.x,
        baseZ: st.z,
        rotY: st.rotY,
        localPos: [0, 0.235, 0],
      }))
    )

    const plaquesMergedGeo = mergePedestalParts(
      STATUE_CONFIGS.map((st) => ({
        geo: plaqueGeo,
        baseX: st.x,
        baseZ: st.z,
        rotY: st.rotY,
        localPos: [0, 0.235, 0.141],
      }))
    )

    shadowGeo.dispose()
    bottomPlinthGeo.dispose()
    shaftGeo.dispose()
    plaqueGeo.dispose()
    mossyCapGeo.dispose()

    const graniteHasRough = Boolean(textures?.komainuGranite?.roughnessMap)
    const graniteMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: textures?.komainuGranite?.map || null,
      normalMap: textures?.komainuGranite?.normalMap || null,
      normalScale: GRANITE_NORMAL_SCALE,
      roughnessMap: textures?.komainuGranite?.roughnessMap || null,
      roughness: graniteHasRough ? 1.0 : 0.84,
      metalness: 0.03,
    })

    const shaftFrontHasRough = Boolean(textures?.komainuPedestal?.roughnessMap)
    const shaftFrontMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: textures?.komainuPedestal?.map || null,
      normalMap: textures?.komainuPedestal?.normalMap || null,
      normalScale: PEDESTAL_NORMAL_SCALE,
      roughnessMap: textures?.komainuPedestal?.roughnessMap || null,
      roughness: shaftFrontHasRough ? 1.0 : 0.86,
      metalness: 0.03,
    })

    const capHasRough = Boolean(textures?.komainuPedestal?.capRoughnessMap)
    const mossyCapMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: textures?.komainuPedestal?.capMap || null,
      normalMap: textures?.komainuPedestal?.capNormalMap || null,
      normalScale: CAP_NORMAL_SCALE,
      roughnessMap: textures?.komainuPedestal?.capRoughnessMap || null,
      roughness: capHasRough ? 1.0 : 0.88,
      metalness: 0.02,
    })

    const shadowMat = new THREE.MeshBasicMaterial({
      map: textures?.contactShadow || null,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })

    return {
      shadowsMergedGeo,
      mossyCapsMergedGeo,
      shaftsMergedGeo,
      plaquesMergedGeo,
      graniteMat,
      shaftFrontMat,
      mossyCapMat,
      shadowMat,
    }
  }, [textures])

  useEffect(() => {
    return () => {
      assets.shadowsMergedGeo.dispose()
      assets.mossyCapsMergedGeo.dispose()
      assets.shaftsMergedGeo.dispose()
      assets.plaquesMergedGeo.dispose()
      assets.graniteMat.dispose()
      assets.shaftFrontMat.dispose()
      assets.mossyCapMat.dispose()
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
    <group ref={rootRef} name="KomainuStatues">
      {/* Baked contact shadows on shelf surface */}
      <mesh geometry={assets.shadowsMergedGeo} material={assets.shadowMat} />

      {/* Tier 1 & Tier 3: Bottom dark plinths + overhanging mossy caps */}
      <mesh geometry={assets.mossyCapsMergedGeo} material={assets.mossyCapMat} receiveShadow />

      {/* Tier 2: Middle shafts + recessed front tablets engraved with "献" */}
      <mesh geometry={assets.shaftsMergedGeo} material={assets.graniteMat} receiveShadow />
      <mesh geometry={assets.plaquesMergedGeo} material={assets.shaftFrontMat} receiveShadow />

      <KomainuModels />
    </group>
  )
}

export default memo(KomainuStatues)
