import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { NOOK_BOUNDS } from '../constants.js'
import { RADIO_TRACKS } from '../ramenAudio.js'

const RADIO_POSITION = [0.245, NOOK_BOUNDS.counterTopY, -1.89]
const RADIO_ROTATION = [0, -Math.PI / 2 - 0.16, 0]

const CABINET_W = 0.132
const CABINET_H = 0.092
const CABINET_D = 0.070
const FOOT_H = 0.005

const NO_RAYCAST = () => null
const WOOD_NORMAL_SCALE = new THREE.Vector2(0.32, 0.32)
const STEEL_NORMAL_SCALE = new THREE.Vector2(0.28, 0.28)
const GLOW_BASE_COLOR = new THREE.Color('#ffbd63')

function appendRoundedRectPath(pathOrShape, halfW, halfH, radius) {
  const r = Math.min(radius, halfW * 0.45, halfH * 0.45)
  pathOrShape.moveTo(-halfW + r, -halfH)
  pathOrShape.lineTo(halfW - r, -halfH)
  pathOrShape.quadraticCurveTo(halfW, -halfH, halfW, -halfH + r)
  pathOrShape.lineTo(halfW, halfH - r)
  pathOrShape.quadraticCurveTo(halfW, halfH, halfW - r, halfH)
  pathOrShape.lineTo(-halfW + r, halfH)
  pathOrShape.quadraticCurveTo(-halfW, halfH, -halfW, halfH - r)
  pathOrShape.lineTo(-halfW, -halfH + r)
  pathOrShape.quadraticCurveTo(-halfW, -halfH, -halfW + r, -halfH)
}

function createRoundedCabinetGeometry(width, height, depth, radius = 0.011, bevel = 0.003) {
  const innerW = Math.max(0.02, width - bevel * 2)
  const innerH = Math.max(0.02, height - bevel * 2)
  const shape = new THREE.Shape()
  appendRoundedRectPath(shape, innerW / 2, innerH / 2, Math.max(0.002, radius - bevel))

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.004, depth - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 8,
  })
  geom.center()
  geom.computeVertexNormals()
  return geom
}

function createFrontBorderRimGeometry(width, height, borderWidth = 0.0065, depth = 0.007, radius = 0.011) {
  const outerShape = new THREE.Shape()
  appendRoundedRectPath(outerShape, width / 2 + borderWidth, height / 2 + borderWidth, radius + borderWidth * 0.6)

  const innerHole = new THREE.Path()
  appendRoundedRectPath(innerHole, width / 2 - 0.001, height / 2 - 0.001, Math.max(0.002, radius - 0.001))
  outerShape.holes.push(innerHole)

  const geom = new THREE.ExtrudeGeometry(outerShape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.0012,
    bevelSize: 0.0012,
    bevelSegments: 2,
    curveSegments: 8,
  })
  geom.center()
  geom.computeVertexNormals()
  return geom
}

function createDialScaleTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 96
  const ctx = canvas.getContext('2d')

  const bg = ctx.createLinearGradient(0, 0, 0, 96)
  bg.addColorStop(0, '#3e2918')
  bg.addColorStop(0.5, '#593c23')
  bg.addColorStop(1, '#312013')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 256, 96)

  // Warm frequency ticks
  ctx.strokeStyle = '#ffd99c'
  ctx.fillStyle = '#ffe5b8'
  ctx.font = '600 13px monospace'
  ctx.textAlign = 'center'

  for (let i = 0; i <= 24; i += 1) {
    const x = 18 + (i / 24) * 220
    const major = i % 4 === 0
    ctx.lineWidth = major ? 2 : 1
    ctx.beginPath()
    ctx.moveTo(x, major ? 24 : 34)
    ctx.lineTo(x, 54)
    ctx.stroke()
  }

  const freqs = ['76', '80', '84', '88', '92', '96']
  freqs.forEach((label, idx) => {
    const x = 24 + (idx / (freqs.length - 1)) * 208
    ctx.fillText(label, x, 76)
  })

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function mergeStaticParts(parts) {
  const mat4 = new THREE.Matrix4()
  const parentMat4 = new THREE.Matrix4()
  const finalMat4 = new THREE.Matrix4()
  const quat = new THREE.Quaternion()
  const euler = new THREE.Euler()
  const posVec = new THREE.Vector3()
  const scaleVec = new THREE.Vector3(1, 1, 1)
  const vColor = new THREE.Color()

  const hasNonIndexed = parts.some((p) => !p.geo.index)
  const useColor = parts.some((p) => Boolean(p.color))
  const prepared = []

  for (let i = 0; i < parts.length; i += 1) {
    const p = parts[i]
    let g = p.geo
    if (hasNonIndexed && g.index) {
      g = g.toNonIndexed()
      p.geo.dispose()
    }
    posVec.set(p.pos[0], p.pos[1], p.pos[2])
    if (p.rot) {
      euler.set(p.rot[0], p.rot[1], p.rot[2])
      quat.setFromEuler(euler)
    } else {
      quat.identity()
    }
    mat4.compose(posVec, quat, scaleVec)

    if (p.parentPos || p.parentRot) {
      const pp = p.parentPos || [0, 0, 0]
      const pr = p.parentRot || [0, 0, 0]
      posVec.set(pp[0], pp[1], pp[2])
      euler.set(pr[0], pr[1], pr[2])
      quat.setFromEuler(euler)
      parentMat4.compose(posVec, quat, scaleVec)
      finalMat4.multiplyMatrices(parentMat4, mat4)
      g.applyMatrix4(finalMat4)
    } else {
      g.applyMatrix4(mat4)
    }
    if (useColor) {
      vColor.set(p.color || '#ffffff')
      const count = g.attributes.position.count
      const colors = new Float32Array(count * 3)
      for (let v = 0; v < count; v += 1) {
        const b3 = v * 3
        colors[b3] = vColor.r
        colors[b3 + 1] = vColor.g
        colors[b3 + 2] = vColor.b
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    }
    prepared.push(g)
  }

  const merged = mergeGeometries(prepared, false)
  for (let i = 0; i < prepared.length; i += 1) {
    prepared[i].dispose()
  }
  return merged
}

function CounterRadio({
  textures,
  radioPlaying = false,
  trackIndex = 0,
  scrollProgress = 0,
  canInteract,
  menuOpen = false,
  reducedMotion = false,
  onToggleRadio,
  onNextTrack,
  onHoverChange,
}) {
  const hoveredRef = useRef(false)
  const prevHoverReportedRef = useRef(false)
  const onHoverChangeRef = useRef(onHoverChange)
  const hoveredObjectsRef = useRef(new Set())
  const radioRootRef = useRef(null)

  const hullRef = useRef(null)
  const rimRef = useRef(null)
  const hullMatRef = useRef(null)
  const rimMatRef = useRef(null)
  const dialMatRef = useRef(null)
  const needleRef = useRef(null)
  const ledMatRef = useRef(null)

  const glowRef = useRef(0)
  const dialEnergyRef = useRef(radioPlaying ? 1 : 0)
  const dialHexActiveRef = useRef(null)
  const ledHexActiveRef = useRef(null)
  const settledStateRef = useRef({
    valid: false,
    targetGlow: -1,
    targetDial: -1,
    targetNeedleX: 999,
    showOutline: false,
  })

  const interactive = !menuOpen && (canInteract !== undefined ? canInteract : scrollProgress >= 0.62)

  useEffect(() => {
    onHoverChangeRef.current = onHoverChange
  }, [onHoverChange])

  const syncHoverReport = (active) => {
    if (prevHoverReportedRef.current === active) return
    prevHoverReportedRef.current = active
    onHoverChangeRef.current?.(active)
  }

  useEffect(() => {
    if (!interactive) {
      hoveredObjectsRef.current.clear()
      hoveredRef.current = false
      syncHoverReport(false)
    }
  }, [interactive])

  useEffect(() => {
    const hoveredObjects = hoveredObjectsRef.current
    return () => {
      hoveredObjects.clear()
      if (prevHoverReportedRef.current) {
        prevHoverReportedRef.current = false
        onHoverChangeRef.current?.(false)
      }
    }
  }, [])

  const staticGeos = useMemo(() => {
    const frontZ = CABINET_D / 2
    const louverY = [-0.024, -0.015, -0.006, 0.003]
    const antennaPos = [-0.045, CABINET_H / 2, -0.018]
    const antennaRot = [0.16, 0, 0.24]

    const cabinetGeo = createRoundedCabinetGeometry(CABINET_W, CABINET_H, CABINET_D, 0.011, 0.003)
    const outlineHullGeo = createRoundedCabinetGeometry(CABINET_W, CABINET_H, CABINET_D, 0.011, 0.003)
    const frontRimGeo = createFrontBorderRimGeometry(CABINET_W, CABINET_H, 0.0065, 0.006, 0.011)
    const hitProxyGeo = new THREE.BoxGeometry(CABINET_W, CABINET_H, CABINET_D)
    const nextButtonHitGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.008, 12)
    const dialScaleTex = createDialScaleTexture()

    const radioMetalParts = [
      // 4 turned brass feet resting flush on counterTopY
      ...[
        [-CABINET_W * 0.36, -CABINET_D * 0.32],
        [CABINET_W * 0.36, -CABINET_D * 0.32],
        [-CABINET_W * 0.36, CABINET_D * 0.32],
        [CABINET_W * 0.36, CABINET_D * 0.32],
      ].map(([fx, fz]) => ({
        geo: new THREE.CylinderGeometry(0.0065, 0.0052, FOOT_H, 12),
        pos: [fx, -CABINET_H / 2 - FOOT_H / 2, fz],
        color: '#cfa052',
      })),
      // Speaker grille bezel
      {
        geo: new THREE.BoxGeometry(0.084, 0.048, 0.002),
        pos: [-0.014, -0.012, frontZ + 0.0006],
        color: '#cfa052',
      },
      // 4 speaker grille louvers
      ...louverY.map((ly) => ({
        geo: new THREE.BoxGeometry(0.078, 0.0024, 0.0022),
        pos: [-0.014, -0.012 + ly, frontZ + 0.0028],
        color: '#cfa052',
      })),
      // Tuning dial brass bezel
      {
        geo: new THREE.BoxGeometry(0.084, 0.025, 0.0026),
        pos: [-0.014, 0.024, frontZ + 0.0008],
        color: '#cfa052',
      },
      // Rotary knob brass collar, center disc & indicator notch
      {
        geo: new THREE.CylinderGeometry(0.0135, 0.0145, 0.003, 18),
        pos: [0.044, -0.004, frontZ + 0.001],
        rot: [Math.PI / 2, 0, 0],
        color: '#cfa052',
      },
      {
        geo: new THREE.CylinderGeometry(0.0065, 0.0065, 0.0012, 16),
        pos: [0.044, -0.004, frontZ + 0.0098],
        rot: [Math.PI / 2, 0, 0],
        color: '#cfa052',
      },
      {
        geo: new THREE.BoxGeometry(0.0016, 0.005, 0.001),
        pos: [0.0475, 0.0005, frontZ + 0.0102],
        color: '#cfa052',
      },
      // Track-skip button escutcheon ring & engraved chevron
      {
        geo: new THREE.CylinderGeometry(0.0095, 0.0105, 0.003, 16),
        pos: [0.042, CABINET_H / 2 + 0.001, 0.008],
        color: '#cfa052',
      },
      {
        geo: new THREE.BoxGeometry(0.006, 0.0008, 0.0022),
        pos: [0.042, CABINET_H / 2 + 0.0067, 0.008],
        color: '#cfa052',
      },
      // Track-skip button brushed steel cap
      {
        geo: new THREE.CylinderGeometry(0.0072, 0.0078, 0.0045, 16),
        pos: [0.042, CABINET_H / 2 + 0.0042, 0.008],
        color: '#c2c7ce',
      },
      // Antenna base collar, tip ball & telescopic steel shafts
      {
        geo: new THREE.CylinderGeometry(0.0042, 0.0052, 0.006, 12),
        pos: [0, 0.003, 0],
        parentPos: antennaPos,
        parentRot: antennaRot,
        color: '#cfa052',
      },
      {
        geo: new THREE.SphereGeometry(0.0024, 10, 8),
        pos: [0, 0.114, 0],
        parentPos: antennaPos,
        parentRot: antennaRot,
        color: '#cfa052',
      },
      {
        geo: new THREE.CylinderGeometry(0.0018, 0.0026, 0.068, 10),
        pos: [0, 0.036, 0],
        parentPos: antennaPos,
        parentRot: antennaRot,
        color: '#c2c7ce',
      },
      {
        geo: new THREE.CylinderGeometry(0.0011, 0.0016, 0.048, 10),
        pos: [0, 0.088, 0],
        parentPos: antennaPos,
        parentRot: antennaRot,
        color: '#c2c7ce',
      },
    ]
    const radioMetalStaticGeo = mergeStaticParts(radioMetalParts)

    const radioDarkDetailsGeo = mergeStaticParts([
      {
        geo: new THREE.BoxGeometry(CABINET_W - 0.022, CABINET_H - 0.022, 0.002),
        pos: [0, 0, -frontZ - 0.0005],
        color: '#1f1916',
      },
      {
        geo: new THREE.CylinderGeometry(0.0105, 0.0118, 0.008, 18),
        pos: [0.044, -0.004, frontZ + 0.0055],
        rot: [Math.PI / 2, 0, 0],
        color: '#1f1916',
      },
      {
        geo: new THREE.BoxGeometry(0.078, 0.042, 0.0015),
        pos: [-0.014, -0.012, frontZ + 0.0014],
        color: '#1b1410',
      },
    ])

    return {
      cabinetGeo,
      outlineHullGeo,
      frontRimGeo,
      hitProxyGeo,
      nextButtonHitGeo,
      dialScaleTex,
      radioMetalStaticGeo,
      radioDarkDetailsGeo,
    }
  }, [])

  const assets = useMemo(() => {
    const hitProxyMat = new THREE.MeshBasicMaterial({ visible: false })

    const cabinetMat = new THREE.MeshStandardMaterial({
      color: '#6b3e24',
      map: textures?.cedarWood?.map || null,
      normalMap: textures?.cedarWood?.normalMap || null,
      normalScale: WOOD_NORMAL_SCALE,
      roughnessMap: textures?.cedarWood?.roughnessMap || null,
      roughness: textures?.cedarWood?.roughnessMap ? 0.68 : 0.44,
      metalness: 0.06,
    })

    const radioMetalMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.29,
      metalness: 0.87,
    })

    const radioDarkDetailsMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      normalMap: textures?.clothNormal || null,
      roughness: 0.64,
      metalness: 0.08,
    })

    return {
      hitProxyMat,
      cabinetMat,
      radioMetalMat,
      radioDarkDetailsMat,
    }
  }, [textures])

  useEffect(() => {
    return () => {
      staticGeos.cabinetGeo.dispose()
      staticGeos.outlineHullGeo.dispose()
      staticGeos.frontRimGeo.dispose()
      staticGeos.hitProxyGeo.dispose()
      staticGeos.nextButtonHitGeo.dispose()
      staticGeos.dialScaleTex.dispose()
      staticGeos.radioMetalStaticGeo.dispose()
      staticGeos.radioDarkDetailsGeo.dispose()
    }
  }, [staticGeos])

  useEffect(() => {
    return () => {
      assets.hitProxyMat.dispose()
      assets.cabinetMat.dispose()
      assets.radioMetalMat.dispose()
      assets.radioDarkDetailsMat.dispose()
    }
  }, [assets])

  useLayoutEffect(() => {
    const root = radioRootRef.current
    if (!root) return
    root.traverse((obj) => {
      if (obj === needleRef.current) return
      obj.updateMatrix()
      obj.matrixAutoUpdate = false
    })
  }, [])

  useFrame((_, delta) => {
    const highlightNow = hoveredRef.current && interactive
    const targetGlow = !menuOpen && highlightNow ? 1 : 0
    const targetDial = radioPlaying ? 1 : 0
    const count = Math.max(1, RADIO_TRACKS.length)
    const idx = ((trackIndex % count) + count) % count
    const targetNeedleX = count === 1 ? 0 : -0.022 + (idx / (count - 1)) * 0.044
    const showOutline = !menuOpen && interactive && (highlightNow || glowRef.current > 0.01)

    const settled = settledStateRef.current
    if (
      settled.valid &&
      settled.targetGlow === targetGlow &&
      settled.targetDial === targetDial &&
      settled.targetNeedleX === targetNeedleX &&
      settled.showOutline === showOutline
    ) {
      return
    }

    const dt = Math.min(delta, 0.05)
    const blend = reducedMotion ? 1 : 1 - Math.exp(-12 * dt)

    // Hover outline highlight animation
    if (menuOpen || !interactive) {
      glowRef.current = 0
    } else if (reducedMotion) {
      glowRef.current = targetGlow
    } else {
      glowRef.current += (targetGlow - glowRef.current) * blend
      if (Math.abs(glowRef.current - targetGlow) < 0.0005) {
        glowRef.current = targetGlow
      }
    }

    const g = glowRef.current
    const outlineVisibleNow = !menuOpen && interactive && (highlightNow || g > 0.01)

    if (hullRef.current && hullMatRef.current) {
      hullRef.current.visible = outlineVisibleNow
      if (outlineVisibleNow) {
        hullMatRef.current.opacity = 0.72 * g
        hullMatRef.current.color.copy(GLOW_BASE_COLOR).multiplyScalar(1.25 + 0.15 * g)
      }
    }

    if (rimRef.current && rimMatRef.current) {
      rimRef.current.visible = outlineVisibleNow
      if (outlineVisibleNow) {
        rimMatRef.current.opacity = 0.92 * g
        rimMatRef.current.color.copy(GLOW_BASE_COLOR).multiplyScalar(1.38 + 0.18 * g)
      }
    }

    // Backlit tuning dial & status LED warmth
    if (reducedMotion) {
      dialEnergyRef.current = targetDial
    } else {
      dialEnergyRef.current += (targetDial - dialEnergyRef.current) * blend
      if (Math.abs(dialEnergyRef.current - targetDial) < 0.0005) {
        dialEnergyRef.current = targetDial
      }
    }
    const d = dialEnergyRef.current
    const dialActive = d > 0.15

    if (dialMatRef.current) {
      dialMatRef.current.emissiveIntensity = 0.08 + d * 1.38
      if (dialHexActiveRef.current !== dialActive) {
        dialHexActiveRef.current = dialActive
        dialMatRef.current.emissive.setHex(dialActive ? 0xffba63 : 0x4a3628)
      }
    }

    if (ledMatRef.current) {
      ledMatRef.current.emissiveIntensity = 0.15 + d * 1.65
      if (ledHexActiveRef.current !== dialActive) {
        ledHexActiveRef.current = dialActive
        ledMatRef.current.emissive.setHex(dialActive ? 0xff9838 : 0x4a3628)
      }
    }

    // Tuning needle shifts cleanly per trackIndex
    let needleSettled = true
    if (needleRef.current) {
      if (reducedMotion) {
        needleRef.current.position.x = targetNeedleX
      } else {
        needleRef.current.position.x += (targetNeedleX - needleRef.current.position.x) * blend
        if (Math.abs(needleRef.current.position.x - targetNeedleX) < 0.0001) {
          needleRef.current.position.x = targetNeedleX
        } else {
          needleSettled = false
        }
      }
    }

    if (
      glowRef.current === targetGlow &&
      dialEnergyRef.current === targetDial &&
      needleSettled
    ) {
      settled.valid = true
      settled.targetGlow = targetGlow
      settled.targetDial = targetDial
      settled.targetNeedleX = targetNeedleX
      settled.showOutline = outlineVisibleNow
    } else {
      settled.valid = false
    }
  })

  const handlePointerOver = (e) => {
    if (e.pointerType === 'touch') return
    if (!interactive) return
    if (e.object?.uuid) {
      hoveredObjectsRef.current.add(e.object.uuid)
    }
    hoveredRef.current = true
    syncHoverReport(true)
  }

  const handlePointerOut = (e) => {
    if (e.pointerType === 'touch') return
    if (e?.object?.uuid) {
      hoveredObjectsRef.current.delete(e.object.uuid)
    }
    if (hoveredObjectsRef.current.size === 0) {
      hoveredRef.current = false
      syncHoverReport(false)
    }
  }

  const handleBodyClick = (e) => {
    e.stopPropagation()
    if (interactive) {
      onToggleRadio?.()
    }
  }

  const handleNextClick = (e) => {
    e.stopPropagation()
    if (interactive) {
      onNextTrack?.()
    }
  }

  const cabinetCenterY = FOOT_H + CABINET_H / 2
  const frontZ = CABINET_D / 2

  return (
    <group
      ref={radioRootRef}
      name="CounterRadio"
      position={RADIO_POSITION}
      rotation={RADIO_ROTATION}
    >
      {/* Counter contact shadow (non-raycasted, offset cleanly to avoid z-fighting) */}
      <mesh
        position={[0, 0.001, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        raycast={NO_RAYCAST}
      >
        <planeGeometry args={[0.19, 0.13]} />
        <meshBasicMaterial
          map={textures?.contactShadow || null}
          color="#0a0604"
          transparent
          opacity={0.54}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-1}
        />
      </mesh>

      {/* Interactive radio assembly */}
      <group position={[0, cabinetCenterY, 0]}>
        {/* Invisible cabinet-scoped hit-proxy (does NOT enclose RadioNextButton) */}
        <mesh
          name="RadioHitProxy"
          geometry={staticGeos.hitProxyGeo}
          material={assets.hitProxyMat}
          raycast={interactive ? THREE.Mesh.prototype.raycast : NO_RAYCAST}
          onClick={handleBodyClick}
          onPointerOver={handlePointerOver}
          onPointerOut={handlePointerOut}
        />

        {/* Warm wooden cabinet body (contactShadow already baked on counter) */}
        <mesh
          geometry={staticGeos.cabinetGeo}
          material={assets.cabinetMat}
          castShadow={false}
          receiveShadow
          raycast={NO_RAYCAST}
        />

        {/* Merged static brass & steel hardware (feet, grille bezel/louvers, dial bezel, knob trim, button, antenna) */}
        <mesh
          geometry={staticGeos.radioMetalStaticGeo}
          material={assets.radioMetalMat}
          raycast={NO_RAYCAST}
        />

        {/* Merged static Bakelite & speaker grille cloth */}
        <mesh
          geometry={staticGeos.radioDarkDetailsGeo}
          material={assets.radioDarkDetailsMat}
          raycast={NO_RAYCAST}
        />

        {/* Backlit Tuning Dial Window (Upper-Left Front Face) */}
        <group position={[-0.014, 0.024, frontZ + 0.0008]}>
          {/* Glowing frequency scale */}
          <mesh position={[0, 0, 0.0012]} raycast={NO_RAYCAST}>
            <planeGeometry args={[0.078, 0.019]} />
            <meshStandardMaterial
              ref={dialMatRef}
              map={staticGeos.dialScaleTex}
              color={radioPlaying ? '#ffe7bc' : '#735a44'}
              emissive="#ffba63"
              emissiveIntensity={radioPlaying ? 1.46 : 0.08}
              roughness={0.28}
              toneMapped={false}
            />
          </mesh>
          {/* Moving tuning needle */}
          <mesh ref={needleRef} position={[-0.022, 0, 0.002]} raycast={NO_RAYCAST}>
            <boxGeometry args={[0.0018, 0.017, 0.001]} />
            <meshBasicMaterial color="#e84b26" toneMapped={false} />
          </mesh>
        </group>

        {/* Tiny amber power/play status jewel */}
        <mesh position={[0.044, 0.024, frontZ + 0.0014]} raycast={NO_RAYCAST}>
          <sphereGeometry args={[0.0026, 10, 8]} />
          <meshStandardMaterial
            ref={ledMatRef}
            color="#ffba63"
            emissive="#ff9838"
            emissiveIntensity={radioPlaying ? 1.8 : 0.15}
            roughness={0.2}
            toneMapped={false}
          />
        </mesh>

        {/* Distinct Clickable Track-Skip Button Hit-Proxy on Top-Right Bezel */}
        <mesh
          name="RadioNextButton"
          position={[0.042, CABINET_H / 2 + 0.0042, 0.008]}
          geometry={staticGeos.nextButtonHitGeo}
          material={assets.hitProxyMat}
          raycast={interactive ? THREE.Mesh.prototype.raycast : NO_RAYCAST}
          onClick={handleNextClick}
          onPointerOver={handlePointerOver}
          onPointerOut={handlePointerOut}
        />

        {/* Glowing Hover Outer Border: BackSide Expanded Silhouette Hull */}
        <mesh
          ref={hullRef}
          geometry={staticGeos.outlineHullGeo}
          scale={[1.075, 1.085, 1.095]}
          visible={false}
          raycast={NO_RAYCAST}
        >
          <meshBasicMaterial
            ref={hullMatRef}
            color="#ffbd63"
            side={THREE.BackSide}
            transparent
            opacity={0}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>

        {/* Glowing Hover Outer Border: Crisp Front Perimeter Bevel Rim */}
        <mesh
          ref={rimRef}
          geometry={staticGeos.frontRimGeo}
          position={[0, 0, frontZ + 0.0015]}
          visible={false}
          raycast={NO_RAYCAST}
        >
          <meshBasicMaterial
            ref={rimMatRef}
            color="#ffbd63"
            transparent
            opacity={0}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      </group>
    </group>
  )
}

export default memo(CounterRadio)
