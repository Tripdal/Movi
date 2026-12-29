import { BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial } from 'three';
import { wind } from './look';
import { seeded } from './scatter';

/** A sky full of stars that twinkle slowly. Move it along with the camera. */
export function createStars(count: number, colours: string[], seed = 5): Points {
  const random = seeded(seed);
  const place: number[] = [];
  const tint: number[] = [];
  const look: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = random() * Math.PI * 2;
    const y = 0.06 + random() ** 1.3 * 0.9;
    const r = Math.sqrt(1 - y * y);
    place.push(Math.cos(a) * r * 172, y * 172, Math.sin(a) * r * 172);
    tint.push(...new Color(colours[Math.floor(random() * colours.length)]!).toArray());
    look.push(random() ** 5 * 1.9 + 0.55, random() * 6.28);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(place), 3));
  geometry.setAttribute('tint', new BufferAttribute(new Float32Array(tint), 3));
  geometry.setAttribute('look', new BufferAttribute(new Float32Array(look), 2));
  const stars = new Points(geometry, new ShaderMaterial({
    uniforms: { time: wind.time },
    vertexShader: `attribute vec3 tint; attribute vec2 look; uniform float time; varying vec3 vTint;
      void main() {
        vTint = tint * (0.75 + 0.35 * sin(time * 0.9 + look.y)) * min(1.0, 0.45 + look.x * 0.5);
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = look.x * 460.0 * projectionMatrix[1][1] / -view.z;
      }`,
    fragmentShader: `varying vec3 vTint;
      void main() {
        vec2 p = abs(gl_PointCoord - 0.5) * 2.0;
        float a = max(1.0 - smoothstep(0.0, 0.55, length(p)), (1.0 - smoothstep(0.0, 1.0, p.x + p.y * 5.0)) * 0.8 + (1.0 - smoothstep(0.0, 1.0, p.y + p.x * 5.0)) * 0.8);
        if (a < 0.02) discard;
        gl_FragColor = vec4(vTint * 1.2, min(1.0, a));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, fog: false,
  }));
  stars.renderOrder = -9.5;
  stars.frustumCulled = false;
  return stars;
}
