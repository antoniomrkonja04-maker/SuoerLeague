# SuperLeague Career Workflow, Bidding Mode & UI Cohesion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a phase-gated online career flow (Host Config → Join Lobby → Team Select → Snake Draft or 300M Daily Bidding → Season + Free Agency), scalable team/tier competitions, and visually unified Unslop Glass UI with connected gameplay mechanics.

**Architecture:** Introduce an explicit `league.careerPhase` state machine (`LOBBY_JOIN`, `TEAM_SELECT`, `PRESEASON_DRAFT`, `PRESEASON_BIDDING`, `SEASON`) in a dedicated core module, enforced by `career-server.mjs` and reflected in `app.mjs` sidebar gating. Reuse `multiplayer-sync-core.mjs` / `checkAutoTimer` / `computePackageScore` for a new server-authoritative daily Bidding & Free Agency contract engine (`bidding-core.mjs`), parametrize `calendar-core.mjs` / `tiers-core.mjs` / `knockout-core.mjs` for even team counts `8..30` and `1..3` tiers, and replace `position: fixed` widget overlays and legacy styles with in-shell Unslop Glass views and connected relationship/morale/prestige actions.

**Tech Stack:** Node.js ESM (`>= 22`), `node:test`, vanilla ES Modules frontend (`src/*.mjs`), Express/HTTP + SSE server (`src/career-server.mjs`), CSS custom properties (`styles-unslop-glass.css`).

**Spec:** `docs/superpowers/specs/2026-12-14-career-workflow-redesign-design.md`

---

## Global Constraints

- Even `teamCount` in `8..30` (default `30`), `tierCount` in `1..3` (default `3`), `startingBudget` in `80..500` Mio. € (default `300` for Bidding, `150`–`300` configurable in Setup).
- Strict phase-gated navigation: Pre-Season tabs (`draft` / `bidding`) are hidden during `SEASON`; Season tabs (`calendar`, `table`, `tiers`, `knockout`, `free-agency`, `transfers`, `scouting`, `mail`, `news`, `dynamics`, `trophies`) are hidden during Setup and Pre-Season; `tiers` is hidden when `tierCount === 1`.
- Tier 2 and Tier 3 remain 100% CPU-only ecosystems (human participants choose Tier 1 clubs; relegated humans follow existing `season-progression-core.mjs` rollover swap).
- Pre-Season Bidding reserves and deducts `signingBonus + salary` from `team.budget`; transition to `SEASON` keeps remaining `team.budget` and initializes `freeWageBudget = Math.max(15, Math.round(remainingBudget * 0.20))` plus free min-14 squad fill if under 14 players.
- Season `Free Agency` tab is visible only in `SEASON`, open year-round (not gated by `isTransferWindowOpen`), deducts `signingBonus` from `team.budget` and `salary` from `freeWageBudget`, and includes daily CPU competing bids.
- All modified and new UI surfaces must use `styles-unslop-glass.css` tokens (`--unslop-*`, `Satoshi` / `General Sans`, midnight glass surfaces) with zero `position: fixed` TransferHub full-screen takeovers and zero dead `phone-view.mjs` code.

## Review Focus

1. **Atomic budget reservation on concurrent/edited bids:** Submitting or editing multiple Pre-Season Bidding or Season Free Agency offers on the same day must validate `availableBudget = budget - reservedOffers` atomically on the server so a club can never commit more than its remaining budget.
2. **Solo / partial-human progression through Lobby & Team Select:** A host with 0 remote guests (or fewer humans than `teamCount`) must be able to advance cleanly from `LOBBY_JOIN` → `TEAM_SELECT` → Pre-Season with CPU clubs filling remaining slots, while late joiners cannot overwrite an already-claimed human club.
3. **Zero-budget squad floor (< 14 players) at Pre-Season Bidding end:** Ending Pre-Season Bidding when a club has `< 14` players and `0` remaining budget must fill the squad up to `14` using free minimum-wage/academy players without failing on budget checks, and guarantee a `>= 15` Mio. € Season `freeWageBudget`.
4. **Backward compatibility for legacy `state.json` saves:** Existing leagues missing `careerPhase` or `config` must infer `PRESEASON_DRAFT` vs. `SEASON` and default to `teamCount: 30, tierCount: 3` without breaking existing renders or tests.
5. **Active view redirect on SSE/poll phase change:** When a remote client is viewing `#draft`, `#bidding`, or `#setup` and the host or timer advances `careerPhase` to `SEASON`, `app.mjs` must automatically redirect `currentView` to an allowed view for the new phase.

