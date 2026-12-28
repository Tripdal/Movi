import {
  AdditiveBlending, Box3, Color, DirectionalLight, Group, HemisphereLight, Mesh, PerspectiveCamera, Scene, ShaderMaterial, SphereGeometry, Vector3, type MeshStandardMaterial, type Object3D, type Texture, type WebGLRenderer,
} from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { characterLook } from '../../../engine/look';
import type { Hat, Treat } from '../rules/pets';

export type Thing = Treat | Hat | 'ball' | 'sponge' | 'basket' | 'bed' | 'tub';
/** Things are larger than life, so they can be seen from the sofa. */
const SIZES: Partial<Record<Thing, number>> = { bone: 1.75, fish: 1.8, carrot: 1.5, berry: 2.1, acorn: 2, pepper: 1.6, ball: 1.25, sponge: 1.25, tub: 1.12, bed: 1.05 };
/** How the pictures are taken: turned a little, so every shape is clear. */
const TURN: Partial<Record<Thing, [number, number, number]>> = { bone: [0, 0, 0.5], fish: [0, 0, 0.25], carrot: [0, 0, -0.5], pepper: [0, 0, -0.2], sponge: [0.2, 0.4, 0.2], basket: [0.5, 0, 0], bed: [0.6, 0, 0], tub: [0.4, 0, 0] };

/** Everything that can be taken, worn or thrown. */
export class Things {
  constructor(private readonly source: GLTF) {
    const done = new Set<MeshStandardMaterial>();
    source.scene.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = mesh.receiveShadow = true;
      const material = mesh.material as MeshStandardMaterial;
      if (!done.has(material)) characterLook(material, '#ffe0b0', 0.4);
      done.add(material);
    });
  }

  make(name: Thing): Group {
    const holder = new Group();
    holder.name = name;
    const part = this.source.scene.getObjectByName(name)!.clone();
    part.scale.multiplyScalar(SIZES[name] ?? 1);
    part.position.set(0, 0, 0);
    holder.add(part);
    return holder;
  }

  /** Takes pictures of the real models for the thought bubble, so a picture always looks like the thing. */
  static pictures(renderer: WebGLRenderer, light: Texture | null, list: Record<string, Object3D>, background: string, size = 224): Record<string, HTMLCanvasElement> {
    const scene = new Scene();
    scene.environment = light;
    scene.background = null;
    const sun = new DirectionalLight('#fff0d0', 3);
    sun.position.set(-2, 3, 4);
    scene.add(sun, new HemisphereLight('#fff', '#d8c0a0', 1.4));
    const camera = new PerspectiveCamera(20, 1, 0.01, 50);
    const ratio = renderer.getPixelRatio();
    const [before, alpha, shadows] = [renderer.getClearColor(new Color()), renderer.getClearAlpha(), renderer.shadowMap.enabled];
    const { width, height } = renderer.domElement;
    renderer.setPixelRatio(1);
    renderer.setSize(size, size, false);
    renderer.setClearColor(background, 1);
    renderer.shadowMap.enabled = false;
    const out: Record<string, HTMLCanvasElement> = {};
    for (const [name, object] of Object.entries(list)) {
      const holder = new Group().add(object);
      holder.rotation.set(...(TURN[name as Thing] ?? [0.12, 0.25, 0]));
      scene.add(holder);
      const box = new Box3().setFromObject(holder, true);
      const middle = box.getCenter(new Vector3());
      const reach = box.getSize(new Vector3()).length() / 2;
      camera.position.copy(middle).add(new Vector3(0, reach * 0.4, reach * 5.1));
      camera.lookAt(middle);
      renderer.render(scene, camera);
      const paper = document.createElement('canvas');
      paper.width = paper.height = size;
      paper.getContext('2d')!.drawImage(renderer.domElement, 0, 0, size, size);
      out[name] = paper;
      scene.remove(holder);
    }
    renderer.shadowMap.enabled = shadows;
    renderer.setClearColor(before, alpha);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width / ratio, height / ratio, false);
    return out;
  }
}

/** A soap bubble: only its edge and a few reflections are visible, in all colours of a rainbow. */
export class Bubble {
  static readonly shape = new SphereGeometry(1, 32, 20);
  static readonly look = new ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexShader: 'uniform float time; varying vec3 vN; varying vec3 vV; varying vec3 vP; void main() { vP = position; vec3 p = position * (1.0 + 0.03 * sin(time * 3.0 + position.y * 4.0 + modelMatrix[3].x * 7.0)); vec4 v = modelViewMatrix * vec4(p, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-v.xyz); gl_Position = projectionMatrix * v; }',
    fragmentShader: `uniform float time; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        float edge = 1.0 - clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
        vec3 film = 0.5 + 0.5 * cos(6.283 * (edge * 1.6 + vP.y * 0.35 + sin(vP.x * 2.0 + time * 0.5) * 0.15 + vec3(0.0, 0.33, 0.67)));
        float shine = smoothstep(0.955, 0.985, dot(normalize(vN), normalize(vec3(-0.45, 0.62, 0.64)))) + 0.55 * smoothstep(0.975, 0.99, dot(normalize(vN), normalize(vec3(0.5, -0.5, 0.7))));
        gl_FragColor = vec4(mix(vec3(1.0, 0.95, 0.85), film, 0.75) * (0.10 + 1.15 * pow(edge, 2.4)) + shine, 1.0);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: AdditiveBlending,
  });
  readonly mesh = new Mesh(Bubble.shape, Bubble.look);
  readonly drift = new Vector3();
  age = 0;

  constructor(at: Vector3, readonly size: number) {
    this.mesh.position.copy(at);
    this.mesh.scale.setScalar(0.01);
    this.mesh.renderOrder = 5;
    this.drift.set((Math.random() - 0.5) * 0.16, 0.13 + Math.random() * 0.1, 0);
  }

  update(dt: number): void {
    this.age += dt;
    this.mesh.scale.setScalar(this.size * Math.min(1, this.age * 2.5));
    this.mesh.position.addScaledVector(this.drift, dt);
    this.mesh.position.x += Math.sin(this.age * 1.4 + this.size * 60) * 0.08 * dt;
  }
}
