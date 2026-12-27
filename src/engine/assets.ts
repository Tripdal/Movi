import { LinearSRGBColorSpace, RepeatWrapping, SRGBColorSpace, type CompressedTexture, type WebGLRenderer } from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const url = (path: string) => new URL(`./assets/${path}`, document.baseURI).href;

/** Loads models and textures from our own site and reports how far it is. One per game. */
export class Assets {
  private readonly models = new GLTFLoader();
  private readonly textures = new KTX2Loader();
  private readonly cache = new Map<string, Promise<unknown>>();
  private started = 0;
  private finished = 0;

  constructor(
    renderer: WebGLRenderer,
    private readonly onProgress: (share: number) => void = () => undefined,
  ) {
    this.models.setMeshoptDecoder(MeshoptDecoder);
    this.textures.setTranscoderPath(new URL('./basis/', document.baseURI).href).detectSupport(renderer);
  }

  model(name: string): Promise<GLTF> {
    return this.once(`models/${name}.glb`, (path) => this.models.loadAsync(path));
  }

  /** A repeating surface. Names ending in `_n` (normals) and `_d` (data) are not colours. */
  texture(name: string, repeat = true): Promise<CompressedTexture> {
    return this.once(`textures/${name}.ktx2`, async (path) => {
      const texture = await this.textures.loadAsync(path);
      texture.colorSpace = /_[nd]$/.test(name) ? LinearSRGBColorSpace : SRGBColorSpace;
      if (repeat) texture.wrapS = texture.wrapT = RepeatWrapping;
      texture.anisotropy = 4;
      return texture;
    });
  }

  dispose(): void {
    this.textures.dispose();
  }

  private once<T>(path: string, load: (address: string) => Promise<T>): Promise<T> {
    let entry = this.cache.get(path) as Promise<T> | undefined;
    if (!entry) {
      this.started++;
      entry = load(url(path)).then((value) => {
        this.finished++;
        this.onProgress(this.finished / this.started);
        return value;
      });
      this.cache.set(path, entry);
    }
    return entry;
  }
}
