import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLOUDFLARED_WIN_RELEASE_URL = 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe';
const CLOUDFLARE_URL_RE = /https:\/\/[a-z0-9][a-z0-9-]{2,80}\.trycloudflare\.com/i;
const LHR_URL_RE = /https:\/\/[a-z0-9][a-z0-9-]{2,80}\.lhr\.life/i;
const PUBLIC_HTTPS_RE = /^https:\/\/[a-z0-9][a-z0-9.-]{2,120}$/i;

export function extractPublicTunnelUrl(rawText = '', provider = 'auto') {
  const text = String(rawText ?? '');
  if (!text) return '';

  if (provider === 'cloudflared' || provider === 'auto') {
    const cfMatch = text.match(CLOUDFLARE_URL_RE);
    if (cfMatch && PUBLIC_HTTPS_RE.test(cfMatch[0])) {
      return cfMatch[0].toLowerCase();
    }
  }
  if (provider === 'localhost.run' || provider === 'auto') {
    const lhrMatch = text.match(LHR_URL_RE);
    if (lhrMatch && PUBLIC_HTTPS_RE.test(lhrMatch[0])) {
      return lhrMatch[0].toLowerCase();
    }
  }
  return '';
}

function checkCommandExists(command, args = ['--version']) {
  return new Promise((resolve) => {
    execFile(command, args, { windowsHide: true, timeout: 4000 }, (err) => {
      resolve(!err);
    });
  });
}

export async function resolveCloudflaredPath({ root = defaultRoot, platform = process.platform } = {}) {
  const binName = platform === 'win32' ? 'cloudflared.exe' : 'cloudflared';
  const localBin = path.resolve(root, 'runtime-data', 'bin', binName);
  if (existsSync(localBin)) {
    return localBin;
  }
  if (await checkCommandExists(binName, ['--version'])) {
    return binName;
  }
  return '';
}

export async function resolveSshPath({ platform = process.platform } = {}) {
  if (platform === 'win32') {
    const winSsh = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'OpenSSH', 'ssh.exe');
    if (existsSync(winSsh)) return winSsh;
  }
  if (await checkCommandExists('ssh', ['-V'])) {
    return 'ssh';
  }
  return '';
}

