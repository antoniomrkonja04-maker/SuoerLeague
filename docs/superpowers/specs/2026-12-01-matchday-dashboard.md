# Matchday dashboard and admin fast-forward

**Status: awaiting user approval**

## Goal

Give every human manager a dashboard entry point for the active career day, keep manager-versus-manager play limited to a real fixture scheduled for that day, and let the league admin advance daily progression up to the next open matchday without simulating its fixtures.

## Current product constraints

- The app's “In-Game spielen” action opens the built-in Open-Football career match simulator.
- The existing match lobby coordinates participants, readiness, and result confirmation. Its `superleague://launch` link does not establish FIFA 17 netplay or start a FIFA online match by itself.
- Multiplayer calendar progression already has daily synchronization and human-match simulation locks. The new multi-day operation must use that daily engine for every intermediate day so queued actions, transfers, player dynamics, news, and recaps are not skipped.

## Proposed experience

### Dashboard Matchday card

- Add a dedicated **MATCHDAY** card to the dashboard for the active manager's team.
- Resolve the active team's first unfinished fixture on `league.currentDate`.
- For an unfinished CPU fixture on the current date, show **In-App-Match simulieren** and open the existing live career simulator for that fixture.
- For an unfinished fixture on the current date where both clubs have `managerType === 'human'`, show **Manager-Lobby öffnen**. The button opens or reuses the fixture's lobby and is not labelled as a verified FIFA online launch.
- The card states that the lobby coordinates readiness and result reporting; actual, non-streamed FIFA 17 network play is still unverified.
- If the team has no fixture today, show the next unfinished fixture and date with both launch actions disabled. Completed or past fixtures never expose a launch action.
- A manager-versus-manager launch is available only when fixture date equals `league.currentDate`, fixture is unfinished, and both teams are human-managed. Enforce this in rendering and in the fixture-lobby creation path so stale or forged UI actions cannot bypass it.
- Every playable lobby is tied to that eligible fixture. Remove free-form team-pair lobby creation; code-based joining, readiness, and starting must revalidate that the linked fixture is today's unfinished human-vs-human fixture. Legacy, fixtureless, future, completed, and CPU-involved lobbies cannot be started.

### Admin fast-forward

- Extend the admin immediate-simulation modal with **Bis zum nächsten Spieltag simulieren** and its own confirmation.
- Find the earliest date on or after the current date containing any unfinished fixture. If that date is the current date, do not advance: the current matchday is ready for its managers. Otherwise process each current day sequentially with the existing `processNextDaySync(..., { triggeredBy: 'ADMIN_FORCE' })` engine until the league date reaches the target fixture date.
- Do not process the target matchday itself. This leaves its CPU games available for the manager's chosen simulator action and preserves human-versus-human fixtures for the lobby.
- Expose this as a server endpoint with the same admin authorization and atomic mutation guarantees as `/api/sync/force-day`; the local-only path uses the same core operation.
- Return the target date, number of days advanced, and aggregate daily-sync summary for the UI confirmation/result message. If there are no unfinished fixtures left, report that without changing the state.

## Out of scope

- Implementing a FIFA 17 network server, modifying Frosty/FIFA files, or claiming the lobby starts genuine online FIFA.
- Creating or playing unlisted friendly lobbies outside today's official human-vs-human fixture.
- Replacing the career match engine or changing the existing daily sync rules and manager-consent flow.
- Automatically generating FIFA match events, ratings, or stats from the lobby. Those require a verified game-data capture path.

## Acceptance criteria

1. Dashboard contains a Matchday card for each selected human manager.
2. CPU simulation is offered only for that team's unfinished current-date fixture.
3. Manager lobby is offered only for an unfinished current-date fixture with two human managers.
4. Direct/stale lobby actions for future, past, completed, non-human, or unlinked fixtures are rejected; joining and starting recheck the same eligibility.
5. Admin-only fast-forward processes every intervening daily sync exactly once and stops before the next unfinished fixture date.
6. Non-admin requests are rejected and failed/locked sync does not partially persist state.
7. Tests cover no-op on a current matchday, no remaining fixtures, intermediate queued actions/daily progression, human fixture preservation, and authorization.
8. Existing test suite and browser verification pass without using `runtime-data/shared-state.json` as test state.
