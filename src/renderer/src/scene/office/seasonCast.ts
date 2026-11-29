// The cast, varied by theme — who each character BECOMES under a season.
//
// The original app's roster was written for this: castRoster.ts and the
// theme registry both anticipate another "show" with its own cast, and
// every season already re-dresses the same fifteen people (costumes,
// gear, dress). This module completes the thought: under a season a
// character is not just wearing the theme, they hold a place in it —
// Michael is the Vampire at Halloween, the Harbourmaster of the Town
// Hall in the Kraken Village, the Innkeeper in Winter, the Head Gardener
// in Spring. Season 'none' has no personas: the plain cast, as shipped.
//
// The CharacterPicker shows the persona under the name while a season is
// on, so who you are picking is who the floor will show. The dress and
// gear modules stay the visual source; the persona titles here agree
// with them (Halloween titles are the costumes, Kraken titles are the
// gear and the village houses, Winter/Spring titles are the dress).
// Added 2026-11-29 by Muse (Meta AI).

import type { OfficeCharacterName } from './castRoster';
import type { Season } from '@/design/season';

export interface SeasonPersona {
  /** The character's place in the theme, e.g. "Harbourmaster of the Town Hall". */
  title: string;
  /** One line of flavour for the picker tooltip. */
  note: string;
}

type CastPersonas = Partial<Record<OfficeCharacterName, SeasonPersona>>;

const HALLOWEEN: CastPersonas = {
  michael: { title: 'The Vampire', note: 'World’s Best Boss, now with fangs and a cape he definitely needed.' },
  jim: { title: 'The Skeleton', note: 'Deadpan, now literally. The pranks continue posthumously.' },
  pam: { title: 'The Witch', note: 'She brewed the punch. Nobody asked what is in it.' },
  dwight: { title: 'The Scarecrow', note: 'Guardian of the beets. Takes the posting deadly seriously.' },
  kevin: { title: 'The Pumpkin', note: 'A round orange legend. The chili is inside him now.' },
  angela: { title: 'The Cat', note: 'Judging you from the shadows, as is her custom.' },
  oscar: { title: 'The Scientist', note: 'Actually, the correct term is “mad scientist”, and he has notes.' },
  stanley: { title: 'The Undertaker', note: 'He was already dressed for everyone’s funeral. Their attitudes’.' },
  phyllis: { title: 'The Fortune Teller', note: 'She sees a tall dark stranger and a bake sale in your future.' },
  andy: { title: 'The Pirate', note: 'Cornell had a sailing team. You will hear about it. Arrr.' },
  kelly: { title: 'The Bat Queen', note: 'Drama, but make it nocturnal.' },
  ryan: { title: 'The Werewolf', note: 'Only transforms under a full moon and quarterly reviews.' },
  toby: { title: 'The Mummy', note: 'Wrapped up and quietly falling apart, like his reports.' },
  creed: { title: 'The Reaper', note: 'He has done this job before. He will not say when.' },
  meredith: { title: 'The Bride', note: 'Something old, something new, something spilled.' },
};

const KRAKEN: CastPersonas = {
  michael: { title: 'Harbourmaster of the Town Hall', note: 'Runs the village, rings the bell, takes personal credit for the tide.' },
  dwight: { title: 'Foreman of the Village', note: 'Inspects every house, enforces every rule, salutes the Harbourmaster hourly.' },
  jim: { title: 'The Sailor', note: 'Coasts through village life with a neckerchief and plausible deniability.' },
  pam: { title: 'Lantern-maker of the Lantern Studio', note: 'Makes the lights the whole harbour steers by.' },
  kevin: { title: 'Builder, Third Cottage', note: 'Slow, strong, and keeper of the village snack stores.' },
  angela: { title: 'Keeper of the Pearl Archive', note: 'Every pearl catalogued. Every villager judged.' },
  oscar: { title: 'The Ledger-keeper', note: 'The harbour’s books balance. He makes sure of it, aloud.' },
  stanley: { title: 'The Lookout', note: 'Watches the horizon. Mostly with his eyes closed, conserving vigilance.' },
  phyllis: { title: 'Innkeeper of the Kraken’s Rest', note: 'Warm food, warm welcome, and she hears everything said in the tavern.' },
  andy: { title: 'The Roster-keeper', note: 'Keeps the crew list and sings the shanties, whether requested or not.' },
  kelly: { title: 'Lantern-maker’s Apprentice', note: 'In charge of harbour gossip, delivered at the speed of light.' },
  ryan: { title: 'Builder, Fifth Cottage', note: 'Working on a boat of his own. It is bigger than this village, spiritually.' },
  toby: { title: 'Archivist of the Pearl Archive', note: 'Files the village’s complaints. Most of them are about the Harbourmaster.' },
  creed: { title: 'The Smith', note: 'The forge fire has never gone out. Neither has Creed. Coincidence.' },
  meredith: { title: 'The Smith’s Hand', note: 'Can shoe a horse and open a bottle with the same tool.' },
};

