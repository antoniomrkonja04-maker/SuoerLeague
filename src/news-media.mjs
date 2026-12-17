// Curated Free-to-Use (Wikimedia Commons / CC0) scenario stock photography
// for Super League Newsfeed cards and the PES Master League Headline Carousel.
// Zero emojis; local fallback '/assets/super-league-stadium.jpg' on offline/error.

export const SCENARIO_STOCK_PHOTOS = Object.freeze({
  'transfer-completed': {
    url: 'https://upload.wikimedia.org/wikipedia/commons/3/36/FIFA-Headquarter.jpg',
    caption: 'Offizieller Transferabschluss',
  },
  'offer-countered': {
    url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/b5/Santiago_Bernabeu_Stadium_-_panoramio.jpg/1280px-Santiago_Bernabeu_Stadium_-_panoramio.jpg',
    caption: 'Verhandlungspoker',
  },
  'offer-rejected': {
    url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/26/San_Siro_stadium_Milan.jpg/1280px-San_Siro_stadium_Milan.jpg',
    caption: 'Verhandlungen geplatzt',
  },
  'transfer-window': {
    url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/0c/Allianz_Arena_night.jpg/1280px-Allianz_Arena_night.jpg',
    caption: 'Transferfenster & Deadline',
  },
  'scout-hired': {
    url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/3/3a/Wembley_Stadium_interior.jpg/1280px-Wembley_Stadium_interior.jpg',
    caption: 'Scouting & Kaderplanung',
  },
  'scout-poached': {
    url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/3/3a/Wembley_Stadium_interior.jpg/1280px-Wembley_Stadium_interior.jpg',
    caption: 'Abwerbung im Scouting-Stab',
  },
  scouting: {
    url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/3/3a/Wembley_Stadium_interior.jpg/1280px-Wembley_Stadium_interior.jpg',
    caption: 'Scouting & Analyse',
  },
  matchday: {
    url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a7/Camp_Nou_panoramic.jpg/1280px-Camp_Nou_panoramic.jpg',
    caption: 'Super League Spieltag',
  },
  'human-match-result': {
    url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a7/Camp_Nou_panoramic.jpg/1280px-Camp_Nou_panoramic.jpg',
    caption: 'Manager-Topspiel',
  },
  'big-cpu-match': {
    url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a7/Camp_Nou_panoramic.jpg/1280px-Camp_Nou_panoramic.jpg',
    caption: 'Spieltags-Highlight',
  },
  'leader-change': {
    url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/0c/Allianz_Arena_night.jpg/1280px-Allianz_Arena_night.jpg',
    caption: 'Kampf um die Spitze',
  },
  trophy: {
    url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/0c/Allianz_Arena_night.jpg/1280px-Allianz_Arena_night.jpg',
    caption: 'Titelrennen',
  },
  'defeat-slander': {
    url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/Signal_Iduna_Park_S%C3%BCdtrib%C3%BCne.jpg/1280px-Signal_Iduna_Park_S%C3%BCdtrib%C3%BCne.jpg',
    caption: 'Druck aus der Fankurve',
  },
  hatercentral: {
    url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/Signal_Iduna_Park_S%C3%BCdtrib%C3%BCne.jpg/1280px-Signal_Iduna_Park_S%C3%BCdtrib%C3%BCne.jpg',
    caption: 'Stimmung & Kritik',
  },
  'injury-suspension': {
    url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/45/Football_pitch_at_Anfield.jpg/1280px-Football_pitch_at_Anfield.jpg',
    caption: 'Medizinische Abteilung',
  },
  'morale-crisis': {
    url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/26/San_Siro_stadium_Milan.jpg/1280px-San_Siro_stadium_Milan.jpg',
    caption: 'Kabinenstimmung & Moral',
  },
  'contract-renewed': {
    url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/Signal_Iduna_Park_S%C3%BCdtrib%C3%BCne.jpg/1280px-Signal_Iduna_Park_S%C3%BCdtrib%C3%BCne.jpg',
    caption: 'Vertragsverlängerung & Bekenntnis',
  },
  'youth-promotion': {
    url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/45/Football_pitch_at_Anfield.jpg/1280px-Football_pitch_at_Anfield.jpg',
    caption: 'Nachwuchsakademie',
  },
  fans: {
    url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/Signal_Iduna_Park_S%C3%BCdtrib%C3%BCne.jpg/1280px-Signal_Iduna_Park_S%C3%BCdtrib%C3%BCne.jpg',
    caption: 'Fankurve & Euphorie',
  },
  default: {
    url: '/assets/super-league-stadium.jpg',
    caption: 'Super League',
  },
});

export function resolveNewsScenarioMedia(post) {
  if (!post || typeof post !== 'object') return null;
  const type = String(post.type || '').trim();
  const category = String(post.category || '').trim();
  const text = `${post.badge || ''} ${post.text || ''}`.toLowerCase();

  // Plain custom fan/manager posts stay clean text-only unless they carry a scenario keyword
  if (type === 'custom' && !/(transfer|moral|unzufrieden|verletzt|scout|vertrag|sieg|derby|spieltag)/.test(text)) {
    return null;
  }

  if (type && SCENARIO_STOCK_PHOTOS[type]) {
    return { key: type, ...SCENARIO_STOCK_PHOTOS[type] };
  }

  if (/(moral|unzufrieden|wechselwunsch|kabine|frust)/.test(text)) {
    return { key: 'morale-crisis', ...SCENARIO_STOCK_PHOTOS['morale-crisis'] };
  }
  if (/(verletzt|sperre|ausfall|medical|muskel)/.test(text)) {
    return { key: 'injury-suspension', ...SCENARIO_STOCK_PHOTOS['injury-suspension'] };
  }
  if (/(scout|abwerbung|beobachter)/.test(text)) {
    return { key: 'scouting', ...SCENARIO_STOCK_PHOTOS.scouting };
  }
  if (/(verlängert|bekenntnis|neuer vertrag)/.test(text)) {
    return { key: 'contract-renewed', ...SCENARIO_STOCK_PHOTOS['contract-renewed'] };
  }
  if (/(nachwuchs|akademie|wunderkind|jugend)/.test(text)) {
    return { key: 'youth-promotion', ...SCENARIO_STOCK_PHOTOS['youth-promotion'] };
  }
  if (category && SCENARIO_STOCK_PHOTOS[category]) {
    return { key: category, ...SCENARIO_STOCK_PHOTOS[category] };
  }

  if (type === 'welcome') {
    return { key: 'default', ...SCENARIO_STOCK_PHOTOS.default };
  }
  return { key: 'default', ...SCENARIO_STOCK_PHOTOS.default };
}
