# SuperLeague Online Career Redesign — Design Specification

**Date:** 2026-12-14  
**Chosen Approach:** Option A — Unified Career Phase State Machine (`careerPhase`) + Reuse of Server Sync / Package-Scoring Engine + In-Shell Unslop Glass UI Consolidation

---

## 1. Intent & Why

SuperLeague already has rich simulation systems (multiplayer daily sync, package scoring, club relationships, dressing-room dynamics, scouting fog-of-war, 3-tier pyramid, and an Unslop Glass theme). However, the current online career experience breaks down in four ways:

1. **Setup skips straight into a hardcoded 30-team/3-tier league**, forcing Snake Draft immediately without a clean step-by-step multiplayer join and team-selection flow or host control over team count, tiers, and budget.
2. **Only Snake Draft exists as an acquisition mode**—there is no ~300M budget competitive bidding mode where managers submit daily contract offers against a 1-hour timer or ready-check, and Free Agency lacks rich contract negotiation.
3. **All 16+ sidebar tabs are visible regardless of career phase**, cluttering pre-season with season tables/calendars and exposing pre-season draft tools during the season.
4. **Secondary relationship and widget-opened pages look disconnected and under-integrated**: TransferHub widgets hijack the entire screen with `position: fixed` dark-navy overlays outside `styles-unslop-glass.css`, `club-page-view.mjs` and `pes-view.mjs` retain legacy `Space Grotesk` / opaque navy styles, scouting/finances/negotiations are duplicated across sidebar and TransferHub, and real mechanics (Club Relationships, Morale/Cohesion, Trophy Prestige) are hidden or purely cosmetic.

**Goal:** Turn the online career into a coherent, phase-gated progression from host setup → player join → team selection → Pre-Season acquisition (Snake Draft or Daily Contract Bidding) → Season (including Free Agency), with unified Unslop Glass visuals and every screen/widget connected to meaningful gameplay decisions.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **Host-configurable league parameters:** Number of teams (even numbers 8–30), number of tiers (1–3), starting budget (preset/custom around 300M €, e.g. 100–500M €), and acquisition mode (`snake_draft` vs. `bidding`).
- **One-step-at-a-time setup wizard & lobby:**
  1. Host configures league parameters and opens the career lobby.
  2. Players join the career via invite code / account (Host can also proceed solo or add local managers).
  3. Players select (and optionally brand) their clubs.
  4. Host starts the chosen Pre-Season acquisition mode (`PRESEASON_DRAFT` or `PRESEASON_BIDDING`).
- **Strict phase-gated navigation:** Only tabs relevant to the current `careerPhase` are shown in the sidebar (`Setup/Lobby` → `Pre-Season` → `Season`). Pre-Season tabs disappear once the Season begins; Season tabs (Calendar, Table, Tiers, Knockout, Free Agency, etc.) appear only when the Season begins.
- **Bidding Mode (~300M budget, daily rounds, 1h timer / all-ready):** Managers start with empty squads (or configurable empty-roster bidding) and ~300M € budget, submit contract offers per bidding day, see transparent demand/competition cues, and resolve bids automatically when all human managers mark Ready or when the 1-hour server timer expires. Purchases reserve and deduct from the remaining budget; losing bids release reserved funds.
- **Enhanced Contract Negotiations & Dedicated Free Agency Tab:** Contract offers include signing bonus, annual salary (1st year + signing bonus impact available budget), contract length (1–5 years), promised squad role, and optional release clause; used by both Pre-Season Bidding and the Season **Free Agency** tab.
- **UI Visual & Mechanical Cohesion:**
  - Eliminate `position: fixed` fullscreen takeovers in TransferHub; render widget sub-views inside the normal app shell (`#view-root`) styled with `styles-unslop-glass.css`.
  - Unify `club-page-view.mjs`, `pes-view.mjs`, `dynamics-view.mjs`, and `match-report` modal under `styles-unslop-glass.css` tokens (removing legacy `Space Grotesk`, opaque `#94b8ff` borders, and neon `#e8ff00` clash).
  - Consolidate duplicated views (`Scouting`, `Finances`, `Negotiations/Mail`) into single canonical destinations with cross-links from Overview/TransferHub cards.
  - Connect Club Relationships, Dressing-Room Morale/Cohesion, PES Player Modal actions, and Trophy Hall Prestige directly into gameplay decisions and surfaces.
  - Remove dead `phone-view.mjs` shell code and unused click handlers.

