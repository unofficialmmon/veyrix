import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../dist/src/cli.js', import.meta.url));
const driver = fileURLToPath(new URL('./pty-driver.py', import.meta.url));
const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, PYTHONDONTWRITEBYTECODE: '1' };
export function terminal(cwd: string, args: string[], redirect?: 'input' | 'output') {
  const child = spawn('python3', [driver, ...(redirect ? [`--redirect-${redirect}`] : []), process.execPath, cli, ...args], { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
  let output = '', stderr = '', buffer = '', exit: number | undefined, ended = false;
  child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
  child.stderr.on('data', b => stderr += b);
  child.stdout.on('data', b => {
    buffer += b;
    let index: number;
    while ((index = buffer.indexOf('\n')) !== -1) {
      const row = JSON.parse(buffer.slice(0, index)); buffer = buffer.slice(index + 1);
      if (row.type === 'output') output += row.text;
      if (row.type === 'exit') exit = row.code;
    }
  });
  const closed = new Promise<{ code: number; output: string }>((resolve, reject) => {
    child.once('error', reject);
    child.once('close', code => {
      ended = true;
      if (code !== 0 || exit === undefined) reject(Error(`PTY fixture failed (${code}): ${stderr}\n${output}`));
      else resolve({ code: exit, output });
    });
  });
  void closed.catch(() => {});
  return {
    send: (message: { input?: string; signal?: string }) => child.stdin.write(JSON.stringify(message) + '\n'),
    closed,
    async until(text: string) {
      for (let i = 0; i < 500; i++) {
        if (output.includes(text)) return output;
        if (ended) break;
        await pause(20);
      }
      throw Error(`Missing ${text}: ${output}\n${stderr}`);
    },
    async stop() { if (!ended) child.stdin.end(); await closed.catch(() => {}); },
  };
}
