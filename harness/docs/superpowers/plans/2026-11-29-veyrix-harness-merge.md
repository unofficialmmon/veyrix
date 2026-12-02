# Veyrix + Harness 통합 실행 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** veyrix(Python Skill 배포 CLI)와 veyrix-harness(TS 검증 CLI)를 `unofficialmmon/veyrix` 저장소의 TypeScript 패키지 하나, CLI `veyrix` 하나로 합친다.

**Architecture:** harness 코드는 저장소 `src/`, `test/` 바로 아래에 같은 상대 위치로 들어온다. veyrix Python 모듈은 `src/guides/`에 1:1로 이식한다. Python 구현은 Python↔TS 차분(parity) 테스트와 9개 실제 프로젝트 비교가 통과할 때까지 남겨 두고, 마지막 단계에서 삭제한다.

**Tech Stack:** Node v24.15.0, TypeScript 5.9.3, `node:test`, Ajv 8.17.1, `yaml`(eemeli, 2.x 정확 고정), git CLI. 테스트 도구로 Python 3과 PyYAML 6.0.3(전환 기간).

**Spec:** `docs/superpowers/specs/2026-11-28-veyrix-harness-merge-design.md` (Task 2 전까지는 `/home/lunardev/development/tools/veyrix-harness/docs/superpowers/specs/` 아래)

## Global Constraints

