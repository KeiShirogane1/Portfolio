import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { LEFT_BOOKS, RIGHT_BOOKS } from '../constants.js'

const ALL_BOOKS = [...LEFT_BOOKS, ...RIGHT_BOOKS]
const COVER_BOARD_COUNT = ALL_BOOKS.length * 2
const PAGE_BLOCK_COUNT = ALL_BOOKS.length
const HEADBAND_COUNT = ALL_BOOKS.length * 2
const CORNER_CAP_COUNT = ALL_BOOKS.length * 4
const SPINE_RIB_COUNT = ALL_BOOKS.length * 2
const CONTACT_SHADOW_COUNT = ALL_BOOKS.length
const BOOKEND_PART_COUNT = 4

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
  const headbandsRef = useRef(null)
  const cornerCapRef = useRef(null)
  const spineRibRef = useRef(null)
  const contactShadowRef = useRef(null)
  const bookendRef = useRef(null)
  const spineMeshRefs = useRef([])

  const bookGeometries = useMemo(() => {
    const spineGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1, true, -Math.PI / 2, Math.PI)
    const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1)
    const unitPlaneGeo = new THREE.PlaneGeometry(1, 1)

    // Instanced metallic hardware geometries & materials
    const cornerCapGeo = new THREE.BoxGeometry(1, 1, 1)
    const spineRibGeo = new THREE.CylinderGeometry(0.506, 0.506, 0.018, 12, 1, true, -Math.PI / 2, Math.PI)
    const foilMetalMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.30,
      metalness: 0.84,
      side: THREE.DoubleSide,
    })

    const bookendGeo = new THREE.BoxGeometry(1, 1, 1)
    const bookendMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.44,
      metalness: 0.68,
    })

    return {
      spineGeo,
      unitBoxGeo,
      unitPlaneGeo,
      cornerCapGeo,
      spineRibGeo,
      foilMetalMat,
      bookendGeo,
      bookendMat,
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

    const headbandMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.78,
      metalness: 0.04,
    })

    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: textures?.contactShadow || null,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })

    return { coverBoardMat, pageBlockMat, headbandMat, contactShadowMat }
  }, [textures, hasClothRoughness])

  const spineBatches = useMemo(() => {
    const atlases = textures?.bookSpineAtlases || []
    const layout = textures?.bookSpineAtlasLayout || []
    const bucketCount = Math.max(1, atlases.length)
    const buckets = Array.from({ length: bucketCount }, () => [])

    for (let i = 0; i < ALL_BOOKS.length; i += 1) {
      const book = ALL_BOOKS[i]
      const slot = layout[book.spineIndex]
      const atlasIdx = slot && slot.atlasIndex < bucketCount ? slot.atlasIndex : 0
      buckets[atlasIdx].push({ book, slot })
    }

    const batches = []
    for (let atlasIdx = 0; atlasIdx < buckets.length; atlasIdx += 1) {
      const items = buckets[atlasIdx]
      if (items.length === 0) continue

      const geo = bookGeometries.spineGeo.clone()
      const uvRectData = new Float32Array(items.length * 4)
      for (let k = 0; k < items.length; k += 1) {
        const slot = items[k].slot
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
        map: atlases[atlasIdx] || null,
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

      batches.push({
        key: `BookSpinesAtlas_${atlasIdx}`,
        geo,
        mat,
        items,
      })
    }

    return batches
  }, [bookGeometries.spineGeo, textures, hasClothRoughness])

  useEffect(() => {
    return () => {
      bookGeometries.spineGeo.dispose()
      bookGeometries.unitBoxGeo.dispose()
      bookGeometries.unitPlaneGeo.dispose()
      bookGeometries.cornerCapGeo.dispose()
      bookGeometries.spineRibGeo.dispose()
      bookGeometries.foilMetalMat.dispose()
      bookGeometries.bookendGeo.dispose()
      bookGeometries.bookendMat.dispose()
    }
  }, [bookGeometries])

  useEffect(() => {
    return () => {
      instancedMaterials.coverBoardMat.dispose()
      instancedMaterials.pageBlockMat.dispose()
      instancedMaterials.headbandMat.dispose()
      instancedMaterials.contactShadowMat.dispose()
    }
  }, [instancedMaterials])

  useEffect(() => {
    return () => {
      for (const batch of spineBatches) {
        batch.geo.dispose()
        batch.mat.dispose()
      }
    }
  }, [spineBatches])

  // Populate instanced cover boards, page blocks, headbands, corner guards, spine ribs & contact shadows
  useEffect(() => {
    const boardMesh = coverBoardsRef.current
    const pageMesh = pageBlocksRef.current
    const bandMesh = headbandsRef.current
    const capMesh = cornerCapRef.current
    const ribMesh = spineRibRef.current
    const shadowMesh = contactShadowRef.current
    if (!boardMesh || !pageMesh || !bandMesh || !capMesh || !ribMesh || !shadowMesh) return

    let boardIdx = 0
    let bandIdx = 0
    let capIdx = 0
    let ribIdx = 0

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

      const foilTint = book.lightText ? book.accent : '#b9893d'
      const capTint = i % 2 === 0 ? '#c99b4a' : '#b2833a'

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

      // 2 woven cloth headbands per book (crown & foot)
      const bandYs = [H - 0.015, 0.015]
      for (let by = 0; by < bandYs.length; by += 1) {
        SCRATCH_OBJ.position.set(book.x, bandYs[by], spineJoinZ - 0.012)
        SCRATCH_OBJ.rotation.set(0, 0, 0)
        SCRATCH_OBJ.scale.set(pageW - 0.004, 0.014, 0.024)
        SCRATCH_OBJ.updateMatrix()
        bandMesh.setMatrixAt(bandIdx, SCRATCH_OBJ.matrix)
        SCRATCH_COLOR.set(book.accent)
        bandMesh.setColorAt(bandIdx, SCRATCH_COLOR)
        bandIdx += 1
      }

      // 4 front-edge brass corner caps per book (top/bottom x left/right)
      const capYs = [H - 0.018, 0.018]

      for (let bx = 0; bx < boardXs.length; bx += 1) {
        for (let by = 0; by < capYs.length; by += 1) {
          SCRATCH_OBJ.position.set(boardXs[bx], capYs[by], spineJoinZ - 0.008)
          SCRATCH_OBJ.rotation.set(0, 0, 0)
          SCRATCH_OBJ.scale.set(boardThickness + 0.005, 0.036, 0.034)
          SCRATCH_OBJ.updateMatrix()
          capMesh.setMatrixAt(capIdx, SCRATCH_OBJ.matrix)
          SCRATCH_COLOR.set(capTint)
          capMesh.setColorAt(capIdx, SCRATCH_COLOR)
          capIdx += 1
        }
      }

      // 2 raised metallic foil spine rib bands per book (crown & foot bands)
      const ribYs = [H - 0.165, 0.225]
      for (let ry = 0; ry < ribYs.length; ry += 1) {
        SCRATCH_OBJ.position.set(book.x, ribYs[ry], spineJoinZ)
        SCRATCH_OBJ.rotation.set(0, 0, 0)
        SCRATCH_OBJ.scale.set(W * 1.005, 1, spineBulge * 2.02)
        SCRATCH_OBJ.updateMatrix()
        ribMesh.setMatrixAt(ribIdx, SCRATCH_OBJ.matrix)
        SCRATCH_COLOR.set(foilTint)
        ribMesh.setColorAt(ribIdx, SCRATCH_COLOR)
        ribIdx += 1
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
    bandMesh.instanceMatrix.needsUpdate = true
    if (bandMesh.instanceColor) bandMesh.instanceColor.needsUpdate = true
    capMesh.instanceMatrix.needsUpdate = true
    if (capMesh.instanceColor) capMesh.instanceColor.needsUpdate = true
    ribMesh.instanceMatrix.needsUpdate = true
    if (ribMesh.instanceColor) ribMesh.instanceColor.needsUpdate = true
    shadowMesh.instanceMatrix.needsUpdate = true
  }, [])

  // Populate per-atlas instanced curved hardcover spines
  useEffect(() => {
    for (let b = 0; b < spineBatches.length; b += 1) {
      const mesh = spineMeshRefs.current[b]
      if (!mesh) continue
      const { items } = spineBatches[b]
      for (let k = 0; k < items.length; k += 1) {
        const { book } = items[k]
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
    }
  }, [spineBatches])

  // Populate architectural cast-iron & brass shelf bookends flanking outer L4 & R4
  useEffect(() => {
    const mesh = bookendRef.current
    if (!mesh) return

    const leftOuter = LEFT_BOOKS[0]
    const leftZ = getBookFrontZ(leftOuter) - leftOuter.depth * 0.45
    const leftEdgeX = leftOuter.x - leftOuter.width / 2

    const rightOuter = RIGHT_BOOKS[RIGHT_BOOKS.length - 1]
    const rightZ = getBookFrontZ(rightOuter) - rightOuter.depth * 0.45
    const rightEdgeX = rightOuter.x + rightOuter.width / 2

    const parts = [
      // Left bookend vertical plate & weighted foot
      { pos: [leftEdgeX - 0.022, 0.26, leftZ], scale: [0.026, 0.52, 0.42], color: '#272321' },
      { pos: [leftEdgeX - 0.11, 0.012, leftZ], scale: [0.18, 0.024, 0.42], color: '#8f6b32' },
      // Right bookend vertical plate & weighted foot
      { pos: [rightEdgeX + 0.022, 0.26, rightZ], scale: [0.026, 0.52, 0.42], color: '#272321' },
      { pos: [rightEdgeX + 0.11, 0.012, rightZ], scale: [0.18, 0.024, 0.42], color: '#8f6b32' },
    ]

    for (let i = 0; i < parts.length; i += 1) {
      const p = parts[i]
      SCRATCH_OBJ.position.set(p.pos[0], p.pos[1], p.pos[2])
      SCRATCH_OBJ.rotation.set(0, 0, 0)
      SCRATCH_OBJ.scale.set(p.scale[0], p.scale[1], p.scale[2])
      SCRATCH_OBJ.updateMatrix()
      mesh.setMatrixAt(i, SCRATCH_OBJ.matrix)
      SCRATCH_COLOR.set(p.color)
      mesh.setColorAt(i, SCRATCH_COLOR)
    }

    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [])

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    root.traverse((obj) => {
      obj.updateMatrix()
      obj.matrixAutoUpdate = false
    })
  }, [spineBatches])

  return (
    <group ref={rootRef} name="FlankingBooks">
      {/* Batched shelf contact shadows (1 draw call for all books) */}
      <instancedMesh
        ref={contactShadowRef}
        name="BookContactShadows"
        args={[bookGeometries.unitPlaneGeo, instancedMaterials.contactShadowMat, CONTACT_SHADOW_COUNT]}
        frustumCulled={false}
      />

      {/* Per-atlas instanced curved hardcover spines (<= 3 draw calls total) */}
      {spineBatches.map((batch, idx) => (
        <instancedMesh
          key={batch.key}
          ref={(el) => {
            spineMeshRefs.current[idx] = el
          }}
          name={batch.key}
          args={[batch.geo, batch.mat, batch.items.length]}
          frustumCulled={false}
          receiveShadow
        />
      ))}

      {/* Instanced cover boards, striated page blocks, cloth headbands */}
      <instancedMesh
        ref={coverBoardsRef}
        name="BookCoverBoards"
        args={[bookGeometries.unitBoxGeo, instancedMaterials.coverBoardMat, COVER_BOARD_COUNT]}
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
      <instancedMesh
        ref={headbandsRef}
        name="BookHeadbands"
        args={[bookGeometries.unitBoxGeo, instancedMaterials.headbandMat, HEADBAND_COUNT]}
        frustumCulled={false}
      />

      {/* Instanced metallic book corner guards, raised spine foil ribs & outer shelf bookends */}
      <instancedMesh
        ref={cornerCapRef}
        name="BookCornerHardware"
        args={[bookGeometries.cornerCapGeo, bookGeometries.foilMetalMat, CORNER_CAP_COUNT]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={spineRibRef}
        name="BookSpineFoilRibs"
        args={[bookGeometries.spineRibGeo, bookGeometries.foilMetalMat, SPINE_RIB_COUNT]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={bookendRef}
        name="BookshelfBookends"
        args={[bookGeometries.bookendGeo, bookGeometries.bookendMat, BOOKEND_PART_COUNT]}
        frustumCulled={false}
        receiveShadow
      />
    </group>
  )
}

export default memo(FlankingBooks)
