import { Mesh, MeshStandardMaterial, NeutralToneMapping, PerspectiveCamera, PlaneGeometry, Scene, Vector3, WebGLRenderer, PCFShadowMap } from 'three';
import { Assets } from '../engine/assets';
import { Grass } from '../engine/grass';
import { Hero, type Face } from '../engine/hero/hero';
import { Backdrop, characterLook, EMBERWICK, SUNNY, wind } from '../engine/look';
import { Scatter } from '../engine/scatter';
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
