import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, NormalBlending, Points, ShaderMaterial, Vector3, type ColorRepresentation, type Group,
} from 'three';
import { SPRITES, spriteTexture, type SpriteName } from './sprites';

export interface Burst {
  at: Vector3;
  count: number;
  sprite?: SpriteName;
  /** One or more colours, picked at random. */
  colour: ColorRepresentation | ColorRepresentation[];
  /** Metres. */
  size?: number;
  /** Size at the end of the life as a share of the size at the beginning. */
  grow?: number;
  life?: number;
  /** Metres per second in every direction, and an extra push. */
  speed?: number;
  push?: Vector3;
  spread?: number;
  gravity?: number;
  /** Share of the speed that is lost per second. */
  drag?: number;
  spin?: number;
  alpha?: number;
  /** Adds light instead of covering what is behind. */
  light?: boolean;
  /** Curls the movement, for magic and smoke. */
  swirl?: number;
}

const vertex = `
  attribute float size; attribute vec4 tint; attribute vec2 look;
  uniform float scale; varying vec4 vTint; varying vec2 vLook;
  void main() {
    vTint = tint; vLook = look;
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * view;
    gl_PointSize = min(size * scale / -view.z, 700.0);
  }`;
const fragment = `
  uniform sampler2D sprites; varying vec4 vTint; varying vec2 vLook;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float s = sin(vLook.y), c = cos(vLook.y);
    p = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
    if (max(abs(p.x), abs(p.y)) > 0.49) discard;
    vec2 cell = vec2(mod(vLook.x, 4.0), floor(vLook.x / 4.0));
    vec4 t = texture2D(sprites, (cell + p + 0.5) / 4.0);
    float a = t.a * vTint.a;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vTint.rgb * mix(0.75, 1.0, t.r), a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** One set of points with one kind of blending. */
class Pool {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private readonly place: Float32Array;
  private readonly size: Float32Array;
  private readonly tint: Float32Array;
  private readonly look: Float32Array;
  private readonly data: Float32Array;
  private live = 0;

  // life, age, vx, vy, vz, gravity, drag, spin, size0, grow, alpha, swirl
  private static readonly FIELDS = 12;

  constructor(private readonly max: number, light: boolean) {
    this.place = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.tint = new Float32Array(max * 4);
    this.look = new Float32Array(max * 2);
    this.data = new Float32Array(max * Pool.FIELDS);
    const geometry = new BufferGeometry();
    const add = (name: string, array: Float32Array, n: number) => geometry.setAttribute(name, new BufferAttribute(array, n).setUsage(DynamicDrawUsage));
    add('position', this.place, 3);
    add('size', this.size, 1);
    add('tint', this.tint, 4);
    add('look', this.look, 2);
    this.points = new Points(geometry, new ShaderMaterial({
      uniforms: { sprites: { value: spriteTexture() }, scale: { value: 900 } },
      vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false,
      blending: light ? AdditiveBlending : NormalBlending,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = light ? 12 : 11;
  }

  add(x: number, y: number, z: number, v: Vector3, b: Required<Omit<Burst, 'at' | 'count' | 'colour' | 'push' | 'speed' | 'spread' | 'light'>>, colour: Color, strength: number): void {
    // When everything is in use, the oldest one makes room.
    const i = this.live < this.max ? this.live++ : Math.floor(Math.random() * this.max);
    this.place.set([x, y, z], i * 3);
    this.look.set([SPRITES.indexOf(b.sprite), b.spin === 0 ? 0 : Math.random() * 6.28], i * 2);
    this.tint.set([colour.r * strength, colour.g * strength, colour.b * strength, 0], i * 4);
    const vary = 0.75 + Math.random() * 0.5;
    this.data.set([b.life * vary, 0, v.x, v.y, v.z, b.gravity, b.drag, b.spin * (Math.random() - 0.5) * 2, b.size * vary, b.grow, b.alpha, b.swirl], i * Pool.FIELDS);
  }

  update(dt: number, t: number): void {
    const { data, place, size, tint, look } = this;
    const F = Pool.FIELDS;
    for (let i = 0; i < this.live; i++) {
      const o = i * F;
      const life = data[o]!;
      const age = (data[o + 1] = data[o + 1]! + dt);
      if (age >= life) {
        const last = --this.live;
        if (i !== last) {
          place.copyWithin(i * 3, last * 3, last * 3 + 3);
          tint.copyWithin(i * 4, last * 4, last * 4 + 4);
          look.copyWithin(i * 2, last * 2, last * 2 + 2);
          data.copyWithin(o, last * F, last * F + F);
        }
        i--;
        continue;
      }
      const k = age / life;
      const slow = Math.exp(-data[o + 6]! * dt);
      const swirl = data[o + 11]!;
      const [x, y, z] = [place[i * 3]!, place[i * 3 + 1]!, place[i * 3 + 2]!];
      data[o + 2] = data[o + 2]! * slow + swirl * Math.sin(y * 3.1 + t * 2.3 + i) * dt;
      data[o + 3] = (data[o + 3]! - data[o + 5]! * dt) * slow + swirl * 0.4 * Math.sin(x * 2.7 + t * 1.9 + i) * dt;
      data[o + 4] = data[o + 4]! * slow + swirl * Math.cos(x * 2.9 + t * 2.1 + i) * dt;
      place[i * 3] = x + data[o + 2]! * dt;
      place[i * 3 + 1] = y + data[o + 3]! * dt;
      place[i * 3 + 2] = z + data[o + 4]! * dt;
      size[i] = data[o + 8]! * (1 + (data[o + 9]! - 1) * (1 - (1 - k) * (1 - k)));
      tint[i * 4 + 3] = data[o + 10]! * Math.min(1, k * 9) * Math.min(1, (1 - k) * 2.4);
      look[i * 2 + 1] = look[i * 2 + 1]! + data[o + 7]! * dt;
    }
    const { geometry } = this.points;
    geometry.setDrawRange(0, this.live);
    this.points.visible = this.live > 0;
    for (const name of ['position', 'size', 'tint', 'look']) {
      const attribute = geometry.getAttribute(name) as BufferAttribute;
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, this.live * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }
}

const V = new Vector3();
const C = new Color();

/** Sparks, smoke, leaves and light. Two draw calls for everything. */
export class Particles {
  private readonly lights = new Pool(900, true);
  private readonly solids = new Pool(500, false);
  /** Fewer particles on weak devices and with calmer effects. */
  amount = 1;
  private t = 0;

  constructor(parent: Group | { add: (...o: Points[]) => unknown }) {
    parent.add(this.solids.points, this.lights.points);
  }

  burst(options: Burst): void {
    const { at, colour, speed = 1, push, spread = 0.05, light = true } = options;
    const b = {
      sprite: 'glow' as SpriteName, size: 0.1, grow: 0.2, life: 0.6, gravity: 0, drag: 1.5, spin: 0, alpha: 1, swirl: 0,
      ...Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined)),
    } as Required<Burst>;
    const wanted = options.count * this.amount;
    const count = Math.floor(wanted) + (Math.random() < wanted % 1 ? 1 : 0);
    const colours = Array.isArray(colour) ? colour : [colour];
    const pool = light ? this.lights : this.solids;
    for (let i = 0; i < count; i++) {
      const z = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - z * z);
      V.set(Math.cos(a) * r, z, Math.sin(a) * r);
      const [ox, oy, oz] = [at.x + V.x * spread * Math.random(), at.y + V.y * spread * Math.random(), at.z + V.z * spread * Math.random()];
      V.multiplyScalar(speed * (0.4 + Math.random() * 0.6));
      if (push) V.addScaledVector(push, 0.6 + Math.random() * 0.6);
      pool.add(ox, oy, oz, V, b, C.set(colours[Math.floor(Math.random() * colours.length)]!), light ? 1.5 : 1);
    }
  }

  update(dt: number): void {
    this.t += dt;
    this.lights.update(dt, this.t);
    this.solids.update(dt, this.t);
  }

  /** `height` of the picture in real pixels, `fov` in degrees. */
  resize(height: number, fov: number): void {
    const scale = height / (2 * Math.tan((fov * Math.PI) / 360));
    this.lights.points.material.uniforms['scale']!.value = scale;
    this.solids.points.material.uniforms['scale']!.value = scale;
  }
}
