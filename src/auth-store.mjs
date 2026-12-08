import crypto from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const USERNAME_RE = /^[A-Za-z0-9ÄÖÜäöüß_.-]{3,24}$/;

export function generateInviteCode() {
  const bytes = crypto.randomBytes(6);
  let part1 = '';
  let part2 = '';
  for (let i = 0; i < 4; i += 1) {
    part1 += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
  }
  for (let i = 4; i < 6; i += 1) {
    part2 += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
  }
  return `SL-${part1}-${part2}`;
}

export function validateUsername(rawUsername) {
  const username = String(rawUsername ?? '').trim();
  if (username.length < 3 || username.length > 24) {
    return { valid: false, error: 'Benutzername muss zwischen 3 und 24 Zeichen lang sein.' };
  }
  if (!USERNAME_RE.test(username)) {
    return { valid: false, error: 'Benutzername darf nur Buchstaben, Zahlen, _, . und - enthalten (keine Leerzeichen).' };
  }
  return { valid: true, username, usernameLower: username.toLowerCase() };
}

export function validatePassword(rawPassword) {
  if (typeof rawPassword !== 'string') {
    return { valid: false, error: 'Passwort ist erforderlich.' };
  }
  if (rawPassword.length < 4) {
    return { valid: false, error: 'Passwort muss mindestens 4 Zeichen lang sein.' };
  }
  if (rawPassword.length > 72) {
    return { valid: false, error: 'Passwort darf maximal 72 Zeichen lang sein.' };
  }
  return { valid: true, password: rawPassword };
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifyPassword(password, salt, expectedHash) {
  if (!salt || !expectedHash) return false;
  try {
    const actual = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function safeCompareStrings(a = '', b = '') {
  const bufA = Buffer.from(String(a ?? ''), 'utf8');
  const bufB = Buffer.from(String(b ?? ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function toPublicAccount(account) {
  if (!account) return null;
  return {
    id: account.id,
    username: account.username,
    role: account.role === 'host' ? 'host' : 'member',
    teamId: account.teamId || '',
    createdAt: account.createdAt || '',
  };
}

export function parseCookieHeader(cookieHeader = '') {
  const result = Object.create(null);
  const raw = String(cookieHeader || '');
  if (!raw) return result;
  for (const pair of raw.split(';')) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export function extractAuthToken(request) {
  const authHeader = String(request.headers?.authorization || '').trim();
  if (/^Bearer\s+/i.test(authHeader)) {
    const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (bearer && bearer.length <= 200) return bearer;
  }
  const xToken = String(request.headers?.['x-auth-token'] || '').trim();
  if (xToken && xToken.length <= 200) return xToken;
  const cookies = parseCookieHeader(request.headers?.cookie || '');
  if (typeof cookies.sl_session === 'string' && cookies.sl_session.trim().length <= 200) {
    return cookies.sl_session.trim();
  }
  return '';
}

export function createAuthStore({
  filePath,
  now = Date.now,
} = {}) {
  let writeQueue = Promise.resolve();

  async function readRaw() {
    try {
      const text = await readFile(filePath, 'utf8');
      const parsed = JSON.parse(text);
      return {
        accounts: Array.isArray(parsed?.accounts) ? parsed.accounts : [],
        sessions: Array.isArray(parsed?.sessions) ? parsed.sessions : [],
      };
    } catch {
      return { accounts: [], sessions: [] };
    }
  }

  async function writeRaw(data) {
    await mkdir(path.dirname(filePath), { recursive: true });
    const tempPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
    await writeFile(tempPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
    await rename(tempPath, filePath);
  }

  function runLocked(fn) {
    const next = writeQueue.then(fn, fn);
    writeQueue = next.catch(() => {});
    return next;
  }

  function pruneExpiredSessions(sessions, ts) {
    return (sessions || []).filter((s) => s && typeof s.token === 'string' && Number(s.expiresAt || 0) > ts);
  }

  async function getSummary() {
    const data = await readRaw();
    return {
      hasAnyAccounts: data.accounts.length > 0,
      accounts: data.accounts.map(toPublicAccount),
    };
  }

  async function getSessionAccount(token) {
    const cleanToken = String(token || '').trim();
    if (!cleanToken) return null;
    const data = await readRaw();
    const ts = now();
    const session = data.sessions.find((s) => s && Number(s.expiresAt || 0) > ts && safeCompareStrings(s.token, cleanToken));
    if (!session) return null;
    const account = data.accounts.find((a) => a && a.id === session.accountId);
    return toPublicAccount(account);
  }

  async function register({ username: rawUsername, password: rawPassword, preferHost } = {}) {
    const uCheck = validateUsername(rawUsername);
    if (!uCheck.valid) return { ok: false, status: 400, error: uCheck.error };
    const pCheck = validatePassword(rawPassword);
    if (!pCheck.valid) return { ok: false, status: 400, error: pCheck.error };

    return runLocked(async () => {
      const data = await readRaw();
      const ts = now();
      data.sessions = pruneExpiredSessions(data.sessions, ts);

      const exists = data.accounts.some((a) => a && a.usernameLower === uCheck.usernameLower);
      if (exists) {
        return { ok: false, status: 409, error: `Benutzername "${uCheck.username}" ist bereits vergeben. Bitte anmelden oder anderen Namen wählen.` };
      }

      const hasHost = data.accounts.some((a) => a && a.role === 'host');
      const canBeHost = preferHost === undefined ? data.accounts.length === 0 : Boolean(preferHost);
      const role = (!hasHost && canBeHost) ? 'host' : 'member';
      const { salt, hash } = hashPassword(pCheck.password);
      const account = {
        id: `acc-${crypto.randomBytes(8).toString('hex')}`,
        username: uCheck.username,
        usernameLower: uCheck.usernameLower,
        passwordSalt: salt,
        passwordHash: hash,
        role,
        teamId: '',
        createdAt: new Date(ts).toISOString(),
      };
      data.accounts.push(account);

      const token = `sl_sess_${crypto.randomBytes(24).toString('hex')}`;
      data.sessions.push({
        token,
        accountId: account.id,
        createdAt: new Date(ts).toISOString(),
        expiresAt: ts + SESSION_TTL_MS,
      });

      await writeRaw(data);
      return {
        ok: true,
        status: 201,
        account: toPublicAccount(account),
        token,
      };
    });
  }

  async function login({ username: rawUsername, password: rawPassword } = {}) {
    const uCheck = validateUsername(rawUsername);
    if (!uCheck.valid) {
      return { ok: false, status: 401, error: 'Ungültiger Benutzername oder falsches Passwort.' };
    }
    const pCheck = validatePassword(rawPassword);
    if (!pCheck.valid) {
      return { ok: false, status: 401, error: 'Ungültiger Benutzername oder falsches Passwort.' };
    }

    return runLocked(async () => {
      const data = await readRaw();
      const ts = now();
      data.sessions = pruneExpiredSessions(data.sessions, ts);

      const account = data.accounts.find((a) => a && a.usernameLower === uCheck.usernameLower);
      if (!account || !verifyPassword(pCheck.password, account.passwordSalt, account.passwordHash)) {
        return { ok: false, status: 401, error: 'Ungültiger Benutzername oder falsches Passwort.' };
      }

      const token = `sl_sess_${crypto.randomBytes(24).toString('hex')}`;
      data.sessions.push({
        token,
        accountId: account.id,
        createdAt: new Date(ts).toISOString(),
        expiresAt: ts + SESSION_TTL_MS,
      });

      await writeRaw(data);
      return {
        ok: true,
        status: 200,
        account: toPublicAccount(account),
        token,
      };
    });
  }

  async function logout(token) {
    const cleanToken = String(token || '').trim();
    if (!cleanToken) return { ok: true };
    return runLocked(async () => {
      const data = await readRaw();
      const ts = now();
      data.sessions = pruneExpiredSessions(data.sessions, ts).filter((s) => !safeCompareStrings(s.token, cleanToken));
      await writeRaw(data);
      return { ok: true };
    });
  }

  async function claimAccountTeam(accountId, teamId, { allowReassign = false } = {}) {
    const cleanAcc = String(accountId || '').trim();
    const cleanTeam = String(teamId || '').trim();
    if (!cleanAcc) return { ok: false, status: 400, error: 'accountId ist erforderlich.' };
    return runLocked(async () => {
      const data = await readRaw();
      const account = data.accounts.find((a) => a && a.id === cleanAcc);
      if (!account) return { ok: false, status: 404, error: 'Konto nicht gefunden.' };
      if (cleanTeam) {
        const conflict = data.accounts.find((a) => a && a.id !== cleanAcc && a.teamId === cleanTeam);
        if (conflict) {
          if (!allowReassign) {
            return {
              ok: false,
              status: 409,
              conflict: true,
              ownerAccount: toPublicAccount(conflict),
              error: `Dieser Verein ist bereits mit @${conflict.username} verknüpft. Bitte wähle einen freien Verein.`,
            };
          }
          conflict.teamId = '';
        }
      }
      account.teamId = cleanTeam;
      await writeRaw(data);
      return { ok: true, status: 200, account: toPublicAccount(account) };
    });
  }

  async function setAccountTeam(accountId, teamId, { allowReassign = false } = {}) {
    const res = await claimAccountTeam(accountId, teamId, { allowReassign });
    if (!res.ok) {
      if (res.conflict) {
        const err = new Error(res.error);
        err.status = 409;
        err.conflict = true;
        err.ownerAccount = res.ownerAccount;
        throw err;
      }
      return null;
    }
    return res.account;
  }

  async function reconcileTeamsWithLeague(league) {
    return runLocked(async () => {
      const data = await readRaw();
      if (!data.accounts.length) {
        return { changed: false, accounts: [] };
      }
      const teams = Array.isArray(league?.teams) ? league.teams : [];
      const ownerToTeam = new Map();
      const claimedTeamIds = new Set();
      for (const team of teams) {
        if (!team || !team.id || !team.ownerAccountId) continue;
        const ownerId = String(team.ownerAccountId).trim();
        if (!ownerId || ownerToTeam.has(ownerId) || claimedTeamIds.has(team.id)) continue;
        ownerToTeam.set(ownerId, team.id);
        claimedTeamIds.add(team.id);
      }

      let changed = false;
      for (const account of data.accounts) {
        if (!account) continue;
        const expectedTeamId = ownerToTeam.get(account.id) || '';
        if ((account.teamId || '') !== expectedTeamId) {
          account.teamId = expectedTeamId;
          changed = true;
        }
      }

      if (changed) {
        await writeRaw(data);
      }
      return {
        changed,
        accounts: data.accounts.map(toPublicAccount),
      };
    });
  }

  return {
    getSummary,
    getSessionAccount,
    register,
    login,
    logout,
    claimAccountTeam,
    setAccountTeam,
    reconcileTeamsWithLeague,
  };
}
