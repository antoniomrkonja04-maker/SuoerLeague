import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

const TRANSIENT_FS_CODES = new Set(['EPERM', 'EBUSY', 'EACCES', 'EMFILE', 'ENFILE']);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function renameWithRetry(src, dest, maxAttempts = 8) {
  let lastError = null;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      await rename(src, dest);
      return;
    } catch (error) {
      lastError = error;
      if (!TRANSIENT_FS_CODES.has(error?.code) || attempt === maxAttempts - 1) {
        await unlink(src).catch(() => {});
        throw error;
      }
      await sleep(15 * (attempt + 1));
    }
  }
  await unlink(src).catch(() => {});
  throw lastError;
}

export function createSharedStateStore(filePath) {
  let writes = Promise.resolve();

  async function readRaw({ retryEnoent = false } = {}) {
    const maxAttempts = 6;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        const raw = await readFile(filePath, 'utf8');
        const envelope = JSON.parse(raw);
        if (!Number.isInteger(envelope.revision) || envelope.revision < 1 || !envelope.state) {
          throw new Error('Shared Career state file has an invalid structure.');
        }
        return envelope;
      } catch (error) {
        if (error?.code === 'ENOENT') {
          if (retryEnoent && attempt < 2) {
            await sleep(15 * (attempt + 1));
            continue;
          }
          return { revision: 0, state: null };
        }
        const isTransient = TRANSIENT_FS_CODES.has(error?.code) || error instanceof SyntaxError;
        if (isTransient && attempt < maxAttempts - 1) {
          await sleep(15 * (attempt + 1));
          continue;
        }
        throw error;
      }
    }
    return { revision: 0, state: null };
  }

  async function read() {
    await writes;
    return readRaw({ retryEnoent: true });
  }

  function write(state, expectedRevision) {
    const operation = writes.then(async () => {
      const current = await readRaw({ retryEnoent: false });
      if (expectedRevision !== current.revision) return { conflict: true, current };
      const next = { revision: current.revision + 1, state };
      await mkdir(path.dirname(filePath), { recursive: true });
      const temporary = `${filePath}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
      await writeFile(temporary, JSON.stringify(next), { encoding: 'utf8', mode: 0o600 });
      await renameWithRetry(temporary, filePath);
      return next;
    });
    writes = operation.catch(() => {});
    return operation;
  }

  return { read, write };
}
