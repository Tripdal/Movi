import { DirectionalLight, Mesh, MeshStandardMaterial, NeutralToneMapping, PerspectiveCamera, PlaneGeometry, Scene, Vector3, WebGLRenderer, PCFShadowMap } from 'three';
import { Assets } from '../engine/assets';
import { Grass } from '../engine/grass';
import { Hero, type Face } from '../engine/hero/hero';
import { Backdrop, characterLook, EMBERWICK, SUNNY, wind } from '../engine/look';
import { Particles } from '../engine/fx/particles';
import { GRADES } from '../engine/grade';
import { QUALITY, type QualityLevel } from '../engine/quality';
import { Scatter } from '../engine/scatter';
import { Stage } from '../engine/stage';
import { pay, place, type VillageState } from '../games/mage/rules/village';
import { groundY, roadX, World } from '../games/mage/view/world';
import { PETS } from '../games/pets/rules/pets';
import { Pet, type PoseName } from '../games/pets/view/pet';
import { PlayerTracker } from '../tracking/playerTracker';
import { instantProfile } from '../tracking/calibration';
import { ARMS, bodyLandmarks, standing, WEBCAM, type BodyPose } from './syntheticBody';

const POSES: Record<string, (p: BodyPose) => void> = {
  stand: () => undefined,
  up: (p) => {
    p.leftWrist = ARMS.up(-1);
    p.rightWrist = ARMS.up(1);
  },
  duck: (p) => (p.squat = 0.9),
  jump: (p) => (p.lift = 0.14),
  lean: (p) => (p.lean = 0.5),
  push: (p) => {
    p.leftWrist = ARMS.forward(-1);
    p.rightWrist = ARMS.forward(1);
  },
  wave: (p) => (p.rightWrist = ARMS.up(1)),
  knee: (p) => (p.leftKneeUp = 0.8),
};

