// Character relationships — who feels what about whom, and what it sounds
// like when the two of them end up at the same café table.
//
// The cast ARE Dunder Mifflin (cast.ts), and half the comedy is pairwise:
// Dwight DESPISES Jim and would flatter Michael into the ground; Jim
// flirts with Pam; Michael cannot abide Toby. cafeteriaLines.ts used to
// key exchanges off the speaker alone, so none of that could ever happen
// on purpose. This module is the missing half: an attitude matrix for the
// whole cast (explicit pairs first, a per-character default behind them)
// plus bespoke exchanges for the pairs that deserve them.
//
// Beats alternate like every exchange: beat[0] = the `from` character,
// beat[1] = the `to` character, and so on. Lines stay short for the
// ThoughtBubble. Added 2026-11-29 by Muse (Meta AI).

import type { OfficeCharacterName } from './cast';

export type Attitude =
  | 'despises' | 'flatters' | 'flirts' | 'fond' | 'teases' | 'endures'
  | 'corrects' | 'ignores' | 'gossips' | 'cryptic' | 'meek' | 'blunt'
  | 'aloof' | 'rivals' | 'respects' | 'professional';

export interface Relationship {
  attitude: Attitude;
  /** One line of why, for anyone reading the cast sheet. */
  note: string;
}

/** Explicit pairs. Ordered: RELATIONSHIPS[from][to]. */
export const RELATIONSHIPS: Partial<Record<OfficeCharacterName, Partial<Record<OfficeCharacterName, Relationship>>>> = {
  dwight: {
    jim: { attitude: 'despises', note: 'Every prank is remembered, itemised and awaiting its revenge. Jim is a slacker, a menace and — worst of all — relaxed about it.' },
    michael: { attitude: 'flatters', note: 'Michael is the greatest boss in the history of bosses. Dwight would take a beet for him, and has the laminated loyalty oath to prove it.' },
    angela: { attitude: 'fond', note: 'A strictly professional soft spot. Neither of them will ever discuss it.' },
    andy: { attitude: 'rivals', note: 'Two alphas, one office. The suck-up championship must have a single winner.' },
  },
  jim: {
    pam: { attitude: 'flirts', note: 'Half of everything Jim says to Pam is a joke; the other half only sounds like one.' },
    dwight: { attitude: 'teases', note: 'Pranking Dwight is not cruelty, it is a public service, and Jim provides it free of charge.' },
    michael: { attitude: 'fond', note: 'Exasperated, loyal, and the only one who can actually get Michael back on task.' },
    andy: { attitude: 'teases', note: 'Andy is a prank target with a banjo. Resistance is minimal.' },
  },
  pam: {
    jim: { attitude: 'flirts', note: 'Pam flirts back by pretending not to notice, which Jim correctly reads as flirting back.' },
    michael: { attitude: 'endures', note: 'Pam has heard every idea Michael has ever had, twice, and answered the phone through all of them.' },
    dwight: { attitude: 'teases', note: 'Gently. Pam is the only person whose Dwight-teasing he half enjoys.' },
  },
  michael: {
    toby: { attitude: 'despises', note: 'Why is Toby the way that he is? Nobody knows. Michael has asked. Loudly. In meetings.' },
    dwight: { attitude: 'fond', note: 'His best friend, his number two, his beet-powered right hand — until it gets weird, which is immediately.' },
    jim: { attitude: 'fond', note: 'Jim is the cool son Michael never had and constantly tries to impress.' },
    ryan: { attitude: 'respects', note: 'The temp is a business prodigy and a visionary. The temp has said eleven words to him, total.' },
  },
  angela: {
    dwight: { attitude: 'fond', note: 'Monkey. Nothing further will be said, ever, in public.' },
    oscar: { attitude: 'corrects', note: 'Oscar is wrong about the things Angela is right about, which is most things.' },
    kevin: { attitude: 'endures', note: 'Kevin is a walking audit finding. Angela endures him the way one endures weather.' },
    andy: { attitude: 'endures', note: 'The courtship is loud, musical and — officially — unnoticed.' },
  },
  oscar: {
    michael: { attitude: 'corrects', note: 'Someone has to say that is not how taxes work, and it is always Oscar.' },
    kevin: { attitude: 'corrects', note: 'Kevin’s arithmetic is a cry for help Oscar answers daily, unthanked.' },
    angela: { attitude: 'respects', note: 'The only other adult in the room, give or take a cat obsession.' },
  },
  stanley: {
    michael: { attitude: 'ignores', note: 'Stanley has a crossword, a pretzel schedule and no remaining capacity for Michael.' },
  },
  kevin: {
    angela: { attitude: 'fond', note: 'Kevin likes Angela. Angela has filed this under “threats”.' },
    oscar: { attitude: 'fond', note: 'Oscar is Kevin’s best friend, a fact Oscar learns again every day.' },
  },
  kelly: {
    ryan: { attitude: 'flirts', note: 'Kelly and Ryan are a thing. The thing has no name, no status and forty group chats.' },
  },
  ryan: {
    kelly: { attitude: 'aloof', note: 'Ryan is above the drama, which is why he is always standing exactly where it happens.' },
    michael: { attitude: 'aloof', note: 'Being Michael’s protégé is a full-time job Ryan never applied for.' },
  },
  andy: {
    michael: { attitude: 'flatters', note: 'Andy sucks up the way other people breathe, and name-drops Cornell while doing it.' },
    dwight: { attitude: 'rivals', note: 'See Dwight → Andy. The championship is real to both of them.' },
    angela: { attitude: 'flirts', note: 'The courtship is loud, musical and — officially — unnoticed. Andy has not noticed the not-noticing.' },
  },
  toby: {
    michael: { attitude: 'meek', note: 'Toby absorbs Michael’s contempt the way HR absorbs complaints: quietly, and into a folder.' },
  },
  phyllis: {
    michael: { attitude: 'fond', note: 'They go back to high school. Phyllis is the only one allowed to say so.' },
    angela: { attitude: 'endures', note: 'Phyllis endures the Party Planning Committee the way she endures everything: sweetly, then suddenly not.' },
  },
};

