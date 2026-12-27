import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Mesh, ShaderMaterial, Vector3, type ColorRepresentation } from 'three';

const LENGTH = 40;

/** The sheet of light that a blade leaves behind when it cuts through the air. */
export class Sweep {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private past: { hilt: Vector3; tip: Vector3; age: number; power: number }[] = [];
  private readonly place = new Float32Array(LENGTH * 6);
  private readonly fade = new Float32Array(LENGTH * 4);

  constructor(colour: ColorRepresentation, private readonly life = 0.22) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.place, 3).setUsage(DynamicDrawUsage));
    geometry.setAttribute('fade', new BufferAttribute(this.fade, 2).setUsage(DynamicDrawUsage));
    geometry.setIndex(Array.from({ length: LENGTH - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat());
    this.mesh = new Mesh(geometry, new ShaderMaterial({
      uniforms: { colour: { value: new Color(colour) } },
      vertexShader: 'attribute vec2 fade; varying vec2 vFade; void main() { vFade = fade; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 colour; varying vec2 vFade;
        void main() {
          float edge = smoothstep(0.0, 0.9, vFade.x);
          float rim = smoothstep(0.82, 0.97, vFade.x) * smoothstep(1.0, 0.97, vFade.x);
          float a = (edge * edge * 0.55 + rim) * vFade.y;
          gl_FragColor = vec4(mix(colour, vec3(1.0), rim * 0.8 + vFade.y * 0.25) * 1.5, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: 2,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 12;
  }

  set colour(value: ColorRepresentation) {
    (this.mesh.material.uniforms['colour']!.value as Color).set(value);
  }

  /** `power` is 0 for a slow blade that leaves nothing behind. */
  add(hilt: Vector3, tip: Vector3, power: number): void {
    const last = this.past[0];
    // A fast swing has few camera pictures. In-between steps on the arc keep the edge round.
    const steps = last ? Math.min(6, Math.ceil(last.tip.distanceTo(tip) / 0.14)) : 1;
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      const at = last ? last.hilt.clone().lerp(hilt, k) : hilt.clone();
      const to = last ? last.tip.clone().sub(last.hilt).lerp(tip.clone().sub(hilt), k).setLength(tip.distanceTo(hilt)).add(at) : tip.clone();
      this.past.unshift({ hilt: at, tip: to, age: 0, power });
    }
    this.past.length = Math.min(this.past.length, LENGTH);
  }

  update(dt: number): void {
    const { past, place, fade } = this;
    for (const p of past) p.age += dt;
    while (past.length && past.at(-1)!.age > this.life) past.pop();
    this.mesh.visible = past.length > 1 && past.some((p) => p.power > 0.02);
    if (!this.mesh.visible) return;
    past.forEach(({ hilt, tip, age, power }, i) => {
      hilt.toArray(place, i * 6);
      tip.toArray(place, i * 6 + 3);
      const a = (1 - age / this.life) ** 1.4 * power;
      fade.set([0, a, 1, a], i * 4);
    });
    const { geometry } = this.mesh;
    geometry.setDrawRange(0, (past.length - 1) * 6);
    geometry.attributes['position']!.needsUpdate = geometry.attributes['fade']!.needsUpdate = true;
  }
}