---

### Task 1: Scalable Teams, Tiers & Dynamic Competitions

**Files:**
- Modify: `src/league-core.mjs:16-34,386-434`
- Modify: `src/calendar-core.mjs:23-95`
- Modify: `src/tiers-core.mjs:15-75,439-520,860-935,1479-1560`
- Modify: `src/knockout-core.mjs:138-250`
- Modify: `src/season-progression-core.mjs:104-127`
- Test: `tests/dynamic-league-scaling.test.mjs`

**Interfaces:**
- Consumes: `seedTeams` (`src/teams.mjs`).
- Produces:
  - `normalizeLeagueConfig(rawConfig) -> { teamCount: number, tierCount: 1|2|3, startingBudget: number, acquisitionMode: 'snake_draft'|'bidding' }` in `src/league-core.mjs`
  - Generalized `buildSchedule(teams, startDate, season) -> Fixture[]` for any even `teams.length >= 4` in `src/calendar-core.mjs`
  - `getTierConfig(league) -> { teamCount, tierCount, relegationCount }` & tier-count-aware `ensureLeagueTiers(league)` in `src/tiers-core.mjs`
  - `createKnockoutBracket(league, opts)` supporting `teamCount >= 8` (`>=24` R16+Playoffs, `16..23` direct R16, `8..15` direct QF) in `src/knockout-core.mjs`

- [ ] **Step 1: Write the failing test**

Create `tests/dynamic-league-scaling.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { seedTeams } from '../src/teams.mjs';
import { normalizeLeagueConfig, assignManagersToTeams } from '../src/league-core.mjs';
import { buildSchedule, ensureCalendar } from '../src/calendar-core.mjs';
import { ensureLeagueTiers, getTierStandings, resolveSeasonPromotionRelegation } from '../src/tiers-core.mjs';
import { createKnockoutBracket, isLeaguePhaseComplete } from '../src/knockout-core.mjs';

test('normalizeLeagueConfig clamps even teamCount 8..30, tierCount 1..3, budget 80..500', () => {
  assert.deepEqual(normalizeLeagueConfig({ teamCount: 11, tierCount: 5, startingBudget: 300, acquisitionMode: 'bidding' }), {
    teamCount: 12,
    tierCount: 3,
    startingBudget: 300,
    acquisitionMode: 'bidding',
  });
  assert.equal(normalizeLeagueConfig({ teamCount: 4 }).teamCount, 8);
  assert.equal(normalizeLeagueConfig({ tierCount: 1 }).tierCount, 1);
});

test('buildSchedule generates 2*(N-1) balanced rounds for 12 teams', () => {
  const teams12 = assignManagersToTeams(seedTeams.slice(0, 12).map((t) => t.id), [], seedTeams, 300).teams;
  const schedule = buildSchedule(teams12, '2026-08-01', '2026/27');
  assert.equal(schedule.length, 12 * 11);
  assert.equal(Math.max(...schedule.map((f) => f.round)), 22);
  const cal = ensureCalendar({ teams: teams12, season: '2026/27' });
  assert.ok(!cal.error);
  assert.equal(cal.league.schedule.length, 132);
});

test('ensureLeagueTiers skips lower tiers when tierCount === 1 and supports tierCount === 2', () => {
  const teams12 = seedTeams.slice(0, 12);
  const res1 = ensureLeagueTiers({ teams: teams12, config: { teamCount: 12, tierCount: 1 }, season: '2026/27' });
  assert.equal(res1.lowerTiers, null);

  const res2 = ensureLeagueTiers({ teams: teams12, config: { teamCount: 12, tierCount: 2 }, season: '2026/27' });
  assert.ok(res2.league.lowerTiers.tiers['tier-2']);
  assert.equal(res2.league.lowerTiers.tiers['tier-3'], undefined);
  const rel = resolveSeasonPromotionRelegation(res2.league);
  assert.equal(rel.tier1Relegated.length, 1);
  assert.equal(getTierStandings(res2.league, 'tier-1').length, 12);
});

test('createKnockoutBracket adapts to 16 teams (direct R16) and 8 teams (direct QF)', () => {
  const teams16 = seedTeams.slice(0, 16);
  const sched16 = buildSchedule(teams16, '2026-08-01', '2026/27').map((f) => ({ ...f, status: 'completed', homeGoals: 1, awayGoals: 0 }));
  assert.equal(isLeaguePhaseComplete({ teams: teams16, schedule: sched16 }), true);
  const ko16 = createKnockoutBracket({ teams: teams16, schedule: sched16, matchHistory: [] });
  assert.equal(ko16.rounds.playoffs.length, 0);
  assert.equal(ko16.rounds.r16.length, 8);

  const teams8 = seedTeams.slice(0, 8);
  const sched8 = buildSchedule(teams8, '2026-08-01', '2026/27').map((f) => ({ ...f, status: 'completed', homeGoals: 1, awayGoals: 0 }));
  const ko8 = createKnockoutBracket({ teams: teams8, schedule: sched8, matchHistory: [] });
  assert.equal(ko8.rounds.r16.length, 0);
  assert.equal(ko8.rounds.qf.length, 4);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/dynamic-league-scaling.test.mjs`
