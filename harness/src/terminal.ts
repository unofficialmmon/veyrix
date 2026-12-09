import path from 'node:path';
import { createInterface } from 'node:readline';
import { loadPlan, Rejected } from './config.ts';
import type { Plan } from './config.ts';
import { blocked, createVerifier, executionBlockReason } from './verifier.ts';
import type { Options, Result } from './verifier.ts';
import { redact } from './redact.ts';

// Wait for the entire write; Node calls the callback before emitting a stream error.
export function writeOutput(stream: NodeJS.WriteStream, data: Buffer | string): Promise<boolean> {
  return new Promise(resolve => {
    const failed = () => resolve(false);
    stream.once('error', failed);
    try {
      stream.write(data, error => {
        if (error) failed();
        else { stream.off('error', failed); resolve(true); }
      });
    } catch { stream.off('error', failed); failed(); }
  });
}

// Quote before scrubbing so controls in configured arguments cannot alter the approval screen.
function literal(value: string): string {
  return JSON.stringify(value).replace(/[\p{Cf}\u007f-\u009f\u2028\u2029]/gu, c => `\\u{${c.codePointAt(0)!.toString(16)}}`);
}
export function preview(value: string, known: string[] = []): string {
  return redact(literal(value), known.map(v => literal(v).slice(1, -1)));
}
export function formatPlan(plan: Plan, gateId: string, stateDirectory: string, selection: 'single' | 'task' = 'single'): string {
  const gate = plan.config.gates[gateId], binding = plan.bindings[gateId];
  const known = Object.values(gate.env);
  return [
    'Veyrix Harness — 실행 계획',
    `프로젝트: ${preview(plan.workspace)}`,
    `설정: ${preview(plan.configPath)}`,
    `Gate: ${gateId} (${gate.claimKind})`,
    ...(plan.config.taskGatePolicy?[`Task 필수 test Gates: ${plan.config.taskGatePolicy.requiredGateIds.join(', ')}. 이 단일 실행은 task 전체 검사/완료가 아닙니다.`]:[]),
    `실행 파일: ${preview(binding.executable, known)}`,
    `작업 경로: ${preview(binding.cwd)}`,
    '인자 (shell 명령이 아닌 개별 argv):',
    ...(binding.executionArgv ?? gate.argv).map((arg, i) => `  [${i}] ${preview(arg, known)}`),
    ...(binding.tsx ? [`Loader: tsx ${binding.tsx.version}; package ${binding.tsx.packageDigest}`] : []),
    ...(plan.config.snapshot?.profile === 'workspace-inputs-v2' && plan.config.snapshot.runtime ? [
      'Runtime: tsx-esbuild-linux-x64-v1; workspace의 명시한 3개 package tree를 복사합니다. 자동 설치/fallback 없음.',
      '파일당 기본 8 MiB 유지. 고정 compiler binary 한 개만 11427952 bytes/고정 SHA-256 예외. 전체 32 MiB/시간/entry 한도 유지.',
      '고정 compiler 환경: ESBUILD_BINARY_PATH(image 내부), TSX_DISABLE_CACHE=1, ESBUILD_WORKER_THREADS=0. 사용자 Gate env 허용 아님.',
    ] : []),
    `환경 변수 이름: ${Object.keys(gate.env).join(', ') || '없음'} (값은 숨김)`,
    plan.config.execution.backend ? 'HOME/TMPDIR: container /tmp (제한된 tmpfs); 부모 환경 상속 없음' : 'HOME/TMPDIR: 새 임시 디렉터리; 부모 환경을 통째로 상속하지 않음',
    ...(plan.config.execution.backend ? [
      '실험 backend: docker-input-image-v1; native workspace 실행으로 fallback하지 않음',
      `로컬 daemon: ${preview(plan.config.execution.backend.socket)} / ${preview(plan.config.execution.backend.daemonId)}`,
      `고정 base image: ${plan.config.execution.backend.image} (${plan.config.execution.backend.platform})`,
      '허용된 파일의 실제 내용을 로컬 daemon의 임시 image에 복사합니다. 원본 workspace/socket/HOME mount 없음.',
      '실행 위치: /vh-workspace; 파일 mode는 0644/0755로 정규화. 원본 경로/권한과 다른 환경입니다.',
      'readonly rootfs / network none / UID 65534 / cap-drop ALL / no-new-privileges; 내부 사전 점검 실패 시 project code 실행 안 함.',
      '메모리 256 MiB / PID 64 / CPU 1; 관리 요청별 15초 한도. 불명 효과는 기록/잠금을 보존하며 자동 채택·재시도하지 않음.',
      ...(plan.config.execution.backend.watchdog ? ['Container watchdog: container-gate-timeout-v1; Gate timeout을 container 내부 launcher에도 적용합니다. 부모 사망 뒤에도 launcher가 동작할 때 실행을 종료하지만 자원/잠금 자동 복구·총 task/model hard deadline은 아닙니다.'] : []),
      '임시 image/container는 확인된 소유 ID로 정리합니다. 실패/중단 시 복사한 내용이 daemon에 남을 수 있습니다.',
      'source 수집은 원자적 snapshot이 아닙니다. 전체 입력 closure·host 보호·엄격한 Modify·FRESH를 보장하지 않습니다.',
    ] : []),
    `판정: ${gate.parser}${gate.minimumTests ? `; 최소 eligible pass ${gate.minimumTests}` : '; 테스트 커버리지 아님'}`,
    ...(gate.testExpectations ? [
      `필수 test leaf: ${gate.testExpectations.profile}; ${gate.testExpectations.requiredPaths.length}개 (숫자 최소 수와 별개)`,
      ...gate.testExpectations.requiredPaths.map((names,i)=>`  [${i}] ${preview(JSON.stringify(names),known)}`),
      '각 계층 이름이 정확히 하나의 passing eligible leaf와 일치해야 합니다. 이름/개수는 assertion 품질·의미·전체 acceptance 증명이 아닙니다.',
    ] : []),
    ...(gate.testInputs ? [
      '고정 테스트 입력: fixed-test-inputs-v1 (workspace 상대 경로/검토한 bytes; 읽기 권한 확대 없음)',
      ...gate.testInputs.files.map(f => `  ${preview(f.path)} — ${f.digest}`),
      '공통 Docker 복사 buffer의 지문을 대조하고 Pi 쓰기를 거절합니다. hash 자동 갱신/본문 품질·전체 import closure 증명은 없습니다.',
    ] : []),
    `한도: ${(gate.timeoutMs / 1000).toFixed(1)}초 / 출력 ${gate.maxOutputBytes} bytes`,
    `증거 저장소: ${preview(stateDirectory)}`,
    `trustedProjectCode: ${plan.config.execution.trustedProjectCode}`,
    `필수 통제: ${plan.config.execution.requiredControls.length ? plan.config.execution.requiredControls.map(c => preview(c)).join(', ') : '없음'}`,
    `계획 지문: ${plan.planDigest} (복사·입력 불필요)`,
    '계획 지문 범위: 설정 bytes, 실행 파일, 테스트 경로, loader/launcher, Node·Docker client identity. 소스·테스트 파일 내용은 계획 지문에 포함되지 않습니다. 같은 확인으로 이후 수정된 코드를 검사합니다 (고정 테스트 입력의 지문은 설정에 포함).',
    ...(plan.config.snapshot ? (selection === 'task' || plan.config.snapshot.requiredFiles?.length || plan.config.snapshot.profile === 'workspace-inputs-v2' ? [
      `추가 입력 관찰: ${plan.config.snapshot.profile} (모든 Gate 공통, 부분 관찰)`,
      `읽을 경로: ${plan.config.snapshot.readPaths.map(p => preview(p, known)).join(', ')} (디렉터리는 재귀)`,
      `추가 읽기 제외: ${plan.config.snapshot.excludePaths.map(p => preview(p, known)).join(', ') || '없음'}`,
      ...(plan.config.snapshot.requiredFiles?.length ? [
        `필수 입력 파일: ${plan.config.snapshot.requiredFiles.map(p => preview(p, known)).join(', ')}`,
        '모든 실행 경로에서 dispatch 전 확인합니다. 누락/제외/읽기 불명은 BLOCKED이며 확인으로 면제하지 않습니다.',
      ] : []),
      ...(plan.config.snapshot.profile === 'workspace-inputs-v2' ? [
        'Git 메타데이터 추가 읽기: 루트 .git/index만 (SHA-1 index v2/v3); config/hooks/objects/HEAD는 읽지 않습니다.',
        `의존성 추가 읽기: ${plan.config.snapshot.dependencyRoots.map(p => preview(p, known)).join(', ') || '없음'} (선택한 설치 tree만; 전체 의존성 증명 아님)`,
        `출력 선언: ${plan.config.snapshot.outputPaths.map(p => preview(p, known)).join(', ') || '없음'} (inventory만 분리; 입력 해시에서 제외하지 않음)`,
        '고정 runner 계획/OS/Node 환경 identity를 기록합니다. 전체 OS/환경 closure는 미확인입니다.',
        selection === 'task' ? '확인 후 최초 입력 baseline을 불변 저장합니다. 재확인으로 초기화하지 않으며 실행 전후/status에서도 관찰합니다.' : '이번 호출은 v2 domain 사전 검사만 수행합니다. 최초 task baseline/전후 관찰 쌍은 만들지 않습니다.',
        '불명 index/추적 입력/선택 의존성/환경은 dispatch 전 BLOCKED입니다. 알려진 비밀 파일 이름은 예외 없이 제외합니다.',
      ] : [selection === 'task' ? 'task run 전후와 task status에서도 관찰합니다. .git/node_modules 및 알려진 비밀 파일명은 추가 관찰에서 제외합니다.' : '이번 호출은 필수 파일 확인을 위한 부분 관찰만 수행합니다. 전후/current task snapshot을 수집하지 않습니다.']),
      'Git ignore는 적용하지 않습니다. 격리/전체 의존성 증명/안정된 실행 snapshot이 아니며 FRESH를 부여하지 않습니다.',
    ] : ['입력 snapshot 설정은 task run/status 전용입니다. 이번 단일 run에서는 수집하지 않습니다.']) : []),
    '',
    plan.config.execution.backend ? '주의: 실험 Docker 실행 경로이며 인증된 isolation 등급은 없습니다. daemon/host/동일 사용자 공격은 신뢰 경계 밖입니다.' : '주의: OS 사용자 권한으로 실행합니다. 샌드박스/네트워크·비밀 접근 격리는 없습니다.',
    '표시에서 감지된 비밀은 숨깁니다. 원본 설정의 실제 값도 검토하세요.',
    selection === 'single' ? '확인은 이 계획의 1회 실행 선택이며, 파일 snapshot·인간 인증·VERIFIED 승인이 아닙니다.' : '작업 확인은 고정 계획의 제한된 반복 검증과 표시된 추가 읽기 선택입니다. 불변 실행 snapshot·인간 인증·VERIFIED 승인이 아닙니다.',
  ].join('\n');
}
const hints: Record<string, string> = {
  INVALID_CLI_ARGUMENTS: '인자를 확인하세요. --help로 사용법을 볼 수 있습니다. run에는 --yes/--approve를 줄 수 없습니다.',
  INTERACTIVE_TTY_REQUIRED: 'run은 입력과 출력이 모두 터미널이어야 합니다. 파이프/자동화는 inspect 후 verify --approve를 사용하세요.',
  APPROVAL_CANCELLED: '확인하지 않아 실행하지 않았습니다. 빈 입력, 거절, EOF, 중단은 승인으로 처리하지 않습니다.',
  PROJECT_CODE_NOT_TRUSTED: '설정의 trustedProjectCode가 false입니다. 코드를 신뢰할 때만 원본 설정에서 true로 변경하세요. 이 명령은 설정을 바꾸지 않습니다.',
  REQUIRED_CONTROLS_UNSUPPORTED: '필수 통제를 제공할 backend가 없습니다. 확인 입력으로 우회하거나 필요한 통제를 제거하지 마세요.',
  UNSUPPORTED_RUNTIME: '지원 범위는 Linux / Node 24.15.0입니다.',
  DOCKER_UNSUPPORTED_DAEMON: '고정한 로컬 daemon/version/rootless/cgroup 통제를 확인하지 못했습니다. 다른 daemon이나 native 실행으로 대체하지 않습니다.',
  DOCKER_BOOTSTRAP_OR_GATE_REJECTED: 'container 내부 통제 사전 검사 또는 Gate가 125로 종료했습니다. PASS로 처리하지 않습니다.',
  DOCKER_NEEDS_RECONCILIATION: 'Docker 효과/정리를 확정하지 못했습니다. 기록된 소유 자원만 조사하고 잠금·원본 자원을 임의로 변경하지 마세요.',
  INPUT_DOMAIN_UNOBSERVED: 'v2 입력 domain을 확인하지 못했습니다. index 형식·허용 읽기 범위·선택 의존성·환경·한도를 확인하세요. 필수 통제를 제거하거나 잠금을 우회하지 마세요.',
  TEST_INPUTS_CHANGED: '검토한 테스트/참조 입력 bytes와 실행 복사본이 다릅니다. 기준을 지우거나 지문만 갱신해 통과시키지 말고 변경 의도를 검토하세요. 기존 task의 자동 재바인딩은 없습니다.',
  TEST_INPUTS_UNOBSERVED: '고정 테스트/참조 입력을 기존 읽기 범위에서 수집하지 못했습니다. 제외/비밀 보호/한도를 유지하며 자동으로 추가 읽지 않습니다.',
  REQUIRED_TESTS_UNSATISFIED: '완전한 TAP에서 고정한 필수 leaf를 각각 하나의 passing test로 확인하지 못했습니다. 누락/비통과/중복 경로를 확인하세요. 다른 테스트의 통과 수나 이름만으로 우회하지 않습니다.',
  REQUIRED_INPUTS_UNOBSERVED: '선언한 필수 파일을 허용된 범위에서 확인하지 못해 실행하지 않았습니다. 누락/읽기 오류를 확인하세요. 통제나 제외를 자동 완화하지 않습니다.',
  PLAN_DRIFT: '확인한 계획이 변경되었습니다. 실행하지 않았습니다. 변경을 검토하세요. run은 새 확인, 고정 task 계약은 새 작업 ID가 필요합니다.',
  PLAN_NOT_APPROVED: '확인한 계획과 현재 계획이 일치하지 않습니다. 새 계획을 검토하세요.',
  BUSY: '같은 workspace/store의 실행 또는 미정리 예약이 있습니다. 잠금을 임의로 지우지 마세요.',
  TASK_NOT_APPROVED: '아직 DRAFT입니다. task approve --id ID로 고정 계획을 확인하세요.',
  TASK_ALREADY_EXISTS: '같은 workspace에 이 작업 ID가 있습니다. task status/approve로 조회·확인하거나 새 ID를 지정하세요. 덮어쓰지 않습니다.',
  TASK_STOPPED: '중단된 작업입니다. 자동 재개/승인 재사용은 하지 않습니다.',
  TASK_ATTEMPT_LIMIT: '작업의 예약 횟수 한도를 소진했습니다. 재승인으로 소비량을 초기화하지 않습니다.',
  TASK_BUSY_OR_UNRECONCILED: '작업 예약/잠금이 남아 있습니다. 실행 중인지 종료 후 미정리인지 자동 판별하지 않습니다. 잠금을 임의로 지우지 마세요.',
  TASK_NEEDS_RECONCILIATION: '실행·증거 연결·중단 상태를 확정하지 못했습니다. 예약을 유지하며 자동 재실행하지 않습니다.',
};
export function formatResult(result: Result): string {
  const lines = [`결과: ${result.status}${result.gateId ? ` — ${result.gateId}` : ''}`, `사유: ${result.reasonCodes.join(', ')}`];
  for (const code of result.reasonCodes) if (hints[code]) lines.push(hints[code]);
  if (result.diagnostic) {
    lines.push(`안내: ${preview(result.diagnostic.message)}`);
    if (result.diagnostic.path) lines.push(`경로: ${preview(result.diagnostic.path)}`);
  }
  if (result.tests) {
    const t = result.tests;
    lines.push(`테스트: 통과 ${t.passed} / 실패 ${t.failed} / 건너뜀 ${t.skipped} / TODO ${t.todo} / 취소 ${t.cancelled} / 총 ${t.total}`);
  } else if (result.claimKind === 'check') lines.push('명령 결과이며 테스트 커버리지 증거는 아닙니다.');
  if (result.testExpectations) {
    const e=result.testExpectations;lines.push(`필수 leaf 관찰: ${e.state}; 일치 ${e.matched}/${e.expected}`);
    for(const u of e.unmet)lines.push(`  필수 leaf index [${u.index}]: ${u.reason} (이름 원문은 승인 설정 참조)`);
  }
  if (result.execution) lines.push(`실행 시간: ${(result.execution.durationMs / 1000).toFixed(2)}초; 종료 코드: ${result.execution.exitCode ?? '없음'}; outcome: ${result.execution.outcome}`);
  if (result.evidenceId) lines.push(`기록 ID: ${result.evidenceId}`);
  if (result.failureExcerpt) {
    lines.push('실패 발췌 (판정 근거가 아닌 진단 로그):');
    for (const line of result.failureExcerpt.split('\n')) lines.push(`  | ${literal(line)}`);
  }
  lines.push('freshness: UNKNOWN / completion: UNAVAILABLE / isolation: none');
  return lines.join('\n');
}

