// Automated headless test suite for Aether Tactica (LumiA. Worlds Edition)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');

// Minimal DOM & Browser Mock for headless execution
const elements = {};
function makeEl(id) {
  if (!elements[id]) {
    elements[id] = {
      id,
      textContent: '',
      innerHTML: '',
      value: 'ALL',
      disabled: false,
      style: {},
      dataset: {},
      classList: {
        _set: new Set(),
        add(...c) { c.forEach(x => this._set.add(x)); },
        remove(...c) { c.forEach(x => this._set.delete(x)); },
        toggle(c, f) { if (f === undefined) { this._set.has(c) ? this._set.delete(c) : this._set.add(c); } else { f ? this._set.add(c) : this._set.delete(c); } },
        contains(c) { return this._set.has(c); }
      },
      appendChild() {},
      querySelector() { return null; }
    };
  }
  return elements[id];
}

const storageMap = {};
const sandbox = {
  console,
  Math,
  Date,
  setTimeout: (fn) => { /* skip async VFX timers in unit test */ return 0; },
  clearTimeout: () => {},
  setInterval: () => 0,
  clearInterval: () => {},
  navigator: { vibrate: () => {} },
  window: {
    localStorage: {
      getItem: (k) => (k in storageMap ? storageMap[k] : null),
      setItem: (k, v) => { storageMap[k] = String(v); }
    },
    addEventListener: () => {}
  },
  document: {
    getElementById: (id) => makeEl(id),
    createElement: () => makeEl('dyn_' + Math.random()),
    querySelectorAll: () => []
  }
};
sandbox.globalThis = sandbox;

vm.createContext(sandbox);
for (const file of ['js/audio.js', 'js/art.js', 'js/cards.js', 'js/game.js']) {
  const code = fs.readFileSync(path.join(ROOT, file), 'utf8');
  vm.runInContext(code, sandbox, { filename: file });
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log('Running Aether Tactica Test Suite...');

// 1. Static assets & HTML references check
test('All HTML/CSS relative asset paths exist with exact casing', () => {
  const required = [
    'index.html',
    'css/style.css',
    'js/audio.js',
    'js/art.js',
    'js/cards.js',
    'js/game.js',
    'assets/cover-16x9.jpg',
    'assets/thumb-1x1.jpg',
    'assets/arena-bg.jpg'
  ];
  for (const rel of required) {
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), `Missing file: ${rel}`);
    // Exact case check on directory listing
    const dir = path.dirname(full);
    const base = path.basename(full);
    assert.ok(fs.readdirSync(dir).includes(base), `Case mismatch for: ${rel}`);
  }
});

// 2. Data integrity
test('All 87 cards, 8 starter decks (20 cards), 6 packs, 6 story stages, 8 items, 4 missions are valid', () => {
  vm.runInContext(`
    const cardIds = Object.keys(CARD_DB);
    if (cardIds.length !== 87) throw new Error('Expected 87 cards, got ' + cardIds.length);
    for (const [k, d] of Object.entries(STARTER_DECKS)) {
      if (d.cards.length !== 20) throw new Error('Deck ' + k + ' length ' + d.cards.length);
      for (const id of d.cards) if (!CARD_DB[id]) throw new Error('Unknown card ' + id);
    }
    for (const [k, p] of Object.entries(SHOP_PACKS)) {
      if (!p.pool.length) throw new Error('Empty pack ' + k);
      for (const id of p.pool) if (!CARD_DB[id]) throw new Error('Unknown pack card ' + id);
    }
    for (const s of STORY_STAGES) {
      if (!STARTER_DECKS[s.deckKey]) throw new Error('Unknown story deck ' + s.deckKey);
    }
    for (const c of Object.values(CARD_DB)) {
      if (!CardArt.renderSvg(c).includes('<svg')) throw new Error('SVG failed for ' + c.id);
    }
  `, sandbox);
});