- 런타임: Node **v24.15.0**, Linux. harness Gate/Pi/Docker 경로의 정확 버전 검사(`src/config.ts` `NODE_VERSION`)는 유지한다. guides 명령에는 런타임 차단을 추가하지 않는다.
- runtime 의존성은 `ajv@8.17.1`과 `yaml`(정확 버전 고정) 두 개뿐이다.
- `encoded(value)`는 Python `json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True) + "\n"`과 바이트가 같아야 한다.
- `loadJson`은 중복 키(`DUPLICATE_KEY`)와 `NaN`/`Infinity`/`-Infinity`(`INVALID_JSON`)를 거부한다. `loadYaml`은 YAML 1.1 해석과 중복 키 거부(`DUPLICATE_KEY`), 그 밖의 오류(`INVALID_YAML`)를 PyYAML `StrictLoader`와 같게 한다.
- 오류 코드 문자열은 Python과 같다(`SYMLINK`, `BUSY`, `PIN_REQUIRED`, `UNSAFE_PATH`, `SOURCE`, `DISCOVERY`, `LINK_UNAVAILABLE` 등). 새 코드를 만들지 않는다. 예외: `encoded`의 비정수 숫자 거부(Task 4).
- guides 이식은 동기 API(`fs.*Sync`, `child_process.execFileSync`)로 한다. Python의 실행 순서와 원자적 교체 방식(`O_EXCL` 임시 파일 → `fchmod` → `rename`)을 그대로 따른다.
- `skills/`, `addons/`, `catalog/`, `profiles/`, `pi-prompts/`, `commands/`의 바이트는 Task 18 이전에는 바꾸지 않는다.
- harness의 저장 형식, 종료 코드(0 PASS / 1 FAIL / 2 BLOCKED·취소·오류), `.veyrix-harness/config.json` 경로는 바꾸지 않는다.
- `dist/`, `node_modules/`, 루트 `evidence/`는 커밋하지 않는다.
- 테스트 worker는 최대 2개(`--test-concurrency=2`)다.
- 작업은 git worktree `/home/lunardev/development/tools/veyrix-merge`에서 한다. 원래 veyrix checkout은 다른 세션이 쓰고 있으므로 건드리지 않는다.
- 커밋, push, PR은 단계마다 사용자 확인을 받은 뒤에 한다. 커밋 identity는 `git -C /home/lunardev/development/tools/veyrix log -1 --format='%an <%ae>'`와 같게 한다. 메시지 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`을 붙인다.
- 일회용 스크립트(문서 링크 치환 등)는 scratchpad에 파일로 Write한 뒤 실행한다. heredoc이나 `bash -c` 안에서 치환하지 않는다.
- 결과 보고에는 `ACTUAL_PASS` / `ACTUAL_FAIL` / `NOT_RUN` / `BLOCKED`를 붙인다.

## Review Focus

1. 키 정렬에 대문자, `_`, 한글, BMP 밖 문자(이모지)가 섞인 JSON → Python 코드포인트 순서와 같은 바이트. JS 기본 정렬은 UTF-16 단위라 다르다. (Task 4 `encoded sorts keys by code point`)
2. `veyrix.yml`의 YAML 1.1 스칼라(`yes`, `on`, `012`, `1:20`, `2026-11-29`, `~`) → PyYAML과 같은 타입. 그 결과 manifest 검증도 같은 코드로 거부해야 한다. (Task 4 `loadYaml resolves YAML 1.1 scalars like PyYAML`)
3. 전환 기간에 Python CLI와 TS CLI가 같은 cache를 동시에 쓴다 → 같은 mkdir lock 경로를 써서 한쪽이 `BUSY`를 받는다. (Task 6 `mutex reports BUSY when lock dir exists`)
4. 사용자가 손으로 고친 managed 파일, 또는 `.claude/skills/`의 소유되지 않은 디렉터리 → TS도 Python과 같은 코드로 쓰기 전에 막는다. (Task 13 parity 시나리오 `modified-managed`, `unowned-link-root`)
5. build-info가 없는 설치(로컬 빌드, `npm link`)에서 `--ref` 없이 `init` → `PIN_REQUIRED`. 움직이는 ref로 대신하지 않는다. (Task 6 `installedSource without build-info is PIN_REQUIRED`)

---

## Phase 0 — 준비 (코드 변경 없음)

### Task 0: 백업과 기준선

**Files:**
- Create: `/home/lunardev/development/tools/veyrix-merge-baseline/` (저장소 밖. 기준선 보관)

**Interfaces:**
- Produces: `baseline/python-tests.txt`, `baseline/check-catalog.txt`, `baseline/harness-{typecheck,build,test}.txt`, `baseline/audit/<project>.json`과 `.exit`, `baseline/veyrix-main-sha.txt`. Task 3, 16, 17이 이 파일을 비교 기준으로 쓴다.

- [ ] **Step 1: harness 폴더 백업**

Run: `mkdir -p /home/lunardev/development/tools/veyrix-merge-baseline/audit && tar -C /home/lunardev/development/tools -czf /home/lunardev/development/tools/veyrix-merge-baseline/veyrix-harness-2026-11-29.tar.gz --exclude=node_modules veyrix-harness && sha256sum /home/lunardev/development/tools/veyrix-merge-baseline/*.tar.gz`
Expected: tar 파일과 sha256 한 줄.

- [ ] **Step 2: worktree 생성**

Run: `git -C /home/lunardev/development/tools/veyrix fetch origin && git -C /home/lunardev/development/tools/veyrix worktree add /home/lunardev/development/tools/veyrix-merge -b feat/merge-harness origin/main && git -C /home/lunardev/development/tools/veyrix-merge rev-parse HEAD > /home/lunardev/development/tools/veyrix-merge-baseline/veyrix-main-sha.txt`
Expected: 새 worktree. 원래 checkout의 브랜치와 작업 트리는 그대로다.

- [ ] **Step 3: veyrix 기준선**

Run (worktree에서): `python3 tools/check_catalog.py > ../veyrix-merge-baseline/check-catalog.txt 2>&1; echo $? >> ../veyrix-merge-baseline/check-catalog.txt; PYTHONPATH=src python3 -m unittest discover -s tests -v > ../veyrix-merge-baseline/python-tests.txt 2>&1; echo $? >> ../veyrix-merge-baseline/python-tests.txt`
Expected: 마지막 줄 `0`. 실패하면 실패한 그대로 기록하고 사용자에게 알린다.

- [ ] **Step 4: harness 기준선**

Run (`/home/lunardev/development/tools/veyrix-harness`에서): `npm run typecheck`, `npm run build`, `npm test`. 각 출력을 `baseline/harness-*.txt`에 저장한다.
Expected: 세 명령 모두 exit 0. TAP의 `# pass`, `# fail` 수를 기록한다.

- [ ] **Step 5: 9개 프로젝트 audit 기준선 (읽기 전용)**

대상: `~/development/private/{dongnemoa,smartfarm-flutter,fms,see-you-later,inkmaid,microservice,kilobox,atelier,lol-desktop/mini}`.
Run: 각 프로젝트에서 `~/.local/bin/veyrix --project <path> audit > baseline/audit/<name>.json; echo $? > baseline/audit/<name>.exit`. 실행 전후에 `sha256sum veyrix.yml veyrix.lock.json .agents/veyrix/managed.json`을 비교한다.
Expected: 9곳 모두 기록되어 있고 전후 해시가 같다. cache가 없어 `BLOCKED` 계열 코드가 나오면 그 출력을 그대로 기준으로 둔다.

---

## Phase 1 — harness 가져오기 (브랜치 `feat/merge-harness`)

### Task 1: harness 코드를 저장소 루트로 가져오기

**Files:**
- Create (복사): `src/*.ts`, `pi/`, `test/`, `tools/*.mjs|*.py|*.sh`(harness 것), `examples/`, `package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.build.json`
- Modify: `.gitignore`
- Modify: `test/managed-ownership.test.ts:192` (`PYTHONPATH` 절대 경로)

**Interfaces:**
- Produces: `npm run typecheck|build|test`가 저장소 루트에서 동작한다. `dist/src/cli.js`는 이전과 같은 경로다.

- [ ] **Step 1: 복사**

harness에서 위 경로를 `cp -a`로 worktree 루트에 복사한다. `node_modules`, `dist`, `evidence`, `*.md`, `studies`, `docs`는 복사하지 않는다(Task 2 담당). `tools/check_catalog.py`와 이름이 겹치는 harness 파일이 없음을 먼저 확인한다(`ls tools`).

- [ ] **Step 2: `.gitignore` 병합**

기존 줄을 유지하고 `node_modules/`, `coverage/`, `*.tsbuildinfo`, `/evidence/`를 추가한다(`dist/`는 이미 있다).

- [ ] **Step 3: sibling 경로 제거**

`test/managed-ownership.test.ts:192`의 `PYTHONPATH: '/home/lunardev/development/tools/veyrix/src'`를 `fileURLToPath(new URL('../src', import.meta.url))`로 바꾼다.
Run: `grep -rn "development/tools/veyrix" src pi test tools examples`
Expected: `test/run-work-session.sh`의 docker 경로(`/home/lunardev/bin/docker`, 저장소와 무관)를 빼면 0건.

- [ ] **Step 4: 설치·검사**

Run: `npm ci --ignore-scripts --no-audit --no-fund && npm run typecheck && npm run build && npm test`
Expected: Task 0 harness 기준선과 같은 pass/fail 수.

- [ ] **Step 5: 원래 폴더 없이 재검사 (사용자 확인 후)**

`mv /home/lunardev/development/tools/veyrix-harness /home/lunardev/development/tools/veyrix-harness-archive` 후 Step 4의 `npm test`를 다시 돌린다. 원래 폴더를 읽는 테스트가 있으면 여기서 실패한다. 이름은 되돌리지 않는다(Phase 4 이후 보관용).
Expected: Step 4와 같은 결과.

- [ ] **Step 6: Python 쪽 회귀 없음 확인**

Run: `python3 tools/check_catalog.py && PYTHONPATH=src python3 -m unittest discover -s tests`
Expected: Task 0 기준선과 같다.

- [ ] **Step 7: 공백 검사 후 커밋**

Run: `git add -A && git diff --cached --check -- . ':!skills'`
Expected: 출력 없음. 출력이 있으면 해당 harness 파일의 끝 공백만 고친다.
Commit: `feat(harness): import veyrix-harness 0.1.0 source at repository root`

### Task 2: harness 문서, studies, 증거 요약 가져오기

**Files:**
- Create: `docs/harness/*.md` (harness 루트 md 43개, 평평하게), `docs/harness/studies/`, `docs/harness/evidence/<run>/RESULTS.md` (24개)
- Create: `docs/superpowers/specs/2026-11-28-veyrix-harness-merge-design.md`, `docs/superpowers/plans/2026-11-29-veyrix-harness-merge.md`
- Modify: `package.json` (`files`), `README.md` (짧은 Harness 절 추가)

**Interfaces:**
- Consumes: Task 1의 루트 구조.
- Produces: `docs/harness/README.md`가 harness 설명의 시작점이다. Task 18이 이 문서들을 개정한다.

- [ ] **Step 1: 복사**

`veyrix-harness-archive/*.md` → `docs/harness/`. `studies/` → `docs/harness/studies/`. `evidence/*/RESULTS.md` → `docs/harness/evidence/<run>/RESULTS.md`. spec과 plan은 `docs/superpowers/`로 옮긴다.

- [ ] **Step 2: 증거 요약 검사**

Run: `grep -rniE "token|secret|password|api[_-]?key|BEGIN [A-Z ]*PRIVATE|authorization:" docs/harness/evidence`
Expected: 결과를 한 건씩 읽는다. 실제 비밀값이 있으면 그 파일을 가져오지 않고, 해당 링크는 "보관 폴더에만 있음"으로 바꾼다.

- [ ] **Step 3: 링크 치환 스크립트 실행**

scratchpad에 `relink.py`를 Write한다. `docs/harness/*.md`에서 `](examples/`, `](test/`, `](tools/`, `](src/`, `](pi/`를 `](../../<같은 경로>`로 바꾼다. `/home/lunardev/development/tools/veyrix-harness`는 `/home/lunardev/development/tools/veyrix`로 바꾼다. `](evidence/`와 `](studies/`는 그대로 둔다. 실행 후 `git diff --stat docs/harness`로 범위를 확인한다.

- [ ] **Step 4: 링크 확인**

scratchpad에 `check_links.py`를 Write한다. `docs/harness/**/*.md`의 상대 링크(`](x)`, 앵커 제외, `http` 제외)가 모두 실제 파일을 가리키는지 검사한다.
Expected: 깨진 링크 0. `evidence/` 아래 RESULTS.md가 아닌 대상(tar, json)을 가리키는 링크는 목록으로 보고하고 "보관 폴더에만 있음" 문구로 바꾼다.

- [ ] **Step 5: `package.json` `files`와 README**

`files`의 md 항목을 `docs/harness/<이름>.md`로 바꾼다. 루트 `README.md` 끝에 "Harness (검증 CLI)" 절을 추가한다. 내용은 `docs/harness/README.md` 링크 한 줄과 "Phase 4 전까지 `node dist/src/cli.js`로 실행"이라는 한 줄이다.
Run: `npm pack --dry-run --ignore-scripts`
Expected: 경고 없이 목록이 나오고 `files`의 모든 항목이 포함된다.

- [ ] **Step 6: 커밋**

Commit: `docs(harness): import harness documents, studies and evidence summaries`

### Task 3: CI에 node job 추가, Phase 1 PR

**Files:**
- Modify: `.github/workflows/ci.yml`

**Interfaces:**
- Produces: job `node`. Task 13, 17, 19가 단계를 추가한다.

- [ ] **Step 1: job 추가**

기존 `test` job은 그대로 둔다. 새 job `node`(ubuntu-latest)의 단계: checkout(기존과 같은 SHA 고정), `actions/setup-node`(현재 릴리스의 전체 SHA로 고정, `node-version: 24.15.0`), `actions/setup-python`(기존 SHA, 3.13) + `python -m pip install PyYAML==6.0.3`, `npm ci --ignore-scripts --no-audit --no-fund`, `npm run typecheck`, `npm run build`, `npm test`.

- [ ] **Step 2: 로컬 검증 후 push·PR (사용자 확인 후)**

Run: `git push -u origin feat/merge-harness` 후 `gh pr create`. 본문에 Task 0 기준선 대비 결과를 적는다.
Expected: `test`와 `node` job 모두 녹색. CI에서만 실패하는 harness 테스트가 있으면 이름과 원인을 PR에 적고 사용자와 처리 방법을 정한다. 조용히 skip하지 않는다.

- [ ] **Step 3: 병합 (사용자 결정)**

스쿼시 병합과 원격 브랜치 삭제. 다음 단계 브랜치는 병합된 main에서 딴다.

---

## Phase 2 — guides를 TS로 이식 (브랜치 `feat/guides-ts`)

공통 규칙: 각 Task는 해당 Python 모듈과 그 Python 테스트를 명세로 삼는다. Python 테스트를 같은 이름의 snake_case로 옮긴다(예: `test_jsonc_noop` → `test('test_jsonc_noop', ...)`). 그리고 `test/guides/ported.json`에 `"<파일>::<클래스>::<메서드>": "<TS 파일>::<테스트 이름>"`을 추가한다.

### Task 4: `common.ts`, YAML 의존성, 이식 누락 검사

**Files:**
- Create: `src/guides/common.ts`, `test/guides/common.test.ts`, `test/guides/ported.test.ts`, `test/guides/ported.json`
- Modify: `package.json` (`dependencies.yaml` 정확 버전, `scripts.test`에 `test/guides/*.test.ts` 추가)

**Interfaces:**
- Produces (`src/guides/common.ts`):
  - `export const ID: RegExp`, `SHA: RegExp`, `HASH: RegExp` (Python과 같은 패턴, 전체 일치)
  - `export class VeyrixError extends Error { readonly code: string; constructor(code: string, message: string) }`
  - `export function require(condition: unknown, code: string, message: string): asserts condition`
  - `export function digest(data: Uint8Array): string` (sha256 hex)
  - `export function encoded(value: unknown): Buffer`
  - `export function loadJson(data: Uint8Array | string): unknown`
  - `export function loadYaml(data: Uint8Array | string): unknown`
  - `export function safeRel(text: string): string`
  - `export function isLink(p: string): boolean`
  - `export function guarded(root: string, rel: string): string`
  - `export function readRegular(p: string): Buffer | null`
  - `export function ids(value: unknown, label: string): string[]`
  - `export function configHome(): string`

- [ ] **Step 1: 실패하는 테스트 작성**

`test_veyrix.py`의 JSON, YAML, 경로 관련 테스트(`test_duplicate_json`, `test_duplicate_yaml`, `test_unsafe_paths` 등)를 옮긴다. 그리고 Review Focus용 테스트를 추가한다.

```ts
test('encoded sorts keys by code point', () => {
  const v = { b: 1, B: 2, _: 3, 가: 4, '😀': 5, 'ｚ': 6 };
  assert.equal(encoded(v).toString(),
    '{\n  "B": 2,\n  "_": 3,\n  "b": 1,\n  "가": 4,\n  "ｚ": 6,\n  "😀": 5\n}\n');
});
test('encoded rejects non-integer numbers', () => {
  assert.throws(() => encoded({ a: 1.5 }), (e: VeyrixError) => e.code === 'INVALID_JSON');
});
test('encoded matches python empty containers and escapes', () => {
  assert.equal(encoded({ a: [], b: {}, c: 'é\n"/' }).toString(),
    '{\n  "a": [],\n  "b": {},\n  "c": "é\\n\\"/"\n}\n');
});
test('loadJson rejects NaN and duplicate keys', () => {
  assert.throws(() => loadJson('{"a": NaN}'), (e: VeyrixError) => e.code === 'INVALID_JSON');
  assert.throws(() => loadJson('{"a":1,"a":2}'), (e: VeyrixError) => e.code === 'DUPLICATE_KEY');
});
test('loadYaml resolves YAML 1.1 scalars like PyYAML', () => {
  assert.deepEqual(loadYaml('a: yes\nb: on\nc: 012\nd: 1:20\ne: ~\n'),
    { a: true, b: true, c: 10, d: 80, e: null });
  assert.ok(loadYaml('f: 2026-11-29\n') && typeof (loadYaml('f: 2026-11-29\n') as any).f !== 'string');
  assert.throws(() => loadYaml('a: 1\na: 2\n'), (e: VeyrixError) => e.code === 'DUPLICATE_KEY');
  assert.throws(() => loadYaml('a: [\n'), (e: VeyrixError) => e.code === 'INVALID_YAML');
});
```

`ported.test.ts`에는 두 테스트를 둔다. ① `ported.json`의 모든 값이 `test/guides/*.test.ts`에 실제로 있는 테스트 이름을 가리킨다. ② `tests/*.py`의 모든 `def test_*`가 `ported.json` 키에 있다. ②는 `{ todo: true }`로 시작하고 Task 12에서 해제한다. Python 테스트 목록은 정규식 `^\s+def (test_\w+)` + `^class (\w+)`로 수집한다.

- [ ] **Step 2: 실패 확인**

Run: `npm run build && node --test test/guides/common.test.ts`
Expected: FAIL (모듈 없음).

- [ ] **Step 3: 구현**

`encoded`는 재귀로 키를 코드포인트 순으로 정렬한 사본을 만든 뒤 `JSON.stringify(v, null, 2) + '\n'`을 쓴다. 비교는 `[...a]`의 `codePointAt` 순서로 한다. `Number.isSafeInteger`가 아닌 숫자는 `INVALID_JSON`으로 거부한다(카탈로그·프로필·add-on에 소수가 없음을 2026-11-29 확인). 짝 없는 surrogate도 `INVALID_JSON`이다. `loadJson`은 UTF-8 fatal 디코딩 후 키 중복을 검사한다. harness `src/managed-ownership.ts`의 `strictJson` 방식을 참고한다. `loadYaml`은 `yaml`의 `parseDocument(text, { version: '1.1', uniqueKeys: true, merge: true })`를 쓰고, 오류 코드 `DUPLICATE_KEY`를 그대로 매핑한다. 날짜는 Date로 둔다.

- [ ] **Step 4: 통과 확인**

Run: `npm run typecheck && npm run build && node --test test/guides/*.test.ts`
Expected: PASS (`ported` ②는 TODO).

- [ ] **Step 5: 커밋**

Commit: `feat(guides): port common parsers and encoders to TypeScript`

### Task 5: `jsonc.ts`

**Files:**
- Create: `src/guides/jsonc.ts`, `test/guides/jsonc.test.ts`

**Interfaces:**
- Consumes: `VeyrixError`, `require`, `loadJson` (Task 4)
- Produces: `export function parse(text: string): JsoncNode`, `export function setValue(text: string, path: readonly string[], value: unknown): string`, `export function reconcile(text: string, desired: Record<string, string[]>, owned: Record<string, string[]>): [string, Record<string, string[]>]`

- [ ] **Step 1: 테스트 이식** — `test_veyrix.py`의 `test_comments_trailing_commas`, `test_string_comment_tokens`, `test_duplicate_jsonc`, `test_malformed_jsonc`, `test_jsonc_*` 전부. `ported.json`을 갱신한다.
- [ ] **Step 2: 실패 확인** — `node --test test/guides/jsonc.test.ts` → FAIL
- [ ] **Step 3: 구현** — `jsonc.py`의 `TOKEN` 정규식과 `Parser`를 그대로 옮긴다. 오프셋은 Python `str` 인덱스(코드포인트)가 아니라 JS 문자열 인덱스를 쓰되, 치환 결과 문자열이 같아야 한다. BMP 밖 문자가 든 주석 테스트를 하나 추가한다(`test_jsonc_astral_comment_preserved`).
- [ ] **Step 4: 통과 확인** — PASS
- [ ] **Step 5: 커밋** — `feat(guides): port JSONC reconciliation`

### Task 6: `source.ts`, `provenance.ts`

**Files:**
- Create: `src/guides/source.ts`, `src/guides/provenance.ts`, `test/guides/source.test.ts`, `test/guides/provenance.test.ts`

**Interfaces:**
- Consumes: Task 4
- Produces:
  - `export function repository(value: string, allowLocal?: boolean): string`
  - `export function withMutex<T>(lockDir: string, fn: () => T): T` (mkdir 0o700, 이미 있으면 `BUSY`, symlink면 `SYMLINK`, 끝나면 rmdir)
  - `export class Cache { readonly repo: string; readonly root: string; readonly path: string; constructor(root: string, repo: string, opts?: { offline?: boolean; allowLocal?: boolean }); git(args: string[], opts?: { check?: boolean; input?: Uint8Array }): Buffer; prepare(): void; resolve(ref: string): string }`
  - `export class Snapshot { readonly commit: string; constructor(cache: Cache, commit: string); prefetch(paths: Iterable<string>): void; read(name: string): Buffer }`
  - `export const BUILD_INFO = 'build-info.json'` (패키지 `dist/` 바로 아래)
  - `export function installedSource(allowLocal?: boolean): { repository: string; commit: string; evidence: 'BUILD_EMBEDDED_COMMIT' }`
  - `export function installedPin(expectedRepository: string, allowLocal?: boolean): string`

- [ ] **Step 1: 테스트 이식과 추가** — `test_source_url_rejections`, `test_source_supported_transports`, `test_snapshot_batch.py` 전부, cache 관련 `test_veyrix.py` 테스트. 추가할 테스트:

```ts
test('mutex reports BUSY when lock dir exists', () => {
  fs.mkdirSync(lock, { mode: 0o700 });
  assert.throws(() => withMutex(lock, () => 1), (e: VeyrixError) => e.code === 'BUSY');
});
test('cache path matches python layout', () => {
  const c = new Cache(root, 'https://github.com/unofficialmmon/veyrix.git');
  assert.equal(c.path, path.join(root, 'repositories', digest(Buffer.from(c.repo)) + '.git'));
});
test('installedSource without build-info is PIN_REQUIRED', () => {
  assert.throws(() => installedSource(), (e: VeyrixError) => e.code === 'PIN_REQUIRED');
});
test('installedSource rejects short commit in build-info', () => { /* commit 'abc' → PIN_REQUIRED */ });
test('installedPin rejects a different repository', () => { /* PIN_REQUIRED */ });
```

`test_ux_quality.py`의 `installed_pin` 테스트는 pip 메타데이터 대신 build-info 파일로 같은 경우(정상, 누락, 짧은 SHA, 다른 저장소)를 검사하는 테스트로 옮긴다. `ported.json`에는 대응 관계를 적는다.

build-info 위치는 테스트에서 바꿀 수 있어야 한다. `installedSource`가 내부에서 쓰는 `buildInfoPath()`는 기본값으로 `new URL('../build-info.json', import.meta.url)`(즉 `dist/build-info.json`)을 쓰고, 환경 변수 `VEYRIX_TEST_BUILD_INFO`가 있으면 그 값을 쓴다. 이 변수는 테스트 전용이며 문서에 그렇게 적는다.

- [ ] **Step 2: 실패 확인** — FAIL
- [ ] **Step 3: 구현** — `source.py`를 따른다. git 환경 변수 정리 목록(`GIT_CONFIG*`, `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE`, `GIT_OBJECT_DIRECTORY`, `GIT_ALTERNATE_OBJECT_DIRECTORIES`, `GIT_COMMON_DIR` 제거, `GIT_TERMINAL_PROMPT=0`)과 git 인자를 바이트 단위로 같게 한다. provenance는 build-info `{repository, commit}`의 키 집합이 정확히 두 개, commit이 `SHA` 패턴, repository가 `repository()`를 통과해야 한다. 그 밖에는 모두 `PIN_REQUIRED`다.
- [ ] **Step 4: 통과 확인** — PASS
- [ ] **Step 5: 커밋** — `feat(guides): port pinned source cache and build provenance`

### Task 7: `resolve.ts`, `discovery.ts`

**Files:**
- Create: `src/guides/resolve.ts`, `src/guides/discovery.ts`, `test/guides/resolve.test.ts`

**Interfaces:**
- Consumes: `Snapshot` (Task 6), Task 4
- Produces:
  - `export const MANIFEST_KEYS: ReadonlySet<string>` (`schema, repository, profile, addons, accept_limitations, target, hosts`)
  - `export function loadCatalog(snapshot: Snapshot): [Record<string, any>, string]`
  - `export function selectionConflicts(snapshot: Snapshot, skillIds: string[]): Record<string, any>[]`
  - `export function conflictNotes(conflicts: Record<string, any>[]): string[]`
  - `export function manifest(data: Uint8Array, allowLocal?: boolean): Record<string, any>`
  - `export function profile(snapshot: Snapshot, p: string): Record<string, string[]>`
  - `export function resolve(snapshot: Snapshot, spec: Record<string, any>): [Record<string, any>, Map<string, Buffer>]`
  - `export function describe(snapshot: Snapshot, group: string, name?: string): Record<string, any>`

- [ ] **Step 1: 테스트 이식** — `test_veyrix.py`의 manifest와 resolve 테스트. 그리고 `manifest rejects YAML 1.1 boolean profile`(`profile: yes` → Python과 같은 오류 코드)을 추가한다.
- [ ] **Step 2: 실패 확인** — FAIL
- [ ] **Step 3: 구현** — `resolve.py`, `discovery.py`를 따른다. content 맵의 순회 순서가 출력에 영향을 주는 곳은 Python dict 삽입 순서와 같게 한다.
- [ ] **Step 4: 통과 확인** — PASS
- [ ] **Step 5: 커밋** — `feat(guides): port manifest and catalog resolution`

### Task 8: `hosts.ts`, `links.ts`

**Files:**
- Create: `src/guides/hosts.ts`, `src/guides/links.ts`, `test/guides/hosts.test.ts`

**Interfaces:**
- Produces:
  - `export const LINK_ROOTS = { zcode: '.zcode/skills', 'claude-code': '.claude/skills' } as const`, `export const HOSTS: ReadonlySet<string>`, `export const TARGETS: ReadonlySet<string>`
  - `export function selectedHosts(spec: Record<string, any>): string[]`, `claudeConfigHome(): string`, `skillLinks(spec, names: string[]): Record<string, string>`, `validateSkill(hosts: string[], name: string, front: Record<string, any>, entrypoint: string): void`, `connections(spec): Record<string, any>`, `describeHosts(): Record<string, any>`
  - `export class Link { constructor(readonly target: string) }`, `linkPath(root: string, rel: string): string`, `readLink(p: string): Link | null`, `probeLinks(cacheRoot: string): void`

- [ ] **Step 1: 테스트 이식** — `test_hosts.py` 39개 전부. `import test_veyrix as fixture`로 쓰는 git fixture 도우미는 `test/guides/fixture.ts`(`git`, `initialize`, `write`, `commit`)로 옮긴다.
- [ ] **Step 2: 실패 확인** — FAIL
- [ ] **Step 3: 구현** — `hosts.py`, `links.py`를 따른다. `symlinkSync(target, path, 'dir')`를 쓴다.
- [ ] **Step 4: 통과 확인** — PASS
- [ ] **Step 5: 커밋** — `feat(guides): port host adapters and owned links`

### Task 9: `deploy.ts`

**Files:**
- Create: `src/guides/deploy.ts`, `test/guides/deploy.test.ts`

**Interfaces:**
- Consumes: Tasks 4–8
- Produces:
  - 상수 `OMO`, `LEGACY_OMO`, `STATE_DIR`, `RECEIPT`, `LOCK`, `MANIFEST` (Python 값 그대로)
  - `export function managedPath(p: string): boolean`, `readState(root: string): [Record<string, any> | null, Record<string, any> | null]`, `rootsFor(project: string, extra: string[], hosts?: string[]): string[]`, `checkCollisions(...)` (Python 시그니처 그대로)
  - `export class Plan { target(p: string): string; current(p: string): Buffer | Link | null; watch(p: string): Buffer | Link | null; put(p: string, data: Buffer | Link | null): void; summary(): Record<string, any> }`
  - `export function plan(root: string, lock: Record<string, any>, content: Map<string, Buffer>, old: Record<string, any> | null, ...): Plan` (나머지 매개변수는 `deploy.py:195`와 같은 순서)
  - `export function apply(change: Plan, cacheRoot: string): Record<string, any>`

- [ ] **Step 1: 테스트 이식** — `test_veyrix.py`의 deploy와 apply 테스트, `test_claude_review.py` 19개
- [ ] **Step 2: 실패 확인** — FAIL
- [ ] **Step 3: 구현** — `_replace`는 `openSync(temp, 'wx', mode)` → `fchmodSync` → `renameSync` 순서다. 임시 파일 이름은 `.veyrix-<32 hex>.tmp`, recovery 백업은 `cacheRoot/recovery/<32 hex>`이고 권한(0o700/0o600)은 Python과 같다. 실패하면 임시 파일을 지운다.
- [ ] **Step 4: 통과 확인** — PASS
- [ ] **Step 5: 커밋** — `feat(guides): port deployment planning and atomic apply`

### Task 10: `feedback.ts`, `guides/cli.ts`

**Files:**
- Create: `src/guides/feedback.ts`, `src/guides/cli.ts`, `test/guides/cli.test.ts`

**Interfaces:**
- Consumes: Tasks 4–9
- Produces:
  - `export const ACTIONS: Record<string, string>`, `export function failure(e: VeyrixError): Record<string, any>`
  - `export const GUIDE_COMMANDS: ReadonlySet<string>` = `hosts init sync update audit info doctor profiles addons profile`
  - `export const DEFAULT_REPOSITORY = 'https://github.com/unofficialmmon/veyrix.git'`
  - `export function guidesMain(argv: string[], out?: (text: string) => void): number`
  - 단독 실행 진입점: `node dist/src/guides/cli.js <args>` (Phase 2 parity 전용, harness `src/cli.ts`와 같은 방식으로 `process.argv[1]`와 비교)
  - CLI 버전은 `package.json`의 `version`에서 읽는다.

- [ ] **Step 1: 테스트 이식** — `test_veyrix.py`에 남은 CLI 테스트와 `test_ux_quality.py` 전부. 사용법 오류는 Python argparse처럼 exit 2이고 stdout은 비어 있어야 한다(stderr 문구는 비교하지 않는다).
- [ ] **Step 2: 실패 확인** — FAIL
- [ ] **Step 3: 구현** — `cli.py`의 인자 목록(전역 `--project`, `--cache-dir`, `--allow-local-source`, `--version`과 하위 명령별 인자)을 그대로 지원한다. stdout JSON의 형식은 `cli.py`가 출력하는 방식과 바이트가 같아야 한다. 인자 해석기는 직접 작성하고 의존성을 추가하지 않는다.
- [ ] **Step 4: 통과 확인** — PASS
- [ ] **Step 5: 커밋** — `feat(guides): port CLI entry and failure guidance`

### Task 11: `check-catalog.ts`

**Files:**
- Create: `tools/check-catalog.ts`, `test/guides/check-catalog.test.ts`
- Modify: `package.json` (`scripts.check:catalog`: `node dist/tools/check-catalog.js`), `tsconfig.build.json` (`include`에 `tools/**/*.ts` 추가)

**Interfaces:**
- Produces: `export function check(root: string): Record<string, any>` (Python `check()`와 같은 결과 객체), CLI exit 0/1과 같은 stdout

- [ ] **Step 1: 테스트 이식** — `test_catalog.py` 14개
- [ ] **Step 2: 실패 확인** — FAIL
- [ ] **Step 3: 구현** — `tools/check_catalog.py`의 `git_blob`, `upstream_tree_hash`, `check_intake`, `check_design_recipes`, `design_selection`, `check_design_selectors`, `check_conflicts`, `check`를 1:1로 옮긴다.
- [ ] **Step 4: 통과·대조** — `npm run build && npm run check:catalog > /tmp/ts.txt; python3 tools/check_catalog.py > /tmp/py.txt; diff /tmp/py.txt /tmp/ts.txt` → 차이 없음
- [ ] **Step 5: 커밋** — `feat(catalog): port catalog checker to TypeScript`

### Task 12: 카탈로그 내용 테스트 이식, 누락 검사 활성화

**Files:**
- Create: `test/guides/catalog-content.test.ts` (필요하면 Python 파일별로 나눈다)
- Modify: `test/guides/ported.test.ts` (② `todo` 해제), `test/guides/ported.json`

- [ ] **Step 1: main 최신화** — `git fetch origin && git rebase origin/main`. 다른 세션이 추가한 Python 테스트와 카탈로그를 받는다.
- [ ] **Step 2: 테스트 이식** — `test_design_selection`, `test_design_suite`, `test_skill_overlap`, `test_stack_additions`, `test_plain_code`, `test_worpsense_intake`, `test_catalog_removal`, 그리고 그 사이 새로 생긴 `tests/test_*.py` 전부.
- [ ] **Step 3: 누락 검사 활성화** — ②의 `todo`를 지운다.
Run: `node --test test/guides/ported.test.ts`
Expected: PASS. 실패 메시지에는 빠진 Python 테스트 이름이 나열된다.
- [ ] **Step 4: 커밋** — `test(guides): port catalog content tests and require full port coverage`

### Task 13: Python↔TS parity 테스트, Phase 2 PR

**Files:**
- Create: `test/parity/parity.test.ts`, `test/parity/scenarios.ts`
- Modify: `package.json` (`scripts.test:parity`), `.github/workflows/ci.yml` (node job에 `npm run test:parity`)

**Interfaces:**
- Consumes: `guidesMain` 진입점(Task 10), `test/guides/fixture.ts`(Task 8)
- Produces: `runPair(scenario: Scenario): { python: Outcome; ts: Outcome }`, `type Outcome = { exit: number; stdout: unknown; tree: TreeEntry[] }`, `type TreeEntry = { path: string; kind: 'file' | 'dir' | 'symlink'; mode: number; sha256?: string; target?: string }`

- [ ] **Step 1: 시나리오 작성** — 각 시나리오는 일회용 source git 저장소(작은 카탈로그: 프로필 2개, add-on 2개, Skill 3개, 그중 하나는 Claude frontmatter 포함)와 프로젝트 초기 상태, 명령 순서를 정의한다. 시나리오 목록:
  `init-skills-only-claude-zcode`, `init-pi`, `init-opencode-omo-jsonc-comments`, `sync-noop`, `sync-add-addon`, `sync-remove-host`, `update-preview`, `update-apply`, `audit-clean`, `audit-drift`, `dry-run-no-write`, `modified-managed`, `unowned-file`, `unowned-link-root`, `duplicate-yaml-key`, `yaml11-boolean-profile`, `path-escape-skill`, `ambiguous-json-jsonc`, `busy-lock`, `info`, `doctor`, `hosts`, `profiles`, `addons`, `profile-show`, `usage-error`.
- [ ] **Step 2: 실행기 작성** — 시나리오마다 프로젝트와 cache 디렉터리를 Python용, TS용으로 따로 만든다. Python은 `PYTHONPATH=src python3 -m veyrix --allow-local-source ...`, TS는 `node dist/src/guides/cli.js --allow-local-source ...`로 실행한다. 비교 전 정규화는 stdout의 `cli_version`, `installation` 필드와 임시 경로 접두사뿐이다. 트리는 그대로 비교한다. `.veyrix-*.tmp`나 recovery 경로가 프로젝트에 남으면 실패다.
- [ ] **Step 3: 실행** — `npm run build && npm run test:parity`
Expected: 모든 시나리오 PASS. 차이가 있으면 TS를 고친다. Python 동작이 버그로 보여도 이 단계에서는 Python을 따르고, 따로 기록해 사용자에게 보고한다.
- [ ] **Step 4: 전체 검사** — `npm run typecheck && npm test && npm run check:catalog && python3 -m unittest discover -s tests` → 모두 PASS
- [ ] **Step 5: 커밋, push, PR, 병합 (사용자 확인 후)** — `test(parity): compare Python and TypeScript guides CLIs`

---

## Phase 3 — 단일 CLI (브랜치 `feat/single-cli`)

### Task 14: 최상위 명령 분배와 bin

**Files:**
- Modify: `src/cli.ts` (`main`), `package.json` (`bin`, `version: "0.4.0-dev.0"`)
- Test: `test/cli.test.ts` (기존 파일에 추가)

**Interfaces:**
- Consumes: `GUIDE_COMMANDS`, `guidesMain` (Task 10)
- Produces: `bin: { "veyrix": "./dist/src/cli.js", "vh": "./dist/src/cli.js" }`. `main(argv)`는 `argv[0]`이 `GUIDE_COMMANDS`에 있거나 `--version`, `--project`, `--cache-dir`, `--allow-local-source`로 시작하면 `guidesMain(argv)`로 넘기고, 그 밖에는 기존 harness 경로를 쓴다.

- [ ] **Step 1: 실패하는 테스트**

```ts
test('veyrix dispatches guide commands', async () => {
  const r = await exec(process.execPath, [cli, 'hosts']);
  const out = JSON.parse(r.stdout);
  assert.equal(out.hosts['claude-code'].skill_root, '.claude/skills');
  assert.equal(out.host_runtime, 'NOT_RUN');
});
test('veyrix keeps harness commands', async () => {
  // stdin/stdout가 TTY가 아니므로 기존 harness 규칙대로 실행하지 않고 exit 2
  await assert.rejects(exec(process.execPath, [cli, 'run']), (e: any) => e.code === 2);
});
test('help lists guides and harness groups', async () => {
  const r = await exec(process.execPath, [cli, '--help']);
  for (const word of ['init', 'sync', 'audit', 'run', 'verify', 'task', 'work']) assert.match(r.stdout, new RegExp(`\\b${word}\\b`));
});
```

- [ ] **Step 2: 실패 확인** — FAIL
- [ ] **Step 3: 구현** — 도움말을 guides, sensors(run/inspect/verify/report/diagnose), task, work, review, code 묶음으로 다시 쓴다. 기존 harness 도움말 문장은 해당 묶음 아래에 그대로 둔다.
- [ ] **Step 4: 통과 확인** — `npm run build && npm test` → PASS, 기존 harness 테스트도 회귀 없음
- [ ] **Step 5: 커밋** — `feat(cli): serve guides and harness commands from one veyrix entry`

### Task 15: harness 상호운용 테스트를 TS guides로 전환

**Files:**
- Modify: `test/veyrix-fixture.py`, `test/managed-ownership.test.ts`, 그리고 `grep -rln "PYTHONPATH\|from veyrix" test`로 찾은 나머지

- [ ] **Step 1: 전환** — Python `veyrix.cli`를 import하던 fixture를 `node dist/src/cli.js <guides 명령>` 실행으로 바꾼다. 인자와 기대값은 그대로 둔다.
- [ ] **Step 2: 확인** — `grep -rn "PYTHONPATH\|from veyrix" test` → 0건(parity 제외). `npm test` → PASS.
- [ ] **Step 3: 커밋** — `test(harness): exercise ownership interop through the TypeScript guides CLI`

### Task 16: 9개 실제 프로젝트 비교, Phase 3 PR

**Files:**
- Create (scratchpad, 커밋하지 않음): `project-parity.mjs`

- [ ] **Step 1: 스크립트 작성** — 프로젝트마다 `rsync -a --exclude node_modules --exclude build --exclude .gradle --exclude .dart_tool --exclude dist --exclude Pods --exclude .venv`로 임시 사본을 만든다. 사본에서 Python(`~/.local/bin/veyrix`)과 TS(`node <worktree>/dist/src/cli.js`)로 각각 `audit`와 `sync --dry-run`을 실행해 stdout(정규화는 parity와 같음)과 exit를 비교한다. 같은 사본에서 `veyrix.lock.json`과 `.agents/veyrix/managed.json`을 TS `loadJson` → `encoded`로 다시 직렬화해 원본 바이트와 같은지 확인한다. 실행 전후의 사본 트리 해시가 같은지도 확인한다.
- [ ] **Step 2: 실행** — Expected: 9곳 모두 ① Python=TS ② Python 결과=Task 0 기준선(달라졌다면 그 사이 프로젝트 변경으로 설명 가능해야 함) ③ 재직렬화 바이트 일치 ④ 사본 트리 불변. 하나라도 다르면 Phase 4로 넘어가지 않고 원인을 보고한다.
- [ ] **Step 3: 커밋, push, PR, 병합 (사용자 확인 후)** — PR 본문에 9곳 결과 표를 넣는다.

---

## Phase 4 — 전환과 Python 제거 (브랜치 `feat/ts-cutover`)

### Task 17: build-info, release 배포, 설치 smoke

**Files:**
- Create: `tools/write-build-info.mjs`, `.github/workflows/release.yml`
- Modify: `package.json` (`version: "0.4.0"`, `files`), `.github/workflows/ci.yml` (node job에 pack smoke), `src/guides/provenance.ts`(필요시)

**Interfaces:**
- Consumes: `BUILD_INFO`, `installedSource` (Task 6)
- Produces: `node tools/write-build-info.mjs`는 환경 변수 `VEYRIX_BUILD_REPOSITORY`, `VEYRIX_BUILD_COMMIT`(40 hex)을 검증하고 `dist/build-info.json`을 `encoded` 형식으로 쓴다. 값이 틀리면 exit 1이고 파일을 쓰지 않는다.

- [ ] **Step 1: 실패하는 테스트** — `test/guides/provenance.test.ts`에 추가: `write-build-info rejects short commit`(exit 1, 파일 없음), `write-build-info output is accepted by installedSource`.
- [ ] **Step 2: 실패 확인** — FAIL
- [ ] **Step 3: 구현** — `release.yml`은 `v*` tag push 때 실행한다. 단계: checkout, setup-node 24.15.0, `npm ci --ignore-scripts`, build, `VEYRIX_BUILD_COMMIT=$GITHUB_SHA VEYRIX_BUILD_REPOSITORY=https://github.com/unofficialmmon/veyrix.git node tools/write-build-info.mjs`, `npm pack`, `gh release upload`. `files`는 `dist`, `tools`의 runtime `.mjs`(기존 목록), `examples`, `README.md`, `LICENSE`, `NOTICE`다. `skills/`는 넣지 않는다(guides는 고정된 source 저장소에서 읽는다).
- [ ] **Step 4: pack smoke (CI와 로컬)** — `npm pack` → 임시 prefix에 `npm install -g --prefix <tmp> ./veyrix-0.4.0.tgz --ignore-scripts` → 저장소 밖 디렉터리에서 `veyrix --version` = `0.4.0`, `veyrix hosts`의 `cli_version` = `0.4.0`, `hosts.claude-code.skill_root` = `.claude/skills`, `host_runtime` = `NOT_RUN`, 현재 디렉터리에 `veyrix.yml` 없음. 기존 wheel smoke와 같은 단언이다.
- [ ] **Step 5: 커밋** — `build(release): publish npm tarball with embedded build provenance`