### Non-Goals
- Rewriting the 3D match engine, WebGL walkout, or FIFA 16 broadcast/export integration.
- Allowing human managers to start or play directly in Tier 2 or Tier 3 (human participants choose from Tier 1 clubs; Tier 2/3 remain 100% CPU promotion/relegation ecosystems—relegated human managers follow the existing `season-progression-core.mjs` rollover reassignment to newly promoted Tier 1 clubs).
- Real-time sub-second auction bidding rooms (bidding is intentionally daily round-based with a 1h timer + ready check).

### Anti-Goals
- Breaking backward compatibility for existing 30-team / 3-tier saved leagues or core simulation tests without safe defaults.
- Keeping decorative widgets disconnected from decisions or leaving two competing UIs for the same workflow.

---

## 3. Career Phase State Machine & Navigation Gating

Introduce an explicit `league.careerPhase` field (with backward-compatible inference for existing saves lacking it):

| `careerPhase` | Meaning | Visible Sidebar Navigation |
|---|---|---|
| `LOBBY_JOIN` | Host created career config; players join via invite code & account | `Online-Lobby` (`lobby` — Career Waiting Room), `Liga-Setup` (`setup`) |
| `TEAM_SELECT` | Joined players pick and brand their Tier 1 clubs (up to `teamCount`) | `Teamwahl` (`setup`), `Online-Lobby` (`lobby` — Career Waiting Room) |
| `PRESEASON_DRAFT` | Snake Draft active until target picks complete | `Snake Draft` (`draft`), `Squad Hub` (`squad`), `Finanzen & Gehalt` (`finances`), `Online-Lobby` (`lobby` — Career Waiting Room) |
| `PRESEASON_BIDDING` | Daily Contract Bidding active with ~300M budget | `Pre-Season Bidding` (`bidding`), `Squad Hub` (`squad`), `Finanzen & Gehalt` (`finances`), `Online-Lobby` (`lobby` — Career Waiting Room) |
| `SEASON` | Regular season active (`lobby` switches to 1v1 Match Lobbies) | Season tabs: `Übersicht`, `Saisonkalender`, `Online-Lobby`, `K.-o.-Phase & Playoffs` (locked until league phase ends), `Squad Hub`, `Kabine & Kerngruppen`, `Finanzen & Gehalt`, `Trophäensaal`, `TransferHub`, `Free Agency` (`free-agency`), `Scouting`, `Postfach & Angebote`, `NewsHub`, `Tabelle`, `Ligen & Tiers` (only if `tierCount > 1`), `Admin-Protokoll` |

**Transition Rules:**
- **Host Config → `LOBBY_JOIN`:** Host chooses Team Count (`8..30` even, default `30`), Tier Count (`1 | 2 | 3`, default `3`), Starting Budget (`80..500` Mio. €, default `300` for Bidding / configurable in Setup), Acquisition Mode (`snake_draft` | `bidding`), and opens the career.
- **`LOBBY_JOIN` → `TEAM_SELECT`:** Host clicks "Weiter zur Teamwahl" once players have joined (or immediately if playing solo / adding local managers). Late joiners can still join via invite code during `TEAM_SELECT`.
- **`TEAM_SELECT` → `PRESEASON_DRAFT` or `PRESEASON_BIDDING`:** Joined players pick freely from the 30 `seedTeams` pool until `teamCount` slots are claimed (or Host fills remaining slots with CPU managers `CPU 1..N`). Host clicks "Pre-Season starten".
- **`PRESEASON_DRAFT` → `SEASON`:** Triggered automatically upon `isDraftComplete()` (or host Auto-Draft-All).
- **`PRESEASON_BIDDING` → `SEASON`:** Stays open day-by-day until the Host clicks **"Pre-Season beenden & Saison starten"** (allowing squads up to 25–30 players, not cutting off at 14). On transition, any club below 14 players or with 0 remaining budget receives free minimum-wage/academy fill players up to 14, `ensureCalendar()` and `ensureLeagueTiers()` lock in the schedule, remaining unsigned players become the **Season Free Agency** pool, and remaining Bidding `team.budget` becomes Season transfer budget plus a Season `freeWageBudget` cushion (`Math.max(15, Math.round(remainingBudget * 0.20))` Mio. €/year).

**Backward Compatibility:** Existing saved leagues without `careerPhase` infer `'PRESEASON_DRAFT'` if `!isDraftComplete()` and `'SEASON'` otherwise, keeping existing saves and tests functional.

---

## 4. Scalable Teams, Tiers & Competitions

