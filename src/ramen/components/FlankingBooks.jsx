import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { LEFT_BOOKS, RIGHT_BOOKS } from '../constants.js'
import { getBookSpineUvRect } from '../textures.js'

const ALL_BOOKS = [...LEFT_BOOKS, ...RIGHT_BOOKS]
const COVER_BOARD_COUNT = ALL_BOOKS.length * 2
const HEADBAND_COUNT = ALL_BOOKS.length * 2
const COVER_AND_BAND_COUNT = COVER_BOARD_COUNT + HEADBAND_COUNT
const PAGE_BLOCK_COUNT = ALL_BOOKS.length
const CONTACT_SHADOW_COUNT = ALL_BOOKS.length

const SCRATCH_OBJ = new THREE.Object3D()
const SCRATCH_COLOR = new THREE.Color()
const SPINE_NORMAL_SCALE = new THREE.Vector2(0.6, 0.6)
const CLOTH_NORMAL_SCALE = new THREE.Vector2(0.48, 0.48)

// Compute frontZ so every book rests cleanly in front of rearWallZ (-0.78)
// with organic stepped shelf variation matching the reference bookshelf.
function getBookFrontZ(book) {
  const minFrontZ = -0.76 + book.depth
  const desiredFrontZ = 0.14 + book.zOffset * 0.85
  return Math.max(minFrontZ, desiredFrontZ)
}

