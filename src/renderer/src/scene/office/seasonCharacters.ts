// New people for the themes — characters who BELONG to a season.
//
// The cast belongs to the office; these folk belong to their theme. Each
// season has its own small company of natives with their own faces
// (recipes, drawn by the same painter as everyone else), their own
// personalities (role, traits, a one-liner), and their own voices (the
// café lines cafeteriaLines.ts merges in under their id). They are a
// fourth kind of character — `season:<id>` — resolved by the same two
// lookups as built-ins, customs and presets (castRoster.castMemberFor,
// portraitArt.resolveRecipe), and they appear in the CharacterPicker
// while their season is active.
//
// They are NOT re-dressed cast members: Wren the cartographer is not Pam
// in a coat. Their recipes are their theme clothes, so the seasonal
// costume/gear/dress overlays (keyed on the built-in cast) leave them
// alone. Personalities are data here on purpose: lines, traits and
// blurbs can grow without touching behaviour code.
// Added 2026-11-29 by Muse (Meta AI).

import type { AvatarRecipe } from '@shared/avatars';
import type { Season } from '@/design/season';

export interface SeasonCharacter {
  /** Bare id — the character id on an agent is `season:<id>`. */
  id: string;
  season: Exclude<Season, 'none'>;
  name: string;
  /** Their place in the theme, shown under the name in the picker. */
  role: string;
  /** Three personality words. */
  traits: readonly string[];
  /** One line of personality, shown in the picker tooltip. */
  blurb: string;
  /** Café solo lines, in their own voice. */
  lines: readonly string[];
  recipe: AvatarRecipe;
}

