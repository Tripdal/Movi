import {
  BufferAttribute, BufferGeometry, Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, Matrix4, MeshStandardMaterial, type Object3D, RepeatWrapping, SkinnedMesh, Vector3, Vector4,
} from 'three';
import { patch, wind } from './look';
import { seeded } from './scatter';

const SIZE = 256;
let strands: DataTexture | null = null;

/** A repeating field of hairs. Red is how high a hair still is at this place, green is a different tone for each hair. */
function strandTexture(): DataTexture {
  if (strands) return strands;
  const random = seeded(8);
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < 4200; i++) {
    const [cx, cy] = [random() * SIZE, random() * SIZE];
    const [height, tone, radius] = [0.55 + random() * 0.45, random() * 255, 2.3 + random() * 1.7];
    for (let y = Math.floor(cy - radius); y <= cy + radius; y++) {
      for (let x = Math.floor(cx - radius); x <= cx + radius; x++) {
        const share = 1 - Math.hypot(x - cx, y - cy) / radius;
        if (share <= 0) continue;
        const at = (((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)) * 4;
        const value = 255 * height * Math.min(1, share * 1.6);
        if (value <= data[at]!) continue;
        data[at] = value;
        data[at + 1] = tone;
        data[at + 3] = 255;
      }
    }
  }
  strands = new DataTexture(data, SIZE, SIZE);
  strands.wrapS = strands.wrapT = RepeatWrapping;
  strands.magFilter = LinearFilter;
  strands.minFilter = LinearMipmapLinearFilter;
  strands.generateMipmaps = true;
  strands.needsUpdate = true;
  return strands;
}

/** Up to this many places can be muddy at the same time. */
export const SPOTS = 6;

const COMMON = `
  uniform sampler2D strands; uniform vec4 spots[${SPOTS}]; uniform float wet;
  varying vec3 vRest; varying vec3 vRestNormal; varying float vHeight; varying float vFur;
  vec2 hairPlace() {
    vec3 a = abs(vRestNormal);
    vec2 p = a.x > a.y && a.x > a.z ? vRest.zy : a.y > a.z ? vRest.xz : vRest.xy;
    return p * 6.2;
  }
  float mudAt(vec3 p) {
    float ragged = sin(p.x * 95.0 + p.y * 40.0) * 0.006 + sin(p.y * 120.0 - p.z * 70.0) * 0.005;
    float mud = 0.0;
    for (int i = 0; i < ${SPOTS}; i++) mud = max(mud, smoothstep(0.0, 0.012, spots[i].w - distance(p, spots[i].xyz) + ragged * step(0.001, spots[i].w)));
    return mud;
  }`;

/**
 * Fur made of thin layers around the body. Each layer keeps only the hairs that are long enough. The hairs hang down a
 * little, move in the wind and are pushed aside by hands. The length comes from the fourth colour value of the model.
 */
export class Fur {
  readonly mesh: SkinnedMesh | null;
  /** Hands in the space of the model: place and, in w, how strongly they press. */
  readonly hands = [new Vector4(0, -9, 0, 0), new Vector4(0, -9, 0, 0)];
  /** Where each hand is moving to, in metres per second. */
  readonly strokes = [new Vector3(), new Vector3()];
  /** Muddy places on the resting body: middle and radius. */
  readonly spots = Array.from({ length: SPOTS }, () => new Vector4(0, -9, 0, 0));
  private readonly uniforms;
  private readonly perLayer: number;

