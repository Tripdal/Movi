import {
  Color,
  DirectionalLight,
  EquirectangularReflectionMapping,
  Fog,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PMREMGenerator,
  ShaderChunk,
  SphereGeometry,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  type Material,
  type Scene,
  type WebGLRenderer,
  type WebGLProgramParametersWithUniforms,
} from 'three';

export interface Atmosphere {
  sky: string;
  /** Turns the panorama, in degrees, so its bright spot sits behind our sun. */
  skyTurn: number;
  sun: { from: [number, number, number]; colour: string; power: number };
  ambient: number;
  haze: { colour: string; towardsSun: string; near: number; far: number; /** Metres above which the haze gets thin. */ height: number };
}

export const EMBERWICK: Atmosphere = {
  sky: 'sky-emberwick',
  skyTurn: 200,
  sun: { from: [-7, 5.2, -4.5], colour: '#ffc987', power: 4.6 },
  ambient: 0.95,
  haze: { colour: '#8f93b8', towardsSun: '#ffcf8f', near: 9, far: 75, height: 9 },
};

export const SUNNY: Atmosphere = {
  sky: 'sky-dash',
  skyTurn: 0,
  sun: { from: [-5, 9, 5], colour: '#fff1d0', power: 3.9 },
  ambient: 1.05,
  haze: { colour: '#bfe6f7', towardsSun: '#eafaff', near: 22, far: 120, height: 14 },
};

const glsl = (v: number) => (Number.isInteger(v) ? `${v}.0` : String(v));
const vec = (v: Vector3 | Color) => `vec3(${v.toArray().map((x) => glsl(+x.toFixed(4))).join(',')})`;

/**
 * Haze with depth: it glows towards the sun and gets thinner higher up. The numbers are written into the shader, because
 * they never change during a game. Must run before the first picture of a scene.
 */
function installHaze({ haze, sun }: Atmosphere): void {
  const from = new Vector3(...sun.from).normalize();
  ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vHaze;\n#endif';
  ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vHaze = transpose(mat3(viewMatrix)) * mvPosition.xyz;\n#endif';
  ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\n uniform vec3 fogColor; uniform float fogNear; uniform float fogFar; varying vec3 vHaze;\n#endif';
  ShaderChunk.fog_fragment = `#ifdef USE_FOG
  float hazeDepth = length(vHaze);
  float hazeAmount = 1.0 - exp(-pow(max(0.0, hazeDepth - fogNear) / fogFar, 1.15) * 2.3);
  hazeAmount *= mix(1.0, 0.45, smoothstep(0.0, ${glsl(haze.height)}, cameraPosition.y + vHaze.y));
  float hazeSun = pow(max(0.0, dot(vHaze / max(hazeDepth, 0.001), ${vec(from)})), 3.0);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(fogColor, ${vec(new Color(haze.towardsSun))}, hazeSun), hazeAmount);
#endif`;
}

/** Sky, light from the sky, sun and haze. */
export class Backdrop {
  readonly sun: DirectionalLight;

  private constructor(
    scene: Scene,
    look: Atmosphere,
    private readonly dome: Mesh,
  ) {
    const { from, colour, power } = look.sun;
    this.sun = new DirectionalLight(colour, power);
    this.sun.position.set(...from);
    this.sun.userData.offset = new Vector3(...from).normalize().multiplyScalar(30);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 70;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.intensity = 0.88;
    this.shadowRange(9);
    scene.add(this.sun, this.sun.target, dome);
    scene.fog = new Fog(look.haze.colour, look.haze.near, look.haze.far);
  }

  static async create(scene: Scene, renderer: WebGLRenderer, look: Atmosphere): Promise<Backdrop> {
    installHaze(look);
    const texture = await new TextureLoader().loadAsync(new URL(`./assets/textures/${look.sky}.webp`, document.baseURI).href);
    texture.colorSpace = SRGBColorSpace;
    texture.mapping = EquirectangularReflectionMapping;
    const generator = new PMREMGenerator(renderer);
    scene.environment = generator.fromEquirectangular(texture).texture;
    generator.dispose();
    scene.environmentIntensity = look.ambient;
    const turn = (look.skyTurn * Math.PI) / 180;
    scene.environmentRotation.y = turn;
    // Turned inside out, because we look at the picture from within.
    const inside = new SphereGeometry(180, 48, 32).scale(-1, 1, 1);
    const dome = new Mesh(inside, new MeshBasicMaterial({ map: texture, fog: false, depthWrite: false }));
    dome.rotation.y = turn;
    dome.renderOrder = -10;
    dome.frustumCulled = false;
    return new Backdrop(scene, look, dome);
  }

