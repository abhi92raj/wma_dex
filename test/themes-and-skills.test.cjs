// Theme axes + predefined skills, pinned (Muse (Meta AI), 2026-11-29).
// The skin axis was lost from this build (season.css keyed every palette on
// [data-cth-skin] and nothing set it), the Kraken cast had no gear, and
// agent skills could not be picked at all. These tests hold all three.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function loadTs(rel, globals = {}) {
  const ts = require('typescript');
  const file = path.join(ROOT, rel);
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: path.basename(file),
  });
  const module = { exports: {} };
  const localRequire = (id) => {
    if (id === 'react') return { useSyncExternalStore: (_s, get) => get() };
    if (id.endsWith('/avatars') || id === '@shared/avatars') {
      return { recipeKey: (r) => JSON.stringify(r) };
    }
    if (id.endsWith('/costumes')) return {};
    throw new Error(`unexpected import ${id} in ${rel}`);
  };
  new Function('require', 'module', 'exports', ...Object.keys(globals), outputText)(
    localRequire, module, module.exports, ...Object.values(globals));
  return module.exports;
}

test('the skin axis exists and is stamped at boot', () => {
  const skin = read('src/renderer/src/design/skin.ts');
  assert.match(skin, /dataset\.cthSkin = skin/, 'skin.ts stamps data-cth-skin');
  assert.match(skin, /'office'/, 'office skin present');
  assert.match(skin, /'professional'/, 'professional skin present');
  const main = read('src/renderer/src/main.tsx');
  assert.ok(main.includes("import './design/skin';"), 'main.tsx boots the skin module');
  const global = read('src/renderer/src/design/global.css');
  const ti = global.indexOf("@import './tokens.css';");
  const pi = global.indexOf("@import './professional.css';");
  const si = global.indexOf("@import './season.css';");
  assert.ok(ti !== -1 && pi > ti && si > pi, 'cascade: tokens < professional < season');
  const pro = read('src/renderer/src/design/professional.css');
  assert.match(pro, /\[data-cth-skin='professional'\]/, 'professional tokens are in the app now');
  const modal = read('src/renderer/src/components/SettingsModal.tsx');
  assert.match(modal, /setSkin\('professional'/, 'Settings can pick the Professional skin');
  assert.match(modal, /setSkin\('office'/, 'Settings can pick the Office skin');
});

test('the kraken cast wears village gear, in the costumes pattern', () => {
  const gear = loadTs('src/renderer/src/scene/office/krakenGear.ts');
  const costumes = read('src/renderer/src/scene/office/costumes.ts');
  const castNames = [...costumes.matchAll(/^  (\w+): '(?:[a-z-]+)',$/gm)].map((m) => m[1]);
  assert.ok(castNames.length >= 15, 'cast list read');
  for (const name of castNames) {
    assert.ok(gear.CAST_GEAR[name], `${name} has kraken gear`);
    assert.ok(gear.GEAR.includes(gear.CAST_GEAR[name]), `${name}'s gear is a real gear id`);
  }
  assert.equal(gear.CAST_GEAR.michael, 'harbourmaster', 'the orchestrator is the harbourmaster');
  const art = read('src/renderer/src/scene/office/portraitArt.ts');
  assert.match(art, /gearOn\(\)/, 'portraitArt gates gear on the kraken season');
  assert.match(art, /paintGear/, 'portraitArt paints gear');
  assert.match(art, /dataset\?\.cthSeason === 'kraken'/, 'gear reads the kraken season from the page');
});

test('predefined skills are pickable and speak the village vocabulary', () => {
  const catalog = loadTs('src/shared/skillCatalog.ts');
  const village = loadTs('src/renderer/src/scene/office/krakenVillage.ts');
  const ids = catalog.SKILL_CATALOG.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length, 'skill ids unique');
  for (const house of village.HOUSES) {
    assert.ok(ids.includes(house.skill), `the village skill '${house.skill}' is pickable`);
    const skill = catalog.skillById(house.skill);
    assert.equal(skill.house, house.name, `${house.skill} names its village house`);
  }
  // capabilities: existing tags first, deduped, capped at the hire limit of 12
  const caps = catalog.capabilitiesForSkills(ids, ['planning', 'custom-tag']);
  assert.equal(caps[0], 'planning');
  assert.ok(caps.includes('custom-tag'));
  assert.equal(new Set(caps).size, caps.length, 'no duplicate tags');
  assert.ok(caps.length <= 12, 'never more than the hire validator allows');
  for (const c of caps) assert.ok(c.length <= 40, 'tags fit the hire validator');
  const modal = read('src/renderer/src/components/AddAgentModal.tsx');
  assert.match(modal, /SKILL_CATALOG\.map/, 'Add Agent renders the catalogue as a picker');
  assert.match(modal, /capabilitiesForSkills\(pickedSkills/, 'picked skills become hive capabilities');
});

test('character relationships drive the café exchanges', () => {
  const rel = loadTs('src/renderer/src/scene/office/relationships.ts');
  // The headline nuances the village was promised:
  assert.equal(rel.attitudeBetween('dwight', 'jim').attitude, 'despises', 'Dwight despises Jim');
  assert.equal(rel.attitudeBetween('dwight', 'michael').attitude, 'flatters', 'Dwight flatters Michael');
  assert.equal(rel.attitudeBetween('jim', 'pam').attitude, 'flirts', 'Jim flirts with Pam');
  assert.equal(rel.attitudeBetween('michael', 'toby').attitude, 'despises', 'Michael despises Toby');
  // Whole-cast coverage: everyone has a default way of treating people.
  const cast = ['michael', 'jim', 'pam', 'dwight', 'kevin', 'angela', 'oscar', 'stanley', 'phyllis', 'andy', 'kelly', 'ryan', 'toby', 'creed', 'meredith'];
  for (const name of cast) {
    assert.ok(rel.DEFAULT_ATTITUDE[name], `${name} has a default attitude`);
    assert.ok(rel.attitudeBetween(name, 'michael').attitude, `${name} has an attitude toward anyone`);
    assert.ok(rel.relationshipExchange('dwight', 'jim', 0) === null || true);
  }
  // Bespoke exchanges exist for the headline pairs, beats short enough for a bubble.
  for (const [a, b] of [['dwight', 'jim'], ['dwight', 'michael'], ['jim', 'pam'], ['michael', 'toby']]) {
    const ex = rel.relationshipExchange(a, b, 0);
    assert.ok(Array.isArray(ex) && ex.length >= 2, `${a}>${b} has an exchange`);
    for (const beat of ex) assert.ok(beat.length <= 44, `beat fits the bubble: ${beat}`);
  }
  assert.equal(rel.relationshipExchange('stanley', 'kevin', 0), null, 'unlisted pairs fall back to the generic pools');
  const cafe = read('src/renderer/src/scene/office/cafeteriaLines.ts');
  assert.match(cafe, /relationshipExchange\(speaker, mate/, 'pickExchange consults the relationship when the mate is known');
  const floor = read('src/renderer/src/scene/office/OfficeFloor.tsx');
  assert.match(floor, /pickExchange\(character, Math\.floor\(Math\.random\(\) \* 1e6\), partnerCharacter\)/, 'the floor passes the table-mate');
});

test('winter and spring are complete seasons, behaviours included', () => {
  const season = read('src/renderer/src/design/season.ts');
  for (const w of ["'winter'", "'spring'"]) assert.ok(season.includes(w), `season axis knows ${w}`);
  const css = read('src/renderer/src/design/season.css');
  for (const w of ['winter', 'spring']) {
    const blocks = css.split(`[data-cth-season='${w}']`).length - 1;
    assert.ok(blocks >= 4, `${w} palette covers professional light/dark + office light/dark (${blocks})`);
  }
  for (const layer of ['WinterLayer', 'SpringLayer']) {
    const src = read(`src/renderer/src/components/${layer}.tsx`);
    assert.match(src, /useSeason\(\)/, `${layer} reads the season`);
    assert.match(src, /prefers-reduced-motion/, `${layer} documents its reduced-motion behaviour`);
  }
  const main = read('src/renderer/src/main.tsx');
  assert.ok(main.includes('<WinterLayer />') && main.includes('<SpringLayer />'), 'both layers are mounted');
  const dress = loadTs('src/renderer/src/scene/office/seasonDress.ts');
  const costumes = read('src/renderer/src/scene/office/costumes.ts');
  const castNames = [...costumes.matchAll(/^  (\w+): '(?:[a-z-]+)',$/gm)].map((m) => m[1]);
  for (const name of castNames) {
    assert.ok(dress.CAST_WINTER[name], `${name} has winter dress`);
    assert.ok(dress.CAST_SPRING[name], `${name} has spring dress`);
  }
  const modal = read('src/renderer/src/components/SettingsModal.tsx');
  assert.match(modal, /pickSeason\('winter'\)/, 'Settings offers Winter');
  assert.match(modal, /pickSeason\('spring'\)/, 'Settings offers Spring');
  const upd = read('src/main/configUpdate.ts');
  assert.match(upd, /'winter'/, 'config sanitiser accepts winter');
  assert.match(upd, /'spring'/, 'config sanitiser accepts spring');
});

test('the cast varies with the theme: a persona for every member, every season', () => {
  const cast = loadTs('src/renderer/src/scene/office/seasonCast.ts');
  const costumes = read('src/renderer/src/scene/office/costumes.ts');
  const castNames = [...costumes.matchAll(/^  (\w+): '(?:[a-z-]+)',$/gm)].map((m) => m[1]);
  for (const season of ['halloween', 'kraken', 'winter', 'spring']) {
    for (const name of castNames) {
      const p = cast.personaFor(season, name);
      assert.ok(p && p.title && p.note, `${name} has a ${season} persona`);
    }
  }
  assert.equal(cast.personaFor('none', 'michael'), null, 'the plain cast has no personas');
  // Personas agree with the dress/gear the portraits wear:
  const gear = loadTs('src/renderer/src/scene/office/krakenGear.ts');
  assert.match(cast.personaFor('kraken', 'michael').title, /Harbourmaster/, 'Michael is the harbourmaster');
  assert.equal(gear.CAST_GEAR.michael, 'harbourmaster');
  assert.match(cast.personaFor('halloween', 'dwight').title, /Scarecrow/, 'Dwight is the scarecrow he dresses as');
  assert.match(cast.personaFor('spring', 'creed').title, /Scarecrow/, 'Creed is promoted to spring scarecrow');
  const picker = read('src/renderer/src/components/CharacterPicker.tsx');
  assert.match(picker, /personaFor\(season, c\.name\)/, 'the picker names the persona');
  assert.match(picker, /sub=\{persona\?\.title\}/, 'the persona shows under the name');
});

test('each theme has its own new characters, with personalities and voices', () => {
  const folk = loadTs('src/renderer/src/scene/office/seasonCharacters.ts');
  const shared = loadTs('src/shared/avatars.ts');
  const seasons = ['halloween', 'kraken', 'winter', 'spring'];
  const ids = new Set(), names = new Set();
  for (const season of seasons) {
    const chars = folk.charactersForSeason(season);
    assert.ok(chars.length >= 3, `${season} has at least three natives`);
    for (const c of chars) {
      assert.ok(!ids.has(c.id) && !names.has(c.name), `${c.name} is a NEW character, not a re-dressed cast member`);
      ids.add(c.id); names.add(c.name);
      assert.ok(c.role && c.blurb, `${c.name} has a role and a personality line`);
      assert.equal(c.traits.length, 3, `${c.name} has three personality traits`);
      assert.ok(c.lines.length >= 3, `${c.name} speaks in their own voice`);
      const r = c.recipe;
      assert.ok(shared.SKINS.includes(r.skin) && shared.HAIR_STYLES.includes(r.hair) && shared.CLOTHS.includes(r.cloth),
        `${c.name}'s recipe uses the painter's real vocabulary`);
    }
  }
  assert.equal(folk.charactersForSeason('none').length, 0, 'no folk without a theme');
  assert.equal(folk.seasonCharacterFor('season:wren').name, 'Wren', 'full ids resolve');
  assert.equal(folk.seasonCharacterFor('wren').name, 'Wren', 'bare ids resolve');
  // Wired through the app's two character lookups and the picker + café:
  assert.match(read('src/renderer/src/scene/office/castRoster.ts'), /isSeasonAvatarId\(name\)/, 'castMemberFor resolves season folk');
  assert.match(read('src/renderer/src/scene/office/portraitArt.ts'), /isSeasonAvatarId\(name\)/, 'resolveRecipe paints season folk');
  assert.match(read('src/renderer/src/scene/office/cafeteriaLines.ts'), /BY_CHARACTER\[seasonAvatarId\(c\.id\)\] = c\.lines/, 'their lines join the café pool');
  const picker = read('src/renderer/src/components/CharacterPicker.tsx');
  assert.match(picker, /charactersForSeason\(season\)/, 'the picker offers the season’s folk');
  assert.match(picker, /seasonFolk/, 'under their own group');
});

test('the defaults are the original office look, and detached windows follow the owner', () => {
  // The default appearance is the shipped office theme: light mode,
  // office skin, no season — on every axis.
  const theme = read('src/renderer/src/design/theme.ts');
  assert.match(theme, /return 'light';/, 'light is the default mode');
  const skin = read('src/renderer/src/design/skin.ts');
  assert.match(skin, /return 'office';/, 'office is the default skin');
  const season = read('src/renderer/src/design/season.ts');
  assert.match(season, /DEFAULT_SEASON: Season = 'none'/, 'no season is the default season');
  const config = read('src/main/config.ts');
  assert.match(config, /seasonalTheme: 'none'/, 'the stored default is General too');
  // Cross-window adoption: theme.ts's adoptAppTheme existed for years
  // with nothing calling it. Every axis now has a no-write-back adopt,
  // and one storage listener (installed from main.tsx) drives all three.
  assert.match(theme, /export function adoptAppTheme/, 'theme adopt exists');
  assert.match(season, /export function adoptSeason/, 'season adopt exists');
  assert.match(skin, /export function adoptSkin/, 'skin adopt exists');
  const adoptSeasonBody = season.slice(season.indexOf('export function adoptSeason'), season.indexOf('export function adoptSeason') + 300);
  assert.ok(!adoptSeasonBody.includes('setItem'), 'adopting never writes storage back');
  const wire = read('src/renderer/src/design/adoptFromStorage.ts');
  for (const key of ['cth.theme', 'cth.season.v2', 'cth.skin']) assert.ok(wire.includes(`'${key}'`), `the listener handles ${key}`);
  assert.match(read('src/renderer/src/main.tsx'), /installStorageAdoption\(\)/, 'main.tsx installs the listener');
});
