const clone = (value) => structuredClone(value);

export const SCOUT_SPECIALTIES = [
  { id: 'ALL', label: 'Chef-Scout (Alle Positionen)' },
  { id: 'ATT', label: 'Offensiv-Scout (ST / Flügel)' },
  { id: 'MID', label: 'Mittelfeld-Scout (ZM / ZOM / ZDM)' },
  { id: 'DEF', label: 'Defensiv-Scout (IV / AV)' },
  { id: 'GK', label: 'Torwart-Scout (TW)' },
  { id: 'YOUTH', label: 'Jugend- & Wunderkind-Scout' },
];

const SCOUT_CATALOG_SEED = [
  { id: 'scout-01', name: 'Sven Mislintat', nationality: 'Deutschland', region: 'Zentraleuropa', specialty: 'YOUTH', ovr: 92, age: 53 },
  { id: 'scout-02', name: 'Juni Calafat', nationality: 'Brasilien', region: 'Südamerika', specialty: 'YOUTH', ovr: 94, age: 52 },
  { id: 'scout-03', name: 'Luis Campos', nationality: 'Portugal', region: 'Westeuropa', specialty: 'ALL', ovr: 93, age: 60 },
  { id: 'scout-04', name: 'Geoffrey Moncada', nationality: 'Frankreich', region: 'Frankreich & Afrika', specialty: 'YOUTH', ovr: 90, age: 39 },
  { id: 'scout-05', name: 'Michael Reschke', nationality: 'Deutschland', region: 'Bundesliga & Europa', specialty: 'ALL', ovr: 87, age: 62 },
  { id: 'scout-06', name: 'Steve Rowley', nationality: 'England', region: 'Premier League', specialty: 'ALL', ovr: 86, age: 58 },
  { id: 'scout-07', name: 'Ramon Planes', nationality: 'Spanien', region: 'LaLiga & Iberien', specialty: 'MID', ovr: 88, age: 57 },
  { id: 'scout-08', name: 'Cristiano Giuntoli', nationality: 'Italien', region: 'Serie A', specialty: 'ATT', ovr: 91, age: 54 },
  { id: 'scout-09', name: 'Paul Mitchell', nationality: 'England', region: 'Europa Global', specialty: 'ALL', ovr: 89, age: 44 },
  { id: 'scout-10', name: 'Andrea Berta', nationality: 'Italien', region: 'Südeuropa', specialty: 'DEF', ovr: 88, age: 53 },
  { id: 'scout-11', name: 'Christopher Vivell', nationality: 'Deutschland', region: 'DACH & Osteuropa', specialty: 'YOUTH', ovr: 85, age: 39 },
  { id: 'scout-12', name: 'Markus Pilawa', nationality: 'Deutschland', region: 'Bundesliga', specialty: 'ATT', ovr: 84, age: 48 },
  { id: 'scout-13', name: 'Henrik Jørgensen', nationality: 'Dänemark', region: 'Skandinavien', specialty: 'DEF', ovr: 81, age: 45 },
  { id: 'scout-14', name: 'Matteo Rossi', nationality: 'Italien', region: 'Serie A & B', specialty: 'GK', ovr: 83, age: 49 },
  { id: 'scout-15', name: 'Thiago Mendes Silva', nationality: 'Brasilien', region: 'Südamerika', specialty: 'ATT', ovr: 86, age: 41 },
  { id: 'scout-16', name: 'Julien Moreau', nationality: 'Frankreich', region: 'Ligue 1', specialty: 'MID', ovr: 84, age: 42 },
  { id: 'scout-17', name: 'Carlos Mendoza', nationality: 'Argentinien', region: 'Argentinien & Uruguay', specialty: 'YOUTH', ovr: 87, age: 47 },
  { id: 'scout-18', name: 'Willem van Dijkhuizen', nationality: 'Niederlande', region: 'Benelux', specialty: 'YOUTH', ovr: 85, age: 51 },
  { id: 'scout-19', name: 'Tomasz Zielinski', nationality: 'Polen', region: 'Osteuropa', specialty: 'GK', ovr: 79, age: 46 },
  { id: 'scout-20', name: 'Javier Morales', nationality: 'Spanien', region: 'Spanien', specialty: 'MID', ovr: 82, age: 43 },
  { id: 'scout-21', name: 'Liam O Connor', nationality: 'Irland', region: 'Britische Inseln', specialty: 'DEF', ovr: 78, age: 40 },
  { id: 'scout-22', name: 'Lukas Novak', nationality: 'Tschechien', region: 'Mitteleuropa', specialty: 'ALL', ovr: 77, age: 44 },
  { id: 'scout-23', name: 'Diogo Ferreira', nationality: 'Portugal', region: 'Portugal & Brasilien', specialty: 'ATT', ovr: 85, age: 38 },
  { id: 'scout-24', name: 'Kenji Takahashi', nationality: 'Japan', region: 'Asien & J-League', specialty: 'MID', ovr: 80, age: 46 },
  { id: 'scout-25', name: 'Amadou Diallo', nationality: 'Senegal', region: 'Westafrika', specialty: 'YOUTH', ovr: 83, age: 37 },
  { id: 'scout-26', name: 'Bram Vermeer', nationality: 'Niederlande', region: 'Eredivisie', specialty: 'DEF', ovr: 80, age: 50 },
  { id: 'scout-27', name: 'Marco Bellini', nationality: 'Italien', region: 'Italien', specialty: 'DEF', ovr: 82, age: 52 },
  { id: 'scout-28', name: 'Stefan Lindner', nationality: 'Österreich', region: 'Alpenraum', specialty: 'YOUTH', ovr: 79, age: 36 },
  { id: 'scout-29', name: 'Callum Fraser', nationality: 'Schottland', region: 'UK & Irland', specialty: 'GK', ovr: 76, age: 54 },
  { id: 'scout-30', name: 'Pedro Almeida', nationality: 'Portugal', region: 'Iberische Halbinsel', specialty: 'MID', ovr: 83, age: 41 },
  { id: 'scout-31', name: 'Niels Lindholm', nationality: 'Schweden', region: 'Nordeuropa', specialty: 'ATT', ovr: 78, age: 43 },
  { id: 'scout-32', name: 'Federico Conti', nationality: 'Italien', region: 'Südeuropa', specialty: 'ALL', ovr: 84, age: 48 },
  { id: 'scout-33', name: 'Youssef Benali', nationality: 'Marokko', region: 'Nordafrika & Frankreich', specialty: 'ATT', ovr: 81, age: 39 },
  { id: 'scout-34', name: 'Dario Kovac', nationality: 'Kroatien', region: 'Balkan', specialty: 'MID', ovr: 82, age: 45 },
  { id: 'scout-35', name: 'Sebastian Braun', nationality: 'Deutschland', region: 'DACH', specialty: 'GK', ovr: 81, age: 47 },
  { id: 'scout-36', name: 'Hugo Lefevre', nationality: 'Belgien', region: 'Benelux & Frankreich', specialty: 'YOUTH', ovr: 86, age: 35 },
  { id: 'scout-37', name: 'Rafael Ortega', nationality: 'Mexiko', region: 'Nord- & Mittelamerika', specialty: 'ATT', ovr: 77, age: 42 },
  { id: 'scout-38', name: 'Jonas Bergmann', nationality: 'Schweiz', region: 'Zentraleuropa', specialty: 'DEF', ovr: 75, age: 40 },
  { id: 'scout-39', name: 'Elias Papadopoulos', nationality: 'Griechenland', region: 'Südosteuropa', specialty: 'DEF', ovr: 74, age: 49 },
  { id: 'scout-40', name: 'Olivier Garnier', nationality: 'Frankreich', region: 'Ligue 1 & 2', specialty: 'ALL', ovr: 80, age: 51 },
  { id: 'scout-41', name: 'Diego Herrera', nationality: 'Kolumbien', region: 'Andenraum', specialty: 'YOUTH', ovr: 79, age: 38 },
  { id: 'scout-42', name: 'Martin Kröger', nationality: 'Deutschland', region: '2. Liga & Regionalliga', specialty: 'MID', ovr: 73, age: 44 },
  { id: 'scout-43', name: 'Samuele Greco', nationality: 'Italien', region: 'Primavera', specialty: 'YOUTH', ovr: 81, age: 34 },
  { id: 'scout-44', name: 'Owen Davies', nationality: 'Wales', region: 'Championship', specialty: 'ATT', ovr: 74, age: 46 },
  { id: 'scout-45', name: 'Kilian Hartmann', nationality: 'Deutschland', region: 'Europa', specialty: 'ALL', ovr: 76, age: 39 },
  { id: 'scout-46', name: 'Victor Popescu', nationality: 'Rumänien', region: 'Osteuropa', specialty: 'GK', ovr: 72, age: 50 },
  { id: 'scout-47', name: 'Bruno Santana', nationality: 'Brasilien', region: 'Brasileirao', specialty: 'YOUTH', ovr: 84, age: 40 },
  { id: 'scout-48', name: 'Arthur Pendelton', nationality: 'England', region: 'Akademien UK', specialty: 'MID', ovr: 75, age: 55 },
];

