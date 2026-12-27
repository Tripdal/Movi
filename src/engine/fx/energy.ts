import { AdditiveBlending, Color, DoubleSide, IcosahedronGeometry, Mesh, PlaneGeometry, ShaderMaterial, SphereGeometry, type BufferGeometry, type ColorRepresentation } from 'three';

const NOISE = `
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }`;
const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
const VERTEX = `varying vec3 vAt; varying vec3 vNormalV; varying vec3 vEye; varying vec2 vUv; uniform float time; uniform float wobble;
  ${NOISE}
  void main() {
    vAt = position; vUv = uv;
    vec3 p = position + normal * (noise(position * 3.0 + time * 2.4) - 0.5) * wobble;
    vec4 v = modelViewMatrix * vec4(p, 1.0);
    vNormalV = normalize(normalMatrix * normal); vEye = normalize(-v.xyz);
    gl_Position = projectionMatrix * v;
  }`;

export type Energy = Mesh<BufferGeometry, ShaderMaterial>;

function energy(geometry: BufferGeometry, colour: ColorRepresentation, spark: ColorRepresentation, fragment: string, wobble = 0): Energy {
  const mesh = new Mesh(geometry, new ShaderMaterial({
    uniforms: { time: { value: 0 }, colour: { value: new Color(colour) }, spark: { value: new Color(spark) }, power: { value: 1 }, wobble: { value: wobble } },
    vertexShader: VERTEX,
    fragmentShader: `varying vec3 vAt; varying vec3 vNormalV; varying vec3 vEye; varying vec2 vUv; uniform float time; uniform vec3 colour; uniform vec3 spark; uniform float power;
      ${NOISE}
      void main() { ${fragment} ${OUT} }`,
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
  }));
  mesh.renderOrder = 10;
  mesh.frustumCulled = false;
  return mesh;
}

/** A ball of living light with a bright heart. */
export const orb = (radius: number, colour: ColorRepresentation, spark: ColorRepresentation): Energy =>
  energy(new IcosahedronGeometry(radius, 5), colour, spark, `
    float face = clamp(dot(normalize(vNormalV), vEye), 0.0, 1.0);
    float n = noise(vAt * 14.0 + vec3(0.0, -time * 3.0, time));
    float heart = smoothstep(0.25, 1.0, face + n * 0.35);
    gl_FragColor = vec4(mix(colour * 1.4, spark * 2.6, heart), (0.25 + heart) * smoothstep(0.0, 0.45, face) * power);`, radius * 0.7);

/** A bubble of protection. Its light runs along the rim and in soft waves over the surface. */
export const bubble = (radius: number, colour: ColorRepresentation, spark: ColorRepresentation): Energy =>
  energy(new SphereGeometry(radius, 48, 32), colour, spark, `
    float edge = 1.0 - abs(dot(normalize(vNormalV), vEye));
    vec3 p = normalize(vAt);
    float waves = smoothstep(0.90, 1.0, sin(p.y * 16.0 - time * 2.5 + 3.0 * noise(p * 3.0 + time * 0.4)));
    float veins = smoothstep(0.06, 0.0, abs(noise(p * 5.0 + time * 0.25) - 0.5));
    float a = pow(edge, 2.6) * 1.1 + waves * 0.10 + veins * 0.16 * edge;
    gl_FragColor = vec4(mix(colour, spark, pow(edge, 4.0)) * 1.4, a * power);`, 0.03);

/** A flat ring on the ground that runs outwards. `power` 1 to 0 is its life. */
export const shockRing = (colour: ColorRepresentation, spark: ColorRepresentation): Energy =>
  energy(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), colour, spark, `
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p), a = atan(p.y, p.x);
    float rough = noise(vec3(cos(a) * 3.0, sin(a) * 3.0, time * 1.5)) * 0.10;
    float band = smoothstep(0.55, 0.88, r + rough) * smoothstep(0.98, 0.90, r + rough * 0.3);
    gl_FragColor = vec4(mix(colour, spark, band) * 1.6, (band + 0.18 * smoothstep(0.0, 0.9, r) * step(r, 0.92)) * power);`);

/** The place where an attack will land. It fills up while time runs out. `power` is how full it is. */
export const target = (colour: ColorRepresentation): Energy => {
  const mesh = energy(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), colour, '#ffffff', `
    float r = length(vUv * 2.0 - 1.0);
    float a = atan(vUv.y - 0.5, vUv.x - 0.5);
    float rim = smoothstep(0.80, 0.85, r) * smoothstep(1.0, 0.95, r) * (0.55 + 0.45 * step(0.0, sin(a * 12.0 + time * 2.0)));
    float fill = smoothstep(power, power - 0.06, r) * step(r, 0.82);
    gl_FragColor = vec4(mix(colour, spark, rim), max(rim * 0.95, fill * 0.6) * step(r, 1.0));`);
  mesh.material.blending = 1;
  return mesh;
};

/** A dark burnt mark that fades. `power` is its strength. */
export const scorch = (colour: ColorRepresentation): Energy => {
  const mesh = energy(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), colour, '#000000', `
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p) + (noise(vec3(p * 5.0, 1.0)) - 0.5) * 0.55;
    gl_FragColor = vec4(colour, smoothstep(0.85, 0.25, r) * power);`);
  mesh.material.blending = 1;
  mesh.renderOrder = 2;
  return mesh;
};