- **Configurable Team Count (`teamCount`):** Any even integer from `8` to `30` (UI step `2`, e.g. `8, 10, 12, ..., 30`; default `30`).
  - `buildSchedule(teams, startDate, season)` in `src/calendar-core.mjs` generalizes the Berger round-robin table to any even `n >= 4`: `m = n - 1` first-leg rounds, `2 * m` total rounds, `half = n / 2` fixtures per round.
  - `assignManagersToTeams` slices `seedTeams` (or selected custom teams) to `teamCount`.
  - `isDraftComplete` and draft round math use `league.teams.length` instead of hardcoded `30`.
- **Configurable Tier Count (`tierCount`):** `1`, `2`, or `3` (default `3`), stored on `league.config.tierCount`:
  - `tierCount === 1`: Only Tier 1 (Super League). No `tiers` nav tab, no relegation.
  - `tierCount === 2`: Tier 1 + Tier 2 (20 clubs). Relegation/promotion count scales cleanly (`Math.min(3, Math.max(1, Math.floor(teamCount / 8)))`, i.e., 3 for 24–30 teams, 2 for 16–22, 1 for 8–14).
  - `tierCount === 3`: Tier 1 + Tier 2 + Tier 3 (full 3-tier pyramid).
- **Dynamic Knockout Bracket (`src/knockout-core.mjs`):**
  - `teamCount >= 24`: Top 8 direct R16 + #9–#24 Playoffs (unchanged).
  - `16 <= teamCount < 24`: Top 16 direct R16 (skipping playoffs).
  - `8 <= teamCount < 16`: Top 8 direct Quarterfinals (`qf` → `sf` → `final`).
  - `isLeaguePhaseComplete` and `isSeasonReadyForRollover` check actual `league.schedule` and active lower tiers rather than assuming 58 matchdays / 2 lower tiers unconditionally.

---

## 5. Bidding Mode, Contract Mechanics & Free Agency Tab

### 5.1 Pre-Season Bidding Mode (`PRESEASON_BIDDING`)
- **Initial State:** Each team in Tier 1 starts with the configured budget (default **300 Mio. €**) and `0` drafted players. All players from the pool (`realPool`) start as uncontracted candidates.
- **Bidding Day Lifecycle (Server-Authoritative):**
  - Each bidding day (`league.preseasonBidding.day`, starting at `1`) starts a **1-hour countdown** (`phaseEndTime = now + 3600_000`, reusing `checkAutoTimer` in `career-server.mjs`).
  - Each human manager can submit, edit, or withdraw contract offers for uncontracted players during the day (`POST /api/bidding/offer`, `DELETE /api/bidding/offer/:id` or atomic mutation).
  - **Budget Reservation:** Offering a contract immediately reserves **Signing Bonus + 1st Year Salary** (`reservedCost = signingBonus + salary`) against `team.budget`. Available budget = `team.budget - sum(activePreseasonOffers.reservedCost)`. Managers cannot submit offers exceeding available budget or exceeding max squad cap (e.g. 30 players).
  - **Visibility:** Managers see each player's market value, agent demand cues (target salary, target bonus, preferred role, preferred years), and **bidder count** (e.g. "3 interessierte Vereine") — never opponents' exact euro amounts.
  - **Ready-Check & Resolution:** Each human manager has a **"Tag abschließen / Bereit"** toggle (`POST /api/bidding/ready`). When **all active human managers are ready** OR **the 1-hour timer expires**, the server evaluates the day (`evaluatePreseasonBiddingDay`):
    1. CPU clubs generate sensible bids for positions they still need within their remaining budget.
    2. For every player with >= 1 offer, offers are filtered against the player's minimum acceptance threshold (adjusted by club prestige/trophy bonus and promised role).
    3. Valid offers are ranked by an enhanced **`computeContractPackageScore`**:
       - Annual salary & signing bonus amortized over contract length (~45%)
       - Promised squad role fit vs. player OVR & current club depth on that position (~30%)
       - Club prestige (`baseStrength` + **Trophy Hall Prestige Bonus** + current squad stars) (~15%)
       - Contract stability / release clause attractiveness (~10%)
    4. Winning club signs the player: `reservedCost` is permanently deducted from `team.budget`, player is added to `league.draft.picks` (with `acquiredVia: 'bidding'`), contract & `playerDynamics` are initialized, and competing bidders' reserved funds are freed with an `OUTBID` recap notification.
    5. Offers below the player's minimum threshold fail with agent feedback ("Angebot zu niedrig / Rolle unpassend") and release reserved funds.
  - **Ending Pre-Season:** Managers see a clear daily recap modal/panel (Won / Outbid / Rejected) and start the next bidding day. Bidding stays open until the Host explicitly clicks **"Pre-Season beenden & Saison starten"** (so managers can build full 18–25+ player squads rather than getting cut off at 14). On transition, any club below 14 players or with 0 budget receives free minimum-wage/academy fill players up to 14; remaining `team.budget` becomes Season 1 transfer budget (`team.budget`), and Season `freeWageBudget` is initialized with a fresh cushion (`Math.max(15, Math.round(remainingBudget * 0.20))` Mio. €/year) so in-season contracts and extensions remain playable. Finally, `careerPhase` transitions to `'SEASON'`.

