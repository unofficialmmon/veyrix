import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exact, within, Rejected, NODE_VERSION } from './config.ts';
import { taskReview } from './tasks.ts';
import { nativeIdentity } from '../pi/native-tools.ts';
import { checkCodingWorkspace } from './coding-policy.ts';

export interface PiLaunch { workspace: string; stateRoot: string; taskId: string; piCli: string; agentDir: string; model: string }
export async function piLaunchPlan(options: PiLaunch): Promise<{ executable: string; argv: string[]; agentDir: string }> {
  if (process.platform !== 'linux' || process.version !== NODE_VERSION) throw new Rejected('UNSUPPORTED_RUNTIME');
  if (!/^[A-Za-z0-9._-]+\/[A-Za-z0-9._:/-]+$/u.test(options.model) || options.model.length > 256) throw new Rejected('EXPLICIT_PI_MODEL_REQUIRED', { message: '--model은 모델 이름만이 아니라 provider/model-id 형식이어야 합니다. 전용 agent의 기존 Pi --list-models로 provider와 ID를 확인하세요. openai-codex는 Pi provider 이름이며 별도 Codex host 연결이 아닙니다. provider 자동 선택·로그인·모델 요청은 하지 않았습니다. PI_CODING.md 참고.' });
  const workspace = await exact(options.workspace, 'directory'), stateRoot = path.resolve(options.stateRoot), agentDir = await exact(options.agentDir, 'directory');
  if (within(workspace, agentDir) || within(agentDir, workspace) || within(stateRoot, agentDir) || within(agentDir, stateRoot)) throw new Rejected('PI_AGENT_OVERLAPS_WORKSPACE_OR_STATE');
  const agent = await fs.stat(agentDir);
  if (agent.uid !== process.getuid!() || agent.mode & 0o077) throw new Rejected('DEDICATED_PRIVATE_PI_AGENT_REQUIRED');
  const settingsPath = await exact(path.join(agentDir, 'settings.json'), 'file');
  if ((await fs.stat(settingsPath)).size > 131072) throw new Rejected('UNSUPPORTED_PI_SETTINGS');
  let settings: any; try { settings = JSON.parse(await fs.readFile(settingsPath, 'utf8')); } catch { throw new Rejected('UNSUPPORTED_PI_SETTINGS'); }
  if (!settings || typeof settings !== 'object' || Array.isArray(settings) ||
    (settings.packages !== undefined && (!Array.isArray(settings.packages) || settings.packages.length)) ||
    (settings.extensions !== undefined && (!Array.isArray(settings.extensions) || settings.extensions.some((e: unknown) => !['-builtin:codemode', '-builtin:tool-search', '-builtin:mcp'].includes(String(e)))))) throw new Rejected('DEDICATED_MINIMAL_PI_AGENT_REQUIRED');
  const cli = await exact(options.piCli, 'file'); await nativeIdentity(cli);
  const { contract, approved } = await taskReview({ workspace, stateRoot }, options.taskId);
  if (!approved) throw new Rejected('TASK_NOT_APPROVED');
  if (contract.codingPolicy?.profile !== 'pi-coding-v1' || !contract.localPolicy) throw new Rejected('CODING_POLICY_REQUIRED');
  await checkCodingWorkspace(workspace, contract.codingPolicy, contract.snapshotPolicy, contract.configPath, contract.codingOwnership);
  const sessionDir = path.join(agentDir, 'harness-sessions');
  try { await fs.lstat(sessionDir); await exact(sessionDir, 'directory'); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
  const own = fileURLToPath(import.meta.url), extension = await exact(path.join(path.dirname(own), '../pi/extension' + path.extname(own)), 'file');
  return { executable: process.execPath, agentDir, argv: [process.execPath, cli,
    '--offline', '--no-approve', '--no-mcp', '--no-skills', '--no-prompt-templates', '--no-context-files', '-ne', '-e', extension,
    '--session-dir', sessionDir, '--model', options.model, '--vh-mode', 'coding', '--vh-config', contract.configPath,
    '--vh-approve', contract.planDigest, '--vh-gates', contract.gateIds.join(','), '--vh-state-dir', stateRoot,
    '--vh-task', contract.id, '--vh-task-digest', contract.integrityDigest] };
}
/** Replace this CLI with the existing Pi process: no model client, process manager,
 * copied credentials, automatic settings edits, or second agent loop. */
export async function launchPi(options: PiLaunch): Promise<never> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Rejected('INTERACTIVE_TTY_REQUIRED', { message: 'code는 일반 터미널에서 실행해야 합니다. stdin/stdout 리다이렉션·파이프나 자동 승인으로 우회하지 마세요. Pi 진입/모델/Gate 실행은 시작하지 않았습니다.' });
  const plan = await piLaunchPlan(options);
  if (typeof process.execve !== 'function') throw new Rejected('PI_EXEC_REPLACEMENT_UNAVAILABLE');
  process.chdir(await exact(options.workspace, 'directory'));
  process.execve(plan.executable, plan.argv, { ...process.env, PI_CODING_AGENT_DIR: plan.agentDir });
  throw new Rejected('PI_EXEC_REPLACEMENT_FAILED');
}