  /** Half the width of the area that gets sharp shadows. Smaller is sharper. */
  shadowRange(half: number): void {
    const camera = this.sun.shadow.camera;
    Object.assign(camera, { left: -half, right: half, top: half, bottom: -half });
    camera.updateProjectionMatrix();
  }

  /** Keeps sky and shadows around the place we look at. */
  follow(focus: Vector3): void {
    const map = this.sun.shadow.mapSize.x || 1024;
    const texel = (this.sun.shadow.camera.right * 2) / map;
    // Whole steps, otherwise the edges of the shadows crawl while the camera moves.
    const x = Math.round(focus.x / texel / 4) * texel * 4;
    const z = Math.round(focus.z / texel / 4) * texel * 4;
    this.sun.target.position.set(x, 0, z);
    this.sun.position.copy(this.sun.target.position).add(this.sun.userData.offset as Vector3);
    this.dome.position.set(focus.x, 0, focus.z);
  }
}

/** Time and wind for everything that sways. Shared by all plants of a scene. */
export const wind = { time: { value: 0 }, strength: { value: 1 } };

type Patch = (shader: WebGLProgramParametersWithUniforms) => void;
export function patch(material: Material, key: string, change: Patch): void {
  const before = material.onBeforeCompile;
  const oldKey = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    change(shader);
  };
  material.customProgramCacheKey = () => `${oldKey()}|${key}`;
}

/** World position of a vertex before the wind, for single and repeated meshes. */
const PLACE = `
  vec4 rootPlace = vec4(0.0, 0.0, 0.0, 1.0);
  #ifdef USE_INSTANCING
    rootPlace = instanceMatrix * rootPlace;
  #endif
  #ifdef USE_BATCHING
    rootPlace = batchingMatrix * rootPlace;
  #endif
  rootPlace = modelMatrix * rootPlace;`;

/** Leaves: soft light from all sides, light shining through, and wind. */
export function foliage(material: MeshStandardMaterial, sway = 0.05, glow = 0.55): MeshStandardMaterial {
  material.alphaTest = 0.45;
  material.transparent = false;
  material.side = 2;
  material.envMapIntensity = 0.9;
  patch(material, `foliage${sway}${glow}`, (shader) => {
    shader.uniforms['windTime'] = wind.time;
    shader.uniforms['windStrength'] = wind.strength;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float windTime; uniform float windStrength;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        ${PLACE}
        float gust = sin(windTime * 0.9 + rootPlace.x * 0.35 + rootPlace.z * 0.25) * 0.6 + 0.4;
        float flutter = sin(windTime * 3.1 + position.x * 4.0 + position.z * 3.0 + rootPlace.x) * 0.5 + sin(windTime * 5.3 + position.y * 6.0) * 0.3;
        transformed += vec3(gust * 0.9 + flutter * 0.5, flutter * 0.35, flutter * 0.6) * ${glsl(sway)} * windStrength * clamp(position.y * 0.6, 0.0, 1.5);`,
      );
    shader.fragmentShader = shader.fragmentShader
      // The normals already describe the whole crown. Both sides of a leaf card use them as they are.
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
          float through = pow(clamp(dot(normalize(vViewPosition), -directionalLights[0].direction) * 0.5 + 0.5, 0.0, 1.0), 3.0);
          float wrap = clamp(dot(normal, directionalLights[0].direction) * 0.5 + 0.5, 0.0, 1.0);
          reflectedLight.directDiffuse += directionalLights[0].color * diffuseColor.rgb * (through * ${glsl(glow)} + wrap * wrap * 0.10);
        #endif`,
      );
  });
  return material;
}

/** Characters: a bright edge that lifts them from the background, and warm light inside the skin. */
export function characterLook(material: MeshStandardMaterial, rim = '#ffe0b0', amount = 0.5): MeshStandardMaterial {
  const isSkin = material.name.startsWith('skin');
  patch(material, `character${rim}${amount}${isSkin}`, (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float edge = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
      vec3 upwards = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
      float lit = clamp(dot(normal, upwards) * 0.6 + 0.5, 0.0, 1.0);
      outgoingLight += ${vec(new Color(rim))} * (0.25 + diffuseColor.rgb) * pow(edge, 3.0) * lit * ${glsl(amount)};
      ${isSkin ? 'outgoingLight += diffuseColor.rgb * vec3(0.16, 0.045, 0.02) * (0.4 + edge);' : ''}
      #include <opaque_fragment>`,
    );
  });
  return material;
}
