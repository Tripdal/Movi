/** Runs the current gesture code over saved recordings: `npm run eval -- recordings/*.json` */
import { readFileSync } from 'node:fs';
import { describe } from '../src/dev/describe';
import { evaluate } from '../src/dev/evaluate';
import { parseRecording } from '../src/dev/recording';

const files = process.argv.slice(2).filter((a) => a !== '--');
if (files.length === 0) console.log('Usage: npm run eval -- recordings/*.json');
for (const file of files) console.log(`${file}\n${describe(evaluate(parseRecording(readFileSync(file, 'utf8'))))}\n`);
