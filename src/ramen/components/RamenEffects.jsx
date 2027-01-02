import { forwardRef, memo, useEffect, useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import { EffectComposer, Bloom, ToneMapping, Vignette } from '@react-three/postprocessing'
import { BlendFunction, Effect, ToneMappingMode } from 'postprocessing'
import { HalfFloatType, Uniform, UnsignedByteType } from 'three'

const ANIME_GRADE_FRAGMENT = /* glsl */ `
uniform float uShadowLift;
uniform float uWarmth;
uniform float uSaturation;
uniform float uContrast;

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 col = inputColor.rgb;
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));

  // Midnight-indigo shadows, subtle crimson midtone warmth, golden-amber highlights
  float shadowMask = 1.0 - smoothstep(0.02, 0.42, luma);
  float midMask = smoothstep(0.12, 0.48, luma) * (1.0 - smoothstep(0.48, 0.85, luma));
  float hiMask = smoothstep(0.50, 0.96, luma);

  vec3 indigoTint = vec3(0.032, 0.052, 0.118) * uShadowLift;
  vec3 crimsonMid = vec3(0.036, 0.008, 0.012) * uWarmth;
  vec3 amberHi = vec3(0.068, 0.034, -0.018) * uWarmth;

  col += indigoTint * shadowMask;
  col += crimsonMid * midMask;
  col += amberHi * hiMask;

  // Filmic anime saturation boost
  float postLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(postLuma), col, uSaturation);

  // Gentle cinematic S-curve contrast without crushing warm wood shadows
  vec3 curved = col * col * (3.0 - 2.0 * clamp(col, 0.0, 1.0));
  col = mix(col, curved, uContrast);

  outputColor = vec4(max(col, vec3(0.0)), inputColor.a);
}
`

class AnimeGradeEffectImpl extends Effect {
  constructor({
    shadowLift = 0.86,
    warmth = 0.92,
    saturation = 1.14,
    contrast = 0.16,
  } = {}) {
    super('AnimeGradeEffect', ANIME_GRADE_FRAGMENT, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map([
        ['uShadowLift', new Uniform(shadowLift)],
        ['uWarmth', new Uniform(warmth)],
        ['uSaturation', new Uniform(saturation)],
        ['uContrast', new Uniform(contrast)],
      ]),
    })
  }
}

const AnimeGrade = forwardRef(function AnimeGrade(props, ref) {
  const effect = useMemo(
    () =>
      new AnimeGradeEffectImpl({
        shadowLift: props.shadowLift,
        warmth: props.warmth,
        saturation: props.saturation,
        contrast: props.contrast,
      }),
    [props.shadowLift, props.warmth, props.saturation, props.contrast]
  )

  useEffect(() => {
    return () => {
      if (typeof effect.dispose === 'function') {
        effect.dispose()
      } else {
        Effect.prototype.dispose.call(effect)
      }
    }
  }, [effect])

  return <primitive ref={ref} object={effect} dispose={null} />
})

export default memo(function RamenEffects({ quality }) {
  const gl = useThree((s) => s.gl)
  const isMobile = Boolean(quality?.isMobile)
  const bloomIntensity = isMobile ? 0.48 : 0.62

  const frameBufferType = useMemo(() => {
    const rawGl = typeof gl?.getContext === 'function' ? gl.getContext() : null
    if (!rawGl) return HalfFloatType
    const supportsHalfFloat = Boolean(
      rawGl.getExtension('EXT_color_buffer_float') ||
        rawGl.getExtension('EXT_color_buffer_half_float')
    )
    return supportsHalfFloat ? HalfFloatType : UnsignedByteType
  }, [gl])

  return (
    <EffectComposer multisampling={0} frameBufferType={frameBufferType}>
      <Bloom
        mipmapBlur
        luminanceThreshold={1.04}
        luminanceSmoothing={0.25}
        intensity={bloomIntensity}
        radius={isMobile ? 0.58 : 0.68}
      />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <AnimeGrade
        shadowLift={0.86}
        warmth={0.92}
        saturation={1.14}
        contrast={0.16}
      />
      <Vignette
        eskil={false}
        offset={0.30}
        darkness={0.44}
      />
    </EffectComposer>
  )
})
