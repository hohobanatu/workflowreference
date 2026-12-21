import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { checkTexts } from '../dist/reference.js';

const args = process.argv.slice(2);
let source = 'cases';
let destination = 'candidate-output';
for (let index = 0; index < args.length; index += 1) {
  if (args[index] === '--source' && args[index + 1] !== undefined) {
    source = args[index + 1];
    index += 1;
  } else if (args[index] === '--destination' && args[index + 1] !== undefined) {
    destination = args[index + 1];
    index += 1;
  } else {
    throw new Error('usage: node scripts/capture_reference_outputs.mjs --source <cases-dir> --destination <output-dir>');
  }
}
const sourceDirectory = resolve(source);
const destinationDirectory = resolve(destination);
const ids = readdirSync(sourceDirectory, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .filter((id) => {
    try {
      readFileSync(join(sourceDirectory, id, 'expected.json'));
      return true;
    } catch {
      return false;
    }
  })
  .sort();
mkdirSync(destinationDirectory, { recursive: true });
for (const id of ids) {
  const base = join(sourceDirectory, id);
  const result = checkTexts(
    readFileSync(join(base, 'scenario.json'), 'utf8'),
    readFileSync(join(base, 'trace.jsonl'), 'utf8'),
  );
  writeFileSync(join(destinationDirectory, `${id}.json`), `${JSON.stringify({ exitCode: result.exitCode, ...result.output }, null, 2)}\n`);
}
process.stdout.write(`${JSON.stringify({ source: sourceDirectory, destination: destinationDirectory, cases: ids.length })}\n`);