  constructor(body: SkinnedMesh, { length, most = 16, tip = '#fff4dc' }: { length: number; most?: number; tip?: string }) {
    const material = body.material as MeshStandardMaterial;
    addRest(body);
    this.uniforms = {
      strands: { value: strandTexture() }, layers: { value: most }, furLength: { value: length }, hands: { value: this.hands }, strokes: { value: this.strokes },
      spots: { value: this.spots }, wet: { value: 0 }, windTime: wind.time, tip: { value: new Color(tip) },
    };
    const share = (shader: { uniforms: object }) => Object.assign(shader.uniforms, this.uniforms);
    // The skin below shows the same hairs from above, so the weakest devices see soft fur as well.
    patch(material, 'fur-skin', (shader) => {
      share(shader);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 rest; varying vec3 vRest; varying vec3 vRestNormal; varying float vHeight; varying float vFur;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest; vRestNormal = normal; vHeight = 0.0; vFur = color.a;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>${COMMON}`).replace('#include <color_fragment>', `#include <color_fragment>
        vec4 hair = texture2D(strands, hairPlace() * 0.72);
        diffuseColor.rgb *= mix(1.0, 0.80 + 0.26 * hair.r + 0.10 * (hair.g - 0.5), min(1.0, vFur * 1.6));
        float mud = mudAt(vRest);
        diffuseColor.rgb = mix(diffuseColor.rgb * mix(1.0, 0.72, wet), vec3(0.115, 0.055, 0.022), mud);`);
    });
    this.perLayer = 0;
    this.mesh = null;
    if (length <= 0) return;

    const [geometry, count] = shells(body.geometry, most);
    this.perLayer = count;
    const coat = new MeshStandardMaterial({ name: 'coat', roughness: 1, vertexColors: true, envMapIntensity: material.envMapIntensity });
    patch(coat, 'fur-coat', (shader) => {
      share(shader);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          attribute float layer; attribute vec3 rest; uniform float layers; uniform float furLength; uniform vec4 hands[2]; uniform vec3 strokes[2]; uniform float windTime;
          uniform float wet;
          varying vec3 vRest; varying vec3 vRestNormal; varying float vHeight; varying float vFur;`)
        .replace('#include <skinning_vertex>', `#include <skinning_vertex>
          vRest = rest; vRestNormal = normal; vFur = color.a;
          vHeight = (layer + 1.0) / layers;
          vec3 up = normalize(objectNormal);
          vec3 lay = vec3(sin(windTime * 1.7 + rest.y * 9.0) * 0.10, -0.55, -0.12);
          float pressed = 0.0;
          for (int i = 0; i < 2; i++) {
            float near = hands[i].w * (1.0 - smoothstep(0.03, 0.15, distance(transformed, hands[i].xyz)));
            pressed = max(pressed, near);
            lay += strokes[i] * near * 1.3;
          }
          lay -= up * dot(lay, up);
          float bend = min(1.3, length(lay));
          lay = bend > 0.001 ? normalize(lay) * bend : vec3(0.0);
          transformed += (up * (1.0 - 0.45 * pressed - 0.35 * wet) + lay * vHeight) * vHeight * furLength * vFur;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>${COMMON}\nuniform vec3 tip;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec4 hair = texture2D(strands, hairPlace());
          if (vFur < 0.06 || hair.r < vHeight * 0.92 + 0.05) discard;
          float mud = mudAt(vRest);
          diffuseColor.rgb *= mix(0.62, 1.10, vHeight) * (0.90 + 0.20 * hair.g);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.6 + tip * 0.4, vHeight * vHeight * 0.35 * (1.0 - wet));
          diffuseColor.rgb = mix(diffuseColor.rgb * mix(1.0, 0.7, wet), vec3(0.13, 0.062, 0.026) * (0.7 + 0.6 * vHeight), mud);`)
        // Light shines through the ends of the hairs when the sun is behind them.
        .replace('#include <opaque_fragment>', `
          float edge = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.0);
          #if NUM_DIR_LIGHTS > 0
            float through = pow(clamp(dot(normalize(vViewPosition), -directionalLights[0].direction) * 0.5 + 0.5, 0.0, 1.0), 2.0);
            outgoingLight += directionalLights[0].color * diffuseColor.rgb * edge * (0.05 + 0.30 * through) * vHeight;
          #endif
          #include <opaque_fragment>`);
    });
    const mesh = new SkinnedMesh(geometry, coat);
    mesh.bind(body.skeleton, body.bindMatrix);
    mesh.position.copy(body.position);
    mesh.quaternion.copy(body.quaternion);
    mesh.scale.copy(body.scale);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    body.parent!.add(mesh);
    this.mesh = mesh;
    this.layers = most;
  }

  /** More layers look softer and cost more. 0 leaves only the painted skin. */
  set layers(count: number) {
    if (!this.mesh) return;
    this.mesh.visible = count > 0;
    this.uniforms.layers.value = Math.max(1, count);
    this.mesh.geometry.setDrawRange(0, this.perLayer * count);
  }

  set wet(share: number) {
    this.uniforms.wet.value = share;
  }

  get wetness(): number {
    return this.uniforms.wet.value;
  }

  set length(metres: number) {
    this.uniforms.furLength.value = metres;
  }
}

/** Packed models have their own units. `rest` is the place of every point on the resting body in metres. */
export function addRest(body: SkinnedMesh): BufferAttribute {
  const { geometry, skeleton } = body;
  const known = geometry.getAttribute('rest') as BufferAttribute | undefined;
  if (known) return known;
  const packed = geometry.getAttribute('position');
  const bone = skeleton.bones[0]!;
  let root: Object3D = bone;
  while (root.parent) root = root.parent;
  root.updateMatrixWorld(true);
  const toMetres = new Matrix4().multiplyMatrices(bone.matrixWorld, skeleton.boneInverses[0]!).multiply(body.bindMatrix);
  const places = new Float32Array(packed.count * 3);
  const p = new Vector3();
  for (let i = 0; i < packed.count; i++) p.fromBufferAttribute(packed, i).applyMatrix4(toMetres).toArray(places, i * 3);
  const rest = new BufferAttribute(places, 3);
  geometry.setAttribute('rest', rest);
  return rest;
}

/** The body, repeated once per layer from the inside to the outside, without the places that have no fur. */
function shells(source: BufferGeometry, count: number): [BufferGeometry, number] {
  const colour = source.getAttribute('color');
  const index = source.index!;
  const faces: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (corners.some((c) => colour.getW(c) > 0.05)) faces.push(...corners);
  }
  const points = source.getAttribute('position').count;
  const geometry = new BufferGeometry();
  for (const name of ['position', 'normal', 'color', 'skinIndex', 'skinWeight', 'rest']) {
    const from = source.getAttribute(name) as BufferAttribute;
    const size = from.itemSize;
    const whole = name === 'skinIndex';
    const once = whole ? new Uint16Array(points * size) : new Float32Array(points * size);
    for (let i = 0; i < points; i++) for (let k = 0; k < size; k++) once[i * size + k] = from.getComponent(i, k);
    const all = whole ? new Uint16Array(once.length * count) : new Float32Array(once.length * count);
    for (let l = 0; l < count; l++) all.set(once, l * once.length);
    geometry.setAttribute(name, new BufferAttribute(all, size));
  }
  const layer = new Float32Array(points * count);
  const triangles = new Uint32Array(faces.length * count);
  for (let l = 0; l < count; l++) {
    layer.fill(l, l * points, (l + 1) * points);
    for (let i = 0; i < faces.length; i++) triangles[l * faces.length + i] = faces[i]! + l * points;
  }
  geometry.setAttribute('layer', new BufferAttribute(layer, 1));
  geometry.setIndex(new BufferAttribute(triangles, 1));
  return [geometry, faces.length];
}