Expected: FAIL (`normalizeLeagueConfig` not exported, `buildSchedule` returns `[]` for 12 teams).

- [ ] **Step 3: Implement scaling across core league modules**
  - In `src/league-core.mjs`: add `normalizeLeagueConfig(rawConfig)` clamping `teamCount` to even `8..30`, `tierCount` to `1..3`, `startingBudget` to `80..500`, `acquisitionMode` to `'snake_draft' | 'bidding'`.
  - In `src/calendar-core.mjs`: generalize `buildSchedule` & `ensureCalendar` to accept any unique even `teams.length >= 4` (`secondLeg` round offset `+ m` instead of `+ 29`), and check `league.teams?.length >= 4 && league.teams.length % 2 === 0`.
  - In `src/tiers-core.mjs`: respect `league.config?.tierCount` (`1` -> no `lowerTiers`, `2` -> `'tier-2'` only, `3` -> `'tier-2'` + `'tier-3'`); compute dynamic Tier 1 relegation count (`Math.min(3, Math.max(1, Math.floor(teamCount / 8)))` when `tierCount >= 2`, `0` when `tierCount === 1`) in `getTierStandings` and `resolveSeasonPromotionRelegation`.
  - In `src/knockout-core.mjs`: support `>= 24` (top 8 + playoffs), `16..23` (top 16 direct R16), and `8..15` (top 8 direct QF); update `isLeaguePhaseComplete` to check actual `league.schedule.length > 0 && every completed` without hardcoding `58`.
  - In `src/season-progression-core.mjs`: update `isSeasonReadyForRollover` to check only active `lowerTiers` and `>= 8` knockout teams.

- [ ] **Step 4: Run scaling + existing core tests**

Run: `node --test tests/dynamic-league-scaling.test.mjs tests/calendar-core.test.mjs tests/knockout-core.test.mjs tests/tiers-promotion.test.mjs tests/league-core.test.mjs`
Expected: PASS on all suites.

- [ ] **Step 5: Commit**

```bash
git add src/league-core.mjs src/calendar-core.mjs src/tiers-core.mjs src/knockout-core.mjs src/season-progression-core.mjs tests/dynamic-league-scaling.test.mjs
git commit -m "feat: support configurable team counts, tiers, and dynamic competitions"
```

---

### Task 2: Career Phase State Machine, Lobby Join, Team Select & Server Endpoints

**Files:**
- Create: `src/career-phase-core.mjs`
- Modify: `src/career-server.mjs:750-820,1423-1620`
- Test: `tests/career-phase-flow.test.mjs`