### 5.2 Enhanced Contract Negotiation & Dedicated Free Agency Tab (`SEASON`)
- **Shared Contract Offer Engine:** Both Pre-Season Bidding and Season Free Agency (plus Stage 2 agent negotiations) use structured contract packages:
  - `salary` (Mio. €/year), `signingBonus` (Mio. €), `years` (1–5), `promisedRole` (`Schluesselspieler | Stammspieler | Rotationsspieler | Perspektivspieler`), and `releaseClause` (optional / multiplier).
  - **Budget Rules:** During `PRESEASON_BIDDING`, `signingBonus + 1st year salary` reserves/deducts from `team.budget`. During `SEASON`, Free Agency follows standard Season club economics (`signingBonus` from `team.budget`, `salary` from `freeWageBudget`, compatible with the FIFA 16 budget/wage slider).
  - **Agent Demand & Acceptance Feedback:** Shows live probability/mood indicator ("Sofort attraktiv", "Verhandelbar", "Unter Schmerzgrenze") based on player rating, age, wonderkid potential, promised role vs. squad competition, and club prestige.
- **Dedicated `Free Agency` Tab (`data-view="free-agency"`):**
  - Visible **only during `SEASON`** (hidden in Setup & Pre-Season) and **open year-round** (not restricted to transfer windows).
  - Lists all uncontracted players remaining after Snake Draft or Pre-Season Bidding, plus newly generated Wonderkids / released players.
  - Filterable by position, OVR range, age/wonderkid badge, and scouting status.
  - Free-agent signings run through the **daily offer + resolution pipeline** (`processNextDaySync` / ready-check), where both human managers and **CPU clubs** evaluate and submit competing daily contract offers on free agents.

### 5.3 Builder & Design Calls (Confirmed Defaults)
- **Club Pool when `teamCount < 30`:** Joined players can pick freely from the 30 `seedTeams` pool during `TEAM_SELECT` until `teamCount` clubs are selected (remaining slots filled by CPU clubs). Remote guests enter the in-shell `Online-Lobby` waiting room immediately upon joining in `LOBBY_JOIN` and pick their club once `TEAM_SELECT` begins.
- **`Online-Lobby` Route Behavior:** Serves as the Career Waiting Room (joined players, invite code/tunnel, ready state) during `LOBBY_JOIN` / `TEAM_SELECT` / Pre-Season, and switches to 1v1 Match Lobbies during `SEASON`.
- **Tier 2/3 Scope:** Tier 2 and Tier 3 remain CPU-only across seasons (relegated human managers follow the existing rollover swap to promoted clubs).

---

## 6. UI Visual Cohesion & Disconnected Mechanics Cleanup

### 6.1 Visual Unification (`styles-unslop-glass.css`)
- **Remove `position: fixed` Fullscreen Takeover in `src/transfer-hub-view.mjs`:**
  - Replace `.tx-bento-fullscreen` with an in-shell sub-view header (`.sl-subview-header` with breadcrumb + back-to-hub button) rendered inside `#view-root`, preserving the sidebar, topbar, club theme tint, and ambient stadium backdrop.
- **Extend `styles-unslop-glass.css` coverage to all unstyled secondary views & modals:**
  - `club-page-view.mjs`: `.club-breadcrumb-bar`, `.club-hero-card`, `.club-nav-tabs-bar`, `.club-stat-card`, `.club-match-card`, `.club-fixture-item`, `.match-report-modal` (replace `Space Grotesk` + `#94b8ff` borders + inline flex styles with Unslop Glass tokens).
  - `pes-view.mjs`: `.pes-modal-backdrop`, `.pes-player-modal`, `.pes-hexagon-svg` (replace `#e8ff00` / navy borders with champagne-gold / club-tinted glass styling).
  - `dynamics-view.mjs`: Replace inline `#e8ff00` / `#38bdf8` SVG ring stops with Unslop Glass champagne/emerald tokens and simplify excessive nested badge clutter.
  - `transfer-hub-view.mjs`: Restyle Club Relations (`renderClubRelationsFullscreen` → unified `club-relations` panel) using proper design-system classes instead of borrowed `.scouts-hero-strip` / inline hex colors.

