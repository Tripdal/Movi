// Copies the pinned MediaPipe runtime and licences into public/. We serve them from our own site, never from a CDN.
import { cp, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const from = `${root}node_modules/@mediapipe/tasks-vision/wasm/`;
const to = `${root}public/mediapipe/wasm/`;
await mkdir(to, { recursive: true });
for (const name of ['vision_wasm_internal', 'vision_wasm_module_internal']) {
  await cp(`${from}${name}.js`, `${to}${name}.js`);
  await cp(`${from}${name}.wasm`, `${to}${name}.wasm`);
}

// The licences of the work we ship have to travel with it.
const licences = `${root}public/licences/`;
await mkdir(licences, { recursive: true });
await cp(`${root}node_modules/three/LICENSE`, `${licences}three.txt`);
await cp(`${root}node_modules/@fontsource-variable/baloo-2/LICENSE`, `${licences}baloo-2.txt`);