/** TTY is a transport check, not human/operator authentication. No /dev/tty or piped-yes fallback. */
export function confirm(signal: AbortSignal, question = '이 계획을 한 번 실행할까요?'): Promise<boolean> {
  if (signal.aborted || process.stdin.readableEnded) return Promise.resolve(false);
  return new Promise(resolve => {
    const rl = createInterface({ input: process.stdin, terminal: false, crlfDelay: Infinity });
    let settled = false;
    const finish = (accepted: boolean): void => {
      if (settled) return;
      settled = true;
      signal.removeEventListener('abort', cancel);
      rl.close();
      resolve(accepted);
    };
    const cancel = () => finish(false);
    rl.once('line', line => { const answer = line.trim().toLowerCase(); finish(answer === 'y' || answer === 'yes'); });
    rl.once('close', cancel);
    rl.once('error', cancel);
    signal.addEventListener('abort', cancel, { once: true });
    if (signal.aborted) cancel();
    else process.stdout.write(`\n${question} [y/N]: `);
  });
}
export async function runGuided(options: Omit<Options, 'approvedPlanDigest' | 'allowedGateIds' | 'approvedConfigDigest'> & { gateId?: string }, signal: AbortSignal): Promise<Result> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return blocked('INTERACTIVE_TTY_REQUIRED');
  const plan = await loadPlan(options.workspace, options.configPath);
  const ids = Object.keys(plan.config.gates);
  const gateId = options.gateId ?? (ids.length === 1 ? ids[0] : undefined);
  if (!gateId) throw new Rejected('GATE_REQUIRED', { message: `여러 Gate가 있습니다. --gate로 하나를 선택하세요: ${ids.join(', ')}` });
  if (!Object.hasOwn(plan.config.gates, gateId)) throw new Rejected('INVALID_GATE_SELECTION', { message: `설정된 Gate: ${ids.join(', ')}` });
  if (signal.aborted) return blocked('APPROVAL_CANCELLED', gateId);
  const directory = path.resolve(options.stateRoot);
  console.log(formatPlan(plan, gateId, directory));
  const policyBlock = executionBlockReason(plan.config);
  if (policyBlock) return blocked(policyBlock, gateId);
  if (!(await confirm(signal)) || signal.aborted) return blocked('APPROVAL_CANCELLED', gateId);
  console.log('\n확인한 계획을 다시 검사합니다...');
  // Keep the displayed digest. Never replace it with a newer digest after confirmation.
  const verifier = await createVerifier({ workspace: plan.workspace, configPath: plan.configPath, stateRoot: directory,
    approvedPlanDigest: plan.planDigest, approvedConfigDigest: plan.configDigest, allowedGateIds: [gateId] });
  if (verifier.planDigest !== plan.planDigest) return blocked('PLAN_DRIFT', gateId);
  if (signal.aborted) return blocked('APPROVAL_CANCELLED', gateId);
  console.log(`실행 중: ${gateId}`);
  return verifier.verify({ gateId }, signal);
}