### Task 18: 문서 개정

**Files:**
- Modify: `README.md`, `AGENTS.md`, `CHANGELOG.md`, `docs/ARCHITECTURE.md`, `docs/harness/PRODUCT_DIRECTION.md`, `docs/harness/README.md`, `docs/VALIDATION.md`, `commands/*.md`, `pi-prompts/*.md` (설치·검사 명령이 있는 경우만)

- [ ] **Step 1: 개정**
  - README: 제품 정의("기존 에이전트 CLI를 위한 프로젝트 harness: guides + sensors"), 설치(release tarball, 정확한 tag), 기존 `uv tool install` 사용자의 이전 방법, 명령 묶음.
  - AGENTS.md: "Veyrix is a CLI configurator and curated source catalog, not a second harness."를 새 정의로 바꾼다. 검증 명령을 `npm run typecheck && npm run build && npm test && npm run check:catalog`로 바꾼다. 나머지 소유권 규칙은 유지한다.
  - PRODUCT_DIRECTION 결정 1: "Harness와 Veyrix는 한 제품의 sensors와 guides 모듈이다. 에이전트 루프·로그인·모델은 여전히 host 소유다."
  - CHANGELOG `0.4.0`: TS 통일, 명령 통합, 배포 방식, provenance 증거 수준 변화(`BUILD_EMBEDDED_COMMIT`).
  - harness 문서를 현행 문서와 과거 기록(`docs/harness/history/`)으로 나눈다. 링크는 Task 2 Step 4 검사 스크립트로 다시 확인한다.
