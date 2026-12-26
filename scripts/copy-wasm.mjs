// Copies the pinned MediaPipe runtime into public/, so we serve it from our own site and never from a CDN.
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