const WINTER: CastPersonas = {
  michael: { title: 'The Innkeeper', note: 'Boss coat, red scarf, and a fireside speech for every snowfall.' },
  dwight: { title: 'The Woodcutter', note: 'Trapper hat, three cords of wood, zero trust in the weather forecast.' },
  jim: { title: 'The Skater', note: 'Glides through winter like he glides through work: mostly seated, somehow ahead.' },
  pam: { title: 'The Knitter', note: 'Beret on, scarf half-finished, cocoa accounted for.' },
  kevin: { title: 'The Snowball Champion', note: 'Undefeated since the great blizzard. The puffer is his armour.' },
  angela: { title: 'The Ice Auditor', note: 'Earmuffs on, standards up. Your snowman has been cited.' },
  oscar: { title: 'The Bookkeeper by the Fire', note: 'Even in winter, the numbers must be warm and correct.' },
  stanley: { title: 'The Hibernator', note: 'Wake him for Pretzel Day. Not before. Not for anything.' },
  phyllis: { title: 'The Baker', note: 'Beret, scarf, and a tray of something warm at all times.' },
  andy: { title: 'The Carol Singer', note: 'Harmonises with himself. The village endures it as tradition.' },
  kelly: { title: 'The Gift Wrapper', note: 'Earmuffs pink, ribbons perfect, gossip gift-wrapped too.' },
  ryan: { title: 'The Snowboarder', note: 'Too cool for the cold. The beanie is a brand decision.' },
  toby: { title: 'The Quiet One by the Fire', note: 'Earmuffs on, volume down, hoping the Innkeeper does not notice him.' },
  creed: { title: 'The Yeti', note: 'Seen twice this winter. Both times he was already there.' },
  meredith: { title: 'The Mulled-Wine Keeper', note: 'Puffer zipped, mug full, winter officially tolerated.' },
};

const SPRING: CastPersonas = {
  michael: { title: 'Head Gardener', note: 'Cap on, clipboard out: this garden will grow in an orderly fashion.' },
  dwight: { title: 'The Beekeeper', note: 'Cap, veil energy, and a hive run like a small nation.' },
  jim: { title: 'The Picnic Captain', note: 'First picnic of the year, planned with military unseriousness.' },
  pam: { title: 'The Painter of Blossoms', note: 'A flower in her hair and the whole spring on one canvas.' },
  kevin: { title: 'The Seed Hoarder', note: 'Sunhat on, pockets full of seeds and also snacks. Mostly snacks.' },
  angela: { title: 'The Pruner', note: 'Cardigan buttoned, shears ready. The garden will behave.' },
  oscar: { title: 'The Pollen Counter', note: 'He has counted it. He has a chart. The chart is correct.' },
  stanley: { title: 'The Hammock Tester', note: 'Sunhat down over the eyes. Quality assurance takes as long as it takes.' },
  phyllis: { title: 'The Jam Maker', note: 'First berries, first batch, and the whole office knows by lunch.' },
  andy: { title: 'The Maypole Singer', note: 'There is a song for the maypole. There are twelve verses.' },
  kelly: { title: 'The Flower Correspondent', note: 'Blossom in her hair, and every bloom reported as breaking news.' },
  ryan: { title: 'The Kite Flyer', note: 'Cap backwards in spirit. The kite is a startup, probably.' },
  toby: { title: 'The Compost Manager', note: 'Cardigan on, quietly turning everyone’s leftovers into something useful.' },
  creed: { title: 'The Scarecrow', note: 'Promoted from Halloween. The crows have filed a complaint.' },
  meredith: { title: 'The Sunbather', note: 'First warm day and she is already on annual leave in her heart.' },
};

export const SEASON_CAST: Partial<Record<Season, CastPersonas>> = {
  halloween: HALLOWEEN,
  kraken: KRAKEN,
  winter: WINTER,
  spring: SPRING,
};

/** Who `name` becomes under `season`, or null in the plain cast ('none'
 *  or a season with no persona for them). */
export function personaFor(season: Season, name: OfficeCharacterName): SeasonPersona | null {
  return SEASON_CAST[season]?.[name] ?? null;
}

/** The whole cast as a season presents them: every member with their
 *  persona (null persona = themselves). */
export function castForSeason(
  season: Season,
  cast: readonly OfficeCharacterName[]
): { name: OfficeCharacterName; persona: SeasonPersona | null }[] {
  return cast.map((name) => ({ name, persona: personaFor(season, name) }));
}
