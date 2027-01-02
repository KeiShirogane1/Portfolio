import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const MAX_MOTES = 160
const NO_RAYCAST = () => null

const SHAFT_SPECS = [
  {
    id: 'overheadLamp',
    pos: [-0.38, 3.40, 0.92],
    rot: [0.24, 0, 0.16],
    topR: 0.085,
    botR: 0.66,
    height: 1.98,
    color: '#ffc070',
    intensity: 0.18,
  },
  {
    id: 'moonlightTorii',
    pos: [0.55, 3.35, 1.05],
    rot: [-0.22, 0, -0.26],
    topR: 0.14,
    botR: 0.78,
    height: 2.60,
    color: '#7da8ff',
    intensity: 0.11,
  },
  {
    id: 'frontLantern',
    pos: [-0.14, 1.50, -1.48],
    rot: [0, 0, 0],
    topR: 0.11,
    botR: 0.48,
    height: 0.96,
    color: '#ff4b24',
    intensity: 0.15,
  },
  {
    id: 'kitchenHood',
    pos: [1.06, 1.68, -2.52],
    rot: [0, 0, 0],
    topR: 0.10,
    botR: 0.19,
    height: 0.72,
    color: '#ffd28e',
    intensity: 0.10,
  },
  {
    id: 'pendantFront',
    pos: [0.06, 1.94, -1.78],
    rot: [0, 0, 0],
    topR: 0.08,
    botR: 0.34,
    height: 0.86,
    color: '#ffcf82',
    intensity: 0.09,
  },
  {
    id: 'pendantBack',
    pos: [0.06, 1.94, -3.18],
    rot: [0, 0, 0],
    topR: 0.08,
    botR: 0.34,
    height: 0.86,
    color: '#ffcf82',
    intensity: 0.09,
  },
]

const VERTEX_SHADER = /* glsl */ `
  attribute vec3 aColor;
  attribute float aIntensity;
  attribute vec3 aCenter;
  uniform vec3 uCamPos;

  varying vec2 vUv;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;
  varying vec3 vColor;
  varying float vIntensity;
  varying float vCamFade;

  void main() {
    vUv = uv;
    vColor = aColor;
    vIntensity = aIntensity;
    vCamFade = smoothstep(0.45, 1.35, distance(aCenter, uCamPos));
    vViewNormal = normalize(normalMatrix * normal);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vViewDir = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`

const FRAGMENT_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;
  varying vec3 vColor;
  varying float vIntensity;
  varying float vCamFade;

  void main() {
    float ndotv = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
    float fresnel = pow(clamp(ndotv, 0.0, 1.0), 2.2);

    float vFade = smoothstep(0.0, 0.36, vUv.y) * smoothstep(1.0, 0.86, vUv.y) * mix(0.32, 1.0, vUv.y);

    float alpha = clamp(fresnel * vFade * vCamFade, 0.0, 1.0);
    gl_FragColor = vec4(vColor * vIntensity, alpha);
  }