**Interfaces:**
- Consumes: `normalizeLeagueConfig`, `assignManagersToTeams`, `shuffle` (`src/league-core.mjs`), `seedTeams` (`src/teams.mjs`), `isDraftComplete` / `ensureCalendar` (`src/calendar-core.mjs`), `ensureLeagueTiers` (`src/tiers-core.mjs`), `ensureLeagueSyncSession` (`src/multiplayer-sync-core.mjs`).
- Produces (`src/career-phase-core.mjs`):
  - `CAREER_PHASES = { LOBBY_JOIN: 'LOBBY_JOIN', TEAM_SELECT: 'TEAM_SELECT', PRESEASON_DRAFT: 'PRESEASON_DRAFT', PRESEASON_BIDDING: 'PRESEASON_BIDDING', SEASON: 'SEASON' }`
  - `inferCareerPhase(league, players) -> string`
  - `createCareerInLobby({ name, season, config, inviteCode, hostAccount, allTeams }) -> league`
  - `registerParticipantInLobby(league, account) -> { ok, league, error }`
  - `claimTeamInCareer(league, account, teamId, branding) -> { ok, league, error }`
  - `advanceToTeamSelect(league) -> { ok, league, error }`
  - `startPreseasonAcquisition(league, { now }) -> { ok, league, error }`
  - `getAllowedViewsForPhase(league, players) -> Set<string>`

- [ ] **Step 1: Write the failing test**

