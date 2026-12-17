# SuperLeague Dashboard & Menus — `the-talent-app` + `antislop` (During Mode) Direction

**Mode:** `antislop` **DURING** (active on every edit).  
**Reference:** `https://github.com/vikashsparxit/the-talent-app` (adapted into SuperLeague's obsidian-and-gold football identity).

## 1. Visual Language (SuperLeague × `the-talent-app`)
- **Surface Hierarchy (Flatten Nested Boxes — R-12, R-14, R-31):**
  - Replace box-in-box-in-box cards with **one clean container layer per group**. Use whitespace, subtle hairline dividers (`1px solid rgba(255, 255, 255, 0.08)`), and typography for internal grouping instead of repeated bordered boxes.
  - Matte dark surfaces (`#070c18`, `#0c1324`, hover `#111a30`) carry primary data tables, lists, and forms.
  - **Glassmorphism & Glow Dose Cap (R-10, R-13):** Reserve `backdrop-filter: blur(...)` and champagne-gold glow (`#e2c07c`) for **at most 1–2 focal elements** per screen (e.g., the top header strip, active modal/drawer shell, or flagship CTA). Everything else stays crisp, matte, and razor-legible.
- **Typography Scale (from `the-talent-app` tokens):**
  - KPI numerals: `2rem` (`font-weight: 600`, `letter-spacing: -0.02em`, `font-variant-numeric: tabular-nums`)
  - Page / Panel Title: `1.5rem` (`font-weight: 600`, `letter-spacing: -0.015em`)
  - Section Title: `1.125rem` (`font-weight: 500`, `letter-spacing: -0.01em`)
  - Body: `0.875rem` (`line-height: 1.5`) · Label: `0.8125rem` (`font-weight: 500`) · Caption: `0.75rem`
  - Preserve `Panchang` for `SUPER LEAGUE` hero/bidding/player-name accents and `Satoshi` / `General Sans` for UI copy.
- **Structured Pipeline & Action Bar (`the-talent-app` signature):**
  - Single-line clean header bar: Page Title + inline selector/context pill on left, compact health/metric chip + segmented view/mode toggle on right.
  - Actionable filter/status strip below header: slim pill tabs with dark numeric count chips (`3`, `12`, `0`), active tab clearly distinguished with hairline border + crisp contrast (no neon rainbow pill soup).
  - Scannable cards/rows: compact avatar/crest + Name + subtle role/meta subtitle + single right-aligned semantic rating/status badge (`emerald`, `gold`, `steel`, `rose`) + clean hover hairline (`--shadow-border-hover`).
- **Palette Discipline (R-01, R-29):**
  - Core base: Obsidian `#040814` / `#0a1020`, Slate ink `#f4f7fc` / `#aebdd2` / `#7c8ba1`.
  - Secondary: Cold Steel `#8fb0d4`.
  - Single primary accent: Champagne Gold `#e2c07c` (used deliberately on primary CTAs, active tabs, and high-priority highlights — never spammed on every icon/border).

## 2. Hard Invariants (NEVER Break)
1. **ZERO EMOJIS** across all `.mjs` and `.css` files (`tests/wave7-unslop-qa.test.mjs` fails on any emoji).
2. **Preserve ALL existing `id`, `name`, `data-action`, `data-view`, `data-testid`, `data-widget-card`, and form structures** so zero event handlers or automated tests break.
3. **Own only your assigned files** — put all new CSS rules into your assigned `styles-bee-<name>.css` file (Coordinator will link it before `styles-unslop-glass.css` and merge cleanly).
4. **Run targeted `node --test` checks** before reporting done on the swarm board.
