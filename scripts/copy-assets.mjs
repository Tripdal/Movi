// Copies the pinned MediaPipe runtime and licences into public/. We serve them from our own site, never from a CDN.
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const from = `${root}node_modules/@mediapipe/tasks-vision/wasm/`;
const to = `${root}public/mediapipe/wasm/`;
await mkdir(to, { recursive: true });
for (const name of ['vision_wasm_internal', 'vision_wasm_module_internal']) {
  await cp(`${from}${name}.js`, `${to}${name}.js`);
  await cp(`${from}${name}.wasm`, `${to}${name}.wasm`);
}

// Unpacks textures for the graphics card of the player. The original builds two functions from text, which our content
// security policy forbids. These are the same functions written out.
const basis = `${root}node_modules/three/examples/jsm/libs/basis/`;
await mkdir(`${root}public/basis/`, { recursive: true });
await cp(`${basis}basis_transcoder.wasm`, `${root}public/basis/basis_transcoder.wasm`);
const written = {
  'newFunc(Function,args)(...closureArgs)': `function(...values){const cleanup=needsDestructorStack?[]:null;const wired=[];
if(isClassMethodFunc)wired.push([argTypes[1],argTypes[1].toWireType(cleanup,this)]);
for(let i=0;i<argCount-2;i++)wired.push([argTypes[i+2],argTypes[i+2].toWireType(cleanup,values[i])]);
const result=cppInvokerFunc(cppTargetFunc,...wired.map(w=>w[1]));
if(needsDestructorStack)runDestructors(cleanup);else for(const [type,value] of wired)if(type.destructorFunction)type.destructorFunction(value);
if(returns)return argTypes[0].fromWireType(result)}`,
  'newFunc(Function,params)(...args)': `function(object,target,destructorsRef,at){const values=[];
for(let i=0,offset=0;i<argCount;offset+=types[i]["argPackAdvance"],i++)values.push(types[i].readValueFromPointer(at+offset));
const result=kind===1?new target(...values):target.call(...(kind===0?[object]:[]),...values);
if(!retType.isVoid)return emval_returnValue(retType,destructorsRef,result)}`,
};
let transcoder = await readFile(`${basis}basis_transcoder.js`, 'utf8');
for (const [generated, same] of Object.entries(written)) {
  if (transcoder.split(generated).length !== 2) throw new Error('The texture unpacker has changed. Check scripts/copy-assets.mjs.');
  transcoder = transcoder.replace(generated, () => same);
}
await writeFile(`${root}public/basis/basis_transcoder.js`, transcoder);

// The licences of the work we ship have to travel with it.
const licences = `${root}public/licences/`;
await mkdir(licences, { recursive: true });
await cp(`${root}node_modules/three/LICENSE`, `${licences}three.txt`);
await cp(`${root}node_modules/@fontsource-variable/baloo-2/LICENSE`, `${licences}baloo-2.txt`);
