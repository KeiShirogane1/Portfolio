import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { MENU_DIMS, MENU_REST_POS } from '../constants.js'

const STAND_YAW = -Math.PI / 2 + 0.2
const STAND_LEAN_X = -0.34
const MENU_LIFT_DURATION_SEC = 0.48
const MENU_RETURN_DURATION_SEC = 0.46
const CROSSFADE_START_U = 0.68

const HINOKI_NORMAL_SCALE = new THREE.Vector2(0.28, 0.28)
const COVER_NORMAL_SCALE = new THREE.Vector2(0.32, 0.32)
const WASHI_NORMAL_SCALE = new THREE.Vector2(0.2, 0.2)
const NO_RAYCAST = () => null
const GLOW_BASE_COLOR = new THREE.Color('#ffbd63')

const SCRATCH_FWD = new THREE.Vector3()
const SCRATCH_RIGHT = new THREE.Vector3()
const SCRATCH_TARGET_POS = new THREE.Vector3()
const SCRATCH_POS = new THREE.Vector3()

function smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

function createBeveledBackingGeometry(width, height, depth) {
  const bevel = Math.min(0.0022, depth * 0.25)
  const innerW = Math.max(0.02, width - bevel * 2)
  const innerH = Math.max(0.02, height - bevel * 2)
  const hw = innerW / 2
  const hh = innerH / 2

  const shape = new THREE.Shape()
  shape.moveTo(-hw, -hh)
  shape.lineTo(hw, -hh)
  shape.lineTo(hw, hh)
  shape.lineTo(-hw, hh)
  shape.closePath()

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, depth - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 2,
  })
  geom.center()
  geom.computeVertexNormals()
  return geom
}

