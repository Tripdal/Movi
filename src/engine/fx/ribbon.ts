import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Mesh, ShaderMaterial, Vector3, type Camera, type ColorRepresentation } from 'three';

const LENGTH = 192;
const [side, along, view] = [new Vector3(), new Vector3(), new Vector3()];

/** A band of light that follows a moving point and always faces the camera. */
export class Ribbon {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private points: { at: Vector3; age: number }[] = [];
  private readonly place = new Float32Array(LENGTH * 6);
  private readonly fade = new Float32Array(LENGTH * 4);

  constructor(colour: ColorRepresentation, private readonly width = 0.05, private readonly life = 0.5) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.place, 3).setUsage(DynamicDrawUsage));
    geometry.setAttribute('fade', new BufferAttribute(this.fade, 2).setUsage(DynamicDrawUsage));
    geometry.setIndex(Array.from({ length: LENGTH - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat());
    this.mesh = new Mesh(geometry, new ShaderMaterial({
      uniforms: { colour: { value: new Color(colour) }, power: { value: 1 } },
      vertexShader: 'attribute vec2 fade; varying vec2 vFade; void main() { vFade = fade; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 colour; uniform float power; varying vec2 vFade;
        void main() {
          float edge = 1.0 - abs(vFade.x);
          float core = smoothstep(0.55, 1.0, edge);
          float a = (pow(edge, 1.6) * 0.75 + core) * vFade.y * power;
          gl_FragColor = vec4(mix(colour, vec3(1.0), core * 0.75) * 1.6, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: 2,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 13;
  }

  set colour(value: ColorRepresentation) {
    (this.mesh.material.uniforms['colour']!.value as Color).set(value);
  }

  set power(value: number) {
    this.mesh.material.uniforms['power']!.value = value;
  }

  add(at: Vector3): void {
    const last = this.points[0];
    if (last && last.at.distanceToSquared(at) < 0.00015) return;
    this.points.unshift({ at: at.clone(), age: 0 });
    if (this.points.length > LENGTH) this.points.pop();
  }

  /** Shows these points as they are, for a line that must not fade while it is drawn. */
  set(points: readonly Vector3[]): void {
    const from = Math.max(0, points.length - LENGTH);
    this.points = points.slice(from).reverse().map((at) => ({ at, age: 0 }));
  }

  clear(): void {
    this.points = [];
  }

  update(dt: number, camera: Camera): void {
    const { points, place, fade } = this;
    for (const p of points) p.age += dt;
    while (points.length > 0 && points.at(-1)!.age > this.life) points.pop();
    this.mesh.visible = points.length > 1;
    if (!this.mesh.visible) return;
    points.forEach((p, i) => {
      const [a, b] = [points[Math.max(0, i - 1)]!.at, points[Math.min(points.length - 1, i + 1)]!.at];
      along.subVectors(b, a);
      view.subVectors(camera.position, p.at);
      side.crossVectors(along, view).normalize();
      const young = 1 - p.age / this.life;
      const w = this.width * (0.35 + 0.65 * young) * Math.min(1, (points.length - i) / 6);
      place.set([p.at.x + side.x * w, p.at.y + side.y * w, p.at.z + side.z * w, p.at.x - side.x * w, p.at.y - side.y * w, p.at.z - side.z * w], i * 6);
      fade.set([1, young, -1, young], i * 4);
    });
    const { geometry } = this.mesh;
    geometry.setDrawRange(0, (points.length - 1) * 6);
    geometry.getAttribute('position').needsUpdate = true;
    geometry.getAttribute('fade').needsUpdate = true;
  }
}