function FlankingBooks({ textures }) {
  const rootRef = useRef(null)
  const coverBoardsRef = useRef(null)
  const pageBlocksRef = useRef(null)
  const contactShadowRef = useRef(null)
  const spineMeshRef = useRef(null)

  const bookGeometries = useMemo(() => {
    const spineGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1, true, -Math.PI / 2, Math.PI)
    const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1)
    const unitPlaneGeo = new THREE.PlaneGeometry(1, 1)

    // Merge all metallic corner caps, spine foil ribs & outer shelf bookends into 1 static vertex-colored mesh (3 -> 1 draw)
    const baseCapGeo = new THREE.BoxGeometry(1, 1, 1)
    const baseRibGeo = new THREE.CylinderGeometry(0.506, 0.506, 0.018, 12, 1, true, -Math.PI / 2, Math.PI)
    const metalParts = []
    const mat4 = new THREE.Matrix4()
    const quat = new THREE.Quaternion()
    const posVec = new THREE.Vector3()
    const scaleVec = new THREE.Vector3()
    const pushMetalPart = (baseGeo, px, py, pz, sx, sy, sz, hex) => {
      const g = baseGeo.clone()
      posVec.set(px, py, pz)
      scaleVec.set(sx, sy, sz)
      mat4.compose(posVec, quat, scaleVec)
      g.applyMatrix4(mat4)
      SCRATCH_COLOR.set(hex)
      const count = g.attributes.position.count
      const colors = new Float32Array(count * 3)
      for (let v = 0; v < count; v += 1) {
        const b = v * 3
        colors[b] = SCRATCH_COLOR.r
        colors[b + 1] = SCRATCH_COLOR.g
        colors[b + 2] = SCRATCH_COLOR.b
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      metalParts.push(g)
    }

    for (let i = 0; i < ALL_BOOKS.length; i += 1) {
      const book = ALL_BOOKS[i]
      const W = book.width
      const H = book.height
      const spineBulge = Math.min(0.052, W * 0.13)
      const boardThickness = 0.016
      const frontZ = getBookFrontZ(book)
      const spineJoinZ = frontZ - spineBulge
      const foilTint = book.lightText ? book.accent : '#b9893d'
      const capTint = i % 2 === 0 ? '#c99b4a' : '#b2833a'
      const boardXs = [book.x - W / 2 + boardThickness / 2, book.x + W / 2 - boardThickness / 2]
      const capYs = [H - 0.018, 0.018]
      for (let bx = 0; bx < boardXs.length; bx += 1) {
        for (let by = 0; by < capYs.length; by += 1) {
          pushMetalPart(baseCapGeo, boardXs[bx], capYs[by], spineJoinZ - 0.008, boardThickness + 0.005, 0.036, 0.034, capTint)
        }
      }
      const ribYs = [H - 0.165, 0.225]
      for (let ry = 0; ry < ribYs.length; ry += 1) {
        pushMetalPart(baseRibGeo, book.x, ribYs[ry], spineJoinZ, W * 1.005, 1, spineBulge * 2.02, foilTint)
      }
    }

    const leftOuter = LEFT_BOOKS[0]
    const leftZ = getBookFrontZ(leftOuter) - leftOuter.depth * 0.45
    const leftEdgeX = leftOuter.x - leftOuter.width / 2
    const rightOuter = RIGHT_BOOKS[RIGHT_BOOKS.length - 1]
    const rightZ = getBookFrontZ(rightOuter) - rightOuter.depth * 0.45
    const rightEdgeX = rightOuter.x + rightOuter.width / 2
    pushMetalPart(baseCapGeo, leftEdgeX - 0.022, 0.26, leftZ, 0.026, 0.52, 0.42, '#272321')
    pushMetalPart(baseCapGeo, leftEdgeX - 0.11, 0.012, leftZ, 0.18, 0.024, 0.42, '#8f6b32')
    pushMetalPart(baseCapGeo, rightEdgeX + 0.022, 0.26, rightZ, 0.026, 0.52, 0.42, '#272321')
    pushMetalPart(baseCapGeo, rightEdgeX + 0.11, 0.012, rightZ, 0.18, 0.024, 0.42, '#8f6b32')

    const mergedMetalGeo = mergeGeometries(metalParts, false)
    metalParts.forEach((g) => g.dispose())
    baseCapGeo.dispose()
    baseRibGeo.dispose()

    const foilMetalMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.34,
      metalness: 0.80,
      side: THREE.DoubleSide,
    })

    return {
      spineGeo,
      unitBoxGeo,
      unitPlaneGeo,
      mergedMetalGeo,
      foilMetalMat,
    }
  }, [])

  const hasClothRoughness = Boolean(textures?.clothRoughness)

  const instancedMaterials = useMemo(() => {
    const coverBoardMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      normalMap: textures?.clothNormal || null,
      normalScale: CLOTH_NORMAL_SCALE,
      roughnessMap: textures?.clothRoughness || null,
      roughness: hasClothRoughness ? 1.0 : 0.76,
      metalness: 0.03,
    })

    const pageBlockMat = new THREE.MeshStandardMaterial({
      map: textures?.pageEdges?.map || null,
      bumpMap: textures?.pageEdges?.bumpMap || null,
      bumpScale: 0.004,
      roughness: 0.88,
      metalness: 0.01,
    })

    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: textures?.contactShadow || null,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })

    return { coverBoardMat, pageBlockMat, contactShadowMat }
  }, [textures, hasClothRoughness])

  const spineBatch = useMemo(() => {
    const atlasTex = textures?.bookSpineAtlases?.[0] || null
    const getRect = textures?.getBookSpineUvRect || getBookSpineUvRect

    const geo = bookGeometries.spineGeo.clone()
    const uvRectData = new Float32Array(ALL_BOOKS.length * 4)
    for (let k = 0; k < ALL_BOOKS.length; k += 1) {
      const slot = getRect(ALL_BOOKS[k].spineIndex)
      const base = k * 4
      if (slot) {
        uvRectData[base] = slot.uOffset
        uvRectData[base + 1] = slot.vOffset
        uvRectData[base + 2] = slot.uScale
        uvRectData[base + 3] = slot.vScale
      } else {
        uvRectData[base] = 0
        uvRectData[base + 1] = 0
        uvRectData[base + 2] = 1
        uvRectData[base + 3] = 1
      }
    }
    geo.setAttribute('instanceUvRect', new THREE.InstancedBufferAttribute(uvRectData, 4))

    const mat = new THREE.MeshStandardMaterial({
      map: atlasTex,
      normalMap: textures?.clothNormal || null,
      normalScale: SPINE_NORMAL_SCALE,
      roughnessMap: textures?.clothRoughness || null,
      roughness: hasClothRoughness ? 1.0 : 0.68,
      metalness: 0.04,
    })
    mat.customProgramCacheKey = () => 'book-spine-atlas-instanced-v1'
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <uv_pars_vertex>',
          'attribute vec4 instanceUvRect;\n#include <uv_pars_vertex>'
        )
        .replace(
          '#include <uv_vertex>',
          '#include <uv_vertex>\n#ifdef USE_MAP\n  vMapUv = instanceUvRect.xy + vMapUv * instanceUvRect.zw;\n#endif'
        )
    }

    return {
      key: 'BookSpinesAtlas_0',
      geo,
      mat,
      count: ALL_BOOKS.length,
    }
  }, [bookGeometries.spineGeo, textures, hasClothRoughness])

  useEffect(() => {
    return () => {
      bookGeometries.spineGeo.dispose()
      bookGeometries.unitBoxGeo.dispose()
      bookGeometries.unitPlaneGeo.dispose()
      bookGeometries.mergedMetalGeo.dispose()
      bookGeometries.foilMetalMat.dispose()
    }
  }, [bookGeometries])

  useEffect(() => {
    return () => {
      instancedMaterials.coverBoardMat.dispose()
      instancedMaterials.pageBlockMat.dispose()
      instancedMaterials.contactShadowMat.dispose()
    }
  }, [instancedMaterials])

  useEffect(() => {
    return () => {
      spineBatch.geo.dispose()
      spineBatch.mat.dispose()
    }
  }, [spineBatch])

  // Populate instanced cover boards (+ merged headbands), page blocks & contact shadows
  useEffect(() => {
    const boardMesh = coverBoardsRef.current
    const pageMesh = pageBlocksRef.current
    const shadowMesh = contactShadowRef.current
    if (!boardMesh || !pageMesh || !shadowMesh) return

    let boardIdx = 0
    let bandIdx = COVER_BOARD_COUNT

    for (let i = 0; i < ALL_BOOKS.length; i += 1) {
      const book = ALL_BOOKS[i]
      const W = book.width
      const H = book.height
      const D = book.depth
      const spineBulge = Math.min(0.052, W * 0.13)
      const boardThickness = 0.016
      const boardDepth = D - spineBulge
      const frontZ = getBookFrontZ(book)
      const spineJoinZ = frontZ - spineBulge
      const boardCenterZ = spineJoinZ - boardDepth / 2 + 0.002

      const pageW = W - boardThickness * 2 - 0.002
      const pageH = H - 0.04
      const pageD = boardDepth - 0.02
      const pageCenterZ = spineJoinZ - pageD / 2

      const boardXs = [
        book.x - W / 2 + boardThickness / 2,
        book.x + W / 2 - boardThickness / 2,
      ]

      // 2 cover boards per book
      for (let bx = 0; bx < boardXs.length; bx += 1) {
        SCRATCH_OBJ.position.set(boardXs[bx], H / 2, boardCenterZ)
        SCRATCH_OBJ.rotation.set(0, 0, 0)
        SCRATCH_OBJ.scale.set(boardThickness, H, boardDepth)
        SCRATCH_OBJ.updateMatrix()
        boardMesh.setMatrixAt(boardIdx, SCRATCH_OBJ.matrix)
        SCRATCH_COLOR.set(book.palette)
        boardMesh.setColorAt(boardIdx, SCRATCH_COLOR)
        boardIdx += 1
      }

      // 1 striated page block per book
      SCRATCH_OBJ.position.set(book.x, H / 2, pageCenterZ)
      SCRATCH_OBJ.rotation.set(0, 0, 0)
      SCRATCH_OBJ.scale.set(pageW, pageH, pageD)
      SCRATCH_OBJ.updateMatrix()
      pageMesh.setMatrixAt(i, SCRATCH_OBJ.matrix)

      // 2 woven cloth headbands per book (crown & foot) merged into coverBoardsRef
      const bandYs = [H - 0.015, 0.015]
      for (let by = 0; by < bandYs.length; by += 1) {
        SCRATCH_OBJ.position.set(book.x, bandYs[by], spineJoinZ - 0.012)
        SCRATCH_OBJ.rotation.set(0, 0, 0)
        SCRATCH_OBJ.scale.set(pageW - 0.004, 0.014, 0.024)
        SCRATCH_OBJ.updateMatrix()
        boardMesh.setMatrixAt(bandIdx, SCRATCH_OBJ.matrix)
        SCRATCH_COLOR.set(book.accent)
        boardMesh.setColorAt(bandIdx, SCRATCH_COLOR)
        bandIdx += 1
      }

      // 1 baked shelf contact shadow per book
      SCRATCH_OBJ.position.set(book.x, 0.002, frontZ - D / 2)
      SCRATCH_OBJ.rotation.set(-Math.PI / 2, 0, 0)
      SCRATCH_OBJ.scale.set(W + 0.14, D + 0.14, 1)
      SCRATCH_OBJ.updateMatrix()
      shadowMesh.setMatrixAt(i, SCRATCH_OBJ.matrix)
    }

    boardMesh.instanceMatrix.needsUpdate = true
    if (boardMesh.instanceColor) boardMesh.instanceColor.needsUpdate = true
    pageMesh.instanceMatrix.needsUpdate = true
    shadowMesh.instanceMatrix.needsUpdate = true
  }, [])

  // Populate single unified instanced curved hardcover spines
  useEffect(() => {
    const mesh = spineMeshRef.current
    if (!mesh) return
    for (let k = 0; k < ALL_BOOKS.length; k += 1) {
      const book = ALL_BOOKS[k]
      const W = book.width
      const H = book.height
      const spineBulge = Math.min(0.052, W * 0.13)
      const frontZ = getBookFrontZ(book)
      const spineJoinZ = frontZ - spineBulge

      SCRATCH_OBJ.position.set(book.x, H / 2, spineJoinZ)
      SCRATCH_OBJ.rotation.set(0, 0, 0)
      SCRATCH_OBJ.scale.set(W, H, spineBulge * 2)
      SCRATCH_OBJ.updateMatrix()
      mesh.setMatrixAt(k, SCRATCH_OBJ.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  }, [spineBatch])

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    root.traverse((obj) => {
      obj.updateMatrix()
      obj.matrixAutoUpdate = false
    })
  }, [spineBatch])

  return (
    <group ref={rootRef} name="FlankingBooks">
      {/* Batched shelf contact shadows (1 draw call for all books) */}
      <instancedMesh
        ref={contactShadowRef}
        name="BookContactShadows"
        args={[bookGeometries.unitPlaneGeo, instancedMaterials.contactShadowMat, CONTACT_SHADOW_COUNT]}
        frustumCulled={false}
      />

      {/* Single unified instanced curved hardcover spines (1 draw call total) */}
      <instancedMesh
        ref={spineMeshRef}
        name={spineBatch.key}
        args={[spineBatch.geo, spineBatch.mat, spineBatch.count]}
        frustumCulled={false}
        receiveShadow
      />

      {/* Instanced cover boards (+ merged headbands) & striated page blocks */}
      <instancedMesh
        ref={coverBoardsRef}
        name="BookCoverBoards"
        args={[bookGeometries.unitBoxGeo, instancedMaterials.coverBoardMat, COVER_AND_BAND_COUNT]}
        frustumCulled={false}
        receiveShadow
      />
      <instancedMesh
        ref={pageBlocksRef}
        name="BookPageBlocks"
        args={[bookGeometries.unitBoxGeo, instancedMaterials.pageBlockMat, PAGE_BLOCK_COUNT]}
        frustumCulled={false}
        receiveShadow
      />

      {/* Merged metallic book corner guards, raised spine foil ribs & outer shelf bookends (3 -> 1 draw) */}
      <mesh
        name="BookMetalHardware"
        geometry={bookGeometries.mergedMetalGeo}
        material={bookGeometries.foilMetalMat}
        receiveShadow
      />
    </group>
  )
}

export default memo(FlankingBooks)
