import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const path = join(root, 'sbom.cyclonedx.json');
const sbom = JSON.parse(readFileSync(path, 'utf8'));
delete sbom.serialNumber;
if (sbom.metadata !== undefined && typeof sbom.metadata === 'object') delete sbom.metadata.timestamp;
if (Array.isArray(sbom.components)) {
  sbom.components.sort((left, right) => String(left['bom-ref'] ?? '').localeCompare(String(right['bom-ref'] ?? '')));
}
writeFileSync(path, `${JSON.stringify(sbom, null, 2)}\n`);