### 6.2 Consolidating Duplicated Views & Removing Dead Code
- **Single Canonical Destination per Mechanic:**
  - **Scouting:** Merge scout hiring/poaching (`scouts` widget) into the canonical `scouting` view (`src/scouting-dashboard-view.mjs`) as a tab ("Scouts & Netzwerk" alongside "Scouting-Board & Regionen").
  - **Finances:** `finances` sidebar tab is the single canonical Finance & Budget view (TransferHub's `budget` Bento card shows KPIs + quick link directly to `finances` rather than embedding a duplicate fullscreen copy).
  - **Negotiations / Mail:** TransferHub's `negotiations` card summarizes active talks/calls and links directly into `mail` (or embeds the unified negotiations panel cleanly without duplicating `mail`).
  - **TransferHub (`transfers`):** Becomes the clean Market & Planning hub (Squad Planning Heatmap, Youth Planning Heatmap, Market Search, Club Relations overview, and links to Free Agency / Scouting / Postfach).
- **Dead Code Removal:** Remove unused `src/phone-view.mjs`, `#phone-shell-root`, and dead `phoneOpen` / `openPhoneApp` / `*-phone` handlers in `src/app.mjs` and `index.html`.

### 6.3 Connecting Underused Mechanics to Decisions
- **Club Relationships on Club Page (`src/club-page-view.mjs`):**
  - Display the active relationship tier, score (`0–100`), concrete gameplay modifiers (`Ablöse-Modifikator`, `Verhandlungsgeduld`, `Face-to-Face Status` unlocked at `>= 65`), recent relationship events, and direct action buttons (**"Transferangebot starten"**, **"Face-to-Face anfragen"**) right on rival club pages.
- **Player Modal (`src/pes-view.mjs`) as Action Hub:**
  - For **own players**: show current morale, promised role vs. actual minutes, contract years/salary, and quick actions (**"Rolle / Vertrag verhandeln"**, **"Spielergespräch (Kabine)"**, **"Auf Transferliste setzen"**).
  - For **rival / free-agent players**: show scouting status, market value / demand estimate, and quick actions (**"Scout entsenden"**, **"Auf Shortlist"**, **"Vertrags-/Transferangebot"**).
- **Morale & Cohesion Surface:** Show a concise Dressing-Room Morale / Cohesion indicator and active crisis alerts on Overview and Squad Hub linking directly to `dynamics`, so tactical multipliers (`getTeamTacticalMatchMultiplier`) and morale warnings are visible before crises escalate.
- **Trophy Hall Prestige (`src/trophy-hall-core.mjs` → `computeClubPrestigeScore`):**
  - Compute a club prestige bonus from `league.trophyHall[teamId]` (each league cup, KO cup, double, and individual award adds weighted prestige points, capped reasonably e.g. `+12` score), feeding directly into `computeClubPrestigeScore` used by Bidding, Free Agency, and CPU transfer decisions—and display the active prestige bonus inside the Trophy Hall view.

---

## 7. Architecture & File Scope

| Area | Primary Files |
|---|---|
| Career Phase, Setup Wizard, Navigation Gating & View Routing | `src/app.mjs`, `src/league-core.mjs`, `index.html` |
| Server Phase Endpoints, Bidding Timer & Sync | `src/career-server.mjs`, `src/multiplayer-sync-core.mjs` |
| Dynamic Team/Tier Scaling & Competitions | `src/calendar-core.mjs`, `src/tiers-core.mjs`, `src/tiers-view.mjs`, `src/knockout-core.mjs`, `src/season-progression-core.mjs` |
| Bidding Engine, Contract Packages & Free Agency | `src/bidding-core.mjs` (new), `src/bidding-view.mjs` (new), `src/transfer-core.mjs`, `src/mail-finance-agent.mjs`, `src/scouting-talent-core.mjs` |
| UI Cohesion, Consolidation & Connected Mechanics | `styles-unslop-glass.css`, `styles.css`, `styles-dynamics.css`, `src/transfer-hub-view.mjs`, `src/scouting-dashboard-view.mjs`, `src/club-page-view.mjs`, `src/pes-view.mjs`, `src/dynamics-view.mjs`, `src/trophy-hall-core.mjs`, `src/trophy-hall-view.mjs` |
| Dead Code Cleanup | Remove `src/phone-view.mjs` + unused handlers in `src/app.mjs` |

**Left to the Builder / Implementation Plan:** Exact CSS token values, responsive grid breakpoints, subtle animation timings, detailed API payload field names, and per-module test file updates.
