// Opt-in resource exception for one reviewed local compiler artifact, not a
// general increase of workspace file limits or a claim of upstream authenticity.
export const TSX_RUNTIME_PROFILE = 'tsx-esbuild-linux-x64-v1' as const;
export interface RuntimePolicy { profile: typeof TSX_RUNTIME_PROFILE }
export interface RuntimeBinding extends RuntimePolicy { packageDigest: string }
export const RUNTIME_ROOTS = ['node_modules/tsx', 'node_modules/esbuild', 'node_modules/@esbuild/linux-x64'] as const;
export const RUNTIME_BINARY = 'node_modules/@esbuild/linux-x64/bin/esbuild';
export const RUNTIME_BINARY_BYTES = 11427952;
export const RUNTIME_BINARY_DIGEST = 'sha256:e1698a3d5c6c0798fee4fd3b5cc816651f460c63d390a7a26ea4beb0b1884100';
export const ESBUILD_VERSION = '0.28.2';
export const runtimeMember = (p: string): boolean => RUNTIME_ROOTS.some(root => p === root || p.startsWith(root + '/'));
export function inputFileLimit(p: string, runtime?: RuntimePolicy): number {
  return runtime?.profile === TSX_RUNTIME_PROFILE && p === RUNTIME_BINARY ? RUNTIME_BINARY_BYTES : 8388608;
}
