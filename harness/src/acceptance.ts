import { Ajv2020 } from 'ajv/dist/2020.js';
import { digest, ID, Rejected } from './config.ts';
import type { Config } from './config.ts';
import { expectationDigest } from './test-expectations.ts';
import type { TestExpectationResult } from './test-expectations.ts';
import type { FreshnessView } from './observation.ts';

export interface AcceptancePolicy {
  profile: 'test-gate-claims-v1';
  criteria: { id: string; claim: string; gateIds: string[] }[];
}
export type AcceptanceBinding = { gateId: string; gateSpecDigest: string; testPolicyDigest: string }[];
const obj = (properties: Record<string, object>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const id = { type: 'string', pattern: ID.source };
const hash = { type: 'string', pattern: '^sha256:[a-f0-9]{64}$', minLength: 71, maxLength: 71 };
export const acceptancePolicySchema = obj({ profile: { const: 'test-gate-claims-v1' }, criteria: {
  type: 'array', minItems: 1, maxItems: 16, items: obj({ id, claim: { type: 'string', minLength: 1, maxLength: 512 },
    gateIds: { type: 'array', minItems: 1, maxItems: 32, uniqueItems: true, items: id } }),
} });
export const acceptanceBindingSchema = { type: 'array', minItems: 1, maxItems: 32, items: obj({ gateId: id, gateSpecDigest: hash, testPolicyDigest: hash }) };
const ajv = new Ajv2020({ strict: true });
const policyValid = ajv.compile<AcceptancePolicy>(acceptancePolicySchema), bindingValid = ajv.compile<AcceptanceBinding>(acceptanceBindingSchema);
/** Inline operator JSON only; no file paths, aliases, JSONC or duplicate decoded
 * keys. The bounded lexical check supplements JSON.parse's grammar validation. */
export function parseAcceptancePolicy(text: string, selectedGates: readonly string[]): AcceptancePolicy {
  if (Buffer.byteLength(text) > 16384) throw new Rejected('INVALID_ACCEPTANCE_POLICY');
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new Rejected('INVALID_ACCEPTANCE_POLICY'); }
  const stack: ({ keys: Set<string>; key: boolean } | null)[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      const start = i;
      for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === '\\') i++;
      const top = stack.at(-1);
      if (top?.key) {
        const key: string = JSON.parse(text.slice(start, i + 1));
        if (top.keys.has(key)) throw new Rejected('INVALID_ACCEPTANCE_POLICY');
        top.keys.add(key); top.key = false;
      }
    } else if (c === '{') stack.push({ keys: new Set(), key: true });
    else if (c === '[') stack.push(null);
    else if (c === '}' || c === ']') stack.pop();
    else if (c === ',' && stack.at(-1)) stack.at(-1)!.key = true;
    if (stack.length > 8) throw new Rejected('INVALID_ACCEPTANCE_POLICY');
  }
  validateAcceptancePolicy(value, selectedGates); return value;
}
function mappedGates(policy: AcceptancePolicy): string[] { return [...new Set(policy.criteria.flatMap(c => c.gateIds))].sort(); }
export function validateAcceptancePolicy(value: unknown, selectedGates: readonly string[]): asserts value is AcceptancePolicy {
  if (!policyValid(value) || Buffer.byteLength(JSON.stringify(value)) > 16384 ||
    new Set(value.criteria.map(c => c.id)).size !== value.criteria.length || value.criteria.some(c =>
      c.claim.trim() !== c.claim || /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(c.claim) || c.gateIds.some(g => !selectedGates.includes(g)))) {
    throw new Rejected('INVALID_ACCEPTANCE_POLICY');
  }
}
/** Only explicit named-leaf test Gates, never arbitrary exit-only checks. The
 * operator asserts the relation to the claim; this does not establish its meaning. */
export function bindAcceptance(policy: AcceptancePolicy, config: Config): AcceptanceBinding {
  return mappedGates(policy).map(gateId => {
    const gate = config.gates[gateId];
    if (!gate || gate.claimKind !== 'test' || !gate.testExpectations) throw new Rejected('ACCEPTANCE_REQUIRES_NAMED_TEST_GATE');
    return { gateId, gateSpecDigest: digest(gate), testPolicyDigest: expectationDigest(gate.testExpectations) };
  });
}
export function validateAcceptanceBinding(policy: AcceptancePolicy | undefined, binding: unknown): void {
  if (!policy) { if (binding !== undefined) throw new Rejected('ACCEPTANCE_BINDING_MISMATCH'); return; }
  if (!bindingValid(binding) || digest(binding.map(b => b.gateId)) !== digest(mappedGates(policy))) throw new Rejected('ACCEPTANCE_BINDING_MISMATCH');
}
interface GateRecord {
  gateId: string; latestStatus: string; evidenceId: string | null; current: FreshnessView; testExpectations?: TestExpectationResult;
}
export interface AcceptanceGateView {
  gateId: string; latestStatus: string; evidenceId: string | null;
  current: { freshness: FreshnessView['freshness'] };
  testExpectationState: TestExpectationResult['state'] | null;
}
export interface AcceptanceView {
  profile: AcceptancePolicy['profile']; policyDigest: string;
  mapping: 'operator-asserted'; assessment: 'historical-latest-gate-records'; claimTruth: 'NOT_ESTABLISHED';
  criteria: { id: string; claim: string; recordedGateCoverage: 'ALL_LATEST_PASS' | 'INCOMPLETE'; gates: AcceptanceGateView[] }[];
}
/** Pure projection of already validated task references. No file discovery,
 * current-input reads, new evidence, old-PASS fallback or task state writes. */
export function acceptanceView(policy: AcceptancePolicy, gates: readonly GateRecord[]): AcceptanceView {
  return { profile: policy.profile, policyDigest: digest(policy), mapping: 'operator-asserted', assessment: 'historical-latest-gate-records', claimTruth: 'NOT_ESTABLISHED',
    criteria: policy.criteria.map(c => {
      const records = c.gateIds.map(id => {
        const gate = gates.find(g => g.gateId === id);
        if (!gate) throw new Rejected('ACCEPTANCE_BINDING_MISMATCH');
        return { gateId: gate.gateId, latestStatus: gate.latestStatus, evidenceId: gate.evidenceId,
          current: { freshness: gate.current.freshness }, testExpectationState: gate.testExpectations?.state ?? null };
      });
      return { id: c.id, claim: c.claim, recordedGateCoverage: records.every(g => g.latestStatus === 'ACTUAL_PASS' && g.testExpectationState === 'SATISFIED') ? 'ALL_LATEST_PASS' : 'INCOMPLETE', gates: records };
    }),
  };
}
