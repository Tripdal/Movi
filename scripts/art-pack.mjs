/** Packs what Blender exported (`.cache/art/export`) for the web: small geometry, graphics card textures. */
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, textureCompress, weld } from '@gltf-transform/functions';
import { encodeToKTX2 } from 'ktx2-encoder';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const from = '.cache/art';
const to = 'public/assets';
const only = process.argv.slice(2);
const wanted = (name) => only.length === 0 || only.some((o) => name.includes(o));
const kb = async (path) => `${Math.round((await stat(path)).size / 1024)} KB`;

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
await mkdir(join(to, 'models'), { recursive: true });
await mkdir(join(to, 'textures'), { recursive: true });

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
});
for (const file of (await readdir(join(from, 'export'))).filter((f) => f.endsWith('.glb') && wanted(f))) {
  const doc = await io.read(join(from, 'export', file));
  doc.setLogger({ debug() {}, info() {}, warn: console.warn, error: console.error });
  await doc.transform(
    dedup(),
    prune({ keepAttributes: false, keepLeaves: true }),
    weld(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 92 }),
    // Colours are stored in linear light. 8 bits would show steps in the dark parts.
    meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizeColor: 12, quantizePosition: 14, quantizeNormal: 10 }),
  );
  const path = join(to, 'models', file);
  await io.write(path, doc);
  console.log(path, await kb(path));
}

/** Repeating surfaces. `*_n` are normal maps and get the better but larger encoding. */
const pictures = await readdir(join(from, 'textures')).catch(() => []);
for (const file of pictures.filter((f) => /\.(png|webp)$/.test(f) && wanted(f))) {
  const name = basename(file, extname(file));
  const isNormal = name.endsWith('_n');
  const isData = isNormal || name.endsWith('_d');
  const data = await encodeToKTX2(new Uint8Array(await readFile(join(from, 'textures', file))), {
    isUASTC: isNormal,
    generateMipmap: true,
    isPerceptual: !isData,
    isSetKTX2SRGBTransferFunc: !isData,
    isNormalMap: isNormal,
    needSupercompression: isNormal,
    qualityLevel: 200,
    imageDecoder: async (buffer) => {
      const { data: raw, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      return { data: new Uint8Array(raw), width: info.width, height: info.height };
    },
  });
  const path = join(to, 'textures', `${name}.ktx2`);
  await writeFile(path, data);
  console.log(path, await kb(path));
}
