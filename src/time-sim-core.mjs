import { SEASON_START } from './calendar-core.mjs';

export const DEFAULT_CAREER_HOUR = 9;

const WEEKDAYS_DE = ['So.', 'Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.'];

export function isValidIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function addIsoDays(isoDate, days = 1) {
  const base = isValidIsoDate(isoDate) ? isoDate : SEASON_START;
  const date = new Date(`${base}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + Math.trunc(Number(days) || 0));
  return date.toISOString().slice(0, 10);
}

export function normalizeCareerHour(hour) {
  if (hour === undefined || hour === null || hour === '') return DEFAULT_CAREER_HOUR;
  const parsed = Number(hour);
  if (!Number.isFinite(parsed)) return DEFAULT_CAREER_HOUR;
  return ((Math.trunc(parsed) % 24) + 24) % 24;
}

function formatHour(hour) {
  return `${String(normalizeCareerHour(hour)).padStart(2, '0')}:00`;
}

export function formatGermanDate(isoDate) {
  const safeIso = isValidIsoDate(isoDate) ? isoDate : SEASON_START;
  const [year, month, day] = safeIso.split('-');
  return `${day}.${month}.${year}`;
}

export function formatClockCompact(league) {
  const dateIso = isValidIsoDate(league?.currentDate) ? league.currentDate : SEASON_START;
  const hour = normalizeCareerHour(league?.currentHour);
  return `${formatGermanDate(dateIso)} \u00B7 ${formatHour(hour)}`;
}

export function formatCareerClock(league) {
  const dateIso = isValidIsoDate(league?.currentDate) ? league.currentDate : SEASON_START;
  const hour = normalizeCareerHour(league?.currentHour);
  const utcDate = new Date(`${dateIso}T00:00:00Z`);
  const weekday = WEEKDAYS_DE[utcDate.getUTCDay()] ?? 'Sa.';
  return `${weekday}, ${formatGermanDate(dateIso)} \u00B7 ${formatHour(hour)}`;
}

export function formatCountdownMmSs(remainingMs) {
  const safeMs = Number.isFinite(Number(remainingMs)) ? Math.max(0, Number(remainingMs)) : 0;
  const totalSeconds = Math.ceil(safeMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