/** How a character treats everyone they have no explicit entry for. */
export const DEFAULT_ATTITUDE: Record<OfficeCharacterName, Relationship> = {
  michael: { attitude: 'fond', note: 'Everyone is family. That is the problem and also the whole point.' },
  jim: { attitude: 'teases', note: 'Warm, dry, and incapable of letting a straight line go unbent.' },
  pam: { attitude: 'fond', note: 'Kind to everyone, with a sketchbook full of evidence.' },
  dwight: { attitude: 'professional', note: 'All interactions are evaluated for threat level and beet potential.' },
  kevin: { attitude: 'fond', note: 'Kevin likes everyone and brings snacks to prove it.' },
  angela: { attitude: 'corrects', note: 'Judgment is a love language. Angela is fluent.' },
  oscar: { attitude: 'corrects', note: 'Actually… is a complete sentence in Oscar’s world.' },
  stanley: { attitude: 'ignores', note: 'Did he stutter? He did not. He is simply done.' },
  phyllis: { attitude: 'fond', note: 'Sweet, steady, and quietly keeping score.' },
  andy: { attitude: 'flatters', note: 'Eager to please, ready to harmonise about it.' },
  kelly: { attitude: 'gossips', note: 'Kelly already knows. Kelly is telling you anyway.' },
  ryan: { attitude: 'aloof', note: 'Ryan is working on something bigger than this conversation.' },
  toby: { attitude: 'meek', note: 'Toby is fine. Everything is fine. Please stop shouting.' },
  creed: { attitude: 'cryptic', note: 'Creed has been here since the beginning. Nobody knows which beginning.' },
  meredith: { attitude: 'blunt', note: 'Meredith says the thing everyone else was carefully not saying.' },
};

/** How `from` feels about `to`: the explicit pair, else the default. */
export function attitudeBetween(from: OfficeCharacterName, to: OfficeCharacterName): Relationship {
  return RELATIONSHIPS[from]?.[to] ?? DEFAULT_ATTITUDE[from];
}