export const SEASON_CHARACTERS: readonly SeasonCharacter[] = [
  // ─── Kraken Village ────────────────────────────────────────────────────
  {
    id: 'wren', season: 'kraken', name: 'Wren', role: 'Cartographer of the Reefs',
    traits: ['precise', 'dreamy', 'cryptic'],
    blurb: 'Maps water that has not decided where it goes yet, and speaks mostly in directions.',
    lines: ['the reef moved again. I have updated the map, not the reef', 'north is a suggestion the sea makes politely', 'I charted this harbour from a dream. it was accurate'],
    recipe: { skin: 'tan', face: 'oval', eyes: 'squint', brow: 'raised', mouth: 'smirk', glasses: true, hair: 'styleLong', hairc: [30, 30, 34], cloth: 'turtleneck', c1: [46, 96, 110] },
  },
  {
    id: 'tam', season: 'kraken', name: 'Old Tam', role: 'Ferryman (ret.)',
    traits: ['blunt', 'tall tales', 'kind underneath'],
    blurb: 'Ferry retired, opinions not. Every story he tells is true except the parts that are better.',
    lines: ['sea was so rough that day, the gulls were walking', 'I ferried the Kraken once. it tipped in compliments', 'retired? I am between crossings'],
    recipe: { skin: 'light', face: 'heavy', eyes: 'normal', brow: 'thick', mouth: 'neutral', facial: 'mustache', hair: 'styleBald', hairc: [180, 178, 170], cloth: 'sweater', c1: [90, 74, 52] },
  },
  {
    id: 'pell', season: 'kraken', name: 'Pell', role: 'Keeper of the Tide Bells',
    traits: ['cheerful', 'superstitious', 'punctual'],
    blurb: 'Rings the harbour bells at every tide and knocks on wood before, during and after.',
    lines: ['bell’s rung, tide’s turned, luck’s in', 'never whistle at the harbour. it whistles back', 'I rang that one early. the tide agreed with me'],
    recipe: { skin: 'brown', face: 'round', eyes: 'happy', brow: 'raised', mouth: 'grin', hair: 'styleCurly', hairc: [16, 12, 10], cloth: 'stripe_tee', c1: [214, 164, 60] },
  },
  // ─── Winter ────────────────────────────────────────────────────────────
  {
    id: 'holly', season: 'winter', name: 'Holly', role: 'Keeper of the Hearth',
    traits: ['warm', 'no-nonsense', 'feeds everyone'],
    blurb: 'Runs the winter hearth like a small warm country. You will eat. That is not a request.',
    lines: ['sit. eat. then tell me your troubles', 'the fire is older than your deadline', 'soup first. strategy second'],
    recipe: { skin: 'light', face: 'round', eyes: 'lashed', brow: 'soft', mouth: 'smile', blush: true, hair: 'styleBun', hairc: [120, 52, 30], cloth: 'cardigan', c1: [150, 44, 44] },
  },
  {
    id: 'niko', season: 'winter', name: 'Niko', role: 'Postman on Skis',
    traits: ['cheerful', 'unstoppable', 'knows every address'],
    blurb: 'Delivers the post on skis through any blizzard and considers weather a routing detail.',
    lines: ['neither snow nor deadline, my friend', 'your parcel skied here faster than your email', 'lane three is ice. lane three is the shortcut'],
    recipe: { skin: 'tan', face: 'oval', eyes: 'happy', brow: 'flat', mouth: 'grin', hair: 'styleBuzz', hairc: [40, 26, 16], cloth: 'hoodie', c1: [44, 84, 150] },
  },
  {
    id: 'boris', season: 'winter', name: 'Boris', role: 'The Ice Fisher',
    traits: ['silent', 'patient', 'one-word philosopher'],
    blurb: 'Sits on the frozen lake all winter and says one word a day. It is always the right word.',
    lines: ['…patience', 'the fish are also in a meeting', 'ice holds. so do I'],
    recipe: { skin: 'pale', face: 'square', eyes: 'dot', brow: 'flat', mouth: 'neutral', facial: 'goatee', hair: 'styleRecede', hairc: [200, 198, 190], cloth: 'turtleneck', c1: [70, 80, 96] },
  },
  // ─── Spring ────────────────────────────────────────────────────────────
  {
    id: 'flora', season: 'spring', name: 'Flora', role: 'Seed Librarian',
    traits: ['gentle', 'exact', 'talks to plants'],
    blurb: 'Catalogues every seed in the village and greets each plant by its full Latin name.',
    lines: ['shh. the tomatoes are deciding', 'every seed is a book that reads itself', 'overdue seedlings. you know who you are'],
    recipe: { skin: 'brown', face: 'heart', eyes: 'lashed', brow: 'soft', mouth: 'smile', blush: true, glasses: true, hair: 'styleFrame', hairc: [24, 18, 14], cloth: 'wrap', c1: [110, 160, 90] },
  },
  {
    id: 'moss', season: 'spring', name: 'Moss', role: 'The Hedge-trimmer',
    traits: ['gruff', 'secret poet', 'hedge perfectionist'],
    blurb: 'Trims the village hedges into perfect lines and writes perfect poems he will deny writing.',
    lines: ['hedge was crooked. was', 'I do not write poems. the garden does', 'mind the clippings. they are evidence'],
    recipe: { skin: 'tan', face: 'long', eyes: 'squint', brow: 'thick', mouth: 'smirk', facial: 'stubble', hair: 'styleMessy', hairc: [86, 70, 44], cloth: 'tee', c1: [96, 110, 70] },
  },
  {
    id: 'june', season: 'spring', name: 'June', role: 'The May Queen',
    traits: ['radiant', 'festive', 'bossy about bunting'],
    blurb: 'Reigning May Queen for the sixth year — the vote is fair, she counts it herself.',
    lines: ['bunting up by nine. this is not a drill', 'spring is a parade. keep up', 'I counted the votes. I won again. democracy'],
    recipe: { skin: 'dark', face: 'oval', eyes: 'happy', brow: 'raised', mouth: 'grin', hair: 'styleAfro', hairc: [12, 10, 10], cloth: 'dress', c1: [232, 150, 180] },
  },
  // ─── Halloween ─────────────────────────────────────────────────────────
  {
    id: 'salem', season: 'halloween', name: 'Salem', role: 'The Night Watchman',
    traits: ['deadpan', 'unbothered', 'has seen everything'],
    blurb: 'Patrols the haunted office at night and files the ghosts under “miscellaneous”.',
    lines: ['haunting logged. moving on', 'the 3am noises are just the building settling. mostly', 'I do not run from ghosts. I walk. briskly'],
    recipe: { skin: 'pale', face: 'long', eyes: 'dot', brow: 'flat', mouth: 'neutral', hair: 'styleShort', hairc: [60, 58, 64], cloth: 'suit', c1: [34, 34, 40] },
  },
  {
    id: 'morgana', season: 'halloween', name: 'Morgana', role: 'The Potion Brewer',
    traits: ['theatrical', 'precise', 'labelled ingredients'],
    blurb: 'Brews the party potions with lab-grade rigour and stage-grade entrances.',
    lines: ['it is not “punch”. it is a solution', 'one bat wing is a garnish. two is a dosage', 'the fog is dry ice. the drama is mine'],
    recipe: { skin: 'light', face: 'heart', eyes: 'lashed', eyec: [90, 40, 120], brow: 'arched', mouth: 'smirk', hair: 'styleLong', hairc: [70, 30, 90], cloth: 'dress', c1: [52, 30, 70] },
  },
  {
    id: 'patch', season: 'halloween', name: 'Patch', role: 'The Pumpkin Carver',
    traits: ['jolly', 'competitive', 'knife skills'],
    blurb: 'Reigning pumpkin-carving champion. His jack-o’-lanterns have expressions and backstories.',
    lines: ['this one’s a self-portrait. the grin, anyway', 'carving is just sculpture with snacks inside', 'last year’s champion? also me. and me'],
    recipe: { skin: 'tan', face: 'round', eyes: 'happy', brow: 'raised', mouth: 'grin', hair: 'styleSpiky', hairc: [210, 110, 30], cloth: 'shirt_open', c1: [216, 120, 36] },
  },
];

const BY_ID = new Map(SEASON_CHARACTERS.map((c) => [c.id, c]));

/** A season character by bare id ('wren') or full character id ('season:wren'). */
export function seasonCharacterFor(id: string): SeasonCharacter | undefined {
  return BY_ID.get(id.startsWith('season:') ? id.slice('season:'.length) : id);
}

/** The folk who belong to a season (empty for 'none'). */
export function charactersForSeason(season: Season): SeasonCharacter[] {
  return SEASON_CHARACTERS.filter((c) => c.season === season);
}
