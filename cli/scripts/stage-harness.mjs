// Stage the Harness runtime without its manifest, bin, development dependencies or test fixtures.
// Preserve the layout used by import.meta.url, Pi profile fingerprints and standalone helpers.
import { cp, mkdir, readFile, rm } from 'node:fs/promises';
const source = new URL('../../harness/', import.meta.url);
const target = new URL('../dist/harness/', import.meta.url);
const {files} = JSON.parse(await readFile(new URL('package.json', source), 'utf8'));
await rm(target, {recursive:true, force:true});
await mkdir(target, {recursive:true});
await cp(new URL('../LICENSE', source), new URL('../LICENSE', target));
for (const file of files) await cp(new URL(file, source), new URL(file, target), {recursive:true});
