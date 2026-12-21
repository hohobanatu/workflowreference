import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const path = join(root, 'stryker-results.json');
const report = JSON.parse(readFileSync(path, 'utf8'));
report.projectRoot = '.';
writeFileSync(path, `${JSON.stringify(report, null, 2)}\n`);
