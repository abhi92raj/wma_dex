'use strict';

// Kraken Village theme (2026-11-29, Muse): the 'kraken' season turns the
// floor into a harbour village — the god's seat is the Town Hall and every
// builder seat is a house for that builder's skill. This test pins the map:
// every seat the theme can claim has exactly one house, the Town Hall is
// the orchestrator's, and the season word is wired through config, the
// sanitiser and the CSS axis.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const village = loadTs('src/renderer/src/scene/office/krakenVillage.ts');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

function seatNames(source, key) {
  const m = new RegExp(`${key}: \\[([\\s\\S]*?)\\]`).exec(source);
  assert.ok(m, `${key} found in themeRegistry`);
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
}

test('every seat in the theme has a house, and the Town Hall is the god seat', () => {
  const registry = read('src/renderer/src/scene/office/themeRegistry.ts');
  const seats = seatNames(registry, 'primarySeatNames');
  assert.ok(seats.length >= 10, 'seat list read');
  for (const seat of seats) {
    const house = village.houseForSeat(seat);
    assert.ok(house, `seat ${seat} has a house`);
    assert.equal(house.seat, seat);
    assert.ok(house.name.length > 0 && house.blurb.length > 0, `${seat} house is named and described`);
    assert.match(house.roof, /^#[0-9A-Fa-f]{6}$/, `${seat} roof is a colour`);
  }
  assert.equal(village.TOWN_HALL.seat, 'desk-ceo');
  assert.equal(village.TOWN_HALL.skill, 'orchestrator');
  assert.equal(village.houseForSeat('desk-ceo').name, 'Town Hall');
});

test('houses are distinct and skills line up with their seats', () => {
  const names = village.VILLAGE.map((h) => h.name);
  assert.equal(new Set(names).size, names.length, 'no two houses share a name');
  for (const house of village.HOUSES) {
    assert.equal(house.seat, `desk-${house.skill}`, `${house.name} sits at its skill's seat`);
    assert.equal(village.houseForSkill(house.skill).name, house.name);
  }
  assert.equal(village.houseForSkill('builder').seat, 'pc-1');
  assert.equal(village.houseForSeat('pc-4').name, "Builder's Cottage 4");
  assert.equal(village.houseForSeat('no-such-seat'), null);
  assert.equal(village.houseForSkill('no-such-skill'), null);
  assert.ok(village.TAVERN.name.includes('Kraken'), 'the café is the Kraken’s Rest');
});

test("the 'kraken' season word is wired through the axis, config and CSS", () => {
  const season = read('src/renderer/src/design/season.ts');
  assert.match(season, /'kraken'/);
  assert.match(season, /SEASONS[^;]*'kraken'/);
  const update = read('src/main/configUpdate.ts');
  assert.match(update, /seasonalTheme === 'kraken'/, 'config sanitiser accepts kraken');
  const css = read('src/renderer/src/design/season.css');
  assert.match(css, /data-cth-season='kraken'/, 'season.css dresses the kraken season');
  const layer = read('src/renderer/src/components/KrakenLayer.tsx');
  assert.match(layer, /season !== 'kraken'/, 'the window layer renders for kraken only');
});

test('every theme is reachable from Settings, General', () => {
  const modal = read('src/renderer/src/components/SettingsModal.tsx');
  for (const word of ["'none'", "'halloween'", "'kraken'"]) {
    assert.ok(modal.includes(`pickSeason(${word})`), `Settings offers ${word}`);
  }
  assert.match(modal, /seasonalTheme: next/, 'the pick stages seasonalTheme for Save');
  assert.match(modal, /Kraken Village/, 'the Kraken theme is named for people, not just code');
});
