import { ACESFilmicToneMapping, PCFShadowMap, SRGBColorSpace, WebGLRenderer, type Camera, type DirectionalLight, type Scene } from 'three';
import type { QualitySettings } from './quality';

/** The canvas, the renderer and everything that depends on the quality level. */
export class Stage {
  readonly renderer: WebGLRenderer;
  private quality: QualitySettings;

  constructor(
    container: HTMLElement,
    private readonly scene: Scene,
    private readonly camera: Camera,
    private readonly sun: DirectionalLight,
    quality: QualitySettings,
  ) {
    this.quality = quality;
    this.renderer = new WebGLRenderer({ antialias: quality.antialias, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    container.append(this.renderer.domElement);
    this.setQuality(quality);
  }

  setQuality(quality: QualitySettings): void {
    this.quality = quality;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.pixelRatio));
    this.renderer.shadowMap.type = PCFShadowMap;
    this.sun.shadow.radius = quality.shadowBlur;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
  }

  get level(): QualitySettings['level'] {
    return this.quality.level;
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  /** Frees the memory of the graphics card, so the next game starts with a clean one. */
  dispose(): void {
    this.scene.traverse((object) => {
      const { geometry, material } = object as { geometry?: { dispose(): void }; material?: unknown };
      geometry?.dispose();
      for (const m of Array.isArray(material) ? material : [material]) (m as { dispose?(): void } | undefined)?.dispose?.();
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}

/** Moves a value towards a target by the same share per second at any frame rate. */
export const damp = (from: number, to: number, speed: number, dt: number) => to + (from - to) * Math.exp(-speed * dt);
