import test from 'node:test';
import assert from 'node:assert/strict';
import { CLUB_CREST_MAP } from '../src/club-crests.mjs';
import {
  applyClubThemeCssVars,
  contrastRatio,
  resolveClubMenuTheme,
} from '../src/club-theme.mjs';

test('resolveClubMenuTheme produces WCAG-readable accent & ink for all 70 clubs', () => {
  const entries = Object.values(CLUB_CREST_MAP);
  assert.equal(entries.length, 70);

  for (const club of entries) {
    const theme = resolveClubMenuTheme({ id: club.id, name: club.name });
    assert.match(theme.accent, /^#[0-9A-F]{6}$/);
    assert.match(theme.primary, /^#[0-9A-F]{6}$/);
    assert.equal(theme.halftoneColors.length, 6);

    // Accent must be clearly legible on dark obsidian menu surfaces
    assert.ok(
      contrastRatio(theme.accent, '#060B16') >= 3.5,
      `${club.name}: accent ${theme.accent} has low contrast against dark bg`,
    );

    // Accent ink (#06090F or #FFFFFF) must have strong bold-UI contrast on accent background
    assert.ok(
      contrastRatio(theme.accent, theme.accentInk) >= 3.9,
      `${club.name}: ink ${theme.accentInk} has low contrast on ${theme.accent}`,
    );
  }
});

test('resolveClubMenuTheme distinguishes iconic club identities and honors custom branding colors', () => {
  const mci = resolveClubMenuTheme({ id: 'club-1', name: 'Manchester City' });
  assert.equal(mci.accent, '#6CABDD');
  assert.equal(mci.accentInk, '#06090F');

  const rma = resolveClubMenuTheme({ id: 'club-7', name: 'Real Madrid' });
  assert.equal(rma.accent, '#FEBE10');
  assert.equal(rma.accentInk, '#06090F');

  const bay = resolveClubMenuTheme({ id: 'club-19', name: 'Bayern München' });
  assert.equal(bay.accent, '#DC052D');
  assert.equal(bay.accentInk, '#FFFFFF');

  const bvb = resolveClubMenuTheme({ id: 'club-20', name: 'Borussia Dortmund' });
  assert.equal(bvb.accent, '#FDE100');
  assert.equal(bvb.accentInk, '#06090F');

  const custom = resolveClubMenuTheme({
    id: 'club-7',
    name: 'Custom Club',
    primaryColor: '#10B981',
    secondaryColor: '#064E3B',
  });
  assert.equal(custom.accent, '#10B981');
  assert.equal(custom.secondary, '#064E3B');
});

test('applyClubThemeCssVars writes all --club-* CSS properties cleanly', () => {
  const vars = {};
  const fakeDoc = {
    documentElement: {
      style: {
        setProperty(k, v) { vars[k] = v; },
      },
    },
  };
  const theme = resolveClubMenuTheme({ id: 'club-1', name: 'Manchester City' });
  assert.equal(applyClubThemeCssVars(theme, fakeDoc), true);
  assert.equal(vars['--club-accent'], '#6CABDD');
  assert.equal(vars['--club-accent-ink'], '#06090F');
  assert.ok(vars['--club-accent-rgb'].includes('108'));
});