Create `tests/career-phase-flow.test.mjs` testing:
1. `createCareerInLobby` sets `careerPhase = 'LOBBY_JOIN'`, `config.teamCount = 12`, `config.tierCount = 2`, `config.startingBudget = 300`, `config.acquisitionMode = 'bidding'`, and adds host to `league.lobbyParticipants`.
2. `registerParticipantInLobby` adds guest accounts during `LOBBY_JOIN` and `TEAM_SELECT`.
3. `advanceToTeamSelect` transitions `LOBBY_JOIN` → `TEAM_SELECT` and exposes all 30 `seedTeams` as selectable pool up to `teamCount` (12).
4. `claimTeamInCareer` lets host + guest pick distinct clubs (rejects picking an already-taken human club, allows switching own club, rejects exceeding `teamCount` unique clubs).
5. `startPreseasonAcquisition` fills remaining slots (`12 - humanCount`) with CPU teams (`budget: 300`), creates `draft` / `preseasonBidding` state, sets `careerPhase = 'PRESEASON_BIDDING'` (or `'PRESEASON_DRAFT'`).
6. `getAllowedViewsForPhase` hides `calendar`, `table`, `free-agency`, `tiers` during Pre-Season and hides `draft`/`bidding` during `SEASON`.
7. `inferCareerPhase` returns `'SEASON'` for legacy leagues with complete draft and `'PRESEASON_DRAFT'` for legacy incomplete draft.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/career-phase-flow.test.mjs`
Expected: FAIL (`Cannot find module '../src/career-phase-core.mjs'`).

- [ ] **Step 3: Implement `src/career-phase-core.mjs` & server endpoints in `src/career-server.mjs`**
  - Implement all phase transitions and participant/team-slot management cleanly in `src/career-phase-core.mjs`.
  - In `src/career-server.mjs`:
    - Add `POST /api/career/create` (host only: creates league in `LOBBY_JOIN`), `POST /api/career/advance-phase` (host only: `LOBBY_JOIN -> TEAM_SELECT`, `TEAM_SELECT -> PRESEASON_*`), and `POST /api/career/select-team` (authenticated participant claims/brands a club during `TEAM_SELECT`).
    - Update `POST /api/auth/verify-code` and `POST /api/auth/join-league`: during `LOBBY_JOIN`, `verify-code` registers participant in `league.lobbyParticipants` and returns `{ ok: true, careerPhase: 'LOBBY_JOIN', teams }` without forcing immediate team claim if `careerPhase === 'LOBBY_JOIN'`; during `TEAM_SELECT` or `SEASON`, claim works against `availablePool` (`seedTeams` if `TEAM_SELECT`, `league.teams` if `SEASON`).

- [ ] **Step 4: Run career phase + online setup tests**

Run: `node --test tests/career-phase-flow.test.mjs tests/online-setup.test.mjs`
Expected: PASS on all cases.

- [ ] **Step 5: Commit**

```bash
git add src/career-phase-core.mjs src/career-server.mjs tests/career-phase-flow.test.mjs
git commit -m "feat: add careerPhase state machine and step-by-step lobby/team-select API"
```

---

### Task 3: Pre-Season Bidding Engine, Enhanced Contracts, Trophy Prestige & Season Free Agency

**Files:**
- Create: `src/bidding-core.mjs`
- Modify: `src/trophy-hall-core.mjs:270-297`
- Modify: `src/multiplayer-sync-core.mjs:240-270,566-715,1750-1910`
- Modify: `src/mail-finance-agent.mjs:1265-1340`
- Modify: `src/career-server.mjs:659-705,1550-1700`
- Test: `tests/bidding-and-free-agency.test.mjs`

**Interfaces:**
- Consumes: `getClubTrophyPrestigeBonus(league, teamId) -> number` (`src/trophy-hall-core.mjs`), `calculatePlayerMarketValue` / `getTransferMarketPhase` (`src/transfer-core.mjs`), `getTeamFinanceSummary` (`src/mail-finance-agent.mjs`).
- Produces (`src/bidding-core.mjs`):
  - `BIDDING_DAY_DURATION_MS = 3600_000` (1 hour)
  - `initPreseasonBidding(league, { now }) -> league`
  - `getBiddingAvailableBudget(league, teamId) -> number`
  - `evaluateContractDemand(league, player, offer, teamId) -> { score, minThreshold, mood, bidderCount, meetsMinimum }`
  - `submitPreseasonBid(league, teamId, playerId, { salary, signingBonus, years, promisedRole, releaseClause }, { playerPool, now }) -> { ok, league, bid, error }`
  - `withdrawPreseasonBid(league, teamId, playerId) -> { ok, league, error }`
  - `togglePreseasonReady(league, teamId, ready) -> { ok, league, allHumanReady }`
  - `evaluatePreseasonBiddingDay(league, { playerPool, now, triggeredBy }) -> { ok, league, recap }`
  - `finishPreseasonBiddingToSeason(league, { playerPool, now }) -> { ok, league, autoFilledCount, error }`

- [ ] **Step 1: Write the failing test**

Create `tests/bidding-and-free-agency.test.mjs` covering:
1. Pre-Season Bidding initializes with `day: 1`, `phaseEndTime = now + 3600_000`, `readyTeamIds: []`, `offers: []`, and `team.budget = 300`.
2. `submitPreseasonBid` reserves `signingBonus + salary` from `getBiddingAvailableBudget`; attempting to exceed remaining budget fails atomically; updating an existing offer on the same player replaces the prior reservation cleanly.
3. Competing human + CPU bids on the same player: `evaluatePreseasonBiddingDay` awards player to highest `evaluateContractDemand` package score (including Trophy Hall prestige bonus), deducts `signingBonus + salary` from winner's `team.budget`, creates contract + `playerDynamics`, adds pick to `draft.picks` (`acquiredVia: 'bidding'`), releases losers' reservations with `OUTBID` recap, and rejects offers below player minimum threshold.
4. `togglePreseasonReady` marks `allHumanReady = true` when all active human clubs are ready; `checkAutoTimer` also triggers `evaluatePreseasonBiddingDay` when `now >= phaseEndTime` during `PRESEASON_BIDDING`.
5. `finishPreseasonBiddingToSeason` fills clubs below `14` players with free minimum-wage/academy fill players even if `team.budget === 0`, converts remaining `team.budget` to Season transfer budget, sets `freeWageBudget = Math.max(15, Math.round(remainingBudget * 0.20))`, initializes `schedule` + `lowerTiers`, and sets `careerPhase = 'SEASON'`.
6. Season `FREE_AGENT_BID` action in `multiplayer-sync-core.mjs`: works year-round (even outside transfer windows), checks `signingBonus <= team.budget` and `salary <= freeWageBudget`, generates daily CPU Free Agent offers in `processNextDaySync`, and awards contested Free Agents via enhanced package score.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/bidding-and-free-agency.test.mjs`
Expected: FAIL (`Cannot find module '../src/bidding-core.mjs'`).