export async function downloadCloudflaredBinary({
  root = defaultRoot,
  platform = process.platform,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (platform !== 'win32') {
    return { ok: false, error: 'Automatischer cloudflared-Download wird aktuell unter Windows unterstützt.' };
  }
  const binDir = path.resolve(root, 'runtime-data', 'bin');
  const targetPath = path.join(binDir, 'cloudflared.exe');
  if (existsSync(targetPath)) {
    return { ok: true, binaryPath: targetPath };
  }
  try {
    await mkdir(binDir, { recursive: true });
    const res = await fetchImpl(CLOUDFLARED_WIN_RELEASE_URL, {
      redirect: 'follow',
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) {
      return { ok: false, error: `Download fehlgeschlagen (HTTP ${res.status}).` };
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1_000_000) {
      return { ok: false, error: 'Heruntergeladene cloudflared-Datei ist unvollständig.' };
    }
    const tempPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tempPath, buf);
    await rename(tempPath, targetPath);
    return { ok: true, binaryPath: targetPath };
  } catch (err) {
    return { ok: false, error: err?.message || 'cloudflared konnte nicht heruntergeladen werden.' };
  }
}

export function createOnlineTunnelManager({
  root = defaultRoot,
  spawnImpl = spawn,
  resolveCloudflared = resolveCloudflaredPath,
  resolveSsh = resolveSshPath,
  downloadCloudflared = downloadCloudflaredBinary,
  now = () => new Date().toISOString(),
  startupTimeoutMs = 20_000,
} = {}) {
  let childProcess = null;
  let activeStartPromise = null;

  const state = {
    status: 'idle', // 'idle' | 'starting' | 'online' | 'error'
    provider: '',
    publicUrl: '',
    port: null,
    startedAt: null,
    lastError: null,
    pid: null,
  };

  function getStatus() {
    return { ...state };
  }

  function clearProcess() {
    if (childProcess) {
      const proc = childProcess;
      childProcess = null;
      try {
        proc.kill?.();
      } catch {
        // ignore already exited
      }
    }
    state.pid = null;
  }

  function stop() {
    clearProcess();
    activeStartPromise = null;
    state.status = 'idle';
    state.provider = '';
    state.publicUrl = '';
    state.startedAt = null;
    state.lastError = null;
    return getStatus();
  }

  function spawnProviderAndWait({ command, args, provider, port }) {
    return new Promise((resolve) => {
      let settled = false;
      let combinedLog = '';

      const finish = (outcome) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(outcome);
      };

      let proc;
      try {
        proc = spawnImpl(command, args, {
          cwd: root,
          stdio: ['ignore', 'pipe', 'pipe'],
          shell: false,
          windowsHide: true,
        });
      } catch (err) {
        finish({ ok: false, error: err?.message || `${provider} konnte nicht gestartet werden.` });
        return;
      }

      const timer = setTimeout(() => {
        try { proc.kill?.(); } catch { /* ignore */ }
        finish({ ok: false, error: `${provider}: Zeitüberschreitung beim Öffnen des Internet-Tunnels.` });
      }, startupTimeoutMs);

      const handleChunk = (chunk) => {
        const text = String(chunk || '');
        combinedLog = `${combinedLog}${text}`.slice(-4000);
        const foundUrl = extractPublicTunnelUrl(combinedLog, provider);
        if (foundUrl) {
          childProcess = proc;
          state.status = 'online';
          state.provider = provider;
          state.publicUrl = foundUrl;
          state.port = port;
          state.startedAt = now();
          state.lastError = null;
          state.pid = Number.isInteger(proc.pid) ? proc.pid : null;
          finish({ ok: true, publicUrl: foundUrl, provider });
        }
      };

      proc.stdout?.on?.('data', handleChunk);
      proc.stderr?.on?.('data', handleChunk);

      proc.on?.('error', (err) => {
        if (childProcess === proc) {
          childProcess = null;
          state.status = 'error';
          state.publicUrl = '';
          state.pid = null;
          state.lastError = err?.message || 'Tunnel-Prozessfehler.';
        }
        finish({ ok: false, error: err?.message || `${provider} Fehler.` });
      });

      proc.on?.('exit', (code) => {
        if (childProcess === proc) {
          childProcess = null;
          if (state.status === 'online') {
            state.status = 'idle';
            state.publicUrl = '';
            state.provider = '';
            state.pid = null;
          }
        }
        finish({ ok: false, error: `${provider} beendet (Code ${code ?? 'unbekannt'}).` });
      });
    });
  }

  async function start({ port = 3000, preferredProvider = 'auto', allowDownload = true } = {}) {
    const safePort = Number.isInteger(Number(port)) && Number(port) > 0 ? Number(port) : 3000;
    if (state.status === 'online' && state.publicUrl && state.port === safePort) {
      return { ok: true, alreadyRunning: true, tunnel: getStatus() };
    }
    if (activeStartPromise) {
      return activeStartPromise;
    }

    clearProcess();
    state.status = 'starting';
    state.publicUrl = '';
    state.port = safePort;
    state.lastError = null;

    activeStartPromise = (async () => {
      const errors = [];

      // 1. Primary provider: Cloudflare Quick Tunnel (zero interstitial, fast HTTPS)
      if (preferredProvider === 'auto' || preferredProvider === 'cloudflared') {
        let cfBin = await resolveCloudflared({ root });
        if (!cfBin && allowDownload) {
          const dl = await downloadCloudflared({ root });
          if (dl.ok && dl.binaryPath) {
            cfBin = dl.binaryPath;
          } else if (dl.error) {
            errors.push(`cloudflared Download: ${dl.error}`);
          }
        }
        if (cfBin) {
          const cfRes = await spawnProviderAndWait({
            command: cfBin,
            args: ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${safePort}`],
            provider: 'cloudflared',
            port: safePort,
          });
          if (cfRes.ok) {
            return { ok: true, tunnel: getStatus() };
          }
          errors.push(cfRes.error || 'Cloudflare Tunnel fehlgeschlagen.');
        }
      }

      // 2. Fallback provider: Built-in OpenSSH Reverse Tunnel via localhost.run
      if (preferredProvider === 'auto' || preferredProvider === 'localhost.run') {
        const sshBin = await resolveSsh();
        if (sshBin) {
          const sshRes = await spawnProviderAndWait({
            command: sshBin,
            args: [
              '-T',
              '-o', 'StrictHostKeyChecking=accept-new',
              '-o', 'ExitOnForwardFailure=yes',
              '-o', 'ServerAliveInterval=30',
              '-o', 'BatchMode=yes',
              '-R', `80:127.0.0.1:${safePort}`,
              'nokey@localhost.run',
            ],
            provider: 'localhost.run',
            port: safePort,
          });
          if (sshRes.ok) {
            return { ok: true, tunnel: getStatus() };
          }
          errors.push(sshRes.error || 'localhost.run Tunnel fehlgeschlagen.');
        } else {
          errors.push('OpenSSH (ssh) nicht gefunden.');
        }
      }

      state.status = 'error';
      state.provider = '';
      state.publicUrl = '';
      state.pid = null;
      state.lastError = errors.join(' | ') || 'Kein Internet-Tunnel-Provider verfügbar.';
      return { ok: false, error: state.lastError, tunnel: getStatus() };
    })().finally(() => {
      activeStartPromise = null;
    });

    return activeStartPromise;
  }

  return {
    start,
    stop,
    getStatus,
  };
}