/** `?gallery=mage&pose=up&view=back`. Shows a model in the light of its game. Used for checking the art by eye. */
export async function showGallery(root: HTMLElement, name: string): Promise<void> {
  const query = new URLSearchParams(location.search);
  if (name === 'emberwick') return showEmberwick(root, query);
  if (name === 'pets') return showPets(root, query);
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.setSize(innerWidth, innerHeight);
  root.append(renderer.domElement);
  const scene = new Scene();
  const camera = new PerspectiveCamera(34, innerWidth / innerHeight, 0.1, 400);
  const look = query.get('look') === 'dash' || name === 'runner' ? SUNNY : EMBERWICK;
  const backdrop = await Backdrop.create(scene, renderer, look);
  backdrop.sun.castShadow = true;
  backdrop.sun.shadow.mapSize.set(2048, 2048);
  const assets = new Assets(renderer);
  const surface = look === SUNNY ? 'meadow' : 'grass';
  const [map, normalMap, nature] = await Promise.all([assets.texture(surface), assets.texture(`${surface}_n`), assets.model('nature')]);
  map.repeat.set(30, 30);
  normalMap.repeat.set(30, 30);
  const floor = new Mesh(new PlaneGeometry(80, 80).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map, normalMap, roughness: 1 }));
  floor.receiveShadow = true;
  scene.add(floor);
  const grass = new Grass({
    count: 9000, area: { x: [-9, 9], z: [-14, 5] }, height: () => 0, grows: (x, z, r) => (Math.hypot(x, z) < 0.9 ? false : 0.8 + r() * 0.5),
    root: look === SUNNY ? '#4a8038' : '#3d5c2b', tip: look === SUNNY ? ['#7db648', '#bcd468'] : ['#7f9f45', '#cfc163'],
  });
  scene.add(grass.mesh);
  const scatter = new Scatter(nature);
  const put = (part: string, x: number, z: number, size = 1, turn = 0) => scene.add(...scatter.place(part, [{ x, z, size, turn }]));
  put('oak-a', -3.4, -4.6);
  put('oak-b', 4.2, -7);
  put('oak-c', 0.4, -11);
  put('oak-b', -7.5, -10, 1.1, 2);
  put('bush-a', 2, -2.6);
  put('bush-b', -1.6, -3.2);
  put('rock-a', 1.3, -1.3, 0.6);
  put('rock-b', -2.1, -1.8, 0.8);
  put('rock-c', 4.4, -3);
  put('mushroom', 0.85, -0.7);
  put('flowers-a', -0.9, 0.3);
  put('flowers-b', -1.15, -0.1);
  put('flowers-c', 1.2, 0.35);
  put('stump', -1.5, -0.9, 0.7);

  let hero: Hero | null = null;
  const view = query.get('view') ?? 'front';
  if (name === 'mage' || name === 'runner') {
    hero = new Hero(await assets.model(`hero-${name}`), view === 'back' ? 'away' : 'player');
    for (const m of hero.materials) characterLook(m);
    scene.add(hero.root);
    hero.mood((query.get('face') as Face | null) ?? 'smile');
  }
  const distance = Number(query.get('distance') ?? 3.4);
  camera.position.set(0.25, 1.15, distance);
  camera.lookAt(new Vector3(0, Number(query.get('height') ?? 0.72), 0));

  // The body goes through the real tracking code, exactly like a camera picture.
  const tracker = new PlayerTracker();
  tracker.setProfile(instantProfile({ t: 0, aspect: WEBCAM.aspect, poses: [bodyLandmarks(standing(1.25))] }));
  const body = standing(1.25);
  POSES[query.get('pose') ?? 'stand']!(body);
  const run = Number(query.get('run') ?? 0);
  let t = 0;
  let last = performance.now();
  const step = (dt: number) => {
    t += dt;
    wind.time.value = t;
    tracker.process({ t: t * 1000, aspect: WEBCAM.aspect, poses: [bodyLandmarks(t < 0.3 ? standing(1.25) : body)] });
    hero?.update(dt, tracker.state, { run });
  };
  for (let i = 0; i < 60 + Number(query.get('phase') ?? 0); i++) step(1 / 30);
  const frame = (now: number) => {
    step(Math.min(0.1, (now - last) / 1000));
    last = now;
    backdrop.follow(new Vector3());
    renderer.render(scene, camera);
    root.dataset.ready = String(renderer.info.render.triangles);
    root.dataset.calls = String(renderer.info.render.calls);
    if (!query.has('still')) requestAnimationFrame(frame);
  };
  frame(last);
}

/** `?gallery=emberwick&at=26&level=low&built=8`: the road with the hero, without any rules. */
async function showEmberwick(root: HTMLElement, query: URLSearchParams): Promise<void> {
  const scene = new Scene();
  const camera = new PerspectiveCamera(38, innerWidth / innerHeight, 0.1, 400);
  const quality = QUALITY[(query.get('level') as QualityLevel | null) ?? 'high'];
  const stage = new Stage(root, scene, camera, new DirectionalLight(), quality, GRADES.evening);
  const assets = new Assets(stage.renderer);
  const world = await World.create(scene, stage.renderer, assets, quality);
  stage.sun = world.backdrop.sun;
  stage.setQuality(quality);
  let village: VillageState = { built: [], pieces: 0, quests: 0 };
  for (let i = 0; i < Number(query.get('built') ?? 0); i++) village = place(village.pieces ? village : pay(village));
  world.show(village);
  const hero = new Hero(await assets.model('hero-mage'), 'away');
  for (const m of hero.materials) characterLook(m);
  scene.add(hero.root);
  const particles = new Particles(scene);
  const z = -Number(query.get('at') ?? 0);
  hero.root.position.set(roadX(z), groundY(roadX(z), z), z);
  const [side, up, back] = (query.get('eye') ?? '0,2.1,4.4').split(',').map(Number) as [number, number, number];
  const eye = new Vector3(roadX(z) + side, groundY(roadX(z), z) + up, z + back);
  camera.position.copy(eye);
  camera.lookAt(roadX(z - 6) * 0.6 + roadX(z) * 0.4 + side * 0.4, 0.95, z - 4);
  stage.onResize = (h) => particles.resize(h, camera.fov);
  stage.resize(innerWidth, innerHeight);
  const tracker = new PlayerTracker();
  tracker.setProfile(instantProfile({ t: 0, aspect: WEBCAM.aspect, poses: [bodyLandmarks(standing(1.25))] }));
  for (let i = 0; i < 60; i++) {
    tracker.process({ t: i * 33, aspect: WEBCAM.aspect, poses: [bodyLandmarks(standing(1.25))] });
    hero.update(1 / 30, tracker.state);
    world.update(1 / 30, new Vector3(roadX(z), 0, z - 2), hero.root.position, particles);
    particles.update(1 / 30);
  }
  stage.renderer.info.autoReset = false;
  stage.render();
  root.dataset.ready = String(stage.renderer.info.render.triangles);
  root.dataset.calls = String(stage.renderer.info.render.calls);
}