function createMenuBorderFrameGeometry(width, height) {
  const outerW = width + 0.016
  const outerH = height + 0.016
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
    depth: 0.010,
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

function CounterMenu({
  textures,
  menuPhase,
  menuOpen = false,
  canInspectMenu = false,
  reducedMotion = false,
  onOpenMenu,
  onToggleMenu,
  onMenuLiftComplete,
  onMenuReturnComplete,
  onFlipbookProgress,
  onHoverChange,
}) {
  const hoveredRef = useRef(false)
  const prevHoverReportedRef = useRef(false)
  const onHoverChangeRef = useRef(onHoverChange)
  const hoveredObjectsRef = useRef(new Set())
  const easelStandRef = useRef(null)
  const easelBaseMatRef = useRef(null)
  const easelLipMatRef = useRef(null)
  const easelRailMatRefs = useRef([])
  const frontBoardMatRef = useRef(null)
  const washiFaceMatRef = useRef(null)
  const menuBoardRef = useRef(null)
  const coverHingeRef = useRef(null)
  const outlineFrameRef = useRef(null)
  const outlineShellRef = useRef(null)
  const outlineFrameMatRef = useRef(null)
  const outlineShellMatRef = useRef(null)
  const glowRef = useRef(0)
  const animProgressRef = useRef(0)
  const completedPhaseRef = useRef(null)

  const effectivePhase = menuPhase ?? (menuOpen ? 'open' : 'closed')
  const menuActive = effectivePhase !== 'closed'
  const canHit = canInspectMenu && effectivePhase === 'closed'

  useEffect(() => {
    onHoverChangeRef.current = onHoverChange
  }, [onHoverChange])

  const { restPos, restQuat } = useMemo(() => {
    const yawQuat = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      STAND_YAW
    )
    const leanQuat = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      STAND_LEAN_X
    )
    const q = yawQuat.clone().multiply(leanQuat)

    // Place menu book centered on the leaned easel plane from bottom hinge [0, 0.016, 0.025]
    const hingeOffset = new THREE.Vector3(0, 0.016, 0.025).applyQuaternion(yawQuat)
    const localCenter = new THREE.Vector3(0, MENU_DIMS.height / 2, 0).applyQuaternion(q)
    const pos = new THREE.Vector3(
      MENU_REST_POS[0] + hingeOffset.x + localCenter.x,
      MENU_REST_POS[1] + hingeOffset.y + localCenter.y,
      MENU_REST_POS[2] + hingeOffset.z + localCenter.z
    )
    return { restPos: pos, restQuat: q }
  }, [])

  const assets = useMemo(() => {
    const backBoardGeo = createBeveledBackingGeometry(
      MENU_DIMS.width,
      MENU_DIMS.height,
      0.004
    )
    const pageBlockGeo = new THREE.BoxGeometry(
      MENU_DIMS.width - 0.018,
      MENU_DIMS.height - 0.016,
      0.004
    )
    const frontBoardGeo = createBeveledBackingGeometry(
      MENU_DIMS.width,
      MENU_DIMS.height,
      0.004
    )
    const spineGeo = new THREE.BoxGeometry(0.022, MENU_DIMS.height + 0.002, 0.005)
    const cornerCapGeo = new THREE.BoxGeometry(0.032, 0.032, 0.0055)
    const washiFaceGeo = new THREE.PlaneGeometry(MENU_DIMS.width - 0.034, MENU_DIMS.height - 0.032)
    const borderFrameGeo = createMenuBorderFrameGeometry(MENU_DIMS.width, MENU_DIMS.height)
    const outlineShellGeo = createBeveledBackingGeometry(
      MENU_DIMS.width,
      MENU_DIMS.height,
      0.010
    )
    const hitProxyGeo = new THREE.BoxGeometry(
      MENU_DIMS.width + 0.012,
      MENU_DIMS.height + 0.012,
      0.022
    )

    const hitProxyMat = new THREE.MeshBasicMaterial({ visible: false })

    const brassMat = new THREE.MeshStandardMaterial({
      color: '#C89A4B',
      roughness: 0.32,
      metalness: 0.86,
    })

    const spineMat = new THREE.MeshStandardMaterial({
      color: '#1A110C',
      roughness: 0.68,
      metalness: 0.08,
    })

    const pageMat = new THREE.MeshStandardMaterial({
      color: '#FAF5EB',
      roughness: 0.9,
      metalness: 0.0,
    })

    return {
      backBoardGeo,
      pageBlockGeo,
      frontBoardGeo,
      spineGeo,
      cornerCapGeo,
      washiFaceGeo,
      borderFrameGeo,
      outlineShellGeo,
      hitProxyGeo,
      hitProxyMat,
      brassMat,
      spineMat,
      pageMat,
    }
  }, [])

  useEffect(() => {
    return () => {
      assets.backBoardGeo.dispose()
      assets.pageBlockGeo.dispose()
      assets.frontBoardGeo.dispose()
      assets.spineGeo.dispose()
      assets.cornerCapGeo.dispose()
      assets.washiFaceGeo.dispose()
      assets.borderFrameGeo.dispose()
      assets.outlineShellGeo.dispose()
      assets.hitProxyGeo.dispose()
      assets.hitProxyMat.dispose()
      assets.brassMat.dispose()
      assets.spineMat.dispose()
      assets.pageMat.dispose()
    }
  }, [assets])

  useLayoutEffect(() => {
    const stand = easelStandRef.current
    if (!stand) return
    stand.traverse((obj) => {
      obj.updateMatrix()
      obj.matrixAutoUpdate = false
    })
  }, [])

  useLayoutEffect(() => {
    const board = menuBoardRef.current
    if (!board) return
    if (effectivePhase === 'closed' && animProgressRef.current === 0) {
      board.position.copy(restPos)
      board.quaternion.copy(restQuat)
    }
  }, [restPos, restQuat, effectivePhase])

  const syncHoverReport = (active) => {
    if (prevHoverReportedRef.current === active) return
    prevHoverReportedRef.current = active
    const cb = onHoverChangeRef.current
    if (typeof cb === 'function') {
      cb(active)
    } else {
      document.body.style.cursor = active ? 'pointer' : ''
    }
  }

  useEffect(() => {
    completedPhaseRef.current = null
    if (effectivePhase !== 'closed' || !canInspectMenu) {
      hoveredObjectsRef.current.clear()
      hoveredRef.current = false
      syncHoverReport(false)
    }
  }, [effectivePhase, canInspectMenu])

  useEffect(() => {
    const hoveredObjects = hoveredObjectsRef.current
    return () => {
      hoveredObjects.clear()
      if (prevHoverReportedRef.current) {
        prevHoverReportedRef.current = false
        if (typeof onHoverChangeRef.current === 'function') {
          onHoverChangeRef.current(false)
        } else {
          document.body.style.cursor = ''
        }
      }
    }
  }, [])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)

    const highlightNow = hoveredRef.current && canInspectMenu && effectivePhase === 'closed'
    if (effectivePhase !== 'closed' || !canInspectMenu) {
      glowRef.current = 0
    } else if (reducedMotion) {
      glowRef.current = highlightNow ? 1 : 0
    } else {
      const glowBlend = 1 - Math.exp(-12 * dt)
      glowRef.current += ((highlightNow ? 1 : 0) - glowRef.current) * glowBlend
    }

    const g = glowRef.current
    const showOutline = effectivePhase === 'closed' && canInspectMenu && (highlightNow || g > 0.01)

    if (outlineFrameRef.current && outlineFrameMatRef.current) {
      outlineFrameRef.current.visible = showOutline
      if (showOutline) {
        outlineFrameMatRef.current.opacity = 0.92 * g
        outlineFrameMatRef.current.color.copy(GLOW_BASE_COLOR).multiplyScalar(1.38 + 0.16 * g)
      }
    }

    if (outlineShellRef.current && outlineShellMatRef.current) {
      outlineShellRef.current.visible = showOutline
      if (showOutline) {
        outlineShellMatRef.current.opacity = 0.68 * g
        outlineShellMatRef.current.color.copy(GLOW_BASE_COLOR).multiplyScalar(1.22 + 0.14 * g)
      }
    }

    const easelEmissive = highlightNow && !menuActive ? 0.06 : 0
    if (easelBaseMatRef.current && easelBaseMatRef.current.emissiveIntensity !== easelEmissive) {
      easelBaseMatRef.current.emissiveIntensity = easelEmissive
    }
    if (easelLipMatRef.current && easelLipMatRef.current.emissiveIntensity !== easelEmissive) {
      easelLipMatRef.current.emissiveIntensity = easelEmissive
    }
    for (let i = 0; i < easelRailMatRefs.current.length; i += 1) {
      const mat = easelRailMatRefs.current[i]
      if (mat && mat.emissiveIntensity !== easelEmissive) {
        mat.emissiveIntensity = easelEmissive
      }
    }
    const frontEmissive = highlightNow ? 0.07 : 0
    if (frontBoardMatRef.current && frontBoardMatRef.current.emissiveIntensity !== frontEmissive) {
      frontBoardMatRef.current.emissiveIntensity = frontEmissive
    }
    const washiEmissive = highlightNow ? 0.06 : 0
    if (washiFaceMatRef.current && washiFaceMatRef.current.emissiveIntensity !== washiEmissive) {
      washiFaceMatRef.current.emissiveIntensity = washiEmissive
    }

    const board = menuBoardRef.current
    const hinge = coverHingeRef.current
    if (!board || !hinge) return

    if (reducedMotion) {
      animProgressRef.current = effectivePhase === 'open' ? 1 : 0
      completedPhaseRef.current = null
      board.position.copy(restPos)
      board.quaternion.copy(restQuat)
      hinge.rotation.y = 0
      board.visible = effectivePhase !== 'open'
      onFlipbookProgress?.(null)
      return
    }

    if (effectivePhase === 'closed') {
      animProgressRef.current = 0
      completedPhaseRef.current = null
      board.visible = true
      board.position.copy(restPos)
      board.quaternion.copy(restQuat)
      hinge.rotation.y = 0
      onFlipbookProgress?.(null)
      return
    }

    if (effectivePhase === 'open') {
      animProgressRef.current = 1
      completedPhaseRef.current = null
      board.visible = false
      onFlipbookProgress?.(null)
      return
    }

    let u = animProgressRef.current

    if (effectivePhase === 'lifting') {
      if (completedPhaseRef.current !== 'lifting') {
        u = Math.min(1, u + dt / MENU_LIFT_DURATION_SEC)
        animProgressRef.current = u
      }
    } else if (effectivePhase === 'returning') {
      if (completedPhaseRef.current !== 'returning') {
        u = Math.max(0, u - dt / MENU_RETURN_DURATION_SEC)
        animProgressRef.current = u
      }
    }

    const e = 1 - Math.pow(1 - u, 3)
    const openT = smoothstep(0.30, 0.98, u)
    const alpha = smoothstep(CROSSFADE_START_U, 1.0, u)

    SCRATCH_FWD.set(0, 0, -1).applyQuaternion(state.camera.quaternion)
    SCRATCH_RIGHT.set(1, 0, 0).applyQuaternion(state.camera.quaternion)

    const liftDist = state.camera.aspect < 0.78 ? 0.90 : 0.42
    SCRATCH_TARGET_POS.copy(state.camera.position)
      .addScaledVector(SCRATCH_FWD, liftDist)
      .addScaledVector(SCRATCH_RIGHT, MENU_DIMS.width * 0.50 * openT)

    SCRATCH_POS.lerpVectors(restPos, SCRATCH_TARGET_POS, e)
    SCRATCH_POS.y += 0.075 * Math.sin(u * Math.PI)

    board.position.copy(SCRATCH_POS)
    board.quaternion.slerpQuaternions(restQuat, state.camera.quaternion, e)
    hinge.rotation.y = -Math.PI * 0.94 * openT
    board.visible = true

    onFlipbookProgress?.(alpha)

    if (effectivePhase === 'lifting' && u >= 1 && completedPhaseRef.current !== 'lifting') {
      completedPhaseRef.current = 'lifting'
      onMenuLiftComplete?.()
    } else if (effectivePhase === 'returning' && u <= 0 && completedPhaseRef.current !== 'returning') {
      completedPhaseRef.current = 'returning'
      onMenuReturnComplete?.()
    }
  })

  const handleMenuClick = (e) => {
    e.stopPropagation()
    if (canInspectMenu && effectivePhase === 'closed') {
      ;(onOpenMenu || onToggleMenu)?.()
    }
  }

  const handlePointerOver = (e) => {
    if (!canInspectMenu || effectivePhase !== 'closed') return
    if (e.object?.uuid) {
      hoveredObjectsRef.current.add(e.object.uuid)
    }
    hoveredRef.current = true
    syncHoverReport(true)
  }

  const handlePointerOut = (e) => {
    if (e?.object?.uuid) {
      hoveredObjectsRef.current.delete(e.object.uuid)
    }
    if (hoveredObjectsRef.current.size === 0) {
      hoveredRef.current = false
      syncHoverReport(false)
    }
  }

  const cornerX = MENU_DIMS.width / 2 - 0.013
  const cornerY = MENU_DIMS.height / 2 - 0.013
  const corners = [
    [-cornerX, cornerY],
    [cornerX, cornerY],
    [-cornerX, -cornerY],
    [cornerX, -cornerY],
  ]

  return (
    <group name="CounterMenu">
      {/* Stationary Hinoki Wooden Easel Stand at MENU_REST_POS */}
      <group
        ref={easelStandRef}
        position={MENU_REST_POS}
        rotation={[0, STAND_YAW, 0]}
        name="MenuEaselStand"
      >
        {/* Counter contact shadow under stand */}
        <mesh position={[0, 0.001, -0.04]} rotation={[-Math.PI / 2, 0, 0]} raycast={NO_RAYCAST}>
          <planeGeometry args={[0.24, 0.24]} />
          <meshBasicMaterial
            map={textures?.contactShadow}
            transparent
            opacity={0.48}
            depthWrite={false}
          />
        </mesh>

        {/* Base foot rail */}
        <mesh position={[0, 0.007, -0.042]} castShadow receiveShadow raycast={NO_RAYCAST}>
          <boxGeometry args={[0.17, 0.014, 0.18]} />
          <meshStandardMaterial
            ref={easelBaseMatRef}
            map={textures?.hinokiWood?.map}
            normalMap={textures?.hinokiWood?.normalMap || null}
            normalScale={HINOKI_NORMAL_SCALE}
            roughnessMap={textures?.hinokiWood?.roughnessMap || null}
            roughness={textures?.hinokiWood?.roughnessMap ? 0.72 : 0.44}
            emissive="#ffbe78"
            emissiveIntensity={0}
          />
        </mesh>

        {/* Front lip cradling menu bottom edge */}
        <mesh position={[0, 0.016, 0.04]} castShadow receiveShadow raycast={NO_RAYCAST}>
          <boxGeometry args={[0.17, 0.014, 0.012]} />
          <meshStandardMaterial
            ref={easelLipMatRef}
            map={textures?.hinokiWood?.map}
            normalMap={textures?.hinokiWood?.normalMap || null}
            normalScale={HINOKI_NORMAL_SCALE}
            roughnessMap={textures?.hinokiWood?.roughnessMap || null}
            roughness={textures?.hinokiWood?.roughnessMap ? 0.72 : 0.44}
            emissive="#ffbe78"
            emissiveIntensity={0}
          />
        </mesh>

        {/* Two angled backrest rails strictly behind the Menu book */}
        <group position={[0, 0.016, 0.025]} rotation={[STAND_LEAN_X, 0, 0]}>
          {[-0.048, 0.048].map((rx, idx) => (
            <mesh
              key={rx}
              position={[rx, 0.135, -0.018]}
              castShadow
              receiveShadow
              raycast={NO_RAYCAST}
            >
              <boxGeometry args={[0.016, 0.26, 0.014]} />
              <meshStandardMaterial
                ref={(el) => {
                  easelRailMatRefs.current[idx] = el
                }}
                map={textures?.hinokiWood?.map}
                normalMap={textures?.hinokiWood?.normalMap || null}
                normalScale={HINOKI_NORMAL_SCALE}
                roughnessMap={textures?.hinokiWood?.roughnessMap || null}
                roughness={textures?.hinokiWood?.roughnessMap ? 0.72 : 0.44}
                emissive="#ffbe78"
                emissiveIntensity={0}
              />
            </mesh>
          ))}
        </group>

        {/* Rear easel strut supporting backrest from behind */}
        <mesh
          position={[0, 0.117, -0.097]}
          rotation={[0.24, 0, 0]}
          raycast={NO_RAYCAST}
        >
          <boxGeometry args={[0.022, 0.212, 0.012]} />
          <meshStandardMaterial
            map={textures?.hinokiWood?.map}
            normalMap={textures?.hinokiWood?.normalMap || null}
            normalScale={HINOKI_NORMAL_SCALE}
            roughnessMap={textures?.hinokiWood?.roughnessMap || null}
            roughness={textures?.hinokiWood?.roughnessMap ? 0.76 : 0.48}
          />
        </mesh>
      </group>

      {/* Layered 3D Menu Book: Back Cover + Inner Page Block + Hinged Front Cover */}
      <group ref={menuBoardRef} name="MenuBoard">
        {/* Back Cover Board (depth = 0.004, centered at z = -0.004) */}
        <mesh
          geometry={assets.backBoardGeo}
          position={[0, 0, -0.004]}
          castShadow
          receiveShadow
          raycast={NO_RAYCAST}
        >
          <meshStandardMaterial
            color="#261913"
            normalMap={textures?.clothNormal || textures?.hinokiWood?.normalMap || null}
            normalScale={COVER_NORMAL_SCALE}
            roughness={0.62}
            metalness={0.08}
          />
        </mesh>

        {/* Cream Inner Page Block (depth = 0.004, centered at z = 0.000) */}
        <mesh
          geometry={assets.pageBlockGeo}
          material={assets.pageMat}
          position={[0.004, 0, 0]}
          receiveShadow
          raycast={NO_RAYCAST}
        />

        {/* Glowing Outer Border Highlight (extruded rectangular frame + BackSide shell) */}
        <mesh
          ref={outlineFrameRef}
          geometry={assets.borderFrameGeo}
          position={[0, 0, 0]}
          visible={false}
          raycast={NO_RAYCAST}
        >
          <meshBasicMaterial
            ref={outlineFrameMatRef}
            color="#ffbd63"
            transparent
            opacity={0}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>

        <mesh
          ref={outlineShellRef}
          geometry={assets.outlineShellGeo}
          position={[0, 0, 0]}
          scale={[1.045, 1.035, 1.45]}
          visible={false}
          raycast={NO_RAYCAST}
        >
          <meshBasicMaterial
            ref={outlineShellMatRef}
            color="#ffbd63"
            side={THREE.BackSide}
            transparent
            opacity={0}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>

        {/* Hinged Front Cover Group pivoted at left spine edge [-MENU_DIMS.width / 2, 0, +0.004] */}
        <group
          ref={coverHingeRef}
          position={[-MENU_DIMS.width / 2, 0, 0.004]}
          name="MenuFrontCoverHinge"
        >
          {/* Low-poly invisible hit-proxy for fast pointer raycasting */}
          <mesh
            name="MenuHitProxy"
            geometry={assets.hitProxyGeo}
            material={assets.hitProxyMat}
            position={[MENU_DIMS.width / 2, 0, 0]}
            raycast={canHit ? THREE.Mesh.prototype.raycast : NO_RAYCAST}
            onClick={handleMenuClick}
            onPointerOver={handlePointerOver}
            onPointerOut={handlePointerOut}
          />

          {/* Dark leather/wood front cover board (depth = 0.004) */}
          <mesh
            geometry={assets.frontBoardGeo}
            position={[MENU_DIMS.width / 2, 0, 0]}
            castShadow
            receiveShadow
            raycast={NO_RAYCAST}
          >
            <meshStandardMaterial
              ref={frontBoardMatRef}
              color="#261913"
              normalMap={textures?.clothNormal || textures?.hinokiWood?.normalMap || null}
              normalScale={COVER_NORMAL_SCALE}
              roughness={0.62}
              metalness={0.08}
              emissive="#ffbe78"
              emissiveIntensity={0}
            />
          </mesh>

          {/* Bound leather spine ridge along left hinge edge */}
          <mesh
            geometry={assets.spineGeo}
            material={assets.spineMat}
            position={[0.01, 0, 0]}
            raycast={NO_RAYCAST}
          />

          {/* 4 metallic brass corner caps attached strictly to front cover */}
          {corners.map(([cx, cy], idx) => (
            <mesh
              key={`corner_${idx}`}
              geometry={assets.cornerCapGeo}
              material={assets.brassMat}
              position={[MENU_DIMS.width / 2 + cx, cy, 0]}
              raycast={NO_RAYCAST}
            />
          ))}

          {/* Inset fibrous cream washi-paper Menu sheet on front cover */}
          <mesh
            geometry={assets.washiFaceGeo}
            position={[MENU_DIMS.width / 2 + 0.006, 0, 0.0024]}
            raycast={NO_RAYCAST}
          >
            <meshStandardMaterial
              ref={washiFaceMatRef}
              map={textures?.washiMenu?.map}
              normalMap={textures?.washiMenu?.normalMap || null}
              normalScale={WASHI_NORMAL_SCALE}
              roughnessMap={textures?.washiMenu?.roughnessMap || null}
              roughness={textures?.washiMenu?.roughnessMap ? 1 : 0.88}
              metalness={0.01}
              emissive="#fff2dc"
              emissiveIntensity={0}
            />
          </mesh>
        </group>
      </group>
    </group>
  )
}

export default memo(CounterMenu)
