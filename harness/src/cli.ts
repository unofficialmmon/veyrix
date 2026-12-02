#!/usr/bin/env node
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createVerifier, loadPlan, blockedError, executionBlockReason, view } from './verifier.ts';
import { Store, stateRoot } from './store.ts';
import { Rejected } from './config.ts';
import { redact } from './redact.ts';
import { formatResult, runGuided } from './terminal.ts';
import { workMain } from './work.ts';
import { taskMain } from './task-cli.ts';
import { diagnose } from './diagnose.ts';
import { launchPi } from './launch-pi.ts';
import { reviewStdin, reviewSuggestionInputs } from './detached-review.ts';

const help = `Veyrix Harness — 검증 CLI + 제한된 Pi coding

프로젝트 디렉터리에서:
  node /path/to/veyrix-harness/dist/src/cli.js run

run      계획을 표시하고 y/yes 확인 후 한 번 실행 (TTY 전용)
         --workspace DIR --config FILE --state-dir DIR --gate ID
         Gate가 하나면 자동 선택; 여러 개면 --gate 필수
inspect  실행 계획 JSON (실행하지 않음): --workspace DIR --config FILE
verify   결과 JSON: --workspace DIR --config FILE --gate ID --approve DIGEST --state-dir DIR
report   저장된 결과 JSON: --id UUID --state-dir DIR
review-handoff 별도 작업공간 없는 기록 조회: --expect sha256:... < 비공개-패킷.json (실행·현재 검증 없음)
review-suggestion 검토 제안의 기록 참조만 확인: --expect sha256:... < 패킷.json 3< 제안.json (두 파일 모두 비공개)
diagnose 예약·증거·Docker journal 읽기 전용 조사: --id UUID --workspace DIR --state-dir DIR
         선택: --backend-check read-only --config FILE (명시한 로컬 daemon의 기록된 ID만 조회)
work     호스트 공통 편집방 준비·실행: work --help (별도 opt-in)\ntask     작업 등록·확인·검증 연결·상태·중단: task --help
code     승인한 coding task로 기존 Pi TUI 진입 (TTY 전용):
         --id ID --pi /absolute/pi/dist/bundle/cli.js --agent-dir /private/dedicated-pi-agent --model provider/id
         --workspace DIR --state-dir DIR; 자동 승인/설치/인증 복사/일반 Pi 프로필 활성화 없음

workspace 기본값은 현재 디렉터리, config는 .veyrix-harness/config.json입니다.
run/verify 종료 코드: 0 PASS / 1 FAIL / 2 BLOCKED·취소·오류.
run은 --yes/자동 승인이나 설정 변경을 지원하지 않습니다.
TTY 확인은 인간 인증이 아니며, 샌드박스·VERIFIED 완료 판정은 없습니다.`;

