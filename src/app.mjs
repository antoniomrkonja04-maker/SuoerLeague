import { assignManagersToTeams, autoDraftAllPicks, canManagerAutoDraft, canManagerPick, canManagerSimulateCpu, chooseBalancedCpuPick, getDraftTargetPicks, MAX_DRAFT_POOL, mergeRosterPools, normalizeLeagueConfig, parseRosterCsv, shuffle, simulateCpuPicksUntilHumanTurn } from './league-core.mjs';
import {
  advanceToSettings,
  advanceToTeamSelect,
  CAREER_PHASES,
  claimTeamInCareer,
  createCareerInLobby,
  getAllowedViewsForPhase,
  inferCareerPhase,
  isSetupWizardPhase,
  startPreseasonAcquisition,
  updateCareerSettings,
} from './career-phase-core.mjs';
import { renderFullscreenSetupWizard } from './setup-wizard-view.mjs';
import {
  mountDropdownMenus,
  mountLiquidGlassSignIn,
  mountReactBitsFx,
  renderLgsRollText,
  updateOdometerCounter,
} from './react-bits-fx.mjs';
import { buildPesHeadlineStories, renderPesHeadlineCarousel } from './pes-headline-carousel.mjs';
import {
  collectImportantNotifications,
  renderLiveNotificationBanner,
  renderNotificationDrawer,
} from './notifications-core.mjs';
import {
  evaluateContractDemand,
  evaluatePreseasonBiddingDay,
  finishPreseasonBiddingToSeason,
  getBiddingAvailableBudget,
  submitPreseasonBid,
  togglePreseasonReady,
  withdrawPreseasonBid,
} from './bidding-core.mjs';
import {
  formatCountdownMs,
  renderCareerWaitingLobby,
  renderDemandEvaluationBox,
  renderFreeAgencyView,
  renderPreseasonBiddingView,
} from './bidding-view.mjs';
import { mountDraftWalkoutOverlay } from './draft-walkout-animation.mjs';
import { capUnqualifiedOverallRatings, reconcileLegacyRatingsToFc27 } from './player-ratings.mjs';
import { initStadiumTitleMotion, triggerTitleEntranceSpring } from './title-motion.mjs';
import {
  autoFillStartingEleven,
  getTeamRoster,
  getTeamSquad,
  isLeagueHost,
  resolveTeamShirtNumbers,
  setPlayerShirtNumber,
  setSquadFormation,
  setSquadTacticalPreset,
  setStartingPlayer,
  SQUAD_SLOTS,
} from './squad-core.mjs';
import { renderSquadView } from './squad-view.mjs';
import { approveHumanFixture, ensureCalendar, getBlockingHumanFixtures, getNextCalendarStepDate, isDraftComplete, recordHumanFixtureResult, simulateConsentedHumanFixture, simulateEntireSeason, simulateThroughDate, teamStrength } from './calendar-core.mjs';
import {
  canAdminSimulate,
  createSimConsentRequest,
  expireStaleSimConsent,
  getActiveSimConsentForManager,
  getHumanManagerTeams,
  isSimConsentApproved,
  renderSimConsentCallIsland,
  respondToSimConsent,
} from './sim-consent-core.mjs';
import { renderCalendarView, renderStandingsTable } from './calendar-view.mjs';
import { renderMatchdayCard } from './matchday-view.mjs';
import { createKnockoutBracket, ensureKnockoutBracket, findKnockoutMatch, getNextKnockoutRoundKey, isLeaguePhaseComplete, recordKnockoutMatchScore, simulateEntireKnockout, simulateKnockoutRound } from './knockout-core.mjs';
import { renderKnockoutView } from './knockout-view.mjs';
import {
  buildLiveMatchLeagueContextForTier,
  ensureLeagueTiers,
  getAllLowerTierPlayers,
  getLowerTierClubDetail,
  getPromotionPlayoffMatch,
  recordPromotionPlayoffMatch,
  simulateAllLowerTiersSeason,
  simulateLowerTiersThroughDate,
  simulatePromotionPlayoffs,
  transferLowerTierPlayerToTier1,
} from './tiers-core.mjs';
import { renderTiersView } from './tiers-view.mjs';
import {
  clearClubCustomCrest,
  CLUB_CREST_MAP,
  renderClubCrest,
  setClubCustomCrest,
  validateAndNormalizeCrestDataUrl,
  wireClubCrestFallbacks,
} from './club-crests.mjs';
import { renderTrophyHallView } from './trophy-hall-view.mjs';
import { mountTrophyHall3D, unmountTrophyHall3D } from './trophy-hall-3d.mjs';
import { seedTeams } from './teams.mjs';
import {
  acceptOffer,
  analyzeTeamPositionNeeds,
  calculatePlayerMarketValue,
  cpuAnswersCall,
  createCall,
  createLoanTransfer,
  declineOffer,
  ensureHijackableDeals,
  evaluateCpuOfferResponse,
  hijackTransferDeal,
  isTransferParty,
  isTransferWindowOpen,
  processPendingTransferResponses,
  rankTeamsFromResults,
  recordManagerSignature,
  resolveCompetingHijack,
  respondToCall,
  rosterNeedForTeam,
  rushTransferNegotiation,
  simulateCpuTransferMarketStep,
  submitOffer,
  triggerReleaseClause,
  triggerRivalHijackOnCall,
} from './transfer-core.mjs';
import { addNewsComment, appendNewsEvent, buildNewsFeed, createCustomNewsPost, detectSimulationNewsEvents, toggleNewsLike, toggleNewsRepost } from './news-core.mjs';
import { buildMatchDefeatSlanderPost, generateXFootballComments } from './twitter-slander-engine.mjs';
import { renderNewsView } from './news-view.mjs';
import {
  calculateTeamPesStrength,
  derivePesProfile,
  getPesStatTier,
} from './pes-core.mjs';
import { renderPesPlayerModal } from './pes-view.mjs';
import {
  buildMatchSquadPackage,
  confirmLobbyResult,
  createMatchLobby,
  disputeLobbyResult,
  getLobbyList,
  joinMatchLobbyAsSpectator,
  joinMatchLobbyByCode,
  leaveMatchLobby,
  resolveDisputedLobby,
  setLobbyHostSide,
  startLobbyMatch,
  submitLobbyResult,
  toggleLobbyReady,
  updateLobbyLinks,
} from './match-lobby-core.mjs';
import { renderMatchLobbyView } from './match-lobby-view.mjs';
import {
  advanceScoutingAssignments,
  cancelScoutingAssignment,
  createScoutingAssignment,
  extendPlayerContract,
  generateRandomTalents,
  getPlayerContract,
  getPlayerScoutingReport,
  getScoutingRecommendations,
  releasePlayerToFreeAgency,
  scoutPlayer,
  signFreeAgent,
  toggleShortlistPlayer,
} from './scouting-talent-core.mjs';
import { renderScoutingDashboardView } from './scouting-dashboard-view.mjs';
import { renderCommandTransferHubView } from './transfer-hub-view.mjs';
import {
  adjustTeamBudgetSplit,
  createAgentNegotiationSession,
  ensureMailInboxInitialized,
  finalizeAgentDealWithSignature,
  getTeamFinanceSummary,
  markMailRead,
  renderAgentNegotiationModal,
  renderFinanceTabView,
  renderStaticSignatureCard,
  respondToMailOffer,
  sendMailTransferOffer,
  submitAgentContractOffer,
} from './mail-finance-agent.mjs';
import {
  buildShowreelFrameSvg,
  playShowreelSoundtrack,
  playSignatureConfirmSound,
  renderDealDonePreSignPreview,
  renderDealDoneStage,
  SHOWREEL_DURATION,
  startDealDoneStagePlayback,
  stopShowreelSoundtrack,
} from './deal-done-showreel.mjs';
import { icon } from './icons.mjs';
import { renderClubPageView, renderMatchReportModal } from './club-page-view.mjs';
import {
  bindCrystalStarballActions,
  mountCrystalStarball3D,
  renderCrystalStarballStage,
  setAllCrystalStarballsButtonOpen,
  unmountAllCrystalStarballs,
} from './crystal-ball-3d.mjs';
import { compactStateForServer, writeLocalStorageState } from './state-storage.mjs';
import { updateSidebarHalftoneColors, wakeSidebarHalftone } from './sidebar-halftone.mjs';
import { applyClubThemeCssVars, resolveClubMenuTheme } from './club-theme.mjs';
import { mountAllMagicBentos } from './magic-bento.mjs';
import { mountAllWarpCarousels } from './warp-carousel.mjs';
import { mountAllPitchHeatmaps } from './pitch-heatmap-canvas.mjs';
import { mountAllToppsFlipCards, toggleToppsFlipCard } from './topps-flip-card.mjs';
import { getPaperCrumpleInstance, mountPaperCrumple3D } from './paper-crumple-3d.mjs';
import {
  advanceScoutContractsAndOffers,
  ensureLeagueScoutsInitialized,
  evaluateScoutContractInterest,
  hireFreeScout,
  offerScoutRetentionContract,
  poachScoutFromClub,
  releaseScoutFromClub,
  submitScoutContractOffer,
  triggerRivalScoutPoachInterest,
  withdrawScoutOffer,
} from './scouts-core.mjs';
import { renderPlayerPortrait, wirePlayerFaceFallbacks } from './player-faces.mjs';
import { advanceToNextSeason, isSeasonReadyForRollover } from './season-progression-core.mjs';
import {
  buildSeasonRecapData,
  clearSeasonRecapState,
  extractSeasonTrophyRecords,
  mergeSeasonTrophyRecords,
  SEASON_RECAP_STAGES,
  setSeasonRecapStep,
  toggleSeasonRecapReady,
} from './season-recap-core.mjs';
import { renderSeasonRecapGateBanner, renderSeasonRecapOverlay } from './season-recap-view.mjs';
import { mountBallonDor3D, unmountAllBallonDor3D } from './ballon-dor-3d.mjs';
import { isHolo90Rating, mountSuperdesignUI, renderCollectorPlayerCard } from './superdesign-ui.mjs';
import {
  applyLiveMatchToKnockout,
  applyLiveMatchToLeague,
  createLiveMatchSession,
  finishLiveMatchInstantly,
  makeLiveSubstitution,
  setLiveMatchTactic,
  setLiveMatchViewMode,
  shouldShow3DStage,
  stepLiveMatchMinute,
  stepPenaltyKick,
} from './live-match-engine.mjs';
import { drawLiveMatchPitchCanvas, renderLiveMatchOverlay } from './live-match-view.mjs';
import { mountLiveMatch3D, unmountLiveMatch3D, updateLiveMatch3D } from './live-match-3d.mjs';
import {
  setMatchAtmosphereMuted,
  startMatchAtmosphere,
  stopMatchAtmosphere,
  triggerCrowdEvent,
} from './live-match-audio.mjs';
import {
  ensureGameSession,
  findNextHumanVsHumanMatchday,
  forceThroughNextHumanMatchday,
  getUnreadInboxCount,
  handleInboxAction,
  isLeagueAdmin,
  processNextDaySync,
  processThroughNextMatchdaySync,
  queuePendingAction,
  setPlayerReadyState,
} from './multiplayer-sync-core.mjs';
import { formatGermanDate } from './time-sim-core.mjs';
import { buildTransferBidAction } from './multiplayer-ui-core.mjs';
import {
  formatPhaseCountdown,
  renderAdminForceModal,
  renderFmInboxView,
  renderMultiplayerSyncBar,
} from './multiplayer-inbox-view.mjs';
import {
  acceptFaceToFaceOffer,
  createFaceToFaceSession,
  escalateMailDealToFaceToFace,
  evaluateActiveBonusClauses,
  getPendingFaceToFaceInviteForManager,
  respondToFaceToFaceConsent,
  submitFaceToFaceOffer,
  toggleFaceToFacePaper,
  walkAwayFaceToFace,
} from './face2face-core.mjs';
import {
  readFaceToFaceFormPayload,
  renderActiveBonusClausesPanel,
  renderFaceToFaceEntryButton,
  renderFaceToFaceInviteIsland,
  renderFaceToFaceModal,
} from './face2face-view.mjs';
import {
  adjustClubRelationship,
  getClubRelationship,
  inquireClubAboutPlayer,
  inquirePlayerInterest,
} from './club-relations-core.mjs';
import { evaluateAllTeamsMorale, getTeamMoraleOverview, resolvePlayerMoraleTalk } from './player-morale-core.mjs';
import {
  createMentoringGroup,
  enrollLanguageCourse,
  getTeamCohesionSummary,
  getTeamTacticalMatchMultiplier,
  removeMentoringGroup,
  tickSocialGroups,
} from './social-groups-core.mjs';
import { renderDynamicsView } from './dynamics-view.mjs';
import { mountUiMotionPolish, triggerViewTransition } from './ui-motion-polish.mjs';
import { mountAppSilkBackground, silkThemeForClub } from './silk-background.mjs';

// Ambient Silk background (React Bits <Silk />, vanilla WebGL2 port) behind the app shell.
// Starts neutral; re-themed to the active club's colours on every manager sync.
const silkBackground = mountAppSilkBackground({
  color: '#0a1024',
  sheenColor: '#e2c07c',
  speed: 5,
  scale: 1,
  rotation: 0,
  sheen: 0.5,
  depth: 0.5,
  glow: 0.3,
  noiseIntensity: 1.5,
  mouseInteraction: true,
  clickRipple: true,
  intro: true,
  fade: 0.5,
});
let lastSilkClubId = null;
function syncSilkClubTheme(team) {
  const id = team?.id || null;
  if (id === lastSilkClubId) return;
  lastSilkClubId = id;
  silkBackground?.update?.(silkThemeForClub(team));
}

const KEY = 'career-versuch-2-state-v1';
const SESSION_KEY = 'career-versuch-2-manager-session-v1';
const DASHBOARD_VIEWS = {
  overview: 'Übersicht',
  setup: 'Liga-Setup',
  draft: 'Snake Draft',
  bidding: 'Pre-Season Bidding',
  calendar: 'Saisonkalender',
  mail: 'Postfach & Angebote',
  scouting: 'Scouting',
  transfers: 'TransferHub',
  'free-agency': 'Free Agency',
  dynamics: 'Kabine & Kerngruppen',
  finances: 'Finanzen & Gehalt',
  news: 'NewsHub',
  squad: 'Squad Hub',
  table: 'Ligatabelle',
  tiers: 'Ligen & Tiers',
  club: 'Vereinspage',
  knockout: 'K.-o.-Phase & Playoffs',
  trophies: 'Trophäensaal',
  lobby: 'Online-Lobby',
  log: 'Admin-Protokoll',
};
const DEFAULT_SIGNATURE_PATH = 'M8 39 C22 38 19 15 27 17 C32 18 22 44 30 41 C39 37 39 22 44 22 C48 22 41 41 48 39 C59 34 58 24 64 25 C69 26 63 39 70 37 C81 32 86 18 91 19 C97 21 87 39 96 37 C105 35 106 26 112 28 C117 30 110 40 119 38 C131 35 133 28 140 29 C149 30 150 38 170 34';

const root = document.querySelector('#view-root');
let state = loadState();
normalizeSuperLeagueBranding();
const initialHash = location.hash.slice(1);
let currentView = initialHash in DASHBOARD_VIEWS ? initialHash : 'overview';
const urlSearchParams = new URLSearchParams(location.search);
const skipTitleByQuery = urlSearchParams.has('autostart');
const initialJoinRoomCode = String(urlSearchParams.get('join') || '').trim().toUpperCase().slice(0, 40);
let titleScreenOpen = !skipTitleByQuery || Boolean(initialJoinRoomCode);
const CPU_AUTO_DRAFT_MS = 3000;
const DEFAULT_CPU_AUTO_DRAFT_MS = CPU_AUTO_DRAFT_MS;
const CPU_AUTO_DRAFT_SPEED_OPTIONS = [1000, 3000, 5000];
const DRAFT_WALKOUT_DURATION_MS = 10200;
const DRAFT_WALKOUT_SYNC_WINDOW_MS = 16000;
const DRAFT_SYNC_POLL_MS = 450;
let cpuAutoDraftMs = DEFAULT_CPU_AUTO_DRAFT_MS;
let activeDraftWalkout = null;
let activeDraftWalkoutId = '';
let walkoutMountInFlight = false;
const playedWalkoutIds = new Set();
const dismissedWalkoutIds = new Set();
let cpuAutoDraftPaused = false;
let cpuAutoDraftTimerId = null;
let cpuAutoDraftTickId = null;
let cpuAutoDraftWalkoutWaitId = null;
let cpuAutoDraftNextAt = 0;
let cpuAutoDraftScheduledPickCount = -1;
let draftSyncTimer = null;
let pollSharedStateInFlight = false;
let titleJoinModalOpen = Boolean(initialJoinRoomCode);
let setupBuilderOpen = false;
let setupWizardOpen = false;
let setupWizardStep = 'MODE_SELECT';
let setupWizardPendingTeamId = '';
let setupWizardEditingBranding = false;
let setupWizardBrandingDraft = null;
let setupWizardCustomCrestUrl = '';
let setupWizardBusy = false;
let setupWizardError = '';
const AUTH_TOKEN_KEY = `${SESSION_KEY}-auth-token`;
let onlineNetworkInfo = null;
let onlineNetworkLoading = false;
let onlineTunnelActionInFlight = false;
let setupRoomCode = initialJoinRoomCode || 'SUPER-LEAGUE-26';
let setupClubBranding = {};
let selectedBrandingTeamId = '';
let pendingActiveBrandingCrest = null; // null = unchanged, '' = clear, 'data:image/...' = new crest
let authState = {
  loaded: false,
  authenticated: false,
  account: null,
  claimedTeam: null,
  hasAnyAccounts: false,
  accounts: [],
  isLocalHostClient: location.hostname === '127.0.0.1' || location.hostname === 'localhost',
  leagueInfo: null,
};
let joinWizardAuthTab = 'register'; // 'register' | 'login'
let joinWizardStep = 1; // 1 = Account, 2 = Invite Code, 3 = Club & Logo
let joinWizardCodeInput = initialJoinRoomCode || '';
let joinWizardVerifiedCode = '';
let joinWizardTeams = [];
let joinWizardSelectedTeamId = '';
let joinWizardClubName = '';
let joinWizardClubCode = '';
let joinWizardPrimaryColor = '#2563EB';
let joinWizardSecondaryColor = '#0B1733';
let joinWizardCustomCrestUrl = '';
let joinWizardError = '';
let joinWizardBusy = false;
let setupConfigTeamCount = 30;
let setupConfigTierCount = 3;
let setupConfigBudget = 300;
let setupConfigMode = 'bidding';
let setupConfigWonderkids = 16;
let setupSelectTeamId = '';
let setupSelectClubName = '';
let setupSelectClubCode = '';
let setupSelectPrimaryColor = '#2563EB';
let setupSelectSecondaryColor = '#0B1733';
let setupSelectCustomCrestUrl = '';
let biddingFilter = 'all';
let biddingSearchQuery = '';
let biddingSelectedPlayerId = '';
let biddingOfferDraft = null;
let faFilter = 'all';
let faSearchQuery = '';
let faSelectedPlayerId = '';
let faOfferDraft = null;
let lastCareerPhase = '';
let txHubTab = 'scouting'; // 'scouting' | 'mail' | 'freeagency' | 'contracts' | 'market'
let txExpandedWidget = ''; // '' | 'budget' | 'scouts' | 'squad-planning' | 'youth-planning' | 'negotiations'
let txSelectedSlotId = '';
let txPositionOverlayOpen = false;
const txFlippedCards = new Set();
let txScoutFilter = 'all';
let txScoutScope = 'own'; // 'own' | 'free' | 'rival'
let txScoutContractModal = null; // { scoutId, mode } | null
let txNegSubTab = 'player-transfer'; // 'player-transfer' | 'contract'
let txSelectedNegId = '';
let txActiveProposalDraft = null;
let txCrumpleActive = false;
let selectedMailId = '';
let selectedMailFilter = 'all';
let preselectedMailTargetTeamId = '';
let preselectedMailPlayerId = '';
let inboxActiveTab = 'ALL'; // 'ALL' | 'TRANSFER' | 'SCOUTING' | 'CONTRACTS' | 'MORALE' | 'NEWS'
let selectedInboxMessageId = '';
let inboxComposeClubId = '';
let inboxComposePlayerId = '';
let adminForceModalOpen = false;
let adminSyncMenuOpen = false;
let syncActionInFlight = false;
let syncCountdownTimer = null;
let syncCountdownLastAutoPollAt = 0;
let activeAgentNegotiationId = '';
let agentSignatureStrokes = [];
let showreelRafId = null;
let showreelStartTime = 0;
let dealDonePlaybackController = null;
let simConsentCountdownTimer = null;
let showreelActiveTab = 'showreel'; // 'showreel' | 'contract'
let fmClubFilter = 'all';
let fmTierFilter = 'all';
let fmPositionFilter = 'all';
let fmScoutingFilter = 'all';
let fmSearchQuery = '';
let setupLeagueFilter = 'all';
let draftPosFilter = 'all';
let pesHeadlineIndex = 0;
let pesHeadlineTimerId = null;
let notifDrawerOpen = false;
const notifReadIds = new Set();
const notifSeenIds = new Set();
let notifInitialized = false;
let activeLiveNotif = null;
let liveNotifTimerId = null;
let setupManagers = [
  { id: 'mgr-1', name: 'Admin', teamId: 'club-7' },
];
let preselectedNegotiationPlayerId = '';
let selectedKnockoutMatchId = '';
let cachedCleanTrophyDataUrl = '';
let cachedCleanEslLogoDataUrl = '';
let lastVibratedCallKey = '';
let toastTimer;
let callIslandTimer;
let signingTimer;
let activeSigningCallId = '';
let recordedSignatureStrokes = [];
let sharedRevision = 0;
let sharedReady = false;
let applyingSharedState = false;
let pendingServerSave = false;
let saveQueue = Promise.resolve();
let onlineManagerIds = [];
let syncTimer;
let presenceTimer;
let selectedSquadTeamId = '';
let selectedSquadPlayerId = '';
let selectedCalendarDate = '';
let isSimulatingCalendarLive = false;
let liveCalendarSimTimer = null;
let liveSimSpeedMs = 420;
let selectedNewsCategory = 'all';
let expandedNewsCommentsPostId = '';
let csvImportMode = 'replace';
let inspectedPesPlayerId = '';
let selectedClubPageId = '';
let clubPageTab = 'overview';
let previousViewBeforeClub = 'table';
let tableSubTab = 'table';
let selectedTierId = 'tier-2';
let selectedLowerTierClubId = '';
let selectedTrophyId = '';
let trophyHallScope = 'club'; // 'club' | 'all'
let trophyHallSeason = 'all';
let inspectedMatchFixtureId = '';
let selectedLobbyId = '';
let activeLiveMatchSession = null;
let liveMatchTimer = null;
let liveMatchControlledSide = 'home';
let liveMatchAudioMuted = false;
let scoutingSelectedRegionId = 'dach';
let scoutingSelectedPositionGroup = 'ALL';
let scoutingSelectedSlotId = '';
let scoutingSubTab = 'map';
let scoutingDurationDays = 21;
let scoutingSelectedScoutId = '';
let activeFaceToFaceSessionId = '';
let lastRenderedView = '';
const sessionId = sessionStorage.getItem(`${SESSION_KEY}-id`) || globalThis.crypto?.randomUUID?.() || `session-${Date.now()}-${Math.random()}`;
sessionStorage.setItem(`${SESSION_KEY}-id`, sessionId);

function loadState() {
  try { return JSON.parse(localStorage.getItem(KEY)) ?? { players: [], league: null, log: [] }; }
  catch { return { players: [], league: null, log: [] }; }
}
function ensureLeagueSyncSession(force = false) {
  if (!state?.league) return null;
  if (
    force
    || !state.league.gameSession
    || !Array.isArray(state.league.pendingActions)
    || !Array.isArray(state.league.inboxMessages)
    || !state.league.playerDynamics
  ) {
    const ensured = ensureGameSession(state.league);
    state.league = ensured.league;
    return ensured.gameSession;
  }
  return state.league.gameSession;
}
function normalizeSuperLeagueBranding() {
  if (state?.league) {
    if (!state.league.name || /career/i.test(state.league.name)) {
      state.league.name = 'Super League';
    }
    if (state.league.match?.status && /SPFL|PES|Football Life|FIFA 16/i.test(state.league.match.status)) {
      state.league.match.status = 'Lobby bereit · FIFA 16 Online';
    }
    if (Array.isArray(state.league.calls)) {
      state.league.calls = state.league.calls.filter(
        (c) => !(c.status === 'ringing' && (c.isCpuCall || /^CPU\b/i.test(String(c.callerManagerName || '')))),
      );
    }
    ensureLeagueSyncSession(true);
  }
}
function hasRemoteAccessToApp() {
  if (isHostClient()) return true;
  if (!authState.authenticated || !authState.account) return false;
  if (authState.claimedTeam) return true;
  const phase = state.league ? inferCareerPhase(state.league, getRealDraftPool()) : CAREER_PHASES.LOBBY_JOIN;
  if (phase === CAREER_PHASES.LOBBY_JOIN || phase === CAREER_PHASES.TEAM_SELECT) {
    const accId = authState.account.id || '';
    const userLower = String(authState.account.username || '').toLowerCase();
    const inParticipants = (state.league?.lobbyParticipants || []).some(
      (p) => p && ((accId && p.accountId === accId) || (userLower && String(p.username || '').toLowerCase() === userLower)),
    );
    return Boolean(inParticipants || joinWizardVerifiedCode);
  }
  return false;
}
function enterSuperLeague(targetView = '') {
  if (!hasRemoteAccessToApp()) {
    titleScreenOpen = true;
    titleJoinModalOpen = true;
    joinWizardStep = authState.authenticated ? 2 : 1;
    joinWizardError = '';
    renderTitleScreen(true);
    toast('Erstelle zuerst dein Konto und gib den Einladungs-Code vom Host ein.');
    return;
  }
  titleScreenOpen = false;
  titleJoinModalOpen = false;
  document.body.dataset.state = 'app';
  if (targetView && targetView in DASHBOARD_VIEWS) {
    currentView = targetView;
    history.replaceState(null, '', `#${currentView}`);
  }
  render();
  window.scrollTo({ top: 0, behavior: 'auto' });
  checkSynchronizedDraftWalkout();
}
function getStoredAuthToken() {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

function setStoredAuthToken(token) {
  try {
    if (token) localStorage.setItem(AUTH_TOKEN_KEY, token);
    else localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch { /* ignore storage restrictions */ }
}

function authFetch(url, options = {}) {
  const token = getStoredAuthToken();
  const headers = { ...(options.headers || {}) };
  if (token && !headers.Authorization && !headers.authorization) {
    headers.Authorization = `Bearer ${token}`;
  }
  return fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers,
  });
}

function isHostClient() {
  return Boolean(authState.isLocalHostClient || (authState.authenticated && authState.account?.role === 'host'));
}

function isRemoteUnauthenticatedGuest() {
  return Boolean(authState.loaded && !authState.isLocalHostClient && !authState.authenticated);
}

function isLockedOnlineMember() {
  return Boolean(authState.authenticated && authState.account && authState.account.role !== 'host');
}

function syncJoinWizardClubDefaults(teamId) {
  const target = (joinWizardTeams || []).find((t) => t.id === teamId)
    || (state.league?.teams || []).find((t) => t.id === teamId)
    || null;
  if (!target) return;
  joinWizardSelectedTeamId = target.id;
  const defaults = getDefaultClubColors(target.id, target);
  joinWizardClubName = target.name || '';
  joinWizardClubCode = target.shortName || target.code || defaults.code || '';
  joinWizardPrimaryColor = target.primaryColor || defaults.primary || '#2563EB';
  joinWizardSecondaryColor = target.secondaryColor || defaults.secondary || '#0B1733';
  joinWizardCustomCrestUrl = target.customCrestUrl || state.league?.customCrests?.[target.id] || '';
}

function renderTopbarAccountUi() {
  const btn = document.querySelector('#topbar-account-btn');
  if (!btn) return;
  if (authState.authenticated && authState.account) {
    const roleTag = authState.account.role === 'host' ? ' · HOST' : ' · GAST';
    btn.textContent = `@${authState.account.username}${roleTag}`;
    btn.title = `Angemeldet als @${authState.account.username} (${authState.account.role === 'host' ? 'Liga-Host' : 'Online-Gast'}) — Klicken für Konto & Abmelden`;
    btn.classList.add('is-authenticated');
    btn.hidden = false;
  } else {
    btn.textContent = 'Konto';
    btn.title = 'Online-Konto erstellen oder anmelden';
    btn.classList.remove('is-authenticated');
    btn.hidden = false;
  }
}

async function fetchAuthMe({ autoOpenForRemote = false } = {}) {
  try {
    const res = await authFetch('/api/auth/me', { cache: 'no-store' });
    if (!res.ok) return authState;
    const data = await res.json();
    if (!data || !data.ok) return authState;
    authState = {
      loaded: true,
      authenticated: Boolean(data.authenticated),
      account: data.account || null,
      claimedTeam: data.claimedTeam || null,
      hasAnyAccounts: Boolean(data.hasAnyAccounts),
      accounts: Array.isArray(data.accounts) ? data.accounts : [],
      isLocalHostClient: Boolean(data.isLocalHostClient),
      leagueInfo: data.leagueInfo || null,
    };

    if (authState.authenticated && authState.account?.teamId) {
      sessionStorage.setItem(`${SESSION_KEY}-manager`, authState.account.teamId);
      selectedSquadTeamId = authState.account.teamId;
    }

    if (authState.authenticated && joinWizardStep === 1) {
      joinWizardStep = 2;
      if (!joinWizardCodeInput && data.leagueInfo?.inviteCode) {
        joinWizardCodeInput = data.leagueInfo.inviteCode;
      }
    }

    if (autoOpenForRemote && !hasRemoteAccessToApp() && !skipTitleByQuery) {
      titleScreenOpen = true;
      titleJoinModalOpen = true;
      joinWizardStep = authState.authenticated ? 2 : 1;
      joinWizardAuthTab = authState.hasAnyAccounts ? 'register' : 'register';
    }

    renderTopbarAccountUi();
    refreshManagerSelector();
    if (titleScreenOpen) {
      renderTitleScreen(true);
    } else if (currentView === 'setup') {
      render();
    }
    return authState;
  } catch {
    return authState;
  }
}

function renderTitleJoinWizard(league, hasSavedLeague) {
  const isSignedIn = Boolean(authState.authenticated && authState.account);
  const effectiveStep = !isSignedIn ? 1 : Math.max(2, Math.min(3, joinWizardStep));
  const claimedTeam = authState.claimedTeam || (isSignedIn && authState.account?.teamId
    ? (league?.teams || []).find((t) => t.id === authState.account.teamId) || null
    : null);
  const canCloseDrawer = isHostClient() || (isSignedIn && Boolean(claimedTeam));

  const stepperHtml = `
    <div class="sl-wiz-steps" role="list" aria-label="Online-Setup Schritte">
      <div class="sl-wiz-step ${effectiveStep === 1 ? 'is-current' : 'is-done'}" role="listitem">
        <span class="sl-wiz-num">${effectiveStep > 1 ? 'OK' : '1'}</span>
        <span>Konto</span>
      </div>
      <span class="sl-wiz-line"></span>
      <div class="sl-wiz-step ${effectiveStep === 2 ? 'is-current' : (effectiveStep > 2 ? 'is-done' : '')}" role="listitem">
        <span class="sl-wiz-num">${effectiveStep > 2 ? 'OK' : '2'}</span>
        <span>Code</span>
      </div>
      <span class="sl-wiz-line"></span>
      <div class="sl-wiz-step ${effectiveStep === 3 ? 'is-current' : ''}" role="listitem">
        <span class="sl-wiz-num">3</span>
        <span>Verein &amp; Logo</span>
      </div>
    </div>
  `;

  const errorHtml = joinWizardError
    ? `<div class="sl-wiz-error" role="alert">${escapeHtml(joinWizardError)}</div>`
    : '';

  const inviteHintHtml = initialJoinRoomCode
    ? `
      <div class="sl-join-invite-banner">
        <strong>Online-Einladung erkannt</strong>
        <span>Einladungs-Code <b>${escapeHtml(initialJoinRoomCode)}</b> wurde aus dem Link übernommen.</span>
      </div>
    `
    : '';

  let bodyHtml = '';

  if (effectiveStep === 1) {
    const isReg = joinWizardAuthTab !== 'login';
    const ctaText = joinWizardBusy ? 'BITTE WARTEN…' : (isReg ? 'KONTO ERSTELLEN & WEITER' : 'ANMELDEN & WEITER');
    bodyHtml = `
      <p class="lgs__brand"><span aria-hidden="true" class="lgs__logo"></span>SUPER LEAGUE · MANAGER-KONTO</p>
      <h4 class="lgs__title">${isReg ? 'Neues Konto erstellen' : 'Anmelden'}</h4>
      <p class="lgs__sub">${isReg
        ? 'Erstelle dein persönliches Manager-Konto. Dein Verein &amp; Club-Logo bleiben dauerhaft an dein Konto gebunden.'
        : 'Melde dich mit deinem bestehenden Manager-Konto an, um direkt zu deinem Verein zurückzukehren.'}</p>

      <div class="lgs__modes" role="radiogroup" aria-label="Konto-Modus wählen">
        <span class="lgs__drop" aria-hidden="true"></span>
        <button type="button" role="radio" aria-checked="${isReg ? 'true' : 'false'}" class="sl-wiz-tab lgs__mode ${isReg ? 'is-active' : ''}" data-action="switch-wizard-auth-tab" data-tab="register">Neues Konto erstellen</button>
        <button type="button" role="radio" aria-checked="${!isReg ? 'true' : 'false'}" class="sl-wiz-tab lgs__mode ${!isReg ? 'is-active' : ''}" data-action="switch-wizard-auth-tab" data-tab="login">Anmelden</button>
      </div>

      <form id="wizard-auth-form" class="sl-wiz-form lgs__form" data-mode="${isReg ? 'register' : 'login'}">
        <label class="lgs__field" for="wiz-username">
          <span class="lgs__label">Benutzername</span>
          <input id="wiz-username" class="lgs__input" name="username" type="text" placeholder="z. B. Lukas" minlength="3" maxlength="24" autocomplete="username" required>
        </label>
        <label class="lgs__field" for="wiz-password">
          <span class="lgs__label">Passwort</span>
          <input id="wiz-password" class="lgs__input" name="password" type="password" placeholder="Mindestens 4 Zeichen" minlength="4" maxlength="72" autocomplete="${isReg ? 'new-password' : 'current-password'}" required>
        </label>
        <div class="lgs__more" data-open="${isReg ? 'true' : 'false'}">
          <div>
            <label class="lgs__field" for="wiz-password-confirm">
              <span class="lgs__label">Passwort wiederholen</span>
              <input id="wiz-password-confirm" class="lgs__input" name="passwordConfirm" type="password" placeholder="Passwort bestätigen" minlength="4" maxlength="72" autocomplete="new-password" ${isReg ? 'required' : 'disabled tabIndex="-1"'}>
            </label>
          </div>
        </div>
        <button type="submit" class="lgs__submit" ${joinWizardBusy ? 'disabled' : ''}>
          ${renderLgsRollText(ctaText)}
        </button>
      </form>
    `;
  } else if (effectiveStep === 2) {
    const codeVal = joinWizardCodeInput || initialJoinRoomCode || (authState.account?.role === 'host' ? (authState.leagueInfo?.inviteCode || league?.onlineLobby?.networkRoomName || '') : '');
    bodyHtml = `
      <div class="sl-wiz-account-bar">
        <div>
          <span class="sl-wiz-acc-label">Angemeldet als</span>
          <strong>@${escapeHtml(authState.account.username)} ${authState.account.role === 'host' ? '<em class="sl-wiz-role">HOST</em>' : '<em class="sl-wiz-role">ONLINE-GAST</em>'}</strong>
        </div>
        <button type="button" class="button light small" data-action="wizard-logout">Abmelden</button>
      </div>

      ${claimedTeam ? `
        <div class="sl-wiz-resume-card">
          <div>
            <span>Dein zugewiesener Verein</span>
            <strong>${escapeHtml(claimedTeam.name)}</strong>
          </div>
          <button type="button" class="button primary small" data-action="wizard-enter-claimed">Direkt in die Liga</button>
        </div>
      ` : ''}

      ${hasSavedLeague ? `
        <form id="wizard-code-form" class="sl-wiz-form">
          <div class="sl-join-field">
            <label for="wiz-invite-code">Einladungs-Code vom Host</label>
            <input id="wiz-invite-code" name="code" type="text" class="sl-wiz-code-input" value="${escapeHtml(codeVal)}" placeholder="z. B. SL-7K4M-9X" maxlength="40" autocomplete="off" required>
          </div>
          <p class="sl-wiz-sub" style="margin:0">Gib den geheimen Einladungs-Code ein, den dir der Host geschickt hat. Nach der Prüfung wählst du deinen Verein &amp; lädst dein Club-Logo hoch.</p>
          <button type="submit" class="liquid-glass-btn sl-join-submit" ${joinWizardBusy ? 'disabled' : ''}>
            <span class="sl-cta-main">${joinWizardBusy ? 'PRÜFE CODE…' : 'CODE PRÜFEN &amp; VEREIN WÄHLEN'}</span>
          </button>
        </form>
      ` : `
        <div class="sl-wiz-empty-league">
          <p>Es wurde noch keine Liga gestartet.${authState.account.role === 'host' ? ' Du bist der Host — erstelle jetzt eure Online-Liga!' : ' Bitte warte kurz, bis der Host die Liga im Setup erstellt hat.'}</p>
          ${authState.account.role === 'host' ? '<button type="button" class="button primary" data-action="title-new-league">Jetzt Online-Liga erstellen</button>' : ''}
        </div>
      `}
    `;
  } else {
    const myAccountId = authState.account?.id || '';
    const myTeamId = authState.account?.teamId || '';
    const teamsList = joinWizardTeams.length
      ? joinWizardTeams
      : (league?.teams || []).map((t) => {
        const ownerAcc = (authState.accounts || []).find((a) => a.teamId && a.teamId === t.id);
        const isMine = Boolean((myTeamId && t.id === myTeamId) || (ownerAcc && ownerAcc.id === myAccountId));
        const taken = !isMine && Boolean(ownerAcc || t.managerType === 'human');
        return {
          ...t,
          isMine,
          taken,
          ownerUsername: ownerAcc?.username || (taken ? t.managerName : ''),
        };
      });
    const freeCount = teamsList.filter((t) => !t.taken).length;
    const takenCount = teamsList.length - freeCount;
    const selectedTeam = teamsList.find((t) => t.id === joinWizardSelectedTeamId && !t.taken)
      || teamsList.find((t) => t.isMine)
      || teamsList.find((t) => !t.taken)
      || teamsList[0];
    if (selectedTeam && joinWizardSelectedTeamId !== selectedTeam.id) {
      syncJoinWizardClubDefaults(selectedTeam.id);
    }
    const previewTeam = selectedTeam
      ? {
        ...selectedTeam,
        name: joinWizardClubName || selectedTeam.name,
        code: joinWizardClubCode || selectedTeam.shortName || selectedTeam.code,
        primaryColor: joinWizardPrimaryColor,
        secondaryColor: joinWizardSecondaryColor,
        ...(joinWizardCustomCrestUrl ? { customCrestUrl: joinWizardCustomCrestUrl } : {}),
      }
      : { id: 'custom', name: joinWizardClubName || 'Club', primaryColor: joinWizardPrimaryColor, secondaryColor: joinWizardSecondaryColor };
    const previewLeagueObj = joinWizardCustomCrestUrl && selectedTeam
      ? { customCrests: { [selectedTeam.id]: joinWizardCustomCrestUrl } }
      : { customCrests: {} };

    bodyHtml = `
      <div class="sl-wiz-account-bar">
        <div>
          <span class="sl-wiz-acc-label">Code bestätigt: <b>${escapeHtml(joinWizardVerifiedCode)}</b></span>
          <strong>@${escapeHtml(authState.account.username)} · Verein &amp; Club-Logo wählen</strong>
        </div>
        <button type="button" class="button light small" data-action="wizard-back-step">Zurück</button>
      </div>

      <form id="wizard-claim-form" class="sl-wiz-form">
        <div class="sl-join-field">
          <label for="wiz-team-select">Freien Verein auswählen (${freeCount} frei · ${takenCount} vergeben)</label>
          <select id="wiz-team-select" name="teamId" data-wizard-team-select>
            ${teamsList.map((t) => {
              const takenLabel = t.taken
                ? ` · [Vergeben: @${escapeHtml(t.ownerUsername || t.managerName || 'Manager')}]`
                : (t.isMine ? ' · [Dein Verein]' : ' · [Frei]');
              return `<option value="${escapeHtml(t.id)}" ${t.id === selectedTeam?.id ? 'selected' : ''} ${t.taken ? 'disabled' : ''}>${escapeHtml(t.name)} (${escapeHtml(t.league || 'Super League')})${takenLabel}</option>`;
            }).join('')}
          </select>
        </div>

        <div class="sl-wiz-brand-box">
          <div class="sl-wiz-brand-top">
            <div class="sl-wiz-crest-preview">
              ${renderClubCrest(previewTeam, { league: previewLeagueObj, size: 52 })}
            </div>
            <div class="sl-wiz-brand-actions">
              <strong>Eigenes Club-Logo (optional)</strong>
              <span>PNG, JPG oder WebP — sofort sichtbar für alle Mitspieler</span>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">
                <input type="file" id="wiz-logo-file" accept="image/png,image/jpeg,image/webp" hidden>
                <button type="button" class="button primary small" data-action="pick-wizard-logo">${joinWizardCustomCrestUrl ? 'Logo ändern' : 'Logo hochladen'}</button>
                ${joinWizardCustomCrestUrl ? '<button type="button" class="button light small" data-action="reset-wizard-logo">Standard</button>' : ''}
              </div>
            </div>
          </div>

          <div class="sl-wiz-brand-fields">
            <div class="sl-join-field">
              <label for="wiz-club-name">Vereinsname</label>
              <input id="wiz-club-name" name="clubName" type="text" value="${escapeHtml(joinWizardClubName)}" minlength="2" maxlength="45" required>
            </div>
            <div class="sl-join-field">
              <label for="wiz-club-code">Kürzel</label>
              <input id="wiz-club-code" name="shortName" type="text" value="${escapeHtml(joinWizardClubCode)}" minlength="2" maxlength="5" style="text-transform:uppercase">
            </div>
            <div class="sl-join-field sl-wiz-color-field">
              <label for="wiz-color-1">Farbe 1</label>
              <input id="wiz-color-1" name="primaryColor" type="color" value="${escapeHtml(joinWizardPrimaryColor)}">
            </div>
            <div class="sl-join-field sl-wiz-color-field">
              <label for="wiz-color-2">Farbe 2</label>
              <input id="wiz-color-2" name="secondaryColor" type="color" value="${escapeHtml(joinWizardSecondaryColor)}">
            </div>
          </div>
        </div>

        <button type="submit" class="liquid-glass-btn sl-join-submit" ${joinWizardBusy ? 'disabled' : ''}>
          <span class="sl-cta-main">${joinWizardBusy ? 'SPEICHERE VEREIN…' : 'VEREIN ÜBERNEHMEN &amp; LIGA STARTEN'}</span>
        </button>
      </form>
    `;
  }

  return `
    <div class="sl-wizard-modal-backdrop" role="presentation">
      <div class="lgs lgs--dusk sl-online-wizard-shell" role="dialog" aria-modal="true" aria-label="Online-Setup und Beitritt" data-testid="online-join-wizard">
        <div class="lgs__aurora" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
        <div class="lgs__lines" aria-hidden="true"></div>
        <div class="sl-join-drawer sl-online-wizard lgs__panel">
          <svg width="0" height="0" class="lgs__defs" aria-hidden="true">
            <filter id="sl-wiz-lgs-lens" x="0" y="0" width="460" height="520" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
              <feImage href="" x="0" y="0" width="460" height="520" result="map"/>
              <feDisplacementMap in="SourceGraphic" in2="map" scale="-56" xChannelSelector="R" yChannelSelector="B"/>
            </filter>
          </svg>
          <span class="lgs__rim" aria-hidden="true"></span>
          <div class="sl-join-drawer-head">
            <h3>Online-Setup · Konto &amp; Einladungs-Code</h3>
            ${canCloseDrawer ? '<button type="button" class="sl-join-close" data-action="close-title-join" aria-label="Schließen">×</button>' : ''}
          </div>
          ${stepperHtml}
          ${inviteHintHtml}
          ${errorHtml}
          ${bodyHtml}
        </div>
      </div>
    </div>
  `;
}

let lastTitleScreenSig = '';
let lastAppliedClubThemeSig = '';
function syncActiveClubMenuTheme() {
  const mgr = activeManager();
  const sig = mgr
    ? `${mgr.id}|${mgr.name || ''}|${mgr.primaryColor || ''}|${mgr.secondaryColor || ''}|${mgr.accentColor || ''}`
    : 'default';
  if (sig === lastAppliedClubThemeSig) return;
  lastAppliedClubThemeSig = sig;
  const theme = resolveClubMenuTheme(mgr);
  applyClubThemeCssVars(theme, document);
  updateSidebarHalftoneColors(theme.halftoneColors, document);
}

function renderTitleScreen(force = false) {
  const titleRoot = document.querySelector('#title-screen-root');
  if (!titleRoot) return;
  document.body.dataset.state = titleScreenOpen ? 'title' : (setupWizardOpen ? 'setup-wizard' : 'app');
  if (!titleScreenOpen) {
    lastTitleScreenSig = '';
    unmountAllCrystalStarballs();
    titleRoot.innerHTML = '';
    return;
  }
  const league = activeLeague();
  const hasSavedLeague = Boolean(
    authState.leagueInfo?.hasLeague
    || (league && (
      (Array.isArray(league.teams) && league.teams.length > 0)
      || isSetupWizardPhase(league.careerPhase)
    )),
  );
  const currentMgr = activeManager();
  const sig = [
    titleJoinModalOpen,
    hasSavedLeague,
    league?.name || '',
    league?.season || '',
    currentMgr?.id || '',
    authState.authenticated,
    authState.account?.username || '',
    authState.account?.role || '',
    authState.account?.teamId || '',
    authState.isLocalHostClient,
    joinWizardAuthTab,
    joinWizardStep,
    joinWizardVerifiedCode,
    joinWizardSelectedTeamId,
    joinWizardCustomCrestUrl ? 'crest' : '',
    joinWizardError,
    joinWizardBusy,
  ].join('|');
  if (!force && sig === lastTitleScreenSig && titleRoot.innerHTML.trim() !== '') {
    const existingMount = titleRoot.querySelector('#sl-title-crystal-ball');
    if (existingMount) mountCrystalStarball3D(existingMount, { variant: 'title' });
    return;
  }
  lastTitleScreenSig = sig;
  const continueSub = hasSavedLeague
    ? (authState.authenticated && authState.claimedTeam
      ? `Angemeldet als @${escapeHtml(authState.account.username)} · ${escapeHtml(authState.claimedTeam.name)}`
      : `${escapeHtml(league.name || 'Super League')} · ${escapeHtml(league.season || '2026/27')}${currentMgr ? ` · ${escapeHtml(currentMgr.managerName || currentMgr.name)} (${escapeHtml(currentMgr.name)})` : ''}`)
    : '';

  const joinPanelHtml = titleJoinModalOpen ? renderTitleJoinWizard(league, hasSavedLeague) : '';
  const isRemoteGuest = isRemoteUnauthenticatedGuest();
  const canStartNewLeague = authState.isLocalHostClient || authState.account?.role === 'host';

  titleRoot.innerHTML = `
    <div class="sl-title-screen">
      <header class="sl-title-topbar">
        <span class="sl-meta-label">EUROPEAN SUPER LEAGUE</span>
        <span class="sl-meta-code">${authState.authenticated && authState.account
          ? `KONTO: @${escapeHtml(authState.account.username.toUpperCase())}${authState.account.role === 'host' ? ' · HOST' : ' · ONLINE-GAST'}`
          : 'SAISON 2026/27 · 30 VEREINE'}</span>
      </header>

      <main class="sl-title-hero">
        <div class="sl-title-esl-emblem-wrap is-3d-crystal-wrap">
          ${renderCrystalStarballStage({
            mountId: 'sl-title-crystal-ball',
            variant: 'title',
          })}
        </div>
        <h1 class="sl-hero-wordmark" aria-label="SUPER LEAGUE">
          <span class="sl-word-mask"><span class="sl-word-inner" style="--word-idx:0">SUPER</span></span>
          <span class="sl-word-mask"><span class="sl-word-inner" style="--word-idx:1">LEAGUE</span></span>
        </h1>

        <nav class="sl-title-actions" aria-label="Super League Startoptionen">
          ${hasSavedLeague ? `
            <button type="button" class="liquid-glass-btn is-primary" style="--opt-idx:0" data-action="title-continue-league">
              <div class="sl-btn-copy">
                <span class="sl-cta-main">${isRemoteGuest ? 'ONLINE-KONTO &amp; BEITRITT' : 'LIGA FORTSETZEN'}</span>
                ${continueSub ? `<small class="sl-cta-sub">${continueSub}</small>` : ''}
              </div>
              <span class="sl-btn-badge" aria-hidden="true">${isRemoteGuest ? 'STARTEN' : 'ÖFFNEN'} <b class="sl-btn-arrow">→</b></span>
            </button>

            <div class="sl-liquid-btn-row">
              ${canStartNewLeague ? `
                <button type="button" class="liquid-glass-btn is-secondary" style="--opt-idx:1" data-action="title-new-league">
                  <span class="sl-cta-main">NEUE LIGA STARTEN</span>
                  <span class="sl-btn-arrow-circle" aria-hidden="true">→</span>
                </button>
              ` : ''}

              <button type="button" class="liquid-glass-btn is-secondary ${titleJoinModalOpen ? 'is-active' : ''}" style="--opt-idx:2" data-action="title-join-league">
                <span class="sl-cta-main">LIGA BEITRETEN</span>
                <span class="sl-btn-arrow-circle" aria-hidden="true">→</span>
              </button>
            </div>
          ` : `
            ${canStartNewLeague ? `
              <button type="button" class="liquid-glass-btn is-primary" style="--opt-idx:0" data-action="title-new-league">
                <div class="sl-btn-copy">
                  <span class="sl-cta-main">LIGA ERSTELLEN</span>
                  <small class="sl-cta-sub">Modus wählen · Spieler einladen · Teams &amp; Regeln konfigurieren</small>
                </div>
                <span class="sl-btn-badge" aria-hidden="true">STARTEN <b class="sl-btn-arrow">→</b></span>
              </button>
            ` : ''}

            <button type="button" class="liquid-glass-btn ${canStartNewLeague ? 'is-secondary' : 'is-primary'} ${titleJoinModalOpen ? 'is-active' : ''}" style="--opt-idx:1" data-action="title-join-league">
              <span class="sl-cta-main">LIGA BEITRETEN</span>
              <span class="sl-btn-arrow-circle" aria-hidden="true">→</span>
            </button>
          `}
        </nav>
        ${joinPanelHtml}
      </main>
    </div>
  `;
  cleanEslLogoBackground();
  bindCrystalStarballActions(document);
  const titleBallMount = titleRoot.querySelector('#sl-title-crystal-ball');
  if (titleBallMount) {
    mountCrystalStarball3D(titleBallMount, { variant: 'title' });
    setAllCrystalStarballsButtonOpen(titleJoinModalOpen);
  }
  mountLiquidGlassSignIn(titleRoot, { stateKey: 'webapp-join-lgs' });
  mountDropdownMenus(titleRoot);
}
function activeManager() {
  if (isLockedOnlineMember() && authState.account?.teamId) {
    const owned = state.league?.teams?.find((team) => team.id === authState.account.teamId);
    if (owned) return owned;
  }
  const id = sessionStorage.getItem(`${SESSION_KEY}-manager`);
  return state.league?.teams?.find((team) => team.id === id) ?? state.league?.teams?.find((team) => team.managerType === 'human') ?? null;
}
function setSyncLabel(label) {
  const el = document.querySelector('#sync-status') ?? document.querySelector('.save-state');
  if (!el) return;
  const fullLabel = String(label || 'Lokal gespeichert');
  let shortLabel = 'Sync';
  if (/unterbrochen/i.test(fullLabel)) shortLabel = 'Offline';
  else if (/retry/i.test(fullLabel)) shortLabel = 'Retry';
  else if (/konnte nicht|fehler/i.test(fullLabel)) shortLabel = 'Fehler';
  else if (/nur dieser browser|lokal/i.test(fullLabel)) shortLabel = 'Lokal';
  const labelTarget = el.querySelector('.save-state-label, [data-sync-label]');
  if (labelTarget) {
    labelTarget.textContent = shortLabel;
  } else {
    el.textContent = shortLabel;
  }
  el.dataset.shortLabel = shortLabel;
  el.title = fullLabel;
  el.setAttribute('aria-label', fullLabel);
}
function checkIncomingVibration() {
  const manager = activeManager();
  if (!manager || !state.league) return;
  const calls = state.league.calls ?? [];
  const incoming = calls.find(
    (c) => c.targetTeamId === manager.id && c.status === 'ringing' && !c.isCpuCall && !/^CPU\b/i.test(String(c.callerManagerName || '')),
  );
  const pendingOfferCall = calls.find((c) => {
    if (c.isCpuCall || /^CPU\b/i.test(String(c.callerManagerName || ''))) return false;
    if (![c.callerTeamId, c.targetTeamId].includes(manager.id) || c.status !== 'negotiating') return false;
    const last = c.offers?.at(-1);
    return last && last.status === 'pending' && last.fromTeamId !== manager.id;
  });
  const alertCall = incoming || pendingOfferCall;
  if (!alertCall) return;
  const alertKey = `${alertCall.id}:${alertCall.status}:${alertCall.offers?.length || 0}`;
  if (alertKey !== lastVibratedCallKey) {
    lastVibratedCallKey = alertKey;
    const callerName = incoming ? `${incoming.callerManagerName} (${incoming.callerTeamName})` : 'Neues Transferangebot';
    toast(`Eingehender Anruf: ${callerName}`);
  }
}
function getEffectiveCareerPhase(league = activeLeague()) {
  if (!league || setupBuilderOpen) return null;
  return inferCareerPhase(league, getRealDraftPool());
}
function getEffectiveAllowedViews(league = activeLeague()) {
  if (!league || setupBuilderOpen) {
    return new Set(['setup', 'lobby']);
  }
  return getAllowedViewsForPhase(league, getRealDraftPool());
}
function resolveDefaultViewForPhase(phase) {
  if (!phase) return 'setup';
  if (phase === CAREER_PHASES.LOBBY_JOIN) return isHostClient() ? 'setup' : 'lobby';
  if (phase === CAREER_PHASES.TEAM_SELECT) return 'setup';
  if (phase === CAREER_PHASES.PRESEASON_DRAFT) return 'draft';
  if (phase === CAREER_PHASES.PRESEASON_BIDDING) return 'bidding';
  return 'overview';
}
function syncSidebarPhaseVisibility() {
  const league = activeLeague();
  const allowed = getEffectiveAllowedViews(league);
  document.querySelectorAll('.primary-nav .nav-item[data-view]').forEach((btn) => {
    const viewKey = btn.dataset.view || '';
    const isAllowed = allowed.has(viewKey);
    btn.hidden = !isAllowed;
    btn.disabled = !isAllowed;
    if (isAllowed) {
      btn.removeAttribute('aria-hidden');
    } else {
      btn.setAttribute('aria-hidden', 'true');
    }
    if (viewKey === 'setup') {
      const labelEl = btn.querySelector('.nav-label');
      const countEl = btn.querySelector('.nav-count');
      const phase = getEffectiveCareerPhase(league);
      if (labelEl) {
        labelEl.textContent = phase === CAREER_PHASES.TEAM_SELECT ? 'Teamwahl' : 'Liga-Setup';
      }
      if (countEl) {
        const cfg = normalizeLeagueConfig(league?.config || {});
        countEl.textContent = String(league?.teams?.length || cfg.teamCount || 30);
      }
    }
    if (viewKey === 'tiers') {
      const countEl = btn.querySelector('.nav-count');
      if (countEl) {
        const cfg = normalizeLeagueConfig(league?.config || {});
        countEl.textContent = String(cfg.tierCount || 3);
      }
    }
  });
  document.querySelectorAll('.primary-nav .nav-group').forEach((group) => {
    const items = [...group.querySelectorAll('.nav-item[data-view]')];
    group.hidden = items.length > 0 && items.every((el) => el.hidden);
  });
}
function syncViewWithCareerPhase(previousPhase = '') {
  const nextPhase = getEffectiveCareerPhase();
  if (!nextPhase) return;
  const allowed = getEffectiveAllowedViews();
  if (previousPhase && previousPhase !== nextPhase) {
    if (previousPhase === CAREER_PHASES.LOBBY_JOIN && nextPhase === CAREER_PHASES.TEAM_SELECT && currentView === 'lobby') {
      currentView = 'setup';
      history.replaceState(null, '', '#setup');
      return;
    }
    if (previousPhase === CAREER_PHASES.TEAM_SELECT && (nextPhase === CAREER_PHASES.PRESEASON_BIDDING || nextPhase === CAREER_PHASES.PRESEASON_DRAFT)) {
      currentView = resolveDefaultViewForPhase(nextPhase);
      history.replaceState(null, '', `#${currentView}`);
      return;
    }
    if (nextPhase === CAREER_PHASES.SEASON && !allowed.has(currentView)) {
      currentView = 'overview';
      history.replaceState(null, '', '#overview');
      return;
    }
  }
  if (!allowed.has(currentView)) {
    currentView = resolveDefaultViewForPhase(nextPhase);
    history.replaceState(null, '', `#${currentView}`);
  }
}
async function applySharedState(next) {
  const previous = state;
  const prevPhase = previous?.league ? inferCareerPhase(previous.league, getRealDraftPool()) : '';
  applyingSharedState = true;
  state = next && typeof next === 'object' ? next : { players: [], league: null, log: [] };
  state.players ??= []; state.log ??= [];
  normalizeSuperLeagueBranding();
  writeLocalStorageState(localStorage, KEY, state);
  refreshManagerSelector();
  checkIncomingVibration();
  syncViewWithCareerPhase(prevPhase);
  const stayInLiveDraft = Boolean(
    currentView === 'draft'
    && !titleScreenOpen
    && state.league
    && previous?.league?.id === state.league.id
    && !isDraftComplete(state.league, getRealDraftPool()),
  );
  if (stayInLiveDraft) {
    refreshDraftWithoutFlicker();
  } else {
    render();
  }
  checkSynchronizedDraftWalkout();
  announceNewTransfer(previous, state);
  applyingSharedState = false;
}
function refreshManagerSelector() {
  const select = document.querySelector('#active-manager');
  const league = state.league;
  if (!select || !league) { if (select) select.hidden = true; return; }
  const current = activeManager();
  if (isLockedOnlineMember() && current) {
    select.innerHTML = `<option value="${escapeHtml(current.id)}" selected>@${escapeHtml(authState.account.username)} · ${escapeHtml(current.name)}</option>`;
    select.disabled = true;
    select.hidden = false;
    return;
  }
  select.disabled = false;
  select.innerHTML = league.teams.map((team) => `<option value="${escapeHtml(team.id)}" ${team.id === current?.id ? 'selected' : ''}>${escapeHtml(team.managerName || team.name)} · ${escapeHtml(team.name)}${team.managerType === 'cpu' ? ' (Testslot)' : ''}</option>`).join('');
  select.hidden = false;
}
async function initializeSharedState() {
  const initialAuthPromise = fetchAuthMe({ autoOpenForRemote: false });
  try {
    const [response] = await Promise.all([
      authFetch('/api/state'),
      initialAuthPromise,
    ]);
    const remote = await response.json();
    if (!remote.state && (state.league || state.players.length || state.log.length)) {
      const created = await authFetch('/api/state', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ expectedRevision: remote.revision, state: compactStateForServer(state) }),
      });
      const result = await created.json();
      sharedRevision = result.revision ?? remote.revision;
    } else if (remote.state) { state = remote.state; sharedRevision = remote.revision; normalizeSuperLeagueBranding(); }
    sharedReady = true;
    writeLocalStorageState(localStorage, KEY, state);
    if (pendingServerSave) save();
    await fetchAuthMe({ autoOpenForRemote: true });
    refreshManagerSelector();
    checkIncomingVibration();
    render();
    await loadDefaultPlayerPool();
    refreshManagerSelector();
    render();
    checkSynchronizedDraftWalkout();
    await heartbeatPresence();
    fetchOnlineNetworkInfo({ silent: true });
    setSyncLabel('Mit diesem PC synchronisiert');
    syncTimer = setInterval(pollSharedState, 1800);
    syncDraftPollTimer();
    presenceTimer = setInterval(heartbeatPresence, 5000);
  } catch {
    await initialAuthPromise.catch(() => {});
    await loadDefaultPlayerPool();
    setSyncLabel('Nur dieser Browser');
  }
}
function ensureGeneratedTalentsInPool(count = 16) {
  const existingTalents = (state.players ?? []).filter((p) => p.isGeneratedTalent);
  if (existingTalents.length >= 6) return 0;
  const usedIds = new Set((state.players ?? []).map((p) => p.id));
  const talents = generateRandomTalents(count, {
    seed: `${state.league?.name || 'career'}-${state.league?.season || '2026'}-init`,
    existingIds: usedIds,
  });
  state.players = [...(state.players ?? []), ...talents];
  return talents.length;
}
async function loadDefaultPlayerPool() {
  const normalizedRatings = capUnqualifiedOverallRatings(state);
  if (normalizedRatings.changedCount) {
    state = normalizedRatings.state;
    logAction('Unberechtigte 99-OVR-Werte bereinigt', `${normalizedRatings.changedCount} Spielerbewertungen auf maximal 98 zurückgesetzt`);
    save();
    await saveQueue;
  }
  const existing = Array.isArray(state.players) ? state.players : [];
  if (String(state.playerPoolSource || '').toLowerCase().includes('custom')) return;
  try {
    const response = await fetch('/data/fc27-top-players.csv');
    if (!response.ok) throw new Error('FC-27-Spielerdatenbank konnte nicht geladen werden.');
    const players = parseRosterCsv(await response.text());
    if (!players.length) throw new Error('FC-27-Spielerdatenbank enthält keine Spieler.');

    const legacyCount = existing.filter((player) => player.ratingSource === 'FMB ABI').length;
    if (legacyCount) {
      const legacyResponse = await fetch('/data/fm26-top-players.csv');
      const legacyPlayers = legacyResponse.ok ? parseRosterCsv(await legacyResponse.text()) : [];
      const migration = reconcileLegacyRatingsToFc27(state, players, legacyPlayers);
      state = migration.state;
      ensureGeneratedTalentsInPool(16);
      logAction(
        'Spielerbewertungen auf FC 27 umgestellt',
        `${migration.fc27Matched} Spieler mit EA-OVR abgeglichen · ${migration.legacyFallbacks} ältere Datensätze auf den gespeicherten Ausgangswert zurückgesetzt`,
      );
      save();
      await saveQueue;
      render();
      return;
    }

    const hasFc27Pool = existing.some((player) => /fc\s?27/i.test(String(player.ratingSource || '')));
    const realDraftPlayers = existing.filter((player) => (
      !player.isGeneratedTalent
      && !player.isLowerTierPlayer
      && !/tier\s?[23]\s+squad/i.test(String(player.ratingSource || ''))
    ));
    if (hasFc27Pool || realDraftPlayers.length >= MAX_DRAFT_POOL) {
      ensureGeneratedTalentsInPool(16);
      return;
    }
    if (realDraftPlayers.length > 0) {
      state.playerPoolSource = 'custom';
      return;
    }

    const nonDraftPlayers = existing.filter((player) => player.isGeneratedTalent || player.isLowerTierPlayer || /tier\s?[23]\s+squad/i.test(String(player.ratingSource || '')));
    state.players = [...nonDraftPlayers, ...players];
    state.playerPoolSource = 'EA SPORTS FC 27 ratings';
    ensureGeneratedTalentsInPool(16);
    logAction('FC-27-Spielerpool geladen', `${players.length} Spieler mit offiziellen EA-Basisratings hinzugefügt`);
    save();
    await saveQueue;
    render();
  } catch { setSyncLabel('FC-27-Spielerpool konnte nicht geladen werden'); }
}
async function heartbeatPresence() {
  const manager = activeManager();
  if (!manager || !sharedReady) return;
  try {
    await authFetch('/api/presence', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId, managerId: manager.id }) });
    const response = await authFetch('/api/presence');
    const nextOnline = (await response.json()).managerIds ?? [];
    if (nextOnline.slice().sort().join('|') !== onlineManagerIds.slice().sort().join('|')) {
      onlineManagerIds = nextOnline;
      if (currentView === 'lobby') render();
    }
  } catch { /* polling updates the connection label */ }
}
function syncDraftPollTimer() {
  const shouldFastPoll = Boolean(
    sharedReady
    && currentView === 'draft'
    && !titleScreenOpen
    && state.league
    && !isDraftComplete(state.league, getRealDraftPool()),
  );
  if (shouldFastPoll) {
    if (!draftSyncTimer) {
      draftSyncTimer = setInterval(pollSharedState, DRAFT_SYNC_POLL_MS);
    }
  } else if (draftSyncTimer) {
    clearInterval(draftSyncTimer);
    draftSyncTimer = null;
  }
}
async function pollSharedState() {
  if (pollSharedStateInFlight) return;
  pollSharedStateInFlight = true;
  try {
    if (activeDraftWalkout || walkoutMountInFlight) return;
    if (pendingServerSave && sharedReady && !applyingSharedState) {
      save();
      return;
    }
    const response = await authFetch('/api/state');
    const payload = await response.json();
    if (activeDraftWalkout || walkoutMountInFlight || pendingServerSave) return;
    const activeEl = document.activeElement;
    const isEditingField = Boolean(
      activeEl
      && activeEl.matches('input,textarea,select,canvas')
      && activeEl.id !== 'active-manager',
    );
    const incomingWalkout = payload.state?.league?.draft?.activeWalkout;
    const incomingAgeMs = incomingWalkout?.startedAt ? (Date.now() - Number(incomingWalkout.startedAt)) : Infinity;
    const hasUnseenLiveWalkout = Boolean(
      incomingWalkout?.id
      && !playedWalkoutIds.has(incomingWalkout.id)
      && incomingAgeMs < DRAFT_WALKOUT_SYNC_WINDOW_MS
      && incomingAgeMs > -30000,
    );
    if (payload.revision > sharedRevision && (!isEditingField || hasUnseenLiveWalkout)) {
      sharedRevision = payload.revision;
      await applySharedState(payload.state);
      await heartbeatPresence();
    }
  } catch { setSyncLabel('Verbindung unterbrochen'); }
  finally {
    pollSharedStateInFlight = false;
  }
}
function formatAutosaveClock(iso = '') {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}
function flushPendingSave({ keepalive = false } = {}) {
  writeLocalStorageState(localStorage, KEY, state);
  if (!pendingServerSave || !sharedReady || applyingSharedState) return;
  const serverSnapshot = compactStateForServer(state);
  try {
    authFetch('/api/state', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expectedRevision: sharedRevision, state: serverSnapshot }),
      keepalive,
    });
  } catch { /* localStorage backup is already written */ }
}
function save() {
  writeLocalStorageState(localStorage, KEY, state);
  if (applyingSharedState) return;
  if (!sharedReady) {
    pendingServerSave = true;
    return;
  }
  pendingServerSave = true;
  const serverSnapshot = compactStateForServer(state);
  saveQueue = saveQueue.then(async () => {
    const response = await authFetch('/api/state', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expectedRevision: sharedRevision, state: serverSnapshot }),
    });
    const payload = await response.json();
    if (response.status === 409) {
      pendingServerSave = false;
      sharedRevision = payload.revision;
      await applySharedState(payload.state);
      toast('Super League wurde im anderen Browser geändert. Der aktuelle gemeinsame Stand wurde geladen.');
      return;
    }
    if (!response.ok) throw new Error(payload.error || 'Gemeinsamer Spielstand konnte nicht gespeichert werden.');
    sharedRevision = payload.revision;
    pendingServerSave = false;
    const savedClock = formatAutosaveClock(payload.resultsAutosavedAt);
    const hasResults = Number(payload.resultsCount) > 0;
    setSyncLabel(hasResults
      ? `Ergebnisse auto-gespeichert${savedClock ? ` · ${savedClock}` : ''}`
      : `Auto-gespeichert${savedClock ? ` · ${savedClock}` : ''}`);
  }).catch(() => {
    pendingServerSave = true;
    setSyncLabel('Lokal gesichert · Server-Retry läuft');
  });
}
function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}
function toast(message) {
  const el = document.querySelector('#toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3100);
}
function logAction(action, detail) {
  state.log.unshift({ action, detail, at: new Date().toISOString(), actor: activeManager()?.managerName || state.league?.adminName || 'Admin' });
  state.log = state.log.slice(0, 200);
}
function setView(view) {
  const requested = DASHBOARD_VIEWS[view] ? view : 'overview';
  const phase = getEffectiveCareerPhase();
  const allowed = getEffectiveAllowedViews();
  let nextView = requested;

  if (!allowed.has(nextView)) {
    const fallback = resolveDefaultViewForPhase(phase);
    if (nextView === 'draft' && phase === CAREER_PHASES.SEASON) {
      toast('Der Snake Draft ist bereits abgeschlossen — der Draft-Tab ist gesperrt.');
    } else if (!state.league || setupBuilderOpen) {
      toast('Erstelle zuerst eure Karriere im Liga-Setup.');
    } else {
      toast(`"${DASHBOARD_VIEWS[nextView] || nextView}" ist in der aktuellen Karrierephase (${phase}) nicht verfügbar.`);
    }
    nextView = fallback;
  }

  if (nextView !== 'calendar' && isSimulatingCalendarLive) {
    stopLiveCalendarSimulation();
  }
  adminSyncMenuOpen = false;
  currentView = nextView;
  history.replaceState(null, '', `#${currentView}`);
  if (currentView === 'setup' || currentView === 'lobby') {
    fetchOnlineNetworkInfo({ silent: true });
  }
  render();
  if (currentView === 'draft') {
    checkSynchronizedDraftWalkout();
  }
}
function activeLeague() { return state.league; }
function getRealDraftPool() {
  const real = (state.players ?? []).filter((p) => (
    !p.isGeneratedTalent
    && !p.isLowerTierPlayer
    && !/tier\s?[23]\s+squad/i.test(String(p.ratingSource || ''))
  ));
  return real.length ? real : (state.players ?? []);
}
function draftTeamAt(index) {
  const order = state.league?.draft?.order ?? [];
  if (!order.length) return null;
  const round = Math.floor(index / order.length);
  const offset = index % order.length;
  return order[round % 2 === 0 ? offset : order.length - 1 - offset];
}
function nextPick() {
  const league = activeLeague();
  if (!league) return null;
  const realPool = getRealDraftPool();
  const targetPicks = getDraftTargetPicks(league.teams?.length || 30, realPool.length);
  if (league.draft.picks.length >= targetPicks) return null;
  const teamId = draftTeamAt(league.draft.picks.length);
  return league.teams.find((team) => team.id === teamId) ?? null;
}
function initials(name = '') {
  return String(name).replace(/[^A-Za-zÄÖÜäöüß0-9\s]/g, ' ').trim().split(/\s+/).map((part) => part[0] ?? '').slice(0, 2).join('').toUpperCase() || 'FC';
}
function pageHeader(kicker, title, subtitle, action = '') {
  return `<div class="page-heading"><div><div class="eyebrow">${kicker}</div><h1>${title}</h1><p>${subtitle}</p></div>${action}</div>`;
}
function renderHeroTrophyShowcase(championName = '') {
  return `
    <div class="hero-trophy-stage is-crystal-showcase" aria-label="Interaktiver 3D Super League Kristallball">
      ${renderCrystalStarballStage({
        mountId: 'sl-overview-crystal-ball',
        variant: 'hero',
        caption: `SUPER LEAGUE 3D KRISTALLBALL · ${escapeHtml(championName || '360° FREI SPINNBAR')}`,
      })}
    </div>
  `;
}

function renderOverview() {
  const league = activeLeague();
  if (!league) return `<section class="welcome-card hub-ov-welcome"><div class="welcome-copy"><div class="eyebrow">EUROPEAN SUPER LEAGUE</div><h1>SUPER LEAGUE.<br>EUER SPIELFELD.</h1><p>Wählt eure 30 Vereine, draftet eure Kader im Snake Draft und startet direkt in die Saison.</p><div class="hub-ov-welcome-actions"><button class="button primary" data-action="go-setup">Liga-Setup starten</button><button class="button light" data-view="transfers">TransferHub</button><button class="button light" data-view="news">NewsHub</button></div></div>${renderHeroTrophyShowcase('30 Teams · 1 Champion')}</section>`;

  const realPool = getRealDraftPool();
  const targetPicks = getDraftTargetPicks(league.teams.length, realPool.length);
  const draftDone = isDraftComplete(league, realPool);
  const draftPct = targetPicks ? Math.min(100, Math.round((league.draft.picks.length / targetPicks) * 100)) : 0;
  const manager = activeManager();
  const managerTeam = league.teams.find((t) => t.id === manager?.id) || league.teams[0];
  const isHost = canAdminSimulate(league, manager?.id);
  const isSyncAdmin = isLeagueAdmin(league, manager?.id || '');
  const isMultiManagerLeague = getHumanManagerTeams(league).length > 1;
  const activeSyncDate = league.gameSession?.currentDate || league.currentDate || '2026-08-01';
  const nextH2H = isMultiManagerLeague ? findNextHumanVsHumanMatchday(league) : null;
  const h2hAlreadyToday = Boolean(nextH2H && nextH2H.date === activeSyncDate);
  const canSkipToH2H = Boolean(nextH2H && nextH2H.date > activeSyncDate && !league.gameSession?.isSimulating && !syncActionInFlight);
  const h2hFirstFixture = nextH2H?.fixtures?.[0] || null;
  const h2hExtraCount = nextH2H?.fixtures?.length > 1 ? nextH2H.fixtures.length - 1 : 0;
  const h2hMatchupText = h2hFirstFixture
    ? `${h2hFirstFixture.homeName} vs. ${h2hFirstFixture.awayName}${h2hExtraCount > 0 ? ` (+${h2hExtraCount})` : ''}`
    : '';
  const h2hDateDe = nextH2H ? formatGermanDate(nextH2H.date) : '';
  const h2hSubtitle = nextH2H ? `${h2hMatchupText} \u00B7 ${h2hDateDe}` : '';
  const h2hSkipTitle = !nextH2H
    ? 'Kein offener Spieltag zwischen echten Spielern mehr in dieser Saison.'
    : h2hAlreadyToday
      ? `Heute ist bereits ein 1v1-Spieltag: ${h2hSubtitle}`
      : `Simuliert alle CPU-Tage bis zum nächsten 1v1-Spieltag (${h2hSubtitle})`;

  if (!draftDone) {
    const isHostUser = !isLockedOnlineMember() && canManagerAutoDraft(activeManager(), league.adminName);
    return `${pageHeader('EUROPEAN SUPER LEAGUE', 'Snake Draft aktiv', `${league.draft.picks.length} von ${targetPicks} Spielern gewählt (${draftPct}%).`, `<div class="hub-ov-header-actions"><button class="button primary" data-view="draft">Zum Snake Draft</button>${isHostUser ? '<button class="button light" data-action="auto-draft-all">Auto-Draft</button><button class="button light" data-action="reset-local">Zurücksetzen</button>' : ''}</div>`)}
      <section class="welcome-card hub-ov-welcome">
        <div class="welcome-copy">
          <div class="eyebrow">${escapeHtml(league.season)} · DRAFT PHASE</div>
          <h1>${escapeHtml(league.name)}</h1>
          <p>Schließe den Snake Draft ab (${league.draft.picks.length} / ${targetPicks} Picks), um den Spielbetrieb freizuschalten.</p>
          <div class="hub-ov-welcome-actions">
            <button class="button primary" data-view="draft">Zum Snake Draft</button>
            ${canManagerAutoDraft(activeManager(), league.adminName) ? '<button class="button light" data-action="auto-draft-all">Auto-Draft</button>' : ''}
            <button class="button light" data-action="open-negotiations-room">Verhandlungen</button>
          </div>
        </div>
        ${renderHeroTrophyShowcase('30 Teams · Snake Draft')}
      </section>`;
  }

  // --- DATA FOR OVERVIEW PIPELINE & MODULES ---
  const allNews = buildNewsFeed(league);
  const topNews = allNews.slice(0, 5);
  const teamRoster = getTeamRoster(league, managerTeam.id, state.players);
  const shirtNumbers = resolveTeamShirtNumbers(league, managerTeam.id, teamRoster);
  const squad = getTeamSquad(league, managerTeam.id);
  const startersCount = Object.values(squad.starters).filter(Boolean).length;
  const teamStrength = calculateTeamPesStrength(managerTeam.id, league, state.players);
  const strengthVal = Math.max(0, Math.min(99, Number(teamStrength.overall || teamStrength.ovr || 80) || 80));
  const rosterById = new Map(teamRoster.map((p) => [p.id, p]));
  const schedule = league.schedule ?? [];
  const currentDateIso = league.currentDate || '2026-08-01';
  const teamsById = new Map(league.teams.map((t) => [t.id, t]));
  const upcomingFixtures = schedule
    .filter((f) => f.date >= currentDateIso && f.status !== 'completed')
    .slice(0, 6);
  const standings = rankTeamsFromResults(league.teams, league.matchHistory ?? []);
  const myStanding = standings.find((row) => row.teamId === managerTeam.id) || null;
  const openDealsCount = (league.pendingDeals ?? []).filter((d) => d.status === 'open').length;
  const formattedBudget = Number(managerTeam.budget ?? 150).toLocaleString('de-DE');

  // --- MODULE 1: NEWS & SOCIAL TICKER ---
  const newsItemsHtml = topNews.length ? topNews.map((post) => {
    const isSlander = post.category === 'hatercentral' || post.type === 'defeat-slander';
    const safeAvatar = String(post.authorAvatar || post.authorName || 'CI')
      .replace(/[^A-Za-zÄÖÜäöüß0-9]/g, '')
      .slice(0, 2)
      .toUpperCase() || 'CI';
    return `
      <article class="hub-ov-news-row widget-news-item ${isSlander ? 'is-slander' : ''}" data-view="news">
        <div class="hub-ov-news-head widget-news-head">
          <span class="hub-ov-avatar widget-news-avatar">${escapeHtml(safeAvatar)}</span>
          <div class="hub-ov-news-author widget-news-author">
            <strong>${escapeHtml(post.authorName || 'Career Insider')}</strong>
            <small>${escapeHtml(post.authorHandle || '@career_insider')}</small>
          </div>
          <span class="hub-ov-badge widget-news-badge ${isSlander ? 'is-rose is-flame' : 'is-steel'}">${escapeHtml(post.badge || 'LIGA')}</span>
        </div>
        <p class="hub-ov-news-text widget-news-text">${escapeHtml(post.text)}</p>
        <div class="hub-ov-news-foot widget-news-footer">
          <span class="widget-news-comments">${(post.comments?.length || 0)} Reaktionen</span>
          <button type="button" class="hub-ov-link-btn widget-mini-link" data-view="news">Im NewsHub</button>
        </div>
      </article>
    `;
  }).join('') : '<div class="hub-ov-empty widget-empty">Noch keine Liga-Meldungen vorhanden.</div>';

  const newsWidgetHtml = `
    <section class="hub-ov-panel widget-card is-news" aria-label="Widget: NewsHub">
      <header class="hub-ov-panel-head widget-card-header">
        <div class="hub-ov-panel-title widget-card-title">
          <span class="hub-ov-kicker">${icon('news', { size: 13 })} LIVE TICKER</span>
          <h3>News &amp; Social Slander</h3>
          <span class="hub-ov-count-chip">${allNews.length}</span>
        </div>
        <button type="button" class="hub-ov-ghost-btn widget-header-btn" data-view="news">NewsHub</button>
      </header>
      <div class="hub-ov-panel-body widget-card-body widget-scrollable">
        <div class="hub-ov-list">
          ${newsItemsHtml}
        </div>
      </div>
    </section>
  `;

  // --- MODULE 2: AUFSTELLUNG DES TEAMS (4-3-3 Pitch) ---
  const pitchSlotsHtml = SQUAD_SLOTS.map((slot) => {
    const pId = squad.starters[slot.id];
    const p = pId ? rosterById.get(pId) : null;
    const shirt = p ? (shirtNumbers[p.id] || p.shirtNumber || '') : '';
    const label = p ? escapeHtml(String(p.name).split(' ').slice(-1)[0]) : 'Offen';
    const stat = p ? (state.league?.playerStats?.[p.id] || {}) : {};
    const gaGoals = Number(stat.goals ?? 0);
    const gaAssists = Number(stat.assists ?? 0);
    const gaText = `${gaGoals}/${gaAssists}`;
    return `
      <div class="widget-pitch-slot ${p ? 'is-filled' : 'is-empty'}" style="--slot-x:${slot.x}%;--slot-y:${slot.y}%;">
        ${p ? `
          <button type="button" class="pitch-magnet" data-action="open-pes-player" data-player-id="${escapeHtml(p.id)}" title="${escapeHtml(p.name)} (${escapeHtml(slot.label)})" aria-label="${escapeHtml(p.name)}, ${escapeHtml(slot.label)}, OVR ${p.rating || 80}, Tore/Assists ${gaText}">
            <span class="pitch-magnet-glass" aria-hidden="true"></span>
            <span class="pitch-magnet-num">${escapeHtml(shirt || '')}</span>
            <span class="pitch-magnet-tag" role="tooltip"><b>${escapeHtml(String(p.name).split(' ').slice(-1)[0])}</b><i>${escapeHtml(slot.id)} · OVR ${p.rating || 80} · G/A ${gaText}</i></span>
          </button>
          <span class="pitch-name">${label}</span>
        ` : `
          <span class="pitch-magnet is-empty" title="${escapeHtml(slot.label)}: Frei"></span>
          <span class="pitch-name is-offen">${escapeHtml(slot.id)}</span>
        `}
      </div>
    `;
  }).join('');

  const squadWidgetHtml = `
    <section class="hub-ov-panel widget-card is-squad" aria-label="Widget: Aufstellung des Teams">
      <header class="hub-ov-panel-head widget-card-header">
        <div class="hub-ov-panel-title widget-card-title">
          <span class="hub-ov-kicker is-gold">${icon('squad', { size: 13 })} STARTELF · 4-3-3</span>
          <h3>Aufstellung · ${escapeHtml(managerTeam.name)}</h3>
        </div>
        <div class="hub-ov-panel-actions widget-header-meta">
          <span class="hub-ov-rating-chip widget-strength-pill" title="FIFA 16 Teamstärke: ${strengthVal}">OVR <b>${strengthVal}</b></span>
          <button type="button" class="hub-ov-ghost-btn widget-header-btn" data-view="squad">Squad Hub</button>
        </div>
      </header>
      <div class="hub-ov-panel-body widget-card-body widget-pitch-container">
        <div class="widget-pitch-field hub-ov-pitch-field">
          <div class="pitch-line pitch-halfway"></div>
          <div class="pitch-circle"></div>
          <div class="pitch-box pitch-box-top"></div>
          <div class="pitch-box pitch-box-bottom"></div>
          ${pitchSlotsHtml}
        </div>
        <div class="hub-ov-pitch-foot widget-pitch-footer">
          <span class="hub-ov-pitch-stat"><b>${startersCount}/11</b> Startplätze</span>
          <span class="widget-sub-meta">${teamRoster.length} Spieler · ${escapeHtml(managerTeam.managerName || 'Manager')}</span>
          <button type="button" class="hub-ov-link-btn widget-mini-link" data-view="squad">Taktik bearbeiten</button>
        </div>
      </div>
    </section>
  `;

  // --- MODULE 3: NÄCHSTE SPIELE (Fixtures Stream) ---
  const fixtureItemsHtml = upcomingFixtures.length ? upcomingFixtures.map((f) => {
    const homeTeam = teamsById.get(f.homeId);
    const awayTeam = teamsById.get(f.awayId);
    const isUserMatch = homeTeam?.id === managerTeam.id || awayTeam?.id === managerTeam.id;
    const isHumanMatch = homeTeam?.managerType === 'human' && awayTeam?.managerType === 'human';
    const isToday = f.date === currentDateIso;
    return `
      <div class="hub-ov-fixture-row widget-fixture-row ${isUserMatch ? 'is-user-match' : ''} ${isHumanMatch ? 'is-human-duel' : ''}">
        <div class="hub-ov-fixture-meta widget-fixture-meta">
          <span class="hub-ov-round-chip widget-fixture-round">ST ${f.round}</span>
          <span class="hub-ov-fixture-date widget-fixture-date ${isToday ? 'is-today' : ''}">${isToday ? 'HEUTE' : escapeHtml(f.date)}</span>
        </div>
        <div class="hub-ov-fixture-teams widget-fixture-teams">
          <span class="widget-fixture-team ${homeTeam?.id === managerTeam.id ? 'is-highlight' : ''}">${homeTeam ? renderClubCrest(homeTeam, { league, size: 18 }) : ''} <span>${escapeHtml(homeTeam?.name || f.homeId)}</span></span>
          <span class="widget-fixture-vs">vs</span>
          <span class="widget-fixture-team ${awayTeam?.id === managerTeam.id ? 'is-highlight' : ''}">${awayTeam ? renderClubCrest(awayTeam, { league, size: 18 }) : ''} <span>${escapeHtml(awayTeam?.name || f.awayId)}</span></span>
        </div>
        <div class="hub-ov-fixture-actions widget-fixture-actions">
          ${isHumanMatch ? `
            <button type="button" class="hub-ov-badge is-gold widget-action-btn is-play" data-view="calendar" title="Im Kalender öffnen">1v1 · KALENDER</button>
          ` : `
            <span class="hub-ov-badge is-steel widget-sim-badge">CPU</span>
          `}
        </div>
      </div>
    `;
  }).join('') : '<div class="hub-ov-empty widget-empty">Alle regulären Saisonspiele abgeschlossen!</div>';

  const fixturesWidgetHtml = `
    <section class="hub-ov-panel widget-card is-fixtures" aria-label="Widget: Nächste Spiele">
      <header class="hub-ov-panel-head widget-card-header">
        <div class="hub-ov-panel-title widget-card-title">
          <span class="hub-ov-kicker is-steel">${icon('calendar', { size: 13 })} SPIELPLAN</span>
          <h3>Nächste Spiele</h3>
          <span class="hub-ov-count-chip">${upcomingFixtures.length}</span>
        </div>
        <div class="hub-ov-panel-actions widget-header-actions">
          ${isHost && !isMultiManagerLeague ? '<button type="button" class="hub-ov-action-chip widget-header-action-btn" data-action="step-matchday" title="Simuliert zum nächsten Spieltag">Nächster Spieltag</button>' : ''}
          ${isSyncAdmin && isMultiManagerLeague ? `<button type="button" class="hub-ov-action-chip widget-header-action-btn is-h2h-skip" data-action="admin-force-next-human-matchday" title="${escapeHtml(h2hSkipTitle)}"${canSkipToH2H ? '' : ' disabled'}>${h2hAlreadyToday ? 'Heute 1v1-Spieltag' : 'Zum 1v1-Spieltag'}</button>` : ''}
          <button type="button" class="hub-ov-ghost-btn widget-header-btn" data-view="calendar">Kalender</button>
        </div>
      </header>
      <div class="hub-ov-panel-body widget-card-body widget-scrollable">
        <div class="hub-ov-list widget-fixtures-list">
          ${fixtureItemsHtml}
        </div>
      </div>
    </section>
  `;

  const matchdayWidgetHtml = renderMatchdayCard(league, managerTeam.id);

  // --- MODULE 4: LIGATABELLE (Condensed Standings) ---
  const condensedStandings = standings.slice(0, 24);
  const standingsRowsHtml = condensedStandings.map((row) => {
    const isMyTeam = row.teamId === managerTeam.id;
    const isKnockoutZone = row.rank <= 8;
    const isPlayoffZone = row.rank > 8 && row.rank <= 24;
    const diff = row.goalsFor - row.goalsAgainst;
    const diffLabel = diff > 0 ? `+${diff}` : `${diff}`;
    return `
      <tr class="hub-ov-table-row widget-table-row ${isMyTeam ? 'is-active-team' : ''} ${isKnockoutZone ? 'is-knockout-zone' : isPlayoffZone ? 'is-playoff-zone' : ''}">
        <td class="col-rank"><b>${row.rank}</b></td>
        <td class="col-team">
          <button type="button" class="table-team-link widget-table-team-name" data-action="open-club-page" data-team-id="${escapeHtml(row.teamId)}" title="${escapeHtml(row.teamName)} Vereinspage öffnen">${renderClubCrest({ id: row.teamId, name: row.teamName }, { league, size: 18 })} <span>${escapeHtml(row.teamName)}</span></button>
          ${isMyTeam ? '<span class="hub-ov-my-pill widget-my-pill">DEIN TEAM</span>' : ''}
        </td>
        <td class="col-played">${row.played}</td>
        <td class="col-diff">${diffLabel}</td>
        <td class="col-points"><strong>${row.points}</strong></td>
      </tr>
    `;
  }).join('');

  const tableWidgetHtml = `
    <section class="hub-ov-panel widget-card is-table" aria-label="Widget: Ligatabelle">
      <header class="hub-ov-panel-head widget-card-header">
        <div class="hub-ov-panel-title widget-card-title">
          <span class="hub-ov-kicker is-emerald">${icon('table', { size: 13 })} TABELLE</span>
          <h3>Ligatabelle · Top 24</h3>
        </div>
        <button type="button" class="hub-ov-ghost-btn widget-header-btn" data-view="table">Volle Tabelle (30)</button>
      </header>
      <div class="hub-ov-panel-body widget-card-body widget-scrollable">
        <div class="hub-ov-table-legend widget-table-legend">
          <span class="leg-item is-knockout"><i class="hub-ov-zone-dot is-emerald" aria-hidden="true"></i> Plätze 1–8: Achtelfinale</span>
          <span class="leg-item is-playoff"><i class="hub-ov-zone-dot is-steel" aria-hidden="true"></i> Plätze 9–24: Play-offs</span>
        </div>
        <table class="hub-ov-mini-table widget-mini-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Verein</th>
              <th>Sp</th>
              <th>TD</th>
              <th>Pkt</th>
            </tr>
          </thead>
          <tbody>
            ${standingsRowsHtml}
          </tbody>
        </table>
      </div>
    </section>
  `;

  const compactMatchdayHtml = matchdayWidgetHtml.replace(
    '<section class="widget-card is-matchday',
    '<section style="min-height:0;" class="widget-card is-matchday hub-ov-matchday-inner',
  );
  const cohesionStripHtml = renderTeamMoraleCohesionBadge(league, managerTeam.id);

  return `
    <section class="hub-ov-page" aria-label="Dashboard Übersicht">
      <header class="hub-ov-header">
        <div class="hub-ov-header-left">
          <div class="hub-ov-crest">${renderClubCrest(managerTeam, { league, size: 36 })}</div>
          <div class="hub-ov-title-group">
            <div class="hub-ov-title-row">
              <h1>${escapeHtml(managerTeam.name)}</h1>
              <span class="hub-ov-context-pill">${escapeHtml(league.season || '2026/27')} · ${escapeHtml(currentDateIso)}</span>
            </div>
            <p class="hub-ov-subtitle">European Super League · ${escapeHtml(managerTeam.managerName || 'Manager')}</p>
          </div>
        </div>
        <div class="hub-ov-header-right">
          <div class="hub-ov-header-actions">
            <button class="button primary small" data-view="calendar">MATCHDAY</button>
            ${isHost && !isMultiManagerLeague ? '<button class="button light small" data-action="step-matchday">Nächster Spieltag</button>' : ''}
            ${isSyncAdmin && isMultiManagerLeague ? `<button type="button" class="button light small mp-overview-h2h-btn" data-action="admin-force-next-human-matchday" title="${escapeHtml(h2hSkipTitle)}"${canSkipToH2H ? '' : ' disabled'}>${icon('matches', { size: 13 })} <span>${h2hAlreadyToday ? 'Heute 1v1-Spieltag' : 'Bis zum nächsten 1v1-Spieltag'}${h2hSubtitle ? ` \u00B7 ${escapeHtml(h2hSubtitle)}` : ''}</span></button>` : ''}
            <button class="button light small" data-view="news">NewsHub <span class="hub-ov-btn-count">${allNews.length}</span></button>
            <button class="button light small" data-action="open-negotiations-room">Verhandlungen</button>
          </div>
        </div>
      </header>

      <div class="hub-ov-kpi-strip" role="region" aria-label="Vereins-Kennzahlen">
        <button type="button" class="hub-ov-kpi-cell" data-view="table">
          <span class="hub-ov-kpi-label">Tabellenplatz</span>
          <strong class="hub-ov-kpi-num">${myStanding ? `#${myStanding.rank}` : '—'}</strong>
          <span class="hub-ov-kpi-meta">${myStanding ? `${myStanding.points} Pkt · ${myStanding.played} Sp` : 'Saisonstart'}</span>
        </button>
        <button type="button" class="hub-ov-kpi-cell" data-view="squad">
          <span class="hub-ov-kpi-label">Teamstärke</span>
          <strong class="hub-ov-kpi-num">${strengthVal}</strong>
          <span class="hub-ov-kpi-meta">${startersCount}/11 Startelf · ${teamRoster.length} Kader</span>
        </button>
        <button type="button" class="hub-ov-kpi-cell" data-view="finances">
          <span class="hub-ov-kpi-label">Transferbudget</span>
          <strong class="hub-ov-kpi-num">${formattedBudget} <small>Mio. €</small></strong>
          <span class="hub-ov-kpi-meta">${openDealsCount} offene Deals</span>
        </button>
        <button type="button" class="hub-ov-kpi-cell" data-view="news">
          <span class="hub-ov-kpi-label">Liga-Puls</span>
          <strong class="hub-ov-kpi-num">${allNews.length}</strong>
          <span class="hub-ov-kpi-meta">Aktuelle Meldungen</span>
        </button>
      </div>

      ${cohesionStripHtml ? `<div class="hub-ov-cohesion-wrap">${cohesionStripHtml}</div>` : ''}

      ${renderPesHeadlineCarousel({
        league,
        players: state.players,
        activeManagerTeamId: managerTeam.id,
        activeIndex: pesHeadlineIndex,
        surface: 'dashboard',
      })}

      <div class="hub-ov-matchday-strip">
        ${compactMatchdayHtml}
      </div>

      <div class="hub-ov-grid dashboard-widgets-grid">
        ${squadWidgetHtml}
        ${tableWidgetHtml}
        ${fixturesWidgetHtml}
        ${newsWidgetHtml}
      </div>
    </section>
  `;
}

function getDefaultClubColors(teamId, team = null) {
  const mapped = CLUB_CREST_MAP[teamId] || null;
  return {
    primary: (team?.primaryColor && /^#[0-9a-fA-F]{6}$/.test(team.primaryColor) ? team.primaryColor : mapped?.primary) || '#2563EB',
    secondary: (team?.secondaryColor && /^#[0-9a-fA-F]{6}$/.test(team.secondaryColor) ? team.secondaryColor : mapped?.secondary) || '#0B1733',
    code: team?.shortName || team?.code || mapped?.code || initials(team?.name || 'FC'),
  };
}

async function fetchOnlineNetworkInfo({ silent = true, forceRender = false } = {}) {
  if (onlineNetworkLoading) return onlineNetworkInfo;
  onlineNetworkLoading = true;
  try {
    const res = await authFetch('/api/network-info', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data && data.ok) {
      const prevSig = JSON.stringify(onlineNetworkInfo || {});
      onlineNetworkInfo = data;
      if (data.roomCode && !state.league) {
        setupRoomCode = setupRoomCode || data.roomCode;
      }
      if ((forceRender || JSON.stringify(data) !== prevSig) && currentView === 'setup') {
        render();
      }
    }
    return onlineNetworkInfo;
  } catch (err) {
    if (!silent) toast(`Netzwerk-Info nicht verfügbar: ${err?.message || 'Offline'}`);
    return onlineNetworkInfo;
  } finally {
    onlineNetworkLoading = false;
  }
}

async function copyTextWithToast(text, label = 'Link') {
  const val = String(text || '').trim();
  if (!val) return;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(val);
      toast(`${label} kopiert: ${val}`);
      return;
    }
  } catch { /* fallback below */ }
  const ta = document.createElement('textarea');
  ta.value = val;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    toast(`${label} kopiert: ${val}`);
  } catch {
    toast(`${label}: ${val}`);
  }
  ta.remove();
}

function compressCrestFileToDataUrl(file, onDone) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const rawUrl = String(reader.result || '');
    const finish = (candidate) => {
      const validated = validateAndNormalizeCrestDataUrl(candidate);
      if (!validated.valid || !validated.dataUrl) {
        onDone({ ok: false, error: validated.error || 'Ungültiges Bildformat (nur PNG, JPEG oder WebP).' });
        return;
      }
      onDone({ ok: true, dataUrl: validated.dataUrl });
    };
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 256;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(32, Math.round((img.width || 128) * scale));
        const h = Math.max(32, Math.round((img.height || 128) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          let out = canvas.toDataURL('image/webp', 0.88);
          if (!out.startsWith('data:image/webp') || out.length > 130000) {
            out = canvas.toDataURL('image/png');
          }
          finish(out);
          return;
        }
      } catch { /* fall back to rawUrl */ }
      finish(rawUrl);
    };
    img.onerror = () => finish(rawUrl);
    img.src = rawUrl;
  };
  reader.onerror = () => onDone({ ok: false, error: 'Bilddatei konnte nicht gelesen werden.' });
  reader.readAsDataURL(file);
}

function renderOnlineInvitePanel(league, { isBuilder = false } = {}) {
  const net = onlineNetworkInfo;
  const activeRoom = (isBuilder ? setupRoomCode : (league?.onlineLobby?.networkRoomName || net?.roomCode || setupRoomCode)) || 'SUPER-LEAGUE-26';
  const onlineCount = Array.isArray(onlineManagerIds) ? onlineManagerIds.length : (net?.onlineCount || 0);
  const addresses = Array.isArray(net?.addresses) ? net.addresses : [];
  const tunnel = net?.tunnel || { status: 'idle', publicUrl: '', provider: '', lastError: null };
  const isTunnelOnline = Boolean(tunnel.status === 'online' && tunnel.publicUrl);
  const isTunnelStarting = Boolean(onlineTunnelActionInFlight || tunnel.status === 'starting');
  const isLocalHostClient = net ? net.isLocalHostClient !== false : (location.hostname === '127.0.0.1' || location.hostname === 'localhost');
  const publicBaseUrl = isTunnelOnline ? tunnel.publicUrl : '';
  const publicJoinUrl = publicBaseUrl ? `${publicBaseUrl}/?join=${encodeURIComponent(activeRoom)}` : '';
  const inviteMessage = publicJoinUrl
    ? `${league?.name || 'Super League'} Online-Lobby ist LIVE!\nBrowser beitreten: ${publicJoinUrl}\nDesktop Launcher Server-URL: ${publicBaseUrl}\nRaumcode: ${activeRoom}`
    : '';
  const fifaSync = net?.fifa16Sync || null;
  const syncLabel = fifaSync?.syncing
    ? 'Synchronisiert…'
    : (fifaSync?.lastError
      ? `Fehler: ${fifaSync.lastError}`
      : (fifaSync?.lastSyncedHash ? `Bereit (${String(fifaSync.lastSyncedHash).slice(0, 8)})` : 'Noch nicht synchronisiert'));

  const providerLabel = tunnel.provider === 'cloudflared'
    ? 'Cloudflare HTTPS-Tunnel'
    : (tunnel.provider === 'localhost.run' ? 'SSH HTTPS-Tunnel' : 'Internet-Tunnel');

  const lanLinksHtml = addresses.length > 0
    ? addresses.slice(0, 4).map((item) => {
      const dynamicJoinUrl = `${item.baseUrl}/?join=${encodeURIComponent(activeRoom)}`;
      return `
        <div class="online-addr-row">
          <div class="online-addr-meta">
            <span class="online-addr-badge ${item.kind.includes('VPN') ? 'is-vpn' : ''}">${escapeHtml(item.kind)}</span>
            <span class="online-addr-iface">${escapeHtml(item.interfaceName)}</span>
          </div>
          <code class="online-addr-url">${escapeHtml(dynamicJoinUrl)}</code>
          <div class="online-addr-actions">
            <button type="button" class="button light small" data-action="copy-text" data-copy-value="${escapeHtml(dynamicJoinUrl)}" data-copy-label="LAN-Link">Kopieren</button>
          </div>
        </div>
      `;
    }).join('')
    : '<p class="sub" style="margin:0">Keine lokalen LAN-Adressen erkannt.</p>';

  const canManageHost = Boolean(isLocalHostClient || authState.account?.role === 'host');
  const joinLocked = Boolean(net?.joinLocked ?? league?.onlineLobby?.joinLocked);
  const registeredAccounts = Array.isArray(net?.accounts) && net.accounts.length
    ? net.accounts
    : (Array.isArray(authState.accounts) ? authState.accounts : []);
  const teamNameById = new Map((league?.teams || []).map((t) => [t.id, t.name]));
  const accountsListHtml = canManageHost
    ? (registeredAccounts.length
      ? registeredAccounts.map((acc) => `
          <div class="online-account-chip">
            <strong>@${escapeHtml(acc.username)}</strong>
            <span class="online-acc-role ${acc.role === 'host' ? 'is-host' : ''}">${acc.role === 'host' ? 'HOST' : 'SPIELER'}</span>
            <span class="online-acc-team">${escapeHtml(teamNameById.get(acc.teamId) || 'Noch kein Verein')}</span>
          </div>
        `).join('')
      : '<p class="sub" style="margin:0">Noch keine Online-Konten registriert. Erstelle dein Host-Konto oder lade Freunde per Code ein.</p>')
    : '';

  const inviteMsgWithAccountSteps = publicBaseUrl
    ? `${league?.name || 'Super League'} Online-Lobby ist LIVE!\n1. Öffne im Browser: ${publicBaseUrl}\n2. Erstelle dein Manager-Konto\n3. Gib den Einladungs-Code ein: ${activeRoom}\n(Direktlink mit Code: ${publicJoinUrl})`
    : '';

  return `
    <section class="panel online-setup-panel" data-testid="online-setup-panel">
      <div class="online-setup-head">
        <div>
          <span class="online-setup-kicker">INTERNET-LOBBY HOSTING · KONTEN &amp; EINLADUNGS-CODE</span>
          <h2>Online-Lobby im Internet hosten</h2>
          <p class="sub" style="margin:4px 0 0">Wie Minecraft Lobby-Hosting: Ein Klick öffnet einen öffentlichen HTTPS-Link über das Internet. Freunde erstellen ihr eigenes passwortgeschütztes Manager-Konto, geben deinen Einladungs-Code ein und wählen Verein &amp; Club-Logo.</p>
        </div>
        <div class="online-setup-badges">
          <span class="online-pill ${isTunnelOnline ? 'is-live' : (isTunnelStarting ? 'is-warn' : 'is-info')}">${isTunnelOnline ? 'INTERNET-LOBBY LIVE' : (isTunnelStarting ? 'Startet Tunnel…' : 'Privat (nur dieser PC)')}</span>
          <span class="online-pill is-info">${onlineCount} Manager online</span>
          ${!authState.authenticated ? '<button type="button" class="button primary small" data-action="open-account-setup">Host-Konto erstellen</button>' : `<span class="online-pill is-ok">@${escapeHtml(authState.account.username)}</span>`}
          <button type="button" class="button light small" data-action="refresh-network-info">Status prüfen</button>
        </div>
      </div>

      <div class="online-tunnel-hero ${isTunnelOnline ? 'is-live' : ''}">
        <div class="online-tunnel-hero-top">
          <div>
            <strong>${isTunnelOnline ? `Öffentliche Online-Lobby aktiv (${escapeHtml(providerLabel)})` : 'Noch nicht im Internet freigegeben'}</strong>
            <p class="sub" style="margin:3px 0 0">${isTunnelOnline
              ? 'Freunde aus anderen WLANs öffnen den Link, erstellen ihr Manager-Konto und geben deinen Einladungs-Code ein.'
              : 'Klicke auf "Online-Lobby im Internet hosten", um sofort eine echte HTTPS-Adresse für Freunde in anderen WLAN-Netzwerken zu starten.'}</p>
          </div>
          <div class="online-tunnel-cta">
            ${isLocalHostClient ? (isTunnelOnline
              ? `<button type="button" class="button light" data-action="stop-online-tunnel" ${isTunnelStarting ? 'disabled' : ''}>Online-Hosting stoppen</button>`
              : `<button type="button" class="button primary" data-action="start-online-tunnel" ${isTunnelStarting ? 'disabled' : ''}>${isTunnelStarting ? 'Öffne Internet-Lobby…' : 'Online-Lobby im Internet hosten'}</button>`)
              : `<span class="online-pill is-ok">${canManageHost ? 'Verbunden als Liga-Host' : 'Verbunden als Online-Mitspieler'}</span>`}
          </div>
        </div>

        ${tunnel.lastError && !isTunnelOnline ? `
          <div class="online-tunnel-error">Hinweis: ${escapeHtml(tunnel.lastError)}</div>
        ` : ''}

        ${isTunnelOnline && canManageHost ? `
          <div class="online-tunnel-links">
            <div class="online-addr-row is-public-row">
              <div class="online-addr-meta">
                <span class="online-addr-badge is-vpn">SERVER-LINK</span>
                <span class="online-addr-iface">Ohne Code (Freund tippt Code)</span>
              </div>
              <code class="online-addr-url">${escapeHtml(publicBaseUrl)}</code>
              <div class="online-addr-actions">
                <button type="button" class="button primary small" data-action="copy-text" data-copy-value="${escapeHtml(publicBaseUrl)}" data-copy-label="Server-Link">Link kopieren</button>
                <button type="button" class="button light small" data-action="copy-text" data-copy-value="${escapeHtml(inviteMsgWithAccountSteps)}" data-copy-label="Discord/WhatsApp Einladung">Link + Code kopieren</button>
              </div>
            </div>
            <div class="online-addr-row">
              <div class="online-addr-meta">
                <span class="online-addr-badge">DIREKTLINK</span>
                <span class="online-addr-iface">Mit vorausgefülltem Code</span>
              </div>
              <code class="online-addr-url">${escapeHtml(publicJoinUrl)}</code>
              <div class="online-addr-actions">
                <button type="button" class="button light small" data-action="copy-text" data-copy-value="${escapeHtml(publicJoinUrl)}" data-copy-label="Direktlink mit Code">Direktlink kopieren</button>
              </div>
            </div>
          </div>
        ` : ''}
      </div>

      <div class="online-setup-grid">
        <div class="online-setup-box">
          <div class="online-box-head">
            <strong>Geheimer Einladungs-Code &amp; Zugangs-Schutz</strong>
            ${canManageHost && !isBuilder && league ? `
              <button type="button" class="button light small" data-action="toggle-join-lock">${joinLocked ? 'Beitritte öffnen' : 'Beitritte sperren'}</button>
            ` : ''}
          </div>
          ${canManageHost ? `
            <div class="online-code-spotlight">
              <div class="online-code-display">
                <span>AKTIVER EINLADUNGS-CODE</span>
                <strong data-testid="host-invite-code">${escapeHtml(activeRoom)}</strong>
              </div>
              <div class="online-code-controls">
                <button type="button" class="button primary small" data-action="copy-text" data-copy-value="${escapeHtml(activeRoom)}" data-copy-label="Einladungs-Code">Code kopieren</button>
                ${!isBuilder && league ? '<button type="button" class="button light small" data-action="generate-random-room-code">Neuer Zufalls-Code</button>' : ''}
              </div>
            </div>
            <div class="online-room-inline">
              <label for="online-room-code-input">Eigener Code:</label>
              <input id="online-room-code-input" type="text" maxlength="40" value="${escapeHtml(activeRoom)}" data-online-room-input>
              ${!isBuilder && league ? '<button type="button" class="button light small" data-action="save-online-room-code">Speichern</button>' : ''}
            </div>
          ` : `
            <p class="sub" style="margin:0">Der Einladungs-Code ist nur für den Liga-Host sichtbar.</p>
          `}
          <ol class="online-steps-list">
            <li><span>1</span><div><strong>Konto erstellen:</strong> Jeder Freund erstellt sein eigenes passwortgeschütztes Manager-Konto.</div></li>
            <li><span>2</span><div><strong>Einladungs-Code prüfen:</strong> Ohne gültigen Code ist kein Beitritt möglich — vergebene Vereine sind gesperrt.</div></li>
            <li><span>3</span><div><strong>Verein &amp; Club-Logo:</strong> Direkt beim Beitritt wählt jeder seinen Verein und lädt sein eigenes Club-Logo hoch.</div></li>
          </ol>
        </div>

        <div class="online-setup-box online-checklist-box">
          <strong>Registrierte Konten &amp; FIFA 16 Sync</strong>
          ${canManageHost ? `
            <div class="online-accounts-list">
              ${accountsListHtml}
            </div>
          ` : ''}
          <div class="online-fifa-bar">
            <div>
              <span class="online-fifa-label">FIFA 16 Kader-Datenbank</span>
              <span class="online-fifa-status">${escapeHtml(syncLabel)}</span>
            </div>
            <button type="button" class="button light small" data-action="trigger-fifa16-sync">FIFA 16 DB syncen</button>
          </div>
          <details class="online-lan-details">
            <summary>Optional: Lokale LAN / WLAN-Adressen (${addresses.length})</summary>
            <div class="online-addr-list" style="margin-top:8px">
              ${lanLinksHtml}
            </div>
          </details>
        </div>
      </div>
    </section>
  `;
}

function renderActiveClubBrandingPanel(league) {
  if (!league || !Array.isArray(league.teams) || !league.teams.length) return '';
  const manager = activeManager();
  const sortedTeams = [...league.teams].sort((a, b) => {
    const ah = a.managerType === 'human' ? 0 : 1;
    const bh = b.managerType === 'human' ? 0 : 1;
    if (ah !== bh) return ah - bh;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
  const targetId = league.teams.some((t) => t.id === selectedBrandingTeamId)
    ? selectedBrandingTeamId
    : (manager?.id || sortedTeams[0]?.id || '');
  selectedBrandingTeamId = targetId;
  const team = league.teams.find((t) => t.id === targetId) || sortedTeams[0];
  if (!team) return '';

  const defaults = getDefaultClubColors(team.id, team);
  const existingCustomCrest = team.customCrestUrl || league.customCrests?.[team.id] || '';
  const effectiveCrest = pendingActiveBrandingCrest === null
    ? existingCustomCrest
    : pendingActiveBrandingCrest;
  const previewTeam = {
    ...team,
    primaryColor: defaults.primary,
    secondaryColor: defaults.secondary,
    ...(effectiveCrest ? { customCrestUrl: effectiveCrest } : {}),
  };
  const previewLeague = effectiveCrest
    ? { ...league, customCrests: { ...(league.customCrests || {}), [team.id]: effectiveCrest } }
    : { ...league, customCrests: { ...(league.customCrests || {}), [team.id]: '' } };

  return `
    <section class="panel club-branding-panel" data-testid="club-branding-panel">
      <div class="online-setup-head">
        <div>
          <span class="online-setup-kicker">VEREINS-BRANDING &amp; CLUB-LOGO</span>
          <h2>Eigenes Club-Logo, Name &amp; Vereinsfarben</h2>
          <p class="sub" style="margin:4px 0 0">Lade ein eigenes Vereinswappen (PNG, JPG oder WebP) hoch und passe Vereinsname, Kürzel sowie Farben an — wird sofort für alle Online-Mitspieler synchronisiert.</p>
        </div>
        <div class="branding-team-picker">
          <label for="branding-team-select">Verein auswählen</label>
          <select id="branding-team-select" data-branding-team-select>
            ${sortedTeams.map((t) => `
              <option value="${escapeHtml(t.id)}" ${t.id === team.id ? 'selected' : ''}>
                ${escapeHtml(t.name)}${t.managerType === 'human' ? ` · [${escapeHtml(t.managerName || 'Manager')}]` : ' (CPU)'}
              </option>
            `).join('')}
          </select>
        </div>
      </div>

      <form id="active-club-branding-form" class="club-branding-form" data-team-id="${escapeHtml(team.id)}">
        <div class="club-branding-crest-col">
          <div class="club-branding-preview-box">
            ${renderClubCrest(previewTeam, { league: previewLeague, size: 68 })}
          </div>
          <div class="club-branding-crest-actions">
            <input type="file" id="active-branding-logo-file" accept="image/png,image/jpeg,image/webp" hidden>
            <button type="button" class="button primary small" data-action="pick-active-branding-logo">Logo hochladen</button>
            ${(effectiveCrest || existingCustomCrest) ? '<button type="button" class="button light small" data-action="reset-active-branding-logo">Standard</button>' : ''}
          </div>
          <span class="club-branding-hint">PNG / JPG / WebP · wird automatisch auf 256×256 optimiert</span>
        </div>

        <div class="club-branding-fields">
          <div class="field">
            <label for="active-branding-name">Vereinsname</label>
            <input id="active-branding-name" name="name" type="text" value="${escapeHtml(team.name)}" minlength="2" maxlength="45" required>
          </div>
          <div class="field">
            <label for="active-branding-code">Kürzel (2–5 Zeichen)</label>
            <input id="active-branding-code" name="shortName" type="text" value="${escapeHtml(defaults.code)}" minlength="2" maxlength="5" style="text-transform:uppercase">
          </div>
          <div class="field">
            <label for="active-branding-primary">Primärfarbe</label>
            <div class="color-input-wrap">
              <input id="active-branding-primary" name="primaryColor" type="color" value="${escapeHtml(defaults.primary)}">
              <span>${escapeHtml(defaults.primary)}</span>
            </div>
          </div>
          <div class="field">
            <label for="active-branding-secondary">Sekundärfarbe</label>
            <div class="color-input-wrap">
              <input id="active-branding-secondary" name="secondaryColor" type="color" value="${escapeHtml(defaults.secondary)}">
              <span>${escapeHtml(defaults.secondary)}</span>
            </div>
          </div>
          <div class="club-branding-submit-row">
            <button type="submit" class="button primary">Branding speichern &amp; synchronisieren</button>
          </div>
        </div>
      </form>
    </section>
  `;
}

function renderTeamMoraleCohesionBadge(league, teamId) {
  if (!league || !teamId) return '';
  try {
    const morale = getTeamMoraleOverview(league, teamId, state.players || []);
    const cohesion = getTeamCohesionSummary(league, teamId, state.players || []);
    const tactical = getTeamTacticalMatchMultiplier(league, teamId);
    const unhappyCount = (morale.unhappyPlayers || []).length;
    const cohesionScore = Math.round(Number(cohesion?.cohesionScore ?? 58));
    const moraleScore = Math.round(Number(morale?.averageScore ?? 74));
    const multVal = Number(tactical?.multiplier ?? 1).toFixed(2);
    return `
      <section class="bidding-header-strip" data-testid="kabine-cohesion-strip" style="margin-bottom:14px;padding:10px 16px;">
        <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;font-size:12.5px;">
          <span class="sl-kicker">KABINE &amp; MORAL</span>
          <span>Zusammenhalt: <strong>${cohesionScore}/100</strong></span>
          <span>Moral: <strong>${moraleScore}</strong> (${escapeHtml(morale?.status?.label || 'Zufrieden')})</span>
          <span>Taktik-Faktor: <strong>x${multVal}</strong></span>
          ${unhappyCount > 0 ? `<span class="bidding-mood-badge is-below">${unhappyCount} unzufriedene Spieler</span>` : '<span class="bidding-mood-badge is-attraction">Kabine stabil</span>'}
        </div>
        <button type="button" class="button light small" data-view="dynamics" data-testid="kabine-cohesion-link">
          ${icon('users', { size: 13 })} <span>Kabine &amp; Kerngruppen</span>
        </button>
      </section>
    `;
  } catch {
    return '';
  }
}

function renderSetup() {
  const league = activeLeague();
  const realPool = getRealDraftPool();
  const phase = league && !setupBuilderOpen ? inferCareerPhase(league, realPool) : null;
  const isHost = Boolean(
    isHostClient()
    || (league && isLeagueHost(league, activeManager()?.id || '')),
  );

  if (league && !setupBuilderOpen) {
    const cfg = normalizeLeagueConfig(league.config || {});
    const humanTeams = (league.teams ?? []).filter((t) => t?.managerType === 'human');
    const participants = Array.isArray(league.lobbyParticipants) ? league.lobbyParticipants : [];

    if (phase === CAREER_PHASES.LOBBY_JOIN) {
      return `
        ${pageHeader(
          'LIGA-SETUP · SCHRITT 2 VON 3',
          'Schritt 2: Spieler-Beitritt (Online-Lobby).',
          `Teile den Einladungs-Code mit deinen Mitspielern. Danach geht es weiter zur Teamwahl (${cfg.teamCount} Teams · ${cfg.tierCount} ${cfg.tierCount === 1 ? 'Liga' : 'Ligen'} · ${cfg.startingBudget} Mio. € · ${cfg.acquisitionMode === 'bidding' ? 'Daily Bidding' : 'Snake Draft'}).`,
          isHost ? '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="button primary" data-action="advance-career-phase" data-to="TEAM_SELECT" data-testid="setup-advance-team-select">Weiter zur Teamwahl</button><button type="button" class="button light" data-action="open-setup-builder">Konfiguration ändern</button><button type="button" class="button light" data-action="reset-local">Zurücksetzen</button></div>' : '',
        )}
        <div class="stepper">
          <div class="step"><span class="step-num">OK</span> 1. Host-Konfiguration</div>
          <div class="step-line"></div>
          <div class="step active"><span class="step-num">2</span> 2. Spieler-Beitritt (${participants.length} in Lobby)</div>
          <div class="step-line"></div>
          <div class="step"><span class="step-num">3</span> 3. Teamwahl &amp; Branding</div>
        </div>
        ${renderOnlineInvitePanel(league, { isBuilder: false })}
        ${renderCareerWaitingLobby({ league, authState, networkInfo: onlineNetworkInfo, activeManagerTeamId: activeManager()?.id || '' })}
      `;
    }

    if (phase === CAREER_PHASES.TEAM_SELECT) {
      const pool = Array.isArray(league.teamPool) && league.teamPool.length ? league.teamPool : seedTeams;
      const claimedById = new Map((league.teams ?? []).filter((t) => t && t.id).map((t) => [t.id, t]));
      const myAccId = authState.account?.id || '';
      const myUsername = String(authState.account?.username || '').toLowerCase();
      const myClaimed = (league.teams ?? []).find((t) => (
        (myAccId && t.ownerAccountId === myAccId)
        || (myUsername && String(t.ownerUsername || t.managerName || '').toLowerCase() === myUsername)
        || (!isLockedOnlineMember() && t.id === activeManager()?.id)
      )) || null;

      if (!setupSelectTeamId || (!pool.some((t) => t.id === setupSelectTeamId))) {
        const firstFree = pool.find((t) => !claimedById.has(t.id));
        const fallbackTarget = myClaimed || firstFree || pool[0];
        if (fallbackTarget) {
          setupSelectTeamId = fallbackTarget.id;
          const defaults = getDefaultClubColors(fallbackTarget.id, fallbackTarget);
          setupSelectClubName = fallbackTarget.name || '';
          setupSelectClubCode = defaults.code;
          setupSelectPrimaryColor = defaults.primary;
          setupSelectSecondaryColor = defaults.secondary;
          setupSelectCustomCrestUrl = fallbackTarget.customCrestUrl || league.customCrests?.[fallbackTarget.id] || '';
        }
      }

      const selectedBase = claimedById.get(setupSelectTeamId) || pool.find((t) => t.id === setupSelectTeamId) || pool[0];
      const previewTeam = selectedBase
        ? {
          ...selectedBase,
          name: setupSelectClubName || selectedBase.name,
          code: setupSelectClubCode || selectedBase.code,
          primaryColor: setupSelectPrimaryColor,
          secondaryColor: setupSelectSecondaryColor,
          ...(setupSelectCustomCrestUrl ? { customCrestUrl: setupSelectCustomCrestUrl } : {}),
        }
        : null;
      const previewLeague = setupSelectCustomCrestUrl && selectedBase
        ? { ...league, customCrests: { ...(league.customCrests || {}), [selectedBase.id]: setupSelectCustomCrestUrl } }
        : league;

      const slotsLeft = Math.max(0, cfg.teamCount - humanTeams.length);
      const teamCardsHtml = pool.map((club) => {
        const claimed = claimedById.get(club.id);
        const isMine = Boolean(myClaimed && myClaimed.id === club.id);
        const isTakenByOther = Boolean(claimed && !isMine);
        const isFocused = setupSelectTeamId === club.id;
        return `
          <button
            type="button"
            class="bidding-card ${isFocused ? 'is-selected' : ''}"
            data-action="pick-career-team-slot"
            data-team-id="${escapeHtml(club.id)}"
            ${isTakenByOther ? 'disabled' : ''}
            style="text-align:left;padding:12px 14px;cursor:${isTakenByOther ? 'not-allowed' : 'pointer'};${isFocused ? 'border-color:var(--unslop-active-border);background:var(--unslop-glass-bg-elevated);' : ''}"
          >
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
              <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                ${renderClubCrest(claimed || club, { league, size: 32 })}
                <div>
                  <strong style="display:block;font-size:13.5px;">${escapeHtml(claimed?.name || club.name)}</strong>
                  <small style="color:var(--sl-ink-faint, #94a3b8);">${escapeHtml(club.league || 'Super League')}</small>
                </div>
              </div>
              <span class="bidding-mood-badge ${isMine ? 'is-attraction' : isTakenByOther ? 'is-below' : 'is-negotiable'}">
                ${isMine ? 'Dein Club' : isTakenByOther ? `@${escapeHtml(claimed.ownerUsername || claimed.managerName || 'Belegt')}` : 'Frei'}
              </span>
            </div>
          </button>
        `;
      }).join('');

      return `
        ${pageHeader(
          'LIGA-SETUP · SCHRITT 3 VON 3',
          'Schritt 3: Verein wählen & Club-Branding.',
          `Wähle deinen Club aus dem 30er-Pool (${humanTeams.length}/${cfg.teamCount} Slots belegt · ${slotsLeft} Plätze werden mit CPU-Teams aufgefüllt).`,
          isHost ? '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="button primary" data-action="advance-career-phase" data-to="PRESEASON" data-testid="setup-start-preseason-btn">Pre-Season starten</button><button type="button" class="button light" data-action="reset-local">Zurücksetzen</button></div>' : '',
        )}
        <div class="stepper">
          <div class="step"><span class="step-num">OK</span> 1. Host-Konfiguration</div>
          <div class="step-line"></div>
          <div class="step"><span class="step-num">OK</span> 2. Spieler-Beitritt</div>
          <div class="step-line"></div>
          <div class="step active"><span class="step-num">3</span> 3. Teamwahl &amp; Pre-Season Start</div>
        </div>
        <div class="bidding-grid" data-testid="team-select-step">
          <section class="bidding-card">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
              <div>
                <h2 style="margin:0;">Verfügbare Vereine (Pool: ${pool.length})</h2>
                <small style="color:var(--sl-ink-faint, #94a3b8);">Bis zu ${cfg.teamCount} Plätze total · Modus: ${cfg.acquisitionMode === 'bidding' ? 'Pre-Season Bidding' : 'Snake Draft'} (${cfg.startingBudget} Mio. €)</small>
              </div>
              <span class="bidding-mood-badge">${humanTeams.length} / ${cfg.teamCount} gewählt</span>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px;max-height:520px;overflow:auto;padding-right:4px;">
              ${teamCardsHtml}
            </div>
          </section>

          <section class="bidding-card">
            <h2 style="margin:0;">Dein Club &amp; Branding</h2>
            <form id="career-team-claim-form" data-team-id="${escapeHtml(setupSelectTeamId)}" style="display:grid;gap:12px;">
              <div style="display:flex;align-items:center;gap:12px;">
                ${previewTeam ? renderClubCrest(previewTeam, { league: previewLeague, size: 54 }) : ''}
                <div>
                  <strong>${escapeHtml(setupSelectClubName || selectedBase?.name || 'Club wählen')}</strong>
                  <div style="display:flex;gap:6px;margin-top:6px;">
                    <input type="file" id="career-select-logo-file" accept="image/png,image/jpeg,image/webp" hidden>
                    <button type="button" class="button light small" data-action="pick-career-select-logo">Logo hochladen</button>
                    ${setupSelectCustomCrestUrl ? '<button type="button" class="button light small" data-action="reset-career-select-logo">Standard</button>' : ''}
                  </div>
                </div>
              </div>
              <label class="field">
                <span>Vereinsname</span>
                <input id="career-select-club-name" name="clubName" type="text" value="${escapeHtml(setupSelectClubName)}" minlength="2" maxlength="45" required>
              </label>
              <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;">
                <label class="field">
                  <span>Kürzel</span>
                  <input id="career-select-club-code" name="shortName" type="text" value="${escapeHtml(setupSelectClubCode)}" minlength="2" maxlength="5" style="text-transform:uppercase">
                </label>
                <label class="field">
                  <span>Farbe 1</span>
                  <input id="career-select-primary" name="primaryColor" type="color" value="${escapeHtml(setupSelectPrimaryColor)}">
                </label>
                <label class="field">
                  <span>Farbe 2</span>
                  <input id="career-select-secondary" name="secondaryColor" type="color" value="${escapeHtml(setupSelectSecondaryColor)}">
                </label>
              </div>
              <button type="submit" class="button primary" data-testid="career-claim-team-btn">
                ${myClaimed && myClaimed.id === setupSelectTeamId ? 'Club-Branding speichern' : 'Diesen Verein übernehmen'}
              </button>
            </form>
          </section>
        </div>
      `;
    }

    const targetPicks = getDraftTargetPicks(league.teams?.length || cfg.teamCount, realPool.length);
    const isBiddingPhase = phase === CAREER_PHASES.PRESEASON_BIDDING;
    const isDraftPhase = phase === CAREER_PHASES.PRESEASON_DRAFT;
    return `${pageHeader(
      'LIGA-SETUP · AKTIVE KARRIERE',
      phase === CAREER_PHASES.SEASON ? 'Karriere & Saison aktiv.' : (isBiddingPhase ? 'Pre-Season Bidding läuft.' : 'Snake Draft läuft.'),
      'Verwalte hier eure Online-Einladungslinks, Club-Logos und den Saison-Status.',
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="button primary" data-action="open-setup-builder">+ Neue Liga konfigurieren</button><button class="button light" data-action="reset-local">Liga zurücksetzen</button></div>',
    )}
      ${renderOnlineInvitePanel(league, { isBuilder: false })}
      ${renderActiveClubBrandingPanel(league)}
      <section class="panel empty-wide">
        <h2>${escapeHtml(league.name)} (${escapeHtml(league.season)})</h2>
        <p>${league.teams.length} Vereine (${humanTeams.length} menschliche Manager, ${league.teams.filter((t) => t.managerType === 'cpu').length} CPU) · ${cfg.tierCount} ${cfg.tierCount === 1 ? 'Liga' : 'Ligen'} · ${isBiddingPhase ? `Pre-Season Bidding Tag ${league.preseasonBidding?.day || 1}` : isDraftPhase ? `${league.draft?.picks?.length || 0} / ${targetPicks} Draft-Picks` : 'Saison läuft'}</p>
        <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap">
          ${isBiddingPhase ? '<button class="button primary" data-view="bidding">Zum Pre-Season Bidding</button>' : ''}
          ${isDraftPhase ? `<button class="button primary" data-view="draft">Zum Snake Draft</button>${state.players.length && canManagerAutoDraft(activeManager(), league.adminName) ? '<button class="button light" data-action="auto-draft-all">Auto-Draft abschließen</button>' : ''}` : ''}
          ${phase === CAREER_PHASES.SEASON ? '<button class="button primary" data-view="calendar">Zum Saisonkalender</button><button class="button light" data-view="free-agency">Zur Free Agency</button>' : ''}
        </div>
      </section>`;
  }

  const teamCountOptions = [8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30];
  const expectedRounds = Math.max(14, (setupConfigTeamCount - 1) * 2);
  return `${pageHeader('LIGA-SETUP · SCHRITT 1 VON 3', 'Schritt 1: Karriere konfigurieren.', 'Lege Teamanzahl (8–30), Ligen-Pyramide (1–3 Tiers), Startbudget und Transfer-Modus fest und eröffne die Online-Lobby.', '')}
    <div class="stepper">
      <div class="step active"><span class="step-num">1</span> 1. Host-Konfiguration</div>
      <div class="step-line"></div>
      <div class="step"><span class="step-num">2</span> 2. Spieler-Beitritt (Lobby)</div>
      <div class="step-line"></div>
      <div class="step"><span class="step-num">3</span> 3. Teamwahl &amp; Pre-Season</div>
    </div>
    ${renderOnlineInvitePanel(null, { isBuilder: true })}
    <form id="setup-form" data-testid="host-config-form">
      <div class="setup-layout">
        <div class="setup-main">
          <section class="panel form-panel">
            <h2>1A · Liga-Regeln, Budget &amp; Akquisitionsmodus</h2>
            <p class="sub">Wähle zwischen kompetitivem 300M Daily Bidding und klassischem Snake Draft. Teamwahl &amp; Club-Branding folgen in Schritt 3 nach dem Spieler-Beitritt.</p>
            <div class="field-grid">
              <div class="field">
                <label for="league-name">Liganame</label>
                <input id="league-name" name="leagueName" value="Super League" maxlength="60" required>
              </div>
              <div class="field">
                <label for="season">Start-Saison</label>
                <input id="season" name="season" value="2026/27" maxlength="12" required>
              </div>
              <div class="field">
                <label for="setup-team-count">Anzahl Vereine (gerade, 8–30)</label>
                <select id="setup-team-count" name="teamCount">
                  ${teamCountOptions.map((n) => `<option value="${n}" ${setupConfigTeamCount === n ? 'selected' : ''}>${n} Vereine (${(n - 1) * 2} Spieltage)</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label for="setup-tier-count">Ligen-Pyramide (Tiers)</label>
                <select id="setup-tier-count" name="tierCount">
                  <option value="1" ${setupConfigTierCount === 1 ? 'selected' : ''}>1 Liga (Nur Tier 1 · Kein Abstieg)</option>
                  <option value="2" ${setupConfigTierCount === 2 ? 'selected' : ''}>2 Ligen (Tier 1 + Tier 2 CPU)</option>
                  <option value="3" ${setupConfigTierCount === 3 ? 'selected' : ''}>3 Ligen (Tier 1 + Tier 2 + Tier 3 CPU)</option>
                </select>
              </div>
              <div class="field">
                <label for="setup-acquisition-mode">Kader-Modus (Pre-Season)</label>
                <select id="setup-acquisition-mode" name="acquisitionMode">
                  <option value="bidding" ${setupConfigMode === 'bidding' ? 'selected' : ''}>Daily Contract Bidding (Empfohlen · ~300 Mio. €)</option>
                  <option value="snake_draft" ${setupConfigMode === 'snake_draft' ? 'selected' : ''}>Snake Draft (Rundenbasiert)</option>
                </select>
              </div>
              <div class="field">
                <label for="starting-budget">Startbudget pro Verein (80–500 Mio. €)</label>
                <input id="starting-budget" name="startingBudget" type="number" min="80" max="500" step="10" value="${setupConfigBudget}" required>
              </div>
              <div class="field">
                <label for="wonderkid-intake">Zufallsgenerierte Talente &amp; Wunderkinder</label>
                <select id="wonderkid-intake" name="wonderkidCount">
                  <option value="16" ${setupConfigWonderkids === 16 ? 'selected' : ''}>16 Zufalls-Talente (16–20 J.)</option>
                  <option value="24" ${setupConfigWonderkids === 24 ? 'selected' : ''}>24 Zufalls-Talente (Großer Jahrgang)</option>
                  <option value="8" ${setupConfigWonderkids === 8 ? 'selected' : ''}>8 Zufalls-Talente (Exklusiv)</option>
                </select>
              </div>
            </div>
          </section>

          <section class="panel form-panel">
            <h2>1B · Spielerdatenbank (1.800 reale Profis + Wunderkinder)</h2>
            <p class="sub">Der Pool bildet die Basis für Bidding, Snake Draft, Scouting und die ganzjährige Season Free Agency.</p>
            <div style="display:flex;align-items:center;gap:12px;margin-top:12px;flex-wrap:wrap">
              <button type="button" class="button light small" data-action="import-csv">CSV ersetzen</button>
              <button type="button" class="button light small" data-action="import-csv-append">Spieler hinzufügen</button>
              <span id="csv-status" class="field small">${state.players.length ? `${state.players.length} Spieler inkl. Talente bereit` : 'Standardpool wird geladen'}</span>
              <button type="button" class="inline-link" data-action="download-template">CSV-Vorlage</button>
            </div>
          </section>
        </div>

        <aside class="panel setup-summary">
          <div class="summary-head"><div class="summary-badge">1→2</div><div><strong>Karriere-Start</strong><span>SCHRITT 1 · HOST CONFIG</span></div></div>
          <div class="summary-row"><span>Liga-Größe</span><b id="summary-teams">${setupConfigTeamCount} Vereine (${expectedRounds} ST)</b></div>
          <div class="summary-row"><span>Ligen-Stufen</span><b>${setupConfigTierCount} ${setupConfigTierCount === 1 ? 'Liga' : 'Tiers'}</b></div>
          <div class="summary-row"><span>Startbudget</span><b>${setupConfigBudget} Mio. €</b></div>
          <div class="summary-row"><span>Pre-Season Modus</span><b>${setupConfigMode === 'bidding' ? 'Daily Bidding' : 'Snake Draft'}</b></div>
          <div class="summary-row"><span>Online-Raumcode</span><b>${escapeHtml(setupRoomCode || 'SUPER-LEAGUE-26')}</b></div>
          <div class="summary-callout"><b>Ablauf:</b> Nach dem Erstellen öffnet sich Schritt 2 (Join-Lobby). Du kannst allein starten oder auf Online-Freunde warten.</div>
          <button class="button primary" type="submit" data-testid="create-career-btn" style="width:100%;justify-content:center">Karriere-Lobby öffnen (Schritt 2)</button>
          <button class="button light" type="button" data-action="start-league-autodraft" style="width:100%;justify-content:center;margin-top:8px">Schnellstart: Sofort-Auto-Draft</button>
        </aside>
      </div>
    </form>`;
}

function renderDraft() {
  const league = activeLeague();
  if (!league) return `${pageHeader('SCHRITT 2 · SNAKE DRAFT', 'Wähle zuerst in Schritt 1 eure 30 Mannschaften.', 'Der Snake Draft wird freigeschaltet, sobald du im Liga-Setup eure 30 Vereine bestätigt hast.', '<button class="button primary" data-view="setup">Zu Schritt 1: Liga-Setup</button>')}`;
  const realPool = getRealDraftPool();
  if (isDraftComplete(league, realPool)) {
    return `${pageHeader('SNAKE DRAFT ABGESCHLOSSEN', 'Alle 30 Kader sind komplett.', 'Der Snake Draft ist beendet und dieser Tab ist für den Rest der Saison gesperrt.', '<button class="button primary" data-view="calendar">Zum Saisonkalender</button>')}`;
  }
  const current = nextPick();
  const picks = league.draft.picks;
  const targetPicks = getDraftTargetPicks(league.teams.length, realPool.length);
  const remainingPicks = Math.max(0, targetPicks - picks.length);
  const pickedIds = new Set(picks.map((pick) => pick.playerId));
  const available = realPool.filter((player) => !pickedIds.has(player.id)).sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name));
  const matchesDraftPos = (posStr = '') => {
    if (!draftPosFilter || draftPosFilter === 'all') return true;
    const raw = String(posStr || '').toUpperCase();
    if (draftPosFilter === 'ATT') return /\b(ST|CF|SS|LW|RW|AML|AMR|FW|MS|LA|RA)\b/.test(raw);
    if (draftPosFilter === 'MID') return /\b(CM|CAM|CDM|DM|AM|LM|RM|ZOM|ZDM|ZM)\b/.test(raw);
    if (draftPosFilter === 'DEF') return /\b(CB|LB|RB|LWB|RWB|IV|LV|RV|DC|DL|DR)\b/.test(raw);
    if (draftPosFilter === 'GK') return /\b(GK|TW)\b/.test(raw);
    return true;
  };
  const filteredAvailable = available.filter((p) => matchesDraftPos(p.position));
  const ratingLabel = realPool.some((player) => player.ratingSource === 'FMB ABI') ? 'FMB ABI' : 'OVR';
  const round = Math.floor(picks.length / 30) + 1;
  const pickNumber = picks.length + 1;
  const manager = activeManager();
  const userTurn = canManagerPick(current, manager);
  const canHostSimulate = canHostDriveCpuDraft(current);
  const canHostAutoDraft = (league.adminName ? canManagerAutoDraft(manager, league.adminName) : isLeagueHost(league, manager?.id)) && remainingPicks > 0;
  const canSwitchHotseatManager = Boolean(current && current.managerType === 'human' && !userTurn && !isLockedOnlineMember());
  const draftCardsHtml = filteredAvailable.slice(0, 24).map((rawPlayer) => {
    const player = derivePesProfile(rawPlayer, league);
    const actionsHtml = userTurn
      ? `<button type="button" class="pick-button button primary small sd-card-cta" data-action="pick-player" data-player-id="${escapeHtml(player.id)}">Draften</button><button type="button" class="button light small" data-action="open-pes-player" data-player-id="${escapeHtml(player.id)}">Hexagon</button>`
      : `<span class="sd-turn-wait-tag">${current?.managerType === 'cpu' ? 'CPU wählt…' : escapeHtml(current?.managerName || 'Wartet')}</span><button type="button" class="button light small" data-action="open-pes-player" data-player-id="${escapeHtml(player.id)}">Hexagon</button>`;
    return renderCollectorPlayerCard(player, {
      league: null,
      ovrLabel: ratingLabel,
      clubLabel: player.originClub || player.club || 'Top-Club',
      subMeta: player.playingStyle,
      cardAction: userTurn ? 'pick-player' : '',
      actionsHtml,
    });
  }).join('');
  const recentPickCardsHtml = picks.slice(-6).reverse().map((pick) => {
    const rawPicked = state.players.find((p) => p.id === pick.playerId) || {
      id: pick.playerId,
      name: pick.playerName,
      position: pick.position,
      rating: pick.rating,
      club: pick.teamName,
    };
    return renderCollectorPlayerCard(rawPicked, {
      variant: 'compact',
      clubLabel: pick.teamName,
      subMeta: `Pick #${pick.number} · ${pick.managerName}`,
      actionsHtml: `<button type="button" class="button light small" data-action="replay-draft-walkout" data-pick-number="${escapeHtml(String(pick.number))}">Walkout</button>`,
    });
  }).join('');
  const draftPosPills = [
    { id: 'all', label: `Alle (${available.length})` },
    { id: 'ATT', label: 'Sturm & Flügel' },
    { id: 'MID', label: 'Mittelfeld' },
    { id: 'DEF', label: 'Abwehr' },
    { id: 'GK', label: 'Torwart' },
  ].map((tab) => `<button type="button" class="sd-seg-pill ${draftPosFilter === tab.id ? 'is-active' : ''}" data-action="set-draft-pos-filter" data-pos="${tab.id}">${escapeHtml(tab.label)}</button>`).join('');
  const order = league.draft.order.map((id, index) => {
    const team = league.teams.find((entry) => entry.id === id);
    return `<div class="order-item ${team?.id === current?.id ? 'current' : ''}"><span class="order-number">${String(index + 1).padStart(2, '0')}</span><span class="order-team">${escapeHtml(team?.name ?? '')}</span><span class="order-manager">${escapeHtml(team?.managerName ?? 'CPU')}</span></div>`;
  }).join('');
  const cpuSpeedSeconds = Math.max(1, Math.round(cpuAutoDraftMs / 1000));
  const cpuSpeedPillsHtml = `<div class="cpu-speed-group" role="group" aria-label="CPU-Auto-Draft Tempo">${CPU_AUTO_DRAFT_SPEED_OPTIONS.map((ms) => `<button type="button" class="cpu-speed-pill ${cpuAutoDraftMs === ms ? 'is-active' : ''}" data-action="set-cpu-draft-speed" data-speed-ms="${ms}" aria-pressed="${cpuAutoDraftMs === ms ? 'true' : 'false'}">${Math.round(ms / 1000)}s</button>`).join('')}</div>`;
  const canHostAdminActions = !isLockedOnlineMember() && (canHostAutoDraft || authState.isLocalHostClient || authState.account?.role === 'host');
  const headerActions = `<div style="display:flex;gap:8px;flex-wrap:wrap">${canHostAutoDraft ? `<button class="button primary" data-action="auto-draft-all">Auto-Draft abschließen (${remainingPicks} Picks · danach Saisonstart)</button>` : ''}${canHostAdminActions ? '<button class="button light" data-action="import-csv-append">Spielerpool erweitern</button><button class="button light" data-action="reset-local">Liga zurücksetzen</button>' : ''}</div>`;
  return `${pageHeader('SCHRITT 02 VON 02 · SNAKE DRAFT (30 SPIELER PRO TEAM)', 'Der Draft-Raum.', `Jedes der 30 Teams draftet 30 Spieler (${targetPicks} Picks gesamt). Sobald der Draft fertig ist, wird dieser Tab automatisch geschlossen und die Saison im Command Center freigeschaltet.`, headerActions)}
    <div class="stepper" style="margin-bottom:16px">
      <div class="step"><span class="step-num">OK</span> Schritt 1: 30 Mannschaften gewählt</div>
      <div class="step-line"></div>
      <div class="step active"><span class="step-num">2</span> Schritt 2: Snake Draft (${picks.length} / ${targetPicks} Picks)</div>
      <div class="step-line"></div>
      <div class="step"><span class="step-num">3</span> Schritt 3: Saison, Scouting &amp; Kalender</div>
    </div>
    <div class="draft-layout"><section class="panel draft-main"><div class="draft-headline"><div><h2>Collector Draft-Pool (${available.length} verfügbar)</h2><div class="draft-sub">Top 24 verfügbare Spieler nach ${ratingLabel} · 90+ OVR Holo-Icons mit Cutout-Porträts · Klicke zum Draften oder auf <strong>OVR</strong> für Hexagon</div></div><span class="draft-progress">${picks.length} / ${targetPicks} PICKS (30/TEAM)</span></div>
    ${current ? `<div class="turn-banner"><div><strong>${escapeHtml(current.name)}</strong><span>${escapeHtml(current.managerName)} · Runde ${round} / 30 · Pick ${pickNumber} · ${current.managerType === 'human' ? userTurn ? 'Dein Manager-Pick' : 'Pick des anderen Managers' : 'CPU-Pick'}</span></div><div class="turn-banner-right"><span class="turn-pill">${userTurn ? 'DU BIST AM ZUG' : canHostSimulate ? 'AUTO-DRAFT AKTIV' : current.managerType === 'cpu' ? 'CPU WÄHLT' : 'ANDERER MANAGER AM ZUG'}</span>${canSwitchHotseatManager ? `<button type="button" class="button primary small" data-action="switch-draft-manager" data-team-id="${escapeHtml(current.id)}">Als ${escapeHtml(current.managerName)} draften</button>` : ''}${canHostSimulate ? `<span class="cpu-auto-status ${cpuAutoDraftPaused ? 'is-paused' : ''}"><i></i>${cpuAutoDraftPaused ? 'CPU-AUTO-DRAFT PAUSIERT' : `CPU-AUTO-DRAFT · ${escapeHtml(current.name)} in <b id="cpu-autodraft-countdown">${cpuSpeedSeconds}s</b>`}</span>${cpuSpeedPillsHtml}<button type="button" class="button light small" data-action="toggle-cpu-auto-draft">${cpuAutoDraftPaused ? 'Fortsetzen' : 'Pause'}</button>` : ''}</div></div>` : ''}
    <div class="sd-filter-toolbar" style="margin-top:12px;"><div class="sd-segmented-pills" role="tablist" aria-label="Draft-Positionen">${draftPosPills}</div></div>
    ${available.length && current ? `<div class="sd-collector-grid is-draft-pool">${draftCardsHtml}</div>` : `<div class="empty-table">Noch kein Spielerpool geladen. <button class="inline-link" data-view="setup">CSV im Setup importieren</button></div>`}</section>
    <aside class="draft-aside"><section class="panel draft-order"><h3>Zufällige Draft-Reihenfolge</h3><div class="draft-sub" style="margin-bottom:12px">Snake · 30 Runden · 30 Spieler pro Team</div><div class="order-list">${order}</div>${canHostSimulate ? `<button class="button light" data-action="simulate-cpu" style="width:100%;justify-content:center;margin-top:13px">CPU-Züge bis zum nächsten Manager-Pick</button>` : ''}${canHostAutoDraft ? `<button class="button primary" data-action="auto-draft-all" style="width:100%;justify-content:center;margin-top:8px">Auto-Draft (Alle ${remainingPicks} Picks sofort)</button>` : ''}</section><section class="panel"><div class="panel-header"><h2>Letzte Picks</h2><span>COLLECTOR FEED</span></div>${picks.length ? `<div style="display:grid;gap:8px;">${recentPickCardsHtml}</div>` : `<div class="empty-state">Noch keine Picks. Nutze den Einzel-Pick oder „Auto-Draft“, um sofort alle 30er-Kader zu füllen.</div>`}</section></aside></div>`;
}
function renderSquad() {
  const league = activeLeague();
  if (!league) return `${pageHeader('SQUAD HUB', 'Erst die Liga, dann der Kader.', 'Erstelle zuerst eure Liga und draftet Spieler für eure Teams.', '<button class="button primary" data-view="setup">Liga-Setup</button>')}`;
  const manager = activeManager();
  if (!manager) return `${pageHeader('SQUAD HUB', 'Kein Manager ausgewählt.', 'Wähle einen Manager für diesen Browser.', '')}`;
  const isHost = isLeagueHost(league, manager.id);
  if (!isHost) selectedSquadTeamId = manager.id;
  else if (!league.teams.some((team) => team.id === selectedSquadTeamId && (team.id === manager.id || team.managerType === 'cpu'))) selectedSquadTeamId = manager.id;
  const team = league.teams.find((entry) => entry.id === selectedSquadTeamId) || manager;
  const canEdit = (team.id === manager.id && manager.managerType === 'human') || (isHost && team.managerType === 'cpu');
  const teamSelector = isHost ? `<div class="squad-team-switch"><label for="squad-team-select">Team im Squad Hub</label><select id="squad-team-select" data-squad-team-select>${league.teams.filter((entry) => entry.id === manager.id || entry.managerType === 'cpu').map((entry) => `<option value="${escapeHtml(entry.id)}" ${entry.id === team.id ? 'selected' : ''}>${escapeHtml(entry.name)}${entry.managerType === 'cpu' ? ' · CPU' : ' · Dein Team'}</option>`).join('')}</select></div>` : '';
  const rawRoster = getTeamRoster(league, team.id, state.players);
  const shirtNumbers = resolveTeamShirtNumbers(league, team.id, rawRoster);
  const roster = rawRoster.map((player) => {
    const profile = derivePesProfile(player, league);
    return { ...profile, shirtNumber: shirtNumbers[player.id] || profile.shirtNumber };
  });
  const squad = getTeamSquad(league, team.id);
  const pesStrength = calculateTeamPesStrength(team.id, league, state.players);
  const focusedPlayer = roster.find((p) => p.id === selectedSquadPlayerId) || pesStrength.starPlayers[0] || roster[0] || null;
  const pesInspectBanner = focusedPlayer ? `
    <section class="squad-pes-inspector-strip ${isHolo90Rating(focusedPlayer.rating) ? 'is-holo-90' : ''}" ${isHolo90Rating(focusedPlayer.rating) ? 'data-holo-card="1"' : ''} aria-label="Spieler-Inspektor">
      <div class="squad-pes-strip-left">
        ${renderPlayerPortrait(focusedPlayer, { className: 'club-scorer-portrait', size: 48, alt: focusedPlayer.name })}
        <button type="button" class="pes-stat-badge ${getPesStatTier(focusedPlayer.rating)} pes-ovr-trigger" data-action="open-pes-player" data-player-id="${escapeHtml(focusedPlayer.id)}" title="Auf OVR klicken für detaillierte Spieler-Werte"><small>OVR</small>${focusedPlayer.rating}</button>
        <div>
          <div class="eyebrow">SPIELER-PROFIL · #${shirtNumbers[focusedPlayer.id] || focusedPlayer.shirtNumber} · ${escapeHtml(focusedPlayer.playingStyle)}</div>
          <strong>${escapeHtml(focusedPlayer.name)} (${escapeHtml(focusedPlayer.position || 'CM')} · ${focusedPlayer.age} J. · ${escapeHtml(focusedPlayer.currentClub)})</strong>
          <div class="pes-mini-hex-strip" style="margin-top:4px">
            <span>SCH <b>${focusedPlayer.hexagon.SHO}</b></span>
            <span>DRI <b>${focusedPlayer.hexagon.DRI}</b></span>
            <span>PAS <b>${focusedPlayer.hexagon.PAS}</b></span>
            <span>TEM <b>${focusedPlayer.hexagon.PAC}</b></span>
            <span>PHY <b>${focusedPlayer.hexagon.PHY}</b></span>
            <span>DEF <b>${focusedPlayer.hexagon.DEF}</b></span>
          </div>
        </div>
      </div>
      <div class="squad-pes-strip-actions">
        <span class="pes-team-kpi-pill">OVR ${pesStrength.overall} · ATT ${pesStrength.attack} · MID ${pesStrength.midfield} · DEF ${pesStrength.defense}</span>
      </div>
    </section>
  ` : '';
  return `${pageHeader('KADERMANAGEMENT · STARTELF, RÜCKENNUMMERN & TAKTIK', 'Squad Hub.', `Stelle deine Startelf (${squad.formation}), Taktik und Rückennummern (1–99) ein.`, '')}${renderTeamMoraleCohesionBadge(league, team.id)}${teamSelector}${pesInspectBanner}${renderSquadView({ team, roster, squad, slots: SQUAD_SLOTS, canEdit, selectedPlayerId: selectedSquadPlayerId, shirtNumbers, league })}`;
}

function renderCalendar() {
  const league = activeLeague();
  if (!league) {
    return `${pageHeader('SAISONKALENDER · COMMAND CENTER', 'Noch keine Liga aktiv.', 'Erstelle zuerst im Setup eure 30-Team-Liga, um den interaktiven Saisonkalender zu starten.', '<button class="button primary" data-view="setup">Zum Liga-Setup</button>')}<section class="panel empty-wide"><div class="empty-icon" style="margin:0 auto 12px">${icon('calendar', { size: 22 })}</div><h2>Der Saisonkalender wartet auf eure Liga.</h2><p>Sobald eure 30 Teams stehen und gedraftet haben, steuerst du hier im Command Center die animierte Tag-für-Tag-Simulation und Mensch-gegen-Mensch-Freigaben.</p><button class="button primary" data-view="setup">Liga erstellen</button></section>`;
  }
  const realPool = getRealDraftPool();
  if (!isDraftComplete(league, realPool)) {
    const canHostAutoDraft = canManagerAutoDraft(activeManager(), league.adminName) && realPool.length > 0;
    return `${pageHeader('SAISONKALENDER · COMMAND CENTER', 'Draft läuft noch.', 'Der Saisonkalender startet, sobald alle 30 Teams ihren 30-Mann-Kader im Snake Draft vervollständigt haben.', '<button class="button primary" data-view="draft">Zum Snake Draft</button>')}<section class="panel empty-wide"><div class="empty-icon" style="margin:0 auto 12px">${icon('draft', { size: 22 })}</div><h2>Beende zuerst den Snake Draft (30 Spieler pro Team).</h2><p>Aktuell sind ${league.draft?.picks?.length || 0} von ${getDraftTargetPicks(league.teams.length, realPool.length)} Picks abgeschlossen.</p><div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap"><button class="button primary" data-view="draft">Zum Draft-Raum</button>${canHostAutoDraft ? '<button class="button light" data-action="auto-draft-all">Auto-Draft jetzt abschließen &amp; Kalender starten</button>' : ''}</div></section>`;
  }
  if (!league.schedule?.length) {
    const initialized = ensureCalendar(league);
    if (initialized.error) return `<section class="panel empty-wide"><h2>Kalenderfehler</h2><p>${escapeHtml(initialized.error)}</p></section>`;
    state.league = initialized.league;
    logAction('Saisonkalender erstellt', '58 Spieltage · 870 Ligaspiele · Heim- und Rückrunde');
    save();
  }
  const manager = activeManager();
  const firstDate = state.league.currentDate < state.league.schedule[0].date ? state.league.schedule[0].date : state.league.currentDate;
  selectedCalendarDate ||= firstDate;
  const recapGateHtml = isSeasonReadyForRollover(state.league)
    ? renderSeasonRecapGateBanner(state.league, manager?.id || '')
    : '';
  return `${recapGateHtml}${renderCalendarView({
    league: state.league,
    selectedDate: selectedCalendarDate,
    canAdvance: canAdminSimulate(state.league, manager?.id),
    isSimulatingLive: isSimulatingCalendarLive,
    activeManagerTeamId: manager?.id || '',
    simSpeedMs: liveSimSpeedMs,
    tableSubTab,
    players: state.players,
  })}`;
}

function renderTable() {
  const league = activeLeague();
  if (!league) return `${pageHeader('LIGATABELLE', 'Noch keine Liga aktiv.', 'Erstelle zuerst eure 30-Team-Liga im Setup.', '<button class="button primary" data-view="setup">Zum Liga-Setup</button>')}`;
  const standings = rankTeamsFromResults(league.teams ?? [], league.matchHistory ?? []);
  const leader = standings[0];
  const playedTotal = (league.matchHistory ?? []).length;
  return `${pageHeader('SAISONTABELLE · CHAMPIONS-MODUS', 'Die Ligatabelle.', 'Plätze 1–8 ziehen direkt ins Achtelfinale ein, Plätze 9–24 spielen die Play-offs, Plätze 25–30 scheiden aus. Klicke auf einen Vereinsnamen für die komplette Vereinspage.', `<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="button primary" data-view="knockout">K.-o.-Phase &amp; Playoffs öffnen</button><button class="button light" data-view="tiers">Ligen &amp; Tiers (Tier 1–3)</button><button class="button light" data-view="calendar">Saisonkalender im Command Center</button></div>`)}
    <div class="calendar-stats" style="margin-bottom:14px">
      <div class="panel calendar-stat"><small>TABELLENFÜHRER</small><strong>${escapeHtml(leader?.teamName || '—')} <i>(${leader?.points ?? 0} Pkt)</i></strong></div>
      <div class="panel calendar-stat"><small>ABSOLVIERTE LIGASPIELE</small><strong>${playedTotal} <i>/ 870 Spiele</i></strong></div>
      <div class="panel calendar-stat"><small>QUALIFIKATIONSZONEN</small><strong>Top 8 <i>Achtelfinale · 9–24 Play-offs</i></strong></div>
    </div>
    ${renderStandingsTable(league, { subTab: tableSubTab })}`;
}

function renderTiers() {
  const league = activeLeague();
  if (!league) {
    return `${pageHeader('LIGEN & TIERS · 3-LIGEN-PYRAMIDE', 'Noch keine Liga aktiv.', 'Erstelle zuerst eure 30-Team-Liga im Setup, um Tier 1 (30 Teams), Tier 2 (20 Teams), Tier 3 (20 Teams) und die Aufstiegsspiele zu steuern.', '<button class="button primary" data-view="setup">Zum Liga-Setup</button>')}`;
  }
  const ensured = ensureLeagueTiers(league);
  if (ensured.initialized) {
    state.league = ensured.league;
    save();
  }
  const manager = activeManager();
  return renderTiersView(state.league, {
    selectedTierId,
    isHost: canAdminSimulate(state.league, manager?.id),
    selectedClubId: selectedLowerTierClubId,
    activeManagerTeamId: manager?.id || '',
  });
}

function renderClubPage() {
  const league = activeLeague();
  if (!league) return `${pageHeader('VEREINSPAGE', 'Noch keine Liga aktiv.', 'Erstelle zuerst eure 30-Team-Liga im Setup.', '<button class="button primary" data-view="setup">Zum Liga-Setup</button>')}`;
  const targetTeamId = selectedClubPageId || activeManager()?.id || league.teams?.[0]?.id || '';
  return renderClubPageView({
    league,
    teamId: targetTeamId,
    activeTab: clubPageTab,
    playerPool: state.players,
    activeManagerTeamId: activeManager()?.id || '',
  });
}

function renderTrophies() {
  const league = activeLeague();
  const manager = activeManager();
  return renderTrophyHallView(league, {
    selectedTrophyId,
    activeManagerTeamId: manager?.id || '',
    scope: trophyHallScope,
    seasonFilter: trophyHallSeason,
  });
}

function renderKnockout() {
  const league = activeLeague();
  if (!league) return `${pageHeader('K.-O.-PHASE · CHAMPIONS BRACKET', 'Noch keine Liga aktiv.', 'Erstelle zuerst eure 30-Team-Liga im Setup.', '<button class="button primary" data-view="setup">Zum Liga-Setup →</button>')}`;
  if (!league.knockout && isLeaguePhaseComplete(league)) {
    const ensured = ensureKnockoutBracket(league);
    if (!ensured.error) {
      state.league = ensured.league;
      save();
    }
  }
  const manager = activeManager();
  const canControl = canAdminSimulate(state.league, manager?.id);
  return renderKnockoutView({
    league: state.league,
    canControl,
    selectedMatchId: selectedKnockoutMatchId,
  });
}

function cleanTrophyCheckerboard() {
  const imgs = Array.from(document.querySelectorAll('img[data-clean-trophy="true"]'));
  if (!imgs.length) return;
  if (cachedCleanTrophyDataUrl) {
    for (const item of imgs) {
      if (item.src !== cachedCleanTrophyDataUrl) item.src = cachedCleanTrophyDataUrl;
    }
    return;
  }
  const img = imgs[0];
  const processImg = () => {
    try {
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      if (!w || !h) return;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, w, h);
      const d = imgData.data;
      const visited = new Uint8Array(w * h);
      const queue = new Int32Array(w * h);
      let head = 0;
      let tail = 0;

      const isBgPixel = (idx) => {
        const p = idx * 4;
        const r = d[p];
        const g = d[p + 1];
        const b = d[p + 2];
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const sat = max - min;
        // Neutral light gray / white checkerboard & watermark connected to border
        return sat <= 20 && min >= 170;
      };

      const push = (x, y) => {
        if (x < 0 || x >= w || y < 0 || y >= h) return;
        const idx = y * w + x;
        if (visited[idx]) return;
        if (!isBgPixel(idx)) return;
        visited[idx] = 1;
        queue[tail++] = idx;
      };

      for (let x = 0; x < w; x += 1) {
        push(x, 0);
        push(x, h - 1);
      }
      for (let y = 0; y < h; y += 1) {
        push(0, y);
        push(w - 1, y);
      }

      while (head < tail) {
        const idx = queue[head++];
        d[idx * 4 + 3] = 0;
        const x = idx % w;
        const y = (idx - x) / w;
        push(x + 1, y);
        push(x - 1, y);
        push(x, y + 1);
        push(x, y - 1);
      }

      // Soften 1px silhouette edge next to removed background
      for (let y = 1; y < h - 1; y += 1) {
        for (let x = 1; x < w - 1; x += 1) {
          const idx = y * w + x;
          if (visited[idx]) continue;
          const neighborsBg = visited[idx - 1] + visited[idx + 1] + visited[idx - w] + visited[idx + w];
          if (neighborsBg > 0) {
            const p = idx * 4;
            const max = Math.max(d[p], d[p + 1], d[p + 2]);
            const min = Math.min(d[p], d[p + 1], d[p + 2]);
            if (max - min <= 26 && min >= 150) {
              d[p + 3] = Math.round(d[p + 3] * 0.25);
            }
          }
        }
      }

      ctx.putImageData(imgData, 0, 0);
      cachedCleanTrophyDataUrl = canvas.toDataURL('image/png');
      for (const item of document.querySelectorAll('img[data-clean-trophy="true"]')) {
        item.src = cachedCleanTrophyDataUrl;
      }
    } catch {
      /* fallback keeps original src */
    }
  };
  if (img.complete && img.naturalWidth > 0) processImg();
  else img.addEventListener('load', processImg, { once: true });
}

function cleanEslLogoBackground() {
  const imgs = Array.from(document.querySelectorAll('img[data-clean-esl-logo="true"]'));
  if (!imgs.length) return;
  if (cachedCleanEslLogoDataUrl) {
    for (const item of imgs) {
      if (item.src !== cachedCleanEslLogoDataUrl) item.src = cachedCleanEslLogoDataUrl;
    }
    return;
  }
  const img = imgs[0];
  const processLogo = () => {
    try {
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      if (!w || !h) return;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, w, h);
      const d = imgData.data;

      const isLightBg = d[0] > 200 && d[1] > 200 && d[2] > 200;

      let cropMinX = w;
      let cropMaxX = 0;
      let cropMinY = h;
      let cropMaxY = 0;

      if (isLightBg) {
        // Detect exact bounding circle of the 3D Starball on a white background
        let bMinX = w;
        let bMaxX = 0;
        let bMinY = h;
        let bMaxY = 0;
        const scanX0 = Math.floor(w * 0.08);
        const scanX1 = Math.ceil(w * 0.92);
        const scanY0 = Math.floor(h * 0.08);
        const scanY1 = Math.ceil(h * 0.92);

        for (let y = scanY0; y <= scanY1; y += 1) {
          for (let x = scanX0; x <= scanX1; x += 1) {
            const p = (y * w + x) * 4;
            const r = d[p];
            const g = d[p + 1];
            const b = d[p + 2];
            if (Math.min(r, g, b) < 220) {
              if (x < bMinX) bMinX = x;
              if (x > bMaxX) bMaxX = x;
              if (y < bMinY) bMinY = y;
              if (y > bMaxY) bMaxY = y;
            }
          }
        }

        const hasValidBallBounds = bMaxX > bMinX + 40 && bMaxY > bMinY + 40;
        const ballCx = hasValidBallBounds ? (bMinX + bMaxX) * 0.5 : w * 0.5;
        const ballCy = hasValidBallBounds ? (bMinY + bMaxY) * 0.5 : h * 0.5;
        const ballRadius = hasValidBallBounds
          ? Math.min(bMaxX - bMinX, bMaxY - bMinY) * 0.495
          : Math.min(w, h) * 0.25;

        for (let y = 0; y < h; y += 1) {
          for (let x = 0; x < w; x += 1) {
            const p = (y * w + x) * 4;
            const r = d[p];
            const g = d[p + 1];
            const b = d[p + 2];
            const dist = Math.hypot(x - ballCx, y - ballCy);
            let alpha = 0;

            if (dist <= ballRadius - 1.5) {
              alpha = 255;
            } else if (dist <= ballRadius + 1.2) {
              const edgeT = Math.max(0, Math.min(1, (ballRadius + 1.2 - dist) / 2.7));
              const whiteness = Math.min(r, g, b) / 255;
              const nonWhiteFactor = whiteness > 0.9 ? Math.max(0, (1 - whiteness) * 10) : 1;
              alpha = Math.round(edgeT * nonWhiteFactor * 255);
            }

            d[p + 3] = alpha;
            if (alpha > 16) {
              if (x < cropMinX) cropMinX = x;
              if (x > cropMaxX) cropMaxX = x;
              if (y < cropMinY) cropMinY = y;
              if (y > cropMaxY) cropMaxY = y;
            }
          }
        }
      } else {
        // Detect exact bounding circle of the 3D Starball in the upper half on a dark background
        let bMinX = w;
        let bMaxX = 0;
        let bMinY = h;
        let bMaxY = 0;
        const scanX0 = Math.floor(w * 0.34);
        const scanX1 = Math.ceil(w * 0.66);
        const scanY0 = Math.floor(h * 0.08);
        const scanY1 = Math.ceil(h * 0.485);

        for (let y = scanY0; y <= scanY1; y += 1) {
          for (let x = scanX0; x <= scanX1; x += 1) {
            const p = (y * w + x) * 4;
            const r = d[p];
            const g = d[p + 1];
            const b = d[p + 2];
            const maxC = Math.max(r, g, b);
            if (maxC >= 46 && (r + g + b) >= 102) {
              if (x < bMinX) bMinX = x;
              if (x > bMaxX) bMaxX = x;
              if (y < bMinY) bMinY = y;
              if (y > bMaxY) bMaxY = y;
            }
          }
        }

        const hasValidBallBounds = bMaxX > bMinX + 40 && bMaxY > bMinY + 40;
        const ballCx = hasValidBallBounds ? (bMinX + bMaxX) * 0.5 : w * 0.5;
        const ballCy = hasValidBallBounds ? (bMinY + bMaxY) * 0.5 : h * 0.312;
        const ballRadius = hasValidBallBounds
          ? Math.max(bMaxX - bMinX, bMaxY - bMinY) * 0.5
          : h * 0.172;

        const textYStart = Math.floor(h * 0.49);
        const textYEnd = Math.ceil(h * 0.78);
        const textXStart = Math.floor(w * 0.28);
        const textXEnd = Math.ceil(w * 0.72);

        for (let y = 0; y < h; y += 1) {
          for (let x = 0; x < w; x += 1) {
            const p = (y * w + x) * 4;
            const r = d[p];
            const g = d[p + 1];
            const b = d[p + 2];
            let alpha = 0;

            if (y < textYStart) {
              const dist = Math.hypot(x - ballCx, y - ballCy);
              if (dist <= ballRadius - 1.5) {
                alpha = 255;
              } else if (dist <= ballRadius + 1.2) {
                const t = Math.max(0, Math.min(1, (ballRadius + 1.2 - dist) / 2.7));
                alpha = Math.round(t * 255);
              }
            } else if (y <= textYEnd && x >= textXStart && x <= textXEnd) {
              const lum = 0.299 * r + 0.587 * g + 0.114 * b;
              const yellowSignal = Math.max(0, (r + g) * 0.62 - b * 0.85);
              const signal = Math.max(lum, yellowSignal);
              const bgFloor = 36;
              const fgPeak = 118;
              if (signal > bgFloor) {
                const t = Math.min(1, (signal - bgFloor) / (fgPeak - bgFloor));
                const smoothT = t * t * (3 - 2 * t);
                alpha = Math.round(smoothT * 255);
                const inv = Math.max(0.24, smoothT);
                d[p] = Math.min(255, Math.max(0, Math.round((r - 9 * (1 - smoothT)) / inv)));
                d[p + 1] = Math.min(255, Math.max(0, Math.round((g - 15 * (1 - smoothT)) / inv)));
                d[p + 2] = Math.min(255, Math.max(0, Math.round((b - 26 * (1 - smoothT)) / inv)));
              }
            }

            d[p + 3] = alpha;
            if (alpha > 16) {
              if (x < cropMinX) cropMinX = x;
              if (x > cropMaxX) cropMaxX = x;
              if (y < cropMinY) cropMinY = y;
              if (y > cropMaxY) cropMaxY = y;
            }
          }
        }
      }

      ctx.putImageData(imgData, 0, 0);

      // 2. Tight auto-crop around the 3D Starball
      const pad = 12;
      const sx = Math.max(0, cropMinX - pad);
      const sy = Math.max(0, cropMinY - pad);
      const sw = Math.min(w - sx, cropMaxX - cropMinX + pad * 2);
      const sh = Math.min(h - sy, cropMaxY - cropMinY + pad * 2);

      if (sw > 40 && sh > 40) {
        const outCanvas = document.createElement('canvas');
        outCanvas.width = sw;
        outCanvas.height = sh;
        const outCtx = outCanvas.getContext('2d');
        outCtx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
        cachedCleanEslLogoDataUrl = outCanvas.toDataURL('image/png');
      } else {
        cachedCleanEslLogoDataUrl = canvas.toDataURL('image/png');
      }

      for (const item of document.querySelectorAll('img[data-clean-esl-logo="true"]')) {
        item.src = cachedCleanEslLogoDataUrl;
      }
    } catch {
      /* fallback keeps original src */
    }
  };
  if (img.complete && img.naturalWidth > 0) processLogo();
  else img.addEventListener('load', processLogo, { once: true });
}

function renderDesktopNews() {
  const league = activeLeague();
  if (!league) {
    return `${pageHeader('NEWSHUB · COMMAND CENTER', 'Noch keine Liga aktiv.', 'Erstelle zuerst eure 30-Team-Liga im Setup, damit Transfer-Breaking-News, Spieltags-Schlagzeilen, Tabellenführer-Wechsel und Fanstimmen im Command Center erscheinen.', '<button class="button primary" data-view="setup">Zum Liga-Setup</button>')}<section class="panel empty-wide"><div class="empty-icon" style="margin:0 auto 12px">${icon('news', { size: 22 })}</div><h2>NewsHub startet mit eurer Liga.</h2><p>Alle Transfers, Free-Agency-Deals, Transfer-Hijacks, Wunderkind-Entdeckungen und Ergebnisse laufen hier automatisch zusammen.</p><button class="button primary" data-view="setup">Liga erstellen</button></section>`;
  }
  if ((league.draft?.picks?.length || 0) > 0 && !(league.pendingDeals ?? []).length) {
    state.league = ensureHijackableDeals(league, state.players).league;
  }
  const manager = activeManager();
  return renderNewsView({
    league: state.league,
    activeCategory: selectedNewsCategory,
    activeManagerTeamId: manager?.id || '',
    expandedCommentsPostId: expandedNewsCommentsPostId,
    players: state.players,
    headlineIndex: pesHeadlineIndex,
  });
}

function renderDesktopMail() {
  const league = activeLeague();
  if (!league) {
    return `${pageHeader('POSTFACH & ANGEBOTE · MULTIPLAYER INBOX', 'Noch keine Liga aktiv.', 'Erstelle zuerst eure 30-Team-Liga im Setup, um Transferangebote, Kader-Moral-Meldungen, Spielberichte und Tages-Recaps im FM-Postfach zu empfangen.', '<button class="button primary" data-view="setup">Zum Liga-Setup</button>')}`;
  }
  ensureLeagueSyncSession(false);
  const manager = activeManager();
  return renderFmInboxView({
    league: state.league,
    players: state.players || [],
    activeManagerTeamId: manager?.id || '',
    activeTab: inboxActiveTab,
    selectedMessageId: selectedInboxMessageId,
    composeClubId: inboxComposeClubId || preselectedMailTargetTeamId,
    composePlayerId: inboxComposePlayerId || preselectedMailPlayerId,
  });
}

function renderDesktopFinances() {
  const league = activeLeague();
  if (!league) {
    return `${pageHeader('FINANZEN & GEHALTSBUDGET · FIFA 16 VORSTAND', 'Noch keine Liga aktiv.', 'Erstelle zuerst eure 30-Team-Liga im Setup, um Transfer- und Gehaltsbudget per FIFA 16 Regler zu steuern und Spieler-Verträge mit Beratern auszuhandeln.', '<button class="button primary" data-view="setup">Zum Liga-Setup</button>')}`;
  }
  const manager = activeManager();
  return `${renderFinanceTabView({
    league: state.league,
    players: state.players,
    activeManagerTeamId: manager?.id || '',
  })}${renderActiveBonusClausesPanel(state.league, manager?.id || '')}`;
}

function renderScoutingDashboard() {
  const league = activeLeague();
  if (!league) {
    return `${pageHeader('EUROPA-SCOUTING · MULTI-WOCHEN-AUFTRÄGE', 'Noch keine Liga aktiv.', 'Erstelle zuerst eure 30-Team-Liga im Setup, um Scouts über die interaktive Europa-Karte auf 2 bis 6 Wochen dauernde Missionen zu entsenden.', '<button class="button primary" data-view="setup">Zum Liga-Setup</button>')}`;
  }
  ensureGeneratedTalentsInPool(16);
  if (!Array.isArray(state.league.scouts) || state.league.scouts.length < 24) {
    state.league = ensureLeagueScoutsInitialized(state.league).league;
  }
  const manager = activeManager();
  return renderScoutingDashboardView(state.league, state.players, {
    activeManagerTeamId: manager?.id || '',
    selectedRegionId: scoutingSelectedRegionId,
    selectedPositionGroup: scoutingSelectedPositionGroup,
    selectedSlotId: scoutingSelectedSlotId,
    subTab: scoutingSubTab,
    durationDays: scoutingDurationDays,
    scoutId: scoutingSelectedScoutId,
    scoutFilter: txScoutFilter,
    scoutScope: txScoutScope,
    scoutContractModal: txScoutContractModal,
  });
}

function renderDynamics() {
  const league = activeLeague();
  if (!league) {
    return `${pageHeader('KABINE & KERNGRUPPEN · FM26 DYNAMIK', 'Noch keine Liga aktiv.', 'Erstelle zuerst eure 30-Team-Liga im Setup, um Team-Zusammenhalt, Kerngruppen, 3er-Mentoring-Pods, Sprachkurse und Spielerzufriedenheit zu steuern.', '<button class="button primary" data-view="setup">Zum Liga-Setup</button>')}`;
  }
  const manager = activeManager();
  return renderDynamicsView(state.league, state.players, {
    activeManagerTeamId: manager?.id || '',
  });
}

function renderDesktopTransfers() {
  const league = activeLeague();
  if (!league) {
    return `${pageHeader('TRANSFERHUB & SCOUTING · COMMAND CENTER', 'Noch keine Liga aktiv.', 'Erstelle zuerst eure 30-Team-Liga im Setup, um das Super League Scouting-System, Postfach-Angebote, Free Agency, Zufalls-Wunderkinder, Transfer-Hijacks und das Vertragssystem zu nutzen.', '<button class="button primary" data-view="setup">Zum Liga-Setup</button>')}<section class="panel empty-wide"><div class="empty-icon" style="margin:0 auto 12px">${icon('transfers', { size: 22 })}</div><h2>TransferHub &amp; Scouting-Zentrale</h2><p>Scoute alle Spieler der 30 Vereine, decke FIFA 16 Attribute auf, prüfe Transferangebote im Postfach, verhandle mit Spieler-Agenten und nutze das Handy für schnelle Live-Deals zwischen menschlichen Managern.</p><button class="button primary" data-view="setup">Liga erstellen</button></section>`;
  }
  ensureGeneratedTalentsInPool(16);
  const manager = activeManager();
  if ((league.draft?.picks?.length || 0) > 0 && !(league.pendingDeals ?? []).length) {
    state.league = ensureHijackableDeals(league, state.players).league;
  }
  if ((league.draft?.picks?.length || 0) > 0 && !(state.league.mailItems ?? []).length) {
    state.league = ensureMailInboxInitialized(state.league, state.players, manager?.id || '').league;
  }
  if (!Array.isArray(state.league.scouts) || state.league.scouts.length < 24) {
    state.league = ensureLeagueScoutsInitialized(state.league).league;
  }
  const ensuredTiers = ensureLeagueTiers(state.league);
  if (ensuredTiers.initialized) {
    state.league = ensuredTiers.league;
  }
  const hubHtml = renderCommandTransferHubView({
    league: state.league,
    players: state.players,
    activeManagerTeamId: manager?.id || '',
    expandedWidget: txExpandedWidget,
    selectedSlotId: txSelectedSlotId,
    positionOverlayOpen: txPositionOverlayOpen,
    flippedCardIds: txFlippedCards,
    scoutFilter: txScoutFilter,
    scoutScope: txScoutScope,
    scoutContractModal: txScoutContractModal,
    negSubTab: txNegSubTab,
    selectedNegId: txSelectedNegId,
    activeProposalDraft: txActiveProposalDraft,
    crumpleActive: txCrumpleActive,
    marketTab: ['freeagency', 'shortlist', 'transferlist'].includes(txHubTab) ? txHubTab : 'recommendations',
    clubFilter: fmClubFilter,
    tierFilter: fmTierFilter,
    positionFilter: fmPositionFilter,
    scoutingFilter: fmScoutingFilter,
    searchQuery: fmSearchQuery,
  });
  return hubHtml;
}

function renderLobby() {
  const league = activeLeague();
  const manager = activeManager();
  const phase = league ? inferCareerPhase(league, getRealDraftPool()) : CAREER_PHASES.LOBBY_JOIN;
  if (!league || phase !== CAREER_PHASES.SEASON) {
    return renderCareerWaitingLobby({
      league,
      authState,
      networkInfo: onlineNetworkInfo,
      activeManagerTeamId: manager?.id || '',
    });
  }
  return renderMatchLobbyView({
    league,
    players: state.players,
    activeManagerTeamId: manager?.id || '',
    selectedLobbyId,
    onlineManagerIds,
    serverOrigin: window.location.origin,
    hostname: window.location.hostname || 'localhost',
  });
}

function renderBidding() {
  const league = activeLeague();
  const manager = activeManager();
  return renderPreseasonBiddingView({
    league,
    players: getRealDraftPool(),
    activeManagerTeamId: manager?.id || '',
    filter: biddingFilter,
    searchQuery: biddingSearchQuery,
    selectedPlayerId: biddingSelectedPlayerId,
    nowMs: Date.now(),
    offerDraft: biddingOfferDraft,
  });
}

function renderFreeAgency() {
  const league = activeLeague();
  const manager = activeManager();
  return renderFreeAgencyView({
    league,
    players: state.players || [],
    activeManagerTeamId: manager?.id || '',
    filter: faFilter,
    searchQuery: faSearchQuery,
    selectedPlayerId: faSelectedPlayerId,
    offerDraft: faOfferDraft,
  });
}

function renderCallIsland() {
  const islandRoot = document.querySelector('#call-island-root');
  clearInterval(callIslandTimer);
  if (simConsentCountdownTimer) {
    clearInterval(simConsentCountdownTimer);
    simConsentCountdownTimer = null;
  }
  if (!islandRoot) return;
  islandRoot.innerHTML = '';

  const league = activeLeague();
  const manager = activeManager();
  if (league?.activeSimConsent?.status === 'pending') {
    const expiryCheck = expireStaleSimConsent(league);
    if (expiryCheck.expired) {
      state.league = expiryCheck.league;
      save();
    }
  }

  const activeLeagueRef = activeLeague();
  const simConsentHtml = activeLeagueRef && manager
    ? renderSimConsentCallIsland(activeLeagueRef, manager.id)
    : '';
  const f2fInviteHtml = activeLeagueRef && manager && getPendingFaceToFaceInviteForManager(activeLeagueRef, manager.id)
    ? renderFaceToFaceInviteIsland(activeLeagueRef, manager.id)
    : '';

  const calls = activeLeagueRef?.calls ?? [];
  const incoming = manager && calls.find((c) => c.targetTeamId === manager.id && c.status === 'ringing');
  let incomingHtml = '';

  // Keep the signature iPhone incoming-call notification widget; accepting lands directly in the Negotiations Room
  if (incoming) {
    const lastOffer = incoming.offers?.at(-1);
    const offerText = lastOffer
      ? `${lastOffer.playerName} · ${Number(lastOffer.fee).toLocaleString('de-DE')} Mio. €`
      : (incoming.reason || 'Live-Transfergespräch');
    incomingHtml = `
      <div class="call-island-floating" role="alert" data-testid="incoming-call-banner">
        <div class="call-island-avatar">${escapeHtml(initials(incoming.callerTeamName || 'FC'))}</div>
        <div class="call-island-copy">
          <small>${icon('phoneIncoming', { size: 12 })} EINGEHENDER TRANSFERANRUF</small>
          <strong>${escapeHtml(incoming.callerManagerName)} (${escapeHtml(incoming.callerTeamName)})</strong>
          <span>${escapeHtml(offerText)}</span>
        </div>
        <div class="call-island-actions">
          <button type="button" class="button primary small" data-action="answer-call" data-call-id="${escapeHtml(incoming.id)}">${icon('phoneCall', { size: 14 })} <span>Annehmen</span></button>
          <button type="button" class="button light small" data-action="decline-call" data-call-id="${escapeHtml(incoming.id)}" aria-label="Anruf ablehnen">${icon('phoneOff', { size: 14 })}</button>
        </div>
      </div>
    `;
  }

  if (simConsentHtml || f2fInviteHtml || incomingHtml) {
    islandRoot.innerHTML = `${simConsentHtml}${f2fInviteHtml}${incomingHtml}`;
  }

  if (simConsentHtml && activeLeagueRef && manager) {
    simConsentCountdownTimer = setInterval(() => {
      const liveLeague = activeLeague();
      const liveMgr = activeManager();
      if (!liveLeague || !liveMgr) {
        clearInterval(simConsentCountdownTimer);
        simConsentCountdownTimer = null;
        return;
      }
      const activeConsent = getActiveSimConsentForManager(liveLeague, liveMgr.id);
      if (!activeConsent) {
        clearInterval(simConsentCountdownTimer);
        simConsentCountdownTimer = null;
        const exp = expireStaleSimConsent(liveLeague);
        if (exp.expired) {
          state.league = exp.league;
          save();
          toast('Die 60-Sekunden-Frist für die Simulations-Anfrage ist abgelaufen.');
        }
        renderCallIsland();
        return;
      }
      const timerEl = islandRoot.querySelector('[data-sim-consent-countdown]');
      if (timerEl) {
        timerEl.dataset.simConsentCountdown = String(activeConsent.remainingSeconds);
        timerEl.textContent = `${activeConsent.remainingSeconds}s`;
      }
      const fillEl = islandRoot.querySelector('.sim-consent-progress-fill');
      if (fillEl) {
        const pct = Math.max(0, Math.min(100, Math.round((activeConsent.remainingSeconds / 60) * 100)));
        fillEl.style.width = `${pct}%`;
      }
    }, 1000);
  }
}

function strokesToSvgPath(strokes = []) {
  const parts = [];
  for (const stroke of strokes) {
    if (!Array.isArray(stroke) || !stroke.length) continue;
    parts.push(`M ${stroke[0].x.toFixed(1)} ${stroke[0].y.toFixed(1)}`);
    for (let i = 1; i < stroke.length; i += 1) {
      parts.push(`L ${stroke[i].x.toFixed(1)} ${stroke[i].y.toFixed(1)}`);
    }
  }
  return parts.join(' ');
}

function initSignaturePadCanvas(canvasSelector = '#signature-pad-canvas', strokeStore = recordedSignatureStrokes) {
  const canvas = document.querySelector(canvasSelector);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  let drawing = false;
  let currentStroke = [];
  let startTime = Date.now();

  const getCoords = (event) => {
    const rect = canvas.getBoundingClientRect();
    const clientX = event.touches?.[0]?.clientX ?? event.clientX;
    const clientY = event.touches?.[0]?.clientY ?? event.clientY;
    return {
      x: ((clientX - rect.left) / (rect.width || 180)) * 180,
      y: ((clientY - rect.top) / (rect.height || 54)) * 54,
      t: Math.max(0, Date.now() - startTime),
    };
  };

  const startDraw = (event) => {
    clearTimeout(signingTimer);
    drawing = true;
    if (!strokeStore.length) startTime = Date.now();
    const pt = getCoords(event);
    currentStroke = [pt];
    strokeStore.push(currentStroke);
    ctx.beginPath();
    ctx.moveTo((pt.x / 180) * canvas.width, (pt.y / 54) * canvas.height);
  };

  const moveDraw = (event) => {
    if (!drawing) return;
    event.preventDefault();
    const pt = getCoords(event);
    currentStroke.push(pt);
    ctx.lineTo((pt.x / 180) * canvas.width, (pt.y / 54) * canvas.height);
    ctx.stroke();
  };

  const endDraw = () => { drawing = false; };

  canvas.addEventListener('pointerdown', startDraw);
  canvas.addEventListener('pointermove', moveDraw);
  window.addEventListener('pointerup', endDraw, { once: false });
}

function stopDealDoneShowreelLoop() {
  if (dealDonePlaybackController) {
    try { dealDonePlaybackController.stop(); } catch { /* ignore */ }
    dealDonePlaybackController = null;
  }
  if (showreelRafId) {
    cancelAnimationFrame(showreelRafId);
    showreelRafId = null;
  }
  stopShowreelSoundtrack();
}

function resolveDealDoneEntities(transfer) {
  const player = (state.players ?? []).find((p) => p.id === transfer?.playerId) || {
    id: transfer?.playerId || 'player',
    name: transfer?.playerName || 'PROFI',
    position: transfer?.position || 'ST',
    rating: Number(transfer?.rating) || 86,
    club: transfer?.buyerTeamName || 'SUPER LEAGUE',
  };
  const fromTeam = (state.league?.teams ?? []).find((t) => t.id === transfer?.sellerTeamId) || {
    id: transfer?.sellerTeamId || 'seller',
    name: transfer?.sellerTeamName || 'VERKÄUFER',
  };
  const toTeam = (state.league?.teams ?? []).find((t) => t.id === transfer?.buyerTeamId) || {
    id: transfer?.buyerTeamId || 'buyer',
    name: transfer?.buyerTeamName || 'KÄUFER',
  };
  const deal = {
    ...transfer,
    signaturePath: transfer?.signatureSvgPath
      || transfer?.signatures?.[0]?.svgPath
      || DEFAULT_SIGNATURE_PATH,
  };
  return { deal, player, fromTeam, toTeam };
}

function startDealDoneShowreelLoop(transfer) {
  stopDealDoneShowreelLoop();
  const stageEl = document.querySelector('#deal-showreel-svg-stage');
  const timecodeEl = document.querySelector('#deal-showreel-timecode');
  const progressFill = document.querySelector('#deal-showreel-progress-fill');
  if (!stageEl) return;

  const { deal, player, fromTeam, toTeam } = resolveDealDoneEntities(transfer);
  dealDonePlaybackController = startDealDoneStagePlayback(stageEl, deal, player, {
    fromTeam,
    toTeam,
    durationSec: SHOWREEL_DURATION,
    loop: true,
    withAudio: true,
    onTick: ({ progress, phase }) => {
      const elapsed = progress * SHOWREEL_DURATION;
      if (timecodeEl) {
        timecodeEl.textContent = `${elapsed.toFixed(2)}s / 15.00s · AKT ${phase?.act || 1}/4 (${phase?.label || 'REVEAL'})`;
      }
      if (progressFill) {
        progressFill.style.width = `${(progress * 100).toFixed(1)}%`;
      }
    },
  });
}

function transferKey(transfer) { return `${transfer.id || transfer.callId || transfer.sessionId || ''}|${transfer.playerId}|${transfer.signedAt || transfer.at}`; }
function announceNewTransfer(previous, next) {
  if (!sharedReady) return;
  const prior = new Set((previous?.league?.transfers ?? []).map(transferKey));
  const managerTeamId = activeManager()?.id || '';
  const signed = (next?.league?.transfers ?? []).find((transfer) =>
    !prior.has(transferKey(transfer)) && isTransferParty(transfer, managerTeamId));
  if (signed) {
    const hasDrawnSig = Boolean(signed.signatureSvgPath || signed.signatures?.some((s) => s.svgPath || s.pathData));
    showSigningAnimation(signed, next.league, { autoPlayShowreel: hasDrawnSig });
  }
}

function showSigningAnimation(transfer, league, { autoPlayShowreel = false, fromSignatureConfirm = false } = {}) {
  const overlay = document.querySelector('#signing-overlay-root');
  if (!overlay || !transfer || !league) return;
  if (!isTransferParty(transfer, activeManager()?.id || '')) return;
  clearTimeout(signingTimer);
  stopDealDoneShowreelLoop();
  const transferRefId = transfer.id || transfer.callId || transfer.sessionId || transfer.faceToFaceSessionId || '';
  activeSigningCallId = transferRefId;
  recordedSignatureStrokes = [];
  const manager = activeManager();
  const hasDrawnSig = Boolean(
    autoPlayShowreel
    || transfer.signatureSvgPath
    || transfer.signatures?.some((s) => s.svgPath || s.pathData),
  );

  overlay.innerHTML = `
    <div class="signing-backdrop ${autoPlayShowreel ? 'is-showreel-fullscreen' : ''}">
      <section class="signing-modal sl-deal-done-modal ${autoPlayShowreel ? 'is-showreel-fullscreen' : ''}" role="dialog" aria-modal="true" aria-labelledby="signing-title">
        <div class="signing-modal-top">
          <div>
            <span>THE IRON SEAL · DEAL DONE SHOWREEL &amp; GEZEICHNETE UNTERSCHRIFT</span>
            <h2 id="signing-title">${autoPlayShowreel ? 'VERTRAG UNTERZEICHNET' : 'UNTERSCHRIFT ERFORDERLICH'} — ${escapeHtml(transfer.playerName)} WECHSELT ZU ${escapeHtml(transfer.buyerTeamName)}</h2>
          </div>
          <div style="display:flex;gap:8px;align-items:center">
            <button type="button" class="button light small" data-action="replay-deal-showreel" data-call-id="${escapeHtml(transferRefId)}" ${hasDrawnSig ? '' : 'disabled title="Erst nach deiner Unterschrift verfügbar"'}>Deal Done Reveal abspielen</button>
            <button type="button" class="signing-close" data-action="dismiss-signing" aria-label="Bestätigung schließen">×</button>
          </div>
        </div>

        <div class="sl-deal-done-split">
          <div class="sl-showreel-player-card">
            <div class="sl-showreel-topbar">
              <strong>THE IRON SEAL · 15.0S DEAL DONE REVEAL</strong>
              <span id="deal-showreel-timecode" class="sl-showreel-timecode">${autoPlayShowreel ? '0.00s / 15.00s · AKT 1/4' : 'Unterschrift erforderlich — Deal Done Animation startet nach Bestätigung'}</span>
            </div>
            <div id="deal-showreel-svg-stage" class="sl-showreel-svg-stage" aria-label="15-Sekunden Deal Done Reveal"></div>
            <div class="sl-showreel-progress-track">
              <span id="deal-showreel-progress-fill" style="width:0%"></span>
            </div>
          </div>

          <div class="sl-contract-static-column">
            ${renderStaticSignatureCard(transfer, league)}
            <div class="signature-pad-box">
              <div class="signature-pad-head">
                <strong>Statische Unterschrift zeichnen / aktualisieren (${escapeHtml(manager?.managerName || 'Manager')})</strong>
                <div style="display:flex;gap:6px">
                  <button type="button" class="button light small" data-action="clear-signature-pad">Löschen</button>
                  <button type="button" class="button primary small" data-action="save-recorded-signature" data-call-id="${escapeHtml(transferRefId)}">Unterschrift für alle speichern</button>
                </div>
              </div>
              <canvas id="signature-pad-canvas" width="360" height="108"></canvas>
              <small>Zeichne deine Unterschrift — erst mit Bestätigung startet der Deal Done Reveal inkl. Cinematic Sound.</small>
            </div>
            <button type="button" class="button primary signing-done" data-action="dismiss-signing" style="width:100%;justify-content:center">Weiter zur Super League</button>
          </div>
        </div>
      </section>
    </div>
  `;

  initSignaturePadCanvas('#signature-pad-canvas', recordedSignatureStrokes);
  if (autoPlayShowreel) {
    if (fromSignatureConfirm) {
      playSignatureConfirmSound();
    }
    startDealDoneShowreelLoop(transfer);
  } else {
    const stageEl = document.querySelector('#deal-showreel-svg-stage');
    if (stageEl) {
      const { deal, player, fromTeam, toTeam } = resolveDealDoneEntities(transfer);
      stageEl.innerHTML = renderDealDonePreSignPreview(deal, player, { fromTeam, toTeam });
      wirePlayerFaceFallbacks(stageEl);
      wireClubCrestFallbacks(stageEl);
    }
  }
}

function renderAgentNegotiationOverlay() {
  const container = document.querySelector('#agent-negotiation-root');
  if (!container) return;
  if (!activeAgentNegotiationId || !state.league) {
    container.innerHTML = '';
    return;
  }
  const session = (state.league.agentNegotiations ?? []).find((s) => s.id === activeAgentNegotiationId);
  if (!session) {
    activeAgentNegotiationId = '';
    container.innerHTML = '';
    return;
  }
  container.innerHTML = renderAgentNegotiationModal({
    league: state.league,
    session,
    players: state.players,
  });
  if (session.status === 'agreed' || session.status === 'AWAITING_SIGNATURE') {
    agentSignatureStrokes = [];
    initSignaturePadCanvas('#agent-signature-pad-canvas', agentSignatureStrokes);
  }
}

function renderLog() {
  const rows = state.log.map((entry) => `<div class="log-entry"><span class="log-time">${new Date(entry.at).toLocaleString('de-AT', { dateStyle: 'short', timeStyle: 'short' })}</span><span class="log-copy"><strong>${escapeHtml(entry.actor)}</strong> · ${escapeHtml(entry.detail)}</span><span class="log-type">${escapeHtml(entry.action)}</span></div>`).join('');
  return `${pageHeader('HOST-TRANSPARENZ', 'Admin-Protokoll.', 'Aktionen des Hosts, CPU-Transfers und Unterschriften werden mit Zeitstempel lokal protokolliert.', state.league ? '<button class="button light" data-action="reset-local">Liga zurücksetzen</button>' : '')}<section class="panel"><div class="panel-header"><h2>Aktivitätsverlauf</h2><span>${state.log.length} EINTRÄGE</span></div>${rows ? `<div class="log-list">${rows}</div>` : `<div class="empty-wide"><div class="empty-icon" style="margin:0 auto 12px">${icon('log', { size: 22 })}</div><h2>Noch keine Admin-Aktionen.</h2><p>Nach dem Erstellen einer Liga, Draft-Picks und Transfers erscheinen die Aktionen hier.</p></div>`}</section>`;
}

function renderPesInspectorOverlay() {
  const container = document.querySelector('#pes-inspector-root');
  if (!container) return;
  if (!inspectedPesPlayerId) {
    container.innerHTML = '';
    return;
  }
  const rawPlayer = state.players.find((p) => p.id === inspectedPesPlayerId)
    || (state.league?.draft?.picks ?? [])
      .filter((pick) => pick.playerId === inspectedPesPlayerId)
      .map((pick) => ({ id: pick.playerId, name: pick.playerName, position: pick.position, rating: pick.rating, club: pick.teamName }))[0]
    || (state.league ? getAllLowerTierPlayers(state.league).find((p) => p.id === inspectedPesPlayerId) : null);
  if (!rawPlayer) {
    inspectedPesPlayerId = '';
    container.innerHTML = '';
    return;
  }
  const manager = activeManager();
  const realPool = getRealDraftPool();
  const enforceScouting = Boolean(state.league && isDraftComplete(state.league, realPool));
  container.innerHTML = renderPesPlayerModal(rawPlayer, state.league, {
    activeManagerTeamId: manager?.id || '',
    enforceScouting,
  });
}

function renderMatchReportOverlay() {
  const container = document.querySelector('#pes-player-modal-root');
  if (!container) return;
  if (!inspectedMatchFixtureId || !state.league) {
    container.innerHTML = '';
    return;
  }
  const manager = activeManager();
  container.innerHTML = renderMatchReportModal(state.league, inspectedMatchFixtureId, {
    activeManagerTeamId: manager?.id || '',
  });
}

function getLiveMatchMount() {
  let el = document.querySelector('#live-match-modal-root');
  if (!el) {
    el = document.createElement('div');
    el.id = 'live-match-modal-root';
    document.body.appendChild(el);
  }
  return el;
}

function stopLiveMatchLoop() {
  if (liveMatchTimer) {
    clearInterval(liveMatchTimer);
    liveMatchTimer = null;
  }
}

function commitCompletedLiveMatch({ closeAfter = false } = {}) {
  if (!activeLiveMatchSession || !state.league) return;
  if (!activeLiveMatchSession.committedToLeague && activeLiveMatchSession.phase === 'fulltime') {
    const previousLeague = structuredClone(state.league);
    if (activeLiveMatchSession.mode === 'knockout') {
      const applied = applyLiveMatchToKnockout(state.league, activeLiveMatchSession);
      if (!applied.error) {
        state.league = applied.league;
        const penLabel = activeLiveMatchSession.wentToPenalties && activeLiveMatchSession.penaltyShootout
          ? ` (${activeLiveMatchSession.penaltyShootout.homeScore}:${activeLiveMatchSession.penaltyShootout.awayScore} i.E.)`
          : activeLiveMatchSession.wentToExtraTime
            ? ' (n.V.)'
            : '';
        logAction(
          'K.-o.-Live-Ticker abgeschlossen',
          `${activeLiveMatchSession.home.teamName} ${activeLiveMatchSession.home.score}:${activeLiveMatchSession.away.score}${penLabel} ${activeLiveMatchSession.away.teamName} (${activeLiveMatchSession.competitionLabel})`,
        );
        save();
        const champ = state.league.knockout?.champion?.teamName;
        toast(champ
          ? `${champ} gewinnt das Finale! Ergebnis automatisch im Turnierbaum gespeichert.`
          : `K.-o.-Endstand ${activeLiveMatchSession.home.score}:${activeLiveMatchSession.away.score}${penLabel} im Turnierbaum gespeichert!`);
      }
    } else if (activeLiveMatchSession.mode === 'promotion-playoff') {
      const penScore = activeLiveMatchSession.wentToPenalties && activeLiveMatchSession.penaltyShootout
        ? {
            home: activeLiveMatchSession.penaltyShootout.homeScore,
            away: activeLiveMatchSession.penaltyShootout.awayScore,
            kicks: activeLiveMatchSession.penaltyShootout.kicks,
          }
        : null;
      const applied = recordPromotionPlayoffMatch(
        state.league,
        activeLiveMatchSession.promotionTierId || 'tier-2',
        activeLiveMatchSession.promotionMatchId || activeLiveMatchSession.fixtureId,
        activeLiveMatchSession.home.score,
        activeLiveMatchSession.away.score,
        {
          penaltyScore: penScore,
          extraTime: Boolean(activeLiveMatchSession.wentToExtraTime),
        },
      );
      if (!applied.error) {
        state.league = applied.league;
        activeLiveMatchSession.committedToLeague = true;
        const penLabel = penScore
          ? ` (${penScore.home}:${penScore.away} i.E.)`
          : activeLiveMatchSession.wentToExtraTime
            ? ' (n.V.)'
            : '';
        logAction(
          'Aufstiegsspiel Live-Ticker abgeschlossen',
          `${activeLiveMatchSession.home.teamName} ${activeLiveMatchSession.home.score}:${activeLiveMatchSession.away.score}${penLabel} ${activeLiveMatchSession.away.teamName}`,
        );
        save();
        toast(applied.winner
          ? `Aufstiegsspiele entschieden! ${applied.winner.teamName} holt das 3. Aufstiegsticket!`
          : `Aufstiegsspiel gespeichert: ${activeLiveMatchSession.home.teamName} ${activeLiveMatchSession.home.score}:${activeLiveMatchSession.away.score}${penLabel} ${activeLiveMatchSession.away.teamName}!`);
      } else {
        toast(applied.error);
      }
    } else {
      const applied = applyLiveMatchToLeague(state.league, activeLiveMatchSession);
      if (!applied.error) {
        state.league = detectSimulationNewsEvents(previousLeague, applied.league);
        if (state.league.currentDate) {
          state.league = simulateLowerTiersThroughDate(state.league, state.league.currentDate).league;
        }
        const bonusRes = evaluateActiveBonusClauses(state.league);
        if (bonusRes?.league) {
          state.league = bonusRes.league;
        }
        logAction(
          'In-Game Simulation abgeschlossen',
          `${activeLiveMatchSession.home.teamName} ${activeLiveMatchSession.home.score}:${activeLiveMatchSession.away.score} ${activeLiveMatchSession.away.teamName} (ST ${activeLiveMatchSession.round})`,
        );
        save();
        toast(`Endstand ${activeLiveMatchSession.home.score}:${activeLiveMatchSession.away.score} automatisch in Liga & Tabelle gespeichert!`);
      }
    }
  }
  if (closeAfter) {
    stopLiveMatchLoop();
    stopMatchAtmosphere();
    unmountLiveMatch3D();
    activeLiveMatchSession = null;
    render();
  } else {
    renderLiveMatchModal();
  }
}

function startLiveMatchLoop() {
  stopLiveMatchLoop();
  if (!activeLiveMatchSession || activeLiveMatchSession.phase === 'fulltime' || activeLiveMatchSession.paused) return;
  const speedMap = { 1: 680, 2: 340, 4: 170, 8: 75 };
  const baseDelay = speedMap[activeLiveMatchSession.speed] || 340;
  const delayMs = activeLiveMatchSession.phase === 'penalties' ? Math.max(420, baseDelay * 1.8) : baseDelay;
  liveMatchTimer = setInterval(() => {
    if (!activeLiveMatchSession || activeLiveMatchSession.paused) {
      stopLiveMatchLoop();
      return;
    }
    const prevPhase = activeLiveMatchSession.phase;
    stepLiveMatchMinute(activeLiveMatchSession);
    if (
      activeLiveMatchSession.phase === 'halftime'
      || activeLiveMatchSession.phase === 'extra-time-break'
      || activeLiveMatchSession.phase === 'extra-time-halftime'
      || (activeLiveMatchSession.phase === 'penalties' && prevPhase !== 'penalties')
    ) {
      activeLiveMatchSession.paused = true;
      stopLiveMatchLoop();
      renderLiveMatchModal();
      return;
    }
    if (activeLiveMatchSession.phase === 'fulltime') {
      stopLiveMatchLoop();
      commitCompletedLiveMatch({ closeAfter: false });
      return;
    }
    renderLiveMatchModal();
  }, delayMs);
}

function openLiveMatchForFixture(fixtureId) {
  if (!state.league) return toast('Keine aktive Liga vorhanden.');
  const fixture = (state.league.schedule ?? []).find((f) => f.id === fixtureId);
  if (!fixture) return toast('Spiel im Saisonkalender nicht gefunden.');
  if (fixture.status === 'completed') return toast('Dieses Spiel wurde bereits abgeschlossen.');
  stopLiveCalendarSimulation();
  stopLiveMatchLoop();
  const mgr = activeManager();
  liveMatchControlledSide = mgr?.id && fixture.awayId === mgr.id ? 'away' : 'home';
  activeLiveMatchSession = createLiveMatchSession(state.league, fixture, {
    playerPool: state.players || [],
    mode: 'league',
  });
  activeLiveMatchSession.paused = true;
  renderLiveMatchModal();
}

function openLiveMatchForKnockout(matchId) {
  if (!state.league) return toast('Keine aktive Liga vorhanden.');
  const koMatch = findKnockoutMatch(state.league, matchId);
  if (!koMatch) return toast('K.-o.-Partie nicht gefunden.');
  if (!koMatch.home || !koMatch.away) return toast('Beide Teilnehmer dieser K.-o.-Partie müssen zuerst feststehen.');
  if (koMatch.status === 'completed') return toast('Diese K.-o.-Partie wurde bereits abgeschlossen.');
  stopLiveCalendarSimulation();
  stopLiveMatchLoop();
  const mgr = activeManager();
  liveMatchControlledSide = mgr?.id && koMatch.away.teamId === mgr.id ? 'away' : 'home';
  activeLiveMatchSession = createLiveMatchSession(state.league, null, {
    playerPool: state.players || [],
    mode: 'knockout',
    knockoutMatch: koMatch,
  });
  activeLiveMatchSession.paused = true;
  renderLiveMatchModal();
}

function openLiveMatchForPromotionPlayoff(tierId, matchId) {
  if (!state.league) return toast('Keine aktive Liga vorhanden.');
  const ensured = ensureLeagueTiers(state.league);
  if (ensured.initialized) state.league = ensured.league;
  const promoMatch = getPromotionPlayoffMatch(state.league, tierId, matchId);
  if (!promoMatch) return toast('Aufstiegsspiel nicht gefunden.');
  if (!promoMatch.home || !promoMatch.away) return toast('Beide Teilnehmer dieses Aufstiegsspiels müssen zuerst feststehen.');
  if (promoMatch.status === 'completed') return toast('Dieses Aufstiegsspiel wurde bereits abgeschlossen.');
  const ctx = buildLiveMatchLeagueContextForTier(state.league, tierId);
  stopLiveCalendarSimulation();
  stopLiveMatchLoop();
  liveMatchControlledSide = 'home';
  activeLiveMatchSession = createLiveMatchSession(ctx.league, null, {
    playerPool: ctx.players || [],
    mode: 'promotion-playoff',
    promotionMatch: promoMatch,
    competitionLabel: promoMatch.label || 'Aufstiegsspiel',
  });
  activeLiveMatchSession.promotionTierId = tierId;
  activeLiveMatchSession.promotionMatchId = promoMatch.id;
  activeLiveMatchSession.paused = true;
  renderLiveMatchModal();
}

function renderLiveMatchModal() {
  const container = getLiveMatchMount();
  if (!activeLiveMatchSession) {
    stopMatchAtmosphere();
    container.innerHTML = '';
    return;
  }
  container.innerHTML = renderLiveMatchOverlay(activeLiveMatchSession, {
    controlledSide: liveMatchControlledSide,
    audioMuted: liveMatchAudioMuted,
  });
  const canvas = container.querySelector('#live-match-pitch-canvas');
  if (canvas) drawLiveMatchPitchCanvas(canvas, activeLiveMatchSession);
}

function renderFaceToFaceOverlay() {
  const container = document.querySelector('#face2face-modal-root');
  if (!container) return;
  if (!activeFaceToFaceSessionId || !state.league) {
    container.innerHTML = '';
    return;
  }
  const session = (state.league.faceToFaceSessions ?? []).find((s) => s.id === activeFaceToFaceSessionId);
  if (!session) {
    activeFaceToFaceSessionId = '';
    container.innerHTML = '';
    return;
  }
  const manager = activeManager();
  container.innerHTML = renderFaceToFaceModal(state.league, session, {
    activeManagerTeamId: manager?.id || '',
    allPlayers: state.players || [],
  });
}

async function postSyncEndpoint(endpoint, body) {
  if (!sharedReady) return { fallback: true };
  try {
    await saveQueue;
    const response = await authFetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => ({}));
    if (response.ok && payload?.state?.league) {
      if (Number.isFinite(Number(payload.revision))) {
        sharedRevision = Math.max(sharedRevision, Number(payload.revision));
      }
      pendingServerSave = false;
      state = {
        ...state,
        ...(payload.state || {}),
        players: (Array.isArray(payload.state.players) && payload.state.players.length)
          ? payload.state.players
          : (state.players || []),
        league: payload.state.league,
        log: (Array.isArray(payload.state.log) && payload.state.log.length)
          ? payload.state.log
          : (state.log || []),
      };
      ensureLeagueSyncSession(false);
      writeLocalStorageState(localStorage, KEY, state);
      return { ok: true, payload };
    }
    if (response.status === 403 || response.status === 423) {
      return { ok: false, error: payload.error || 'Aktion aktuell nicht zulässig.', status: response.status };
    }
    if (response.status === 400 && payload.error && !/keine aktive liga/i.test(payload.error)) {
      return { ok: false, error: payload.error, status: response.status };
    }
    return { fallback: true, status: response.status, error: payload.error };
  } catch {
    return { fallback: true };
  }
}

function announceDailySyncResult(syncPayload, fallbackLabel = 'Neuer Tag gestartet!') {
  if (state.league?.currentDate) {
    selectedCalendarDate = state.league.currentDate;
  }
  const recap = syncPayload?.dailyRecap || state.league?.gameSession?.lastDailyRecap || null;
  const nextDate = recap?.nextDate || state.league?.currentDate || '';
  const matchesCount = Number(recap?.simulatedMatchesCount ?? syncPayload?.simulatedMatches?.length ?? 0);
  const txCount = Number(syncPayload?.completedTransfers?.length ?? recap?.topTransfers?.length ?? 0);
  const parts = [`Neuer Tag gestartet${nextDate ? `: ${nextDate}` : ''}!`];
  if (matchesCount > 0) parts.push(`${matchesCount} Spiele simuliert`);
  if (txCount > 0) parts.push(`${txCount} Transfers abgeschlossen`);
  if (recap?.triggeredBy === 'ADMIN_FORCE') parts.push('Admin-Sofort-Sim');
  const summaryText = typeof syncPayload?.summary === 'string' && syncPayload.summary.trim()
    ? syncPayload.summary.trim()
    : '';
  toast(parts.length > 1 ? parts.join(' · ') : (summaryText || parts[0] || fallbackLabel));
}

function queueActiveLineupUpdate(teamId, actorTeamId) {
  if (!state.league?.gameSession || !teamId || !actorTeamId) return;
  if (state.league.gameSession.isSimulating) return;
  if (teamId !== actorTeamId) return;
  const squad = state.league.squads?.[teamId];
  if (!squad) return;
  const queued = queuePendingAction(state.league, {
    type: 'LINEUP_UPDATE',
    actorTeamId,
    teamId,
    formation: squad.formation || '4-3-3',
    tactic: squad.tacticalPreset || squad.tactic || 'balanced',
    starters: { ...(squad.starters || {}) },
  });
  if (!queued.error && queued.league) {
    state.league = queued.league;
  }
}

function renderMultiplayerSyncControls() {
  const syncRoot = document.querySelector('#mp-sync-root');
  const modalRoot = document.querySelector('#admin-force-modal-root');
  if (!state.league) {
    if (syncRoot) syncRoot.innerHTML = '';
    if (modalRoot) modalRoot.innerHTML = '';
    adminForceModalOpen = false;
    adminSyncMenuOpen = false;
    return;
  }
  ensureLeagueSyncSession(false);
  const manager = activeManager();
  const isAdmin = isLeagueAdmin(state.league, manager?.id || '');
  if (!isAdmin && adminForceModalOpen) {
    adminForceModalOpen = false;
  }
  if (!isAdmin && adminSyncMenuOpen) {
    adminSyncMenuOpen = false;
  }
  if (syncRoot) {
    syncRoot.innerHTML = renderMultiplayerSyncBar(state.league, {
      activeManagerTeamId: manager?.id || '',
      now: Date.now(),
      isAdmin,
      adminMenuOpen: adminSyncMenuOpen && isAdmin,
    });
  }
  if (modalRoot) {
    modalRoot.innerHTML = renderAdminForceModal(state.league, {
      open: adminForceModalOpen && isAdmin,
      isSimulating: Boolean(state.league.gameSession?.isSimulating || syncActionInFlight),
    });
  }
}

function tickMultiplayerSyncCountdown() {
  const now = Date.now();
  const biddingCountdownEl = document.querySelector('[data-bidding-countdown]');
  const biddingEndTime = Number(state.league?.preseasonBidding?.phaseEndTime || biddingCountdownEl?.dataset.phaseEndTime || 0);
  if (biddingCountdownEl && Number.isFinite(biddingEndTime) && biddingEndTime > 0) {
    const remainingMs = Math.max(0, biddingEndTime - now);
    const timerTextEl = biddingCountdownEl.querySelector('[data-bidding-timer-text]') || biddingCountdownEl;
    const formatted = formatCountdownMs(remainingMs);
    if (timerTextEl.textContent !== formatted) {
      timerTextEl.textContent = formatted;
    }
    if (remainingMs === 0 && !syncActionInFlight && getEffectiveCareerPhase() === CAREER_PHASES.PRESEASON_BIDDING) {
      if (now - syncCountdownLastAutoPollAt >= 3000) {
        syncCountdownLastAutoPollAt = now;
        if (sharedReady) {
          pollSharedState();
        } else {
          const evalRes = evaluatePreseasonBiddingDay(state.league, {
            playerPool: getRealDraftPool(),
            now,
            triggeredBy: 'TIMER',
          });
          if (evalRes.ok && evalRes.league) {
            state.league = evalRes.league;
            save();
            render();
            toast(`Pre-Season Bidding Tag ${evalRes.recap?.day || ''} ausgewertet!`);
          }
        }
      }
    }
  }

  const session = state.league?.gameSession;
  const countdownEl = document.querySelector('[data-sync-countdown]');
  if (!session || !countdownEl) return;
  const phaseEndTime = Number(session.phaseEndTime || countdownEl.dataset.phaseEndTime || 0);
  if (!Number.isFinite(phaseEndTime) || phaseEndTime <= 0) return;
  const nextText = formatPhaseCountdown(phaseEndTime, now);
  if (countdownEl.textContent !== nextText) {
    countdownEl.textContent = nextText;
  }
  const pill = countdownEl.closest('.mp-sync-countdown-pill');
  if (pill) {
    pill.classList.toggle('is-urgent', (phaseEndTime - now) <= 5 * 60 * 1000);
  }
  if (now >= phaseEndTime && !session.isSimulating && !syncActionInFlight) {
    if (now - syncCountdownLastAutoPollAt < 3000) return;
    syncCountdownLastAutoPollAt = now;
    if (sharedReady) {
      pollSharedState();
    } else {
      const manager = activeManager();
      const localRes = processNextDaySync(state.league, {
        triggeredBy: 'TIMER',
        actorTeamId: manager?.id || '',
        playerPool: state.players || [],
        now,
      });
      if (!localRes.error && localRes.league) {
        state.league = localRes.league;
        logAction('Timer-Tageswechsel', localRes.summary || `Automatischer Tageswechsel (${state.league.currentDate})`);
        save();
        render();
        announceDailySyncResult(localRes, 'Automatischer Tageswechsel abgeschlossen!');
      }
    }
  }
}

function startSyncCountdownTicker() {
  if (syncCountdownTimer) clearInterval(syncCountdownTimer);
  syncCountdownTimer = setInterval(tickMultiplayerSyncCountdown, 1000);
}

function syncCustomPlayersIntoPool() {
  const customList = state.league?.customPlayers;
  if (!Array.isArray(customList) || !customList.length) return;
  state.players ??= [];
  const byId = new Map(state.players.map((p, idx) => [p.id, idx]));
  for (const cp of customList) {
    if (!cp?.id) continue;
    const idx = byId.get(cp.id);
    if (idx !== undefined) state.players[idx] = { ...state.players[idx], ...cp };
    else {
      byId.set(cp.id, state.players.length);
      state.players.push({ ...cp });
    }
  }
}

function renderSetupWizardScreen() {
  const wizardRoot = document.querySelector('#setup-wizard-root');
  if (!wizardRoot) return;
  const leaguePhase = state.league ? inferCareerPhase(state.league, getRealDraftPool()) : null;
  if (!titleScreenOpen && setupWizardStep !== 'MODE_SELECT') {
    if (leaguePhase && isSetupWizardPhase(leaguePhase)) {
      setupWizardOpen = true;
      setupWizardStep = leaguePhase;
    } else if (setupWizardOpen && leaguePhase && !isSetupWizardPhase(leaguePhase)) {
      setupWizardOpen = false;
      setupWizardPendingTeamId = '';
      setupWizardEditingBranding = false;
      setupWizardError = '';
      if (leaguePhase === CAREER_PHASES.PRESEASON_BIDDING) currentView = 'bidding';
      else if (leaguePhase === CAREER_PHASES.PRESEASON_DRAFT) currentView = 'draft';
      else currentView = 'overview';
    }
  }
  if (!setupWizardOpen || titleScreenOpen) {
    wizardRoot.innerHTML = '';
    if (!titleScreenOpen) document.body.dataset.state = 'app';
    return;
  }
  document.body.dataset.state = 'setup-wizard';
  wizardRoot.innerHTML = renderFullscreenSetupWizard({
    step: setupWizardStep,
    league: state.league,
    authState,
    networkInfo: onlineNetworkInfo,
    tunnelStarting: onlineTunnelActionInFlight,
    pendingTeamId: setupWizardPendingTeamId,
    editingBranding: setupWizardEditingBranding,
    brandingDraft: setupWizardBrandingDraft,
    busy: setupWizardBusy,
    error: setupWizardError,
  });
  wireClubCrestFallbacks(wizardRoot);
  mountReactBitsFx(wizardRoot);
}

function dismissLiveNotificationBanner() {
  if (liveNotifTimerId) {
    clearTimeout(liveNotifTimerId);
    liveNotifTimerId = null;
  }
  activeLiveNotif = null;
  const host = document.querySelector('#live-notif-toast-root');
  if (host) host.innerHTML = '';
}

function showLiveNotificationBanner(notification) {
  if (!notification || titleScreenOpen || setupWizardOpen) return;
  const host = document.querySelector('#live-notif-toast-root');
  if (!host) return;
  activeLiveNotif = notification;
  host.innerHTML = renderLiveNotificationBanner(notification, state.league);
  wirePlayerFaceFallbacks(host);
  wireClubCrestFallbacks(host);
  if (liveNotifTimerId) clearTimeout(liveNotifTimerId);
  liveNotifTimerId = setTimeout(() => {
    dismissLiveNotificationBanner();
  }, 6500);
}

function syncNotificationsUi() {
  const mgr = activeManager();
  const notifications = collectImportantNotifications(state.league, state.players, mgr?.id || '');
  const unreadCount = notifications.filter((n) => !notifReadIds.has(n.id)).length;

  const btn = document.querySelector('#topbar-notif-btn');
  const badge = document.querySelector('#topbar-notif-count');
  if (btn) {
    btn.setAttribute('aria-expanded', String(Boolean(notifDrawerOpen)));
    btn.classList.toggle('has-unread', unreadCount > 0);
  }
  if (badge) {
    badge.hidden = unreadCount === 0;
    badge.textContent = String(unreadCount > 99 ? '99+' : unreadCount);
  }

  if (state.league && mgr?.id) {
    if (!notifInitialized) {
      for (const n of notifications) notifSeenIds.add(n.id);
      notifInitialized = true;
    } else {
      const fresh = notifications.find((n) => !notifSeenIds.has(n.id) && !notifReadIds.has(n.id));
      for (const n of notifications) notifSeenIds.add(n.id);
      if (fresh) showLiveNotificationBanner(fresh);
    }
  }

  const drawerHost = document.querySelector('#notif-drawer-root');
  if (drawerHost) {
    if (notifDrawerOpen) {
      drawerHost.innerHTML = renderNotificationDrawer({
        notifications,
        readIds: notifReadIds,
        league: state.league,
      });
      wirePlayerFaceFallbacks(drawerHost);
      wireClubCrestFallbacks(drawerHost);
    } else {
      drawerHost.innerHTML = '';
    }
  }
}

function startPesHeadlineAutoplay() {
  if (pesHeadlineTimerId || typeof window === 'undefined') return;
  const reduced = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (reduced) return;
  pesHeadlineTimerId = window.setInterval(() => {
    if (titleScreenOpen || setupWizardOpen) return;
    if (currentView !== 'overview' && currentView !== 'news') return;
    const card = document.querySelector('.pes-hl-card');
    if (!card || card.matches(':hover')) return;
    const total = Number(card.dataset.headlineCount || 0);
    if (total <= 1) return;
    pesHeadlineIndex = (pesHeadlineIndex + 1) % total;
    render();
  }, 7000);
}

function render() {
  renderSetupWizardScreen();
  if (setupWizardOpen && !titleScreenOpen) {
    renderTitleScreen();
    return;
  }
  if (!(currentView in DASHBOARD_VIEWS)) currentView = 'overview';
  syncCustomPlayersIntoPool();
  ensureLeagueSyncSession(false);
  const currentPhase = getEffectiveCareerPhase();
  syncViewWithCareerPhase(lastCareerPhase);
  if (currentPhase) lastCareerPhase = currentPhase;
  syncSidebarPhaseVisibility();
  // Player profiles are derived for display; never write their temporary OVR back into the source pool.
  const realPool = getRealDraftPool();
  const draftDone = Boolean(state.league && isDraftComplete(state.league, realPool));
  if (currentView === 'draft' && draftDone) {
    currentView = 'calendar';
  }
  const activeMgr = activeManager();
  const unreadMailCount = state.league ? getUnreadInboxCount(state.league, activeMgr?.id || '') : 0;
  const mailBadge = document.querySelector('#mail-nav-count');
  if (mailBadge) {
    mailBadge.hidden = unreadMailCount === 0;
    mailBadge.textContent = String(unreadMailCount);
  }
  const koNavLock = document.querySelector('#knockout-nav-lock');
  if (koNavLock) {
    const isKoUnlocked = Boolean(state.league && isLeaguePhaseComplete(state.league));
    koNavLock.classList.toggle('is-locked', !isKoUnlocked);
    koNavLock.classList.toggle('is-unlocked', isKoUnlocked);
    koNavLock.textContent = isKoUnlocked ? 'OPEN' : 'LOCK';
    koNavLock.title = isKoUnlocked ? 'Playoffs & K.-o.-Phase freigeschaltet' : 'Gesperrt: Erst nach Spieltag 58 verfügbar';
  }
  document.querySelectorAll('.nav-item').forEach((button) => button.classList.toggle('active', button.dataset.view === currentView || (currentView === 'club' && button.dataset.view === 'table')));
  document.querySelector('#crumb-title').textContent = DASHBOARD_VIEWS[currentView] || 'Übersicht';
  const hostNameEl = document.querySelector('#host-name');
  const hostSublineEl = document.querySelector('#host-subline');
  const hostCrestEl = document.querySelector('#host-club-crest');
  const activeClubLabel = activeMgr?.name || state.league?.adminName || 'Super League';
  const activeManagerHandle = authState.authenticated && authState.account?.username
    ? `@${authState.account.username}`
    : (activeMgr?.managerName || state.league?.adminName || 'Admin');
  const activeRoleTag = isHostClient() ? 'Liga-Host' : 'Manager';
  if (hostNameEl) hostNameEl.textContent = activeClubLabel;
  if (hostSublineEl) hostSublineEl.textContent = `${activeManagerHandle} · ${activeRoleTag}`;
  if (hostCrestEl) {
    if (activeMgr) {
      hostCrestEl.innerHTML = renderClubCrest(activeMgr, { league: state.league, size: 32, className: 'sidebar-club-crest-img' });
      hostCrestEl.classList.add('has-club-crest');
    } else {
      hostCrestEl.textContent = initials(activeClubLabel);
      hostCrestEl.classList.remove('has-club-crest');
    }
  }
  syncSilkClubTheme(activeMgr);
  const topAvatarEl = document.querySelector('.top-avatar');
  if (topAvatarEl) {
    const activeMgrDisplay = activeMgr?.managerName || activeMgr?.name || state.league?.adminName || 'Admin';
    if (activeMgr) {
      topAvatarEl.innerHTML = renderClubCrest(activeMgr, { league: state.league, size: 22, className: 'topbar-club-crest-img' });
      topAvatarEl.classList.add('has-club-crest');
    } else {
      topAvatarEl.textContent = initials(activeMgrDisplay);
      topAvatarEl.classList.remove('has-club-crest');
    }
    topAvatarEl.title = activeMgr ? `${activeMgr.name} · ${activeManagerHandle} (${activeRoleTag})` : activeMgrDisplay;
  }
  const sidebarFoot = document.querySelector('.sidebar-foot');
  if (sidebarFoot) sidebarFoot.textContent = `SUPER LEAGUE · ${state.league?.season || '2026/27'}`;
  refreshManagerSelector();
  const pages = {
    overview: renderOverview,
    setup: renderSetup,
    draft: renderDraft,
    bidding: renderBidding,
    calendar: renderCalendar,
    mail: renderDesktopMail,
    scouting: renderScoutingDashboard,
    transfers: renderDesktopTransfers,
    'free-agency': renderFreeAgency,
    dynamics: renderDynamics,
    finances: renderDesktopFinances,
    news: renderDesktopNews,
    table: renderTable,
    tiers: renderTiers,
    club: renderClubPage,
    knockout: renderKnockout,
    trophies: renderTrophies,
    squad: renderSquad,
    lobby: renderLobby,
    log: renderLog,
  };
  const lobbyBadge = document.querySelector('#lobby-nav-count');
  if (lobbyBadge) {
    const openLobbies = getLobbyList(state.league).filter((l) => l.status !== 'completed').length;
    lobbyBadge.textContent = String(openLobbies);
    lobbyBadge.hidden = openLobbies === 0;
  }
  renderTitleScreen();
  if (currentView !== 'trophies') {
    unmountTrophyHall3D();
  }
  root.innerHTML = pages[currentView]();
  wirePlayerFaceFallbacks(document);
  wireClubCrestFallbacks(document);
  mountReactBitsFx(root);
  syncNotificationsUi();
  startPesHeadlineAutoplay();
  if (currentView === 'trophies' && !titleScreenOpen) {
    mountTrophyHall3D(root);
  }
  mountSuperdesignUI(root);
  if (currentView === 'knockout' || currentView === 'overview') cleanTrophyCheckerboard(root);
  cleanEslLogoBackground();
  bindCrystalStarballActions(document);
  if (!titleScreenOpen) {
    wakeSidebarHalftone(document);
    syncActiveClubMenuTheme();
    const overviewBallMount = root.querySelector('#sl-overview-crystal-ball');
    if (overviewBallMount) {
      mountCrystalStarball3D(overviewBallMount, { variant: 'hero' });
    }
    mountAllMagicBentos(root);
    mountAllWarpCarousels(root);
    mountAllPitchHeatmaps(root);
    mountAllToppsFlipCards(root, {
      stiffness: 170,
      damping: 20,
      tiltMax: 12,
      hoverScale: 1.03,
      glareOpacity: 0.24,
      onFlipChange: (pid, flipped) => {
        if (!pid) return;
        if (flipped) txFlippedCards.add(pid);
        else txFlippedCards.delete(pid);
      },
    });
    const crumpleHost = root.querySelector('[data-paper-crumple]');
    if (crumpleHost) {
      let docData = {};
      try { docData = JSON.parse(crumpleHost.dataset.paperDoc || '{}'); } catch { docData = {}; }
      mountPaperCrumple3D(crumpleHost, docData, { width: 280, height: 360 });
    }
  }
  renderMultiplayerSyncControls();
  renderCallIsland();
  renderMatchReportOverlay();
  renderPesInspectorOverlay();
  renderAgentNegotiationOverlay();
  renderFaceToFaceOverlay();
  renderSeasonRecapModal();
  if (!titleScreenOpen) {
    mountUiMotionPolish(root);
    if (lastRenderedView !== currentView) {
      triggerViewTransition(root);
      lastRenderedView = currentView;
    }
  }
  if (currentView === 'setup') refreshSetupSummary();
  syncDraftPollTimer();
  syncCpuAutoDraftTimer();
}

function renderSeasonRecapModal() {
  const container = document.querySelector('#season-recap-root');
  if (!container) return;
  const recap = state.league?.activeSeasonRecap;
  if (!recap || !recap.open || !state.league) {
    unmountAllBallonDor3D();
    container.innerHTML = '';
    return;
  }
  const manager = activeManager();
  const stepIndex = Number.isInteger(recap.stepIndex) ? recap.stepIndex : 0;
  container.innerHTML = renderSeasonRecapOverlay(state.league, state.players, {
    activeManagerTeamId: manager?.id || '',
    stepIndex,
    recapData: recap.data || null,
  });
  wirePlayerFaceFallbacks(container);
  wireClubCrestFallbacks(container);
  if (stepIndex === SEASON_RECAP_STAGES.length - 1) {
    const stageEl = container.querySelector('#ballon-dor-3d-stage');
    if (stageEl) mountBallonDor3D(stageEl, { interactive: true });
  } else {
    unmountAllBallonDor3D();
  }
}

function executeSeasonRolloverWithRecapTrophies() {
  if (!state.league) return;
  stopLiveCalendarSimulation();
  const recapData = state.league.activeSeasonRecap?.data || buildSeasonRecapData(state.league, state.players);
  const trophyRecords = extractSeasonTrophyRecords(recapData, state.league);
  let leagueWithTrophies = mergeSeasonTrophyRecords(state.league, trophyRecords);
  const res = advanceToNextSeason(leagueWithTrophies, state.players, {
    isHost: true,
  });
  if (res.error) return toast(res.error);
  state.league = clearSeasonRecapState(res.league);
  ensureLeagueSyncSession(true);
  state.players = res.players;
  selectedCalendarDate = state.league.currentDate;
  selectedKnockoutMatchId = '';
  selectedLowerTierClubId = '';
  inspectedMatchFixtureId = '';
  unmountAllBallonDor3D();
  const prevS = res.summary?.previousSeason || '';
  const nextS = state.league.season || '';
  const champ = res.summary?.archive?.knockoutChampion?.teamName
    || res.summary?.archive?.leagueChampion?.teamName
    || '';
  logAction(
    `Saisonwechsel ${prevS ? `${prevS} -> ` : ''}${nextS}`,
    `Neue Saison ${nextS} gestartet${champ ? ` · Champion: ${champ}` : ''} · ${trophyRecords.length} Trophäen im Trophäensaal gespeichert`,
  );
  save();
  render();
  toast(`Saison ${nextS} gestartet! Alle Trophäen wurden im Trophäensaal archiviert.`);
}

function handleClubCrestFileUpload(file, teamId) {
  if (!file || !teamId || !state.league) return;
  const reader = new FileReader();
  reader.onload = () => {
    const rawUrl = String(reader.result || '');
    const commitCrest = (finalDataUrl) => {
      const res = setClubCustomCrest(state.league, teamId, finalDataUrl);
      if (res.error) return toast(res.error);
      state.league = res.league;
      logAction('Vereinswappen aktualisiert', `Eigenes Wappen für Verein ${teamId} gespeichert`);
      save();
      render();
      toast('Eigenes Vereinswappen gespeichert!');
    };
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 256;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(32, Math.round((img.width || 128) * scale));
        const h = Math.max(32, Math.round((img.height || 128) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          let out = canvas.toDataURL('image/webp', 0.88);
          if (!out.startsWith('data:image/webp') || out.length > 130000) {
            out = canvas.toDataURL('image/png');
          }
          commitCrest(out);
          return;
        }
      } catch { /* fall back to rawUrl */ }
      commitCrest(rawUrl);
    };
    img.onerror = () => commitCrest(rawUrl);
    img.src = rawUrl;
  };
  reader.readAsDataURL(file);
}

function refreshSetupSummary() {
  const selectedCountEl = root.querySelector('#selected-count');
  if (!selectedCountEl) return;
  const selected = root.querySelectorAll('[data-team-id]:checked').length;
  const humanCount = setupManagers.filter((m) => (m.name || '').trim()).length || 1;
  selectedCountEl.textContent = selected;
  root.querySelector('#summary-teams').textContent = `${selected} / 30`;
  root.querySelector('#summary-humans').textContent = humanCount;
  root.querySelector('#summary-cpu').textContent = Math.max(0, 30 - humanCount);
  const summaryPlayersEl = root.querySelector('#summary-players');
  if (summaryPlayersEl) summaryPlayersEl.textContent = state.players.length || 1816;
}
function finalizeCompletedDraft() {
  const realPool = getRealDraftPool();
  if (!state.league || !isDraftComplete(state.league, realPool)) return;
  if (state.league.draft) state.league.draft.completed = true;
  state.league.careerPhase = CAREER_PHASES.SEASON;
  if (!state.league.schedule?.length) {
    const initialized = ensureCalendar(state.league);
    if (!initialized.error) state.league = initialized.league;
  }
  ensureLeagueSyncSession(true);
  const ensuredTiers = ensureLeagueTiers(state.league);
  if (ensuredTiers.league) state.league = ensuredTiers.league;
  ensureGeneratedTalentsInPool(16);
  const ensuredDeals = ensureHijackableDeals(state.league, state.players);
  if (ensuredDeals.league) state.league = ensuredDeals.league;
  const manager = activeManager();
  const ensuredMail = ensureMailInboxInitialized(state.league, state.players, manager?.id || '');
  if (ensuredMail.league) state.league = ensuredMail.league;
  const firstPick = state.league.draft.picks[0];
  state.league = appendNewsEvent(state.league, {
    id: `draft-completed-${state.league.season || '2026-27'}`,
    type: 'draft-completed',
    firstPickPlayer: firstPick?.playerName || 'Top-Pick',
    firstPickTeam: firstPick?.teamName || 'Pick #1',
    totalPicks: state.league.draft.picks.length,
    createdAt: new Date().toISOString(),
  });
}
function runCpuTransferMarket({ manual = false } = {}) {
  if (!state.league || !(state.league.draft?.picks?.length)) {
    if (manual) toast('Starte zuerst eine Liga und drafte die Kader (z. B. per Auto-Draft).');
    return;
  }
  const manager = activeManager();
  const market = simulateCpuTransferMarketStep(state.league, {
    players: state.players,
    seed: `${Date.now()}-${state.league.transfers?.length || 0}-${state.league.calls?.length || 0}`,
    maxCpuToCpuDeals: 2,
    targetHumanTeamId: '', // CPU offers to human now arrive via Postfach (Mail App), not Phone!
    allowOutsideWindow: manual,
  });
  let nextLeague = market.league;
  // Convert any CPU-to-Human offer into a Postfach (Mail App) item only when window is open (or manual)
  const windowIsOpen = isTransferWindowOpen(nextLeague.currentDate || '2026-08-01');
  const myRosterPicks = (nextLeague.draft?.picks ?? []).filter((p) => p.teamId === manager?.id);
  const cpuClubs = (nextLeague.teams ?? []).filter((t) => t.id !== manager?.id && t.managerType === 'cpu');
  let newMailOffer = null;
  const shouldSendOffer = (manual || (windowIsOpen && Math.random() < 0.35)) && manager && myRosterPicks.length && cpuClubs.length;
  if (shouldSendOffer) {
    const buyerClub = cpuClubs[(Date.now() + (nextLeague.mailItems?.length || 0)) % cpuClubs.length];
    const targetPick = myRosterPicks[(Date.now() + 3) % myRosterPicks.length];
    const mktVal = calculatePlayerMarketValue({ rating: targetPick.rating || 82, position: targetPick.position || 'CM' });
    const fee = Math.max(8, Math.round(mktVal * 1.06));
    newMailOffer = {
      id: `mail-cpu-offer-${Date.now()}`,
      type: 'incoming-offer',
      status: 'pending',
      stage: 'club-fee',
      read: false,
      senderName: `${buyerClub.managerName || 'Sportdirektor'} (${buyerClub.name})`,
      senderRole: 'CPU-Transferangebot · Postfach',
      senderTeamId: buyerClub.id,
      senderTeamName: buyerClub.name,
      recipientTeamId: manager.id,
      recipientTeamName: manager.name,
      fromTeamId: buyerClub.id,
      fromTeamName: buyerClub.name,
      toTeamId: manager.id,
      toTeamName: manager.name,
      sellerTeamId: manager.id,
      sellerTeamName: manager.name,
      buyerTeamId: buyerClub.id,
      buyerTeamName: buyerClub.name,
      playerId: targetPick.playerId,
      playerName: targetPick.playerName,
      position: targetPick.position || 'CM',
      rating: targetPick.rating || 82,
      fee,
      offeredFee: fee,
      currentFee: fee,
      marketValue: mktVal,
      subject: `Offizielles Transferangebot: ${fee} Mio. € für ${targetPick.playerName}`,
      body: `${buyerClub.name} hinterlegt im Postfach ein schriftliches Ablöseangebot über ${fee} Mio. € für ${targetPick.playerName} (${targetPick.position || 'CM'}, OVR ${targetPick.rating || 82}). Du kannst im Postfach annehmen, gegenbieten oder ablehnen.`,
      createdAt: new Date().toISOString(),
    };
    nextLeague.mailItems = [newMailOffer, ...(nextLeague.mailItems ?? [])].slice(0, 120);
    selectedMailId = newMailOffer.id;
    logAction('CPU-Transferangebot im Postfach', `${buyerClub.name} bietet schriftlich ${fee} Mio. € für ${targetPick.playerName}`);
  }
  const hijackStep = ensureHijackableDeals(nextLeague, state.players, {
    advanceExisting: true,
    seed: `${Date.now()}-hijack`,
  });
  if (hijackStep.league) {
    nextLeague = hijackStep.league;
    for (const completedDeal of hijackStep.completedDeals || []) {
      nextLeague = appendNewsEvent(nextLeague, {
        id: `pending-deal-done-${completedDeal.callId}`,
        type: 'transfer-completed',
        playerName: completedDeal.playerName,
        sellerTeamId: completedDeal.sellerTeamId,
        sellerTeamName: completedDeal.sellerTeamName,
        buyerTeamId: completedDeal.buyerTeamId,
        buyerTeamName: completedDeal.buyerTeamName,
        fee: completedDeal.fee,
        createdAt: completedDeal.signedAt,
      });
    }
  }
  for (const tr of market.cpuTransfers) {
    nextLeague = appendNewsEvent(nextLeague, {
      id: `cpu-transfer-${tr.callId}`,
      type: 'transfer-completed',
      playerName: tr.playerName,
      sellerTeamId: tr.sellerTeamId,
      sellerTeamName: tr.sellerTeamName,
      buyerTeamId: tr.buyerTeamId,
      buyerTeamName: tr.buyerTeamName,
      fee: tr.fee,
      createdAt: tr.signedAt,
    });
    logAction('CPU-Transfer abgeschlossen', `${tr.playerName} (${tr.position} · OVR ${tr.rating}) wechselt für ${tr.fee} Mio. € von ${tr.sellerTeamName} zu ${tr.buyerTeamName} (${tr.reason})`);
  }
  state.league = nextLeague;
  save();
  checkIncomingVibration();
  render();
  if (newMailOffer) {
    toast(`Neues Transferangebot im Postfach: ${newMailOffer.fromTeamName} bietet ${newMailOffer.fee} Mio. € für ${newMailOffer.playerName}!`);
  } else if (market.cpuTransfers.length) {
    toast(`${market.cpuTransfers.length} realistische CPU-Transfers abgeschlossen & Hijack-Radar aktualisiert!`);
  } else if (manual) {
    toast('Postfach, Hijack-Radar & laufende Transfer-Verhandlungen wurden aktualisiert.');
  }
}
async function createCareerFromSetup(form) {
  const data = new FormData(form);
  const currentRealPlayers = (state.players ?? []).filter((p) => (
    !p.isGeneratedTalent
    && !p.isLowerTierPlayer
    && !/tier\s?[23]\s+squad/i.test(String(p.ratingSource || ''))
  ));
  if (currentRealPlayers.length < 30) {
    await loadDefaultPlayerPool();
  }

  const name = String(data.get('leagueName') || 'Super League').trim() || 'Super League';
  const season = String(data.get('season') || '2026/27').trim() || '2026/27';
  const cfg = normalizeLeagueConfig({
    teamCount: Number(data.get('teamCount') ?? setupConfigTeamCount),
    tierCount: Number(data.get('tierCount') ?? setupConfigTierCount),
    startingBudget: Number(data.get('startingBudget') ?? setupConfigBudget),
    acquisitionMode: String(data.get('acquisitionMode') || setupConfigMode),
  });
  const wonderkidCount = Math.max(8, Math.min(32, Number(data.get('wonderkidCount') ?? setupConfigWonderkids) || 16));

  setupConfigTeamCount = cfg.teamCount;
  setupConfigTierCount = cfg.tierCount;
  setupConfigBudget = cfg.startingBudget;
  setupConfigMode = cfg.acquisitionMode;
  setupConfigWonderkids = wonderkidCount;

  const realPlayers = (state.players ?? []).filter((p) => !p.isGeneratedTalent);
  const usedIds = new Set(realPlayers.map((p) => p.id));
  const generatedTalents = generateRandomTalents(wonderkidCount, {
    seed: `${name}-${season}-${Date.now()}`,
    existingIds: usedIds,
  });
  state.players = [...realPlayers, ...generatedTalents];

  const normalizedRoomCode = String(setupRoomCode || 'SUPER-LEAGUE-26')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'SUPER-LEAGUE-26';

  const hostName = authState.account?.username || setupManagers[0]?.name || 'Admin';
  if (sharedReady) {
    try {
      const res = await authFetch('/api/career/create', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name,
          season,
          config: cfg,
          inviteCode: normalizedRoomCode,
          hostName,
          players: state.players,
        }),
      });
      const payload = await res.json();
      if (res.ok && payload?.ok) {
        if (payload.state) {
          state = payload.state;
          sharedRevision = payload.revision ?? sharedRevision;
          writeLocalStorageState(localStorage, KEY, state);
        } else if (payload.league) {
          state.league = payload.league;
        }
        setupBuilderOpen = false;
        lastCareerPhase = CAREER_PHASES.LOBBY_JOIN;
        await fetchAuthMe({ autoOpenForRemote: false });
        logAction('Karriere-Lobby eröffnet', `${name} · ${cfg.teamCount} Teams · ${cfg.tierCount} Tiers · ${cfg.startingBudget} Mio. EUR (${cfg.acquisitionMode})`);
        setView('setup');
        toast(`Karriere-Lobby eröffnet! Teile Code ${payload.inviteCode || normalizedRoomCode} oder klicke "Weiter zur Teamwahl".`);
        return;
      }
      if (payload?.error) {
        toast(payload.error);
        return;
      }
    } catch {
      // Offline fallback below
    }
  }

  state.league = createCareerInLobby({
    name,
    season,
    config: cfg,
    inviteCode: normalizedRoomCode,
    hostAccount: authState.account || { id: 'local-host', username: hostName, role: 'host' },
    allTeams: seedTeams,
    now: Date.now(),
  });
  setupBuilderOpen = false;
  lastCareerPhase = CAREER_PHASES.LOBBY_JOIN;
  logAction('Karriere-Lobby eröffnet (Lokal)', `${name} · ${cfg.teamCount} Teams · ${cfg.tierCount} Tiers · ${cfg.startingBudget} Mio. EUR`);
  save();
  setView('setup');
  toast('Karriere-Lobby eröffnet! Fahre fort zur Teamwahl.');
}

async function advanceCareerPhaseAction(targetPhase) {
  if (!state.league) return;
  if (sharedReady) {
    try {
      const res = await authFetch('/api/career/advance-phase', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ to: targetPhase }),
      });
      const payload = await res.json();
      if (res.ok && payload?.ok) {
        const prevPhase = getEffectiveCareerPhase();
        if (payload.state) {
          await applySharedState(payload.state);
        } else if (payload.league) {
          state.league = payload.league;
          writeLocalStorageState(localStorage, KEY, state);
          syncViewWithCareerPhase(prevPhase || '');
          render();
        }
        await fetchAuthMe({ autoOpenForRemote: false });
        const newPhase = payload.careerPhase || getEffectiveCareerPhase();
        toast(newPhase === CAREER_PHASES.TEAM_SELECT
          ? 'Phase 3 gestartet: Jetzt Clubs wählen!'
          : (newPhase === CAREER_PHASES.PRESEASON_BIDDING
            ? 'Pre-Season Bidding gestartet (Tag 1 · 1h Runde)!'
            : 'Pre-Season Snake Draft gestartet!'));
        return;
      }
      if (payload?.error) {
        toast(payload.error);
        return;
      }
    } catch {
      // Offline fallback below
    }
  }

  const prevPhase = getEffectiveCareerPhase();
  const res = targetPhase === CAREER_PHASES.TEAM_SELECT
    ? advanceToTeamSelect(state.league)
    : startPreseasonAcquisition(state.league, { now: Date.now() });
  if (!res.ok) return toast(res.error || 'Phasenwechsel fehlgeschlagen.');
  state.league = res.league;
  syncViewWithCareerPhase(prevPhase || '');
  save();
  render();
  toast(state.league.careerPhase === CAREER_PHASES.TEAM_SELECT
    ? 'Phase 3 gestartet: Jetzt Clubs wählen!'
    : (state.league.careerPhase === CAREER_PHASES.PRESEASON_BIDDING
      ? 'Pre-Season Bidding gestartet!'
      : 'Snake Draft gestartet!'));
}

async function startLeague(form, { autoDraft = false } = {}) {
  const data = new FormData(form);
  // Read current manager inputs from DOM to ensure any unsaved keystrokes are recorded
  root.querySelectorAll('[data-setup-manager-name]').forEach((inp) => {
    const idx = Number(inp.dataset.setupManagerName);
    if (setupManagers[idx]) {
      setupManagers[idx].name = inp.value.trim() || setupManagers[idx].name;
    }
  });
  root.querySelectorAll('[data-setup-manager-team]').forEach((sel) => {
    const idx = Number(sel.dataset.setupManagerTeam);
    if (setupManagers[idx]) {
      setupManagers[idx].teamId = sel.value;
    }
  });

  const selectedIds = [...root.querySelectorAll('[data-team-id]:checked')].map((input) => input.dataset.teamId);
  if (selectedIds.length !== 30) return toast('Für Schritt 1 müssen genau 30 Teams ausgewählt sein.');

  // Guarantee the 1,800 real FC 27 players are loaded before starting any Snake Draft
  const currentRealPlayers = (state.players ?? []).filter((p) => (
    !p.isGeneratedTalent
    && !p.isLowerTierPlayer
    && !/tier\s?[23]\s+squad/i.test(String(p.ratingSource || ''))
  ));
  if (currentRealPlayers.length < 30) {
    await loadDefaultPlayerPool();
  }

  const startingBudget = Math.max(80, Math.min(350, Number(data.get('startingBudget')) || 150));
  const wonderkidCount = Math.max(8, Math.min(32, Number(data.get('wonderkidCount')) || 16));

  const { teams, humanCount, adminName } = assignManagersToTeams(selectedIds, setupManagers, seedTeams, startingBudget);

  // Apply pre-draft club branding overrides (custom club name, short code, colors)
  for (const team of teams) {
    const brand = setupClubBranding[team.id];
    if (!brand) continue;
    if (typeof brand.name === 'string' && brand.name.trim().length >= 2) {
      team.name = brand.name.trim().slice(0, 45);
    }
    if (typeof brand.code === 'string' && /^[A-Za-z0-9]{2,5}$/.test(brand.code.trim())) {
      const cleanCode = brand.code.trim().toUpperCase();
      team.code = cleanCode;
      team.shortName = cleanCode;
    }
    if (typeof brand.primaryColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(brand.primaryColor.trim())) {
      team.primaryColor = brand.primaryColor.trim().toUpperCase();
    }
    if (typeof brand.secondaryColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(brand.secondaryColor.trim())) {
      team.secondaryColor = brand.secondaryColor.trim().toUpperCase();
    }
  }

  const name = String(data.get('leagueName')).trim() || 'Super League';
  const season = String(data.get('season')).trim() || '2026/27';
  const normalizedRoomCode = String(setupRoomCode || 'SUPER-LEAGUE-26')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'SUPER-LEAGUE-26';
  setupBuilderOpen = false;

  state.league = {
    name,
    season,
    adminName,
    teams,
    createdAt: new Date().toISOString(),
    onlineLobby: {
      networkRoomName: normalizedRoomCode,
    },
    draft: { order: shuffle(teams.map((team) => team.id)), picks: [] },
    match: null,
    matchHistory: [],
    calls: [],
    transfers: [],
    news: [],
    scouting: {},
    shortlists: {},
    contracts: {},
  };

  // Persist custom club logos uploaded during setup
  for (const [brandTeamId, brand] of Object.entries(setupClubBranding)) {
    if (brand?.customCrestUrl && state.league.teams.some((t) => t.id === brandTeamId)) {
      const crestRes = setClubCustomCrest(state.league, brandTeamId, brand.customCrestUrl);
      if (crestRes.ok && crestRes.league) {
        state.league = crestRes.league;
      }
    }
  }
  setupClubBranding = {};
  const initializedCal = ensureCalendar(state.league);
  if (!initializedCal.error && initializedCal.league) {
    state.league = initializedCal.league;
  }
  state.league = ensureLeagueTiers(state.league).league;
  ensureLeagueSyncSession(true);
  // Regenerate fresh wonderkids for the new league
  const realPlayers = (state.players ?? []).filter((p) => !p.isGeneratedTalent);
  const usedIds = new Set(realPlayers.map((p) => p.id));
  const generatedTalents = generateRandomTalents(wonderkidCount, {
    seed: `${name}-${season}-${Date.now()}`,
    existingIds: usedIds,
  });
  state.players = [...realPlayers, ...generatedTalents];

  const hostTeam = teams.find((t) => t.managerType === 'human' && t.managerName === adminName) || teams.find((t) => t.managerType === 'human') || teams[0];
  sessionStorage.setItem(`${SESSION_KEY}-manager`, hostTeam.id);
  logAction('Schritt 1 abgeschlossen · Liga erstellt', `${name} · 30 Teams · ${humanCount} menschliche Manager · ${generatedTalents.length} Zufalls-Wunderkinder`);
  const realPool = getRealDraftPool();
  if (autoDraft && realPool.length) {
    state.league.draft.picks = autoDraftAllPicks(state.league.teams, state.league.draft.order, [], realPool);
    finalizeCompletedDraft();
    logAction('Schritt 2 abgeschlossen · Auto-Draft', `Alle ${state.league.draft.picks.length} Spieler (30 pro Team) wurden im Snake Draft verteilt · Draft-Tab gesperrt`);
    save();
    toast(`Super League erstellt & ${state.league.draft.picks.length} Spieler gedraftet! Snake Draft abgeschlossen.`);
    setView('calendar');
    return;
  }
  save();
  toast('Schritt 1 bestätigt! Jetzt startet Schritt 2: Der Snake Draft.');
  setView('draft');
}
function resolvePickShirtNumber(league, team, player) {
  if (league && team?.id && player?.id) {
    try {
      const roster = getTeamRoster(league, team.id, state.players);
      const effectiveRoster = roster.some((entry) => entry && entry.id === player.id)
        ? roster
        : [...roster, player];
      const shirtNumbers = resolveTeamShirtNumbers(league, team.id, effectiveRoster);
      if (shirtNumbers && Number.isInteger(shirtNumbers[player.id])) {
        return shirtNumbers[player.id];
      }
    } catch { /* fallback to profile */ }
  }
  try {
    const profile = derivePesProfile(player, league);
    if (Number.isInteger(profile?.shirtNumber)) return profile.shirtNumber;
  } catch { /* fallback */ }
  return 10;
}

function setWalkoutOpenBodyState(isOpen) {
  const open = Boolean(isOpen);
  document.body?.classList?.toggle('is-walkout-open', open);
  const stadiumCanvas = document.querySelector('#stadium-motion-canvas');
  if (stadiumCanvas) stadiumCanvas.style.display = open ? 'none' : '';
  if (open) {
    try {
      if (document.querySelector('.sidebar-halftone-canvas')) {
        wakeSidebarHalftone(document)?.dispose?.();
      }
    } catch { /* optional background canvas */ }
  } else {
    try {
      wakeSidebarHalftone(document);
      syncActiveClubMenuTheme();
    } catch { /* optional background canvas */ }
  }
}

function addPick(player) {
  if (activeDraftWalkout || walkoutMountInFlight) return;
  const team = nextPick();
  if (!team || state.league.draft.picks.some((pick) => pick.playerId === player.id)) return;
  const pick = { playerId: player.id, playerName: player.name, position: player.position || 'CM', rating: player.rating, teamId: team.id, teamName: team.name, managerName: team.managerName, number: state.league.draft.picks.length + 1, round: Math.floor(state.league.draft.picks.length / 30) + 1, at: new Date().toISOString() };
  state.league.draft.picks.push(pick);
  logAction(team.managerType === 'cpu' ? 'CPU-Draftpick' : 'Draftpick', `${team.managerName} wählt ${player.name} für ${team.name}`);
  const realPool = getRealDraftPool();
  const draftComplete = isDraftComplete(state.league, realPool);
  const humanPick = team.managerType === 'human';
  if (draftComplete) finalizeCompletedDraft();
  if (humanPick) {
    const shirtNumber = resolvePickShirtNumber(state.league, team, player);
    const startedAt = Date.now();
    const activeWalkout = {
      id: `wk-${pick.number}-${pick.playerId}-${startedAt}`,
      pickNumber: pick.number,
      playerId: pick.playerId,
      teamId: team.id,
      shirtNumber,
      startedAt,
      durationMs: DRAFT_WALKOUT_DURATION_MS,
      triggeredBy: team.managerName || 'Manager',
    };
    state.league.draft.activeWalkout = activeWalkout;
    playedWalkoutIds.add(activeWalkout.id);
    stopCpuAutoDraftTimers();
    walkoutMountInFlight = true;
    // Save immediately BEFORE mounting the 3D scene so PUT /api/state is in flight before WebGL initializes.
    save();
    setTimeout(() => {
      walkoutMountInFlight = false;
      const started = showDraftWalkout(pick, player, team, {
        draftComplete,
        shirtNumber,
        initialElapsedMs: 0,
        broadcastBy: '',
        walkoutId: activeWalkout.id,
      });
      if (!started) {
        if (draftComplete) {
          toast('Snake Draft abgeschlossen! Der Draft-Tab ist nun geschlossen.');
          setView('calendar');
        } else {
          render();
        }
      }
    }, 0);
    return;
  }
  save();
  if (draftComplete) {
    toast('Snake Draft abgeschlossen! Der Draft-Tab ist nun geschlossen.');
    setView('calendar');
    return;
  }
  render();
}

// FIFA 21 style 3D tunnel walkout for every human draft pick (local or synchronized broadcast).
function showDraftWalkout(
  pick,
  player,
  team,
  {
    draftComplete = false,
    shirtNumber = null,
    initialElapsedMs = 0,
    broadcastBy = '',
    walkoutId = '',
  } = {},
) {
  const rootEl = document.querySelector('#draft-walkout-root');
  if (!rootEl) return false;
  stopCpuAutoDraftTimers();
  if (activeDraftWalkout) {
    const previous = activeDraftWalkout;
    activeDraftWalkout = null;
    activeDraftWalkoutId = '';
    try { previous.close(); } catch { /* ignore */ }
  }
  const resolvedShirtNumber = Number.isInteger(Number(shirtNumber)) && Number(shirtNumber) > 0
    ? Number(shirtNumber)
    : resolvePickShirtNumber(state.league, team, player);
  const safeInitialElapsedMs = Math.max(0, Number(initialElapsedMs) || 0);
  const safeBroadcastBy = String(broadcastBy || '').trim();
  const currentWalkoutId = String(walkoutId || '').trim();
  try {
    let overlayHandle = null;
    activeDraftWalkoutId = currentWalkoutId;
    setWalkoutOpenBodyState(true);
    overlayHandle = mountDraftWalkoutOverlay(rootEl, {
      pick,
      player,
      team,
      league: state.league,
      shirtNumber: resolvedShirtNumber,
      initialElapsedMs: safeInitialElapsedMs,
      broadcastBy: safeBroadcastBy,
      onClose: () => {
        if (currentWalkoutId) dismissedWalkoutIds.add(currentWalkoutId);
        if (activeDraftWalkout !== overlayHandle) return;
        activeDraftWalkout = null;
        activeDraftWalkoutId = '';
        setWalkoutOpenBodyState(false);
        if (draftComplete) {
          toast('Snake Draft abgeschlossen! Der Draft-Tab ist nun geschlossen.');
          setView('calendar');
        } else if (currentView === 'draft') {
          refreshDraftWithoutFlicker();
        } else {
          render();
        }
      },
    });
    activeDraftWalkout = overlayHandle;
    wirePlayerFaceFallbacks(rootEl);
    wireClubCrestFallbacks(rootEl);
    return true;
  } catch (error) {
    console.error('Draft-Walkout konnte nicht gestartet werden', error);
    if (currentWalkoutId) dismissedWalkoutIds.add(currentWalkoutId);
    activeDraftWalkout = null;
    activeDraftWalkoutId = '';
    setWalkoutOpenBodyState(false);
    rootEl.innerHTML = '';
    return false;
  }
}

function replayDraftWalkoutByPickNumber(pickNum) {
  if (!state.league?.draft?.picks?.length) return;
  const pick = state.league.draft.picks.find((p) => Number(p.number) === Number(pickNum));
  if (!pick) return;
  const team = state.league.teams.find((t) => t.id === pick.teamId) || { id: pick.teamId, name: pick.teamName, managerName: pick.managerName };
  const player = state.players.find((p) => p.id === pick.playerId) || { id: pick.playerId, name: pick.playerName, position: pick.position, rating: pick.rating, club: pick.teamName };
  const shirtNumber = resolvePickShirtNumber(state.league, team, player);
  showDraftWalkout(pick, player, team, {
    draftComplete: false,
    shirtNumber,
    initialElapsedMs: 0,
    broadcastBy: '',
  });
}

function checkSynchronizedDraftWalkout() {
  if (activeDraftWalkout || walkoutMountInFlight || titleScreenOpen) return false;
  const league = state.league;
  const wk = league?.draft?.activeWalkout;
  if (!wk || !wk.id || playedWalkoutIds.has(wk.id)) return false;
  const startedAt = Number(wk.startedAt || 0);
  if (!Number.isFinite(startedAt) || startedAt <= 0) return false;
  const ageMs = Date.now() - startedAt;
  if (ageMs >= DRAFT_WALKOUT_SYNC_WINDOW_MS || ageMs < -30000) return false;

  const picks = Array.isArray(league.draft?.picks) ? league.draft.picks : [];
  const pick = picks.find((p) => Number(p.number) === Number(wk.pickNumber) || p.playerId === wk.playerId) || {
    number: Number(wk.pickNumber) || Math.max(1, picks.length),
    round: Math.floor((Math.max(1, Number(wk.pickNumber) || picks.length) - 1) / 30) + 1,
    playerId: wk.playerId,
    teamId: wk.teamId,
    managerName: wk.triggeredBy || 'Manager',
  };
  const team = (league.teams || []).find((t) => t.id === (wk.teamId || pick.teamId))
    || { id: wk.teamId || pick.teamId, name: pick.teamName || 'Verein', managerName: wk.triggeredBy || pick.managerName || 'Manager' };
  const player = (state.players || []).find((p) => p.id === (wk.playerId || pick.playerId))
    || { id: wk.playerId || pick.playerId, name: pick.playerName || 'Spieler', position: pick.position || 'CM', rating: pick.rating || 80, club: team.name };

  playedWalkoutIds.add(wk.id);
  const initialElapsedMs = Math.max(0, ageMs);
  const shirtNumber = Number.isInteger(Number(wk.shirtNumber)) && Number(wk.shirtNumber) > 0
    ? Number(wk.shirtNumber)
    : resolvePickShirtNumber(league, team, player);
  const draftComplete = isDraftComplete(league, getRealDraftPool());
  return showDraftWalkout(pick, player, team, {
    draftComplete,
    shirtNumber,
    initialElapsedMs,
    broadcastBy: wk.triggeredBy || team.managerName || 'Manager',
    walkoutId: wk.id,
  });
}

function refreshDraftWithoutFlicker() {
  if (currentView !== 'draft' || !root) {
    render();
    return;
  }
  const prevOrderScroll = root.querySelector('.order-list')?.scrollTop ?? 0;
  const prevWinY = window.scrollY;
  root.classList.add('is-live-draft-tick');
  root.innerHTML = renderDraft();
  wirePlayerFaceFallbacks(document);
  wireClubCrestFallbacks(document);
  mountReactBitsFx(root);
  syncNotificationsUi();
  startPesHeadlineAutoplay();
  mountSuperdesignUI(root);
  const nextOrderList = root.querySelector('.order-list');
  if (nextOrderList) {
    nextOrderList.scrollTop = prevOrderScroll;
    const currentRow = nextOrderList.querySelector('.order-item.current');
    if (currentRow) {
      const listRect = nextOrderList.getBoundingClientRect?.();
      const rowRect = currentRow.getBoundingClientRect?.();
      const rowTop = listRect && rowRect && listRect.height > 0
        ? (rowRect.top - listRect.top) + nextOrderList.scrollTop
        : (currentRow.offsetParent === nextOrderList
          ? currentRow.offsetTop
          : Math.max(0, currentRow.offsetTop - nextOrderList.offsetTop));
      const rowBottom = rowTop + (rowRect?.height || currentRow.offsetHeight);
      if (rowTop < nextOrderList.scrollTop) {
        nextOrderList.scrollTop = rowTop;
      } else if (rowBottom > nextOrderList.scrollTop + nextOrderList.clientHeight) {
        nextOrderList.scrollTop = rowBottom - nextOrderList.clientHeight;
      }
    }
  }
  if (window.scrollY !== prevWinY) {
    window.scrollTo({ top: prevWinY, left: window.scrollX, behavior: 'auto' });
  }
  requestAnimationFrame(() => {
    root.classList.remove('is-live-draft-tick');
  });
  syncDraftPollTimer();
  syncCpuAutoDraftTimer();
}

// Automatic CPU draft: strictly admin/host drives CPU picks at the selected cadence (1s / 3s / 5s, default 3s).
function canHostDriveCpuDraft(team) {
  if (!team || team.managerType !== 'cpu' || !state.league) return false;
  const manager = activeManager();
  if (!manager) return false;
  if (state.league.adminName) {
    return canManagerSimulateCpu(team, manager, state.league.adminName);
  }
  return isLeagueHost(state.league, manager.id);
}
function getBlockingActiveWalkoutRemainingMs() {
  const wk = state.league?.draft?.activeWalkout;
  if (!wk || !wk.id || dismissedWalkoutIds.has(wk.id)) return 0;
  const startedAt = Number(wk.startedAt || 0);
  if (!Number.isFinite(startedAt) || startedAt <= 0) return 0;
  const durationMs = Math.max(1000, Math.min(DRAFT_WALKOUT_SYNC_WINDOW_MS, Number(wk.durationMs) || DRAFT_WALKOUT_DURATION_MS));
  const elapsed = Date.now() - startedAt;
  if (elapsed < -5000 || elapsed >= durationMs) return 0;
  return Math.max(0, durationMs - Math.max(0, elapsed));
}
function canRunCpuAutoDraft() {
  if (currentView !== 'draft' || titleScreenOpen || activeDraftWalkout || walkoutMountInFlight || cpuAutoDraftPaused) return false;
  if (!state.league?.draft) return false;
  if (getBlockingActiveWalkoutRemainingMs() > 0) return false;
  if (isDraftComplete(state.league, getRealDraftPool())) return false;
  return canHostDriveCpuDraft(nextPick());
}
function stopCpuAutoDraftTimers() {
  if (cpuAutoDraftTimerId) clearTimeout(cpuAutoDraftTimerId);
  if (cpuAutoDraftTickId) clearInterval(cpuAutoDraftTickId);
  if (cpuAutoDraftWalkoutWaitId) clearTimeout(cpuAutoDraftWalkoutWaitId);
  cpuAutoDraftTimerId = null;
  cpuAutoDraftTickId = null;
  cpuAutoDraftWalkoutWaitId = null;
  cpuAutoDraftNextAt = 0;
  cpuAutoDraftScheduledPickCount = -1;
}
function updateCpuAutoDraftCountdown() {
  const el = document.querySelector('#cpu-autodraft-countdown');
  if (!el || !cpuAutoDraftNextAt) return;
  el.textContent = `${Math.max(1, Math.ceil((cpuAutoDraftNextAt - Date.now()) / 1000))}s`;
}
function syncCpuAutoDraftTimer() {
  if (!canRunCpuAutoDraft()) {
    const walkoutWaitMs = (!activeDraftWalkout && !cpuAutoDraftPaused && currentView === 'draft' && !titleScreenOpen)
      ? getBlockingActiveWalkoutRemainingMs()
      : 0;
    stopCpuAutoDraftTimers();
    if (walkoutWaitMs > 0) {
      cpuAutoDraftWalkoutWaitId = setTimeout(() => {
        cpuAutoDraftWalkoutWaitId = null;
        syncCpuAutoDraftTimer();
      }, walkoutWaitMs + 60);
    }
    return;
  }
  const count = state.league.draft.picks.length;
  if (cpuAutoDraftTimerId && cpuAutoDraftScheduledPickCount === count) {
    updateCpuAutoDraftCountdown();
    return;
  }
  stopCpuAutoDraftTimers();
  const effectiveDelayMs = CPU_AUTO_DRAFT_SPEED_OPTIONS.includes(cpuAutoDraftMs) ? cpuAutoDraftMs : DEFAULT_CPU_AUTO_DRAFT_MS;
  cpuAutoDraftScheduledPickCount = count;
  cpuAutoDraftNextAt = Date.now() + effectiveDelayMs;
  cpuAutoDraftTickId = setInterval(updateCpuAutoDraftCountdown, 200);
  cpuAutoDraftTimerId = setTimeout(executeSingleCpuAutoPick, effectiveDelayMs);
  updateCpuAutoDraftCountdown();
}
function executeSingleCpuAutoPick() {
  stopCpuAutoDraftTimers();
  if (!canRunCpuAutoDraft()) return;
  const team = nextPick();
  const picks = state.league.draft.picks;
  const player = chooseBalancedCpuPick(team, picks, getRealDraftPool());
  if (!player) return;
  picks.push({ playerId: player.id, playerName: player.name, position: player.position || 'CM', rating: player.rating, teamId: team.id, teamName: team.name, managerName: team.managerName, number: picks.length + 1, round: Math.floor(picks.length / 30) + 1, at: new Date().toISOString() });
  logAction('CPU-Draftpick', `${team.managerName} wählt ${player.name} für ${team.name}`);
  if (isDraftComplete(state.league, getRealDraftPool())) {
    finalizeCompletedDraft();
    save();
    toast('Snake Draft abgeschlossen! Der Draft-Tab ist nun geschlossen.');
    setView('calendar');
    return;
  }
  save();
  refreshDraftWithoutFlicker();
}
function setCpuAutoDraftSpeed(rawSpeedMs) {
  const parsed = Number(rawSpeedMs);
  if (!CPU_AUTO_DRAFT_SPEED_OPTIONS.includes(parsed)) return;
  cpuAutoDraftMs = parsed;
  stopCpuAutoDraftTimers();
  refreshDraftWithoutFlicker();
}
function toggleCpuAutoDraft() {
  cpuAutoDraftPaused = !cpuAutoDraftPaused;
  stopCpuAutoDraftTimers();
  refreshDraftWithoutFlicker();
}
function simulateCpuPick() {
  const team = nextPick();
  if (!canHostDriveCpuDraft(team)) return toast('Nur der Host darf CPU-Picks simulieren.');
  const realPool = getRealDraftPool();
  const previousCount = state.league.draft.picks.length;
  const picks = simulateCpuPicksUntilHumanTurn(state.league.teams, state.league.draft.order, state.league.draft.picks, realPool);
  if (picks.length === previousCount) return toast('Keine CPU-Auswahl möglich.');
  const added = picks.slice(previousCount);
  state.league.draft.picks = picks;
  for (const pick of added) logAction('CPU-Draftpick', `${pick.managerName} wählt ${pick.playerName} für ${pick.teamName}`);
  if (isDraftComplete(state.league, realPool)) {
    finalizeCompletedDraft();
    save();
    toast('Snake Draft abgeschlossen! Der Draft-Tab ist nun geschlossen.');
    setView('calendar');
    return;
  }
  save(); render();
  toast(`${added.length} CPU-Pick${added.length === 1 ? '' : 's'} simuliert.`);
}
function autoDraftAll() {
  if (!state.league) return toast('Erstelle zuerst eine Liga.');
  if (!canManagerAutoDraft(activeManager(), state.league.adminName)) return toast('Nur der Host darf den kompletten Auto-Draft ausführen.');
  const realPool = getRealDraftPool();
  if (!realPool.length) return toast('Noch kein Spielerpool geladen.');
  const previousCount = state.league.draft.picks.length;
  const picks = autoDraftAllPicks(state.league.teams, state.league.draft.order, state.league.draft.picks, realPool);
  const addedCount = picks.length - previousCount;
  if (!addedCount) return toast('Alle 30 Teams haben bereits 30 Spieler gedraftet.');
  state.league.draft.picks = picks;
  finalizeCompletedDraft();
  logAction('Auto-Draft abgeschlossen', `${addedCount} Picks automatisch verteilt · ${picks.length} Spieler in 30 Kadern (30 pro Team)`);
  save();
  toast(`Auto-Draft abgeschlossen: Alle 30 Teams haben 30 Spieler! Snake-Draft-Tab wurde geschlossen.`);
  setView('calendar');
}
function importCsvFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const players = parseRosterCsv(reader.result);
      if (!players.length) throw new Error('CSV enthält keine Spielerzeilen.');
      if (csvImportMode === 'replace' && state.league?.draft?.picks?.length) return toast('Ein laufender Draft bleibt erhalten. Nutze „Spieler hinzufügen“, um neue Spieler anzuhängen.');
      const previousCount = state.players.length;
      const nextPlayers = csvImportMode === 'append' ? mergeRosterPools(state.players, players) : players;
      const addedCount = nextPlayers.length - previousCount;
      if (csvImportMode === 'append' && !addedCount) return toast('Die CSV enthält keine neuen Spieler, die noch nicht im Draftpool sind.');
      state.players = nextPlayers;
      const isFc27Import = players.some((player) => /fc\s?27/i.test(String(player.ratingSource || '')));
      state.playerPoolSource = csvImportMode === 'append'
        ? `${state.playerPoolSource || (isFc27Import ? 'EA SPORTS FC 27 ratings' : 'custom')}+custom`
        : (isFc27Import ? 'EA SPORTS FC 27 ratings' : 'custom');
      logAction(csvImportMode === 'append' ? 'Spielerpool erweitert' : 'Spielerpool importiert', `${csvImportMode === 'append' ? `${addedCount} neue Spieler ergänzt · ` : ''}${nextPlayers.length} von maximal ${MAX_DRAFT_POOL} Spielern`);
      save();
      toast(csvImportMode === 'append' ? `${addedCount} neue Spieler ergänzt.` : `${players.length} Spieler für den Draft importiert.`);
      render();
    } catch (error) { toast(error.message); }
  };
  reader.onerror = () => toast('Die CSV-Datei konnte nicht gelesen werden.');
  reader.readAsText(file, 'utf-8');
}
function addCustomTeam() {
  const nameInput = root.querySelector('#custom-team-name');
  const replaceSelect = root.querySelector('#replace-team');
  const name = nameInput.value.trim();
  if (!name) return toast('Gib zuerst einen Namen für dein eigenes Team ein.');
  const replacement = seedTeams.find((team) => team.id === replaceSelect.value);
  const selection = root.querySelector(`[data-team-id="${replacement?.id}"]`);
  if (!selection?.checked) return toast('Wähle einen aktuell ausgewählten Club zum Ersetzen.');
  const replacementName = replacement.name;
  replacement.name = name;
  replacement.league = 'Eigenes Team';
  replacement.custom = true;
  const card = selection.closest('.team-option');
  const label = card.querySelector('label');
  label.querySelector('.crest').textContent = initials(name);
  label.querySelector('.club-name').textContent = name;
  label.querySelector('.league-name').textContent = 'Eigenes Team';
  card.dataset.replaced = replacementName;
  nameInput.value = '';
  toast(`${name} ersetzt ${replacementName} im Team-Pool.`);
}
function downloadTemplate() {
  const content = 'player_name,club,position,overall,coach\n"Sample Player",Arsenal,CM,85,"Coach Name"\n';
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  link.download = 'career-roster-template.csv';
  link.click();
  URL.revokeObjectURL(link.href);
}
function saveCalendarFixtureScore(form) {
  const manager = activeManager();
  const inputs = [...form.querySelectorAll('[aria-label^="Tore "]')];
  const homeScore = Number(inputs[0]?.value);
  const awayScore = Number(inputs[1]?.value);
  const allowOverwrite = form.dataset.allowOverwrite === 'true';
  const previousLeague = structuredClone(state.league);
  const result = recordHumanFixtureResult(state.league, form.dataset.fixtureId, homeScore, awayScore, {
    managerTeamId: manager?.id,
    allowOverwrite,
  });
  if (result.error) return toast(result.error);
  const home = result.league.teams.find((team) => team.id === result.fixture.homeId);
  const away = result.league.teams.find((team) => team.id === result.fixture.awayId);
  let nextLeague = detectSimulationNewsEvents(previousLeague, result.league);
  if (home && away && homeScore !== awayScore) {
    const slanderPost = buildMatchDefeatSlanderPost(result.fixture, home, away, state.league.draftPicks ?? []);
    if (slanderPost) nextLeague = appendNewsEvent(nextLeague, slanderPost);
  }
  nextLeague = appendNewsEvent(nextLeague, {
    id: `human-fixture-${result.fixture.id}-${homeScore}-${awayScore}-${result.edited ? 'edit' : 'new'}`,
    type: 'human-match-result',
    homeTeamId: home?.id,
    homeTeamName: home?.name,
    awayTeamId: away?.id,
    awayTeamName: away?.name,
    homeScore,
    awayScore,
    round: result.fixture.round,
    createdAt: new Date().toISOString(),
  });
  state.league = nextLeague;
  logAction(result.edited ? 'Menschenspiel bearbeitet' : 'Menschenspiel eingetragen', `${home?.name} ${homeScore}:${awayScore} ${away?.name} (ST ${result.fixture.round})`);
  save(); render(); toast(result.edited ? 'Ergebnis wurde im Saisonkalender aktualisiert.' : 'Ergebnis im gemeinsamen Saisonkalender gespeichert.');
}
function stopLiveCalendarSimulation() {
  isSimulatingCalendarLive = false;
  if (liveCalendarSimTimer) {
    clearInterval(liveCalendarSimTimer);
    liveCalendarSimTimer = null;
  }
}

function syncCareerSystemsOnDateAdvance(previousDate, nextDate) {
  if (!state.league || !nextDate) return;
  const prevMs = previousDate ? Date.parse(`${String(previousDate).slice(0, 10)}T00:00:00Z`) : NaN;
  const nextMs = Date.parse(`${String(nextDate).slice(0, 10)}T00:00:00Z`);
  const daysPassed = Number.isFinite(prevMs) && Number.isFinite(nextMs)
    ? Math.max(0, Math.round((nextMs - prevMs) / 86_400_000))
    : 1;

  // 1. Advance multi-week European Scouting assignments in exact lockstep with simulated calendar days!
  const scoutRes = advanceScoutingAssignments(state.league, {
    currentDate: nextDate,
    allPlayers: state.players || [],
  });
  if (scoutRes?.league) state.league = scoutRes.league;
  if (scoutRes?.completedAssignments?.length) {
    logAction('Scouting-Auftrag abgeschlossen', `${scoutRes.completedAssignments.length} Europa-Scouting-Bericht(e) im TransferHub verfügbar`);
  }

  // 1b. Resolve pending FM scout contract offers & CPU poaching attempts
  const scoutContractRes = advanceScoutContractsAndOffers(state.league, { currentDate: nextDate });
  if (scoutContractRes?.league) state.league = scoutContractRes.league;
  if (scoutContractRes?.resolvedOffers?.length) {
    logAction('Scout-Verträge ausgewertet', `${scoutContractRes.resolvedOffers.length} Scout-Verhandlung(en) am Spieltag ${nextDate} entschieden`);
  }
  if (scoutContractRes?.newCpuPoachOffers?.length) {
    logAction('Scout-Abwerbeversuch', `${scoutContractRes.newCpuPoachOffers[0].fromTeamName} will deinen Scout ${scoutContractRes.newCpuPoachOffers[0].scoutName} abwerben`);
  }

  // 2. Pending transfer responses & leaks
  const pendingTx = processPendingTransferResponses(state.league, nextDate);
  if (pendingTx?.league) state.league = pendingTx.league;
  if (pendingTx?.resolvedDeals?.length) {
    logAction('Transfer-Antworten eingetroffen', `${pendingTx.resolvedDeals.length} ausstehende Verhandlung(en) beantwortet`);
  }
  if (pendingTx?.leakedDeals?.length) {
    logAction('Transfer-News durchgesickert', `${pendingTx.leakedDeals.length} laufende Verhandlung(en) geleakt — Hijack-Gefahr!`);
  }

  // 3. Morale, Kerngruppen & Bonus Clauses
  if (daysPassed > 0) {
    const moraleRes = evaluateAllTeamsMorale(state.league, { currentDate: nextDate, allPlayers: state.players || [] });
    if (moraleRes?.league) state.league = moraleRes.league;
    const monthKey = String(nextDate).slice(0, 7);
    const dynMap = state.league.playerDynamics || {};
    const playersById = new Map((state.players || []).map((p) => [p.id, p]));
    const teamsById = new Map((state.league.teams || []).map((t) => [t.id, t]));
    for (const pick of (state.league.draft?.picks || [])) {
      const dyn = dynMap[pick?.playerId];
      if (!dyn || Number(dyn.morale ?? 75) > 34) continue;
      const p = playersById.get(pick.playerId);
      const t = teamsById.get(pick.teamId);
      if (!p || !t) continue;
      state.league = appendNewsEvent(state.league, {
        id: `morale-crisis-${p.id}-${monthKey}`,
        type: 'morale-crisis',
        playerId: p.id,
        playerName: p.name,
        teamId: t.id,
        teamName: t.name,
        teamIds: [t.id],
        text: `Kabinen-Unruhe bei ${t.name}: ${p.name} zeigt sich unzufrieden (Moral ${Math.round(Number(dyn.morale))}/100) und fordert mehr Perspektive. #Moral #Kabine`,
        createdAt: `${nextDate}T14:00:00Z`,
      });
      break;
    }
    for (const team of state.league.teams ?? []) {
      const sgRes = tickSocialGroups(state.league, team.id, { daysPassed });
      if (sgRes?.league) state.league = sgRes.league;
    }
    const bonusRes = evaluateActiveBonusClauses(state.league);
    if (bonusRes?.league) state.league = bonusRes.league;
  }
}

function simulateCalendarDate(explicitTargetDate = '') {
  if (getHumanManagerTeams(state.league).length > 1) {
    return toast('In einer Mehrspieler-Liga läuft der Tagesfortschritt über die Synchronisationsleiste.');
  }
  const manager = activeManager();
  if (!canAdminSimulate(state.league, manager?.id)) return toast('Nur der Liga-Admin darf die Simulation starten.');
  const targetInput = document.querySelector('#calendar-target-date');
  let targetDate = explicitTargetDate || targetInput?.value || selectedCalendarDate;
  const currentIso = state.league?.currentDate;

  // Fallback if targetDate is empty or in the past: auto-target next uncompleted matchday
  if (!targetDate || (currentIso && targetDate < currentIso)) {
    const uncompletedToday = (state.league?.schedule ?? []).some((f) => f.date === currentIso && f.status !== 'completed');
    if (uncompletedToday) {
      targetDate = currentIso;
    } else {
      const nextFixture = (state.league?.schedule ?? []).find((f) => f.date > currentIso && f.status !== 'completed');
      targetDate = nextFixture ? nextFixture.date : currentIso;
    }
  }

  const previousLeague = structuredClone(state.league);
  const result = simulateThroughDate(state.league, targetDate, {
    actorTeamId: manager?.id,
    playerPool: state.players,
  });
  if (result.error) {
    stopLiveCalendarSimulation();
    if (result.stoppedAtDate) selectedCalendarDate = result.stoppedAtDate;
    render();
    return toast(result.error);
  }
  state.league = detectSimulationNewsEvents(previousLeague, result.league);
  selectedCalendarDate = result.summary.currentDate || targetDate;
  state.league = simulateLowerTiersThroughDate(state.league, selectedCalendarDate).league;
  syncCareerSystemsOnDateAdvance(currentIso, selectedCalendarDate);
  logAction('Kalender simuliert', `Bis ${selectedCalendarDate}: ${result.summary.simulatedCount} Spiele simuliert`);
  runCpuTransferMarket({ manual: false });
  save(); render();
  toast(`${result.summary.simulatedCount} Spiele bis ${selectedCalendarDate} erfolgreich simuliert.`);
}

function toggleLiveCalendarSimulation() {
  if (getHumanManagerTeams(state.league).length > 1) {
    return toast('In einer Mehrspieler-Liga läuft der Tagesfortschritt über die Synchronisationsleiste.');
  }
  const manager = activeManager();
  if (!canAdminSimulate(state.league, manager?.id)) return toast('Nur der Liga-Admin darf die Live-Simulation steuern.');
  if (isSimulatingCalendarLive) {
    stopLiveCalendarSimulation();
    render();
    toast('Live-Simulation pausiert.');
    return;
  }

  const targetInput = document.querySelector('#calendar-target-date');
  const lastDate = state.league?.schedule?.at(-1)?.date || state.league?.currentDate;
  let finalTarget = targetInput?.value || selectedCalendarDate || lastDate;
  if (!finalTarget || finalTarget <= state.league.currentDate) {
    finalTarget = lastDate;
  }

  isSimulatingCalendarLive = true;
  render();

  liveCalendarSimTimer = setInterval(() => {
    if (!state.league || !isSimulatingCalendarLive) {
      stopLiveCalendarSimulation();
      return;
    }
    const stepDate = getNextCalendarStepDate(state.league, finalTarget);
    if (!stepDate || stepDate <= state.league.currentDate) {
      stopLiveCalendarSimulation();
      render();
      toast('Zieldatum der Live-Simulation erreicht.');
      return;
    }
    const previousLeague = structuredClone(state.league);
    const stepResult = simulateThroughDate(state.league, stepDate, {
      actorTeamId: activeManager()?.id,
      playerPool: state.players,
    });
    if (stepResult.error) {
      stopLiveCalendarSimulation();
      render();
      toast(stepResult.error);
      return;
    }
    const prevLiveDate = state.league.currentDate;
    state.league = detectSimulationNewsEvents(previousLeague, stepResult.league);
    selectedCalendarDate = stepResult.summary.currentDate;
    state.league = simulateLowerTiersThroughDate(state.league, selectedCalendarDate).league;
    syncCareerSystemsOnDateAdvance(prevLiveDate, selectedCalendarDate);
    if (stepResult.summary.simulatedCount > 0) {
      logAction('Live-Simulation Spieltag', `${selectedCalendarDate}: ${stepResult.summary.simulatedCount} Spiele berechnet`);
    }
    if (selectedCalendarDate >= finalTarget) {
      stopLiveCalendarSimulation();
      save();
      render();
      toast(`Live-Simulation bis ${selectedCalendarDate} abgeschlossen.`);
      return;
    }
    save();
    render();
  }, liveSimSpeedMs);
}

function simulateSingleDay() {
  if (getHumanManagerTeams(state.league).length > 1) {
    return toast('In einer Mehrspieler-Liga läuft der Tagesfortschritt über die Synchronisationsleiste.');
  }
  const manager = activeManager();
  if (!canAdminSimulate(state.league, manager?.id)) return toast('Nur der Liga-Admin darf den Kalender fortschreiben.');
  const currentIso = state.league?.currentDate;
  if (!currentIso) return toast('Kein Kalenderstand vorhanden.');
  // Add 1 day
  const d = new Date(`${currentIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  const nextDay = d.toISOString().slice(0, 10);
  simulateCalendarDate(nextDay);
}

function simulateMonthStep() {
  if (getHumanManagerTeams(state.league).length > 1) {
    return toast('In einer Mehrspieler-Liga läuft der Tagesfortschritt über die Synchronisationsleiste.');
  }
  const manager = activeManager();
  if (!canAdminSimulate(state.league, manager?.id)) return toast('Nur der Liga-Admin darf den Kalender fortschreiben.');
  const currentIso = state.league?.currentDate;
  if (!currentIso) return toast('Kein Kalenderstand vorhanden.');
  // Add 30 days
  const d = new Date(`${currentIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 30);
  const nextMonth = d.toISOString().slice(0, 10);
  const lastDate = state.league?.schedule?.at(-1)?.date || nextMonth;
  const target = nextMonth > lastDate ? lastDate : nextMonth;
  simulateCalendarDate(target);
}

function stepToNextMatchday() {
  if (getHumanManagerTeams(state.league).length > 1) {
    return toast('In einer Mehrspieler-Liga läuft der Tagesfortschritt über die Synchronisationsleiste.');
  }
  const manager = activeManager();
  if (!canAdminSimulate(state.league, manager?.id)) return toast('Nur der Liga-Admin darf zum nächsten Spieltag springen.');
  const currentIso = state.league?.currentDate;
  const uncompletedToday = (state.league?.schedule ?? []).find((f) => f.date === currentIso && f.status !== 'completed');
  if (uncompletedToday) {
    return simulateCalendarDate(currentIso);
  }
  const nextFixture = (state.league?.schedule ?? []).find((f) => f.date > currentIso && f.status !== 'completed');
  if (!nextFixture) return toast('Alle Spieltage der Saison sind bereits abgeschlossen.');
  simulateCalendarDate(nextFixture.date);
}
function updateLeague(result, logMeta = null) {
  if (result.error) return toast(result.error);
  const previous = structuredClone(state);
  state.league = result.league;
  if (logMeta) logAction(logMeta.action, logMeta.detail);
  save(); render();
  announceNewTransfer(previous, state);
}
function handleOfferSubmission(callId, playerId, fee) {
  const manager = activeManager();
  if (!manager || !state.league) return;
  const result = submitOffer(state.league, callId, manager.id, { playerId, fee });
  if (result.error) return toast(result.error);
  const isCounter = (result.call.offers?.length ?? 0) > 1;
  let nextLeague = result.league;
  if (isCounter) {
    nextLeague = appendNewsEvent(nextLeague, {
      id: `counter-${result.offer.id}`,
      type: 'offer-countered',
      playerName: result.offer.playerName,
      sellerTeamId: result.offer.sellerTeamId,
      sellerTeamName: result.sellerName,
      buyerTeamId: result.offer.buyerTeamId,
      buyerTeamName: result.buyerName,
      fee: result.offer.fee,
      createdAt: result.offer.createdAt,
    });
  }
  state.league = nextLeague;
  logAction(isCounter ? 'Gegenangebot gesendet' : 'Transferangebot gesendet', `${result.offer.playerName}: ${Number(result.offer.fee).toLocaleString('de-DE')} Mio. (${result.sellerName} → ${result.buyerName})`);
  save(); render();

  const otherId = manager.id === result.call.callerTeamId ? result.call.targetTeamId : result.call.callerTeamId;
  const otherTeam = state.league.teams.find((t) => t.id === otherId);
  if (otherTeam?.managerType === 'cpu' && !onlineManagerIds.includes(otherId)) {
    setTimeout(() => {
      const liveCall = state.league?.calls?.find((c) => c.id === callId);
      const pendingOffer = liveCall?.offers?.at(-1);
      if (!liveCall || liveCall.status !== 'negotiating' || !pendingOffer || pendingOffer.status !== 'pending' || pendingOffer.fromTeamId !== manager.id) return;
      const pick = state.league.draft?.picks?.find((p) => p.playerId === pendingOffer.playerId);
      const sellerRosterCount = (state.league.draft?.picks ?? []).filter((p) => p.teamId === pendingOffer.sellerTeamId).length;
      const humanOffersCount = (liveCall.offers ?? []).filter((o) => o.fromTeamId === manager.id).length;
      const cpuEval = evaluateCpuOfferResponse({
        playerRating: pick?.rating ?? 80,
        position: pick?.position ?? 'CM',
        fee: pendingOffer.fee,
        sellerRosterCount,
        offerRound: humanOffersCount,
        requireMultiRound: true,
      });
      if (cpuEval.decision === 'accept') {
        if (!isTransferWindowOpen(state.league.currentDate)) {
          toast(`${otherTeam.name} stimmt den Konditionen zu — der Abschluss ist ab Öffnung des Transferfensters möglich.`);
          return;
        }
        const accepted = acceptOffer(state.league, callId, otherId);
        if (!accepted.error) {
          const previous = structuredClone(state);
          state.league = appendNewsEvent(accepted.league, {
            id: `transfer-${accepted.transfer.callId}-${accepted.transfer.playerId}`,
            type: 'transfer-completed',
            playerName: accepted.transfer.playerName,
            sellerTeamId: accepted.transfer.sellerTeamId,
            sellerTeamName: accepted.transfer.sellerTeamName,
            buyerTeamId: accepted.transfer.buyerTeamId,
            buyerTeamName: accepted.transfer.buyerTeamName,
            fee: accepted.transfer.fee,
            createdAt: accepted.transfer.signedAt,
          });
          logAction('Transfer abgeschlossen', `${accepted.transfer.playerName} wechselt für ${Number(accepted.transfer.fee).toLocaleString('de-DE')} Mio. von ${accepted.transfer.sellerTeamName} zu ${accepted.transfer.buyerTeamName}`);
          save(); render();
          showSigningAnimation(accepted.transfer, state.league);
          announceNewTransfer(previous, state);
        }
      } else if (cpuEval.decision === 'counter') {
        const countered = submitOffer(state.league, callId, otherId, { playerId: pendingOffer.playerId, fee: cpuEval.counterFee });
        if (!countered.error) {
          let updatedLeague = appendNewsEvent(countered.league, {
            id: `counter-${countered.offer.id}`,
            type: 'offer-countered',
            playerName: countered.offer.playerName,
            sellerTeamId: countered.offer.sellerTeamId,
            sellerTeamName: countered.sellerName,
            buyerTeamId: countered.offer.buyerTeamId,
            buyerTeamName: countered.buyerName,
            fee: countered.offer.fee,
            createdAt: countered.offer.createdAt,
          });
          const activeCallInLeague = updatedLeague.calls.find((c) => c.id === callId);
          if (activeCallInLeague) {
            activeCallInLeague.negotiationRound = Math.min(3, (activeCallInLeague.negotiationRound || 1) + 1);
            activeCallInLeague.maxRounds = activeCallInLeague.maxRounds || 3;
          }
          // In Round 2+, a rival club can attempt to hijack the ongoing negotiation!
          let hijackAlertMsg = '';
          if (humanOffersCount >= 1 && !activeCallInLeague?.competingBid) {
            const rivalAttempt = triggerRivalHijackOnCall(updatedLeague, callId, { seed: `${callId}-${humanOffersCount}` });
            if (!rivalAttempt.error && rivalAttempt.competingBid) {
              updatedLeague = rivalAttempt.league;
              hijackAlertMsg = ` · ACHTUNG: ${rivalAttempt.competingBid.rivalTeamName} bietet ${rivalAttempt.competingBid.fee} Mio. € dazwischen!`;
              logAction('Hijack-Alarm in Verhandlung', `${rivalAttempt.competingBid.rivalTeamName} grätscht mit ${rivalAttempt.competingBid.fee} Mio. € für ${countered.offer.playerName} dazwischen`);
            }
          }
          state.league = updatedLeague;
          logAction(`Verhandlungsrunde ${activeCallInLeague?.negotiationRound || 2}/3`, `${otherTeam.name} fordert ${Number(cpuEval.counterFee).toLocaleString('de-DE')} Mio. € für ${countered.offer.playerName} (${cpuEval.stageLabel || 'Nachverhandlung'})`);
          save();
          toast(`Runde ${activeCallInLeague?.negotiationRound || 2}/3 · Gegenangebot von ${otherTeam.name}: ${cpuEval.counterFee} Mio. €${hijackAlertMsg}`);
          render();
        }
      } else {
        const declined = declineOffer(state.league, callId, otherId);
        if (!declined.error) {
          state.league = appendNewsEvent(declined.league, {
            id: `reject-${callId}-${pendingOffer.id}`,
            type: 'offer-rejected',
            playerName: pendingOffer.playerName,
            sellerTeamId: pendingOffer.sellerTeamId,
            sellerTeamName: state.league.teams.find((t) => t.id === pendingOffer.sellerTeamId)?.name || '',
            buyerTeamId: pendingOffer.buyerTeamId,
            buyerTeamName: state.league.teams.find((t) => t.id === pendingOffer.buyerTeamId)?.name || '',
            fee: pendingOffer.fee,
          });
          logAction('CPU lehnt Angebot ab', `${otherTeam.name} lehnt das Angebot für ${pendingOffer.playerName} ab`);
          save(); render();
          toast(`${otherTeam.name} hat das Transferangebot abgelehnt.`);
        }
      }
    }, 900);
  }
}
function assignSquadPlayer(slotId, playerId) {
  const manager = activeManager();
  const team = state.league?.teams?.find((entry) => entry.id === selectedSquadTeamId);
  if (!team || !manager) return;
  const result = setStartingPlayer(state.league, team.id, slotId, playerId, manager.id);
  if (result.error) return toast(result.error);
  const player = state.players.find((entry) => entry.id === playerId) || getTeamRoster(state.league, team.id, state.players).find((entry) => entry.id === playerId);
  const slot = SQUAD_SLOTS.find((entry) => entry.id === slotId);
  state.league = result.league;
  queueActiveLineupUpdate(team.id, manager.id);
  selectedSquadPlayerId = '';
  logAction('Aufstellung geändert', `${team.name}: ${player?.name || 'Spieler'} → ${slot?.label || slotId}`);
  save(); render();
}
async function initiateCall(targetId) {
  if (sharedReady) {
    await saveQueue;
    try {
      const response = await authFetch('/api/state');
      const latest = await response.json();
      if (latest.revision > sharedRevision && latest.state) {
        sharedRevision = latest.revision;
        await applySharedState(latest.state);
      }
    } catch { /* offline fallback */ }
  }
  const manager = activeManager();
  if (!manager || !state.league) return toast('Kein Manager ausgewählt.');
  const result = createCall(state.league, manager.id, targetId);
  if (result.error) return toast(result.error);
  result.call.cpuRoll = Math.random();
  state.league = result.league;
  txExpandedWidget = 'negotiations';
  txNegSubTab = 'player-transfer';
  txSelectedNegId = result.call?.id || '';
  logAction('Manager angerufen', `${manager.name} ruft ${result.call.targetManagerName} an`);
  save(); setView('transfers');
  const target = state.league.teams.find((team) => team.id === targetId);
  if (target?.managerType === 'cpu' && !onlineManagerIds.includes(targetId)) {
    const callId = result.call.id;
    setTimeout(() => {
      const live = state.league?.calls?.find((call) => call.id === callId);
      if (!live || live.status !== 'ringing' || onlineManagerIds.includes(targetId)) return;
      const standings = rankTeamsFromResults(state.league.teams, state.league.matchHistory ?? []);
      const rank = standings.find((row) => row.teamId === targetId)?.rank ?? 15;
      const answered = cpuAnswersCall({
        rank,
        teamCount: state.league.teams.length,
        rosterNeed: rosterNeedForTeam(state.league, targetId),
        budget: target.budget ?? 150,
        teamStrength: teamStrength(state.league, targetId),
        randomValue: live.cpuRoll,
      });
      const response = respondToCall(state.league, callId, targetId, answered ? 'accept' : 'decline');
      if (!response.error) { state.league = response.league; logAction(answered ? 'CPU-Anruf angenommen' : 'CPU-Anruf abgelehnt', `${target.managerName} ${answered ? 'nimmt ab' : 'ist nicht erreichbar'}`); save(); render(); }
    }, 900);
  }
}
async function resetLocal() {
  stopCpuAutoDraftTimers();
  if (activeDraftWalkout) {
    try { activeDraftWalkout.close(); } catch { /* ignore */ }
    activeDraftWalkout = null;
  }
  setupManagers = [
    { id: 'mgr-1', name: 'Admin', teamId: 'club-7' },
  ];
  sessionStorage.removeItem(`${SESSION_KEY}-manager`);
  selectedSquadTeamId = '';
  selectedSquadPlayerId = '';
  selectedCalendarDate = '';
  selectedNewsCategory = 'all';
  expandedNewsCommentsPostId = '';
  biddingOfferDraft = null;
  faOfferDraft = null;
  lastCareerPhase = '';

  // Keep already loaded real draft players so resetting NEVER leaves the pool empty
  const preservedRealPlayers = (state.players ?? []).filter((p) => (
    !p.isGeneratedTalent
    && !p.isLowerTierPlayer
    && !/tier\s?[23]\s+squad/i.test(String(p.ratingSource || ''))
  ));
  const preservedSource = preservedRealPlayers.length >= 30 ? (state.playerPoolSource || 'EA SPORTS FC 27 ratings') : '';

  state = {
    players: preservedRealPlayers,
    ...(preservedSource ? { playerPoolSource: preservedSource } : {}),
    league: null,
    log: [
      {
        action: 'Liga zurückgesetzt',
        detail: 'Spielstand zurückgesetzt · 1.800-Spieler-Pool bereit',
        at: new Date().toISOString(),
        actor: 'Admin',
      },
    ],
  };
  if (preservedRealPlayers.length < 30) {
    await loadDefaultPlayerPool();
  } else {
    ensureGeneratedTalentsInPool(16);
  }
  save();
  await saveQueue;
  setView('setup');
  toast(`Liga wurde zurückgesetzt. ${state.players.length} Spieler sind bereit für den neuen Draft.`);
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && adminSyncMenuOpen) {
    adminSyncMenuOpen = false;
    renderMultiplayerSyncControls();
    return;
  }
  if (event.key === 'Escape' && !titleScreenOpen && currentView === 'transfers' && txExpandedWidget) {
    if (event.target.matches('input,textarea,select')) return;
    if (txActiveProposalDraft) {
      txActiveProposalDraft = null;
      txCrumpleActive = false;
      render();
      return;
    }
    if (txPositionOverlayOpen) {
      txPositionOverlayOpen = false;
      render();
      return;
    }
    txExpandedWidget = '';
    render();
    return;
  }
  if (!titleScreenOpen) return;
  if (event.target.matches('input,textarea,select,button')) return;
  if (event.key === 'Enter') {
    event.preventDefault();
    enterSuperLeague(state.league ? 'overview' : 'setup');
  }
});

document.addEventListener('click', async (event) => {
  if (adminSyncMenuOpen && !event.target.closest('[data-admin-sync-menu]')) {
    adminSyncMenuOpen = false;
    renderMultiplayerSyncControls();
  }
  const viewButton = event.target.closest('[data-view]');
  if (viewButton) {
    event.preventDefault();
    if (!hasRemoteAccessToApp()) {
      titleScreenOpen = true;
      titleJoinModalOpen = true;
      joinWizardStep = authState.authenticated ? 2 : 1;
      renderTitleScreen(true);
      return toast('Bitte melde dich zuerst mit deinem Konto und Einladungs-Code an.');
    }
    titleScreenOpen = false;
    return setView(viewButton.dataset.view);
  }
  const actionButton = event.target.closest('[data-action]');
  if (!actionButton) {
    const widgetCard = event.target.closest('.magic-bento__card[data-widget-card], .tx-hub-card[data-widget-card]');
    if (widgetCard && !event.target.closest('button, a, input, select, [data-warp-carousel]')) {
      txExpandedWidget = widgetCard.dataset.widgetCard || '';
      txPositionOverlayOpen = false;
      txActiveProposalDraft = null;
      txCrumpleActive = false;
      render();
    }
    return;
  }
  const action = actionButton.dataset.action;
  if (action === 'toggle-next-day-ready') {
    const manager = activeManager();
    if (!state.league || !manager?.id) return toast('Wähle zuerst deinen Liga-Verein aus.');
    if (syncActionInFlight) return;
    const readyPlayers = state.league.gameSession?.readyPlayers || [];
    const ready = !readyPlayers.includes(manager.id);
    syncActionInFlight = true;
    render();
    try {
      const remote = await postSyncEndpoint('/api/sync/ready', { teamId: manager.id, ready });
      if (remote.ok) {
        const syncInfo = remote.payload?.sync || {};
        if (syncInfo.synced) {
          const summaryLabel = typeof syncInfo.summary === 'string' && syncInfo.summary.trim()
            ? syncInfo.summary.trim()
            : `Alle bereit · Neues Datum: ${state.league.currentDate}`;
          logAction('Tages-Synchronisation abgeschlossen', summaryLabel);
          render();
          announceDailySyncResult(syncInfo);
        } else {
          render();
          toast(ready
            ? `Bereit für nächsten Tag (${syncInfo.readyCount}/${syncInfo.totalHumans})`
            : `Bereitschaft zurückgezogen (${syncInfo.readyCount}/${syncInfo.totalHumans})`);
        }
        return;
      }
      if (!remote.fallback) return toast(remote.error || 'Bereit-Status konnte nicht gespeichert werden.');
      const result = setPlayerReadyState(state.league, manager.id, ready, {
        autoSyncIfAllReady: true,
        playerPool: state.players || [],
      });
      if (result.error) return toast(result.error);
      state.league = result.league;
      if (result.synced) {
        logAction('Tages-Synchronisation abgeschlossen', result.syncResult?.summary || `Alle bereit · Neues Datum: ${state.league.currentDate}`);
      }
      save();
      render();
      if (result.synced) announceDailySyncResult(result.syncResult);
      else toast(ready
        ? `Bereit für nächsten Tag (${result.readyCount}/${result.totalHumans})`
        : `Bereitschaft zurückgezogen (${result.readyCount}/${result.totalHumans})`);
    } finally {
      syncActionInFlight = false;
      render();
    }
    return;
  }
  if (action === 'toggle-admin-sync-menu') {
    const manager = activeManager();
    if (!state.league || !isLeagueAdmin(state.league, manager?.id || '')) return;
    adminSyncMenuOpen = !adminSyncMenuOpen;
    renderMultiplayerSyncControls();
    return;
  }
  if (action === 'open-admin-force-modal') {
    const manager = activeManager();
    if (!state.league || !isLeagueAdmin(state.league, manager?.id || '')) return toast('Nur der Liga-Admin kann den Tag sofort simulieren.');
    adminSyncMenuOpen = false;
    adminForceModalOpen = true;
    renderMultiplayerSyncControls();
    return;
  }
  if (action === 'close-admin-force-modal') {
    adminForceModalOpen = false;
    renderMultiplayerSyncControls();
    return;
  }
  if (action === 'confirm-admin-force-day') {
    const manager = activeManager();
    if (!state.league || !manager?.id || !isLeagueAdmin(state.league, manager.id)) return toast('Nur der Liga-Admin kann den Tag sofort simulieren.');
    if (syncActionInFlight) return;
    syncActionInFlight = true;
    render();
    try {
      const remote = await postSyncEndpoint('/api/sync/force-day', { actorTeamId: manager.id });
      if (remote.ok) {
        adminForceModalOpen = false;
        render();
        announceDailySyncResult(remote.payload?.sync || {}, 'Admin hat den nächsten Tag gestartet.');
        return;
      }
      if (!remote.fallback) return toast(remote.error || 'Admin-Sofort-Sync fehlgeschlagen.');
      const result = processNextDaySync(state.league, {
        triggeredBy: 'ADMIN_FORCE', actorTeamId: manager.id, playerPool: state.players || [],
      });
      if (result.error) return toast(result.error);
      state.league = result.league;
      adminForceModalOpen = false;
      save();
      render();
      announceDailySyncResult(result, 'Admin hat den nächsten Tag gestartet.');
    } finally {
      syncActionInFlight = false;
      render();
    }
    return;
  }
  if (action === 'confirm-admin-force-next-matchday') {
    const manager = activeManager();
    if (!state.league || !manager?.id || !isLeagueAdmin(state.league, manager.id)) return toast('Nur der Liga-Admin kann bis zum nächsten Spieltag simulieren.');
    if (syncActionInFlight) return;
    adminSyncMenuOpen = false;
    syncActionInFlight = true;
    render();
    try {
      const remote = await postSyncEndpoint('/api/sync/force-through-next-matchday', { actorTeamId: manager.id });
      let summary;
      if (remote.ok) {
        summary = remote.payload?.sync || {};
      } else {
        if (!remote.fallback) return toast(remote.error || 'Simulation bis zum nächsten Spieltag fehlgeschlagen.');
        const result = processThroughNextMatchdaySync(state.league, {
          actorTeamId: manager.id,
          playerPool: state.players || [],
        });
        if (result.error) return toast(result.error);
        state.league = result.league;
        summary = result.summary || {};
        save();
      }
      adminForceModalOpen = false;
      render();
      const target = summary.targetDate ? ` ${summary.targetDate}` : '';
      if (summary.noUpcomingFixtures) {
        toast('Alle Saisonspiele sind bereits abgeschlossen.');
      } else if (!Number(summary.daysAdvanced)) {
        toast(`Du bist bereits am offenen Spieltag${target}; seine Partien bleiben offen.`);
      } else {
        const games = Number(summary.simulatedMatchesCount) || 0;
        toast(`${summary.daysAdvanced} Tage synchronisiert${games ? ` · ${games} Spiele simuliert` : ''}. Spieltag${target} bleibt offen.`);
      }
    } finally {
      syncActionInFlight = false;
      render();
    }
    return;
  }
  if (action === 'confirm-admin-force-next-human-matchday' || action === 'admin-force-next-human-matchday') {
    const manager = activeManager();
    if (!state.league || !manager?.id || !isLeagueAdmin(state.league, manager.id)) {
      return toast('Nur der Liga-Admin kann bis zum nächsten 1v1-Spieltag simulieren.');
    }
    if (syncActionInFlight) return;
    adminSyncMenuOpen = false;
    syncActionInFlight = true;
    render();
    try {
      const remote = await postSyncEndpoint('/api/sync/force-through-next-human-matchday', { actorTeamId: manager.id });
      let daysAdvanced = 0;
      let targetDate = '';
      let fixtures = [];
      let alreadyOnMatchday = false;
      let simulatedMatchesCount = 0;

      if (remote.ok) {
        const payload = remote.payload || {};
        const sync = payload.sync || {};
        daysAdvanced = Number(payload.daysAdvanced ?? sync.daysAdvanced ?? 0);
        targetDate = payload.targetDate || sync.targetDate || state.league?.currentDate || '';
        fixtures = Array.isArray(payload.fixtures)
          ? payload.fixtures
          : (Array.isArray(sync.fixtures) ? sync.fixtures : []);
        alreadyOnMatchday = Boolean(payload.alreadyOnMatchday ?? sync.alreadyOnMatchday ?? (daysAdvanced === 0));
        simulatedMatchesCount = Number(sync.simulatedMatchesCount ?? 0);
      } else {
        if (!remote.fallback) {
          return toast(remote.error || 'Simulation bis zum nächsten 1v1-Spieltag fehlgeschlagen.');
        }
        const result = forceThroughNextHumanMatchday(state.league, {
          actorTeamId: manager.id,
          playerPool: state.players || [],
        });
        if (!result.ok || result.error) {
          return toast(result.error || 'Kein offener Spieltag zwischen echten Spielern mehr in dieser Saison.');
        }
        state.league = result.league;
        daysAdvanced = Number(result.daysAdvanced || 0);
        targetDate = result.targetDate || state.league?.currentDate || '';
        fixtures = Array.isArray(result.fixtures) ? result.fixtures : [];
        alreadyOnMatchday = Boolean(result.alreadyOnMatchday);
        simulatedMatchesCount = Number(result.summary?.simulatedMatchesCount || 0);
        if (daysAdvanced > 0) save();
      }

      adminForceModalOpen = false;
      if (state.league?.currentDate) {
        selectedCalendarDate = state.league.currentDate;
      }
      const firstMatch = fixtures[0] || null;
      const extraCount = fixtures.length > 1 ? fixtures.length - 1 : 0;
      const matchupLabel = firstMatch
        ? `${firstMatch.homeName} vs. ${firstMatch.awayName}${extraCount > 0 ? ` (+${extraCount})` : ''}`
        : '1v1-Spieltag';
      const dateDe = targetDate ? formatGermanDate(targetDate) : '';
      if (daysAdvanced > 0) {
        logAction(
          'Vorlauf zum 1v1-Spieltag',
          `${daysAdvanced} ${daysAdvanced === 1 ? 'Tag' : 'Tage'} übersprungen · Bereit für ${matchupLabel}${dateDe ? ` (${dateDe})` : ''}`,
        );
      }
      render();

      if (alreadyOnMatchday || !daysAdvanced) {
        toast(`Du bist bereits am 1v1-Spieltag${dateDe ? ` (${dateDe})` : ''}: ${matchupLabel} bleibt offen.`);
      } else {
        const dayWord = daysAdvanced === 1 ? 'Tag' : 'Tage';
        toast(`${daysAdvanced} ${dayWord} übersprungen${simulatedMatchesCount ? ` \u00B7 ${simulatedMatchesCount} Spiele simuliert` : ''}. Bereit für ${matchupLabel}${dateDe ? ` (${dateDe})` : ''}.`);
      }
    } finally {
      syncActionInFlight = false;
      render();
    }
    return;
  }
  if (action === 'set-inbox-tab') {
    const tab = String(actionButton.dataset.inboxTab || actionButton.dataset.tab || 'ALL').toUpperCase();
    inboxActiveTab = ['ALL', 'TRANSFER', 'SCOUTING', 'CONTRACTS', 'MORALE', 'NEWS'].includes(tab) ? tab : 'ALL';
    selectedInboxMessageId = '';
    render();
    return;
  }
  if (action === 'inbox-compose-club-change') {
    return;
  }
  if (action === 'select-inbox-message') {
    const manager = activeManager();
    const messageId = actionButton.dataset.messageId || '';
    if (!messageId) return;
    selectedInboxMessageId = messageId;
    const msg = (state.league?.inboxMessages ?? []).find((m) => m.id === messageId);
    if (!manager?.id || !msg || msg.isRead) {
      render();
      return;
    }
    if (syncActionInFlight) {
      render();
      return;
    }
    syncActionInFlight = true;
    render();
    try {
      const remote = await postSyncEndpoint('/api/sync/inbox-action', {
        messageId, actorTeamId: manager.id, actionType: 'MARK_READ',
      });
      if (remote.ok) {
        render();
        return;
      }
      if (!remote.fallback) {
        render();
        return toast(remote.error || 'Nachricht konnte nicht als gelesen markiert werden.');
      }
      const result = handleInboxAction(state.league, messageId, manager.id, 'MARK_READ');
      if (result.error) {
        render();
        return toast(result.error);
      }
      state.league = result.league;
      save();
      render();
    } finally {
      syncActionInFlight = false;
    }
    return;
  }
  if (action === 'inbox-message-action') {
    const manager = activeManager();
    const messageId = actionButton.dataset.messageId || selectedInboxMessageId;
    const rawInboxAction = String(actionButton.dataset.inboxAction || '').trim().toUpperCase();
    const actionType = rawInboxAction === 'SCOUTING' ? 'OPEN_SCOUTING' : rawInboxAction;
    if (!state.league || !manager?.id || !messageId || !actionType) return toast('Postfach-Aktion ist unvollständig.');
    if (syncActionInFlight) return;
    const targetMsg = (state.league.inboxMessages ?? []).find((m) => m.id === messageId) || null;
    const msgMeta = targetMsg?.meta || targetMsg?.metadata || {};
    const deck = actionButton.closest('.mp-inbox-action-deck, .mp-inbox-detail') || document;
    const payload = {};
    const resolvedSessionId = actionButton.dataset.sessionId || msgMeta.f2fSessionId || msgMeta.sessionId || '';
    const resolvedPlayerId = actionButton.dataset.playerId || msgMeta.playerId || '';
    const resolvedDealId = actionButton.dataset.dealId || msgMeta.mailItemId || msgMeta.negotiationId || msgMeta.dealId || msgMeta.bidId || '';
    if (resolvedSessionId) {
      payload.sessionId = resolvedSessionId;
      payload.f2fSessionId = resolvedSessionId;
    }
    if (resolvedPlayerId) payload.playerId = resolvedPlayerId;
    if (resolvedDealId) payload.dealId = resolvedDealId;
    if (actionType === 'NEGOTIATE') {
      const feeInput = deck?.querySelector('[data-inbox-counter-fee]');
      const salaryInput = deck?.querySelector('[data-inbox-counter-salary]');
      if (feeInput && Number(feeInput.value) > 0) payload.counterFee = Number(feeInput.value);
      if (salaryInput && Number(salaryInput.value) > 0) payload.counterSalary = Number(salaryInput.value);
    }

    const applyPostInboxNavigation = (actionResult = {}) => {
      const f2fId = actionResult.f2fSessionId || resolvedSessionId;
      if (actionType === 'ACCEPT_F2F_INVITE') {
        const sess = (state.league?.faceToFaceSessions ?? []).find((s) => s.id === f2fId);
        if (sess && (sess.status === 'active' || actionResult.activated)) {
          activeFaceToFaceSessionId = sess.id;
          renderCallIsland();
          renderFaceToFaceOverlay();
          toast(actionResult.summary || 'Face-to-Face Einladung angenommen — Büro-Verhandlung gestartet!');
          return true;
        }
        renderCallIsland();
        renderFaceToFaceOverlay();
      }
      if (actionType === 'DECLINE_F2F_INVITE') {
        if (f2fId && activeFaceToFaceSessionId === f2fId) activeFaceToFaceSessionId = '';
        renderCallIsland();
        renderFaceToFaceOverlay();
        toast(actionResult.summary || 'Face-to-Face Einladung abgelehnt.');
        return true;
      }
      if (actionType === 'OPEN_NEGOTIATIONS') {
        txExpandedWidget = 'negotiations';
        txNegSubTab = 'player-transfer';
        if (resolvedDealId) txSelectedNegId = resolvedDealId;
        setView('transfers');
        if (f2fId) {
          const sess = (state.league?.faceToFaceSessions ?? []).find((s) => s.id === f2fId && s.status === 'active');
          if (sess) {
            activeFaceToFaceSessionId = sess.id;
            renderFaceToFaceOverlay();
          }
        }
        return true;
      }
      if (actionType === 'OPEN_SCOUTING') {
        setView('scouting');
        return true;
      }
      return false;
    };

    syncActionInFlight = true;
    render();
    try {
      const remote = await postSyncEndpoint('/api/sync/inbox-action', {
        messageId, actorTeamId: manager.id, actionType, payload,
      });
      if (remote.ok) {
        const resObj = remote.payload?.result || {};
        render();
        if (!applyPostInboxNavigation(resObj)) {
          toast(resObj.summary || 'Postfach-Aktion gespeichert.');
        }
        return;
      }
      if (!remote.fallback) return toast(remote.error || 'Postfach-Aktion konnte nicht gespeichert werden.');
      const result = handleInboxAction(state.league, messageId, manager.id, actionType, payload);
      if (result.error) return toast(result.error);
      let nextLeague = result.league;
      let activated = false;
      let summary = result.summary || '';
      const f2fId = result.f2fSessionId || resolvedSessionId;
      if ((actionType === 'ACCEPT_F2F_INVITE' || actionType === 'DECLINE_F2F_INVITE') && f2fId) {
        const existingSession = (nextLeague.faceToFaceSessions ?? []).find((s) => s.id === f2fId);
        if (existingSession && existingSession.status === 'awaiting_consent') {
          const consentRes = respondToFaceToFaceConsent(
            nextLeague,
            f2fId,
            manager.id,
            actionType === 'ACCEPT_F2F_INVITE' ? 'accept' : 'decline',
          );
          if (!consentRes.error && consentRes.league) {
            nextLeague = consentRes.league;
            activated = Boolean(consentRes.activated);
            if (activated) summary = 'Beide Manager haben zugestimmt — Face-to-Face-Büro gestartet!';
            else if (consentRes.expired) summary = 'Die Face-to-Face-Einladung ist abgelaufen.';
          }
        } else if (existingSession && actionType === 'ACCEPT_F2F_INVITE') {
          if (existingSession.status === 'negotiating') existingSession.status = 'active';
          activated = existingSession.status === 'active';
        }
      }
      state.league = nextLeague;
      save();
      render();
      if (!applyPostInboxNavigation({ ...result, f2fSessionId: f2fId, activated, summary })) {
        toast(summary || 'Postfach-Aktion gespeichert und für den nächsten Sync vorgemerkt.');
      }
    } finally {
      syncActionInFlight = false;
      render();
    }
    return;
  }
  if (action === 'enter-super-league' || action === 'title-continue-league') {
    if (!authState.isLocalHostClient && !authState.loaded) {
      fetchAuthMe({ autoOpenForRemote: false }).then(() => {
        if (!isHostClient() && (!authState.authenticated || !authState.claimedTeam)) {
          titleJoinModalOpen = true;
          joinWizardStep = authState.authenticated ? 2 : 1;
          joinWizardError = '';
          renderTitleScreen(true);
          toast('Erstelle zuerst dein Konto und gib den Einladungs-Code vom Host ein.');
          return;
        }
        setupBuilderOpen = false;
        enterSuperLeague(state.league ? 'overview' : 'setup');
      });
      return;
    }
    if (!isHostClient() && (!authState.authenticated || !authState.claimedTeam)) {
      titleJoinModalOpen = true;
      joinWizardStep = authState.authenticated ? 2 : 1;
      joinWizardError = '';
      renderTitleScreen(true);
      toast('Erstelle zuerst dein Konto und gib den Einladungs-Code vom Host ein.');
      return;
    }
    setupBuilderOpen = false;
    const savedPhase = state.league ? inferCareerPhase(state.league, getRealDraftPool()) : null;
    if (savedPhase && isSetupWizardPhase(savedPhase)) {
      titleScreenOpen = false;
      titleJoinModalOpen = false;
      setupWizardOpen = true;
      setupWizardStep = savedPhase;
      setupWizardError = '';
      fetchOnlineNetworkInfo({ silent: true });
      render();
      return;
    }
    setupWizardOpen = false;
    enterSuperLeague(
      savedPhase === CAREER_PHASES.PRESEASON_BIDDING
        ? 'bidding'
        : savedPhase === CAREER_PHASES.PRESEASON_DRAFT
          ? 'draft'
          : 'overview',
    );
    return;
  }
  if (action === 'title-new-league') {
    if (!authState.isLocalHostClient && authState.account?.role !== 'host') {
      toast('Nur der Liga-Host kann eine neue Liga erstellen. Tritt stattdessen mit deinem Einladungs-Code bei.');
      return;
    }
    titleScreenOpen = false;
    titleJoinModalOpen = false;
    setupBuilderOpen = false;
    setupWizardOpen = true;
    setupWizardStep = 'MODE_SELECT';
    setupWizardPendingTeamId = '';
    setupWizardEditingBranding = false;
    setupWizardBrandingDraft = null;
    setupWizardCustomCrestUrl = '';
    setupWizardError = '';
    render();
    return;
  }
  if (action === 'wizard-back-to-title') {
    setupWizardOpen = false;
    setupWizardStep = 'MODE_SELECT';
    setupWizardError = '';
    titleScreenOpen = true;
    renderTitleScreen(true);
    return;
  }
  if (action === 'wizard-select-mode') {
    const mode = actionButton.dataset.mode === 'bidding' ? 'bidding' : 'snake_draft';
    setupWizardBusy = true;
    setupWizardError = '';
    render();
    authFetch('/api/career/create', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Super League',
        season: '2026/27',
        initialPhase: CAREER_PHASES.TEAM_SELECT,
        generateInviteCode: true,
        config: {
          acquisitionMode: mode,
          startingBudget: mode === 'bidding' ? 300 : 150,
          teamCount: 30,
          tierCount: 3,
        },
      }),
    })
      .then((res) => res.json())
      .then(async (resData) => {
        setupWizardBusy = false;
        if (!resData || !resData.ok) {
          setupWizardError = resData?.error || 'Liga konnte nicht erstellt werden.';
          render();
          return;
        }
        if (resData.state) {
          state = resData.state;
          sharedRevision = resData.revision ?? sharedRevision;
          writeLocalStorageState(localStorage, KEY, state);
        }
        setupWizardStep = state.league?.careerPhase || CAREER_PHASES.TEAM_SELECT;
        setupWizardPendingTeamId = '';
        await fetchAuthMe({ autoOpenForRemote: false });
        fetchOnlineNetworkInfo({ silent: true });
        render();
        toast(mode === 'bidding' ? 'Modus Bidding War gewählt — Spieler können jetzt beitreten und Teams wählen.' : 'Modus Snake Draft gewählt — Spieler können jetzt beitreten und Teams wählen.');
      })
      .catch(() => {
        setupWizardBusy = false;
        setupWizardError = 'Verbindung zum Server fehlgeschlagen.';
        render();
      });
    return;
  }
  if (action === 'wizard-pick-tile') {
    const teamId = String(actionButton.dataset.teamId || '').trim();
    if (!teamId) return;
    setupWizardPendingTeamId = teamId;
    setupWizardError = '';
    render();
    return;
  }
  if (action === 'wizard-confirm-team') {
    const teamId = String(actionButton.dataset.teamId || setupWizardPendingTeamId || '').trim();
    if (!teamId) return;
    setupWizardBusy = true;
    setupWizardError = '';
    render();
    authFetch('/api/career/select-team', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        teamId,
        code: joinWizardVerifiedCode || state.league?.onlineLobby?.networkRoomName || '',
      }),
    })
      .then((res) => res.json())
      .then(async (resData) => {
        setupWizardBusy = false;
        if (!resData || !resData.ok) {
          setupWizardError = resData?.error || 'Verein konnte nicht bestätigt werden.';
          render();
          return;
        }
        if (resData.state) {
          state = resData.state;
          sharedRevision = resData.revision ?? sharedRevision;
          writeLocalStorageState(localStorage, KEY, state);
        }
        sessionStorage.setItem(`${SESSION_KEY}-manager`, teamId);
        selectedSquadTeamId = teamId;
        setupWizardPendingTeamId = '';
        await fetchAuthMe({ autoOpenForRemote: false });
        render();
        toast(`${resData.team?.name || 'Verein'} bestätigt — du bist jetzt BEREIT.`);
      })
      .catch(() => {
        setupWizardBusy = false;
        setupWizardError = 'Verbindung zum Server fehlgeschlagen.';
        render();
      });
    return;
  }
  if (action === 'wizard-toggle-branding') {
    setupWizardEditingBranding = !setupWizardEditingBranding;
    setupWizardCustomCrestUrl = '';
    render();
    return;
  }
  if (action === 'wizard-advance-settings') {
    setupWizardBusy = true;
    setupWizardError = '';
    render();
    authFetch('/api/career/advance-phase', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ to: CAREER_PHASES.SETTINGS }),
    })
      .then((res) => res.json())
      .then((resData) => {
        setupWizardBusy = false;
        if (!resData || !resData.ok) {
          setupWizardError = resData?.error || 'Konnte nicht zu den Liga-Regeln wechseln.';
          render();
          return;
        }
        if (resData.state) {
          state = resData.state;
          sharedRevision = resData.revision ?? sharedRevision;
          writeLocalStorageState(localStorage, KEY, state);
        }
        setupWizardStep = CAREER_PHASES.SETTINGS;
        render();
      })
      .catch(() => {
        setupWizardBusy = false;
        setupWizardError = 'Verbindung zum Server fehlgeschlagen.';
        render();
      });
    return;
  }
  if (action === 'bidding-contract-preset') {
    const formId = actionButton.dataset.formId || 'bidding-offer-form';
    const form = document.getElementById(formId);
    if (!form) return;
    const sal = Number(actionButton.dataset.salary || 0);
    const bon = Number(actionButton.dataset.bonus || 0);
    const yrs = Number(actionButton.dataset.years || 3);
    const role = String(actionButton.dataset.role || 'Stammspieler');
    const salInput = form.querySelector('input[name="salary"]');
    const bonInput = form.querySelector('input[name="signingBonus"]');
    const yrsSelect = form.querySelector('select[name="years"]');
    const roleSelect = form.querySelector('select[name="promisedRole"]');
    if (salInput) salInput.value = sal.toFixed(1);
    if (bonInput) bonInput.value = bon.toFixed(1);
    if (yrsSelect) yrsSelect.value = String(yrs);
    if (roleSelect) roleSelect.value = role;
    form.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  if (action === 'wizard-set-config') {
    const key = String(actionButton.dataset.key || '').trim();
    const val = Number(actionButton.dataset.value);
    if (!key || !Number.isFinite(val)) return;
    const payload = key === 'wonderkidIntakeCount'
      ? { wonderkidIntakeCount: val }
      : { config: { [key]: val } };
    authFetch('/api/career/update-settings', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then((res) => res.json())
      .then((resData) => {
        if (!resData || !resData.ok) {
          setupWizardError = resData?.error || 'Einstellung konnte nicht gespeichert werden.';
          render();
          return;
        }
        if (resData.state) {
          state = resData.state;
          sharedRevision = resData.revision ?? sharedRevision;
          writeLocalStorageState(localStorage, KEY, state);
        }
        render();
      })
      .catch(() => {});
    return;
  }
  if (action === 'wizard-start-career') {
    setupWizardBusy = true;
    setupWizardError = '';
    render();
    authFetch('/api/career/advance-phase', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ to: 'PRESEASON' }),
    })
      .then((res) => res.json())
      .then(async (resData) => {
        setupWizardBusy = false;
        if (!resData || !resData.ok) {
          setupWizardError = resData?.error || 'Karriere konnte nicht gestartet werden.';
          render();
          return;
        }
        if (resData.state) {
          state = resData.state;
          sharedRevision = resData.revision ?? sharedRevision;
          writeLocalStorageState(localStorage, KEY, state);
        }
        await fetchAuthMe({ autoOpenForRemote: false });
        setupWizardOpen = false;
        setupWizardStep = 'MODE_SELECT';
        setupWizardPendingTeamId = '';
        const nextPhase = inferCareerPhase(state.league, getRealDraftPool());
        const target = nextPhase === CAREER_PHASES.PRESEASON_BIDDING ? 'bidding' : 'draft';
        enterSuperLeague(target);
        toast(target === 'bidding' ? 'Bidding War gestartet! Biete jetzt mit deinem Budget um Spieler.' : 'Snake Draft gestartet! Das Online-Karriere-Menü ist jetzt geöffnet.');
      })
      .catch(() => {
        setupWizardBusy = false;
        setupWizardError = 'Verbindung zum Server fehlgeschlagen.';
        render();
      });
    return;
  }
  if (action === 'title-join-league') {
    titleJoinModalOpen = !titleJoinModalOpen;
    joinWizardError = '';
    if (titleJoinModalOpen) {
      joinWizardStep = authState.authenticated ? Math.max(2, joinWizardStep) : 1;
    }
    renderTitleScreen(true);
    if (titleJoinModalOpen) {
      requestAnimationFrame(() => {
        document.querySelector('.sl-join-drawer')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }
    return;
  }
  if (action === 'open-account-setup') {
    titleScreenOpen = true;
    titleJoinModalOpen = true;
    joinWizardError = '';
    joinWizardStep = authState.authenticated ? 2 : 1;
    renderTitleScreen(true);
    window.scrollTo({ top: 0, behavior: 'auto' });
    return;
  }
  if (action === 'close-title-join') {
    titleJoinModalOpen = false;
    joinWizardError = '';
    renderTitleScreen(true);
    return;
  }
  if (action === 'switch-wizard-auth-tab') {
    joinWizardAuthTab = actionButton.dataset.tab === 'login' ? 'login' : 'register';
    joinWizardError = '';
    renderTitleScreen(true);
    return;
  }
  if (action === 'wizard-logout') {
    authFetch('/api/auth/logout', { method: 'POST' })
      .catch(() => {})
      .finally(() => {
        setStoredAuthToken('');
        authState = {
          ...authState,
          authenticated: false,
          account: null,
          claimedTeam: null,
        };
        joinWizardStep = 1;
        joinWizardVerifiedCode = '';
        joinWizardTeams = [];
        joinWizardSelectedTeamId = '';
        joinWizardError = '';
        renderTopbarAccountUi();
        refreshManagerSelector();
        renderTitleScreen(true);
        toast('Erfolgreich abgemeldet.');
      });
    return;
  }
  if (action === 'wizard-back-step') {
    joinWizardStep = 2;
    joinWizardError = '';
    renderTitleScreen(true);
    return;
  }
  if (action === 'wizard-enter-claimed') {
    const teamId = authState.claimedTeam?.id || authState.account?.teamId;
    if (teamId) {
      sessionStorage.setItem(`${SESSION_KEY}-manager`, teamId);
      selectedSquadTeamId = teamId;
      refreshManagerSelector();
      heartbeatPresence();
    }
    setupBuilderOpen = false;
    enterSuperLeague('overview');
    toast(`Willkommen zurück, @${authState.account?.username || 'Manager'}!`);
    return;
  }
  if (action === 'pick-wizard-logo') {
    const inp = document.querySelector('#wiz-logo-file');
    if (inp) inp.click();
    return;
  }
  if (action === 'reset-wizard-logo') {
    joinWizardCustomCrestUrl = '';
    renderTitleScreen(true);
    return;
  }
  if (action === 'generate-random-room-code') {
    authFetch('/api/online-setup/room', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ generateRandom: true }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (!data || !data.ok) {
          toast(data?.error || 'Neuer Code konnte nicht erstellt werden.');
          return;
        }
        if (data.state) {
          state = data.state;
          sharedRevision = data.revision ?? sharedRevision;
          writeLocalStorageState(localStorage, KEY, state);
        }
        setupRoomCode = data.roomCode || setupRoomCode;
        fetchOnlineNetworkInfo({ silent: true, forceRender: true });
        render();
        toast(`Neuer Einladungs-Code generiert: ${setupRoomCode}`);
      })
      .catch(() => toast('Server für Code-Erstellung nicht erreichbar.'));
    return;
  }
  if (action === 'toggle-join-lock') {
    const nextLocked = !(onlineNetworkInfo?.joinLocked ?? state.league?.onlineLobby?.joinLocked);
    authFetch('/api/online-setup/room', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ joinLocked: nextLocked }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (!data || !data.ok) {
          toast(data?.error || 'Beitritts-Sperre konnte nicht geändert werden.');
          return;
        }
        if (data.state) {
          state = data.state;
          sharedRevision = data.revision ?? sharedRevision;
          writeLocalStorageState(localStorage, KEY, state);
        }
        fetchOnlineNetworkInfo({ silent: true, forceRender: true });
        render();
        toast(data.joinLocked ? 'Neue Beitritte wurden gesperrt.' : 'Neue Beitritte sind wieder offen!');
      })
      .catch(() => toast('Server nicht erreichbar.'));
    return;
  }
  if (action === 'title-quick-join-manager') {
    const teamId = actionButton.dataset.teamId;
    if (teamId) {
      sessionStorage.setItem(`${SESSION_KEY}-manager`, teamId);
      selectedSquadTeamId = teamId;
      refreshManagerSelector();
      heartbeatPresence();
    }
    setupBuilderOpen = false;
    enterSuperLeague('overview');
    const joinedTeam = state.league?.teams?.find((t) => t.id === teamId);
    if (joinedTeam) toast(`Verbunden als ${joinedTeam.managerName || joinedTeam.name} (${joinedTeam.name})!`);
    return;
  }
  if (action === 'open-setup-builder') {
    setupBuilderOpen = true;
    setView('setup');
    return;
  }
  if (action === 'refresh-network-info') {
    fetchOnlineNetworkInfo({ silent: false, forceRender: true }).then((info) => {
      if (info?.ok) {
        const msg = info.isPublicInternet
          ? `Internet-Lobby aktiv: ${info.tunnel?.publicUrl}`
          : `Netzwerk geprüft · Bereit für Internet-Lobby Hosting.`;
        toast(msg);
      }
    });
    return;
  }
  if (action === 'start-online-tunnel') {
    if (onlineTunnelActionInFlight) return;
    onlineTunnelActionInFlight = true;
    render();
    toast('Öffne Internet-Lobby über verschlüsselten HTTPS-Tunnel…');
    authFetch('/api/online-tunnel/start', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ roomCode: state.league?.onlineLobby?.networkRoomName || setupRoomCode }),
    })
      .then((res) => res.json())
      .then((data) => {
        onlineTunnelActionInFlight = false;
        if (!data || !data.ok) {
          if (onlineNetworkInfo && data?.tunnel) {
            onlineNetworkInfo = { ...onlineNetworkInfo, tunnel: data.tunnel };
          }
          render();
          toast(data?.error || 'Internet-Lobby konnte nicht gestartet werden.');
          return;
        }
        if (data?.tunnel) {
          onlineNetworkInfo = { ...(onlineNetworkInfo || {}), tunnel: data.tunnel };
          render();
        }
        fetchOnlineNetworkInfo({ silent: true, forceRender: true }).then(() => {
          render();
          toast(`Internet-Lobby ist LIVE! Link bereit zum Teilen: ${data.tunnel?.publicUrl || ''}`);
        });
      })
      .catch((err) => {
        onlineTunnelActionInFlight = false;
        render();
        toast(`Internet-Lobby Fehler: ${err?.message || 'Server nicht erreichbar'}`);
      });
    return;
  }
  if (action === 'stop-online-tunnel') {
    if (onlineTunnelActionInFlight) return;
    onlineTunnelActionInFlight = true;
    render();
    authFetch('/api/online-tunnel/stop', { method: 'POST' })
      .then((res) => res.json())
      .then(() => {
        onlineTunnelActionInFlight = false;
        fetchOnlineNetworkInfo({ silent: true, forceRender: true }).then(() => {
          render();
          toast('Öffentliches Internet-Hosting beendet — Lobby ist wieder privat.');
        });
      })
      .catch(() => {
        onlineTunnelActionInFlight = false;
        render();
        toast('Hosting konnte nicht gestoppt werden.');
      });
    return;
  }
  if (action === 'copy-text') {
    copyTextWithToast(actionButton.dataset.copyValue || '', actionButton.dataset.copyLabel || 'Link');
    return;
  }
  if (action === 'save-online-room-code') {
    const inputEl = root.querySelector('[data-online-room-input]');
    const rawCode = inputEl ? inputEl.value : setupRoomCode;
    authFetch('/api/online-setup/room', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ roomCode: rawCode }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (!data || !data.ok) {
          toast(data?.error || 'Raumcode konnte nicht gespeichert werden.');
          return;
        }
        if (data.state) {
          state = data.state;
          sharedRevision = data.revision ?? sharedRevision;
          writeLocalStorageState(localStorage, KEY, state);
        }
        setupRoomCode = data.roomCode || setupRoomCode;
        fetchOnlineNetworkInfo({ silent: true, forceRender: true });
        render();
        toast(`Online-Raumcode gespeichert: ${setupRoomCode}`);
      })
      .catch(() => {
        if (state.league) {
          const fallbackCode = String(rawCode || 'SUPER-LEAGUE-26').trim().toUpperCase().slice(0, 40) || 'SUPER-LEAGUE-26';
          state.league.onlineLobby = { ...(state.league.onlineLobby || {}), networkRoomName: fallbackCode };
          setupRoomCode = fallbackCode;
          save();
          render();
          toast(`Raumcode lokal gespeichert: ${fallbackCode}`);
        }
      });
    return;
  }
  if (action === 'trigger-fifa16-sync') {
    toast('FIFA 16 Kader-Datenbank wird geprüft & synchronisiert…');
    authFetch('/api/fifa16/sync-db', { method: 'POST' })
      .then((res) => res.json())
      .then((data) => {
        if (!data || !data.ok) {
          toast(data?.error || 'FIFA 16 DB-Sync fehlgeschlagen.');
          return;
        }
        if (onlineNetworkInfo) {
          onlineNetworkInfo = { ...onlineNetworkInfo, fifa16Sync: data.status || onlineNetworkInfo.fifa16Sync };
        }
        const reason = data.trigger?.reason || '';
        if (data.trigger?.started) {
          toast('FIFA 16 Kader-DB Sync gestartet — alle Vereine & Kader werden aktualisiert!');
        } else if (reason === 'up-to-date') {
          toast('FIFA 16 Kader-Datenbank ist bereits auf dem neuesten Stand!');
        } else if (reason === 'draft-incomplete') {
          toast('Hinweis: Schließe zuerst den Snake Draft ab, danach synct FIFA 16 automatisch.');
        } else if (reason === 'fifa16-not-configured') {
          toast('FIFA 16 Pfad nicht gefunden — bitte wähle fifa16.exe im Desktop Launcher.');
        } else {
          toast('FIFA 16 Sync-Status aktualisiert.');
        }
        render();
        setTimeout(() => fetchOnlineNetworkInfo({ silent: true, forceRender: true }), 2200);
      })
      .catch(() => toast('Server für FIFA 16 DB-Sync nicht erreichbar.'));
    return;
  }
  if (action === 'pick-setup-branding-logo') {
    const teamId = actionButton.dataset.teamId || '';
    const fileInput = root.querySelector(`[data-setup-branding-logo="${teamId}"]`);
    if (fileInput) fileInput.click();
    return;
  }
  if (action === 'reset-setup-branding-logo') {
    const teamId = actionButton.dataset.teamId || '';
    if (setupClubBranding[teamId]) {
      delete setupClubBranding[teamId].customCrestUrl;
    }
    render();
    toast('Standard-Vereinswappen wiederhergestellt.');
    return;
  }
  if (action === 'pick-active-branding-logo') {
    const fileInput = root.querySelector('#active-branding-logo-file');
    if (fileInput) fileInput.click();
    return;
  }
  if (action === 'reset-active-branding-logo') {
    pendingActiveBrandingCrest = '';
    render();
    toast('Standard-Wappen vorgemerkt — klicke auf "Branding speichern".');
    return;
  }
  if (action === 'open-title-screen') {
    titleScreenOpen = true;
    titleJoinModalOpen = false;
    renderTitleScreen();
    window.scrollTo({ top: 0, behavior: 'auto' });
    return;
  }
  if (action === 'go-setup') { setupBuilderOpen = true; setView('setup'); }
  if (action === 'go-knockout') setView('knockout');
  if (action === 'open-negotiations-room') {
    txExpandedWidget = 'negotiations';
    txCrumpleActive = false;
    setView('transfers');
    return;
  }
  if (action === 'expand-bento-widget') {
    const widget = actionButton.dataset.widget || '';
    if (widget === 'budget') {
      setView('finances');
      return;
    }
    if (widget === 'scouts') {
      scoutingSubTab = 'scouts';
      setView('scouting');
      return;
    }
    txExpandedWidget = widget;
    txPositionOverlayOpen = false;
    txActiveProposalDraft = null;
    txCrumpleActive = false;
    render();
    return;
  }
  if (action === 'close-bento-fullscreen') {
    txExpandedWidget = '';
    txPositionOverlayOpen = false;
    txActiveProposalDraft = null;
    txCrumpleActive = false;
    render();
    return;
  }
  if (action === 'open-heatmap-slot') {
    txExpandedWidget = actionButton.dataset.widget || 'squad-planning';
    txSelectedSlotId = actionButton.dataset.slotId || '';
    txPositionOverlayOpen = Boolean(txSelectedSlotId);
    txActiveProposalDraft = null;
    txCrumpleActive = false;
    render();
    return;
  }
  if (action === 'open-position-scouting' || action === 'select-heatmap-pos') {
    if (actionButton.dataset.widget) txExpandedWidget = actionButton.dataset.widget;
    txSelectedSlotId = actionButton.dataset.slotId || '';
    txPositionOverlayOpen = true;
    txActiveProposalDraft = null;
    txCrumpleActive = false;
    render();
    return;
  }
  if (action === 'close-position-scouting') {
    txPositionOverlayOpen = false;
    txActiveProposalDraft = null;
    txCrumpleActive = false;
    render();
    return;
  }
  if (action === 'open-neg-category') {
    txExpandedWidget = 'negotiations';
    txNegSubTab = actionButton.dataset.subtab || 'player-transfer';
    txCrumpleActive = false;
    render();
    return;
  }
  if (action === 'set-neg-subtab') {
    txNegSubTab = actionButton.dataset.subtab || 'player-transfer';
    txSelectedNegId = '';
    txCrumpleActive = false;
    render();
    return;
  }
  if (action === 'select-neg-doc') {
    txSelectedNegId = actionButton.dataset.negId || '';
    txCrumpleActive = false;
    render();
    return;
  }
  if (action === 'flip-scout-card') {
    const pid = actionButton.dataset.playerId || '';
    const cardEl = actionButton.closest('.topps-flip-card, .scout-flip-card');
    if (cardEl && toggleToppsFlipCard(cardEl)) {
      return;
    }
    if (pid) {
      if (txFlippedCards.has(pid)) txFlippedCards.delete(pid);
      else txFlippedCards.add(pid);
      if (cardEl) {
        cardEl.classList.toggle('is-flipped', txFlippedCards.has(pid));
        return;
      }
    }
    render();
    return;
  }
  if (action === 'set-scout-filter') {
    txScoutFilter = actionButton.dataset.filter || 'all';
    render();
    return;
  }
  if (action === 'set-scout-scope') {
    txScoutScope = actionButton.dataset.scope || 'own';
    txScoutContractModal = null;
    render();
    return;
  }
  if (action === 'open-scout-contract-modal') {
    const scoutId = actionButton.dataset.scoutId || '';
    const mode = actionButton.dataset.mode || '';
    if (!scoutId) return;
    txScoutContractModal = { scoutId, mode };
    render();
    return;
  }
  if (action === 'close-scout-contract-modal') {
    txScoutContractModal = null;
    render();
    return;
  }
  if (action === 'withdraw-scout-offer') {
    const manager = activeManager();
    if (!state.league || !manager) return;
    const res = withdrawScoutOffer(state.league, manager.id, actionButton.dataset.offerId);
    if (res.error) return toast(res.error);
    state.league = res.league;
    logAction('Scout-Angebot zurückgezogen', res.message);
    save();
    render();
    toast(res.message);
    return;
  }
  if (action === 'release-scout') {
    const manager = activeManager();
    if (!state.league || !manager) return;
    const res = releaseScoutFromClub(state.league, manager.id, actionButton.dataset.scoutId);
    if (res.error) return toast(res.error);
    state.league = res.league;
    logAction('Scout freigestellt', res.message);
    save();
    render();
    toast(res.message);
    return;
  }
  if (action === 'hire-scout' || action === 'poach-scout' || action === 'retain-scout') {
    const scoutId = actionButton.dataset.scoutId || '';
    if (!scoutId) return;
    const mode = action === 'retain-scout' ? 'counter' : action === 'poach-scout' ? 'poach' : 'hire';
    txScoutContractModal = { scoutId, mode };
    render();
    return;
  }
  if (action === 'simulate-scout-poach-alert') {
    const manager = activeManager();
    if (!state.league || !manager) return;
    const res = triggerRivalScoutPoachInterest(state.league, manager.id);
    state.league = res.league;
    save();
    render();
    if (res.interest) {
      toast(`${res.interest.rivalTeamName} will deinen Scout ${res.scout.name} abwerben! Biete jetzt einen besseren Vertrag an.`);
    } else {
      toast('Verpflichte zuerst einen eigenen Scout, um Abwerbe-Anfragen zu testen.');
    }
    return;
  }
  if (action === 'open-proposal-doc') {
    const manager = activeManager();
    if (!state.league || !manager) return;
    const pid = actionButton.dataset.playerId || '';
    const teamId = actionButton.dataset.teamId || '';
    const isYouth = actionButton.dataset.youth === '1';
    const rawPlayer = state.players.find((p) => p.id === pid)
      || (state.league.draft?.picks ?? []).filter((pk) => pk.playerId === pid).map((pk) => ({ id: pk.playerId, name: pk.playerName, position: pk.position, rating: pk.rating, club: pk.teamName }))[0];
    if (!rawPlayer) return toast('Spieler nicht gefunden.');
    const ownerPick = (state.league.draft?.picks ?? []).find((pk) => pk.playerId === pid);
    const targetTeam = state.league.teams.find((t) => t.id === (ownerPick?.teamId || teamId));
    const report = getPlayerScoutingReport(state.league, manager.id, rawPlayer);
    const isFree = !ownerPick;
    let estFee = 0;
    let estSalary = 2.5;
    if (report?.isFullyScouted) {
      const exactRating = Number(report.exactOvr ?? rawPlayer.rating) || 76;
      estFee = isFree ? 0 : Math.max(3, Math.round(Math.pow(Math.max(1, exactRating - 64), 1.6) * 0.4));
      estSalary = Number(Math.max(1.2, (exactRating - 65) * 0.25).toFixed(2));
    } else if ((report?.level ?? 0) >= 1 && Number.isFinite(Number(report.estimatedMinOvr)) && Number.isFinite(Number(report.estimatedMaxOvr))) {
      const midRating = Math.round((Number(report.estimatedMinOvr) + Number(report.estimatedMaxOvr)) / 2);
      estFee = isFree ? 0 : Math.max(5, Math.round((Math.pow(Math.max(1, midRating - 64), 1.6) * 0.4) / 5) * 5);
      estSalary = Number(Math.max(1.5, ((midRating - 65) * 0.22)).toFixed(1));
    } else {
      estFee = isFree ? 0 : 20;
      estSalary = 2.5;
    }
    txActiveProposalDraft = {
      docTitle: isFree ? 'OFFIZIELLES VERTRAGS-PROPOSAL' : (isYouth ? 'JUGEND-TRANSFER-PROPOSAL' : 'OFFIZIELLES TRANSFER-PROPOSAL'),
      refCode: `SL-${String(Date.now()).slice(-5)}`,
      categoryLabel: isFree ? 'VERTRAGSVERHANDLUNG' : 'SPIELERVERHANDLUNG',
      fromClub: manager.name,
      toClub: isFree ? `${rawPlayer.name} & Berater` : (targetTeam?.name || 'Vertragspartner'),
      playerId: rawPlayer.id,
      targetTeamId: targetTeam?.id || '',
      playerName: rawPlayer.name,
      position: rawPlayer.position || 'PRO',
      ovrLabel: report.displayedOvr,
      priceHeading: isFree ? 'ANGEBOTENES JAHRESGEHALT' : 'VORGESCHLAGENE ABLÖSESUMME',
      priceLabel: isFree ? `${estSalary.toLocaleString('de-DE')} Mio. € / Jahr` : `${estFee.toLocaleString('de-DE')} Mio. €`,
      termLabel: isFree ? '4 Jahre Laufzeit · Ablösefrei' : 'Sofortiger Transfer · Verhandlungsrunde 1',
      bonusLabel: isYouth ? 'Jugend-Förderklausel · Super League Akademie' : 'Verbindliches Club-zu-Club Angebot',
      stampText: isFree ? 'FREE AGENT' : 'PROPOSAL ENTWURF',
      stampColor: '#1d4ed8',
      isFreeAgent: isFree,
      defaultFee: estFee,
      defaultSalary: estSalary,
      defaultNote: isYouth ? 'Nachwuchs-Transfer-Proposal aus der Kaderplanung' : 'Transfer-Proposal aus der Kaderplanung',
      rejectKind: 'composer',
      rejectId: rawPlayer.id,
    };
    txCrumpleActive = false;
    render();
    return;
  }
  if (action === 'close-proposal-doc') {
    txActiveProposalDraft = null;
    txCrumpleActive = false;
    render();
    return;
  }
  if (action === 'close-crumple-stage') {
    txCrumpleActive = false;
    render();
    return;
  }
  if (action === 'crumple-reject-proposal') {
    const rejectKind = actionButton.dataset.rejectKind || 'composer';
    const rejectId = actionButton.dataset.rejectId || '';
    const finalizeRejection = () => {
      txCrumpleActive = false;
      const manager = activeManager();
      if (rejectKind === 'composer') {
        txActiveProposalDraft = null;
        render();
        toast('Proposal zerknüllt und verworfen.');
        return;
      }
      if (rejectKind === 'call' && state.league && manager && rejectId) {
        const res = respondToCall(state.league, rejectId, manager.id, 'hangup');
        updateLeague(res, { action: 'Proposal zerknüllt & Gespräch beendet', detail: `${manager.name} hat das Dokument zerknüllt und abgelehnt` });
        toast('Dokument zerknüllt — Spielerverhandlung abgelehnt.');
        return;
      }
      if (rejectKind === 'mail' && state.league && manager && rejectId) {
        const res = respondToMailOffer(state.league, rejectId, manager.id, { decision: 'decline', players: state.players });
        if (!res.error) {
          state.league = res.league;
          save();
        }
        render();
        toast('Dokument zerknüllt — Transferangebot abgelehnt.');
        return;
      }
      if (rejectKind === 'contract') {
        txSelectedNegId = '';
        render();
        toast('Vertragsentwurf zerknüllt und verworfen.');
      }
    };

    txCrumpleActive = true;
    render();
    requestAnimationFrame(() => {
      const host = root.querySelector('#active-paper-crumple-stage');
      const inst = host ? getPaperCrumpleInstance(host) : null;
      if (inst) {
        inst.triggerCrumpleReject(finalizeRejection);
      } else {
        setTimeout(finalizeRejection, 420);
      }
    });
    return;
  }
  if (action === 'accept-proposal-doc') {
    const manager = activeManager();
    if (!state.league || !manager) return;
    const docKind = actionButton.dataset.docKind || 'mail';
    const docId = actionButton.dataset.docId || '';
    if (docKind === 'call' && docId) {
      const call = (state.league.calls || []).find((c) => c.id === docId);
      const lastOffer = call?.offers?.at(-1);
      if (call && lastOffer) {
        const res = acceptOffer(state.league, call.id, manager.id);
        if (res.error) return toast(res.error);
        state.league = res.league;
        save();
        render();
        if (res.transfer) showSigningAnimation(res.transfer, state.league, { autoPlayShowreel: false });
        toast('Transfer-Proposal angenommen!');
      }
      return;
    }
    if (docKind === 'mail' && docId) {
      const res = respondToMailOffer(state.league, docId, manager.id, { decision: 'accept', players: state.players });
      if (res.error) return toast(res.error);
      state.league = res.league;
      if (res.stage2Ready && res.agentSession) {
        activeAgentNegotiationId = res.agentSession.id;
      }
      save();
      render();
      if (res.transfer) showSigningAnimation(res.transfer, state.league, { autoPlayShowreel: false });
      toast(res.stage2Ready ? 'Ablöse geeinigt! Jetzt Stufe 2 mit dem Berater abschließen.' : 'Transfer-Proposal angenommen!');
      return;
    }
    if (docKind === 'contract' && docId) {
      const created = createAgentNegotiationSession(state.league, {
        buyerTeamId: manager.id,
        sellerTeamId: manager.id,
        playerId: docId,
        agreedFee: 0,
        mode: 'extension',
        players: state.players,
      });
      if (created.error) return toast(created.error);
      state.league = created.league;
      activeAgentNegotiationId = created.session.id;
      save();
      render();
      toast(`Vertragsverhandlung mit ${created.session.agent.agentName} gestartet.`);
      return;
    }
  }
  if (action === 'counter-proposal-doc') {
    const manager = activeManager();
    if (!state.league || !manager) return;
    const docKind = actionButton.dataset.docKind || 'mail';
    const docId = actionButton.dataset.docId || '';
    const input = root.querySelector('#doc-counter-value-input');
    const val = Number(input?.value || 0);
    if (!Number.isFinite(val) || val <= 0) return toast('Bitte gültigen Betrag für das Gegenangebot eingeben.');
    if (docKind === 'mail' && docId) {
      const res = respondToMailOffer(state.league, docId, manager.id, { decision: 'counter', counterFee: val, players: state.players });
      if (res.error) return toast(res.error);
      state.league = res.league;
      save();
      render();
      toast(`Gegenangebot (${val.toLocaleString('de-DE')} Mio. €) gesendet!`);
      return;
    }
    if (docKind === 'call' && docId) {
      const call = (state.league.calls || []).find((c) => c.id === docId);
      const lastOffer = call?.offers?.at(-1);
      if (call && lastOffer) {
        const res = submitOffer(state.league, call.id, manager.id, {
          playerId: lastOffer.playerId,
          fee: val,
        });
        if (res.error) return toast(res.error);
        state.league = res.league;
        save();
        render();
        toast(`Gegenangebot (${val.toLocaleString('de-DE')} Mio. €) im Verhandlungsraum vorgelegt!`);
      }
      return;
    }
    if (docKind === 'contract' && docId) {
      const rawPlayer = state.players.find((p) => p.id === docId)
        || (state.league.draft?.picks ?? []).filter((pk) => pk.playerId === docId).map((pk) => ({ id: pk.playerId, name: pk.playerName, position: pk.position, rating: pk.rating }))[0];
      if (rawPlayer) {
        const res = extendPlayerContract(state.league, manager.id, rawPlayer, { additionalYears: 2, salary: val });
        if (res.error) return toast(res.error);
        state.league = res.league;
        save();
        render();
        toast(`Vertrag für ${rawPlayer.name} mit ${val.toLocaleString('de-DE')} Mio. €/J. verlängert!`);
      }
      return;
    }
  }
  if (action === 'set-tx-hub-tab') {
    txHubTab = actionButton.dataset.tab || 'scouting';
    render();
    return;
  }
  if (action === 'set-draft-pos-filter') {
    draftPosFilter = actionButton.dataset.pos || 'all';
    render();
    return;
  }
  if (action === 'set-setup-league-filter') {
    setupLeagueFilter = actionButton.dataset.league || 'all';
    render();
    return;
  }
  if (action === 'add-setup-manager') {
    if (setupManagers.length >= 30) {
      toast('Maximal 30 Manager möglich (1 pro Team).');
      return;
    }
    const assignedTeamIds = new Set(setupManagers.map((m) => m.teamId));
    const nextTeam = seedTeams.find((t) => !assignedTeamIds.has(t.id)) || seedTeams[0];
    const newMgrIndex = setupManagers.length + 1;
    setupManagers.push({
      id: `mgr-${Date.now()}-${newMgrIndex}`,
      name: `Manager ${newMgrIndex}`,
      teamId: nextTeam?.id || 'club-1',
    });
    render();
    refreshSetupSummary();
    toast(`Manager #${newMgrIndex} hinzugefügt! Gib den Namen ein und wähle das Team.`);
    return;
  }
  if (action === 'remove-setup-manager') {
    const idx = Number(actionButton.dataset.index);
    if (idx === 0) {
      toast('Der Host/Admin (Manager #1) kann nicht gelöscht werden.');
      return;
    }
    if (idx >= 0 && idx < setupManagers.length) {
      const removed = setupManagers.splice(idx, 1)[0];
      render();
      refreshSetupSummary();
      toast(`${removed.name || 'Manager'} entfernt.`);
    }
    return;
  }
  if (action === 'filter-club-scouting') {
    fmClubFilter = actionButton.dataset.clubId || 'all';
    txHubTab = 'scouting';
    render();
    return;
  }
  if (action === 'scout-player' || action === 'scout-player-full') {
    const manager = activeManager();
    if (!state.league || !manager) return toast('Kein aktiver Manager für das Scouting ausgewählt.');
    const playerId = actionButton.dataset.playerId;
    const rawPlayer = state.players.find((p) => p.id === playerId)
      || (state.league.draft?.picks ?? []).filter((pk) => pk.playerId === playerId).map((pk) => ({ id: pk.playerId, name: pk.playerName, position: pk.position, rating: pk.rating, club: pk.teamName }))[0]
      || getAllLowerTierPlayers(state.league).find((p) => p.id === playerId);
    if (!rawPlayer) return toast('Spieler nicht im Datenbank-Pool gefunden.');
    const res = scoutPlayer(state.league, manager.id, rawPlayer, {
      currentDate: state.league.currentDate,
      scoutId: actionButton.dataset.scoutId || '',
    });
    if (res.error) return toast(res.error);
    if (res.alreadyComplete) {
      return toast(res.message || `${rawPlayer.name} ist bereits vollständig (100 %) gescoutet.`);
    }
    if (res.alreadyInProgress) {
      return toast(res.message || `Scouting-Auftrag für ${rawPlayer.name} läuft bereits (${res.report?.assignmentProgressPct ?? 0}% · noch ${res.report?.daysRemaining ?? res.durationDays ?? '?'} Tage).`);
    }
    state.league = res.league;
    const days = Number(res.durationDays || res.assignment?.durationDays || 10);
    const cost = Number(res.cost || 0);
    const scoutLabel = res.assignment?.scoutName ? ` (${res.assignment.scoutName})` : '';
    logAction('Scouting-Auftrag gestartet', `${manager.name} entsendet Scout${scoutLabel} zu ${rawPlayer.name} (${days} Tage${cost > 0 ? ` · ${cost.toFixed(1).replace('.', ',')} Mio. €` : ''})`);
    save();
    render();
    toast(res.message || `Scout zu ${rawPlayer.name} entsendet (${days} Tage). Vorbericht bei 50 %, Vollbericht nach Abschluss im Kalender!`);
    return;
  }
  if (action === 'scout-top-targets') {
    const manager = activeManager();
    if (!state.league || !manager) return toast('Kein aktiver Manager ausgewählt.');
    const picksByPlayer = new Map((state.league.draft?.picks ?? []).map((pk) => [pk.playerId, pk]));
    const candidates = state.players
      .filter((p) => picksByPlayer.get(p.id)?.teamId !== manager.id)
      .filter((p) => {
        const rep = getPlayerScoutingReport(state.league, manager.id, p);
        return !rep.isFullyScouted && !rep.isScoutingActive;
      })
      .sort((a, b) => (b.isGeneratedTalent ? 1 : 0) - (a.isGeneratedTalent ? 1 : 0)
        || (Number(a.age) || 25) - (Number(b.age) || 25)
        || String(a.name || '').localeCompare(String(b.name || ''), 'de'))
      .slice(0, 5);
    if (!candidates.length) return toast('Alle verfügbaren Zielspieler sind bereits gescoutet oder in Beobachtung.');
    let nextLeague = state.league;
    let count = 0;
    let lastError = '';
    for (const candidate of candidates) {
      const res = scoutPlayer(nextLeague, manager.id, candidate, {
        currentDate: nextLeague.currentDate,
      });
      if (res.error) {
        lastError = res.error;
        break;
      }
      if (res.alreadyInProgress || res.alreadyComplete) continue;
      nextLeague = res.league;
      count += 1;
    }
    if (!count) return toast(lastError || 'Aktuell konnte kein neuer Scouting-Auftrag gestartet werden.');
    state.league = nextLeague;
    logAction('Scouting-Aufträge gestartet', `${manager.name} hat ${count} zeitbasierte Scouting-Aufträge gestartet`);
    save();
    render();
    toast(`${count} zeitbasierte Scouting-Aufträge gestartet! Berichte erscheinen schrittweise (50 % -> 100 %) über den Kalender.`);
    return;
  }
  if (action === 'toggle-shortlist') {
    const manager = activeManager();
    if (!state.league || !manager) return;
    const playerId = actionButton.dataset.playerId;
    const res = toggleShortlistPlayer(state.league, manager.id, playerId);
    if (res.error) return toast(res.error);
    state.league = res.league;
    save();
    render();
    toast(res.added ? 'Spieler auf die Scouting-Shortlist gesetzt.' : 'Spieler von der Shortlist entfernt.');
    return;
  }
  if (action === 'generate-new-talents' || action === 'generate-random-talents') {
    const usedIds = new Set((state.players ?? []).map((p) => p.id));
    const newTalents = generateRandomTalents(6, {
      seed: `${state.league?.name || 'career'}-${Date.now()}`,
      existingIds: usedIds,
    });
    state.players = [...(state.players ?? []), ...newTalents];
    if (state.league) {
      state.league = appendNewsEvent(state.league, {
        id: `wonderkids-batch-${Date.now()}`,
        type: 'custom-post',
        authorName: 'Chefscout · Jugendakademie',
        authorHandle: '@SuperLeagueScouting',
        category: 'transfers',
        title: `${newTalents.length} neue Jugend-Talente entdeckt!`,
        body: `Unsere internationalen Jugendscouts melden ${newTalents.length} neue ungescoutete Talente (16–20 J.) wie ${newTalents.slice(0, 3).map((t) => `${t.name} (${t.position}, ${t.age} J.)`).join(', ')} in der Free Agency. Entsende einen Scout, um ihr echtes Potenzial aufzudecken!`,
      });
    }
    logAction('Neue Zufalls-Talente entdeckt', `${newTalents.length} neue Wunderkinder in Scouting & Free Agency verfügbar`);
    save();
    render();
    toast(`${newTalents.length} neue Zufalls-Wunderkinder wurden für Scouting & Free Agency generiert!`);
    return;
  }
  if (action === 'sign-free-agent') {
    const manager = activeManager();
    if (!state.league || !manager) return toast('Kein aktiver Manager ausgewählt.');
    const playerId = actionButton.dataset.playerId;
    const contractYears = Number(actionButton.dataset.years) || 3;
    const rawPlayer = state.players.find((p) => p.id === playerId);
    if (!rawPlayer) return toast('Free Agent nicht gefunden.');
    const res = signFreeAgent(state.league, manager.id, rawPlayer, { contractYears });
    if (res.error) return toast(res.error);
    const signingFee = res.transfer?.fee ?? 0;
    let nextLeague = appendNewsEvent(res.league, {
      id: `fa-sign-${rawPlayer.id}-${Date.now()}`,
      type: 'transfer-completed',
      playerName: rawPlayer.name,
      sellerTeamId: 'free-agency',
      sellerTeamName: rawPlayer.isGeneratedTalent ? 'Free Agency (Wunderkind)' : 'Free Agency',
      buyerTeamId: manager.id,
      buyerTeamName: manager.name,
      fee: signingFee,
      createdAt: res.transfer.signedAt,
    });
    state.league = nextLeague;
    logAction('Free Agent verpflichtet', `${rawPlayer.name} (${rawPlayer.position} · OVR ${rawPlayer.rating}) unterschreibt bei ${manager.name} (${contractYears} J. · Handgeld ${signingFee} Mio. €)`);
    save();
    render();
    showSigningAnimation(res.transfer, state.league);
    toast(`${rawPlayer.name} ablösefrei verpflichtet (${contractYears} Jahre Vertrag)!`);
    return;
  }
  if (action === 'extend-contract') {
    const manager = activeManager();
    if (!state.league || !manager) return;
    const playerId = actionButton.dataset.playerId;
    const additionalYears = Number(actionButton.dataset.years) || 2;
    const rawPlayer = state.players.find((p) => p.id === playerId)
      || (state.league.draft?.picks ?? []).filter((pk) => pk.playerId === playerId).map((pk) => ({ id: pk.playerId, name: pk.playerName, position: pk.position, rating: pk.rating }))[0];
    if (!rawPlayer) return toast('Spieler nicht gefunden.');
    const res = extendPlayerContract(state.league, manager.id, rawPlayer, { additionalYears });
    if (res.error) return toast(res.error);
    state.league = res.league;
    logAction('Vertrag verlängert', `${rawPlayer.name} verlängert bei ${manager.name} bis ${res.contract.contractUntil} (Handgeld ${res.bonusCost} Mio. €)`);
    save();
    render();
    toast(`Vertrag mit ${rawPlayer.name} bis ${res.contract.contractUntil} verlängert!`);
    return;
  }
  if (action === 'release-player') {
    const manager = activeManager();
    if (!state.league || !manager) return;
    const playerId = actionButton.dataset.playerId;
    const res = releasePlayerToFreeAgency(state.league, manager.id, playerId);
    if (res.error) return toast(res.error);
    state.league = res.league;
    logAction('Vertrag aufgelöst', `${res.releasedPlayerName} wurde von ${manager.name} in die Free Agency entlassen`);
    save();
    render();
    toast(`${res.releasedPlayerName} ist nun Free Agent.`);
    return;
  }
  if (action === 'rush-transfer-deal') {
    const manager = activeManager();
    if (!state.league || !manager) return toast('Kein aktiver Manager für die Eil-Anfrage ausgewählt.');
    const dealId = actionButton.dataset.dealId || actionButton.dataset.mailId || '';
    if (!dealId) return toast('Keine Verhandlung ausgewählt.');
    const res = rushTransferNegotiation(state.league, dealId, manager.id);
    if (res.error) return toast(res.error);
    state.league = res.league;
    if (res.mailItem?.id) selectedMailId = res.mailItem.id;
    if (res.stage2Session?.id) {
      activeAgentNegotiationId = res.stage2Session.id;
    }
    const leakSuffix = res.didLeak ? ' · ACHTUNG: Transfer-News sind durchgesickert (Hijack-Gefahr)!' : ' · Verhandlung blieb diskret.';
    logAction(
      'Verhandlung beschleunigt (Eil-Anfrage)',
      `${manager.name} drängt auf sofortige Antwort (${res.decision || 'Antwort eingetroffen'}${res.didLeak ? ' · GELEAKT' : ''})`,
    );
    save();
    render();
    if (res.stage2Session) {
      toast(`Eil-Anfrage erfolgreich — Angebot angenommen! Stufe 2 mit dem Berater ist offen.${leakSuffix}`);
    } else if (res.decision === 'counter') {
      toast(`Sofortige Antwort erhalten: Gegenforderung ${res.counterFee} Mio. €.${leakSuffix}`);
    } else if (res.decision === 'decline' || res.decision === 'reject') {
      toast(`Eil-Anfrage beantwortet: Verein lehnt das Angebot ab.${leakSuffix}`);
    } else {
      toast(`Verhandlung beschleunigt — Antwort liegt vor.${leakSuffix}`);
    }
    return;
  }
  if (action === 'hijack-transfer-deal') {
    const manager = activeManager();
    if (!state.league || !manager) return toast('Kein aktiver Manager für den Transfer-Hijack ausgewählt.');
    const dealId = actionButton.dataset.dealId;
    const hijackFee = Number(actionButton.dataset.hijackFee) || 0;
    const res = hijackTransferDeal(state.league, manager.id, dealId, { customFee: hijackFee });
    if (res.error) return toast(res.error);
    let nextLeague = appendNewsEvent(res.league, {
      id: `hijack-${dealId}-${Date.now()}`,
      type: 'transfer-hijacked',
      playerName: res.hijackedDeal.playerName,
      hijackerTeamId: manager.id,
      hijackerTeamName: manager.name,
      previousBuyerName: res.hijackedDeal.buyerTeamName,
      sellerTeamId: res.hijackedDeal.sellerTeamId,
      sellerTeamName: res.hijackedDeal.sellerTeamName,
      fee: res.offer.fee,
      createdAt: new Date().toISOString(),
    });
    state.league = nextLeague;
    txExpandedWidget = 'negotiations';
    txNegSubTab = 'player-transfer';
    txSelectedNegId = res.call?.id || '';
    logAction('Transfer-Hijack gestartet', `${manager.name} grätscht mit ${res.offer.fee} Mio. € in den ${res.hijackedDeal.playerName}-Deal (${res.hijackedDeal.buyerTeamName}) dazwischen!`);
    save();
    setView('transfers');
    toast(`Hijack erfolgreich gestartet! Du verhandelst jetzt im TransferHub unter Verhandlungen direkt mit ${res.hijackedDeal.sellerTeamName} über ${res.hijackedDeal.playerName}.`);
    // Trigger CPU seller response in the hijacked call
    const sellerTeam = state.league.teams.find((t) => t.id === res.hijackedDeal.sellerTeamId);
    if (sellerTeam?.managerType === 'cpu') {
      const callId = res.call.id;
      setTimeout(() => {
        const liveCall = state.league?.calls?.find((c) => c.id === callId);
        const pendingOffer = liveCall?.offers?.at(-1);
        if (!liveCall || !pendingOffer || pendingOffer.fromTeamId !== manager.id) return;
        const cpuEval = evaluateCpuOfferResponse({
          playerRating: res.hijackedDeal.rating || 82,
          position: res.hijackedDeal.position || 'CM',
          fee: pendingOffer.fee,
          sellerRosterCount: 30,
          offerRound: 2,
          requireMultiRound: true,
        });
        const counterFee = Math.max(pendingOffer.fee + 2, cpuEval.counterFee || pendingOffer.fee + 3);
        const countered = submitOffer(state.league, callId, sellerTeam.id, {
          playerId: pendingOffer.playerId,
          fee: counterFee,
        });
        if (!countered.error) {
          const updatedCall = countered.league.calls.find((c) => c.id === callId);
          if (updatedCall) {
            updatedCall.negotiationRound = 2;
            updatedCall.maxRounds = 3;
          }
          state.league = countered.league;
          save();
          toast(`${sellerTeam.name} reagiert auf deinen Hijack: ${counterFee} Mio. € für sofortigen Zuschlag!`);
          render();
        }
      }, 850);
    }
    return;
  }
  if (action === 'refresh-hijack-deals') {
    if (!state.league) return;
    const ensured = ensureHijackableDeals(state.league, state.players, {
      advanceExisting: true,
      seed: `manual-hijack-${Date.now()}`,
    });
    state.league = ensured.league;
    logAction('Hijack-Radar aktualisiert', `${(state.league.pendingDeals ?? []).length} laufende Liga-Deals auf dem Radar`);
    save();
    render();
    toast('Hijack-Radar aktualisiert: Neue laufende Liga-Verhandlungen gesichtet.');
    return;
  }
  if (action === 'outbid-rival-hijack' || action === 'concede-rival-hijack') {
    const manager = activeManager();
    if (!state.league || !manager) return;
    const callId = actionButton.dataset.callId;
    const mode = action === 'outbid-rival-hijack' ? 'outbid' : 'concede';
    const res = resolveCompetingHijack(state.league, callId, manager.id, mode);
    if (res.error) return toast(res.error);
    state.league = res.league;
    if (mode === 'outbid') {
      logAction('Rivalen-Hijack überboten', `${manager.name} erhöht auf ${res.outbidFee} Mio. € (Runde 3/3 Finale)`);
      save();
      render();
      toast(`Du hast den Rivalen mit ${res.outbidFee} Mio. € ausgestochen!`);
      // Let CPU respond to the final round 3 outbid offer
      const liveCall = state.league.calls.find((c) => c.id === callId);
      const otherId = liveCall ? (manager.id === liveCall.callerTeamId ? liveCall.targetTeamId : liveCall.callerTeamId) : '';
      const otherTeam = state.league.teams.find((t) => t.id === otherId);
      if (otherTeam?.managerType === 'cpu' && isTransferWindowOpen(state.league.currentDate)) {
        setTimeout(() => {
          const accepted = acceptOffer(state.league, callId, otherId);
          if (!accepted.error) {
            state.league = appendNewsEvent(accepted.league, {
              id: `transfer-${accepted.transfer.callId}-${accepted.transfer.playerId}`,
              type: 'transfer-completed',
              playerName: accepted.transfer.playerName,
              sellerTeamId: accepted.transfer.sellerTeamId,
              sellerTeamName: accepted.transfer.sellerTeamName,
              buyerTeamId: accepted.transfer.buyerTeamId,
              buyerTeamName: accepted.transfer.buyerTeamName,
              fee: accepted.transfer.fee,
              createdAt: accepted.transfer.signedAt,
            });
            logAction('Transfer nach Hijack-Duell perfekt', `${accepted.transfer.playerName} wechselt für ${accepted.transfer.fee} Mio. € zu ${accepted.transfer.buyerTeamName}`);
            save();
            render();
            showSigningAnimation(accepted.transfer, state.league);
          }
        }, 750);
      }
    } else {
      logAction('Verhandlung an Rivalen abgegeben', `${manager.name} zieht sich aus dem Poker zurück`);
      save();
      render();
      toast('Du hast dich aus dem Bieterwettstreit zurückgezogen.');
    }
    return;
  }
  if (action === 'call-player-club') {
    const teamId = actionButton.dataset.teamId;
    preselectedNegotiationPlayerId = actionButton.dataset.playerId || '';
    if (teamId) initiateCall(teamId);
    return;
  }
  if (action === 'open-pes-player' || action === 'open-pes-player-modal') {
    inspectedPesPlayerId = actionButton.dataset.playerId || '';
    renderPesInspectorOverlay();
    return;
  }
  if (action === 'close-pes-player') {
    if (actionButton.classList.contains('pes-modal-backdrop') && event.target !== actionButton) return;
    inspectedPesPlayerId = '';
    renderPesInspectorOverlay();
    return;
  }
  if (action === 'set-squad-formation') {
    const manager = activeManager();
    const teamId = selectedSquadTeamId || manager?.id;
    if (!state.league || !manager || !teamId) return;
    const res = setSquadFormation(state.league, teamId, actionButton.dataset.formation || '4-3-3', manager.id);
    if (res.error) return toast(res.error);
    state.league = res.league;
    queueActiveLineupUpdate(teamId, manager.id);
    logAction('Formation geändert', `${res.formation} im Squad Hub gespeichert`);
    save();
    render();
    toast(`Formation auf ${res.formation} umgestellt!`);
    return;
  }
  if (action === 'open-club-page') {
    const teamId = actionButton.dataset.teamId;
    if (teamId) {
      if (currentView !== 'club') previousViewBeforeClub = currentView;
      selectedClubPageId = teamId;
      clubPageTab = 'overview';
      inspectedMatchFixtureId = '';
      setView('club');
    }
    return;
  }
  if (action === 'club-start-offer') {
    const sellerTeamId = actionButton.dataset.teamId || '';
    if (!sellerTeamId) return;
    preselectedMailTargetTeamId = sellerTeamId;
    preselectedMailPlayerId = '';
    inboxComposeClubId = sellerTeamId;
    inboxComposePlayerId = '';
    inboxActiveTab = 'TRANSFER';
    setView('mail');
    toast('Postfach geöffnet: Wähle deinen Zielspieler und das Transferangebot.');
    return;
  }
  if (action === 'club-start-face2face') {
    if (!state.league) return toast('Keine aktive Liga vorhanden.');
    const manager = activeManager();
    if (!manager?.id) return toast('Bitte wähle zuerst ein Manager-Team.');
    const sellerTeamId = actionButton.dataset.teamId || '';
    if (!sellerTeamId) return;
    const sellerRoster = getTeamRoster(state.league, sellerTeamId, state.players || []);
    const targetPlayer = sellerRoster[0] || null;
    if (!targetPlayer) return toast('Dieser Verein hat aktuell keine Spieler im Kader.');
    const res = createFaceToFaceSession(state.league, {
      buyerTeamId: manager.id,
      sellerTeamId,
      playerId: targetPlayer.id,
      allPlayers: state.players || [],
    });
    if (res.error) return toast(res.error);
    state.league = res.league;
    activeFaceToFaceSessionId = res.session?.id || '';
    save();
    renderCallIsland();
    renderFaceToFaceOverlay();
    toast(res.session?.status === 'awaiting_consent'
      ? 'Face-to-Face Einladung gesendet — warte auf Zustimmung des Managers.'
      : `Face-to-Face Büro mit ${targetPlayer.name} eröffnet!`);
    return;
  }
  if (action === 'pes-negotiate-contract') {
    const manager = activeManager();
    if (!state.league || !manager?.id) return toast('Keine aktive Liga vorhanden.');
    const playerId = actionButton.dataset.playerId || '';
    if (!playerId) return;
    inspectedPesPlayerId = '';
    renderPesInspectorOverlay();
    const created = createAgentNegotiationSession(state.league, {
      buyerTeamId: manager.id,
      sellerTeamId: manager.id,
      playerId,
      agreedFee: 0,
      mode: 'extension',
      players: state.players || [],
    });
    if (created.error) return toast(created.error);
    state.league = created.league;
    activeAgentNegotiationId = created.session.id;
    save();
    render();
    toast(`Berater-Gespräch mit ${created.session.agent.agentName} über ${created.session.playerName} eröffnet.`);
    return;
  }
  if (action === 'pes-dressing-room-talk') {
    const manager = activeManager();
    if (!state.league || !manager?.id) return toast('Keine aktive Liga vorhanden.');
    const playerId = actionButton.dataset.playerId || '';
    const teamId = actionButton.dataset.teamId || manager.id;
    if (!playerId) return;
    const res = resolvePlayerMoraleTalk(state.league, teamId, playerId, 'reassure', {
      currentDate: state.league.currentDate,
      allPlayers: state.players || [],
    });
    if (res.error) return toast(res.error);
    state.league = res.league;
    save();
    renderPesInspectorOverlay();
    render();
    toast(res.summary || 'Spielergespräch in der Kabine geführt.');
    return;
  }
  if (action === 'pes-toggle-transfer-list') {
    const manager = activeManager();
    if (!state.league || !manager?.id) return toast('Keine aktive Liga vorhanden.');
    const playerId = actionButton.dataset.playerId || '';
    if (!playerId) return;
    const nextLeague = structuredClone(state.league);
    nextLeague.playerDynamics ??= {};
    nextLeague.playerMorale ??= {};
    nextLeague.transferList = Array.isArray(nextLeague.transferList) ? nextLeague.transferList : [];
    const currentListed = Boolean(
      nextLeague.playerDynamics[playerId]?.transferListed
      || nextLeague.playerMorale[playerId]?.transferListed
      || nextLeague.transferList.includes(playerId),
    );
    const nextListed = !currentListed;
    if (nextLeague.playerDynamics[playerId]) {
      nextLeague.playerDynamics[playerId].transferListed = nextListed;
    } else {
      nextLeague.playerDynamics[playerId] = { playerId, teamId: manager.id, transferListed: nextListed };
    }
    if (nextLeague.playerMorale[playerId]) {
      nextLeague.playerMorale[playerId].transferListed = nextListed;
    }
    if (nextListed) {
      if (!nextLeague.transferList.includes(playerId)) nextLeague.transferList.push(playerId);
    } else {
      nextLeague.transferList = nextLeague.transferList.filter((id) => id !== playerId);
    }
    state.league = nextLeague;
    save();
    renderPesInspectorOverlay();
    render();
    toast(nextListed ? 'Spieler auf die Transferliste gesetzt.' : 'Spieler von der Transferliste genommen.');
    return;
  }
  if (action === 'pes-make-offer') {
    const playerId = actionButton.dataset.playerId || '';
    const sellerTeamId = actionButton.dataset.teamId || '';
    const isFreeAgent = actionButton.dataset.freeAgent === '1' || !sellerTeamId;
    inspectedPesPlayerId = '';
    renderPesInspectorOverlay();
    if (isFreeAgent) {
      faSelectedPlayerId = playerId;
      faOfferDraft = null;
      if (getEffectiveCareerPhase() === CAREER_PHASES.PRESEASON_BIDDING) {
        biddingSelectedPlayerId = playerId;
        setView('bidding');
      } else if (getEffectiveCareerPhase() === CAREER_PHASES.SEASON) {
        setView('free-agency');
      } else {
        setView('transfers');
      }
      return;
    }
    preselectedMailTargetTeamId = sellerTeamId;
    preselectedMailPlayerId = playerId;
    inboxComposeClubId = sellerTeamId;
    inboxComposePlayerId = playerId;
    inboxActiveTab = 'TRANSFER';
    setView('mail');
    toast('Transferangebot vorbereitet — stelle deine Konditionen im Postfach ein.');
    return;
  }
  if (action === 'advance-career-phase') {
    const to = actionButton.dataset.to || '';
    if (to) await advanceCareerPhaseAction(to);
    return;
  }
  if (action === 'pick-career-team-slot') {
    const teamId = actionButton.dataset.teamId || '';
    const league = activeLeague();
    if (!teamId || !league) return;
    const pool = Array.isArray(league.teamPool) && league.teamPool.length ? league.teamPool : seedTeams;
    const claimed = (league.teams ?? []).find((t) => t.id === teamId);
    const club = claimed || pool.find((t) => t.id === teamId);
    if (!club) return;
    setupSelectTeamId = club.id;
    const defaults = getDefaultClubColors(club.id, club);
    setupSelectClubName = club.name || '';
    setupSelectClubCode = defaults.code;
    setupSelectPrimaryColor = defaults.primary;
    setupSelectSecondaryColor = defaults.secondary;
    setupSelectCustomCrestUrl = club.customCrestUrl || league.customCrests?.[club.id] || '';
    render();
    return;
  }
  if (action === 'pick-career-select-logo') {
    const inp = document.querySelector('#career-select-logo-file');
    if (inp) inp.click();
    return;
  }
  if (action === 'reset-career-select-logo') {
    setupSelectCustomCrestUrl = '';
    render();
    return;
  }
  if (action === 'select-bidding-player') {
    biddingSelectedPlayerId = actionButton.dataset.playerId || '';
    biddingOfferDraft = null;
    render();
    return;
  }
  if (action === 'set-bidding-filter') {
    biddingFilter = actionButton.dataset.filter || 'all';
    render();
    return;
  }
  if (action === 'toggle-bidding-ready') {
    const manager = activeManager();
    if (!state.league || !manager?.id) return toast('Kein aktiver Verein.');
    const readySet = new Set(state.league.preseasonBidding?.readyTeamIds ?? []);
    const nextReady = !readySet.has(manager.id);
    if (sharedReady) {
      try {
        const res = await authFetch('/api/bidding/ready', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ teamId: manager.id, ready: nextReady }),
        });
        const payload = await res.json();
        if (res.ok && payload?.ok) {
          await pollSharedState();
          render();
          toast(payload.evaluated
            ? `Alle bereit! Tag ${payload.recap?.day || ''} wurde ausgewertet.`
            : (nextReady ? 'Tag als Bereit markiert — warte auf Mitspieler.' : 'Bereit-Status zurückgenommen.'));
          return;
        }
        if (payload?.error) return toast(payload.error);
      } catch {
        // Offline fallback below
      }
    }
    const res = togglePreseasonReady(state.league, manager.id, nextReady);
    if (!res.ok) return toast(res.error);
    state.league = res.league;
    if (res.allHumanReady) {
      const evalRes = evaluatePreseasonBiddingDay(state.league, {
        playerPool: getRealDraftPool(),
        now: Date.now(),
        triggeredBy: 'ALL_READY',
      });
      if (evalRes.ok) state.league = evalRes.league;
    }
    save();
    render();
    toast(res.allHumanReady ? 'Alle bereit! Bidding-Tag ausgewertet.' : (nextReady ? 'Bereit gemeldet.' : 'Bereit zurückgezogen.'));
    return;
  }
  if (action === 'withdraw-bidding-offer') {
    const manager = activeManager();
    const playerId = actionButton.dataset.playerId || '';
    if (!state.league || !manager?.id || !playerId) return;
    if (sharedReady) {
      try {
        const res = await authFetch('/api/bidding/withdraw', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ teamId: manager.id, playerId }),
        });
        const payload = await res.json();
        if (res.ok && payload?.ok) {
          await pollSharedState();
          render();
          toast(`Gebot zurückgezogen. Verfügbares Budget: ${Number(payload.availableBudget || 0).toFixed(1)} Mio. €`);
          return;
        }
        if (payload?.error) return toast(payload.error);
      } catch {
        // Offline fallback
      }
    }
    const res = withdrawPreseasonBid(state.league, manager.id, playerId);
    if (!res.ok) return toast(res.error);
    state.league = res.league;
    save();
    render();
    toast(`Gebot zurückgezogen. Verfügbares Budget: ${Number(res.availableBudget || 0).toFixed(1)} Mio. €`);
    return;
  }
  if (action === 'finish-preseason-bidding') {
    if (!state.league) return;
    if (sharedReady) {
      try {
        const res = await authFetch('/api/bidding/finish-preseason', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({}),
        });
        const payload = await res.json();
        if (res.ok && payload?.ok) {
          await pollSharedState();
          setView('overview');
          toast(`Pre-Season abgeschlossen (${payload.autoFilledCount || 0} Akademie-Auffüllungen)! Saison gestartet.`);
          return;
        }
        if (payload?.error) return toast(payload.error);
      } catch {
        // Offline fallback
      }
    }
    const res = finishPreseasonBiddingToSeason(state.league, {
      playerPool: getRealDraftPool(),
      now: Date.now(),
    });
    if (!res.ok) return toast(res.error);
    state.league = res.league;
    save();
    setView('overview');
    toast(`Pre-Season abgeschlossen (${res.autoFilledCount || 0} Auffüllungen)! Saison gestartet.`);
    return;
  }
  if (action === 'select-fa-player') {
    faSelectedPlayerId = actionButton.dataset.playerId || '';
    faOfferDraft = null;
    render();
    return;
  }
  if (action === 'set-fa-filter') {
    faFilter = actionButton.dataset.filter || 'all';
    render();
    return;
  }
  if (action === 'cancel-free-agent-bid') {
    const actionId = actionButton.dataset.actionId || '';
    if (!state.league || !actionId) return;
    state.league.pendingActions = (state.league.pendingActions ?? []).filter((a) => a.id !== actionId);
    save();
    render();
    toast('Vorgemerktes Free-Agent-Gebot entfernt.');
    return;
  }
  if (action === 'back-from-club-page') {
    setView(previousViewBeforeClub || 'table');
    return;
  }
  if (action === 'set-club-page-tab') {
    clubPageTab = actionButton.dataset.tab || 'overview';
    render();
    return;
  }
  if (action === 'set-table-subtab') {
    tableSubTab = actionButton.dataset.subtab || 'table';
    render();
    return;
  }
  if (action === 'open-match-report') {
    inspectedMatchFixtureId = actionButton.dataset.fixtureId || '';
    renderMatchReportOverlay();
    return;
  }
  if (action === 'close-match-report') {
    inspectedMatchFixtureId = '';
    renderMatchReportOverlay();
    return;
  }
  if (action === 'auto-fill-squad') {
    const manager = activeManager();
    const teamId = selectedSquadTeamId || manager?.id;
    if (!state.league || !manager || !teamId) return;
    const res = autoFillStartingEleven(state.league, teamId, state.players, manager.id);
    if (res.error) return toast(res.error);
    state.league = res.league;
    queueActiveLineupUpdate(teamId, manager.id);
    const summaryMsg = res.analysis?.summaryText || 'Beste 11 Spieler und Rückennummern aufgestellt';
    logAction('Startelf automatisch besetzt', summaryMsg);
    save();
    render();
    toast(summaryMsg);
    return;
  }
  if (action === 'save-shirt-number') {
    const manager = activeManager();
    const teamId = selectedSquadTeamId || manager?.id;
    const playerId = actionButton.dataset.playerId || selectedSquadPlayerId;
    const input = document.querySelector('#squad-shirt-number');
    if (!state.league || !manager || !teamId || !playerId || !input) return;
    const res = setPlayerShirtNumber(state.league, teamId, playerId, Number(input.value), manager.id);
    if (res.error) return toast(res.error);
    state.league = res.league;
    logAction('Rückennummer vergeben', `Trikotnummer #${res.shirtNumber} gespeichert`);
    save();
    render();
    toast(`Rückennummer #${res.shirtNumber} gespeichert!`);
    return;
  }
  if (action === 'reset-ko-bracket' || action === 'init-knockout') {
    if (!state.league) return;
    if (!canAdminSimulate(state.league, activeManager()?.id)) return toast('Nur der Liga-Admin darf den K.-o.-Turnierbaum zurücksetzen.');
    if (!isLeaguePhaseComplete(state.league)) {
      return toast('Die Ligaphase läuft noch. K.-o.-Phase & Playoffs erst nach Spieltag 58.');
    }
    const created = createKnockoutBracket(state.league);
    if (created.error) return toast(created.error);
    state.league = created.league;
    selectedKnockoutMatchId = state.league.knockout?.rounds?.playoffs?.[0]?.id || 'po-1';
    logAction('K.-o.-Baum aktualisiert', 'UEFA 2024+ Setzliste (Plätze 1–8 direkt, 9–24 Playoffs) aus Tabelle generiert');
    save(); render();
    toast('UEFA Champions Turnierbaum wurde aus der Ligatabelle gesetzt.');
  }
  if (action === 'simulate-ko-round' || action === 'simulate-knockout-round') {
    if (!state.league) return;
    if (!canAdminSimulate(state.league, activeManager()?.id)) return toast('Nur der Liga-Admin darf K.-o.-Runden simulieren.');
    if (!isLeaguePhaseComplete(state.league)) {
      return toast('Die K.-o.-Phase ist gesperrt, solange die Ligaphase läuft.');
    }
    const roundKey = actionButton.dataset.round || getNextKnockoutRoundKey(state.league.knockout);
    if (!roundKey) return toast('Alle K.-o.-Runden sind bereits abgeschlossen.');
    const res = simulateKnockoutRound(state.league, roundKey);
    if (res.error) return toast(res.error);
    state.league = res.league;
    const roundLabels = { playoffs: 'Play-offs', r16: 'Achtelfinale', qf: 'Viertelfinale', sf: 'Halbfinale', final: 'Finale' };
    const champName = state.league.knockout?.champion?.teamName;
    logAction('K.-o.-Runde simuliert', `${roundLabels[roundKey] || roundKey}`);
    if (champName) {
      logAction('Champions gekürt', `${champName} gewinnt die K.-o.-Phase!`);
      toast(`${champName} ist Champion der K.-o.-Phase!`);
    } else {
      toast(`${roundLabels[roundKey] || 'Runde'} erfolgreich simuliert.`);
    }
    save(); render();
  }
  if (action === 'simulate-ko-all' || action === 'simulate-knockout-all') {
    if (!state.league) return;
    if (!canAdminSimulate(state.league, activeManager()?.id)) return toast('Nur der Liga-Admin darf die K.-o.-Phase simulieren.');
    if (!isLeaguePhaseComplete(state.league)) {
      return toast('Die K.-o.-Phase ist gesperrt, solange die Ligaphase läuft.');
    }
    const res = simulateEntireKnockout(state.league);
    if (res.error) return toast(res.error);
    state.league = res.league;
    selectedKnockoutMatchId = 'final-1';
    const champName = state.league.knockout?.champion?.teamName || 'Unbekannt';
    logAction('Komplette K.-o.-Phase simuliert', `Champion: ${champName}`);
    save(); render();
    toast(`Turnier simuliert! Champion: ${champName}`);
  }
  if (action === 'select-ko-match' || action === 'select-knockout-match') {
    selectedKnockoutMatchId = actionButton.dataset.matchId || '';
    render();
  }
  if (action === 'trigger-cpu-market') { runCpuTransferMarket({ manual: true }); }
  if (action === 'import-csv') { csvImportMode = 'replace'; document.querySelector('#csv-file').click(); }
  if (action === 'import-csv-append') { csvImportMode = 'append'; document.querySelector('#csv-file').click(); }
  if (action === 'download-template') downloadTemplate();
  if (action === 'add-custom-team') addCustomTeam();
  if (action === 'simulate-cpu') simulateCpuPick();
  if (action === 'toggle-cpu-auto-draft') toggleCpuAutoDraft();
  if (action === 'set-cpu-draft-speed') setCpuAutoDraftSpeed(actionButton.dataset.speedMs);
  if (action === 'replay-draft-walkout') replayDraftWalkoutByPickNumber(actionButton.dataset.pickNumber);
  if (action === 'switch-draft-manager') {
    const tid = actionButton.dataset.teamId;
    if (tid && !isLockedOnlineMember()) {
      sessionStorage.setItem(`${SESSION_KEY}-manager`, tid);
      refreshManagerSelector();
      syncActiveClubMenuTheme();
      refreshDraftWithoutFlicker();
    }
  }
  if (action === 'auto-draft-all') autoDraftAll();
  if (action === 'start-league-autodraft') {
    const form = document.querySelector('#setup-form');
    if (form) startLeague(form, { autoDraft: true });
  }
  if (action === 'simulate-calendar') simulateCalendarDate();
  if (action === 'open-live-match') {
    openLiveMatchForFixture(actionButton.dataset.fixtureId || '');
    return;
  }
  if (action === 'open-ko-live-match') {
    openLiveMatchForKnockout(actionButton.dataset.matchId || '');
    return;
  }
  if (action === 'select-league-tier') {
    selectedTierId = actionButton.dataset.tierId || 'tier-2';
    selectedLowerTierClubId = '';
    render();
    return;
  }
  if (action === 'open-tier-club') {
    const teamId = actionButton.dataset.teamId || '';
    if (!teamId) return;
    if (actionButton.dataset.tierId) selectedTierId = actionButton.dataset.tierId;
    selectedLowerTierClubId = teamId;
    if (currentView !== 'tiers') {
      currentView = 'tiers';
      history.replaceState(null, '', '#tiers');
    }
    render();
    return;
  }
  if (action === 'close-tier-club') {
    selectedLowerTierClubId = '';
    if (actionButton.dataset.tierId) selectedTierId = actionButton.dataset.tierId;
    render();
    return;
  }
  if (action === 'scout-tier-player') {
    const manager = activeManager();
    if (!state.league || !manager) return toast('Bitte wähle zuerst ein Manager-Team.');
    const playerId = actionButton.dataset.playerId || '';
    if (!playerId) return;
    const lowerPlayer = getAllLowerTierPlayers(state.league).find((p) => p.id === playerId) || playerId;
    const targetName = typeof lowerPlayer === 'object' ? lowerPlayer.name : playerId;
    const res = scoutPlayer(state.league, manager.id, lowerPlayer, {
      currentDate: state.league.currentDate,
      scoutId: actionButton.dataset.scoutId || '',
    });
    if (res.error) return toast(res.error);
    if (res.alreadyComplete) {
      return toast(res.message || `${targetName} ist bereits vollständig (100 %) gescoutet.`);
    }
    if (res.alreadyInProgress) {
      return toast(res.message || `Scouting-Auftrag für ${targetName} läuft bereits.`);
    }
    state.league = res.league;
    const days = Number(res.durationDays || res.assignment?.durationDays || 12);
    const resolvedName = res.report?.pesProfile?.name || targetName;
    logAction('Lower-Tier Scouting gestartet', `${manager.name} entsendet Scout zu ${resolvedName} (${days} Tage)`);
    save();
    render();
    toast(res.message || `Scout zu ${resolvedName} entsendet (${days} Tage). Fortschritt über den Saisonkalender!`);
    return;
  }
  if (action === 'buy-tier-player') {
    const manager = activeManager();
    if (!state.league || !manager) return toast('Bitte wähle zuerst ein Manager-Team.');
    const playerId = actionButton.dataset.playerId || '';
    const rawFee = actionButton.dataset.fee;
    const fee = rawFee !== undefined && rawFee !== '' ? Number(rawFee) : null;
    if (!playerId) return;
    const res = transferLowerTierPlayerToTier1(state.league, playerId, manager.id, fee);
    if (res.error) return toast(res.error);
    state.league = appendNewsEvent(res.league, {
      id: `lt-tx-${res.transfer.callId}`,
      type: 'transfer-completed',
      playerName: res.transfer.playerName,
      sellerTeamId: res.transfer.sellerTeamId,
      sellerTeamName: res.transfer.sellerTeamName,
      buyerTeamId: res.transfer.buyerTeamId,
      buyerTeamName: res.transfer.buyerTeamName,
      fee: res.transfer.fee,
      createdAt: res.transfer.signedAt,
    });
    syncCustomPlayersIntoPool();
    logAction('Lower-Tier Transfer', `${res.transfer.playerName} wechselt für ${res.fee} Mio. € von ${res.sellerTeam.name} zu ${manager.name}`);
    save();
    render();
    showSigningAnimation(res.transfer, state.league, { autoPlayShowreel: false });
    toast(`${res.transfer.playerName} für ${res.fee} Mio. € verpflichtet! Zeichne jetzt deine Unterschrift für den Deal Done Reveal.`);
    return;
  }
  if (action === 'select-trophy') {
    selectedTrophyId = actionButton.dataset.trophyId || '';
    render();
    return;
  }
  if (action === 'close-trophy-inspect') {
    selectedTrophyId = '';
    render();
    return;
  }
  if (action === 'set-trophy-scope') {
    trophyHallScope = actionButton.dataset.scope === 'all' ? 'all' : 'club';
    selectedTrophyId = '';
    render();
    return;
  }
  if (action === 'set-trophy-season') {
    trophyHallSeason = actionButton.dataset.season || 'all';
    selectedTrophyId = '';
    render();
    return;
  }
  if (action === 'reset-club-crest') {
    const teamId = actionButton.dataset.teamId || '';
    if (!state.league || !teamId) return;
    const res = clearClubCustomCrest(state.league, teamId);
    state.league = res.league;
    logAction('Vereinswappen zurückgesetzt', `Standard-Wappen für ${teamId} wiederhergestellt`);
    save();
    render();
    toast('Standard-Vereinswappen wiederhergestellt.');
    return;
  }
  if (action === 'toggle-season-recap-ready') {
    if (!state.league) return;
    const manager = activeManager();
    const stage = actionButton.dataset.stage || 'enter-recap';
    const res = toggleSeasonRecapReady(state.league, manager?.id || '', {
      stage,
      players: state.players,
    });
    if (res.error) return toast(res.error);
    state.league = res.league;
    if (res.readyForNextSeason) {
      executeSeasonRolloverWithRecapTrophies();
      return;
    }
    save();
    render();
    if (res.openedRecap) {
      toast('Alle Manager sind bereit! Willkommen zur Season Recap Gala!');
    } else {
      toast(stage === 'next-season'
        ? 'Bereitschaft für nächste Saison gespeichert — warte auf übrige Manager.'
        : 'Bereitschaft für Season Recap gespeichert!');
    }
    return;
  }
  if (action === 'open-season-recap') {
    if (!state.league) return;
    if (state.league.activeSeasonRecap) {
      state.league.activeSeasonRecap.open = true;
      save();
      render();
      return;
    }
    const manager = activeManager();
    const res = toggleSeasonRecapReady(state.league, manager?.id || '', {
      stage: 'enter-recap',
      ready: true,
      players: state.players,
    });
    if (res.error) return toast(res.error);
    state.league = res.league;
    save();
    render();
    return;
  }
  if (action === 'close-season-recap') {
    if (state.league?.activeSeasonRecap) {
      state.league.activeSeasonRecap.open = false;
      save();
    }
    unmountAllBallonDor3D();
    render();
    return;
  }
  if (action === 'season-recap-prev' || action === 'season-recap-next' || action === 'season-recap-goto') {
    if (!state.league?.activeSeasonRecap) return;
    const cur = Number(state.league.activeSeasonRecap.stepIndex) || 0;
    const targetStep = action === 'season-recap-prev'
      ? Math.max(0, cur - 1)
      : action === 'season-recap-next'
        ? Math.min(SEASON_RECAP_STAGES.length - 1, cur + 1)
        : Number(actionButton.dataset.step || 0);
    state.league = setSeasonRecapStep(state.league, targetStep);
    save();
    renderSeasonRecapModal();
    return;
  }
  if (action === 'simulate-lower-tiers-season') {
    if (!state.league) return toast('Keine aktive Liga vorhanden.');
    if (!canAdminSimulate(state.league, activeManager()?.id)) {
      return toast('Nur der Liga-Admin darf Tier 2 & Tier 3 simulieren.');
    }
    const res = simulateAllLowerTiersSeason(state.league);
    state.league = res.league;
    logAction('Untere Ligen simuliert', `Tier 2 & Tier 3 Saison abgeschlossen (${res.simulatedCount} Partien)`);
    save();
    render();
    toast(`Tier 2 & Tier 3 Saison abgeschlossen (${res.simulatedCount} Partien)! Aufstiegsspiele sind jetzt bereit.`);
    return;
  }
  if (action === 'simulate-promotion-playoffs') {
    if (!state.league) return toast('Keine aktive Liga vorhanden.');
    if (!canAdminSimulate(state.league, activeManager()?.id)) {
      return toast('Nur der Liga-Admin darf Aufstiegsspiele simulieren.');
    }
    const tierId = actionButton.dataset.tierId || selectedTierId || 'tier-2';
    const res = simulatePromotionPlayoffs(state.league, tierId);
    if (res.error) return toast(res.error);
    state.league = res.league;
    logAction('Aufstiegsspiele simuliert', `${tierId}: Sieger ${res.winner?.teamName || 'ermittelt'}`);
    save();
    render();
    toast(`Aufstiegsspiele beendet! ${res.winner?.teamName || 'Sieger'} steigt auf!`);
    return;
  }
  if (action === 'open-promotion-live-match') {
    const tierId = actionButton.dataset.tierId || selectedTierId || 'tier-2';
    const matchId = actionButton.dataset.matchId || '';
    openLiveMatchForPromotionPlayoff(tierId, matchId);
    return;
  }
  if (action === 'set-live-match-view') {
    if (!activeLiveMatchSession) return;
    setLiveMatchViewMode(activeLiveMatchSession, actionButton.dataset.viewMode || 'split');
    renderLiveMatchModal();
    return;
  }
  if (action === 'toggle-live-match-audio') {
    liveMatchAudioMuted = !liveMatchAudioMuted;
    setMatchAtmosphereMuted(liveMatchAudioMuted);
    renderLiveMatchModal();
    return;
  }
  if (action === 'step-live-penalty-kick') {
    if (!activeLiveMatchSession || activeLiveMatchSession.phase !== 'penalties') return;
    stepPenaltyKick(activeLiveMatchSession);
    if (activeLiveMatchSession.phase === 'fulltime') {
      stopLiveMatchLoop();
      commitCompletedLiveMatch({ closeAfter: false });
    } else {
      renderLiveMatchModal();
    }
    return;
  }
  if (action === 'toggle-live-match-play') {
    if (!activeLiveMatchSession) return;
    if (activeLiveMatchSession.phase === 'fulltime') return;
    if (
      activeLiveMatchSession.phase === 'pre-match'
      || activeLiveMatchSession.phase === 'halftime'
      || activeLiveMatchSession.phase === 'extra-time-break'
      || activeLiveMatchSession.phase === 'extra-time-halftime'
    ) {
      activeLiveMatchSession.paused = false;
      stepLiveMatchMinute(activeLiveMatchSession);
      renderLiveMatchModal();
      startLiveMatchLoop();
      return;
    }
    activeLiveMatchSession.paused = !activeLiveMatchSession.paused;
    if (activeLiveMatchSession.paused) stopLiveMatchLoop();
    else startLiveMatchLoop();
    renderLiveMatchModal();
    return;
  }
  if (action === 'set-live-match-speed') {
    if (!activeLiveMatchSession) return;
    const spd = Number(actionButton.dataset.speed) || 2;
    activeLiveMatchSession.speed = spd;
    if (!activeLiveMatchSession.paused && activeLiveMatchSession.phase !== 'fulltime' && activeLiveMatchSession.phase !== 'pre-match' && activeLiveMatchSession.phase !== 'halftime') {
      startLiveMatchLoop();
    }
    renderLiveMatchModal();
    return;
  }
  if (action === 'live-match-tactic') {
    if (!activeLiveMatchSession) return;
    const side = actionButton.dataset.side || liveMatchControlledSide;
    setLiveMatchTactic(activeLiveMatchSession, side, {
      mentality: actionButton.dataset.mentality || undefined,
      preset: actionButton.dataset.preset || undefined,
    });
    renderLiveMatchModal();
    return;
  }
  if (action === 'live-match-sub') {
    if (!activeLiveMatchSession) return;
    const side = actionButton.dataset.side || liveMatchControlledSide;
    const outId = actionButton.dataset.outId || '';
    const select = document.querySelector('#live-match-sub-in');
    const inId = select?.value || '';
    if (!inId) return toast('Kein Bankspieler ausgewählt.');
    const res = makeLiveSubstitution(activeLiveMatchSession, side, outId, inId);
    if (!res.ok) return toast(res.error);
    renderLiveMatchModal();
    return;
  }
  if (action === 'finish-live-match-now') {
    if (!activeLiveMatchSession) return;
    stopLiveMatchLoop();
    finishLiveMatchInstantly(activeLiveMatchSession);
    commitCompletedLiveMatch({ closeAfter: false });
    return;
  }
  if (action === 'commit-live-match') {
    commitCompletedLiveMatch({ closeAfter: true });
    return;
  }
  if (action === 'close-live-match') {
    if (activeLiveMatchSession?.phase === 'fulltime') {
      commitCompletedLiveMatch({ closeAfter: true });
    } else {
      stopLiveMatchLoop();
      stopMatchAtmosphere();
      unmountLiveMatch3D();
      activeLiveMatchSession = null;
      renderLiveMatchModal();
    }
    return;
  }
  if (action === 'open-scouting-dashboard') {
    setView('scouting');
    return;
  }
  if (action === 'select-scouting-region') {
    scoutingSelectedRegionId = actionButton.dataset.regionId || 'dach';
    render();
    return;
  }
  if (action === 'select-scouting-position') {
    scoutingSelectedPositionGroup = actionButton.dataset.positionGroup || 'ALL';
    render();
    return;
  }
  if (action === 'set-scouting-subtab') {
    const nextSubTab = actionButton.dataset.subtab;
    scoutingSubTab = ['map', 'heatmap', 'scouts'].includes(nextSubTab) ? nextSubTab : 'map';
    render();
    return;
  }
  if (action === 'select-scouting-heatmap-slot') {
    scoutingSelectedSlotId = actionButton.dataset.slotId || '';
    render();
    return;
  }
  if (action === 'scout-position-on-map') {
    scoutingSelectedPositionGroup = actionButton.dataset.positionGroup || 'ALL';
    scoutingSubTab = 'map';
    render();
    return;
  }
  if (action === 'start-scouting-assignment') {
    if (!state.league) return toast('Keine aktive Liga vorhanden.');
    const manager = activeManager();
    if (!manager?.id) return toast('Bitte wähle zuerst ein Manager-Team.');
    const durationEl = document.querySelector('#scouting-duration-select');
    const scoutEl = document.querySelector('#scouting-scout-select');
    const durationDays = Number(durationEl?.value || actionButton.dataset.durationDays || scoutingDurationDays) || 21;
    const scoutId = String(scoutEl?.value || actionButton.dataset.scoutId || scoutingSelectedScoutId || '');
    const regionId = actionButton.dataset.regionId || scoutingSelectedRegionId || 'dach';
    const positionGroup = actionButton.dataset.positionGroup || scoutingSelectedPositionGroup || 'ALL';
    scoutingDurationDays = durationDays;
    scoutingSelectedScoutId = scoutId;
    const res = createScoutingAssignment(state.league, manager.id, {
      regionId,
      positionGroup,
      scoutId,
      durationDays,
      currentDate: state.league.currentDate,
    });
    if (res.error) return toast(res.error);
    state.league = res.league;
    logAction('Scouting-Auftrag gestartet', `${regionId.toUpperCase()} (${positionGroup}, ${durationDays} Tage)`);
    save();
    render();
    toast(`Scout entsendet (${durationDays} Tage). Erste Berichte erscheinen schrittweise per Zeit-Fortschritt!`);
    return;
  }
  if (action === 'cancel-scouting-assignment') {
    if (!state.league) return;
    const manager = activeManager();
    const assignmentId = actionButton.dataset.assignmentId || '';
    const res = cancelScoutingAssignment(state.league, manager?.id || '', assignmentId);
    if (res.error) return toast(res.error);
    state.league = res.league;
    save();
    render();
    toast('Scouting-Auftrag abgebrochen.');
    return;
  }
  if (action === 'enroll-language-course') {
    if (!state.league) return;
    const teamId = actionButton.dataset.teamId || activeManager()?.id || '';
    const playerId = actionButton.dataset.playerId || '';
    const res = enrollLanguageCourse(state.league, teamId, playerId, { allPlayers: state.players || [] });
    if (res.error) return toast(res.error);
    state.league = res.league;
    save();
    render();
    toast(`Sprachkurs finanziert (-${res.cost} Mio. EUR). Integration läuft!`);
    return;
  }
  if (action === 'remove-mentoring-group') {
    if (!state.league) return;
    const teamId = actionButton.dataset.teamId || activeManager()?.id || '';
    const podId = actionButton.dataset.podId || '';
    const res = removeMentoringGroup(state.league, teamId, podId, { allPlayers: state.players || [] });
    if (res.error) return toast(res.error);
    state.league = res.league;
    save();
    render();
    toast('3er-Mentoring-Pod aufgelöst.');
    return;
  }
  if (action === 'morale-talk') {
    if (!state.league) return;
    const teamId = actionButton.dataset.teamId || activeManager()?.id || '';
    const playerId = actionButton.dataset.playerId || '';
    const talkAction = actionButton.dataset.talkAction || 'reassure';
    const res = resolvePlayerMoraleTalk(state.league, teamId, playerId, talkAction, {
      currentDate: state.league.currentDate,
      allPlayers: state.players || [],
    });
    if (res.error) return toast(res.error);
    state.league = res.league;
    save();
    render();
    toast(res.summary || 'Spielergespräch durchgeführt.');
    return;
  }
  if (action === 'inquire-club') {
    if (!state.league) return toast('Keine aktive Liga vorhanden.');
    const manager = activeManager();
    if (!manager?.id) return toast('Bitte wähle zuerst ein Manager-Team.');
    const sellerTeamId = actionButton.dataset.sellerTeamId || '';
    const playerId = actionButton.dataset.playerId || '';
    const res = inquireClubAboutPlayer(state.league, manager.id, sellerTeamId, playerId, {
      allPlayers: state.players || [],
      currentDate: state.league.currentDate,
    });
    if (res.error) return toast(res.error);
    state.league = res.league;
    save();
    render();
    toast(res.willing
      ? `Verein gesprächsbereit: ${res.priceTagLabel || `${res.minAskingPrice} Mio. EUR`} (${res.reason || 'Anfrage vermerkt'})`
      : `Absage: ${res.reason || 'Spieler gilt aktuell als unverkäuflich.'}`);
    return;
  }
  if (action === 'inquire-player') {
    if (!state.league) return toast('Keine aktive Liga vorhanden.');
    const manager = activeManager();
    if (!manager?.id) return toast('Bitte wähle zuerst ein Manager-Team.');
    const playerId = actionButton.dataset.playerId || '';
    const res = inquirePlayerInterest(state.league, manager.id, playerId, {
      allPlayers: state.players || [],
      currentDate: state.league.currentDate,
    });
    if (res.error) return toast(res.error);
    state.league = res.league;
    save();
    render();
    toast(`Spieler-Interesse: ${res.level} (${res.score}/100)`);
    return;
  }
  if (action === 'escalate-to-face2face') {
    if (!state.league) return toast('Keine aktive Liga vorhanden.');
    const manager = activeManager();
    if (!manager?.id) return toast('Bitte wähle zuerst ein Manager-Team.');
    const mailId = actionButton.dataset.mailId || '';
    const sellerTeamId = actionButton.dataset.sellerTeamId || '';
    const playerId = actionButton.dataset.playerId || '';
    const res = mailId
      ? escalateMailDealToFaceToFace(state.league, mailId, manager.id, {
          allPlayers: state.players || [],
          now: Date.now(),
        })
      : createFaceToFaceSession(state.league, {
          buyerTeamId: manager.id,
          sellerTeamId,
          playerId,
          allPlayers: state.players || [],
        });
    if (res.error) return toast(res.error);
    state.league = res.league;
    activeFaceToFaceSessionId = res.session?.id || '';
    logAction('Verhandlung ins Face-to-Face Büro eskaliert', `${manager.name} überführt die Verhandlung in das persönliche Bürogespräch`);
    save();
    render();
    renderFaceToFaceOverlay();
    if (res.session?.status === 'awaiting_consent') {
      toast('Face-to-Face Einladung gesendet — im Postfach des Gegners sichtbar (24h gültig).');
    } else {
      toast('Face-to-Face Büro-Verhandlung eröffnet!');
    }
    return;
  }
  if (action === 'open-face2face-session') {
    if (!state.league) return toast('Keine aktive Liga vorhanden.');
    const sessionIdTarget = actionButton.dataset.sessionId || '';
    const session = (state.league.faceToFaceSessions ?? []).find((s) => s.id === sessionIdTarget);
    if (!session) return toast('Face-to-Face Sitzung nicht gefunden.');
    activeFaceToFaceSessionId = session.id;
    renderFaceToFaceOverlay();
    return;
  }
  if (action === 'trigger-release-clause') {
    if (!state.league) return toast('Keine aktive Liga vorhanden.');
    const manager = activeManager();
    if (!manager?.id) return toast('Bitte wähle zuerst ein Manager-Team.');
    const playerId = actionButton.dataset.playerId || '';
    if (!playerId) return toast('Kein Spieler für Ausstiegsklausel ausgewählt.');
    const res = triggerReleaseClause(state.league, {
      buyerTeamId: manager.id,
      playerId,
      now: new Date().toISOString(),
    });
    if (res.error) return toast(res.error);
    state.league = res.league;
    logAction(
      'Ausstiegsklausel gezogen',
      `${manager.name} zieht Ausstiegsklausel (${Number(res.releaseClause || 0).toFixed(1)} Mio. EUR) für ${res.transfer?.playerName || playerId}`,
    );
    save();
    render();
    if (res.transfer) {
      showSigningAnimation(res.transfer, state.league, { autoPlayShowreel: false });
    }
    toast(`Ausstiegsklausel gezogen! ${res.transfer?.playerName || 'Spieler'} wechselt für ${Number(res.releaseClause || 0).toFixed(1)} Mio. EUR zu ${manager.name}.`);
    return;
  }
  if (action === 'submit-loan-offer') {
    if (!state.league) return toast('Keine aktive Liga vorhanden.');
    const manager = activeManager();
    if (!manager?.id) return toast('Bitte wähle zuerst ein Manager-Team.');
    const playerId = actionButton.dataset.playerId || '';
    if (!playerId) return toast('Kein Spieler für Leihe ausgewählt.');
    const loanFee = Number(actionButton.dataset.loanFee);
    const optionToBuyFee = Number(actionButton.dataset.optionFee);
    const wageSharePct = Number(actionButton.dataset.wageSharePct);
    const res = createLoanTransfer(state.league, {
      borrowerTeamId: manager.id,
      playerId,
      loanFee: Number.isFinite(loanFee) && loanFee >= 0 ? loanFee : undefined,
      optionToBuyFee: Number.isFinite(optionToBuyFee) && optionToBuyFee >= 0 ? optionToBuyFee : undefined,
      wageSharePct: Number.isFinite(wageSharePct) && wageSharePct > 0 ? wageSharePct : 70,
      now: new Date().toISOString(),
    });
    if (res.error) return toast(res.error);
    state.league = res.league;
    logAction(
      '1-Saison-Leihe abgeschlossen',
      `${res.loan?.playerName || playerId} wechselt auf Leihbasis zu ${manager.name} (Gebühr: ${Number(res.loan?.loanFee || 0).toFixed(1)} Mio. EUR)`,
    );
    save();
    render();
    toast(`Leihe perfekt! ${res.loan?.playerName || 'Spieler'} spielt diese Saison auf Leihbasis für ${manager.name}.`);
    return;
  }
  if (action === 'open-face2face') {
    if (!state.league) return toast('Keine aktive Liga vorhanden.');
    const manager = activeManager();
    const buyerTeamId = actionButton.dataset.buyerTeamId || manager?.id || '';
    const sellerTeamId = actionButton.dataset.sellerTeamId || '';
    const playerId = actionButton.dataset.playerId || '';
    const existing = (state.league.faceToFaceSessions ?? []).find(
      (s) => (s.status === 'active' || s.status === 'awaiting_consent') && s.buyerTeamId === buyerTeamId && s.sellerTeamId === sellerTeamId && s.playerId === playerId,
    );
    if (existing) {
      activeFaceToFaceSessionId = existing.id;
      renderFaceToFaceOverlay();
      return;
    }
    const res = createFaceToFaceSession(state.league, {
      buyerTeamId,
      sellerTeamId,
      playerId,
      allPlayers: state.players || [],
    });
    if (res.error) return toast(res.error);
    state.league = res.league;
    activeFaceToFaceSessionId = res.session.id;
    save();
    renderCallIsland();
    renderFaceToFaceOverlay();
    if (res.session.status === 'awaiting_consent') {
      toast('Face-to-Face Einladung gesendet — warte auf Zustimmung des anderen Managers.');
    }
    return;
  }
  if (action === 'respond-f2f-consent') {
    if (!state.league) return toast('Keine aktive Liga vorhanden.');
    const manager = activeManager();
    if (!manager) return toast('Kein aktiver Manager gewählt.');
    const sessionIdTarget = actionButton.dataset.sessionId || activeFaceToFaceSessionId;
    const decision = actionButton.dataset.decision === 'decline' ? 'decline' : 'accept';
    const res = respondToFaceToFaceConsent(state.league, sessionIdTarget, manager.id, decision);
    if (res.error) return toast(res.error);
    state.league = res.league;
    if (res.activated && res.session) {
      activeFaceToFaceSessionId = res.session.id;
      save();
      renderCallIsland();
      renderFaceToFaceOverlay();
      toast('Beide Manager haben zugestimmt — Face-to-Face Büro-Verhandlung gestartet!');
    } else if (res.expired) {
      if (activeFaceToFaceSessionId === sessionIdTarget) activeFaceToFaceSessionId = '';
      save();
      renderCallIsland();
      renderFaceToFaceOverlay();
      toast('Die Einladung zur Face-to-Face Verhandlung ist abgelaufen.');
    } else if (decision === 'decline') {
      if (activeFaceToFaceSessionId === sessionIdTarget) activeFaceToFaceSessionId = '';
      save();
      renderCallIsland();
      renderFaceToFaceOverlay();
      toast('Face-to-Face Einladung abgelehnt.');
    } else {
      activeFaceToFaceSessionId = res.session?.id || sessionIdTarget;
      save();
      renderCallIsland();
      renderFaceToFaceOverlay();
      toast('Zustimmung bestätigt — warte auf den anderen Manager.');
    }
    return;
  }
  if (action === 'close-face2face') {
    activeFaceToFaceSessionId = '';
    renderFaceToFaceOverlay();
    render();
    return;
  }
  if (action === 'toggle-f2f-paper') {
    if (!state.league) return;
    const sessionIdTarget = actionButton.dataset.sessionId || activeFaceToFaceSessionId;
    const res = toggleFaceToFacePaper(state.league, sessionIdTarget);
    if (res.error) return toast(res.error);
    state.league = res.league;
    save();
    renderFaceToFaceOverlay();
    return;
  }
  if (action === 'submit-f2f-offer') {
    if (!state.league) return;
    const sessionIdTarget = actionButton.dataset.sessionId || activeFaceToFaceSessionId;
    const form = actionButton.closest('form[data-f2f-form]') || document.querySelector(`form[data-f2f-form][data-session-id="${sessionIdTarget}"]`);
    const payload = form ? readFaceToFaceFormPayload(form) : { baseFeeM: 25, bonuses: {}, note: '' };
    const actorTeamId = activeManager()?.id || '';
    const res = submitFaceToFaceOffer(state.league, sessionIdTarget, actorTeamId, {
      ...payload,
      allPlayers: state.players || [],
    });
    if (res.error) return toast(res.error);
    state.league = res.league;
    save();
    renderFaceToFaceOverlay();
    if (res.decision === 'accepted') {
      const latestTransfer = res.transfer
        || (state.league.transfers ?? []).slice().reverse().find(
          (t) => t.playerId === res.session?.playerId && t.buyerTeamId === res.session?.buyerTeamId,
        );
      activeFaceToFaceSessionId = '';
      renderFaceToFaceOverlay();
      render();
      if (latestTransfer) {
        if (!latestTransfer.callId) latestTransfer.callId = latestTransfer.id || res.session?.id || `f2f-${Date.now()}`;
        save();
        showSigningAnimation(latestTransfer, state.league, { autoPlayShowreel: false });
        toast('Einigung erzielt! Bitte unterschreibe jetzt den Vertrag für das Deal-Done-Showreel.');
      } else {
        toast('Vertrag am Tisch akzeptiert! Transfer & Bonusklauseln sind aktiv.');
      }
    } else if (res.decision === 'walked_away') {
      toast('Der Verhandlungspartner hat das Gespräch beendet.');
    } else if (res.decision === 'counter') {
      toast('Gegenangebot liegt auf dem Tisch!');
    } else {
      toast('Angebot auf den Tisch gelegt — Gegenseite ist am Zug.');
    }
    return;
  }
  if (action === 'accept-f2f-offer') {
    if (!state.league) return;
    const sessionIdTarget = actionButton.dataset.sessionId || activeFaceToFaceSessionId;
    const actorTeamId = activeManager()?.id || '';
    const res = acceptFaceToFaceOffer(state.league, sessionIdTarget, actorTeamId);
    if (res.error) return toast(res.error);
    state.league = res.league;
    const latestTransfer = res.transfer
      || (state.league.transfers ?? []).slice().reverse().find(
        (t) => t.playerId === res.session?.playerId && t.buyerTeamId === res.session?.buyerTeamId,
      );
    if (latestTransfer && !latestTransfer.callId) {
      latestTransfer.callId = latestTransfer.id || res.session?.id || `f2f-${Date.now()}`;
    }
    activeFaceToFaceSessionId = '';
    save();
    renderFaceToFaceOverlay();
    render();
    if (latestTransfer) {
      showSigningAnimation(latestTransfer, state.league, { autoPlayShowreel: false });
      toast('Einigung erzielt! Bitte unterschreibe jetzt den Vertrag für das Deal-Done-Showreel.');
    } else {
      toast('Face-to-Face-Angebot angenommen! Transfer & Bonusklauseln sind aktiv.');
    }
    return;
  }
  if (action === 'walkaway-f2f') {
    if (!state.league) return;
    const sessionIdTarget = actionButton.dataset.sessionId || activeFaceToFaceSessionId;
    const actorTeamId = activeManager()?.id || '';
    const res = walkAwayFaceToFace(state.league, sessionIdTarget, actorTeamId);
    if (res.error) return toast(res.error);
    state.league = res.league;
    save();
    renderFaceToFaceOverlay();
    toast('Büro-Verhandlung beendet.');
    return;
  }
  if (action === 'simulate-entire-season') {
    if (!state.league) return toast('Keine aktive Liga vorhanden.');
    const manager = activeManager();
    if (!canAdminSimulate(state.league, manager?.id)) {
      return toast('Nur der Liga-Admin darf die gesamte Saison simulieren.');
    }
    const humanTeams = getHumanManagerTeams(state.league);
    if (humanTeams.length > 1 && !isSimConsentApproved(state.league, { type: 'full-season' })) {
      const reqRes = createSimConsentRequest(state.league, {
        type: 'full-season',
        actorTeamId: manager.id,
      });
      if (reqRes.error) return toast(reqRes.error);
      state.league = reqRes.league;
      logAction('60s Simulations-Anfrage (Ganze Saison)', `${manager.managerName || manager.name} bittet alle ${humanTeams.length} Manager um Zustimmung`);
      save();
      render();
      toast(`60-Sekunden-Anfrage an alle ${humanTeams.length} menschlichen Manager gesendet!`);
      return;
    }
    stopLiveCalendarSimulation();
    const previousLeague = structuredClone(state.league);
    const result = simulateEntireSeason(state.league, {
      actorTeamId: manager.id,
      consentRequestId: state.league.activeSimConsent?.id || '',
      playerPool: state.players,
    });
    if (result.error) return toast(result.error);
    const prevSeasonDate = previousLeague.currentDate;
    state.league = detectSimulationNewsEvents(previousLeague, result.league);
    selectedCalendarDate = result.summary.currentDate;
    state.league = simulateAllLowerTiersSeason(state.league).league;
    syncCareerSystemsOnDateAdvance(prevSeasonDate, selectedCalendarDate);
    logAction('Ganze Saison simuliert', `Alle 58 Spieltage (${result.summary.simulatedCount} Partien) erfolgreich simuliert`);
    runCpuTransferMarket({ manual: false });
    save();
    render();
    toast(`Ganze Saison erfolgreich simuliert! Alle 58 Spieltage beendet (${result.summary.simulatedCount} Spiele berechnet). K.-o.-Phase & Playoffs sind jetzt freigeschaltet!`);
    return;
  }
  if (action === 'request-human-match-sim-consent') {
    if (!state.league) return toast('Keine aktive Liga vorhanden.');
    const manager = activeManager();
    if (!canAdminSimulate(state.league, manager?.id)) {
      return toast('Nur der Liga-Admin darf eine 1v1-Simulations-Anfrage starten.');
    }
    const fixtureId = actionButton.dataset.fixtureId || '';
    const reqRes = createSimConsentRequest(state.league, {
      type: 'human-match',
      actorTeamId: manager.id,
      fixtureId,
    });
    if (reqRes.error) return toast(reqRes.error);
    state.league = reqRes.league;
    if (reqRes.allAccepted) {
      const previousLeague = structuredClone(state.league);
      const simRes = simulateConsentedHumanFixture(state.league, fixtureId, {
        actorTeamId: manager.id,
        consentRequestId: reqRes.request.id,
        playerPool: state.players,
      });
      if (simRes.error) return toast(simRes.error);
      state.league = detectSimulationNewsEvents(previousLeague, simRes.league);
      if (state.league.currentDate) {
        state.league = simulateLowerTiersThroughDate(state.league, state.league.currentDate).league;
      }
      logAction('1v1 Duell simuliert (Zustimmung erteilt)', `Partie ${fixtureId} mit Zustimmung simuliert`);
      save();
      render();
      toast(`1v1-Duell erfolgreich simuliert (${simRes.fixture.homeScore}:${simRes.fixture.awayScore})!`);
      return;
    }
    logAction('60s Simulations-Anfrage (1v1 Duell)', `Zustimmung für Partie ${fixtureId} angefragt`);
    save();
    render();
    toast('60-Sekunden-Anfrage für das 1v1-Duell an beide Manager gesendet!');
    return;
  }
  if (action === 'respond-sim-consent') {
    if (!state.league) return;
    const manager = activeManager();
    const requestId = actionButton.dataset.requestId || '';
    const decision = actionButton.dataset.decision || 'decline';
    const res = respondToSimConsent(state.league, requestId, manager?.id, decision);
    if (res.league) state.league = res.league;
    if (res.error) {
      save();
      render();
      return toast(res.error);
    }
    if (res.status === 'declined') {
      logAction('Simulations-Anfrage abgelehnt', `${manager?.managerName || manager?.name || 'Manager'} hat abgelehnt`);
      save();
      render();
      toast('Simulations-Anfrage abgelehnt.');
      return;
    }
    if (res.allAccepted && res.request) {
      const adminActorId = res.request.createdByTeamId || manager?.id;
      const previousLeague = structuredClone(state.league);
      if (res.request.type === 'full-season') {
        stopLiveCalendarSimulation();
        const simRes = simulateEntireSeason(state.league, {
          actorTeamId: adminActorId,
          consentRequestId: res.request.id,
          playerPool: state.players,
        });
        if (simRes.error) {
          save(); render(); return toast(simRes.error);
        }
        const prevConsentedDate = previousLeague.currentDate;
        state.league = detectSimulationNewsEvents(previousLeague, simRes.league);
        selectedCalendarDate = simRes.summary.currentDate;
        state.league = simulateAllLowerTiersSeason(state.league).league;
        syncCareerSystemsOnDateAdvance(prevConsentedDate, selectedCalendarDate);
        logAction('Ganze Saison simuliert (Einstimmig)', `Alle Manager haben zugestimmt — ${simRes.summary.simulatedCount} Spiele simuliert`);
        runCpuTransferMarket({ manual: false });
        save();
        render();
        toast(`Alle Manager haben zugestimmt! Ganze Saison (${simRes.summary.simulatedCount} Partien) erfolgreich simuliert.`);
        return;
      }
      if (res.request.type === 'human-match' && res.request.fixtureId) {
        const simRes = simulateConsentedHumanFixture(state.league, res.request.fixtureId, {
          actorTeamId: adminActorId,
          consentRequestId: res.request.id,
          playerPool: state.players,
        });
        if (simRes.error) {
          save(); render(); return toast(simRes.error);
        }
        state.league = detectSimulationNewsEvents(previousLeague, simRes.league);
        if (state.league.currentDate) {
          state.league = simulateLowerTiersThroughDate(state.league, state.league.currentDate).league;
        }
        logAction('1v1 Duell simuliert (Zustimmung beider Manager)', `${simRes.fixture.homeScore}:${simRes.fixture.awayScore} gespeichert`);
        save();
        render();
        toast(`Beide Manager haben zugestimmt! 1v1-Duell simuliert (${simRes.fixture.homeScore}:${simRes.fixture.awayScore}).`);
        return;
      }
    }
    logAction('Simulations-Zustimmung erteilt', `${manager?.managerName || manager?.name || 'Manager'} hat zugestimmt`);
    save();
    render();
    toast('Deine Zustimmung wurde gespeichert — warte auf die übrigen Manager.');
    return;
  }
  if (action === 'advance-next-season') {
    if (!state.league) return toast('Keine aktive Liga vorhanden.');
    const manager = activeManager();
    if (!canAdminSimulate(state.league, manager?.id)) {
      return toast('Nur der Liga-Admin darf die nächste Saison starten.');
    }
    // Enforce 2-Stage Season Recap Ready Gate before advancing to next season
    const gateRes = toggleSeasonRecapReady(state.league, manager?.id || '', {
      stage: state.league.activeSeasonRecap?.open ? 'next-season' : 'enter-recap',
      ready: true,
      players: state.players,
    });
    if (gateRes.error) return toast(gateRes.error);
    state.league = gateRes.league;
    if (gateRes.readyForNextSeason) {
      executeSeasonRolloverWithRecapTrophies();
      return;
    }
    save();
    render();
    toast(gateRes.openedRecap
      ? 'Season Recap Gala gestartet! Drücke am Ende „Bereit für nächste Saison“.'
      : 'Season Recap Ready-Gate aktiviert — warte auf die übrigen Manager!');
    return;
  }
  if (action === 'toggle-live-calendar-sim') {
    toggleLiveCalendarSimulation();
    return;
  }
  if (action === 'step-next-matchday' || action === 'step-matchday') {
    stepToNextMatchday();
    return;
  }
  if (action === 'simulate-single-day') {
    simulateSingleDay();
    return;
  }
  if (action === 'simulate-month-step') {
    simulateMonthStep();
    return;
  }
  if (action === 'set-sim-speed') {
    const spd = Number(actionButton.dataset.speed) || 420;
    liveSimSpeedMs = spd;
    if (isSimulatingCalendarLive) {
      stopLiveCalendarSimulation();
      toggleLiveCalendarSimulation();
    }
    render();
    toast(`Simulations-Tempo auf ${spd === 100 ? 'Turbo (0.1s)' : spd === 300 ? 'Schnell (0.3s)' : 'Normal (0.6s)'} gesetzt.`);
    return;
  }
  if (action === 'approve-human-fixture') {
    const fixtureId = actionButton.dataset.fixtureId;
    const teamId = actionButton.dataset.teamId || activeManager()?.id;
    const res = approveHumanFixture(state.league, fixtureId, teamId);
    if (res.error) return toast(res.error);
    state.league = res.league;
    const teamName = state.league.teams.find((t) => t.id === teamId)?.managerName || 'Manager';
    logAction('Spieltags-Zustimmung (1v1)', `${teamName} hat für Spiel ${fixtureId} abgestimmt (${res.humanConsentGranted ? 'Beide bereit · Sperre frei' : '1/2 bereit'})`);
    save(); render();
    toast(res.humanConsentGranted ? 'Beide Manager haben zugestimmt! Die Simulations-Sperre für diesen Spieltag ist aufgehoben.' : `Zustimmung für ${teamName} aktualisiert.`);
    return;
  }
  if (action === 'approve-human-fixture-both') {
    const fixtureId = actionButton.dataset.fixtureId;
    const res = approveHumanFixture(state.league, fixtureId, activeManager()?.id, { approveBoth: true });
    if (res.error) return toast(res.error);
    state.league = res.league;
    logAction('Beide Manager stimmen zu (1v1)', `Simulations-Sperre für Mensch-gegen-Mensch-Duell (${fixtureId}) freigegeben`);
    save(); render();
    toast('Beide Manager haben zugestimmt — Simulations-Sperre aufgehoben!');
    return;
  }
  if (action === 'download-career-package') {
    window.location.href = '/api/career/export-package';
    toast('Karriere-Snapshot wird heruntergeladen (super_league_career_save.json)...');
    return;
  }
  if (action === 'create-match-lobby-fixture') {
    const fixtureId = actionButton.dataset.fixtureId || '';
    const manager = activeManager();
    const res = createMatchLobby(state.league, { fixtureId, creatorTeamId: manager?.id || '' });
    if (res.error) return toast(res.error);
    state.league = res.league;
    selectedLobbyId = res.lobby.id;
    logAction(res.reused ? 'Online-Lobby geöffnet' : 'Online-Lobby erstellt', `${res.lobby.homeTeamName} vs ${res.lobby.awayTeamName} · Code ${res.lobby.code}`);
    save();
    setView('lobby');
    toast(res.reused ? `Bestehende Lobby ${res.lobby.code} geöffnet.` : `Online-Lobby ${res.lobby.code} erstellt!`);
    return;
  }
  if (action === 'select-match-lobby') {
    selectedLobbyId = actionButton.dataset.lobbyId || '';
    render();
    return;
  }
  if (action === 'copy-lobby-code') {
    const code = actionButton.dataset.code || '';
    if (code && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    toast(`Raumcode ${code} kopiert — schicke ihn deinem Gegner oder Zuschauern!`);
    return;
  }
  if (action === 'spectate-match-lobby') {
    const lobbyId = actionButton.dataset.lobbyId || '';
    const manager = activeManager();
    const res = joinMatchLobbyAsSpectator(state.league, lobbyId, manager?.id || '');
    if (res.error) return toast(res.error);
    state.league = res.league;
    selectedLobbyId = res.lobby.id;
    save(); render();
    toast(`Du schaust jetzt ${res.lobby.homeTeamName} vs ${res.lobby.awayTeamName} (${res.lobby.code}) live zu.`);
    return;
  }
  if (action === 'leave-match-lobby') {
    const lobbyId = actionButton.dataset.lobbyId || '';
    const manager = activeManager();
    const res = leaveMatchLobby(state.league, lobbyId, manager?.id || '');
    if (res.error) return toast(res.error);
    state.league = res.league;
    save(); render();
    toast('Lobby verlassen.');
    return;
  }
  if (action === 'set-lobby-host-side') {
    const lobbyId = actionButton.dataset.lobbyId || '';
    const hostSide = actionButton.dataset.hostSide || 'home';
    const res = setLobbyHostSide(state.league, lobbyId, hostSide, activeManager()?.id || '');
    if (res.error) return toast(res.error);
    state.league = res.league;
    save(); render();
    toast(`Host-PC umgestellt auf ${hostSide === 'away' ? res.lobby.awayManagerName : res.lobby.homeManagerName}.`);
    return;
  }
  if (action === 'toggle-match-lobby-ready') {
    const lobbyId = actionButton.dataset.lobbyId || '';
    const sideOverride = actionButton.dataset.side || '';
    const res = toggleLobbyReady(state.league, lobbyId, activeManager()?.id || '', { sideOverride });
    if (res.error) return toast(res.error);
    state.league = res.league;
    save(); render();
    toast(res.bothReady ? 'Beide Manager sind BEREIT! Ihr könnt jetzt anpfeifen.' : 'Bereit-Status aktualisiert.');
    return;
  }
  if (action === 'start-match-lobby') {
    const lobbyId = actionButton.dataset.lobbyId || '';
    const res = startLobbyMatch(state.league, lobbyId, activeManager()?.id || '');
    if (res.error) return toast(res.error);
    state.league = res.league;
    logAction('Online-Match gestartet (LIVE)', `${res.lobby.homeTeamName} vs ${res.lobby.awayTeamName} (${res.lobby.code})`);
    save(); render();
    toast(`Anpfiff! ${res.lobby.homeTeamName} vs ${res.lobby.awayTeamName} ist jetzt LIVE.`);
    return;
  }
  if (action === 'download-match-squad-pack') {
    const lobbyId = actionButton.dataset.lobbyId || '';
    const lobby = getLobbyList(state.league).find((l) => l.id === lobbyId);
    const pack = buildMatchSquadPackage(state.league, lobby, state.players);
    if (!pack) return toast('Kein Kader-Paket verfügbar.');
    const blob = new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `super-league-match-${lobby.code.toLowerCase()}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
    toast(`Squad-Paket für ${lobby.code} heruntergeladen!`);
    return;
  }
  if (action === 'confirm-lobby-result') {
    const lobbyId = actionButton.dataset.lobbyId || '';
    const previousLeague = structuredClone(state.league);
    const res = confirmLobbyResult(state.league, lobbyId, activeManager()?.id || '');
    if (res.error) return toast(res.error);
    let nextLeague = detectSimulationNewsEvents(previousLeague, res.league);
    nextLeague = appendNewsEvent(nextLeague, {
      id: `lobby-result-${res.lobby.id}-${res.lobby.finalScore.home}-${res.lobby.finalScore.away}`,
      type: 'human-match-result',
      homeTeamId: res.lobby.homeTeamId,
      homeTeamName: res.lobby.homeTeamName,
      awayTeamId: res.lobby.awayTeamId,
      awayTeamName: res.lobby.awayTeamName,
      homeScore: res.lobby.finalScore.home,
      awayScore: res.lobby.finalScore.away,
      round: res.lobby.round,
      createdAt: res.lobby.completedAt,
    });
    state.league = nextLeague;
    logAction('Online-Match Ergebnis bestätigt', `${res.lobby.homeTeamName} ${res.lobby.finalScore.home}:${res.lobby.finalScore.away} ${res.lobby.awayTeamName} (${res.lobby.code})`);
    save(); render();
    toast(`Ergebnis ${res.lobby.finalScore.home}:${res.lobby.finalScore.away} bestätigt und in Ligatabelle gespeichert!`);
    return;
  }
  if (action === 'dispute-lobby-result') {
    const lobbyId = actionButton.dataset.lobbyId || '';
    const res = disputeLobbyResult(state.league, lobbyId, activeManager()?.id || '');
    if (res.error) return toast(res.error);
    state.league = res.league;
    logAction('Online-Match Ergebnis angefochten', `${res.lobby.homeTeamName} vs ${res.lobby.awayTeamName} (${res.lobby.code})`);
    save(); render();
    toast('Ergebnis angefochten — der Liga-Host kann den Endstand jetzt verbindlich festlegen.');
    return;
  }
  if (action === 'select-calendar-date') {
    selectedCalendarDate = actionButton.dataset.date;
    render();
  }
  if (action === 'shift-calendar-month') {
    const current = new Date(`${selectedCalendarDate || state.league?.currentDate || '2026-08-01'}T00:00:00Z`);
    current.setUTCDate(1);
    current.setUTCMonth(current.getUTCMonth() + Number(actionButton.dataset.delta));
    selectedCalendarDate = current.toISOString().slice(0, 10);
    render();
  }
  if (action === 'select-news-category') {
    selectedNewsCategory = actionButton.dataset.category || 'all';
    render();
  }
  if (action === 'pes-headline-prev' || action === 'pes-headline-next' || action === 'pes-headline-goto') {
    const stories = buildPesHeadlineStories(state.league, state.players, activeManager()?.id || '');
    const total = stories.length || 1;
    if (action === 'pes-headline-prev') pesHeadlineIndex = (pesHeadlineIndex - 1 + total) % total;
    else if (action === 'pes-headline-next') pesHeadlineIndex = (pesHeadlineIndex + 1) % total;
    else pesHeadlineIndex = Math.max(0, Math.min(total - 1, Number(actionButton.dataset.headlineIndex) || 0));
    render();
  }
  if (action === 'toggle-notification-drawer') {
    notifDrawerOpen = !notifDrawerOpen;
    syncNotificationsUi();
  }
  if (action === 'mark-all-notifications-read') {
    const items = collectImportantNotifications(state.league, state.players, activeManager()?.id || '');
    for (const item of items) notifReadIds.add(item.id);
    syncNotificationsUi();
  }
  if (action === 'open-notification') {
    const nId = actionButton.dataset.notifId || '';
    const targetView = actionButton.dataset.targetView || 'overview';
    if (nId) notifReadIds.add(nId);
    notifDrawerOpen = false;
    dismissLiveNotificationBanner();
    syncNotificationsUi();
    setView(targetView);
  }
  if (action === 'dismiss-live-notification') {
    dismissLiveNotificationBanner();
  }
  if (action === 'like-news') {
    state.league = toggleNewsLike(state.league, actionButton.dataset.postId, activeManager()?.id || 'admin');
    save(); render();
  }
  if (action === 'repost-news') {
    state.league = toggleNewsRepost(state.league, actionButton.dataset.postId, activeManager()?.id || 'admin');
    save(); render();
  }
  if (action === 'toggle-news-comments') {
    expandedNewsCommentsPostId = expandedNewsCommentsPostId === actionButton.dataset.postId ? '' : actionButton.dataset.postId;
    render();
  }
  if (action === 'load-more-troll-comments') {
    const postId = actionButton.dataset.postId;
    if (postId && state.league) {
      state.league.news ??= [];
      let post = state.league.news.find((p) => p.id === postId);
      if (!post) {
        const derived = buildNewsFeed(state.league).find((p) => p.id === postId);
        if (derived) {
          state.league.news.unshift(derived);
          post = state.league.news[0];
        }
      }
      if (post) {
        post.comments ??= [];
        const extraComments = generateXFootballComments(post, 8, { offset: post.comments.length });
        post.comments.push(...extraComments);
        save();
        render();
        toast('8 neue X-Kommentare geladen!');
      }
    }
  }
  if (action === 'select-squad-player' || action === 'select-squad-slot-player') {
    selectedSquadPlayerId = selectedSquadPlayerId === actionButton.dataset.playerId ? '' : actionButton.dataset.playerId;
    render();
  }
  if (action === 'assign-squad-slot') {
    const playerId = selectedSquadPlayerId || actionButton.dataset.playerId;
    if (playerId) assignSquadPlayer(actionButton.dataset.slotId, playerId);
    else toast('Wähle zuerst einen Spieler von der Bank oder aus der Aufstellung.');
  }
  if (action === 'pick-player') {
    const team = nextPick();
    if (!canManagerPick(team, activeManager())) return toast(team?.managerType === 'cpu' ? 'Die CPU ist am Zug.' : 'Dieser Pick gehört dem anderen Manager.');
    const player = state.players.find((entry) => entry.id === actionButton.dataset.playerId);
    if (player) addPick(player);
  }
  if (action === 'reset-local') resetLocal();
  if (action === 'call-manager') initiateCall(actionButton.dataset.teamId);
  if (action === 'answer-call') {
    const callId = actionButton.dataset.callId;
    const res = respondToCall(state.league, callId, activeManager().id, 'accept');
    // Immediately enter the Negotiations Room (no phone shell in between!)
    txExpandedWidget = 'negotiations';
    txNegSubTab = 'player-transfer';
    txSelectedNegId = callId || '';
    txCrumpleActive = false;
    currentView = 'transfers';
    location.hash = 'transfers';
    updateLeague(res, { action: 'Anruf angenommen', detail: `${activeManager()?.name} landet direkt im Verhandlungsraum` });
  }
  if (action === 'decline-call') {
    const res = respondToCall(state.league, actionButton.dataset.callId, activeManager().id, 'decline');
    updateLeague(res, { action: 'Anruf abgelehnt', detail: `${activeManager()?.name} lehnt den Anruf ab` });
  }
  if (action === 'select-mail-item') {
    selectedMailId = actionButton.dataset.mailId || '';
    if (state.league && selectedMailId) {
      state.league = markMailRead(state.league, selectedMailId);
      save();
    }
    render();
    return;
  }
  if (action === 'set-mail-filter') {
    selectedMailFilter = actionButton.dataset.filter || 'all';
    render();
    return;
  }
  if (action === 'mark-all-mail-read') {
    if (state.league && Array.isArray(state.league.mailItems)) {
      for (const m of state.league.mailItems) {
        m.unread = false;
        m.read = true;
      }
      save();
      render();
      toast('Alle Nachrichten im Postfach als gelesen markiert.');
    }
    return;
  }
  if (action === 'set-compose-mail-fee') {
    const feeInput = document.querySelector('#mail-offer-fee');
    if (feeInput && actionButton.dataset.fee) {
      feeInput.value = actionButton.dataset.fee;
    }
    return;
  }
  if (action === 'bump-mail-counter-fee') {
    const counterInput = document.querySelector('#mail-counter-fee-input');
    if (counterInput && actionButton.dataset.fee) {
      counterInput.value = actionButton.dataset.fee;
    }
    return;
  }
  if (action === 'mail-offer-player') {
    preselectedMailTargetTeamId = actionButton.dataset.teamId || '';
    preselectedMailPlayerId = actionButton.dataset.playerId || '';
    inboxComposeClubId = preselectedMailTargetTeamId;
    inboxComposePlayerId = preselectedMailPlayerId;
    inboxActiveTab = 'TRANSFER';
    setView('mail');
    toast('Schriftliches Angebot vorbereitet: Wähle im Postfach die gewünschte Ablösesumme.');
    return;
  }
  if (action === 'mail-offer-club') {
    preselectedMailTargetTeamId = actionButton.dataset.teamId || '';
    preselectedMailPlayerId = '';
    inboxComposeClubId = preselectedMailTargetTeamId;
    inboxComposePlayerId = '';
    inboxActiveTab = 'TRANSFER';
    setView('mail');
    toast('Postfach geöffnet: Wähle den gewünschten Spieler und deine Ablöse für das schriftliche Angebot.');
    return;
  }
  if (action === 'mail-accept-offer' || action === 'mail-counter-offer' || action === 'mail-decline-offer') {
    const manager = activeManager();
    if (!state.league || !manager) return;
    const mailId = actionButton.dataset.mailId || selectedMailId;
    const decision = action === 'mail-accept-offer'
      ? 'accept'
      : action === 'mail-counter-offer'
        ? 'counter'
        : 'decline';
    const counterInput = document.querySelector('#mail-counter-fee-input');
    const counterFee = counterInput ? Number(counterInput.value) : 0;
    const res = respondToMailOffer(state.league, mailId, manager.id, {
      decision,
      counterFee,
      players: state.players,
    });
    if (res.error) return toast(res.error);
    state.league = res.league;

    if (res.transfer) {
      state.league = appendNewsEvent(state.league, {
        id: `mail-tx-${res.transfer.callId}`,
        type: 'transfer-completed',
        playerName: res.transfer.playerName,
        sellerTeamId: res.transfer.sellerTeamId,
        sellerTeamName: res.transfer.sellerTeamName,
        buyerTeamId: res.transfer.buyerTeamId,
        buyerTeamName: res.transfer.buyerTeamName,
        fee: res.transfer.fee,
        createdAt: res.transfer.signedAt,
      });
      logAction('Postfach-Verkauf abgeschlossen', `${res.transfer.playerName} wechselt für ${res.transfer.fee} Mio. € von ${res.transfer.sellerTeamName} zu ${res.transfer.buyerTeamName}`);
      save();
      render();
      showSigningAnimation(res.transfer, state.league, { autoPlayShowreel: false });
      toast(`Deal perfekt: ${res.transfer.playerName} für ${res.transfer.fee} Mio. € verkauft!`);
      return;
    }

    if (res.stage2Ready && res.agentSession) {
      activeAgentNegotiationId = res.agentSession.id;
      logAction('Stufe 1 (Ablöse) geeinigt · Stufe 2 (Agent) gestartet', `Ablöse für ${res.agentSession.playerName} (${res.agentSession.agreedFee} Mio. €) akzeptiert — jetzt Gehalt & Unterschrift mit Berater ${res.agentSession.agent.agentName}`);
      save();
      render();
      toast(`Ablöse geeinigt! Verhandle jetzt in Stufe 2 Gehalt & Laufzeit mit Berater ${res.agentSession.agent.agentName}.`);
      return;
    }

    logAction(
      decision === 'counter' ? 'Postfach-Gegenangebot' : 'Postfach-Angebot abgelehnt',
      `${manager.name} hat auf das Angebot im Postfach reagiert`,
    );
    save();
    render();
    toast(decision === 'counter' ? 'Gegenangebot im Postfach gesendet!' : 'Transferangebot im Postfach abgelehnt.');
    return;
  }
  if (action === 'open-agent-negotiation-modal') {
    const manager = activeManager();
    if (!state.league || !manager) return;
    const mailId = actionButton.dataset.mailId || '';
    const existingSessionId = actionButton.dataset.sessionId || '';
    if (existingSessionId && (state.league.agentNegotiations ?? []).some((s) => s.id === existingSessionId)) {
      activeAgentNegotiationId = existingSessionId;
      render();
      return;
    }
    const mailItem = (state.league.mailItems ?? []).find((m) => m.id === mailId);
    if (mailItem) {
      const created = createAgentNegotiationSession(state.league, {
        buyerTeamId: manager.id,
        sellerTeamId: mailItem.sellerTeamId,
        playerId: mailItem.playerId,
        agreedFee: mailItem.agreedFee || mailItem.fee,
        mode: 'transfer',
        mailId: mailItem.id,
        players: state.players,
      });
      if (created.error) return toast(created.error);
      state.league = created.league;
      activeAgentNegotiationId = created.session.id;
      save();
      render();
    }
    return;
  }
  if (action === 'start-agent-extension') {
    const manager = activeManager();
    if (!state.league || !manager) return;
    const playerId = actionButton.dataset.playerId || '';
    const created = createAgentNegotiationSession(state.league, {
      buyerTeamId: manager.id,
      sellerTeamId: manager.id,
      playerId,
      agreedFee: 0,
      mode: 'extension',
      players: state.players,
    });
    if (created.error) return toast(created.error);
    state.league = created.league;
    activeAgentNegotiationId = created.session.id;
    save();
    render();
    toast(`Berater-Gespräch mit ${created.session.agent.agentName} über ${created.session.playerName} eröffnet.`);
    return;
  }
  if (action === 'close-agent-modal') {
    activeAgentNegotiationId = '';
    renderAgentNegotiationOverlay();
    return;
  }
  if (action === 'agent-open-finance-tab') {
    activeAgentNegotiationId = '';
    renderAgentNegotiationOverlay();
    setView('finances');
    toast('Verschiebe mit dem FIFA 16 Budget-Regler Mittel ins Gehaltsbudget und kehre dann zum Agenten zurück.');
    return;
  }
  if (action === 'clear-agent-signature-pad') {
    agentSignatureStrokes = [];
    const canvas = document.querySelector('#agent-signature-pad-canvas');
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    return;
  }
  if (action === 'finalize-agent-signature') {
    const manager = activeManager();
    if (!state.league || !manager) return;
    const sessionIdToFinalize = actionButton.dataset.sessionId || activeAgentNegotiationId;
    const svgPath = strokesToSvgPath(agentSignatureStrokes);
    if (!svgPath) return toast('Bitte zeichne zuerst deine Unterschrift auf das Vertragspad.');
    const res = finalizeAgentDealWithSignature(state.league, sessionIdToFinalize, {
      svgPath,
      strokes: agentSignatureStrokes,
      signerName: manager.managerName || manager.name,
      players: state.players,
    });
    if (res.error) return toast(res.error);
    state.league = appendNewsEvent(res.league, {
      id: `agent-deal-${res.transfer.callId}`,
      type: 'transfer-completed',
      playerName: res.transfer.playerName,
      sellerTeamId: res.transfer.sellerTeamId,
      sellerTeamName: res.transfer.sellerTeamName,
      buyerTeamId: res.transfer.buyerTeamId,
      buyerTeamName: res.transfer.buyerTeamName,
      fee: res.transfer.fee,
      createdAt: res.transfer.signedAt,
    });
    activeAgentNegotiationId = '';
    logAction(
      res.session.mode === 'extension' ? 'Vertragsverlängerung mit Agent unterzeichnet' : '2-Stufen-Transfer & Agentenvertrag unterzeichnet',
      `${res.transfer.playerName} (${res.transfer.salary} Mio. €/J. · ${res.transfer.contractYears} J.) eigenhändig unterschrieben`,
    );
    save();
    render();
    showSigningAnimation(res.transfer, state.league, { autoPlayShowreel: true, fromSignatureConfirm: true });
    toast(`Vertrag mit ${res.transfer.playerName} & Berater ${res.transfer.agentName} unterzeichnet!`);
    return;
  }
  if (action === 'apply-fifa-budget-split') {
    const manager = activeManager();
    if (!state.league || !manager) return;
    const slider = document.querySelector('#fifa-budget-slider');
    const splitPct = slider ? Number(slider.value) : 75;
    const res = adjustTeamBudgetSplit(state.league, manager.id, splitPct, state.players);
    if (res.error) return toast(res.error);
    state.league = res.league;
    logAction('FIFA 16 Budget-Regler angepasst', `${manager.name}: ${res.summary.splitRatio}% Transferbudget (${res.summary.transferBudget} Mio. €) / ${100 - res.summary.splitRatio}% Freies Gehaltsbudget (${res.summary.freeWageBudget} Mio. €/J.)`);
    save();
    render();
    toast(`Budgetverteilung bestätigt: ${res.summary.transferBudget} Mio. € Transfer / ${res.summary.freeWageBudget} Mio. €/J. freies Gehaltsbudget.`);
    return;
  }
  if (action === 'hangup-call') {
    const res = respondToCall(state.league, actionButton.dataset.callId, activeManager().id, 'hangup');
    updateLeague(res, { action: 'Anruf beendet', detail: `${activeManager()?.name} hat das Gespräch beendet` });
  }
  if (action === 'dismiss-signing') {
    clearTimeout(signingTimer);
    stopDealDoneShowreelLoop();
    const overlay = document.querySelector('#signing-overlay-root');
    if (overlay) overlay.innerHTML = '';
    return;
  }
  if (action === 'replay-deal-showreel') {
    const callId = actionButton.dataset.callId || activeSigningCallId;
    const transfer = (state.league?.transfers ?? []).find(
      (t) => t.callId === callId || t.id === callId || t.sessionId === callId || t.faceToFaceSessionId === callId,
    );
    if (transfer) showSigningAnimation(transfer, state.league, { autoPlayShowreel: true });
    return;
  }
  if (action === 'clear-signature-pad') {
    recordedSignatureStrokes = [];
    const canvas = document.querySelector('#signature-pad-canvas');
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  if (action === 'save-recorded-signature') {
    const callId = actionButton.dataset.callId || activeSigningCallId;
    const manager = activeManager();
    if (!callId || !manager) return;
    const svgPath = strokesToSvgPath(recordedSignatureStrokes);
    if (!svgPath) return toast('Bitte zeichne zuerst deine Unterschrift in das Feld.');
    const transfer = (state.league?.transfers ?? []).find(
      (t) => t.callId === callId || t.id === callId || t.sessionId === callId || t.faceToFaceSessionId === callId,
    );
    const res = recordManagerSignature(state.league, transfer?.id || callId, manager.id, {
      strokes: recordedSignatureStrokes,
      svgPath,
      signedAt: new Date().toISOString(),
    });
    if (res.error) return toast(res.error);
    state.league = res.league;
    logAction('Vertrag eigenhändig unterschrieben', `${manager.managerName || manager.name} hat seine gezeichnete Unterschrift für alle Spieler gespeichert`);
    save();
    showSigningAnimation(res.transfer, state.league, { autoPlayShowreel: true, fromSignatureConfirm: true });
    toast('Deine gezeichnete Unterschrift wurde gespeichert und ist für alle Spieler sichtbar!');
  }
  if (action === 'replay-signature-modal' || action === 'replay-transfer-signature') {
    const callId = actionButton.dataset.callId || activeSigningCallId;
    const transfer = (state.league?.transfers ?? []).find(
      (t) => t.callId === callId || t.id === callId || t.sessionId === callId || t.faceToFaceSessionId === callId,
    );
    if (transfer) showSigningAnimation(transfer, state.league, { autoPlayShowreel: false });
  }
  if (action === 'accept-offer') {
    const manager = activeManager();
    const call = state.league?.calls?.find((c) => c.id === actionButton.dataset.callId);
    const lastOffer = call?.offers?.at(-1);
    // If active manager is the BUYER accepting a seller's offer, launch Stage 2 Agent Negotiation!
    if (manager && lastOffer && lastOffer.buyerTeamId === manager.id) {
      const created = createAgentNegotiationSession(state.league, {
        buyerTeamId: manager.id,
        sellerTeamId: lastOffer.sellerTeamId,
        playerId: lastOffer.playerId,
        agreedFee: lastOffer.fee,
        mode: 'transfer',
        players: state.players,
      });
      if (!created.error) {
        // Close the phone call as agreed on club fee
        const nextCalls = (created.league.calls ?? []).map((c) => (c.id === call.id ? { ...c, status: 'completed' } : c));
        state.league = { ...created.league, calls: nextCalls };
        activeAgentNegotiationId = created.session.id;
        logAction('Stufe 1 geeinigt · Stufe 2 (Agent) gestartet', `${lastOffer.playerName} (${lastOffer.fee} Mio. €) — verhandle jetzt Gehalt & Unterschrift mit Berater ${created.session.agent.agentName}`);
        save();
        render();
        toast(`Vereins-Ablöse (${lastOffer.fee} Mio. €) geeinigt! Verhandle jetzt Gehalt & Unterschrift mit dem Berater.`);
        return;
      }
    }
    const res = acceptOffer(state.league, actionButton.dataset.callId, activeManager().id);
    if (res.error) return toast(res.error);
    res.league = appendNewsEvent(res.league, {
      id: `transfer-${res.transfer.callId}-${res.transfer.playerId}`,
      type: 'transfer-completed',
      playerName: res.transfer.playerName,
      sellerTeamId: res.transfer.sellerTeamId,
      sellerTeamName: res.transfer.sellerTeamName,
      buyerTeamId: res.transfer.buyerTeamId,
      buyerTeamName: res.transfer.buyerTeamName,
      fee: res.transfer.fee,
      createdAt: res.transfer.signedAt,
    });
    updateLeague(res, { action: 'Transfer abgeschlossen', detail: `${res.transfer.playerName} wechselt für ${Number(res.transfer.fee).toLocaleString('de-DE')} Mio. von ${res.transfer.sellerTeamName} zu ${res.transfer.buyerTeamName}` });
    showSigningAnimation(res.transfer, state.league, { autoPlayShowreel: false });
  }
  if (action === 'reject-offer') {
    const call = state.league?.calls?.find((c) => c.id === actionButton.dataset.callId);
    const lastOffer = call?.offers?.at(-1);
    const res = declineOffer(state.league, actionButton.dataset.callId, activeManager().id);
    if (res.error) return toast(res.error);
    if (lastOffer) {
      res.league = appendNewsEvent(res.league, {
        id: `reject-${call.id}-${lastOffer.id}`,
        type: 'offer-rejected',
        playerName: lastOffer.playerName,
        sellerTeamId: lastOffer.sellerTeamId,
        sellerTeamName: state.league.teams.find((t) => t.id === lastOffer.sellerTeamId)?.name || '',
        buyerTeamId: lastOffer.buyerTeamId,
        buyerTeamName: state.league.teams.find((t) => t.id === lastOffer.buyerTeamId)?.name || '',
        fee: lastOffer.fee,
      });
    }
    updateLeague(res, { action: 'Angebot abgelehnt', detail: `${activeManager()?.name} lehnt das Angebot für ${lastOffer?.playerName || 'Spieler'} ab` });
  }
});
document.addEventListener('dragstart', (event) => {
  const playerCard = event.target.closest('.squad-player-card[data-player-id], .squad-slot[data-player-id]');
  if (!playerCard || !activeManager()) return;
  event.dataTransfer?.setData('text/plain', playerCard.dataset.playerId);
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
});
document.addEventListener('dragover', (event) => {
  const slot = event.target.closest('.squad-slot[data-drop-target="true"]');
  if (slot) event.preventDefault();
});
document.addEventListener('drop', (event) => {
  const slot = event.target.closest('.squad-slot[data-drop-target="true"]');
  const playerId = event.dataTransfer?.getData('text/plain');
  if (!slot || !playerId) return;
  event.preventDefault();
  assignSquadPlayer(slot.dataset.slotId, playerId);
});
document.querySelector('#active-manager').addEventListener('change', async (event) => {
  sessionStorage.setItem(`${SESSION_KEY}-manager`, event.target.value);
  selectedSquadTeamId = event.target.value;
  selectedSquadPlayerId = '';
  adminForceModalOpen = false;
  adminSyncMenuOpen = false;
  selectedInboxMessageId = '';
  refreshManagerSelector(); await heartbeatPresence(); render();
});
document.addEventListener('change', (event) => {
  if (event.target.matches('[data-wizard-setting]')) {
    const key = event.target.dataset.wizardSetting;
    const rawVal = event.target.value;
    const payload = key === 'startingBudget'
      ? { config: { startingBudget: Number(rawVal) } }
      : { [key]: rawVal };
    authFetch('/api/career/update-settings', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then((res) => res.json())
      .then((resData) => {
        if (resData?.ok && resData.state) {
          state = resData.state;
          sharedRevision = resData.revision ?? sharedRevision;
          writeLocalStorageState(localStorage, KEY, state);
          render();
        }
      })
      .catch(() => {});
    return;
  }
  if (event.target.matches('[data-action="wizard-crest-file"]')) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const checked = validateAndNormalizeCrestDataUrl(String(reader.result || ''));
      if (checked.error) {
        setupWizardError = checked.error;
        render();
        return;
      }
      setupWizardCustomCrestUrl = checked.dataUrl;
      toast('Wappen geladen — klicke „Änderungen speichern“.');
    };
    reader.readAsDataURL(file);
    return;
  }
  if (event.target.matches('[data-action="inbox-compose-club-change"]')) {
    inboxComposeClubId = event.target.value || '';
    inboxComposePlayerId = '';
    render();
    return;
  }
  if (event.target.id === 'mp-bid-player') {
    inboxComposePlayerId = event.target.value || '';
    render();
    return;
  }
  if (event.target.matches('[data-team-id]')) refreshSetupSummary();
  if (event.target.id === 'mail-target-team') {
    preselectedMailTargetTeamId = event.target.value;
    preselectedMailPlayerId = '';
    render();
    return;
  }
  if (event.target.id === 'mail-target-player') {
    preselectedMailPlayerId = event.target.value;
    render();
    return;
  }
  if (event.target.matches('[data-setup-manager-team]')) {
    const idx = Number(event.target.dataset.setupManagerTeam);
    if (setupManagers[idx]) {
      setupManagers[idx].teamId = event.target.value;
      render();
      refreshSetupSummary();
    }
    return;
  }
  if (event.target.matches('[data-wizard-team-select]')) {
    syncJoinWizardClubDefaults(event.target.value);
    renderTitleScreen(true);
    return;
  }
  if (event.target.id === 'wiz-logo-file') {
    const file = event.target.files?.[0];
    if (file) {
      compressCrestFileToDataUrl(file, (res) => {
        if (!res.ok) {
          joinWizardError = res.error || 'Ungültige Logo-Datei.';
          renderTitleScreen(true);
          return;
        }
        joinWizardError = '';
        joinWizardCustomCrestUrl = res.dataUrl;
        renderTitleScreen(true);
        toast('Eigenes Club-Logo bereit!');
      });
    }
    return;
  }
  if (event.target.id === 'wiz-color-1') {
    joinWizardPrimaryColor = event.target.value;
    return;
  }
  if (event.target.id === 'wiz-color-2') {
    joinWizardSecondaryColor = event.target.value;
    return;
  }
  if (event.target.matches('[data-branding-team-select]')) {
    selectedBrandingTeamId = event.target.value;
    pendingActiveBrandingCrest = null;
    render();
    return;
  }
  if (event.target.matches('[data-setup-branding-logo]')) {
    const teamId = event.target.dataset.setupBrandingLogo || '';
    const file = event.target.files?.[0];
    if (teamId && file) {
      compressCrestFileToDataUrl(file, (res) => {
        if (!res.ok) return toast(res.error || 'Logo konnte nicht geladen werden.');
        setupClubBranding[teamId] = {
          ...(setupClubBranding[teamId] || {}),
          customCrestUrl: res.dataUrl,
        };
        render();
        toast('Eigenes Club-Logo übernommen! Wird beim Liga-Start gespeichert.');
      });
    }
    return;
  }
  if (event.target.id === 'active-branding-logo-file') {
    const file = event.target.files?.[0];
    if (file) {
      compressCrestFileToDataUrl(file, (res) => {
        if (!res.ok) return toast(res.error || 'Logo konnte nicht geladen werden.');
        pendingActiveBrandingCrest = res.dataUrl;
        render();
        toast('Neues Club-Logo bereit — klicke auf "Branding speichern & synchronisieren"!');
      });
    }
    return;
  }
  if (event.target.matches('[data-setup-brand-primary]')) {
    const teamId = event.target.dataset.setupBrandPrimary || '';
    if (teamId) {
      setupClubBranding[teamId] = { ...(setupClubBranding[teamId] || {}), primaryColor: event.target.value };
    }
    return;
  }
  if (event.target.matches('[data-setup-brand-secondary]')) {
    const teamId = event.target.dataset.setupBrandSecondary || '';
    if (teamId) {
      setupClubBranding[teamId] = { ...(setupClubBranding[teamId] || {}), secondaryColor: event.target.value };
    }
    return;
  }
  if (event.target.matches('[data-action="switch-club-page"]')) {
    selectedClubPageId = event.target.value;
    render();
    return;
  }
  if (event.target.matches('[data-squad-team-select]')) { selectedSquadTeamId = event.target.value; selectedSquadPlayerId = ''; render(); }
  if (event.target.matches('[data-squad-preset-select]')) {
    const manager = activeManager();
    const teamId = selectedSquadTeamId || manager?.id;
    if (state.league && manager && teamId) {
      const res = setSquadTacticalPreset(state.league, teamId, event.target.value, manager.id);
      if (!res.error) {
        state.league = res.league;
        queueActiveLineupUpdate(teamId, manager.id);
        save();
        render();
        toast('Taktik-Stil aktualisiert.');
      }
    }
  }
  if (event.target.id === 'setup-team-count') {
    setupConfigTeamCount = normalizeLeagueConfig({ teamCount: Number(event.target.value) }).teamCount;
    render();
    return;
  }
  if (event.target.id === 'setup-tier-count') {
    setupConfigTierCount = normalizeLeagueConfig({ tierCount: Number(event.target.value) }).tierCount;
    render();
    return;
  }
  if (event.target.id === 'setup-acquisition-mode') {
    const nextMode = event.target.value === 'snake_draft' ? 'snake_draft' : 'bidding';
    const prevMode = setupConfigMode;
    setupConfigMode = nextMode;
    if (prevMode !== nextMode) {
      if (nextMode === 'bidding' && setupConfigBudget === 150) setupConfigBudget = 300;
      if (nextMode === 'snake_draft' && setupConfigBudget === 300) setupConfigBudget = 150;
    }
    render();
    return;
  }
  if (event.target.id === 'wonderkid-intake') {
    setupConfigWonderkids = Number(event.target.value) || 16;
    return;
  }
  if (event.target.id === 'career-select-logo-file') {
    const file = event.target.files?.[0];
    if (file) {
      compressCrestFileToDataUrl(file, (res) => {
        if (!res.ok) return toast(res.error || 'Logo konnte nicht geladen werden.');
        setupSelectCustomCrestUrl = res.dataUrl;
        render();
        toast('Eigenes Club-Logo bereit!');
      });
    }
    return;
  }
  if (event.target.id === 'career-select-primary') {
    setupSelectPrimaryColor = event.target.value;
    return;
  }
  if (event.target.id === 'career-select-secondary') {
    setupSelectSecondaryColor = event.target.value;
    return;
  }
  if (event.target.matches('[data-fm-filter="club"]')) { fmClubFilter = event.target.value; render(); }
  if (event.target.matches('[data-fm-filter="position"]')) { fmPositionFilter = event.target.value; render(); }
  if (event.target.matches('[data-fm-filter="scouting"]')) { fmScoutingFilter = event.target.value; render(); }
  if (event.target.id === 'calendar-target-date') selectedCalendarDate = event.target.value;
  if (event.target.id === 'csv-file') importCsvFile(event.target.files?.[0]);
  if (event.target.id === 'fifa-budget-slider') {
    const manager = activeManager();
    if (!state.league || !manager) return;
    const splitPct = Number(event.target.value);
    const res = adjustTeamBudgetSplit(state.league, manager.id, splitPct, state.players);
    if (res.error) return toast(res.error);
    state.league = res.league;
    logAction('Budget-Split angepasst', `${manager.name}: ${res.summary.splitRatio}% Transfer (${res.summary.transferBudget} Mio. €) / ${100 - res.summary.splitRatio}% Gehalt (${res.summary.freeWageBudget} Mio. €/J.)`);
    save();
    render();
    toast(`Budget aktualisiert: ${res.summary.transferBudget.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}M Transfer · ${res.summary.freeWageBudget.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}M/J. Gehalt`);
    return;
  }
});
document.addEventListener('input', (event) => {
  if (event.target.matches('[data-wizard-setting="startingBudget"]')) {
    const counter = document.querySelector('[data-wizard-budget-display] [data-rb-counter="1"]');
    if (counter) updateOdometerCounter(counter, Number(event.target.value));
    return;
  }
  if (event.target.id === 'fifa-budget-slider') {
    const manager = activeManager();
    if (!state.league || !manager) return;
    const ratio = Number(event.target.value);
    const wagePct = 100 - ratio;
    const fin = getTeamFinanceSummary(state.league, manager.id, state.players);
    const pool = Number(fin.totalDisposablePool ?? fin.AllocatablePool ?? 0);
    const nextTx = Math.round(pool * (ratio / 100) * 10) / 10;
    const nextFreeWage = Math.max(2.0, Math.round((pool - nextTx) * 10) / 10);
    const fmt = (v) => v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const txLabel = document.querySelector('#fifa-slider-tx-val');
    const wageLabel = document.querySelector('#fifa-slider-wage-val');
    const ratioLabel = document.querySelector('#fifa-slider-ratio-label');
    const statusEl = document.querySelector('#fifa-slider-live-status');
    const splitRoot = document.querySelector('[data-testid="finance-split-bar"]');
    if (txLabel) txLabel.textContent = `${fmt(nextTx)} Mio. €`;
    if (wageLabel) wageLabel.textContent = `${fmt(nextFreeWage)} Mio. €/J.`;
    if (ratioLabel) ratioLabel.textContent = `${ratio}% Transfer / ${wagePct}% Gehalt`;
    if (statusEl) statusEl.textContent = 'Loslassen zum Speichern';
    if (splitRoot) {
      const txSeg = splitRoot.querySelector('.tf-split-seg.is-transfer');
      const wageSeg = splitRoot.querySelector('.tf-split-seg.is-wage');
      const thumb = splitRoot.querySelector('.tf-split-thumb');
      const txInline = splitRoot.querySelector('.tf-split-transfer-inline');
      const wageInline = splitRoot.querySelector('.tf-split-wage-inline');
      if (txSeg) { txSeg.style.width = `${ratio}%`; }
      if (wageSeg) { wageSeg.style.width = `${wagePct}%`; }
      if (thumb) { thumb.style.left = `${ratio}%`; }
      if (txInline) txInline.textContent = `${fmt(nextTx)}M (${ratio}%)`;
      if (wageInline) wageInline.textContent = `${fmt(nextFreeWage)}M/J. (${wagePct}%)`;
    }
    const kpiTxVal = document.querySelector('[data-anim-key="finance-tx-budget"]');
    const kpiWageVal = document.querySelector('[data-anim-key="finance-wage-budget"]');
    const kpiTxPill = document.querySelector('[data-testid="finance-kpi-transfer"] .tf-kpi-pill');
    const kpiWagePill = document.querySelector('[data-testid="finance-kpi-wage"] .tf-kpi-pill');
    if (kpiTxVal) kpiTxVal.textContent = `${fmt(nextTx)} Mio. €`;
    if (kpiWageVal) kpiWageVal.textContent = `${fmt(nextFreeWage)} Mio. €/J.`;
    if (kpiTxPill) kpiTxPill.textContent = `${ratio}%`;
    if (kpiWagePill) kpiWagePill.textContent = `${wagePct}%`;
    return;
  }
  if (event.target.id === 'wiz-invite-code') {
    joinWizardCodeInput = String(event.target.value || '').toUpperCase().slice(0, 40);
    return;
  }
  if (event.target.id === 'wiz-club-name') {
    joinWizardClubName = event.target.value;
    return;
  }
  if (event.target.id === 'wiz-club-code') {
    joinWizardClubCode = String(event.target.value || '').toUpperCase().slice(0, 5);
    return;
  }
  if (event.target.matches('[data-online-room-input]')) {
    setupRoomCode = String(event.target.value || '').toUpperCase().slice(0, 40);
    return;
  }
  if (event.target.matches('[data-setup-brand-name]')) {
    const teamId = event.target.dataset.setupBrandName || '';
    if (teamId) {
      setupClubBranding[teamId] = { ...(setupClubBranding[teamId] || {}), name: event.target.value };
      const clubLabel = root.querySelector(`label[for="${teamId}"] .club-name`);
      if (clubLabel && event.target.value.trim()) {
        clubLabel.textContent = event.target.value.trim();
      }
    }
    return;
  }
  if (event.target.matches('[data-setup-brand-code]')) {
    const teamId = event.target.dataset.setupBrandCode || '';
    if (teamId) {
      setupClubBranding[teamId] = { ...(setupClubBranding[teamId] || {}), code: event.target.value.toUpperCase() };
    }
    return;
  }
  if (event.target.id === 'active-branding-primary' || event.target.id === 'active-branding-secondary') {
    const sibling = event.target.nextElementSibling;
    if (sibling) sibling.textContent = String(event.target.value || '').toUpperCase();
    return;
  }
  if (event.target.matches('[data-setup-manager-name]')) {
    const idx = Number(event.target.dataset.setupManagerName);
    if (setupManagers[idx]) {
      setupManagers[idx].name = event.target.value;
      refreshSetupSummary();
      const assignedTeamId = setupManagers[idx].teamId;
      const tag = root.querySelector(`label[for="${assignedTeamId}"] .team-human-tag`);
      if (tag) {
        tag.innerHTML = `${icon('squad', { size: 10 })} ${escapeHtml(event.target.value || 'Manager')}`;
      }
    }
    return;
  }
  if (event.target.id === 'starting-budget') {
    setupConfigBudget = Math.max(80, Math.min(500, Number(event.target.value) || 300));
    return;
  }
  if (event.target.id === 'career-select-club-name') {
    setupSelectClubName = event.target.value;
    return;
  }
  if (event.target.id === 'career-select-club-code') {
    setupSelectClubCode = String(event.target.value || '').toUpperCase().slice(0, 5);
    return;
  }
  if (event.target.matches('[data-bidding-search]')) {
    biddingSearchQuery = event.target.value;
    const activeId = event.target.id;
    const caret = event.target.selectionStart;
    render();
    const nextInput = document.getElementById(activeId);
    if (nextInput) {
      nextInput.focus();
      try { nextInput.setSelectionRange(caret, caret); } catch { /* ignore */ }
    }
    return;
  }
  if (event.target.matches('[data-fa-search]')) {
    faSearchQuery = event.target.value;
    const activeId = event.target.id;
    const caret = event.target.selectionStart;
    render();
    const nextInput = document.getElementById(activeId);
    if (nextInput) {
      nextInput.focus();
      try { nextInput.setSelectionRange(caret, caret); } catch { /* ignore */ }
    }
    return;
  }
  if (event.target.closest('#bidding-offer-form')) {
    const form = event.target.closest('#bidding-offer-form');
    const playerId = form.dataset.playerId || '';
    const data = new FormData(form);
    const draft = {
      playerId,
      salary: Number(data.get('salary') || 0),
      signingBonus: Number(data.get('signingBonus') || 0),
      years: Number(data.get('years') || 3),
      promisedRole: String(data.get('promisedRole') || 'Wichtig'),
      releaseClause: data.get('releaseClause') ? Number(data.get('releaseClause')) : '',
    };
    biddingOfferDraft = draft;
    const previewEl = form.querySelector('[data-bidding-demand-preview]');
    const player = getRealDraftPool().find((p) => p.id === playerId);
    const manager = activeManager();
    if (previewEl && player && state.league) {
      previewEl.outerHTML = renderDemandEvaluationBox(state.league, player, draft, manager?.id || '');
    }
    const costEl = form.querySelector('[data-bidding-cost-preview]');
    const costCounter = costEl?.querySelector('[data-rb-counter="1"]');
    if (costCounter) {
      updateOdometerCounter(costCounter, draft.salary + draft.signingBonus);
    } else if (costEl) {
      costEl.textContent = `${(draft.salary + draft.signingBonus).toFixed(1)} Mio. €`;
    }
    const totalEl = form.querySelector('[data-bidding-total-preview]');
    const totalCounter = totalEl?.querySelector('[data-rb-counter="1"]');
    if (totalCounter) {
      updateOdometerCounter(totalCounter, draft.salary * draft.years + draft.signingBonus);
    }
    const totalLabel = totalEl?.previousElementSibling;
    if (totalLabel && totalLabel.tagName === 'SMALL') {
      totalLabel.textContent = `Gesamtvolumen (${draft.years} J.)`;
    }
    const submitSummary = form.querySelector('.bid-cost-summary strong');
    if (submitSummary) {
      submitSummary.textContent = `${(draft.salary + draft.signingBonus).toFixed(1)} Mio. €`;
    }
    return;
  }
  if (event.target.closest('#free-agency-offer-form')) {
    const form = event.target.closest('#free-agency-offer-form');
    const playerId = form.dataset.playerId || '';
    const data = new FormData(form);
    const draft = {
      playerId,
      salary: Number(data.get('salary') || 0),
      signingBonus: Number(data.get('signingBonus') || 0),
      years: Number(data.get('years') || 3),
      promisedRole: String(data.get('promisedRole') || 'Wichtig'),
      releaseClause: data.get('releaseClause') ? Number(data.get('releaseClause')) : '',
    };
    faOfferDraft = draft;
    const previewEl = form.querySelector('[data-bidding-demand-preview]');
    const player = (state.players || []).find((p) => p.id === playerId)
      || (state.league?.freeAgents || []).find((p) => p.id === playerId);
    const manager = activeManager();
    if (previewEl && player && state.league) {
      previewEl.outerHTML = renderDemandEvaluationBox(state.league, player, draft, manager?.id || '');
    }
    return;
  }
  if (event.target.matches('[data-fm-filter="search"]')) {
    fmSearchQuery = event.target.value;
    const activeId = event.target.id;
    const caret = event.target.selectionStart;
    render();
    const nextInput = document.getElementById(activeId);
    if (nextInput) {
      nextInput.focus();
      try { nextInput.setSelectionRange(caret, caret); } catch { /* ignore */ }
    }
  }
});
document.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (event.target.matches('form[data-scout-contract-form]')) {
    const manager = activeManager();
    if (!state.league || !manager?.id) return toast('Wähle zuerst deinen Liga-Verein aus.');
    const scoutId = event.target.dataset.scoutId || '';
    const values = Object.fromEntries(new FormData(event.target).entries());
    const res = submitScoutContractOffer(state.league, manager.id, scoutId, {
      role: values.role || 'regional',
      offeredSalary: Number(values.offeredSalary) || 1.2,
      contractYears: Number(values.contractYears) || 3,
      signingBonus: Number(values.signingBonus) || 0,
      buyoutFee: Number(values.buyoutFee) || 0,
      releaseClause: values.releaseClause || 'standard',
    });
    if (res.error) return toast(res.error);
    state.league = res.league;
    txScoutContractModal = null;
    logAction('Scout-Angebot eingereicht', res.message);
    save();
    render();
    toast(res.message);
    return;
  }
  if (event.target.matches('form[data-form="queue-transfer-bid"]')) {
    const manager = activeManager();
    if (!state.league || !manager?.id) return toast('Wähle zuerst deinen Liga-Verein aus.');
    if (syncActionInFlight) return;
    const values = Object.fromEntries(new FormData(event.target).entries());
    let action;
    try {
      action = buildTransferBidAction(manager.id, values);
    } catch (error) {
      return toast(error.message || 'Transferangebot ist ungültig.');
    }
    syncActionInFlight = true;
    render();
    try {
      const remote = await postSyncEndpoint('/api/sync/queue-action', { action });
      if (remote.ok) {
        inboxComposeClubId = action.sellerTeamId;
        inboxComposePlayerId = action.playerId;
        render();
        toast('Transferangebot ist für den nächsten gemeinsamen Tages-Sync vorgemerkt.');
        return;
      }
      if (!remote.fallback) return toast(remote.error || 'Transferangebot konnte nicht vorgemerkt werden.');
      const result = queuePendingAction(state.league, action);
      if (result.error) return toast(result.error);
      state.league = result.league;
      inboxComposeClubId = action.sellerTeamId;
      inboxComposePlayerId = action.playerId;
      save();
      render();
      toast('Transferangebot ist für den nächsten gemeinsamen Tages-Sync vorgemerkt.');
    } finally {
      syncActionInFlight = false;
      render();
    }
    return;
  }
  if (event.target.id === 'sl-proposal-doc-form') {
    const manager = activeManager();
    if (!state.league || !manager || !txActiveProposalDraft) return;
    const data = new FormData(event.target);
    const playerId = txActiveProposalDraft.playerId;
    if (txActiveProposalDraft.isFreeAgent) {
      const years = Number(data.get('years') || 4);
      const rawPlayer = state.players.find((p) => p.id === playerId);
      if (!rawPlayer) return toast('Spieler nicht im Pool gefunden.');
      const res = signFreeAgent(state.league, manager.id, rawPlayer, { contractYears: years });
      if (res.error) return toast(res.error);
      state.league = res.league;
      txActiveProposalDraft = null;
      txCrumpleActive = false;
      logAction('Vertrags-Proposal unterzeichnet', `${rawPlayer.name} wechselt ablösefrei für ${years} Jahre zu ${manager.name}`);
      save();
      render();
      toast(`${rawPlayer.name} per Vertrags-Proposal verpflichtet (${years} Jahre)!`);
      return;
    }
    const fee = Number(data.get('fee') || txActiveProposalDraft.defaultFee || 25);
    const note = String(data.get('note') || 'Transfer-Proposal aus der Kaderplanung');
    const swapPlayerId = String(data.get('swapPlayerId') || '').trim();
    const res = sendMailTransferOffer(state.league, {
      fromTeamId: manager.id,
      toTeamId: txActiveProposalDraft.targetTeamId,
      playerId,
      fee,
      note,
      ...(swapPlayerId ? { swapPlayerId } : {}),
      players: state.players,
    });
    if (res.error) return toast(res.error);
    state.league = res.league;
    txActiveProposalDraft = null;
    txCrumpleActive = false;
    txExpandedWidget = 'negotiations';
    txNegSubTab = 'player-transfer';
    txSelectedNegId = res.cpuReplyMail?.id || res.mailItem?.id || '';
    if (res.stage2Session) {
      activeAgentNegotiationId = res.stage2Session.id;
    }
    logAction('Transfer-Proposal gesendet', `${manager.name} sendet offizielles Proposal (${fee} Mio. €) für ${res.mailItem.playerName}`);
    save();
    render();
    toast(res.stage2Session
      ? `Proposal (${fee} Mio. €) akzeptiert! Verhandle jetzt Gehalt & Unterschrift mit dem Berater.`
      : `Offizielles Proposal (${fee} Mio. €) im Verhandlungsraum zugestellt!`);
    return;
  }
  if (event.target.id === 'mail-offer-compose-form') {
    const manager = activeManager();
    if (!state.league || !manager) return;
    const data = new FormData(event.target);
    const toTeamId = String(data.get('toTeamId') || '');
    const playerId = String(data.get('playerId') || '');
    const fee = Number(data.get('fee') || 0);
    const note = String(data.get('note') || '');
    const res = sendMailTransferOffer(state.league, {
      fromTeamId: manager.id,
      toTeamId,
      playerId,
      fee,
      note,
      players: state.players,
    });
    if (res.error) return toast(res.error);
    state.league = res.league;
    selectedMailId = res.cpuReplyMail?.id || res.mailItem.id;
    if (res.stage2Session) {
      activeAgentNegotiationId = res.stage2Session.id;
      logAction('Postfach-Angebot akzeptiert · Stufe 2 (Agent) bereit', `${res.mailItem.toTeamName} akzeptiert ${fee} Mio. € für ${res.mailItem.playerName} — jetzt Gehalt & Unterschrift mit Agent ${res.stage2Session.agent.agentName}`);
      save();
      render();
      toast(`${res.mailItem.toTeamName} nimmt dein Angebot (${fee} Mio. €) an! Verhandle jetzt in Stufe 2 mit dem Berater.`);
      return;
    }
    logAction('Schriftliches Angebot per Postfach gesendet', `${manager.name} bietet ${fee} Mio. € an ${res.mailItem.toTeamName} für ${res.mailItem.playerName}`);
    save();
    render();
    if (res.cpuReplyMail) {
      toast(`Antwort im Postfach: ${res.cpuReplyMail.subject}`);
    } else {
      toast(`Schriftliches Angebot (${fee} Mio. €) wurde in das Postfach von ${res.mailItem.toTeamName} zugestellt!`);
    }
    return;
  }
  if (event.target.id === 'agent-contract-offer-form') {
    const manager = activeManager();
    if (!state.league || !manager) return;
    const sessionIdToSubmit = event.target.dataset.sessionId || activeAgentNegotiationId;
    const data = new FormData(event.target);
    const res = submitAgentContractOffer(state.league, sessionIdToSubmit, {
      salary: Number(data.get('salary') || 0),
      years: Number(data.get('years') || 3),
      signingBonus: Number(data.get('signingBonus') || 0),
      role: String(data.get('role') || 'Stammspieler'),
      players: state.players,
    });
    if (res.error) return toast(res.error);
    state.league = res.league;
    save();
    renderAgentNegotiationOverlay();
    if (res.decision === 'accept') {
      toast(`Berater ${res.session.agent.agentName} nimmt dein Vertragsangebot an! Zeichne jetzt unten deine Unterschrift.`);
    } else if (res.decision === 'counter') {
      toast(`Gegenforderung von Berater ${res.session.agent.agentName}: ${res.session.demandedSalary} Mio. €/J.`);
    } else {
      toast(`Berater ${res.session.agent.agentName} hat die Verhandlungen abgebrochen.`);
    }
    return;
  }
  if (event.target.id === 'wizard-auth-form') {
    const mode = event.target.dataset.mode === 'login' ? 'login' : 'register';
    const data = new FormData(event.target);
    const username = String(data.get('username') || '').trim();
    const password = String(data.get('password') || '');
    const passwordConfirm = String(data.get('passwordConfirm') || '');
    if (mode === 'register' && password !== passwordConfirm) {
      joinWizardError = 'Die beiden Passwörter stimmen nicht überein.';
      renderTitleScreen(true);
      return;
    }
    joinWizardBusy = true;
    joinWizardError = '';
    renderTitleScreen(true);
    authFetch(mode === 'login' ? '/api/auth/login' : '/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    })
      .then((res) => res.json())
      .then(async (resData) => {
        joinWizardBusy = false;
        if (!resData || !resData.ok) {
          joinWizardError = resData?.error || 'Anmeldung fehlgeschlagen.';
          renderTitleScreen(true);
          return;
        }
        if (resData.token) setStoredAuthToken(resData.token);
        joinWizardStep = 2;
        joinWizardError = '';
        await fetchAuthMe({ autoOpenForRemote: false });
        fetchOnlineNetworkInfo({ silent: true, forceRender: false });
        renderTitleScreen(true);
        toast(mode === 'register'
          ? `Konto @${resData.account?.username || username} erstellt! Gib jetzt den Einladungs-Code ein.`
          : `Willkommen zurück, @${resData.account?.username || username}!`);
      })
      .catch(() => {
        joinWizardBusy = false;
        joinWizardError = 'Online-Server antwortet nicht.';
        renderTitleScreen(true);
      });
    return;
  }
  if (event.target.id === 'wizard-code-form') {
    const data = new FormData(event.target);
    const code = String(data.get('code') || '').trim().toUpperCase();
    joinWizardCodeInput = code;
    if (!code) {
      joinWizardError = 'Bitte gib zuerst den Einladungs-Code vom Host ein.';
      renderTitleScreen(true);
      return;
    }
    joinWizardBusy = true;
    joinWizardError = '';
    renderTitleScreen(true);
    authFetch('/api/auth/verify-code', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code }),
    })
      .then((res) => res.json())
      .then(async (resData) => {
        joinWizardBusy = false;
        if (!resData || !resData.ok) {
          joinWizardError = resData?.error || 'Ungültiger Einladungs-Code.';
          renderTitleScreen(true);
          return;
        }
        joinWizardVerifiedCode = resData.code || code;
        joinWizardTeams = Array.isArray(resData.teams) ? resData.teams : [];
        if (isSetupWizardPhase(resData.careerPhase)) {
          joinWizardError = '';
          titleScreenOpen = false;
          titleJoinModalOpen = false;
          setupWizardOpen = true;
          setupWizardStep = resData.careerPhase;
          await fetchAuthMe({ autoOpenForRemote: false });
          await pollSharedState().catch(() => {});
          render();
          toast('Code bestätigt! Wähle jetzt dein Team in der synchronisierten Lobby.');
          return;
        }
        const preferred = joinWizardTeams.find((t) => t.isMine) || joinWizardTeams.find((t) => !t.taken) || joinWizardTeams[0];
        if (preferred) syncJoinWizardClubDefaults(preferred.id);
        joinWizardStep = 3;
        joinWizardError = '';
        renderTitleScreen(true);
        toast(`Code bestätigt! Wähle jetzt deinen Verein & lade dein Club-Logo hoch.`);
      })
      .catch(() => {
        joinWizardBusy = false;
        joinWizardError = 'Code-Prüfung fehlgeschlagen — Server nicht erreichbar.';
        renderTitleScreen(true);
      });
    return;
  }
  if (event.target.id === 'wizard-claim-form') {
    const data = new FormData(event.target);
    const teamId = String(data.get('teamId') || joinWizardSelectedTeamId || '').trim();
    const clubName = String(data.get('clubName') || joinWizardClubName || '').trim();
    const shortName = String(data.get('shortName') || joinWizardClubCode || '').trim().toUpperCase();
    const primaryColor = String(data.get('primaryColor') || joinWizardPrimaryColor || '').trim();
    const secondaryColor = String(data.get('secondaryColor') || joinWizardSecondaryColor || '').trim();
    if (!teamId) {
      joinWizardError = 'Bitte wähle einen freien Verein aus.';
      renderTitleScreen(true);
      return;
    }
    joinWizardBusy = true;
    joinWizardError = '';
    renderTitleScreen(true);
    const payload = {
      code: joinWizardVerifiedCode || joinWizardCodeInput,
      teamId,
      ...(clubName.length >= 2 ? { clubName } : {}),
      ...(shortName.length >= 2 ? { shortName } : {}),
      ...(primaryColor ? { primaryColor } : {}),
      ...(secondaryColor ? { secondaryColor } : {}),
      ...(joinWizardCustomCrestUrl ? { customCrestUrl: joinWizardCustomCrestUrl } : {}),
    };
    authFetch('/api/auth/join-league', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then((res) => res.json())
      .then(async (resData) => {
        joinWizardBusy = false;
        if (!resData || !resData.ok) {
          joinWizardError = resData?.error || 'Verein konnte nicht übernommen werden.';
          renderTitleScreen(true);
          return;
        }
        if (resData.state) {
          state = resData.state;
          sharedRevision = resData.revision ?? sharedRevision;
          writeLocalStorageState(localStorage, KEY, state);
        }
        sessionStorage.setItem(`${SESSION_KEY}-manager`, teamId);
        selectedSquadTeamId = teamId;
        await fetchAuthMe({ autoOpenForRemote: false });
        refreshManagerSelector();
        heartbeatPresence();
        setupBuilderOpen = false;
        joinWizardError = '';
        if (location.search.includes('join=')) {
          history.replaceState(null, '', `${location.pathname}#overview`);
        }
        enterSuperLeague('overview');
        toast(`Willkommen @${resData.account?.username || authState.account?.username || 'Manager'}! ${resData.team?.name || 'Dein Verein'} ist startklar.`);
      })
      .catch(() => {
        joinWizardBusy = false;
        joinWizardError = 'Verbindung zum Online-Server unterbrochen.';
        renderTitleScreen(true);
      });
    return;
  }
  if (event.target.id === 'title-join-league-form') {
    const data = new FormData(event.target);
    const managerName = String(data.get('managerName') || '').trim() || 'Mitspieler';
    const teamId = String(data.get('teamId') || 'club-1');
    const roomCode = String(data.get('roomCode') || 'SUPER-LEAGUE-26').trim();

    if (state.league && Array.isArray(state.league.teams)) {
      const targetTeam = state.league.teams.find((t) => t.id === teamId);
      if (targetTeam) {
        targetTeam.managerType = 'human';
        targetTeam.managerName = managerName;
      }
      if (roomCode) {
        state.league.onlineLobby = {
          ...(state.league.onlineLobby || {}),
          networkRoomName: roomCode,
        };
      }
      sessionStorage.setItem(`${SESSION_KEY}-manager`, teamId);
      selectedSquadTeamId = teamId;
      logAction('Mitspieler beigetreten', `${managerName} übernimmt ${targetTeam?.name || teamId} (Lobby ${roomCode})`);
      save();
      refreshManagerSelector();
      heartbeatPresence();
      setupBuilderOpen = false;
      if (location.search.includes('join=')) {
        history.replaceState(null, '', `${location.pathname}#overview`);
      }
      enterSuperLeague('overview');
      toast(`${managerName} ist der Super League beigetreten und steuert jetzt ${targetTeam?.name || 'das Team'}!`);
      return;
    }

    const existingIdx = setupManagers.findIndex((m) => m.teamId === teamId);
    if (existingIdx >= 0) {
      setupManagers[existingIdx].name = managerName;
    } else {
      setupManagers.push({
        id: `mgr-${Date.now()}`,
        name: managerName,
        teamId,
      });
    }
    setupRoomCode = roomCode || setupRoomCode;
    setupBuilderOpen = true;
    if (location.search.includes('join=')) {
      history.replaceState(null, '', `${location.pathname}#setup`);
    }
    enterSuperLeague('setup');
    toast(`${managerName} wurde dem Liga-Setup hinzugefügt! Bestätige jetzt den Start der Super League.`);
    return;
  }
  if (event.target.id === 'wizard-branding-form') {
    const teamId = String(event.target.dataset.teamId || '').trim();
    const data = new FormData(event.target);
    const clubName = String(data.get('clubName') || '').trim();
    const shortName = String(data.get('shortName') || '').trim().toUpperCase();
    const primaryColor = String(data.get('primaryColor') || '').trim();
    const secondaryColor = String(data.get('secondaryColor') || '').trim();
    setupWizardBusy = true;
    setupWizardError = '';
    render();
    authFetch('/api/career/select-team', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        teamId,
        code: joinWizardVerifiedCode || state.league?.onlineLobby?.networkRoomName || '',
        clubName,
        shortName,
        primaryColor,
        secondaryColor,
        ...(setupWizardCustomCrestUrl ? { customCrestUrl: setupWizardCustomCrestUrl } : {}),
      }),
    })
      .then((res) => res.json())
      .then((resData) => {
        setupWizardBusy = false;
        if (!resData || !resData.ok) {
          setupWizardError = resData?.error || 'Vereins-Branding konnte nicht gespeichert werden.';
          render();
          return;
        }
        if (resData.state) {
          state = resData.state;
          sharedRevision = resData.revision ?? sharedRevision;
          writeLocalStorageState(localStorage, KEY, state);
        }
        setupWizardEditingBranding = false;
        setupWizardCustomCrestUrl = '';
        render();
        toast('Vereins-Änderungen gespeichert!');
      })
      .catch(() => {
        setupWizardBusy = false;
        setupWizardError = 'Verbindung zum Server fehlgeschlagen.';
        render();
      });
    return;
  }
  if (event.target.id === 'active-club-branding-form') {
    const teamId = event.target.dataset.teamId || selectedBrandingTeamId;
    if (!teamId || !state.league) return;
    const data = new FormData(event.target);
    const payload = {
      teamId,
      name: String(data.get('name') || '').trim(),
      shortName: String(data.get('shortName') || '').trim().toUpperCase(),
      primaryColor: String(data.get('primaryColor') || '').trim(),
      secondaryColor: String(data.get('secondaryColor') || '').trim(),
    };
    if (pendingActiveBrandingCrest === '') {
      payload.clearCrest = true;
    } else if (typeof pendingActiveBrandingCrest === 'string' && pendingActiveBrandingCrest.startsWith('data:image/')) {
      payload.customCrestUrl = pendingActiveBrandingCrest;
    }
    authFetch('/api/club-branding', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then((res) => res.json())
      .then((result) => {
        if (!result || !result.ok) {
          toast(result?.error || 'Vereins-Branding konnte nicht gespeichert werden.');
          return;
        }
        if (result.state) {
          state = result.state;
          sharedRevision = result.revision ?? sharedRevision;
          writeLocalStorageState(localStorage, KEY, state);
        }
        pendingActiveBrandingCrest = null;
        refreshManagerSelector();
        render();
        toast(`Club-Branding für ${result.team?.name || payload.name} gespeichert & synchronisiert!`);
      })
      .catch(() => {
        // Offline local fallback
        const target = state.league?.teams?.find((t) => t.id === teamId);
        if (!target) return toast('Verein nicht gefunden.');
        if (payload.name.length >= 2) target.name = payload.name;
        if (/^[A-Z0-9]{2,5}$/.test(payload.shortName)) {
          target.code = payload.shortName;
          target.shortName = payload.shortName;
        }
        if (/^#[0-9a-fA-F]{6}$/.test(payload.primaryColor)) target.primaryColor = payload.primaryColor.toUpperCase();
        if (/^#[0-9a-fA-F]{6}$/.test(payload.secondaryColor)) target.secondaryColor = payload.secondaryColor.toUpperCase();
        if (payload.clearCrest) {
          const cleared = clearClubCustomCrest(state.league, teamId);
          if (cleared.ok) state.league = cleared.league;
        } else if (payload.customCrestUrl) {
          const applied = setClubCustomCrest(state.league, teamId, payload.customCrestUrl);
          if (applied.error) return toast(applied.error);
          state.league = applied.league;
        }
        pendingActiveBrandingCrest = null;
        save();
        refreshManagerSelector();
        render();
        toast(`Club-Branding lokal für ${target.name} gespeichert.`);
      });
    return;
  }
  if (event.target.id === 'setup-form') {
    await createCareerFromSetup(event.target);
    return;
  }
  if (event.target.id === 'career-team-claim-form') {
    const teamId = event.target.dataset.teamId || setupSelectTeamId || '';
    if (!teamId || !state.league) return toast('Bitte wähle zuerst einen Verein aus.');
    const data = new FormData(event.target);
    const clubName = String(data.get('clubName') || setupSelectClubName || '').trim();
    const shortName = String(data.get('shortName') || setupSelectClubCode || '').trim().toUpperCase();
    const primaryColor = String(data.get('primaryColor') || setupSelectPrimaryColor || '').trim();
    const secondaryColor = String(data.get('secondaryColor') || setupSelectSecondaryColor || '').trim();
    const payload = {
      teamId,
      ...(clubName.length >= 2 ? { clubName } : {}),
      ...(shortName.length >= 2 ? { shortName } : {}),
      ...(primaryColor ? { primaryColor } : {}),
      ...(secondaryColor ? { secondaryColor } : {}),
      ...(setupSelectCustomCrestUrl ? { customCrestUrl: setupSelectCustomCrestUrl } : {}),
    };

    if (sharedReady) {
      try {
        const res = await authFetch('/api/career/select-team', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const resData = await res.json();
        if (!res.ok || !resData?.ok) {
          return toast(resData?.error || 'Verein konnte nicht übernommen werden.');
        }
        sessionStorage.setItem(`${SESSION_KEY}-manager`, teamId);
        selectedSquadTeamId = teamId;
        await fetchAuthMe({ autoOpenForRemote: false });
        await pollSharedState();
        render();
        toast(`Verein übernommen: ${resData.team?.name || clubName || teamId}!`);
        return;
      } catch {
        // Offline fallback below
      }
    }

    const account = authState.account || {
      id: 'local-host',
      username: setupManagers[0]?.name || 'Admin',
      role: 'host',
    };
    const res = claimTeamInCareer(state.league, account, teamId, payload);
    if (!res.ok) return toast(res.error);
    state.league = res.league;
    sessionStorage.setItem(`${SESSION_KEY}-manager`, teamId);
    selectedSquadTeamId = teamId;
    save();
    refreshManagerSelector();
    render();
    toast(`Verein übernommen: ${res.team?.name || teamId}!`);
    return;
  }
  if (event.target.id === 'bidding-offer-form') {
    const manager = activeManager();
    if (!state.league || !manager?.id) return toast('Kein aktiver Verein.');
    const playerId = event.target.dataset.playerId || biddingSelectedPlayerId || '';
    const data = new FormData(event.target);
    const offerPayload = {
      salary: Number(data.get('salary')),
      signingBonus: Number(data.get('signingBonus') || 0),
      years: Number(data.get('years') || 3),
      promisedRole: String(data.get('promisedRole') || 'Wichtig'),
      releaseClause: data.get('releaseClause') ? Number(data.get('releaseClause')) : null,
    };
    if (sharedReady) {
      try {
        const res = await authFetch('/api/bidding/offer', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ teamId: manager.id, playerId, ...offerPayload }),
        });
        const payload = await res.json();
        if (!res.ok || !payload?.ok) {
          return toast(payload?.error || 'Gebot konnte nicht abgegeben werden.');
        }
        biddingOfferDraft = null;
        await pollSharedState();
        render();
        toast(`Gebot eingereicht! Verfügbares Budget: ${Number(payload.availableBudget || 0).toFixed(1)} Mio. €`);
        return;
      } catch {
        // Offline fallback below
      }
    }
    const res = submitPreseasonBid(state.league, manager.id, playerId, offerPayload, {
      playerPool: getRealDraftPool(),
      now: Date.now(),
    });
    if (!res.ok) return toast(res.error);
    state.league = res.league;
    biddingOfferDraft = null;
    save();
    render();
    toast(`Gebot eingereicht! Verfügbares Budget: ${Number(res.availableBudget || 0).toFixed(1)} Mio. €`);
    return;
  }
  if (event.target.id === 'free-agency-offer-form') {
    const manager = activeManager();
    if (!state.league || !manager?.id) return toast('Kein aktiver Verein.');
    const playerId = event.target.dataset.playerId || faSelectedPlayerId || '';
    const data = new FormData(event.target);
    const action = {
      type: 'FREE_AGENT_BID',
      actorTeamId: manager.id,
      buyerTeamId: manager.id,
      playerId,
      salary: Number(data.get('salary')),
      signingBonus: Number(data.get('signingBonus') || 0),
      years: Number(data.get('years') || 3),
      promisedRole: String(data.get('promisedRole') || 'Wichtig'),
      releaseClause: data.get('releaseClause') ? Number(data.get('releaseClause')) : null,
      playerPool: state.players || [],
    };
    if (sharedReady) {
      const remote = await postSyncEndpoint('/api/sync/queue-action', { action });
      if (remote.ok) {
        faOfferDraft = null;
        render();
        toast('Free-Agent-Angebot für den nächsten Tages-Sync vorgemerkt!');
        return;
      }
      if (!remote.fallback) return toast(remote.error || 'Free-Agent-Angebot konnte nicht vorgemerkt werden.');
    }
    const res = queuePendingAction(state.league, action);
    if (res.error) return toast(res.error);
    state.league = res.league;
    faOfferDraft = null;
    save();
    render();
    toast('Free-Agent-Angebot für den nächsten Tages-Sync vorgemerkt!');
    return;
  }
  if (event.target.matches('[data-lobby-join-form]')) {
    const data = new FormData(event.target);
    const res = joinMatchLobbyByCode(state.league, data.get('code'), activeManager()?.id || '');
    if (res.error) return toast(res.error);
    state.league = res.league;
    selectedLobbyId = res.lobby.id;
    save(); render();
    toast(res.joinedAs === 'spectator'
      ? `Lobby ${res.lobby.code} als Zuschauer beigetreten!`
      : `Lobby ${res.lobby.code} erfolgreich beigetreten!`);
    return;
  }
  if (event.target.matches('[data-lobby-create-form]')) {
    const data = new FormData(event.target);
    const res = createMatchLobby(state.league, {
      homeTeamId: String(data.get('homeTeamId') || ''),
      awayTeamId: String(data.get('awayTeamId') || ''),
      hostSide: String(data.get('hostSide') || 'home'),
      parsecLink: String(data.get('parsecLink') || ''),
      creatorTeamId: activeManager()?.id || '',
    });
    if (res.error) return toast(res.error);
    state.league = res.league;
    selectedLobbyId = res.lobby.id;
    logAction('Online-Lobby erstellt', `${res.lobby.homeTeamName} vs ${res.lobby.awayTeamName} · Code ${res.lobby.code}`);
    save(); render();
    toast(`Online-Lobby erstellt · Raumcode: ${res.lobby.code}`);
    return;
  }
  if (event.target.matches('[data-lobby-links-form]')) {
    const lobbyId = event.target.dataset.lobbyLinksForm || '';
    const data = new FormData(event.target);
    const res = updateLobbyLinks(state.league, lobbyId, {
      parsecLink: String(data.get('parsecLink') || ''),
      spectatorUrl: String(data.get('spectatorUrl') || ''),
    }, activeManager()?.id || '');
    if (res.error) return toast(res.error);
    state.league = res.league;
    save(); render();
    toast('Parsec- & Zuschauer-Links für alle Teilnehmer gespeichert!');
    return;
  }
  if (event.target.matches('[data-lobby-score-form]')) {
    const lobbyId = event.target.dataset.lobbyScoreForm || '';
    const data = new FormData(event.target);
    const previousLeague = structuredClone(state.league);
    const res = submitLobbyResult(state.league, lobbyId, activeManager()?.id || '', {
      homeScore: Number(data.get('homeScore')),
      awayScore: Number(data.get('awayScore')),
      scorersNote: String(data.get('scorersNote') || ''),
    });
    if (res.error) return toast(res.error);
    let nextLeague = res.league;
    if (res.finalized) {
      nextLeague = detectSimulationNewsEvents(previousLeague, nextLeague);
      nextLeague = appendNewsEvent(nextLeague, {
        id: `lobby-result-${res.lobby.id}-${res.lobby.finalScore.home}-${res.lobby.finalScore.away}`,
        type: 'human-match-result',
        homeTeamId: res.lobby.homeTeamId,
        homeTeamName: res.lobby.homeTeamName,
        awayTeamId: res.lobby.awayTeamId,
        awayTeamName: res.lobby.awayTeamName,
        homeScore: res.lobby.finalScore.home,
        awayScore: res.lobby.finalScore.away,
        round: res.lobby.round,
        createdAt: res.lobby.completedAt,
      });
      logAction('Online-Match Ergebnis bestätigt', `${res.lobby.homeTeamName} ${res.lobby.finalScore.home}:${res.lobby.finalScore.away} ${res.lobby.awayTeamName}`);
    }
    state.league = nextLeague;
    save(); render();
    toast(res.finalized
      ? `Beide Ergebnisse stimmen überein (${res.lobby.finalScore.home}:${res.lobby.finalScore.away}) — in Tabelle gespeichert!`
      : 'Endstand gemeldet — warte auf Bestätigung durch den Gegner.');
    return;
  }
  if (event.target.matches('[data-lobby-resolve-form]')) {
    const lobbyId = event.target.dataset.lobbyResolveForm || '';
    const data = new FormData(event.target);
    const previousLeague = structuredClone(state.league);
    const res = resolveDisputedLobby(state.league, lobbyId, activeManager()?.id || '', {
      homeScore: Number(data.get('homeScore')),
      awayScore: Number(data.get('awayScore')),
    });
    if (res.error) return toast(res.error);
    let nextLeague = detectSimulationNewsEvents(previousLeague, res.league);
    nextLeague = appendNewsEvent(nextLeague, {
      id: `lobby-resolve-${res.lobby.id}-${res.lobby.finalScore.home}-${res.lobby.finalScore.away}`,
      type: 'human-match-result',
      homeTeamId: res.lobby.homeTeamId,
      homeTeamName: res.lobby.homeTeamName,
      awayTeamId: res.lobby.awayTeamId,
      awayTeamName: res.lobby.awayTeamName,
      homeScore: res.lobby.finalScore.home,
      awayScore: res.lobby.finalScore.away,
      round: res.lobby.round,
      createdAt: res.lobby.completedAt,
    });
    state.league = nextLeague;
    logAction('Strittiges Online-Match entschieden', `${res.lobby.homeTeamName} ${res.lobby.finalScore.home}:${res.lobby.finalScore.away} ${res.lobby.awayTeamName}`);
    save(); render();
    toast(`Host-Entscheid (${res.lobby.finalScore.home}:${res.lobby.finalScore.away}) gespeichert!`);
    return;
  }
  if (event.target.matches('.calendar-score-form')) saveCalendarFixtureScore(event.target);
  if (event.target.matches('[data-ko-score-form], [data-knockout-score-form]')) {
    const data = new FormData(event.target);
    const matchId = event.target.dataset.matchId;
    const homeScore = Number(data.get('homeScore'));
    const awayScore = Number(data.get('awayScore'));
    const res = recordKnockoutMatchScore(state.league, matchId, homeScore, awayScore);
    if (res.error) return toast(res.error);
    state.league = res.league;
    logAction('K.-o.-Ergebnis eingetragen', `${res.match.home?.teamName || 'Heim'} ${homeScore}:${awayScore} ${res.match.away?.teamName || 'Gast'}`);
    save(); render();
    toast('K.-o.-Ergebnis gespeichert und Turnierbaum aktualisiert.');
  }
  if (event.target.matches('.offer-form')) {
    const data = new FormData(event.target);
    handleOfferSubmission(event.target.dataset.callId, String(data.get('playerId')), Number(data.get('fee')));
  }
  if (event.target.id === 'news-composer-form') {
    const data = new FormData(event.target);
    const manager = activeManager();
    const res = createCustomNewsPost(state.league, {
      authorName: manager ? `${manager.managerName || manager.name} (${manager.name})` : 'Liga-Insider',
      teamId: manager?.id || '',
      category: String(data.get('category') || 'fans'),
      text: String(data.get('postText') || ''),
    });
    if (res.error) return toast(res.error);
    state.league = res.league;
    logAction('NewsHub-Beitrag veröffentlicht', `${manager?.name || 'Admin'} veröffentlicht einen Beitrag im NewsHub`);
    save(); render(); toast('Beitrag im NewsHub veröffentlicht.');
  }
  if (event.target.matches('form[data-action="create-mentoring-group"]')) {
    const teamId = event.target.dataset.teamId || activeManager()?.id || '';
    const data = new FormData(event.target);
    const mentorId = String(data.get('mentorId') || '');
    const menteeId1 = String(data.get('menteeId1') || '');
    const menteeId2 = String(data.get('menteeId2') || '');
    const res = createMentoringGroup(state.league, teamId, {
      mentorId,
      menteeIds: [menteeId1, menteeId2].filter(Boolean),
      allPlayers: state.players || [],
      currentDate: state.league?.currentDate || '',
    });
    if (res.error) return toast(res.error);
    state.league = res.league;
    save();
    render();
    toast('3er-Mentoring-Pod erfolgreich gegründet!');
    return;
  }
  if (event.target.matches('form[data-f2f-form]')) {
    const sessionIdTarget = event.target.dataset.sessionId || activeFaceToFaceSessionId;
    const payload = readFaceToFaceFormPayload(event.target);
    const actorTeamId = activeManager()?.id || '';
    const res = submitFaceToFaceOffer(state.league, sessionIdTarget, actorTeamId, {
      ...payload,
      allPlayers: state.players || [],
    });
    if (res.error) return toast(res.error);
    state.league = res.league;
    save();
    renderFaceToFaceOverlay();
    if (res.decision === 'accepted') {
      const latestTransfer = res.transfer
        || (state.league.transfers ?? []).slice().reverse().find(
          (t) => t.playerId === res.session?.playerId && t.buyerTeamId === res.session?.buyerTeamId,
        );
      activeFaceToFaceSessionId = '';
      renderFaceToFaceOverlay();
      render();
      if (latestTransfer) {
        if (!latestTransfer.callId) latestTransfer.callId = latestTransfer.id || res.session?.id || `f2f-${Date.now()}`;
        save();
        showSigningAnimation(latestTransfer, state.league, { autoPlayShowreel: false });
        toast('Einigung erzielt! Bitte unterschreibe jetzt den Vertrag für das Deal-Done-Showreel.');
      } else {
        toast('Vertrag am Tisch akzeptiert! Transfer & Bonusklauseln sind aktiv.');
      }
    } else if (res.decision === 'walked_away') {
      toast('Der Verhandlungspartner hat das Gespräch beendet.');
    } else if (res.decision === 'counter') {
      toast('Gegenangebot liegt auf dem Tisch!');
    } else {
      toast('Angebot auf den Tisch gelegt — Gegenseite ist am Zug.');
    }
    return;
  }
  if (event.target.matches('[data-news-comment-form]')) {
    const data = new FormData(event.target);
    const manager = activeManager();
    const postId = event.target.dataset.postId;
    const res = addNewsComment(state.league, postId, {
      authorName: manager ? `${manager.managerName || manager.name} · ${manager.name}` : 'Manager',
      teamId: manager?.id || '',
      text: String(data.get('commentText') || ''),
    });
    if (res.error) return toast(res.error);
    state.league = res.league;
    expandedNewsCommentsPostId = postId;
    save(); render();
  }
});
checkIncomingVibration();
initStadiumTitleMotion();
triggerTitleEntranceSpring();
render();
if (typeof document !== 'undefined' && document.body) mountDropdownMenus(document.body);
startSyncCountdownTicker();
initializeSharedState();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushPendingSave({ keepalive: true });
});
window.addEventListener('pagehide', () => flushPendingSave({ keepalive: true }));
window.addEventListener('beforeunload', () => { flushPendingSave({ keepalive: true }); fetch(`/api/presence?sessionId=${encodeURIComponent(sessionId)}`, { method: 'DELETE', keepalive: true }); clearInterval(syncTimer); clearInterval(draftSyncTimer); clearInterval(presenceTimer); clearInterval(syncCountdownTimer); });