- [ ] **Step 3: Implement Trophy Prestige export, `src/bidding-core.mjs`, Season Free Agency sync & server endpoints**
  - In `src/trophy-hall-core.mjs`: export `getClubTrophyPrestigeBonus(league, teamId)` returning `Math.min(12, Math.round(prestigePoints / 250))` (from `league.trophyHall[teamId]`).
  - Create `src/bidding-core.mjs` implementing all exported bidding + enhanced contract scoring functions, CPU daily bid generation, daily recap, and `finishPreseasonBiddingToSeason`.
  - In `src/multiplayer-sync-core.mjs`: incorporate `getClubTrophyPrestigeBonus` into `computeClubPrestigeScore`; support `FREE_AGENT_BID` action in `queuePendingAction` (allowed year-round during `SEASON`) and resolve human + CPU Free Agent daily bids inside `processNextDaySync`.
  - In `src/mail-finance-agent.mjs`: ensure `submitAgentContractOffer` shows consistent mood/minimum cues aligned with `evaluateContractDemand`.
  - In `src/career-server.mjs`: extend `checkAutoTimer` so if `league.careerPhase === 'PRESEASON_BIDDING'` and `now() >= league.preseasonBidding?.phaseEndTime`, it runs `evaluatePreseasonBiddingDay`; add `/api/bidding/offer`, `/api/bidding/withdraw`, `/api/bidding/ready`, and `/api/bidding/finish-preseason` routes.

- [ ] **Step 4: Run Bidding, Trophy Hall & Multiplayer Sync tests**

Run: `node --test tests/bidding-and-free-agency.test.mjs tests/multiplayer-sync.test.mjs tests/trophy-hall.test.mjs tests/deadline-negotiations.test.mjs`
Expected: PASS on all suites.

- [ ] **Step 5: Commit**

```bash
git add src/bidding-core.mjs src/trophy-hall-core.mjs src/multiplayer-sync-core.mjs src/mail-finance-agent.mjs src/career-server.mjs tests/bidding-and-free-agency.test.mjs
git commit -m "feat: add 300M pre-season bidding engine, trophy prestige scoring, and season free agency sync"
```

---

### Task 4: Step-by-Step Setup UI, Phase-Gated Sidebar, Bidding View & Free Agency Tab

**Files:**
- Create: `src/bidding-view.mjs`
- Modify: `index.html:74-207`
- Modify: `src/app.mjs` (nav gating, `renderSetup`, `renderLobby`, `renderDraft`, `setView`, remove dead `phone-view` handlers)
- Modify: `src/match-lobby-view.mjs` (or delegate pre-season waiting room cleanly)
- Delete: `src/phone-view.mjs`
- Test: `tests/phase-navigation-and-bidding-ui.test.mjs`

**Interfaces:**
- Consumes: `CAREER_PHASES`, `getAllowedViewsForPhase` (`src/career-phase-core.mjs`), `evaluateContractDemand`, `getBiddingAvailableBudget` (`src/bidding-core.mjs`).
- Produces (`src/bidding-view.mjs`):
  - `renderPreseasonBiddingView({ league, players, activeManagerTeamId, filter, searchQuery, selectedPlayerId, nowMs }) -> string`
  - `renderFreeAgencyView({ league, players, activeManagerTeamId, filter, searchQuery, selectedPlayerId }) -> string`
  - `renderCareerWaitingLobby({ league, authState, networkInfo }) -> string`

- [ ] **Step 1: Write the failing test**

