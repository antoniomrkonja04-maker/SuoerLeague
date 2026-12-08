# Matchday Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a current-day Matchday dashboard, safely gate manager lobbies to today's unfinished human-vs-human fixture, and let the admin advance daily synchronization up to (but not through) the next open matchday.

**Architecture:** Keep matchday eligibility in a small pure core module and render its card separately. Add a reusable admin-only multi-day sync operation to the existing daily engine, expose it through an atomic server endpoint, then wire both flows into the current dashboard, calendar, and admin modal.

**Tech Stack:** Node.js ES modules, browser JavaScript, existing Node `node:test` suite, current HTTP server and atomic state mutation helpers.

**Spec:** `docs/superpowers/specs/2026-12-01-matchday-dashboard.md`

## Global Constraints

- Manager-vs-manager lobby is offered only for an unfinished fixture on `league.currentDate` with both teams `managerType === 'human'`.
- The existing lobby is readiness/result coordination and does not establish FIFA 17 netplay.
- Every intermediate day in admin fast-forward uses `processNextDaySync(..., { triggeredBy: 'ADMIN_FORCE' })`.
- Stop at the next open fixture date; do not simulate that date.
- Preserve the current daily synchronization, consent, and atomic server behavior.
- Never use `runtime-data/shared-state.json` as test or browser-QA state.
- This workspace is not a Git checkout; do not add commit steps.

## Review Focus

- A fixture on the current date must remain open to its managers; test that bulk advance is a no-op on that date.
- A human opponent from a future date must not expose a lobby action; test date and manager-type gating.
- A stale/forged `create-match-lobby-fixture` action must be rejected; test at the core entry point.
- A league with no uncompleted fixtures must return without state changes; test the no-fixture result.
- Intermediate days must preserve daily queued actions and updates once each; test the date range and processed-action statuses.

---

### Task 1: Matchday policy and dashboard card

**Files:**
- Create: `src/matchday-core.mjs`
- Create: `src/matchday-view.mjs`
- Create: `tests/matchday-view.test.mjs`

**Interfaces:**
- Produce `getMatchdayState(league, managerTeamId) -> { fixture, opponent, isToday, isHumanVsHuman, canSimulate, canOpenLobby }`.
- Produce `getNextOpenMatchdayDate(league) -> ISO date string | null` and `isTodaysHumanFixture(league, fixtureOrId) -> boolean` for one shared eligibility rule.
- Produce `renderMatchdayCard(league, managerTeamId) -> HTML string`.
- `canSimulate` and `canOpenLobby` are true only for the manager's unfinished fixture with `date === league.currentDate`; `canOpenLobby` also requires two human teams.

- [x] **Step 1: Add failing policy and render tests** for today's CPU fixture, today's human fixture, future human fixture, completed fixture, and no fixture today.
- [x] **Step 2: Run** `node --test tests/matchday-view.test.mjs`; confirmed the expected missing-module failure before implementation.
- [x] **Step 3: Implement** the pure state selection and escaped Matchday card renderer. Show the next fixture as informational with disabled actions when there is no fixture today; include honest text that the lobby does not start FIFA netplay.
- [x] **Step 4: Run** `node --test tests/matchday-view.test.mjs`; all five policy and HTML-gating tests passed.

### Task 2: Admin multi-day sync operation and endpoint

**Files:**
- Modify: `src/multiplayer-sync-core.mjs`
- Modify: `src/career-server.mjs`
- Modify: `tests/multiplayer-sync.test.mjs`

**Interfaces:**
- Produce `processThroughNextMatchdaySync(league, { actorTeamId, playerPool = [], now = Date.now() } = {}) -> { league, summary } | { league, error, unauthorized?, locked? }`.
- `summary` contains `targetDate`, `daysAdvanced`, daily-sync count totals, and the final daily recap.
- Add `POST /api/sync/force-through-next-matchday` with `{ actorTeamId }`; response shape includes `sync.targetDate`, `sync.daysAdvanced`, and aggregate counts.

