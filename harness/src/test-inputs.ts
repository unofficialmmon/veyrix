import { Ajv2020 } from 'ajv/dist/2020.js';
import { createHash } from 'node:crypto';

/** Operator-reviewed reference test/data bytes, not a semantic quality proof. */
export interface TestInputs {
  profile: 'fixed-test-inputs-v1'; files: { path: string; digest: string }[];
}
export const testInputsSchema = { type: 'object', additionalProperties: false, required: ['profile', 'files'], properties: {
  profile: { const: 'fixed-test-inputs-v1' }, files: { type: 'array', minItems: 1, maxItems: 64, items: {
    type: 'object', additionalProperties: false, required: ['path', 'digest'], properties: {
      path: { type: 'string', minLength: 1, maxLength: 4096 },
      digest: { type: 'string', pattern: '^sha256:[a-f0-9]{64}$', minLength: 71, maxLength: 71 },
    },
  } },
} };
const validate = new Ajv2020({ strict: true }).compile<TestInputs>(testInputsSchema);
export function validTestInputs(value: unknown): value is TestInputs {
  return validate(value) && Buffer.byteLength(JSON.stringify(value)) <= 16384 &&
    new Set(value.files.map(f => f.path)).size === value.files.length;
}
/** Check only captured execution buffers, never reopen paths or expand read grants. */
export function testInputMismatch(policies: readonly TestInputs[], buffers: ReadonlyMap<string, Buffer>): 'TEST_INPUTS_UNOBSERVED' | 'TEST_INPUTS_CHANGED' | null {
  for (const policy of policies) for (const file of policy.files) {
    const bytes = buffers.get(file.path);
    if (!bytes) return 'TEST_INPUTS_UNOBSERVED';
    if ('sha256:' + createHash('sha256').update(bytes).digest('hex') !== file.digest) return 'TEST_INPUTS_CHANGED';
  }
  return null;
}