Create `tests/phase-navigation-and-bidding-ui.test.mjs` testing:
1. `renderPreseasonBiddingView` renders remaining budget (e.g. `300.0 Mio. €`), 1h countdown timer, "Tag abschließen / Bereit" button, bidder counts without leaking rival euro amounts, contract package form (`salary`, `signingBonus`, `years`, `promisedRole`, `releaseClause`), mood indicator, and Host "Pre-Season beenden & Saison starten" button.
2. `renderFreeAgencyView` renders uncontracted players + wonderkids, position/search filters, active daily offers, and Season budget (`Transferbudget` + `Gehaltsbudget`).
3. `renderCareerWaitingLobby` renders invite code, connected participants, team claims, and Host step-advance CTA.
4. `src/phone-view.mjs` does not exist and `index.html` contains `data-view="bidding"` and `data-view="free-agency"` and no `#phone-shell-root`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/phase-navigation-and-bidding-ui.test.mjs`
Expected: FAIL (`Cannot find module '../src/bidding-view.mjs'`).

- [ ] **Step 3: Implement `src/bidding-view.mjs`, update `index.html` & `src/app.mjs`, remove `src/phone-view.mjs`**
  - Create `src/bidding-view.mjs` with Unslop Glass markup for Pre-Season Bidding, Season Free Agency, and Career Waiting Lobby.
  - Update `index.html`: add `<button class="nav-item" data-view="bidding">` and `<button class="nav-item" data-view="free-agency">`, remove `#phone-shell-root`.
  - Update `src/app.mjs`:
    - Add `syncSidebarPhaseVisibility()` calling `getAllowedViewsForPhase(state.league, getRealDraftPool())` to hide/show nav items and `.nav-group` headers cleanly, and auto-redirect `currentView` when SSE/poll transitions `careerPhase`.
    - Refactor `renderSetup()` into the 3 clear sequential phases (`1. Host Config: Teams/Tiers/Budget/Modus` → `2. Spieler-Beitritt (LOBBY_JOIN)` → `3. Teamwahl & Branding (TEAM_SELECT)`).
    - Route `lobby` view to `renderCareerWaitingLobby` before `SEASON` and `match-lobby-view.mjs` during `SEASON`.
    - Wire all `bidding` and `free-agency` form submits, filter inputs, live 1s countdown display, ready-toggle, withdraw, and host finish-preseason actions to the new server endpoints / `queuePendingAction`.
    - Delete `src/phone-view.mjs` and remove dead `phoneOpen` / `openPhoneApp` / `*-phone` code from `src/app.mjs`.

- [ ] **Step 4: Run UI view & setup tests**

Run: `node --test tests/phase-navigation-and-bidding-ui.test.mjs tests/online-setup.test.mjs tests/match-lobby-view.test.mjs`
Expected: PASS on all suites.

- [ ] **Step 5: Commit**

```bash
git add src/bidding-view.mjs index.html src/app.mjs tests/phase-navigation-and-bidding-ui.test.mjs
git rm src/phone-view.mjs
git commit -m "feat: add step-by-step career setup, phase-gated nav, bidding and free agency views"
```

---

### Task 5: Unslop Glass Visual Cohesion, View Consolidation & Connected Mechanics

**Files:**
- Modify: `styles-unslop-glass.css` (append/unify selectors for `.tx-subview-header`, `.club-*`, `.match-report-modal`, `.pes-*`, `.bidding-*`, `.club-relations-*`)
- Modify: `styles.css`, `styles-dynamics.css` (remove conflicting `Space Grotesk` / neon overrides on migrated selectors)
- Modify: `src/transfer-hub-view.mjs:665-920,2015-2130` (replace `.tx-bento-fullscreen` with in-shell subview; route `budget` → `finances`, `negotiations` → `mail`, `scouts` → `scouting`; restyle `club-relations` cleanly without `.scouts-hero-strip` or hardcoded hex inline styles)
- Modify: `src/scouting-dashboard-view.mjs` (absorb Scouts & Netzwerk tab from `transfer-hub-view.mjs`)
- Modify: `src/club-page-view.mjs` (add Club Relationship badge, price/patience modifiers, Face-to-Face & Offer CTAs, remove inline layout styles)
- Modify: `src/pes-view.mjs` (replace `#e8ff00` hexagon stops with Unslop Glass champagne/club tokens; add own-player & rival-player action buttons)
- Modify: `src/dynamics-view.mjs:75-110` (replace neon `#e8ff00`/`#38bdf8` SVG stops with champagne/emerald tokens; streamline card pills)
- Modify: `src/trophy-hall-view.mjs` (display active Club Prestige Bonus effect on Bidding & Free Agency)
- Modify: `src/app.mjs` (wire new PES modal & Club Page actions, overview/squad morale badge, unified widget navigation)
- Test: `tests/ui-cohesion-and-connections.test.mjs`

**Interfaces:**
- Consumes: `getClubRelationship` (`src/club-relations-core.mjs`), `getClubTrophyPrestigeBonus` (`src/trophy-hall-core.mjs`), `getTeamMoraleSummary` / `getTeamDynamicsOverview` (`src/player-morale-core.mjs`, `src/social-groups-core.mjs`), `renderScoutsNetworkPanel` (extracted from `transfer-hub-view.mjs` / shared).
- Produces:
  - Unified in-shell subviews (`txExpandedWidget` no longer uses `position: fixed` takeover)
  - Connected action CTAs in `renderClubPageView`, `renderPesPlayerModal`, `renderOverview`, and `renderTrophyHallView`.

