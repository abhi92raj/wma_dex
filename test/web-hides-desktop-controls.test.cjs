// Step 5: in the browser, desktop-only controls are hidden (their handlers still answer {ok:false}).
// isWebHost() keys off client.ts's platformKind:'web', which the Electron preload never sets.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = (p) => fs.readFileSync(path.resolve(__dirname, '..', 'src/renderer/src', p), 'utf8');

test('isWebHost reads platformKind web, set only by the browser bridge', () => {
  assert.match(src('api/hostKind.ts'), /platformKind === 'web'/);
  assert.match(src('api/client.ts'), /platformKind: 'web'/);
  assert.doesNotMatch(
    fs.readFileSync(path.resolve(__dirname, '..', 'src/preload/cthApi.ts'), 'utf8'),
    /platformKind/,
    'the Electron contract must not claim to be web'
  );
});

test('desktop-only controls are guarded by isWebHost', () => {
  const app = src('App.tsx');
  assert.match(app, /!isWebHost\(\) && <WindowMenuButton \/>/);
  assert.match(app, /isWebHost\(\) \? \[\] : \[<UpdateToast/);
  const settings = src('components/SettingsModal.tsx');
  assert.match(settings, /!isWebHost\(\) && <GraphicsSetting \/>/);
  assert.match(settings, /!isWebHost\(\) && \(\s*<>\s*<UpdatesSection \/>/);
  assert.match(src('components/OnboardingWizard.tsx'), /!isWebHost\(\) && \(\s*<ToggleRow\s+icon="play"/);
});