export type RelationshipExchange = readonly string[];

/** Bespoke exchanges for the pairs that deserve them, keyed `from>to`. */
export const RELATIONSHIP_EXCHANGES: Partial<Record<string, readonly RelationshipExchange[]>> = {
  'dwight>jim': [
    ['your desk is a disgrace, Halpert.', 'it’s called style, Dwight.', 'it’s called a fire hazard.', '…you made a list, didn’t you.'],
    ['I know it was you and the stapler.', 'no idea what you mean.', 'the gelatin remembers, Jim.'],
    ['one day you will respect the chain of command.', 'today’s not that day?', 'today is NEVER that day with you.'],
  ],
  'dwight>michael': [
    ['boss. your leadership today? flawless.', 'really, Dwight?', 'I wept. briefly. like a warrior.'],
    ['I have prepared a loyalty oath.', 'that won’t be necessary.', 'I already laminated it.'],
    ['if you ever need a kidney, I have two.', 'Dwight—', 'THREE. I’m acquiring a spare.'],
  ],
  'jim>pam': [
    ['so… the roof. sunset. hypothetically.', 'hypothetically?', 'bring two spoons. and yogurt lids.', '…deal.'],
    ['nice painting, Beesly.', 'it’s a photocopy, Jim.', 'then the copier has real talent.'],
    ['you’re the best part of this place.', 'the bar is underground, Halpert.', 'and yet. clearing it daily.'],
  ],
  'pam>jim': [
    ['you’re doing the face again.', 'this is just my face.', 'that’s the face, Halpert.'],
    ['if you put anything in gelatin, I’ll know.', 'Pam. I would never.', 'you’re holding gelatin.'],
  ],
  'jim>dwight': [
    ['question: which bear is best?', 'black bear.', 'fact: that was a test. you passed.', 'I ALWAYS pass.'],
    ['Dwight, your tie is in your soup.', 'it is absorbing the nutrients first.', '…of course it is.'],
  ],
  'michael>toby': [
    ['oh no. it’s Toby.', 'hi, Michael.', 'why are you the way that you are?', '…HR said to just leave.'],
    ['Toby is in the café. the café is ruined.', 'I just wanted coffee.', 'and now nobody gets coffee.'],
  ],
  'michael>dwight': [
    ['Dwight, you’re my best friend.', 'and you are mine, Michael.', 'don’t make it weird.', 'too late. I am honoured.'],
  ],
  'angela>dwight': [
    ['your beets were… adequate.', 'adequate?!', 'don’t let it go to your head.', 'it has. entirely.'],
  ],
  'stanley>michael': [
    ['…', 'Stanley? thoughts?', 'did I stutter?', 'right. meeting adjourned.'],
  ],
  'kelly>ryan': [
    ['so are we, like, a thing?', 'we’ve talked about this.', 'talking IS our thing.'],
  ],
  'andy>michael': [
    ['boss! Cornell story, real quick—', 'Andy, I was just—', 'we finish each other’s sentences!'],
  ],
  'oscar>michael': [
    ['that’s not how taxes work.', 'agree to disagree.', 'the IRS will not.'],
  ],
  'kevin>angela': [
    ['I made chili for the office.', 'absolutely not.', 'it’s the one thing I do best…', '…fine. one spoon.'],
  ],
  'creed>jim': [
    ['hey, which one are you again?', 'Jim. we’ve met. daily.', 'cool. I’m Creed.', 'I know, Creed.'],
  ],
};

/** A bespoke exchange for this ordered pair, or null when the pair has
 *  none and the generic pools should speak instead. */
export function relationshipExchange(
  from: OfficeCharacterName,
  to: OfficeCharacterName,
  seed: number
): RelationshipExchange | null {
  const pool = RELATIONSHIP_EXCHANGES[`${from}>${to}`];
  if (!pool || pool.length === 0) return null;
  return pool[((seed % pool.length) + pool.length) % pool.length];
}
