import {
  DepthTexture, HalfFloatType, LinearFilter, Matrix4, Mesh, NoToneMapping, OrthographicCamera, PlaneGeometry, ShaderMaterial, Vector2, WebGLRenderTarget,
  type PerspectiveCamera, type Scene, type WebGLRenderer,
} from 'three';

const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const LEVELS = 5;

const pass = (fragmentShader: string, uniforms: Record<string, { value: unknown }>) =>
  new ShaderMaterial({ vertexShader, fragmentShader: `varying vec2 vUv;\n${fragmentShader}`, uniforms, depthTest: false, depthWrite: false, toneMapped: false });

/** Soft glow around bright things, dark corners where things touch, and a gentle frame around the picture. */
export class Post {
  private readonly quad = new Mesh(new PlaneGeometry(2, 2));
  private readonly eye = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly picture: WebGLRenderTarget;
  private readonly glow: WebGLRenderTarget[] = [];
  private readonly corners: WebGLRenderTarget;
  private readonly down = pass(
    `uniform sampler2D map; uniform vec2 texel; uniform float first;
    vec3 at(float x, float y) { return min(texture2D(map, vUv + vec2(x, y) * texel).rgb, vec3(12.0)); }
    void main() {
      vec3 c = at(0.0, 0.0) * 0.25 + (at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0)) * 0.125
        + (at(-2.0, 0.0) + at(2.0, 0.0) + at(0.0, 2.0) + at(0.0, -2.0)) * 0.0625;
      if (first > 0.5) { float peak = max(c.r, max(c.g, c.b)); c *= smoothstep(0.95, 1.9, peak); }
      gl_FragColor = vec4(c, 1.0);
    }`,
    { map: { value: null }, texel: { value: new Vector2() }, first: { value: 0 } },
  );
  private readonly up = pass(
    `uniform sampler2D map; uniform sampler2D same; uniform vec2 texel;
    void main() {
      vec3 c = vec3(0.0);
      for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) c += texture2D(map, vUv + vec2(x, y) * texel).rgb * (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0) / 16.0;
      gl_FragColor = vec4(texture2D(same, vUv).rgb + c * 0.92, 1.0);
    }`,
    { map: { value: null }, same: { value: null }, texel: { value: new Vector2() } },
  );
  private readonly touch = pass(
    `uniform sampler2D depth; uniform mat4 back; uniform mat4 project; uniform vec2 size;
    vec3 place(vec2 uv) { vec4 p = back * vec4(vec3(uv, texture2D(depth, uv).r) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
    void main() {
      vec3 p = place(vUv);
      if (-p.z > 45.0) { gl_FragColor = vec4(1.0); return; }
      vec2 e = 1.0 / size;
      // The nearer neighbour gives the clean normal at edges.
      vec3 r = place(vUv + vec2(e.x, 0.0)) - p, l = p - place(vUv - vec2(e.x, 0.0));
      vec3 u = place(vUv + vec2(0.0, e.y)) - p, d = p - place(vUv - vec2(0.0, e.y));
      vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
      float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831;
      float radius = 0.42, dark = 0.0;
      for (int i = 0; i < 10; i++) {
        float k = (float(i) + 0.5) / 10.0, a = turn + float(i) * 2.39996;
        vec2 offset = vec2(cos(a), sin(a)) * k * radius * vec2(project[0][0], project[1][1]) * 0.5 / -p.z;
        vec3 v = place(vUv + offset) - p;
        float far = dot(v, v);
        dark += max(0.0, dot(v, n) - 0.012 + p.z * 0.0012) / (far + 0.012) * (1.0 - smoothstep(radius * radius * 0.4, radius * radius * 2.0, far));
      }
      gl_FragColor = vec4(vec3(clamp(1.0 - dark * 0.052, 0.0, 1.0)), 1.0);
    }`,
    { depth: { value: null }, back: { value: new Matrix4() }, project: { value: new Matrix4() }, size: { value: new Vector2() } },
  );
  private readonly last: ShaderMaterial;