export async function main(argv: string[]): Promise<number> {
  let controller: AbortController | undefined;
  const abort = () => controller?.abort();
  try {
    if (argv.length === 1 && (argv[0] === '--help' || argv[0] === 'help')) { console.log(help); return 0; }
    if (argv[0] === 'work') return await workMain(argv.slice(1));
    if (argv[0] === 'task') return await taskMain(argv.slice(1));
    const [command, ...args] = argv;
    const allowed: Record<string, string[]> = {
      'review-handoff': ['expect'], 'review-suggestion': ['expect'], run: ['workspace', 'config', 'state-dir', 'gate'],
      inspect: ['workspace', 'config'], verify: ['workspace', 'config', 'state-dir', 'gate', 'approve'], report: ['state-dir', 'id'],
      diagnose: ['workspace', 'config', 'state-dir', 'id', 'backend-check'],
      code: ['workspace', 'state-dir', 'id', 'pi', 'agent-dir', 'model'],
    };
    if (!command || !Object.hasOwn(allowed, command)) throw new Rejected('USAGE_INSPECT_VERIFY_REPORT');
    const flags: Record<string, string> = {};
    for (let i = 0; i < args.length; i += 2) {
      const key = args[i].slice(2); const value = args[i + 1];
      if (!args[i].startsWith('--') || !allowed[command].includes(key) || Object.hasOwn(flags, key) || !value || value.startsWith('--')) throw new Rejected('INVALID_CLI_ARGUMENTS');
      flags[key] = value;
    }
    if (command === 'review-handoff'||command === 'review-suggestion') {
      if(!flags.expect)throw new Rejected('REVIEW_PIN_REQUIRED');
      console.log(JSON.stringify(command==='review-suggestion'?reviewSuggestionInputs(flags.expect):reviewStdin(flags.expect)));return 0;
    }
    if (command === 'report') {
      if (!flags.id) throw new Rejected('EVIDENCE_ID_REQUIRED');
      const record = await new Store(flags['state-dir'] || stateRoot()).read(flags.id);
      console.log(JSON.stringify(view(record))); return 0; // Reading a report is not a test pass.
    }
    const workspace = flags.workspace || process.cwd(); const configPath = flags.config || '.veyrix-harness/config.json';
    if (command === 'code') {
      if (!flags.id || !flags.pi || !flags['agent-dir'] || !flags.model) throw new Rejected('PI_LAUNCH_ARGUMENTS_REQUIRED', { message: 'code에는 --id, --pi(설치된 Pi CLI 절대 경로), --agent-dir(별도 최소 agent), --model provider/model-id가 모두 필요합니다. task 승인이나 로그인은 자동으로 하지 않습니다. 준비 순서는 PI_CODING.md를 확인하세요.' });
      return await launchPi({ workspace, stateRoot: flags['state-dir'] || stateRoot(), taskId: flags.id, piCli: flags.pi, agentDir: flags['agent-dir'], model: flags.model });
    }
    if (command === 'diagnose') {
      if (!flags.id) throw new Rejected('EVIDENCE_ID_REQUIRED');
      if (flags['backend-check'] && flags['backend-check'] !== 'read-only') throw new Rejected('INVALID_CLI_ARGUMENTS');
      const result = await diagnose({ stateRoot: flags['state-dir'] || stateRoot(), workspace, configPath, id: flags.id, backendCheck: !!flags['backend-check'] });
      console.log(JSON.stringify(result));
      return result.backendObservation.state === 'BLOCKED' || result.evidence.state === 'INVALID' || result.effectReview.basis === 'BACKEND_RECORDS_DISAGREE' ? 2 : 0;
    }
    if (command === 'run') {
      controller = new AbortController(); process.once('SIGINT', abort); process.once('SIGTERM', abort);
      const result = await runGuided({ workspace, configPath, stateRoot: flags['state-dir'] || stateRoot(), gateId: flags.gate }, controller.signal);
      console.log(formatResult(result));
      return result.status === 'ACTUAL_PASS' ? 0 : result.status === 'ACTUAL_FAIL' ? 1 : 2;
    }
    if (command === 'inspect') {
      const plan = await loadPlan(workspace, configPath);
      const known = Object.values(plan.config.gates).flatMap(g => Object.values(g.env));
      const block = executionBlockReason(plan.config);
      console.log(JSON.stringify({ schemaVersion: 1, recordType: 'verifier-plan', planDigest: plan.planDigest, configDigest: plan.configDigest,
        workspace: plan.workspace, execution: plan.config.execution,
        executionPrecheck: { scope: 'runtime-required-controls-project-trust', state: block ? 'BLOCKED' : 'NO_STATIC_BLOCK',
          firstBlockReason: block ?? null, admission: 'NOT_EVALUATED' },
        ...(plan.config.taskGatePolicy?{taskGatePolicy:plan.config.taskGatePolicy}:{}),
        ...(plan.config.snapshot ? { snapshot: { ...plan.config.snapshot,
          readPaths: plan.config.snapshot.readPaths.map(p => redact(p, known)), excludePaths: plan.config.snapshot.excludePaths.map(p => redact(p, known)),
          ...(plan.config.snapshot.profile === 'workspace-inputs-v2' ? { dependencyRoots: plan.config.snapshot.dependencyRoots.map(p => redact(p, known)), outputPaths: plan.config.snapshot.outputPaths.map(p => redact(p, known)) } : {}),
          ...(plan.config.snapshot.requiredFiles ? { requiredFiles: plan.config.snapshot.requiredFiles.map(p => redact(p, known)) } : {}) } } : {}),
        gates: Object.fromEntries(Object.entries(plan.config.gates).map(([id, gate]) => [id, { ...gate, argv: gate.argv.map(a => redact(a, Object.values(gate.env))), env: Object.keys(gate.env),
          resolvedArgv: (plan.bindings[id].executionArgv ?? gate.argv).map(a => redact(a, Object.values(gate.env))), ...(plan.bindings[id].tsx ? { loader: plan.bindings[id].tsx } : {}) }])),
        warning: plan.config.execution.backend ? 'Experimental local Docker input image: authorized file contents copied to daemon; no original workspace mount or native fallback. Not certified host isolation, atomic source snapshot, native write authority, or VERIFIED completion.' : 'Trusted project code runs with OS-user privileges. No sandbox, native write authority, or VERIFIED completion.' })); return 0;
    }
    if (!flags.gate) throw new Rejected('GATE_REQUIRED');
    const verifier = await createVerifier({ workspace, configPath, stateRoot: flags['state-dir'] || stateRoot(), approvedPlanDigest: flags.approve || '', allowedGateIds: [flags.gate] });
    controller = new AbortController(); process.once('SIGINT', abort); process.once('SIGTERM', abort);
    const result = await verifier.verify({ gateId: flags.gate }, controller.signal);
    console.log(JSON.stringify(result));
    return result.status === 'ACTUAL_PASS' ? 0 : result.status === 'ACTUAL_FAIL' ? 1 : 2;
  } catch (error) { const result = blockedError(error); console.log(argv[0] === 'run' ? formatResult(result) : JSON.stringify(result)); return 2; }
  finally { process.removeListener('SIGINT', abort); process.removeListener('SIGTERM', abort); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) process.exitCode = await main(process.argv.slice(2));
