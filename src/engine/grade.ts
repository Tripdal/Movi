import { ShaderChunk } from 'three';

export interface Grade {
  exposure: number;
  /** Added to the dark parts, so shadows are never black. Linear red, green, blue. */
  shadows: [number, number, number];
  /** Multiplied into the bright parts. */
  highlights: [number, number, number];
  saturation: number;
  contrast: number;
}

/** Stands in for three's own custom tone mapping, so the same look works with and without after-effects. */
export function installGrade({ exposure, shadows, highlights, saturation, contrast }: Grade): void {
  const v = (a: number[]) => `vec3(${a.map((x) => x.toFixed(4)).join(',')})`;
  const start = ShaderChunk.tonemapping_pars_fragment.indexOf('vec3 CustomToneMapping');
  ShaderChunk.tonemapping_pars_fragment = `${ShaderChunk.tonemapping_pars_fragment.slice(0, start)}
  vec3 CustomToneMapping( vec3 color ) {
    color *= toneMappingExposure * ${exposure.toFixed(3)};
    // Bright colours keep their hue and roll off softly instead of breaking into plain white or yellow.
    float peak = max(color.r, max(color.g, color.b));
    float knee = 0.62;
    if (peak > knee) {
      float d = 1.0 - knee;
      float squeezed = 1.0 - d * d / (peak + d - knee);
      color *= squeezed / peak;
      color = mix(color, vec3(squeezed), (1.0 - 1.0 / (0.16 * (peak - squeezed) + 1.0)) * 0.9);
    }
    float grey = dot(color, vec3(0.2126, 0.7152, 0.0722));
    color = mix(vec3(grey), color, ${saturation.toFixed(3)});
    color = pow(max(color, 0.0) / 0.18, vec3(${contrast.toFixed(3)})) * 0.18;
    float dark = 1.0 - smoothstep(0.0, 0.16, grey);
    float bright = smoothstep(0.2, 0.9, grey);
    color += ${v(shadows)} * dark;
    color *= mix(vec3(1.0), ${v(highlights)}, bright);
    return clamp(color, 0.0, 1.0);
  }`;
}

export const GRADES: Record<'evening' | 'day' | 'warm' | 'sweet' | 'night' | 'fire' | 'cold', Grade> = {
  evening: { exposure: 1.12, shadows: [0.006, 0.008, 0.022], highlights: [1.04, 1.0, 0.93], saturation: 1.12, contrast: 1.06 },
  day: { exposure: 1.0, shadows: [0.008, 0.012, 0.024], highlights: [1.02, 1.0, 0.97], saturation: 1.1, contrast: 1.05 },
  warm: { exposure: 1.02, shadows: [0.020, 0.010, 0.016], highlights: [1.04, 1.0, 0.92], saturation: 1.12, contrast: 1.06 },
  sweet: { exposure: 1.02, shadows: [0.022, 0.010, 0.024], highlights: [1.02, 0.99, 1.0], saturation: 1.14, contrast: 1.02 },
  night: { exposure: 1.18, shadows: [0.004, 0.010, 0.026], highlights: [0.98, 1.0, 1.05], saturation: 1.16, contrast: 1.05 },
  fire: { exposure: 1.1, shadows: [0.020, 0.006, 0.012], highlights: [1.05, 0.99, 0.90], saturation: 1.14, contrast: 1.07 },
  cold: { exposure: 0.98, shadows: [0.008, 0.014, 0.034], highlights: [0.99, 1.0, 1.03], saturation: 1.1, contrast: 1.04 },
};