  constructor(private readonly renderer: WebGLRenderer, private readonly withCorners: boolean) {
    const options = { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false };
    this.picture = new WebGLRenderTarget(1, 1, { ...options, depthBuffer: true, samples: 4 });
    if (withCorners) this.picture.depthTexture = new DepthTexture(1, 1);
    this.corners = new WebGLRenderTarget(1, 1, { ...options });
    for (let i = 0; i < LEVELS; i++) this.glow.push(new WebGLRenderTarget(1, 1, options), new WebGLRenderTarget(1, 1, options));
    this.last = new ShaderMaterial({
      vertexShader,
      fragmentShader: `varying vec2 vUv; uniform sampler2D map; uniform sampler2D glow; uniform sampler2D corners; uniform vec2 texel; uniform float strength;
        void main() {
          vec3 c = texture2D(map, vUv).rgb;
          ${withCorners ? `float a = 0.0;
          for (int x = -1; x <= 2; x++) for (int y = -1; y <= 2; y++) a += texture2D(corners, vUv + (vec2(x, y) - 0.5) * texel).r / 16.0;
          // Shadow is never black here: it takes the violet of the evening.
          c *= mix(vec3(0.30, 0.24, 0.42), vec3(1.0), a);` : ''}
          c += texture2D(glow, vUv).rgb * strength;
          vec2 edge = vUv - 0.5;
          c *= 1.0 - dot(edge, edge) * 0.34;
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      uniforms: {
        map: { value: this.picture.texture }, glow: { value: this.glow[1]!.texture }, corners: { value: this.corners.texture },
        texel: { value: new Vector2() }, strength: { value: 0.16 },
      },
      depthTest: false, depthWrite: false,
    });
    this.quad.frustumCulled = false;
  }

  resize(width: number, height: number): void {
    this.picture.setSize(width, height);
    const half = [Math.max(1, width >> 1), Math.max(1, height >> 1)] as const;
    this.corners.setSize(...half);
    (this.last.uniforms['texel']!.value as Vector2).set(1 / half[0], 1 / half[1]);
    for (let i = 0; i < LEVELS; i++) for (const k of [0, 1]) this.glow[i * 2 + k]!.setSize(Math.max(1, width >> (i + 1)), Math.max(1, height >> (i + 1)));
  }

  render(scene: Scene, camera: PerspectiveCamera): void {
    const { renderer, glow, down, up, touch } = this;
    const toneMapping = renderer.toneMapping;
    renderer.toneMapping = NoToneMapping;
    renderer.setRenderTarget(this.picture);
    renderer.render(scene, camera);
    if (this.withCorners) {
      const u = touch.uniforms;
      u['depth']!.value = this.picture.depthTexture;
      (u['back']!.value as Matrix4).copy(camera.projectionMatrixInverse);
      (u['project']!.value as Matrix4).copy(camera.projectionMatrix);
      (u['size']!.value as Vector2).set(this.picture.width, this.picture.height);
      this.draw(touch, this.corners);
    }
    let source = this.picture;
    for (let i = 0; i < LEVELS; i++) {
      down.uniforms['map']!.value = source.texture;
      down.uniforms['first']!.value = i === 0 ? 1 : 0;
      (down.uniforms['texel']!.value as Vector2).set(1 / source.width, 1 / source.height);
      this.draw(down, (source = glow[i * 2]!));
    }
    for (let i = LEVELS - 2; i >= 0; i--) {
      up.uniforms['map']!.value = source.texture;
      up.uniforms['same']!.value = glow[i * 2]!.texture;
      (up.uniforms['texel']!.value as Vector2).set(1 / source.width, 1 / source.height);
      this.draw(up, (source = glow[i * 2 + 1]!));
    }
    renderer.toneMapping = toneMapping;
    this.draw(this.last, null);
  }

  dispose(): void {
    for (const t of [this.picture, this.corners, ...this.glow]) t.dispose();
    this.picture.depthTexture?.dispose();
    for (const m of [this.down, this.up, this.touch, this.last]) m.dispose();
    this.quad.geometry.dispose();
  }

  private draw(material: ShaderMaterial, target: WebGLRenderTarget | null): void {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quad, this.eye);
  }
}
