import { CustomToneMapping, PCFShadowMap, SRGBColorSpace, WebGLRenderer, type DirectionalLight, type PerspectiveCamera, type Scene } from 'three';
import { GRADES, installGrade, type Grade } from './grade';
import { Post } from './post';
import { pixelRatio, type QualitySettings } from './quality';

/** The canvas, the renderer and everything that depends on the quality level. */
export class Stage {
  readonly renderer: WebGLRenderer;
  private quality: QualitySettings;
  private post: Post | null = null;
  private size = [1, 1] as [number, number];
  /** Called when the size or the quality has changed, with the height in real pixels. */
  onResize: (pixels: number) => void = () => undefined;

  constructor(
    container: HTMLElement,
    private readonly scene: Scene,
    private readonly camera: PerspectiveCamera,
    /** The light that throws shadows. */
    public sun: DirectionalLight,
    quality: QualitySettings,
    grade: Grade = GRADES.day,
  ) {
    this.quality = quality;
    installGrade(grade);
    this.renderer = new WebGLRenderer({ antialias: quality.antialias, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = CustomToneMapping;
    this.renderer.shadowMap.enabled = true;
    container.append(this.renderer.domElement);
    this.setQuality(quality);
  }

  setQuality(quality: QualitySettings): void {
    this.quality = quality;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.sun.shadow.radius = quality.shadowBlur;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.post?.dispose();
    this.post = quality.glow ? new Post(this.renderer, quality.corners) : null;
    this.resize(...this.size);
  }

  get level(): QualitySettings['level'] {
    return this.quality.level;
  }

  resize(width: number, height: number): void {
    this.size = [width, height];
    this.renderer.setPixelRatio(pixelRatio(this.quality, width, height, window.devicePixelRatio));
    this.renderer.setSize(width, height);
    const { width: w, height: h } = this.renderer.domElement;
    this.post?.resize(w, h);
    this.onResize(h);
  }

  render(): void {
    if (this.post) this.post.render(this.scene, this.camera);
    else this.renderer.render(this.scene, this.camera);
  }

  /** Frees the memory of the graphics card, so the next game starts with a clean one. */
  dispose(): void {
    this.scene.traverse((object) => {
      const { geometry, material } = object as { geometry?: { dispose(): void }; material?: unknown };
      geometry?.dispose();
      for (const m of Array.isArray(material) ? material : [material]) (m as { dispose?(): void } | undefined)?.dispose?.();
    });
    this.post?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}

/** Moves a value towards a target by the same share per second at any frame rate. */
export const damp = (from: number, to: number, speed: number, dt: number) => to + (from - to) * Math.exp(-speed * dt);
