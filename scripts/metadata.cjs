const { mkdir, writeFile } = require('node:fs/promises');
const { join } = require('node:path');
const cds = require('@sap/cds');

async function exportMetadata() {
  const service = 'ProcurementService';
  const model = await cds.load('srv');
  const metadata = cds.compile.to.edmx(model, { service, version: 'v4' });
  const output = join('dist', 'metadata');
  await mkdir(output, { recursive: true });
  await writeFile(join(output, service + '.xml'), metadata);
}

exportMetadata().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
