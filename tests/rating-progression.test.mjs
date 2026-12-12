import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyOffSeasonProgressionRollover,
  calculateTierAwareMarketValue,
  calibrateFc27StartingRating,
  computeEffectiveOpenFootballRating,
  computeEliteCeilingResistance,
  recordMatchProgressionStep,
  sanitizeInflatedLeagueRatings,
} from '../src/rating-progression-core.mjs';

test('EA FC 27 calibration caps starting OVR at 91 and recalibrates legacy 99 OVR states', () => {
  assert.equal(calibrateFc27StartingRating(97, 'Kylian Mbappé'), 91);
  assert.equal(calibrateFc27StartingRating(99, 'Random Striker'), 90);
  assert.equal(calibrateFc27StartingRating(85, 'Erling Haaland'), 91);

  const legacyLeague = {
    season: '2026/27',
    draft: {
      picks: [
        { playerId: 'p1', playerName: 'Kylian Mbappé', rating: 99 },
        { playerId: 'p2', playerName: 'Jude Bellingham', rating: 98 },
      ],
    },
    playerMatchStats: {
      p1: { goals: 12, matchBoost: 5 },
    },
  };
  const changed = sanitizeInflatedLeagueRatings(legacyLeague, []);
  assert.equal(changed, true);
  assert.equal(legacyLeague.draft.picks[0].rating, 91);
  assert.equal(legacyLeague.draft.picks[1].rating, 90);
  assert.ok(legacyLeague.playerMatchStats.p1.matchBoost <= 1);
});

test('Open-Football progression is slow, gradual, and makes 99 OVR impossible in a single season', () => {
  const league = { season: '2026/27', playerProgression: {} };
  const star = { id: 'p-star', name: 'Kylian Mbappé', position: 'ST', rating: 91, age: 27, potential: 94 };

  // Simulate 58 elite matches with 1 goal and 8.4 rating every match
  for (let i = 0; i < 58; i += 1) {
    recordMatchProgressionStep(league, star, {
      matchRating: 8.4,
      minutesPlayed: 90,
      goals: 1,
      assists: 1,
      motm: i % 3 === 0,
      tier: 1,
    });
  }
  const ratingAfterSeason = computeEffectiveOpenFootballRating(star, league);
  assert.ok(ratingAfterSeason >= 91 && ratingAfterSeason <= 93, `Expected slow elite growth 91..93, got ${ratingAfterSeason}`);
  assert.ok(ratingAfterSeason < 99, '99 OVR must NEVER be reached in one normal season');

  // Resistance above 97 without multiple Ballon d'Ors is near-zero
  assert.equal(computeEliteCeilingResistance(98.6, { ballonDorWins: 0, historicSeason: false }), 0);
  assert.ok(computeEliteCeilingResistance(98.6, { ballonDorWins: 3, historicSeason: true }) > 0);
});

test('aging veterans (33+) decline gradually while lower-tier players develop flatter and cost less (with youth value floor)', () => {
  const league = { season: '2026/27', playerProgression: {} };
  const veteran = { id: 'p-vet', name: 'Veteran', position: 'CM', rating: 84, age: 34, potential: 84 };
  const t1Youth = { id: 'p-y1', name: 'Tier 1 Youth', position: 'ST', rating: 74, age: 19, potential: 88, tier: 1 };
  const t3Youth = { id: 'p-y3', name: 'Tier 3 Youth', position: 'ST', rating: 74, age: 19, potential: 88, tier: 3 };

  for (let i = 0; i < 40; i += 1) {
    recordMatchProgressionStep(league, veteran, { matchRating: 6.6, minutesPlayed: 90, tier: 1 });
    recordMatchProgressionStep(league, t1Youth, { matchRating: 7.4, minutesPlayed: 90, goals: 1, tier: 1 });
    recordMatchProgressionStep(league, t3Youth, { matchRating: 7.4, minutesPlayed: 90, goals: 1, tier: 3 });
  }

  assert.ok(league.playerProgression['p-vet'].currentAbilityFloat < 84, '34yo player should gently decline');
  assert.ok(
    league.playerProgression['p-y1'].seasonalDelta > league.playerProgression['p-y3'].seasonalDelta,
    'Tier 3 player should develop flatter than identical Tier 1 player',
  );

  const t1PrimeVal = calculateTierAwareMarketValue({ rating: 76, age: 26, potential: 78, tier: 1 }, { tier: 1 });
  const t3PrimeVal = calculateTierAwareMarketValue({ rating: 76, age: 26, potential: 78, tier: 3 }, { tier: 3 });
  assert.ok(t3PrimeVal < t1PrimeVal * 0.6, 'Tier 3 prime player should be substantially cheaper than Tier 1');

  const t3YouthVal = calculateTierAwareMarketValue({ rating: 70, age: 18, potential: 85, tier: 3 }, { tier: 3 });
  assert.ok(t3YouthVal >= 2_500_000, 'Young Tier 3 talent must keep meaningful market value');

  const rollover = applyOffSeasonProgressionRollover(league, [veteran, t1Youth, t3Youth]);
  assert.equal(rollover.updatedCount, 3);
  assert.equal(veteran.age, 35);
});