- [ ] **Step 1: Write the failing test**

Create `tests/ui-cohesion-and-connections.test.mjs` testing:
1. `renderCommandTransferHubView` with `expandedWidget: 'squad-planning'` or `'relations'` does NOT render `tx-bento-fullscreen` fixed overlay and does NOT embed `.scouts-hero-strip` inside `relations`.
2. `renderClubPageView` for a rival club renders the relationship score/tier, price & patience modifiers, and action buttons (`data-action="club-start-offer"`, `data-action="club-start-face2face"`).
3. `renderPesPlayerModal` renders actionable buttons for own players (role/contract, dressing-room talk, transfer list) and rival/free-agent players (scout, shortlist, make offer), without `#e8ff00` hardcoded hex in SVG.
4. `renderDynamicsView` does not contain `#e8ff00` neon ring stops; `renderTrophyHallView` displays the calculated prestige bonus affecting Bidding/Free Agency; `renderScoutingDashboardView` exposes the integrated Scouts & Netzwerk tab.
5. `styles-unslop-glass.css` defines styling rules for `.club-stat-card`, `.club-nav-tabs-bar`, `.match-report-modal`, `.pes-player-modal`, `.bidding-grid`, and `.club-relations-grid`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/ui-cohesion-and-connections.test.mjs`
Expected: FAIL (assertions find `tx-bento-fullscreen`, `#e8ff00`, missing relationship panel on club page, missing modal actions).

- [ ] **Step 3: Implement UI consolidation, connected mechanics & Unslop Glass styling**
  - Update `src/transfer-hub-view.mjs`, `src/scouting-dashboard-view.mjs`, `src/club-page-view.mjs`, `src/pes-view.mjs`, `src/dynamics-view.mjs`, `src/trophy-hall-view.mjs`, `src/app.mjs`, and `styles-unslop-glass.css` / `styles.css` / `styles-dynamics.css`.

- [ ] **Step 4: Run UI cohesion + existing QA tests**

Run: `node --test tests/ui-cohesion-and-connections.test.mjs tests/club-relations.test.mjs tests/scouting-europe.test.mjs tests/morale-and-coregroups.test.mjs tests/wave7-unslop-qa.test.mjs tests/wave8-integration-fixes.test.mjs`
Expected: PASS on all suites.

- [ ] **Step 5: Run full test suite & verify live app**

Run: `npm test`
Expected: All unit & integration tests pass with 0 failures.

- [ ] **Step 6: Commit**

```bash
git add styles-unslop-glass.css styles.css styles-dynamics.css src/transfer-hub-view.mjs src/scouting-dashboard-view.mjs src/club-page-view.mjs src/pes-view.mjs src/dynamics-view.mjs src/trophy-hall-view.mjs src/app.mjs tests/ui-cohesion-and-connections.test.mjs
git commit -m "feat: unify unslop glass UI, consolidate duplicate hubs, and connect club/player mechanics"
```

---

## Self-Review Checklist (Verified Against Spec)

1. **Spec Coverage:**
   - Host config (teams 8..30, tiers 1..3, ~300M budget, acquisition mode): Tasks 1, 2, 4.
   - One-step-at-a-time setup (Join → Team Select → Mode Start): Tasks 2, 4.
   - Snake Draft preserved: Tasks 1, 2, 4.
   - Bidding mode (~300M, daily offers, 1h timer / all-ready, budget reservation/deduction, min-14 transition): Tasks 3, 4.
   - Enhanced contract negotiation + Season-only Free Agency tab: Tasks 3, 4.
   - Strict phase-gated sidebar tabs: Tasks 2, 4.
   - Relationship/widget visual cohesion + consolidation + connected mechanics + dead `phone-view` removal: Tasks 3, 4, 5.
2. **Type/Signature Consistency:** `CAREER_PHASES`, `normalizeLeagueConfig`, `getBiddingAvailableBudget`, `evaluateContractDemand`, `getClubTrophyPrestigeBonus`, `getAllowedViewsForPhase` match across Tasks 1–5.
3. **Review Focus Coverage:** All 5 failure modes have explicit assertions in Tasks 2, 3, and 4.