`

const SCRATCH_OBJ = new THREE.Object3D()
const SCRATCH_COLOR = new THREE.Color()

function createMoteSeeds() {
  const seeds = []
  let state = 48271
  const rand = () => {
    state = (state * 16807) % 2147483647
    return (state - 1) / 2147483646
  }

  for (let i = 0; i < MAX_MOTES; i += 1) {
    const zone = i % 3
    let x = 0
    let y = 1.0
    let z = 0
    let palette = 0

    if (zone === 0) {
      // Exterior bookshelf & overhead lamp shaft air
      x = -1.85 + rand() * 3.70
      y = 0.35 + rand() * 2.85
      z = -0.15 + rand() * 1.45
      palette = rand() > 0.32 ? 0 : 2
    } else if (zone === 1) {
      // Expanded interior alley, sake shelf, fairy glow & chochin corridor
      x = -1.06 + rand() * 2.12
      y = 0.35 + rand() * 2.02
      z = -5.40 + rand() * 4.45
      palette = rand() > 0.42 ? 1 : 2
    } else {
      // Open kitchen hearth, broth pots, prep station & hood light
      x = 0.32 + rand() * 0.80
      y = 0.72 + rand() * 1.18
      z = -3.65 + rand() * 2.05
      palette = rand() > 0.35 ? 1 : 0
    }

    seeds.push({
      baseX: x,
      baseY: y,
      baseZ: z,
      size: 0.011 + rand() * 0.018,
      driftAmpX: 0.03 + rand() * 0.07,
      driftAmpZ: 0.03 + rand() * 0.07,
      riseSpan: 0.18 + rand() * 0.32,
      speed: 0.14 + rand() * 0.22,
      phase: rand() * Math.PI * 2,
      twinkleSpeed: 1.2 + rand() * 2.4,
      palette,
    })
  }
  return seeds
}

function VolumetricShafts({ textures, reducedMotion = false, quality, interiorActiveRef }) {
  const rootRef = useRef(null)
  const motesRef = useRef(null)
  const simTimeRef = useRef(0)
  const lastUploadRef = useRef({
    valid: false,
    activeCount: -1,
    pos: new THREE.Vector3(),
    quat: new THREE.Quaternion(),
  })

  const activeMotes = Math.min(MAX_MOTES, Math.max(0, quality?.moteCount ?? 48))

  const mergedShafts = useMemo(() => {
    const mat4 = new THREE.Matrix4()
    const quat = new THREE.Quaternion()
    const euler = new THREE.Euler()
    const posVec = new THREE.Vector3()
    const scaleVec = new THREE.Vector3(1, 1, 1)
    const color = new THREE.Color()
    const geos = []

    for (let i = 0; i < SHAFT_SPECS.length; i += 1) {
      const spec = SHAFT_SPECS[i]
      const g = new THREE.CylinderGeometry(spec.topR, spec.botR, spec.height, 18, 1, true)
      g.translate(0, -spec.height / 2, 0)

      posVec.set(spec.pos[0], spec.pos[1], spec.pos[2])
      euler.set(spec.rot[0], spec.rot[1], spec.rot[2], 'XYZ')
      quat.setFromEuler(euler)
      mat4.compose(posVec, quat, scaleVec)
      g.applyMatrix4(mat4)

      color.set(spec.color)
      const cx = spec.pos[0]
      const cy = spec.pos[1] - spec.height * 0.45
      const cz = spec.pos[2]

      const count = g.attributes.position.count
      const aColor = new Float32Array(count * 3)
      const aIntensity = new Float32Array(count)
      const aCenter = new Float32Array(count * 3)
      for (let v = 0; v < count; v += 1) {
        const b3 = v * 3
        aColor[b3] = color.r
        aColor[b3 + 1] = color.g
        aColor[b3 + 2] = color.b
        aIntensity[v] = spec.intensity
        aCenter[b3] = cx
        aCenter[b3 + 1] = cy
        aCenter[b3 + 2] = cz
      }
      g.setAttribute('aColor', new THREE.BufferAttribute(aColor, 3))
      g.setAttribute('aIntensity', new THREE.BufferAttribute(aIntensity, 1))
      g.setAttribute('aCenter', new THREE.BufferAttribute(aCenter, 3))
      geos.push(g)
    }

    const geo = mergeGeometries(geos, false)
    for (let i = 0; i < geos.length; i += 1) {
      geos[i].dispose()
    }

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uCamPos: { value: new THREE.Vector3(0, 1.45, 2.08) },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      side: THREE.FrontSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    })

    return { geo, mat }
  }, [])

  const moteSeeds = useMemo(() => createMoteSeeds(), [])
  const moteGeo = useMemo(() => new THREE.PlaneGeometry(1, 1), [])
  const moteMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: textures?.emberMote || textures?.steamWisp || null,
        color: '#ffffff',
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [textures]
  )

  useEffect(() => {
    return () => {
      mergedShafts.geo.dispose()
      mergedShafts.mat.dispose()
    }
  }, [mergedShafts])

  useEffect(() => {
    return () => {
      moteGeo.dispose()
      moteMat.dispose()
    }
  }, [moteGeo, moteMat])

  useEffect(() => {
    const mesh = motesRef.current
    if (!mesh) return

    mesh.count = activeMotes
    for (let i = 0; i < MAX_MOTES; i += 1) {
      const m = moteSeeds[i]
      if (m.palette === 0) {
        SCRATCH_COLOR.set('#f0b868') // warm gold
      } else if (m.palette === 1) {
        SCRATCH_COLOR.set('#e68658') // warm amber ember
      } else {
        SCRATCH_COLOR.set('#f2a892') // sakura-warm peach ember
      }
      mesh.setColorAt(i, SCRATCH_COLOR)
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    lastUploadRef.current.valid = false
  }, [activeMotes, moteSeeds])

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    root.traverse((obj) => {
      obj.updateMatrix()
      obj.matrixAutoUpdate = false
    })
  }, [])

  useFrame((state, delta) => {
    if (interiorActiveRef && !interiorActiveRef.current) return
    if (rootRef.current && !rootRef.current.visible) return

    const dt = Math.min(delta, 0.05)
    if (!reducedMotion) {
      simTimeRef.current += dt
      lastUploadRef.current.valid = false
    } else if (simTimeRef.current === 0) {
      simTimeRef.current = 0.5
    }

    const t = simTimeRef.current
    const camPos = state.camera.position
    const camQuat = state.camera.quaternion
    const lastUpload = lastUploadRef.current

    if (
      reducedMotion &&
      lastUpload.valid &&
      lastUpload.activeCount === activeMotes &&
      lastUpload.pos.distanceToSquared(camPos) < 1e-9 &&
      Math.abs(lastUpload.quat.dot(camQuat)) > 0.9999999
    ) {
      return
    }

    // Update merged volumetric shaft camera position uniform (proximity fade evaluated per-cone in vertex shader)
    mergedShafts.mat.uniforms.uCamPos.value.copy(camPos)

    // Update floating golden dust & hearth ember motes
    const mesh = motesRef.current
    if (mesh && activeMotes > 0) {
      mesh.count = activeMotes
      for (let i = 0; i < activeMotes; i += 1) {
        const m = moteSeeds[i]
        const cycle = (t * m.speed + m.phase * 0.15915) % 1
        const fade = Math.sin(cycle * Math.PI)
        const twinkle = 0.72 + 0.28 * Math.sin(t * m.twinkleSpeed + m.phase)
        const s = m.size * fade * twinkle

        const dx = Math.sin(t * 0.7 + m.phase) * m.driftAmpX
        const dz = Math.cos(t * 0.62 + m.phase * 1.3) * m.driftAmpZ
        const dy = cycle * m.riseSpan

        SCRATCH_OBJ.position.set(m.baseX + dx, m.baseY + dy, m.baseZ + dz)
        SCRATCH_OBJ.quaternion.copy(camQuat)
        SCRATCH_OBJ.scale.setScalar(Math.max(0.0001, s))
        SCRATCH_OBJ.updateMatrix()
        mesh.setMatrixAt(i, SCRATCH_OBJ.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    }

    if (reducedMotion) {
      lastUpload.valid = true
      lastUpload.activeCount = activeMotes
      lastUpload.pos.copy(camPos)
      lastUpload.quat.copy(camQuat)
    } else {
      lastUpload.valid = false
    }
  })

  return (
    <group ref={rootRef} name="VolumetricShafts">
      <mesh
        name="VolumetricShaftsMerged"
        geometry={mergedShafts.geo}
        material={mergedShafts.mat}
        renderOrder={2}
        raycast={NO_RAYCAST}
      />

      <instancedMesh
        ref={motesRef}
        name="GoldenEmberMotes"
        args={[moteGeo, moteMat, MAX_MOTES]}
        renderOrder={3}
        raycast={NO_RAYCAST}
        frustumCulled={false}
      />
    </group>
  )
}

export default memo(VolumetricShafts)
