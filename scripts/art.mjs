/**
 * Rebuilds all art: downloads and repaints the surfaces, models everything with Blender, packs it for the web.
 * `npm run art` does everything, `npm run art -- dash hero` only the scripts with these names.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const venv = '.cache/blender';
const python = process.env.MOVI_BLENDER_PYTHON ?? `${process.cwd()}/${venv}/bin/python`;

function run(command, args) {
  return new Promise((resolve, reject) => {
    let log = '';
    const started = Date.now();
    const child = spawn(command, args, { env: { ...process.env, MOVI_BLENDER_PYTHON: python } });
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (d) => (log += d));
    child.on('error', reject);
    child.on('close', (code) => {
      const name = [command, ...args].join(' ');
      console.log(`${code ? 'FAILED' : 'done  '} ${name} (${Math.round((Date.now() - started) / 1000)} s)`);
      if (code) reject(new Error(`${name}\n${log.slice(-3000)}`));
      else resolve();
    });
  });
}

const MODELS = { nature: ['nature.py'], houses: ['houses.py'], gloomlings: ['gloomlings.py'], 'hero-runner': ['hero.py', 'runner'], 'hero-mage': ['hero.py', 'mage'], dash: ['dash.py'],
  ...Object.fromEntries(['puppy', 'kitten', 'bunny', 'hedgehog', 'owl', 'dragon'].map((name) => [`pet-${name}`, ['pets.py', name]])), 'pet-hand': ['petthings.py', 'hand'], 'pet-things': ['petthings.py', 'things'],
  ...Object.fromEntries(['beach', 'snow', 'candy', 'night', 'mine', 'canyon', 'roofs', 'sky', 'lava', 'moon'].map((name) => [`land-${name}`, ['lands.py', name]])),
};
const only = process.argv.slice(2);
const wanted = (name) => only.length === 0 || only.some((o) => name.includes(o));

if (!process.env.MOVI_BLENDER_PYTHON && !existsSync(python)) {
  console.log('Installing Blender as a Python module, about 430 MB. It needs Python 3.13 and uv (https://docs.astral.sh/uv).');
  await run('uv', ['venv', '--python', '3.13', venv]);
  await run('uv', ['pip', 'install', '--python', python, '-r', 'art/requirements.txt']);
}
await mkdir('.cache/art/export', { recursive: true });
if (wanted('paint')) await run('art/scripts/py.sh', ['paint.py']);
// Three at a time: each one needs a processor core and up to a few GB of memory.
const jobs = Object.entries(MODELS).filter(([name]) => wanted(name));
await Promise.all([0, 1, 2].map(async () => {
  for (let job; (job = jobs.shift()); ) await run('art/scripts/py.sh', job[1]);
}));
await run('node', ['scripts/art-pack.mjs']);