- [ ] **Step 2: 확인** — `grep -rnE "uv tool install|pipx install|python3 tools/check_catalog|unittest discover|dist/src/cli.js run" --include=*.md . | grep -v -E "CHANGELOG|docs/harness/history|docs/superpowers"` → 0건(이전 안내 절 제외). 링크 검사 → 깨진 링크 0.
- [ ] **Step 3: 커밋** — `docs: describe Veyrix as one project harness with guides and sensors`

### Task 19: Python 제거, Phase 4 PR

**Files:**
- Delete: `pyproject.toml`, `src/veyrix/`, `tests/`, `tools/check_catalog.py`, `test/parity/`, `test/guides/ported.test.ts`, `test/guides/ported.json`
- Modify: `.github/workflows/ci.yml` (python `test` job 삭제, `git diff --check` 단계는 node job으로 이동), `package.json` (`test:parity` 삭제), `.gitignore` (Python 항목은 PTY 드라이버용 `__pycache__/`만 유지)

- [ ] **Step 1: 삭제 전 마지막 대조** — `npm run test:parity`와 Task 16 스크립트를 한 번 더 실행한다 → 모두 PASS
- [ ] **Step 2: 삭제** — 위 목록. `test/*.py`(PTY 드라이버와 통합 스크립트)는 남긴다.
- [ ] **Step 3: 확인** — `npm ci --ignore-scripts && npm run typecheck && npm run build && npm test && npm run check:catalog` → PASS. `grep -rn "PYTHONPATH\|import veyrix\|from veyrix" .` → 0건(CHANGELOG, history 제외).
- [ ] **Step 4: 커밋, push, PR, 병합, tag (사용자 확인 후)** — `refactor!: remove the Python implementation after TypeScript parity`. 병합 후 `v0.4.0` tag를 push하면 release workflow가 tarball을 올린다.

### Task 20: 로컬 설치 교체 (사용자 승인 필수)

- [ ] **Step 1: 현재 설치 기록** — `uv tool list | grep -A2 veyrix`. 기존 SHA를 `baseline/old-install.txt`에 저장한다.
- [ ] **Step 2: 교체** — `uv tool uninstall veyrix-cli && npm install -g <v0.4.0 release tarball> --ignore-scripts` (Node v24.15.0의 global prefix)
- [ ] **Step 3: 확인** — `veyrix --version` = `0.4.0`, see-you-later에서 `veyrix audit` 출력이 Task 16의 TS 결과와 같다(읽기 전용).
- [ ] **Step 4: 되돌리는 방법 기록** — `npm uninstall -g veyrix && uv tool install "git+https://github.com/unofficialmmon/veyrix.git@<old SHA>"`를 `baseline/rollback.txt`에 적는다.