function hashSeed(input) {
  const str = String(input || 'scout');
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function parseCurrentYear(league) {
  const raw = String(league?.currentDate || '2026-08-01');
  const yr = Number(raw.slice(0, 4));
  return Number.isFinite(yr) && yr >= 2020 ? yr : 2026;
}

export function computeScoutEconomics(scoutOrOvr) {
  const ovr = Math.max(60, Math.min(99, Number(typeof scoutOrOvr === 'object' ? scoutOrOvr?.ovr : scoutOrOvr) || 75));
  const retentionLevel = Math.max(1, Number(typeof scoutOrOvr === 'object' ? scoutOrOvr?.retentionLevel : 1) || 1);
  const yearsRemaining = Math.max(1, Number(typeof scoutOrOvr === 'object' ? scoutOrOvr?.contractYears : 2) || 2);
  const delta = Math.max(0, ovr - 65);
  const hireFee = Number((1.2 + Math.pow(delta, 1.52) * 0.14).toFixed(1));
  const annualSalary = Number((0.45 + Math.pow(delta, 1.32) * 0.055).toFixed(2));
  const buyoutMultiplier = 1.75 + (retentionLevel - 1) * 0.28 + Math.min(3, yearsRemaining) * 0.16;
  const buyoutFee = Number((hireFee * buyoutMultiplier).toFixed(1));
  return {
    hireFee,
    annualSalary,
    buyoutFee,
    poachSalaryThreshold: Number((annualSalary * (1.28 + (retentionLevel - 1) * 0.1)).toFixed(2)),
  };
}

export function getScoutSpecialtyLabel(specialty) {
  return SCOUT_SPECIALTIES.find((s) => s.id === specialty)?.label || 'Allround-Scout';
}

export function ensureLeagueScoutsInitialized(league) {
  if (!league || !Array.isArray(league.teams)) {
    return { league, scouts: [] };
  }
  if (Array.isArray(league.scouts) && league.scouts.length >= 24) {
    // Ensure any newly joined human manager club in multiplayer also receives 1 starter scout
    const humanTeamsWithoutScout = league.teams.filter(
      (t) => t.managerType === 'human' && !league.scouts.some((s) => s && s.clubId === t.id),
    );
    if (!humanTeamsWithoutScout.length) {
      return { league, scouts: league.scouts };
    }
    const next = clone(league);
    const currentYear = parseCurrentYear(next);
    for (const team of humanTeamsWithoutScout) {
      const freeScout = next.scouts.find((s) => s && !s.clubId && (Number(s.ovr) || 75) >= 75 && (Number(s.ovr) || 75) <= 82)
        || next.scouts.find((s) => s && !s.clubId);
      if (!freeScout) break;
      freeScout.clubId = team.id;
      freeScout.clubName = team.name;
      freeScout.contractYears = 2;
      freeScout.contractUntil = currentYear + 2;
      freeScout.loyalty = 74;
      freeScout.buyoutFee = computeScoutEconomics(freeScout).buyoutFee;
    }
    return { league: next, scouts: next.scouts };
  }

  const next = clone(league);
  const currentYear = parseCurrentYear(next);
  const rivalTeams = next.teams.filter((t) => t.managerType === 'cpu');
  const humanTeams = next.teams.filter((t) => t.managerType === 'human');
  const starterHumanTeams = humanTeams.length > 0 ? humanTeams : (next.teams[0] ? [next.teams[0]] : []);
  const assignedClubIds = new Set();

  // Reserve 1 dedicated starter scout for EVERY human club (indices 27, 26, 25, ...) so every human manager starts with a scout
  const humanStarterByIndex = new Map();
  starterHumanTeams.forEach((team, idx) => {
    const slotIndex = Math.max(0, Math.min(SCOUT_CATALOG_SEED.length - 1, 27 - idx));
    if (!humanStarterByIndex.has(slotIndex)) {
      humanStarterByIndex.set(slotIndex, team);
    }
  });

  // Assign 1 starter scout to EVERY human club, 1 unique scout to CPU rival clubs, rest are Free Agents
  const scouts = SCOUT_CATALOG_SEED.map((seed, index) => {
    const econ = computeScoutEconomics(seed.ovr);
    let clubId = null;
    let clubName = 'Vereinslos (Freier Markt)';
    let contractYears = 0;
    let contractUntil = currentYear;
    let salary = econ.annualSalary;
    let retentionLevel = 1;
    let loyalty = 58 + (hashSeed(seed.id) % 32);

    const assignedHuman = humanStarterByIndex.get(index);
    if (assignedHuman) {
      // Give each human club 1 reliable starter scout so their staff room is immediately alive
      clubId = assignedHuman.id;
      clubName = assignedHuman.name;
      contractYears = 2;
      contractUntil = currentYear + 2;
      loyalty = 74;
    } else if (index % 2 === 1 && rivalTeams.length > 0) {
      const targetTeam = rivalTeams.find((t) => !assignedClubIds.has(t.id));
      if (targetTeam) {
        assignedClubIds.add(targetTeam.id);
        clubId = targetTeam.id;
        clubName = targetTeam.name;
        contractYears = 2 + (index % 3);
        contractUntil = currentYear + contractYears;
        retentionLevel = seed.ovr >= 88 ? 2 : 1;
        salary = Number((econ.annualSalary * (1 + (retentionLevel - 1) * 0.12)).toFixed(2));
      }
    }

    return {
      ...seed,
      clubId,
      clubName,
      salary,
      contractYears,
      contractUntil,
      hireFee: econ.hireFee,
      buyoutFee: computeScoutEconomics({ ovr: seed.ovr, retentionLevel, contractYears: Math.max(1, contractYears) }).buyoutFee,
      retentionLevel,
      loyalty,
      poachInterest: null,
    };
  });

  next.scouts = scouts;
  return { league: next, scouts };
}

export function getScoutDisplayInfo(league, managerTeamId, scout) {
  if (!scout) return null;
  const isOwnedByManager = Boolean(managerTeamId && scout.clubId === managerTeamId);
  const isFreeAgent = !scout.clubId;
  const exactOvr = Number(scout.ovr) || 75;
  const econ = computeScoutEconomics(scout);

  if (isOwnedByManager) {
    const tierLabel = exactOvr >= 90 ? 'Weltklasse' : exactOvr >= 84 ? 'Top-Scout' : exactOvr >= 78 ? 'Liga-Standard' : 'Talent-Scout';
    return {
      isOwnedByManager: true,
      isFreeAgent: false,
      exactOvrKnown: true,
      exactOvr,
      displayedOvr: String(exactOvr),
      minOvr: exactOvr,
      maxOvr: exactOvr,
      tierLabel,
      estimatedFee: scout.hireFee || econ.hireFee,
      buyoutFee: econ.buyoutFee,
      poachSalaryThreshold: econ.poachSalaryThreshold,
      poachDifficulty: 'Eigener Mitarbeiter',
    };
  }

  // Fog of War: hide exact OVR until hired/bought
  const h = hashSeed(`${scout.id}:${league?.name || 'sl'}`);
  const spread = 4 + (h % 3); // 4..6 points half-span
  const bias = ((h >> 4) % 5) - 2; // -2..+2
  const minOvr = Math.max(60, Math.min(94, exactOvr - spread + bias));
  const maxOvr = Math.min(98, Math.max(minOvr + 6, exactOvr + spread + bias));
  const mid = Math.round((minOvr + maxOvr) / 2);
  const tierLabel = mid >= 88 ? 'Elite-Ruf' : mid >= 82 ? 'Stark gefragt' : mid >= 76 ? 'Erfahren' : 'Aufstrebend';

  // Displayed cost estimate uses midpoint + real economics so higher OVR visibly costs more without leaking exact integer OVR
  const estimatedFee = isFreeAgent ? econ.hireFee : econ.buyoutFee;
  const difficultyScore = (scout.retentionLevel || 1) * 25 + (scout.loyalty || 65) * 0.55 + (scout.contractYears || 1) * 8;
  const poachDifficulty = isFreeAgent
    ? 'Frei verfügbar'
    : difficultyScore >= 95
      ? 'Sehr schwer (Hohe Vereinstreue)'
      : difficultyScore >= 75
        ? 'Schwer (Ablöse + Top-Gehalt nötig)'
        : 'Anspruchsvoll (Abwerbung möglich)';

  return {
    isOwnedByManager: false,
    isFreeAgent,
    exactOvrKnown: false,
    exactOvr: null,
    displayedOvr: `${minOvr}–${maxOvr}`,
    minOvr,
    maxOvr,
    tierLabel,
    estimatedFee,
    buyoutFee: econ.buyoutFee,
    poachSalaryThreshold: econ.poachSalaryThreshold,
    poachDifficulty,
  };
}

export function hireFreeScout(league, managerTeamId, scoutId, options = {}) {
  const initialized = ensureLeagueScoutsInitialized(league);
  const next = clone(initialized.league);
  const team = next.teams?.find((t) => t.id === managerTeamId);
  if (!team) return { league, error: 'Verein nicht gefunden.' };

  const scout = next.scouts.find((s) => s.id === scoutId);
  if (!scout) return { league, error: 'Scout nicht im Register gefunden.' };
  if (scout.clubId === managerTeamId) return { league, error: `${scout.name} arbeitet bereits für deinen Verein.` };
  if (scout.clubId) {
    return {
      league,
      error: `${scout.name} steht bei ${scout.clubName} unter Vertrag. Nutze ein Abwerbungs-Angebot.`,
    };
  }

  const econ = computeScoutEconomics(scout);
  const hireFee = econ.hireFee;
  const contractYears = Math.max(1, Math.min(5, Math.round(Number(options.contractYears) || 3)));
  const offeredSalary = Math.max(0.3, Number(options.offeredSalary) || econ.annualSalary);

  if ((Number(team.budget) || 0) < hireFee) {
    return { league, error: `Nicht genug Transferbudget für die Verpflichtung (${hireFee.toFixed(1)} Mio. € benötigt).` };
  }

  // Free scout checks salary expectation
  if (offeredSalary < econ.annualSalary * 0.9) {
    return {
      league,
      error: `${scout.name} lehnt das Gehalt ab. Erwartet mindestens ca. ${econ.annualSalary.toFixed(2)} Mio. €/Jahr.`,
      minExpectedSalary: econ.annualSalary,
    };
  }

  team.budget = Number(((Number(team.budget) || 0) - hireFee).toFixed(2));
  const currentYear = parseCurrentYear(next);
  scout.clubId = team.id;
  scout.clubName = team.name;
  scout.salary = Number(offeredSalary.toFixed(2));
  scout.contractYears = contractYears;
  scout.contractUntil = currentYear + contractYears;
  scout.retentionLevel = 1;
  scout.loyalty = Math.min(95, Math.max(68, (scout.loyalty || 65) + 8));
  scout.hireFee = econ.hireFee;
  scout.buyoutFee = computeScoutEconomics(scout).buyoutFee;
  scout.hiredAt = next.currentDate || new Date().toISOString().slice(0, 10);

  return {
    league: next,
    scout,
    revealedOvr: scout.ovr,
    paidFee: hireFee,
    message: `${scout.name} verpflichtet! Aufgedecktes Rating: ${scout.ovr} OVR (${contractYears} J. · ${scout.salary.toFixed(2)} Mio. €/J.).`,
  };
}

export function poachScoutFromClub(league, managerTeamId, scoutId, options = {}) {
  const initialized = ensureLeagueScoutsInitialized(league);
  const next = clone(initialized.league);
  const buyer = next.teams?.find((t) => t.id === managerTeamId);
  if (!buyer) return { league, error: 'Verein nicht gefunden.' };

  const scout = next.scouts.find((s) => s.id === scoutId);
  if (!scout) return { league, error: 'Scout nicht gefunden.' };
  if (!scout.clubId) {
    return hireFreeScout(league, managerTeamId, scoutId, options);
  }
  if (scout.clubId === managerTeamId) {
    return { league, error: `${scout.name} steht bereits bei deinem Verein unter Vertrag.` };
  }

  const seller = next.teams?.find((t) => t.id === scout.clubId);
  const econ = computeScoutEconomics(scout);
  const offeredBuyout = Math.max(0, Number(options.buyoutFee) || econ.buyoutFee);
  const offeredSalary = Math.max(0.3, Number(options.offeredSalary) || econ.poachSalaryThreshold);
  const contractYears = Math.max(1, Math.min(5, Math.round(Number(options.contractYears) || 3)));

  if ((Number(buyer.budget) || 0) < offeredBuyout) {
    return { league, error: `Budget reicht nicht für die Abwerbungs-Ablöse (${offeredBuyout.toFixed(1)} Mio. €).` };
  }

  const requiredBuyout = econ.buyoutFee;
  const requiredSalary = Number(Math.max(econ.poachSalaryThreshold, (scout.salary || econ.annualSalary) * (1.28 + (scout.retentionLevel - 1) * 0.08)).toFixed(2));

  // Poaching is deliberately hard: club can counter with a retention raise if bid isn't clearly above threshold
  const buyoutRatio = offeredBuyout / Math.max(0.5, requiredBuyout);
  const salaryRatio = offeredSalary / Math.max(0.3, requiredSalary);
  const loyaltyBarrier = 1.0 + Math.max(0, (scout.loyalty - 75) * 0.005) + (scout.retentionLevel - 1) * 0.07;

  if (buyoutRatio < 1.0 || salaryRatio < 1.0 || (buyoutRatio * 0.55 + salaryRatio * 0.45) < loyaltyBarrier) {
    // Rival club reacts by offering their scout a retention boost!
    const counterSalary = Number((Math.max(scout.salary || econ.annualSalary, offeredSalary * 0.92)).toFixed(2));
    scout.salary = counterSalary;
    scout.retentionLevel = Math.min(4, (scout.retentionLevel || 1) + 1);
    scout.loyalty = Math.min(98, (scout.loyalty || 70) + 5);
    scout.buyoutFee = computeScoutEconomics(scout).buyoutFee;
    const nextBarrier = 1.0 + Math.max(0, (scout.loyalty - 75) * 0.005) + (scout.retentionLevel - 1) * 0.07;

    return {
      league: next,
      poached: false,
      rivalRetained: true,
      scout,
      requiredBuyout: Number((scout.buyoutFee * nextBarrier).toFixed(1)),
      requiredSalary: Number((counterSalary * (1.28 + (scout.retentionLevel - 1) * 0.08) * nextBarrier).toFixed(2)),
      message: `${seller?.name || scout.clubName} blockt die Abwerbung und bietet ${scout.name} eine Gehaltserhöhung auf ${counterSalary.toFixed(2)} Mio. €/J.! Neue Ablöse-Hürde: ${scout.buyoutFee.toFixed(1)} Mio. €.`,
    };
  }

  // Successful unique transfer of scout (zero duplicates)
  const previousClubName = seller?.name || scout.clubName;
  buyer.budget = Number(((Number(buyer.budget) || 0) - offeredBuyout).toFixed(2));
  if (seller) {
    seller.budget = Number(((Number(seller.budget) || 0) + offeredBuyout).toFixed(2));
  }

  const currentYear = parseCurrentYear(next);
  scout.clubId = buyer.id;
  scout.clubName = buyer.name;
  scout.salary = Number(offeredSalary.toFixed(2));
  scout.contractYears = contractYears;
  scout.contractUntil = currentYear + contractYears;
  scout.retentionLevel = 1;
  scout.loyalty = 74;
  scout.buyoutFee = computeScoutEconomics(scout).buyoutFee;
  scout.poachInterest = null;

  return {
    league: next,
    poached: true,
    scout,
    revealedOvr: scout.ovr,
    paidBuyout: offeredBuyout,
    previousClubName,
    message: `Abwerbung geglückt! ${scout.name} wechselt von ${previousClubName} zu ${buyer.name}. Aufgedecktes Rating: ${scout.ovr} OVR!`,
  };
}

export function offerScoutRetentionContract(league, managerTeamId, scoutId, options = {}) {
  const initialized = ensureLeagueScoutsInitialized(league);
  const next = clone(initialized.league);
  const team = next.teams?.find((t) => t.id === managerTeamId);
  if (!team) return { league, error: 'Verein nicht gefunden.' };

  const scout = next.scouts.find((s) => s.id === scoutId);
  if (!scout) return { league, error: 'Scout nicht gefunden.' };
  if (scout.clubId !== managerTeamId) {
    return { league, error: 'Du kannst nur für eigene Scouts einen besseren Vertrag vorlegen.' };
  }

  const currentSalary = Number(scout.salary) || computeScoutEconomics(scout).annualSalary;
  const additionalYears = Math.max(1, Math.min(4, Math.round(Number(options.additionalYears) || 2)));
  const newSalary = Number(options.newSalary) || Number((currentSalary * 1.2).toFixed(2));

  if (newSalary <= currentSalary) {
    return { league, error: `Das neue Gehalt muss über dem aktuellen Gehalt (${currentSalary.toFixed(2)} Mio. €/J.) liegen.` };
  }

  const signingBonus = Number(Math.max(0.4, (newSalary - currentSalary) * 0.9).toFixed(2));
  if ((Number(team.budget) || 0) < signingBonus) {
    return { league, error: `Nicht genug Budget für die Verlängerungs-Prämie (${signingBonus.toFixed(2)} Mio. €).` };
  }

  team.budget = Number(((Number(team.budget) || 0) - signingBonus).toFixed(2));
  const currentYear = parseCurrentYear(next);
  scout.salary = Number(newSalary.toFixed(2));
  scout.contractYears = Math.min(5, Math.max(scout.contractYears || 1, 1) + additionalYears);
  scout.contractUntil = currentYear + scout.contractYears;
  scout.retentionLevel = Math.min(5, (scout.retentionLevel || 1) + 1);
  scout.loyalty = Math.min(99, (scout.loyalty || 72) + 12);
  scout.poachInterest = null;
  scout.buyoutFee = computeScoutEconomics(scout).buyoutFee;

  return {
    league: next,
    scout,
    signingBonus,
    message: `Neuer Vertrag unterzeichnet: ${scout.name} (${scout.ovr} OVR) verlängert bis ${scout.contractUntil} für ${scout.salary.toFixed(2)} Mio. €/J. (Abwerbe-Schutz Stufe ${scout.retentionLevel}).`,
  };
}

export function triggerRivalScoutPoachInterest(league, managerTeamId) {
  const initialized = ensureLeagueScoutsInitialized(league);
  const next = clone(initialized.league);
  const ownScouts = next.scouts.filter((s) => s.clubId === managerTeamId);
  if (!ownScouts.length) return { league: next, interest: null };

  const rivalClubs = (next.teams || []).filter((t) => t.id !== managerTeamId && t.managerType === 'cpu');
  if (!rivalClubs.length) return { league: next, interest: null };

  // Pick highest OVR own scout without active interest
  const targetScout = [...ownScouts].sort((a, b) => (b.ovr || 0) - (a.ovr || 0))[0];
  const rival = rivalClubs[hashSeed(`${targetScout.id}:${next.currentDate || 'now'}`) % rivalClubs.length];
  const offeredSalary = Number(((targetScout.salary || 1.2) * 1.35).toFixed(2));
  const offeredBuyout = computeScoutEconomics(targetScout).buyoutFee;

  targetScout.poachInterest = {
    id: `scout-poach-${targetScout.id}-${Date.now()}`,
    rivalTeamId: rival.id,
    rivalTeamName: rival.name,
    offeredSalary,
    offeredBuyout,
    createdAt: next.currentDate || new Date().toISOString().slice(0, 10),
  };

  return {
    league: next,
    scout: targetScout,
    interest: targetScout.poachInterest,
  };
}

export function getTeamScoutSummary(league, managerTeamId) {
  const scouts = (league?.scouts || []).filter((s) => s.clubId === managerTeamId);
  const bestOvr = scouts.length ? Math.max(...scouts.map((s) => Number(s.ovr) || 70)) : 0;
  const avgOvr = scouts.length ? Number((scouts.reduce((sum, s) => sum + (Number(s.ovr) || 70), 0) / scouts.length).toFixed(1)) : 0;
  const totalSalary = Number(scouts.reduce((sum, s) => sum + (Number(s.salary) || 0), 0).toFixed(2));
  const poachAlerts = scouts.filter((s) => Boolean(s.poachInterest));
  return {
    scouts,
    count: scouts.length,
    bestOvr,
    avgOvr,
    totalSalary,
    poachAlerts,
    scoutNetworkBonus: bestOvr ? Math.round((bestOvr - 65) / 5) : 0,
  };
}