/** `?gallery=pets&pose=sit&only=puppy&level=high&t=2&turn=0.5`: all pets, or one of them close up. */
async function showPets(root: HTMLElement, query: URLSearchParams): Promise<void> {
  const scene = new Scene();
  const only = query.get('only');
  const camera = new PerspectiveCamera(only ? 22 : 34, innerWidth / innerHeight, 0.05, 400);
  const quality = QUALITY[(query.get('level') as QualityLevel | null) ?? 'high'];
  const stage = new Stage(root, scene, camera, new DirectionalLight(), quality, GRADES.evening);
  const assets = new Assets(stage.renderer);
  const backdrop = await Backdrop.create(scene, stage.renderer, { ...EMBERWICK, sun: { ...EMBERWICK.sun, from: [-6, 5.5, 2.5] } });
  backdrop.shadowRange(2);
  stage.sun = backdrop.sun;
  stage.setQuality(quality);
  const [map, normalMap] = await Promise.all([assets.texture('grass'), assets.texture('grass_n')]);
  map.repeat.set(30, 30);
  normalMap.repeat.set(30, 30);
  const floor = new Mesh(new PlaneGeometry(80, 80).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map, normalMap, roughness: 1 }));
  floor.receiveShadow = true;
  scene.add(floor);
  const kinds = PETS.filter((k) => !only || only.split(',').includes(k.id));
  const pets = await Promise.all(kinds.map(async (kind, i) => {
    const pet = new Pet(await assets.model(`pet-${kind.id}`), kind, 16);
    pet.root.position.x = (i - (kinds.length - 1) / 2) * 0.62;
    pet.heading = Number(query.get('turn') ?? 0);
    pet.take((query.get('pose') as PoseName | null) ?? 'sit');
    if (query.has('face')) pet.mood(query.get('face') as 'joy');
    pet.belly = query.has('belly');
    pet.bliss = Number(query.get('bliss') ?? 0);
    pet.flap = Number(query.get('flap') ?? 0);
    if (query.has('mud')) pet.fur.spots[0]!.set(0.06, 0.24, 0.06, 0.07);
    if (query.has('hand')) pet.touchFur(0, new Vector3(pet.root.position.x, 0.45, 0.2), new Vector3(1, 0, 0));
    pet.fur.layers = Number(query.get('layers') ?? 16);
    scene.add(pet.root);
    Object.assign(window, { pet, again: () => stage.render() });
    return pet;
  }));
  const [height, distance] = [Number(query.get('height') ?? 0.3), Number(query.get('distance') ?? (only ? 1.9 : 3.4))];
  camera.position.set(0, height + 0.22, distance);
  camera.lookAt(0, height, 0);
  stage.resize(innerWidth, innerHeight);
  for (let i = 0; i < 30 * Number(query.get('t') ?? 2); i++) {
    wind.time.value += 1 / 30;
    for (const pet of pets) {
      if (query.has('walk')) {
        const { x, z } = pet.root.position;
        pet.walk(1 / 30, { x: x + 1, z: z + 0.2 }, Number(query.get('walk')));
        pet.root.position.set(x, 0, z);
      }
      pet.update(1 / 30);
    }
  }
  backdrop.follow(new Vector3());
  stage.renderer.info.autoReset = false;
  stage.render();
  root.dataset.ready = String(stage.renderer.info.render.triangles);
  root.dataset.calls = String(stage.renderer.info.render.calls);
}
