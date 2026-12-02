import * as fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { exact, digest, Rejected } from '../src/config.ts';
export interface NativeResult { content: { type: 'text'; text: string }[]; details?: unknown; structuredContent?: unknown; isError?: boolean }
export interface FileOperations {
  access(p: string): Promise<void>; readFile(p: string): Promise<Buffer>; writeFile(p: string, content: string): Promise<void>;
  mkdir(p: string): Promise<void>; detectImageMimeType(p: string): Promise<null>;
}
const files = ['package.json', 'dist/bundle/cli.js', 'dist/index.js', 'dist/core/tools/index.js',
  'dist/core/tools/read.js', 'dist/core/tools/write.js', 'dist/core/tools/edit.js', 'dist/core/tools/edit-diff.js',
  'dist/core/tools/path-utils.js', 'dist/core/tools/file-mutation-queue.js', 'dist/core/tools/truncate.js',
  'dist/utils/paths.js', 'dist/utils/text.js'];
export async function nativeIdentity(entry: string): Promise<{ root: string; digest: string }> {
  const cli = await exact(await fs.realpath(entry), 'file');
  if (!cli.endsWith('/dist/bundle/cli.js')) throw new Rejected('UNSUPPORTED_PI_PROFILE');
  const root = path.resolve(path.dirname(cli), '../..');
  const pkg = JSON.parse(await fs.readFile(await exact(path.join(root, 'package.json'), 'file'), 'utf8'));
  if (pkg.name !== '@earendil-works/pi-coding-agent' || pkg.version !== '1.4.0') throw new Rejected('UNSUPPORTED_PI_PROFILE');
  const hashes: Record<string, string> = {}; let total = 0;
  for (const file of files) {
    const p = await exact(path.join(root, file), 'file'), st = await fs.stat(p);
    if (st.size > 67108864 || (total += st.size) > 134217728) throw new Rejected('NATIVE_IDENTITY_UNSUPPORTED');
    const hash = createHash('sha256'); for await (const b of createReadStream(p)) hash.update(b);
    hashes[file] = 'sha256:' + hash.digest('hex');
  }
  return { root, digest: digest({ profile: 'pi-native-files-v1', root, version: '1.4.0', hashes }) };
}
const loaded = new Map<string, { digest: string; sdk: any }>();
export async function executeNative(entry: string, kind: 'read' | 'write' | 'edit', workspace: string, params: unknown,
  signal: AbortSignal | undefined, ctx: unknown, operations: FileOperations, expectedNativeDigest: string): Promise<NativeResult> {
  const identity = await nativeIdentity(entry);
  if (identity.digest !== expectedNativeDigest) throw new Rejected('NATIVE_PROFILE_CHANGED');
  let cached = loaded.get(identity.root);
  if (!cached) {
    const sdk = await import(pathToFileURL(path.join(identity.root, 'dist/index.js')).href);
    if (['createReadToolDefinition', 'createWriteToolDefinition', 'createEditToolDefinition'].some(k => typeof sdk[k] !== 'function')) throw new Rejected('UNSUPPORTED_NATIVE_API');
    if ((await nativeIdentity(entry)).digest !== identity.digest) throw new Rejected('NATIVE_PROFILE_CHANGED');
    cached = { sdk, digest: identity.digest }; loaded.set(identity.root, cached);
  }
  if (cached.digest !== identity.digest) throw new Rejected('NATIVE_PROFILE_CHANGED');
  const factory = cached.sdk[{ read: 'createReadToolDefinition', write: 'createWriteToolDefinition', edit: 'createEditToolDefinition' }[kind]];
  // Host editing/text matching/rendering semantics are reused, not reimplemented by Harness.
  return factory(workspace, { operations }).execute('harness-bound-native', params, signal, undefined, ctx);
}