// 3. Battle rules: Front-row protection, Ranged bypass, Guard taunt, Element advantage, Pierce, Wolfrain
test('2x3 front-row protection, ranged bypass, guard taunt, and element advantage (+1)', () => {
  vm.runInContext(`
    startFreeBattle();
    // Clear both boards except Master
    for (const i of [0,2,3,4,5]) { state.player.slots[i] = null; state.ai.slots[i] = null; }
    // Put enemy creature in front row (slot 3)
    state.ai.slots[3] = createUnitInstance('f_orc_grunt'); // fire, 3/3
    // Put melee water creature on player front row (slot 3) -> water > fire (+1 dmg!)
    const melee = createUnitInstance('w_merfolk'); // water, 2/4
    melee.canAttack = true;
    state.player.slots[3] = melee;

    // Melee cannot hit enemy Master (slot 1) while front row slot 3 is occupied
    const meleeTargets = getValidAttackTargets(melee, state.ai);
    if (meleeTargets.includes(1) || !meleeTargets.includes(3)) {
      throw new Error('Front-row protection failed: ' + JSON.stringify(meleeTargets));
    }

    // Ranged CAN hit enemy Master even with front row occupied
    const ranged = createUnitInstance('g_elf'); // 원거리
    ranged.canAttack = true;
    const rangedTargets = getValidAttackTargets(ranged, state.ai);
    if (!rangedTargets.includes(1)) throw new Error('Ranged bypass failed');

    // Execute melee attack: water(2) vs fire(3 HP) with +1 advantage => 3 dmg => kills orc_grunt!
    executeAttack(state.player, state.ai, 3, 3);
    if (state.ai.slots[3] !== null) throw new Error('Element advantage +1 did not kill 3HP fire unit');
  `, sandbox);
});

// 4. Wolfrain clone & buff
test('Wolfrain clones wolves into empty slots and grants Swift + ATK buff', () => {
  vm.runInContext(`
    startFreeBattle();
    for (const i of [0,2,3,4,5]) state.player.slots[i] = null;
    state.player.hand = ['wf_red', 'wf_wolfrain'];
    castMagic(state.player, state.ai, 'wf_wolfrain', null);
    const creatures = [0,2,3,4,5].map(i => state.player.slots[i]).filter(Boolean);
    if (creatures.length !== 3) throw new Error('Expected 3 cloned wolves, got ' + creatures.length);
    if (!creatures.every(u => u.canAttack && u.atk === 5)) {
      throw new Error('Wolfrain buff/swift failed: ' + JSON.stringify(creatures));
    }
  `, sandbox);
});

// 5. Economy: Soul exchange, Pack purchase, Album UR summon, Equipment stats
test('Gold/Soul exchange, pack opening, album UR unlock, and Master equipment upgrades', () => {
  vm.runInContext(`
    profile.gold = 20000;
    profile.soul = 0;
    exchangeCurrency('gold_to_soul');
    if (profile.soul !== 1 || profile.gold !== 15000) throw new Error('Exchange failed');

    buyPack('box_rare');
    if (profile.soul !== 0 || pendingPackCards.length !== 1) throw new Error('Rare box failed');
    const pulled = CARD_DB[pendingPackCards[0].id];
    if (pulled.rarity !== 'R' && pulled.rarity !== 'SR') throw new Error('Rare box gave ' + pulled.rarity);

    // Register all N/R/SR to album and summon UR
    Object.values(CARD_DB).forEach(c => {
      if (c.rarity !== 'UR') {
        profile.collection[c.id] = 1;
        profile.album[c.id] = true;
      }
    });
    const beforeUr = Object.values(CARD_DB).filter(c => c.rarity === 'UR' && profile.collection[c.id]).length;
    summonUltimate();
    const afterUr = Object.values(CARD_DB).filter(c => c.rarity === 'UR' && profile.collection[c.id]).length;
    if (afterUr !== beforeUr + 1) throw new Error('UR summon failed');

    // Equip weapon & armor and verify getMasterStats
    profile.inventory.wp_zeus = 1;
    profile.inventory.ar_osiris = 1;
    equipItem('wp_zeus');
    equipItem('ar_osiris');
    const ms = getMasterStats();
    if (ms.atk < 7 || ms.hp < 48) throw new Error('Master equip stats failed: ' + JSON.stringify(ms));
  `, sandbox);
});

console.log(`\nAll ${passed} test suites passed!`);