- [ ] **Step 1: Add failing tests** for admin authorization, target=currentDate no-op, no remaining fixtures, multi-day daily progression stopping at target date, and an intervening queued action applied once.
- [ ] **Step 2: Run** `node --test tests/multiplayer-sync.test.mjs`; confirm the operation/route assertions fail before implementation.
- [ ] **Step 3: Implement** the core loop using one `processNextDaySync` call per day, stopping before the earliest date on or after the current date that contains an unfinished fixture. Return one aggregate summary and propagate any error without exposing a partial result.
- [ ] **Step 4: Add failing HTTP checks** for non-admin `403`, admin success, and no partial state change when the operation fails.
- [ ] **Step 5: Implement** the route with `runAtomicLeagueMutation`, the same admin check as `/api/sync/force-day`, and one autosave on success.
- [ ] **Step 6: Run** `node --test tests/multiplayer-sync.test.mjs`; expect the focused engine and endpoint tests to pass.

### Task 3: Wire dashboard, lobby guard, and admin option

**Files:**
- Modify: `src/matchday-core.mjs`
- Modify: `src/app.mjs`
- Modify: `src/calendar-view.mjs`
- Modify: `src/match-lobby-core.mjs`
- Modify: `src/match-lobby-view.mjs`
- Modify: `src/multiplayer-inbox-view.mjs`
- Modify: `styles-multiplayer-sync.css`
- Modify: `tests/calendar-view.test.mjs`
- Modify: `tests/match-lobby-core.test.mjs`
- Create: `tests/multiplayer-inbox-view.test.mjs`
- Create: `tests/match-lobby-view.test.mjs`
- Modify: `tests/multiplayer-sync.test.mjs`

**Interfaces:**
- Render the Task 1 card for the active manager in `renderOverview()`.
- Share `getNextOpenMatchdayDate(league)` between the admin dialog and sync core so both show and use the same target date.
- Keep the dashboard's CPU simulator button on the existing `open-live-match` path and manager lobby button on `create-match-lobby-fixture`.
- Add a separately confirmed admin action that posts to `/api/sync/force-through-next-matchday`; use the core operation for the local-only fallback.

- [ ] **Step 1: Add failing checks** that dashboard/calendar/lobby-page markup hides launch for future, completed, CPU, and unlinked fixtures; creation/join/readiness/start reject those states; and the admin dialog shows/disables the correct target-date option.
- [ ] **Step 2: Run** `node --test tests/matchday-view.test.mjs tests/multiplayer-inbox-view.test.mjs tests/match-lobby-view.test.mjs tests/calendar-view.test.mjs tests/match-lobby-core.test.mjs`; confirm the new gating checks fail.
- [ ] **Step 3: Implement** dashboard Matchday rendering, current-date calendar/lobby-page visibility, and shared core validation for fixture-bound lobby creation, joining, readiness, and starting. Remove free-form team-pair lobby creation.
- [ ] **Step 4: Add failing renderer/action checks** for the separate admin bulk-simulation choice, destination date text, success summary, and failure handling.
- [ ] **Step 5: Implement** a shared `getNextOpenMatchdayDate(league)` helper in `src/matchday-core.mjs`, modal choice, app click action, server request, local fallback, and small styles using existing UI tokens.
- [ ] **Step 6: Run focused tests:** `node --test tests/matchday-view.test.mjs tests/multiplayer-inbox-view.test.mjs tests/match-lobby-view.test.mjs tests/calendar-view.test.mjs tests/match-lobby-core.test.mjs tests/multiplayer-sync.test.mjs`.
- [ ] **Step 7: Run full verification:** `npm test -- --test-reporter=tap`, `node --check src/app.mjs`, then browser-check the dashboard and admin modal against a temporary state file only.

## Execution Handoff

Native implementation was selected earlier for this project; execute each task in this session after plan approval. Request a fresh review after implementation; do not merge or publish.
