import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const launcherDir = path.dirname(fileURLToPath(import.meta.url));

export const PROTOCOL_SCHEME = 'superleague';
export const PROTOCOL_REG_BASE = `HKCU\\Software\\Classes\\${PROTOCOL_SCHEME}`;
export const DEFAULT_HANDLER_SCRIPT = path.resolve(launcherDir, 'handle-protocol.cmd');

export function buildProtocolCommand(handlerScriptPath = DEFAULT_HANDLER_SCRIPT) {
  const resolved = path.resolve(handlerScriptPath);
  return `"${resolved}" "%1"`;
}

export async function registerProtocol({
  handlerScriptPath = DEFAULT_HANDLER_SCRIPT,
  execFileImpl = execFileAsync,
  platform = process.platform,
} = {}) {
  if (platform !== 'win32') {
    throw new Error('Protokoll-Registrierung (HKCU) wird nur unter Windows unterstützt.');
  }

  const resolvedHandler = path.resolve(handlerScriptPath);
  const command = buildProtocolCommand(resolvedHandler);
  const opts = { windowsHide: true, shell: false };

  await execFileImpl('reg.exe', [
    'add', PROTOCOL_REG_BASE,
    '/ve', '/t', 'REG_SZ', '/d', 'URL:Super League Launcher Protocol', '/f',
  ], opts);

  await execFileImpl('reg.exe', [
    'add', PROTOCOL_REG_BASE,
    '/v', 'URL Protocol', '/t', 'REG_SZ', '/d', '', '/f',
  ], opts);

  await execFileImpl('reg.exe', [
    'add', `${PROTOCOL_REG_BASE}\\DefaultIcon`,
    '/ve', '/t', 'REG_SZ', '/d', 'C:\\Windows\\System32\\shell32.dll,13', '/f',
  ], opts);

  await execFileImpl('reg.exe', [
    'add', `${PROTOCOL_REG_BASE}\\shell\\open\\command`,
    '/ve', '/t', 'REG_SZ', '/d', command, '/f',
  ], opts);

  return {
    ok: true,
    protocolRegistered: true,
    handlerScriptPath: resolvedHandler,
    command,
  };
}

export async function isProtocolRegistered({
  handlerScriptPath = DEFAULT_HANDLER_SCRIPT,
  execFileImpl = execFileAsync,
  platform = process.platform,
} = {}) {
  if (platform !== 'win32') return false;
  try {
    const { stdout = '' } = await execFileImpl('reg.exe', [
      'query', `${PROTOCOL_REG_BASE}\\shell\\open\\command`, '/ve',
    ], { windowsHide: true, shell: false });
    const normalizedOut = String(stdout).toLowerCase();
    const expected = path.resolve(handlerScriptPath).toLowerCase();
    return normalizedOut.includes(expected) || normalizedOut.includes('handle-protocol.cmd');
  } catch {
    return false;
  }
}

export async function unregisterProtocol({
  execFileImpl = execFileAsync,
  platform = process.platform,
} = {}) {
  if (platform !== 'win32') return { ok: false };
  try {
    await execFileImpl('reg.exe', ['delete', PROTOCOL_REG_BASE, '/f'], { windowsHide: true, shell: false });
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  (async () => {
    const args = process.argv.slice(2);
    if (args.includes('--check')) {
      const registered = await isProtocolRegistered();
      console.log(registered ? 'superleague:// ist registriert.' : 'superleague:// ist noch nicht registriert.');
      process.exit(registered ? 0 : 1);
    } else if (args.includes('--unregister')) {
      await unregisterProtocol();
      console.log('superleague:// Registrierung entfernt.');
    } else {
      const res = await registerProtocol();
      console.log(`superleague:// erfolgreich registriert -> ${res.command}`);
    }
  })();
}
