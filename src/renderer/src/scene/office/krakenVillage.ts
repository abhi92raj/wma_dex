/**
 * THE KRAKEN VILLAGE — the 'kraken' season's map of the floor (2026-11-29,
 * Muse (Meta AI) for the founder).
 *
 * When the season is 'kraken' (design/season.ts), the office is read as a
 * harbour village watched over by the Kraken:
 *
 *   - the god's desk (seat `desk-ceo`) is the TOWN HALL — Michael plans
 *     there, delegates from there, and audits every result there, exactly
 *     the orchestrator's job in the app;
 *   - every other seat is a BUILDER'S HOUSE, and the house fits the skill
 *     of the builder who sits there: the backend engineer gets the Forge,
 *     the data engineer the Pearl Archive, the designer the Lantern Studio,
 *     and so on. The plain `pc-*` seats are the general builders' cottages;
 *   - the café is the Kraken's Rest, the village tavern.
 *
 * This file is the village as DATA — names, skills, colours — in the same
 * spirit as seasonPlan.ts: it draws nothing, so any surface (the floor, a
 * settings page, a test) can read the same village. Seat names are the
 * theme's own (themeRegistry.ts `primarySeatNames` / `cafeSeatNames`); a
 * test pins that every seat has exactly one house.
 *
 * Import free on purpose: test/load-ts.cjs loads this file and runs it.
 */

/** One house in the village. `seat` is the theme's spawn-point name. */
export interface VillageHouse {
  seat: string;
  /** The builder skill this house belongs to ('orchestrator' for the hall). */
  skill: string;
  /** The house's name, as painted on its sign. */
  name: string;
  /** Roof / sign colour, as a CSS hex string. */
  roof: string;
  /** One line for the sign: what gets built in this house. */
  blurb: string;
}

/** The Town Hall: the orchestrator's seat. Michael (the god agent) plans,
 *  delegates and audits from here; it is a house in the list too, first. */
export const TOWN_HALL: VillageHouse = {
  seat: 'desk-ceo',
  skill: 'orchestrator',
  name: 'Town Hall',
  roof: '#0B5A63',
  blurb: 'Michael plans the work, hands it to the houses, and audits every result.',
};

/** The builders' houses, one per skilled seat, in seat-claim order. */
export const HOUSES: readonly VillageHouse[] = [
  {
    seat: 'desk-chief-architect',
    skill: 'chief-architect',
    name: "The Architect's Tower",
    roof: '#33546D',
    blurb: 'Master plans and drawings for the whole village.',
  },
  {
    seat: 'desk-product-manager',
    skill: 'product-manager',
    name: "Harbourmaster's House",
    roof: '#7A5C2E',
    blurb: 'Decides what the village builds next, and in what order.',
  },
  {
    seat: 'desk-team-lead',
    skill: 'team-lead',
    name: "Foreman's House",
    roof: '#8A4B2A',
    blurb: 'Keeps every crew on its task and its timetable.',
  },
  {
    seat: 'desk-backend-engineer',
    skill: 'backend-engineer',
    name: 'The Forge',
    roof: '#94422C',
    blurb: 'Hammers out the engines, services and heavy beams.',
  },
  {
    seat: 'desk-ui-ux-expert',
    skill: 'ui-ux-expert',
    name: 'The Lantern Studio',
    roof: '#B07A2E',
    blurb: 'Paints the signs and lights the windows: the look and the feel.',
  },
  {
    seat: 'desk-data-engineer',
    skill: 'data-engineer',
    name: 'The Pearl Archive',
    roof: '#2E6E6A',
    blurb: 'Keeps the village records, ledgers and tide tables.',
  },
  {
    seat: 'desk-project-manager',
    skill: 'project-manager',
    name: 'The Ledger House',
    roof: '#5D4A7A',
    blurb: 'Tracks every job, delivery and promise the village makes.',
  },
  {
    seat: 'desk-market-researcher',
    skill: 'market-researcher',
    name: 'The Lookout',
    roof: '#3F6E46',
    blurb: 'Watches the horizon for news, weather and other villages.',
  },
  {
    seat: 'desk-agent-organizer',
    skill: 'agent-organizer',
    name: 'The Roster Hut',
    roof: '#6E5636',
    blurb: 'Knows every builder, their skill, and who is free to work.',
  },
];

/** The general builders' cottages: the `pc-*` seats, for builders whose
 *  skill is the building itself. Numbered after their seat. */
export function cottage(seat: string): VillageHouse | null {
  const m = /^pc-(\d+)$/.exec(seat);
  if (!m) return null;
  return {
    seat,
    skill: 'builder',
    name: `Builder's Cottage ${m[1]}`,
    roof: '#4E7A51',
    blurb: 'A general builder: turns plans from the Town Hall into finished work.',
  };
}

/** The café seats are the village tavern. */
export const TAVERN = {
  name: "The Kraken's Rest",
  blurb: 'The village tavern: coffee, rest, and news between jobs.',
  roof: '#7A3B4F',
} as const;

/** The Kraken itself: never a seat. It watches the village from the water;
 *  its tentacles are the season's window decorations (KrakenLayer). */
export const KRAKEN = {
  name: 'The Kraken',
  blurb: 'The old watcher in the harbour. It sees every house, and misses nothing.',
} as const;

/** Every named place in the village, Town Hall first. */
export const VILLAGE: readonly VillageHouse[] = [TOWN_HALL, ...HOUSES];

/** The house for a seat name, cottages included; null for an unknown seat. */
export function houseForSeat(seat: string): VillageHouse | null {
  return VILLAGE.find((h) => h.seat === seat) ?? cottage(seat);
}

/** The house for a builder skill ('backend-engineer', 'orchestrator', …);
 *  'builder' answers the first cottage. Null for an unknown skill. */
export function houseForSkill(skill: string): VillageHouse | null {
  if (skill === 'builder') return cottage('pc-1');
  return VILLAGE.find((h) => h.skill === skill) ?? null;
}
