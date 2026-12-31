// Aether Tactica (에테르 택티카) — Core Battle Engine, VFX, AI, Economy, Album, Missions

const MAX_HP = 30;
const MASTER_ATK = 2;
const MAX_HAND = 7;
const MAX_MANA_CAP = 10;
const STORAGE_KEY = 'aether_tactica_lumia_v1';

let state = null;
let selectedPlayerDeck = 'pack_orc_beast';
let selectedAiDeck = 'pack_undead';
let currentBattleConfig = null;
let pendingPackCards = [];

// === Safe Storage Wrapper (iframe / sandbox safe) ===
function safeGetStorage(key) {
  try { return window.localStorage.getItem(key); } catch (_) { return null; }
}
function safeSetStorage(key, val) {
  try { window.localStorage.setItem(key, val); } catch (_) {}
}

let profile = loadProfile();

function loadProfile() {
  try {
    const raw = safeGetStorage(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (typeof p.soul !== 'number') p.soul = 2;
      if (!p.inventory) p.inventory = {};
      if (!p.equipped) p.equipped = { weapon: null, armor: null };
      if (!p.upgrades) p.upgrades = { atkLv: 0, hpLv: 0 };
      if (!p.missionStats) p.missionStats = { wins: 0, summons: 0, packs: 0, seals: 0 };
      return p;
    }
  } catch (_) {}
  const initCol = {};
  STARTER_DECKS.pack_orc_beast.cards.forEach(id => { initCol[id] = (initCol[id] || 0) + 1; });
  return {
    gold: 10000,
    soul: 2,
    collection: initCol,
    album: {},
    clearedStories: [],
    customDeck: [...STARTER_DECKS.pack_orc_beast.cards],
    inventory: {},
    equipped: { weapon: null, armor: null },
    upgrades: { atkLv: 0, hpLv: 0 },
    missionStats: { wins: 0, summons: 0, packs: 0, seals: 0 },
    seenTutorial: false
  };
}

function saveProfile() {
  safeSetStorage(STORAGE_KEY, JSON.stringify(profile));
  const gEl = document.getElementById('gold-display');
  if (gEl) gEl.textContent = `💰 ${profile.gold.toLocaleString()}`;
  const sEl = document.getElementById('soul-display');
  if (sEl) sEl.textContent = `💎 ${profile.soul}`;
  const cEl = document.getElementById('custom-deck-count');
  if (cEl) cEl.textContent = profile.customDeck.length;
}

function getMasterStats() {
  const wp = profile.equipped?.weapon ? ITEM_DB[profile.equipped.weapon] : null;
  const ar = profile.equipped?.armor ? ITEM_DB[profile.equipped.armor] : null;
  const atk = MASTER_ATK + (profile.upgrades?.atkLv || 0) + (wp ? wp.atk : 0);
  const hp = MAX_HP + ((profile.upgrades?.hpLv || 0) * 3) + (ar ? ar.hp : 0);
  return { atk, hp };
}

function vibrate(ms = 12) {
  try { if (navigator.vibrate) navigator.vibrate(ms); } catch (_) {}
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// === VFX: Floating Damage / Status Numbers & Hit Shake ===
function spawnFloatVfx(side, slotIdx, text, kind = 'dmg') {
  const gridId = side === 'ai' ? 'ai-grid' : 'player-grid';
  const grid = document.getElementById(gridId);
  if (!grid) return;
  const slotEl = grid.querySelector(`[data-slot="${slotIdx}"]`);
  if (!slotEl) return;

  if (kind === 'dmg' || kind === 'crit') {
    slotEl.classList.remove('slot-shake');
    void slotEl.offsetWidth;
    slotEl.classList.add('slot-shake');
  }
  const pop = document.createElement('div');
  pop.className = `float-vfx ${kind}`;
  pop.textContent = text;
  slotEl.appendChild(pop);
  setTimeout(() => pop.remove(), 850);
}

let toastTimer = null;
function showToast(msg, ms = 2000) {
  const el = document.getElementById('battle-toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
}

function addLog(msg, cls = 'system') {
  if (!state) return;
  state.logs.unshift({ msg, cls });
  if (state.logs.length > 60) state.logs.pop();
  const ticker = document.getElementById('battle-ticker');
  if (ticker) ticker.textContent = msg;
}

// === Battle Initialization ===
function makePlayer(name, deckCards, isAi, maxHp = MAX_HP, masterAtk = MASTER_ATK) {
  return {
    name,
    isAi,
    hp: maxHp,
    maxHp,
    mana: 2,
    maxMana: 2,
    deck: shuffle(deckCards),
    hand: [],
    graveyard: [],
    traps: [],
    slots: [null, { isMaster: true, atk: masterAtk, canAttack: true, keywords: [] }, null, null, null, null],
  };
}

function getPlayerDeckCards() {
  if (selectedPlayerDeck === 'custom') {
    if (profile.customDeck.length === 20) return profile.customDeck;
    return STARTER_DECKS.pack_orc_beast.cards;
  }
  return STARTER_DECKS[selectedPlayerDeck].cards;
}

function startFreeBattle() {
  currentBattleConfig = {
    mode: 'free',
    aiName: '아레나 도전자',
    aiDeckKey: selectedAiDeck,
    aiHp: MAX_HP,
    rewardGold: 1500,
    rewardSoul: 0,
    storyId: null
  };
  launchBattle(currentBattleConfig);
}

function startStoryBattle(stageId) {
  const st = STORY_STAGES.find(s => s.id === stageId);
  if (!st) return;
  currentBattleConfig = {
    mode: 'story',
    aiName: st.enemyName,
    aiDeckKey: st.deckKey,
    aiHp: st.hp,
    rewardGold: st.rewardGold,
    rewardSoul: st.rewardSoul || 1,
    quote: st.quote,
    storyId: st.id
  };
  launchBattle(currentBattleConfig);
}

function replayCurrentBattle() {
  if (currentBattleConfig) launchBattle(currentBattleConfig);
}

function launchBattle(cfg) {
  const mStats = getMasterStats();
  const p = makePlayer('플레이어', getPlayerDeckCards(), false, mStats.hp, mStats.atk);
  const ai = makePlayer(cfg.aiName, STARTER_DECKS[cfg.aiDeckKey].cards, true, cfg.aiHp, MASTER_ATK);
  state = {
    turn: 1,
    active: 'player',
    player: p,
    ai,
    selectedHandIdx: null,
    selectedAttackerSlot: null,
    winner: null,
    logs: [],
  };

  for (let i = 0; i < 4; i++) {
    drawCard(p, true);
    drawCard(ai, true);
  }
  const pDeckName = selectedPlayerDeck === 'custom' ? '내 커스텀 덱' : STARTER_DECKS[selectedPlayerDeck].name;
  addLog(`전투 시작! (${pDeckName} vs ${cfg.aiName})`, 'system');
  if (cfg.quote) {
    addLog(`${cfg.aiName}: "${cfg.quote}"`, 'ai');
    showToast(`💬 ${cfg.aiName}: "${cfg.quote}"`, 3000);
  }
  addLog('=== 1턴: 플레이어의 턴 ===', 'system');
  document.getElementById('ai-name-label').textContent = `🤖 ${cfg.aiName}`;
  document.getElementById('setup-screen').classList.add('hidden');
  document.getElementById('game-screen').classList.remove('hidden');
  document.getElementById('result-modal').classList.add('hidden');
  AudioEngine.setBgmMode('battle');
  AudioEngine.play('summon');
  render();
}

function drawCard(who, silent = false) {
  if (who.deck.length === 0) {
    who.hp = Math.max(0, who.hp - 2);
    if (!silent) addLog(`${who.name} 덱 고갈! 탈진 피해 2`, who.isAi ? 'ai' : 'player');
    checkWinner();
    return;
  }
  const cardId = who.deck.pop();
  if (who.hand.length >= MAX_HAND) {
    who.graveyard.push(cardId);
    if (!silent) addLog(`${who.name} 패 가득 참 → ${CARD_DB[cardId].name} 묘지 이동`, who.isAi ? 'ai' : 'player');
    return;
  }
  who.hand.push(cardId);
}

function createUnitInstance(cardId) {
  const c = CARD_DB[cardId];
  return {
    cardId,
    name: c.name,
    element: c.element,
    rarity: c.rarity,
    atk: c.atk,
    hp: c.hp,
    maxHp: c.hp,
    keywords: [...c.keywords],
    canAttack: c.keywords.includes('신속'),
    movedThisTurn: false,
    frozenTurns: 0,
  };
}

function hasFrontRow(who) {
  return Boolean(who.slots[3] || who.slots[4] || who.slots[5]);
}

function getValidAttackTargets(attackerUnit, defender) {
  const targets = [];
  const isRanged = attackerUnit.keywords.includes('원거리');
  const frontExists = hasFrontRow(defender);
  const frontGuards = [3, 4, 5].filter(i => defender.slots[i] && defender.slots[i].keywords.includes('수호'));

  if (!isRanged && frontExists) {
    if (frontGuards.length > 0) return frontGuards;
    return [3, 4, 5].filter(i => defender.slots[i] !== null);
  }
  for (let i = 0; i < 6; i++) {
    if (i === 1) {
      if (isRanged || !frontExists) targets.push(1);
    } else if (defender.slots[i]) {
      targets.push(i);
    }
  }
  return targets;
}

function summonUnit(who, opp, cardId, slotIdx) {
  const unit = createUnitInstance(cardId);
  who.slots[slotIdx] = unit;
  if (!who.isAi) {
    profile.missionStats.summons = (profile.missionStats.summons || 0) + 1;
    saveProfile();
  }
  AudioEngine.play('summon');
  addLog(`${who.name} → [${unit.name}] 소환`, who.isAi ? 'ai' : 'player');

  const trapIdx = opp.traps.findIndex(t => CARD_DB[t].trigger === 'on_summon');
  if (trapIdx !== -1) {
    const trapId = opp.traps.splice(trapIdx, 1)[0];
    const trap = CARD_DB[trapId];
    opp.graveyard.push(trapId);
    AudioEngine.play('trap');
    vibrate(25);
    addLog(`함정 발동! ${opp.name}의 [${trap.name}]!`, opp.isAi ? 'ai' : 'player');
    showToast(`🔮 함정 발동: ${trap.name}!`);
    if (trap.effect === 'trap_damage_summon') {
      unit.hp -= trap.value;
      setTimeout(() => spawnFloatVfx(who.isAi ? 'ai' : 'player', slotIdx, `-${trap.value}`, 'dmg'), 30);
      if (unit.hp <= 0) {
        who.slots[slotIdx] = null;
        who.graveyard.push(unit.cardId);
        addLog(`[${unit.name}] 함정으로 파괴!`, 'system');
      }
    } else if (trap.effect === 'trap_weaken_summon') {
      unit.atk = Math.max(0, unit.atk - trap.value);
      setTimeout(() => spawnFloatVfx(who.isAi ? 'ai' : 'player', slotIdx, `ATK-${trap.value}`, 'debuff'), 30);
    }
  }
}

function castMagic(who, opp, cardId, targetSlot = null) {
  const c = CARD_DB[cardId];
  AudioEngine.play(c.effect === 'freeze_all' || c.effect === 'icebolt_target' ? 'freeze' : 'magic');
  who.graveyard.push(cardId);
  addLog(`${who.name} 마법 [${c.name}] 발동!`, who.isAi ? 'ai' : 'player');
  if (['wolfrain_burst', 'freeze_all', 'aoe_enemy', 'revive_two'].includes(c.effect)) {
    showToast(`⚡ ${c.name} 발동!`);
  }

  const oppSide = opp.isAi ? 'ai' : 'player';
  const mySide = who.isAi ? 'ai' : 'player';

  if (c.effect === 'damage_target' || c.effect === 'icebolt_target') {
    const isFreeze = c.effect === 'icebolt_target';
    if (targetSlot === 1) {
      opp.hp = Math.max(0, opp.hp - c.value);
      setTimeout(() => spawnFloatVfx(oppSide, 1, `-${c.value}`, 'dmg'), 20);
    } else if (opp.slots[targetSlot]) {
      const u = opp.slots[targetSlot];
      u.hp -= c.value;
      if (isFreeze) { u.frozenTurns = 1; u.canAttack = false; }
      setTimeout(() => spawnFloatVfx(oppSide, targetSlot, isFreeze ? `-${c.value} ❄️` : `-${c.value}`, 'dmg'), 20);
      if (u.hp <= 0) {
        opp.slots[targetSlot] = null;
        opp.graveyard.push(u.cardId);
        addLog(`[${u.name}] 처치!`, 'system');
      }
    }
  } else if (c.effect === 'aoe_enemy' || c.effect === 'freeze_all') {
    for (let i = 0; i < 6; i++) {
      if (i === 1 || !opp.slots[i]) continue;
      opp.slots[i].hp -= c.value;
      if (c.effect === 'freeze_all') {
        opp.slots[i].frozenTurns = 1;
        opp.slots[i].canAttack = false;
      }
      const lbl = c.effect === 'freeze_all' ? (c.value ? `-${c.value} ❄️` : '❄️ 빙결') : `-${c.value}`;
      setTimeout(() => spawnFloatVfx(oppSide, i, lbl, 'dmg'), 20);
      if (opp.slots[i].hp <= 0) {
        opp.graveyard.push(opp.slots[i].cardId);
        opp.slots[i] = null;
      }
    }
  } else if (c.effect === 'draw_cards') {
    for (let k = 0; k < c.value; k++) drawCard(who);
  } else if (c.effect === 'heal_master') {
    who.hp = Math.min(who.maxHp, who.hp + c.value);
    setTimeout(() => spawnFloatVfx(mySide, 1, `+${c.value}`, 'heal'), 20);
  } else if (c.effect === 'buff_all_allies' || c.effect === 'buff_element') {
    for (let i = 0; i < 6; i++) {
      const u = who.slots[i];
      if (!u || u.isMaster) continue;
      if (c.effect === 'buff_element' && u.element !== c.targetElement) continue;
      u.atk += c.atk;
      u.hp += c.hp;
      u.maxHp += c.hp;
      setTimeout(() => spawnFloatVfx(mySide, i, `+${c.atk}/+${c.hp}`, 'buff'), 20);
    }
  } else if (c.effect === 'wolfrain_burst') {
    const wolfInHand = who.hand.filter(id => (id.startsWith('wf_') || id === 'g_wolf') && CARD_DB[id]?.type === 'creature');
    const freeSlots = [3, 4, 5, 0, 2].filter(i => who.slots[i] === null);
    let spawned = 0;
    while (freeSlots.length > 0 && spawned < 3) {
      const s = freeSlots.shift();
      const cloneId = wolfInHand.length > 0 ? wolfInHand[spawned % wolfInHand.length] : 'wf_gray';
      who.slots[s] = createUnitInstance(cloneId);
      spawned++;
    }
    for (let i = 0; i < 6; i++) {
      const u = who.slots[i];
      if (!u || u.isMaster) continue;
      u.atk += c.atk;
      u.hp += c.hp;
      u.maxHp += c.hp;
      if (!u.keywords.includes('신속')) u.keywords.push('신속');
      if (u.frozenTurns === 0) u.canAttack = true;
      setTimeout(() => spawnFloatVfx(mySide, i, `+${c.atk}/+${c.hp} ⚡`, 'buff'), 20);
    }
    addLog(`울프스레인! 늑대 ${spawned}체 전개 및 전 아군 강화!`, 'system');
  } else if (c.effect === 'revive_one' || c.effect === 'revive_two') {
    const count = c.effect === 'revive_two' ? 2 : 1;
    const dead = who.graveyard.filter(id => CARD_DB[id].type === 'creature');
    const freeSlots = [3, 4, 5, 0, 2].filter(i => who.slots[i] === null);
    let revived = 0;
    while (revived < count && dead.length > 0 && freeSlots.length > 0) {
      const rIdx = Math.floor(Math.random() * dead.length);
      const revId = dead.splice(rIdx, 1)[0];
      const gIdx = who.graveyard.indexOf(revId);
      if (gIdx !== -1) who.graveyard.splice(gIdx, 1);
      const s = freeSlots.shift();
      who.slots[s] = createUnitInstance(revId);
      setTimeout(() => spawnFloatVfx(mySide, s, '부활!', 'buff'), 20);
      revived++;
    }
  }
  checkWinner();
}

function executeAttack(attackerOwner, defenderOwner, atkSlot, defSlot) {
  const atkUnit = attackerOwner.slots[atkSlot];
  if (!atkUnit || !atkUnit.canAttack || (atkUnit.frozenTurns && atkUnit.frozenTurns > 0)) return;
  const atkName = atkUnit.isMaster ? `${attackerOwner.name}(마스터)` : atkUnit.name;
  const atkSide = attackerOwner.isAi ? 'ai' : 'player';
  const defSide = defenderOwner.isAi ? 'ai' : 'player';

  atkUnit.canAttack = false;

  const trapIdx = defenderOwner.traps.findIndex(t => CARD_DB[t].trigger === 'on_attack');
  if (trapIdx !== -1) {
    const trapId = defenderOwner.traps.splice(trapIdx, 1)[0];
    const trap = CARD_DB[trapId];
    defenderOwner.graveyard.push(trapId);
    AudioEngine.play('trap');
    vibrate(25);
    addLog(`함정 발동! ${defenderOwner.name}의 [${trap.name}]!`, defenderOwner.isAi ? 'ai' : 'player');
    showToast(`🔮 함정 발동: ${trap.name}!`);

    if (trap.effect === 'trap_freeze_attacker') {
      atkUnit.frozenTurns = 1;
      setTimeout(() => spawnFloatVfx(atkSide, atkSlot, '❄️ 빙결', 'debuff'), 20);
      return;
    } else if (trap.effect === 'trap_nullify_heal') {
      defenderOwner.hp = Math.min(defenderOwner.maxHp, defenderOwner.hp + trap.value);
      setTimeout(() => spawnFloatVfx(defSide, 1, `+${trap.value}`, 'heal'), 20);
      return;
    } else if (trap.effect === 'trap_reflect') {
      if (atkUnit.isMaster) {
        attackerOwner.hp = Math.max(0, attackerOwner.hp - trap.value);
      } else {
        atkUnit.hp -= trap.value;
        if (atkUnit.hp <= 0) {
          attackerOwner.slots[atkSlot] = null;
          attackerOwner.graveyard.push(atkUnit.cardId);
        }
      }
      setTimeout(() => spawnFloatVfx(atkSide, atkSlot, `-${trap.value} 반사`, 'dmg'), 20);
      checkWinner();
      return;
    }
  }

  AudioEngine.play('attack');
  vibrate(16);

  if (defSlot === 1) {
    defenderOwner.hp = Math.max(0, defenderOwner.hp - atkUnit.atk);
    addLog(`[${atkName}] → ${defenderOwner.name} 마스터에게 ${atkUnit.atk} 피해!`, attackerOwner.isAi ? 'ai' : 'player');
    setTimeout(() => spawnFloatVfx(defSide, 1, `-${atkUnit.atk}`, 'crit'), 20);
    if (atkUnit.keywords.includes('흡혈')) {
      attackerOwner.hp = Math.min(attackerOwner.maxHp, attackerOwner.hp + atkUnit.atk);
      setTimeout(() => spawnFloatVfx(atkSide, 1, `+${atkUnit.atk}`, 'heal'), 40);
    }
  } else {
    const defUnit = defenderOwner.slots[defSlot];
    if (!defUnit) return;
    const defPrevHp = defUnit.hp;
    const hasAdv = !atkUnit.isMaster && ELEMENT_ADV[atkUnit.element] === defUnit.element;
    const finalDmg = atkUnit.atk + (hasAdv ? 1 : 0);

    defUnit.hp -= finalDmg;
    if (atkUnit.isMaster) {
      attackerOwner.hp = Math.max(0, attackerOwner.hp - defUnit.atk);
    } else {
      atkUnit.hp -= defUnit.atk;
    }
    addLog(`[${atkName}](${finalDmg}${hasAdv ? ' 상성+1' : ''}) ⚔ [${defUnit.name}](${defUnit.atk})`, attackerOwner.isAi ? 'ai' : 'player');
    setTimeout(() => {
      spawnFloatVfx(defSide, defSlot, hasAdv ? `-${finalDmg} 상성!` : `-${finalDmg}`, hasAdv ? 'crit' : 'dmg');
      if (defUnit.atk > 0) spawnFloatVfx(atkSide, atkSlot, `-${defUnit.atk}`, 'dmg');
    }, 20);

    if (atkUnit.keywords.includes('흡혈')) {
      const healAmt = Math.min(finalDmg, defPrevHp);
      attackerOwner.hp = Math.min(attackerOwner.maxHp, attackerOwner.hp + healAmt);
    }
    if (atkUnit.keywords.includes('빙결') && defUnit.hp > 0) {
      defUnit.frozenTurns = 1;
      AudioEngine.play('freeze');
    }

    if (defUnit.hp <= 0) {
      defenderOwner.slots[defSlot] = null;
      defenderOwner.graveyard.push(defUnit.cardId);
      if (atkUnit.isMaster && !attackerOwner.isAi && CARD_DB[defUnit.cardId] && Math.random() < 0.5) {
        profile.collection[defUnit.cardId] = (profile.collection[defUnit.cardId] || 0) + 1;
        profile.missionStats.seals = (profile.missionStats.seals || 0) + 1;
        saveProfile();
        addLog(`✨ 소울 봉인 성공! [${defUnit.name}] 획득!`, 'player');
        showToast(`✨ 소울 봉인! [${defUnit.name}] 획득!`);
      }
      if (atkUnit.keywords.includes('관통') && finalDmg > defPrevHp) {
        const overflow = finalDmg - defPrevHp;
        defenderOwner.hp = Math.max(0, defenderOwner.hp - overflow);
        setTimeout(() => spawnFloatVfx(defSide, 1, `관통 -${overflow}`, 'crit'), 80);
      }
    }
    if (!atkUnit.isMaster && atkUnit.hp <= 0) {
      attackerOwner.slots[atkSlot] = null;
      attackerOwner.graveyard.push(atkUnit.cardId);
    }
  }
  checkWinner();
}

function rollItemDrop(isStory, storyId) {
  const chance = isStory ? 1.0 : 0.65;
  if (Math.random() > chance) return null;
  const stageNum = storyId ? parseInt(storyId.replace('st', ''), 10) || 1 : 2;
  const roll = Math.random();
  let tier = 'N';
  if (roll < 0.08 * stageNum) tier = 'UR';
  else if (roll < 0.22 + 0.06 * stageNum) tier = 'SR';
  else if (roll < 0.55) tier = 'R';
  const pool = Object.values(ITEM_DB).filter(it => it.tier === tier);
  const picked = pool[Math.floor(Math.random() * pool.length)];
  profile.inventory[picked.id] = (profile.inventory[picked.id] || 0) + 1;
  return picked;
}

function checkWinner() {
  if (!state || state.winner) return false;
  if (state.ai.hp <= 0) {
    state.winner = 'player';
    const reward = currentBattleConfig ? currentBattleConfig.rewardGold : 1500;
    const soulReward = currentBattleConfig ? (currentBattleConfig.rewardSoul || 0) : 0;
    profile.gold += reward;
    profile.soul += soulReward;
    profile.missionStats.wins = (profile.missionStats.wins || 0) + 1;
    const isStory = Boolean(currentBattleConfig && currentBattleConfig.storyId);
    if (isStory && !profile.clearedStories.includes(currentBattleConfig.storyId)) {
      profile.clearedStories.push(currentBattleConfig.storyId);
    }
    const dropped = rollItemDrop(isStory, currentBattleConfig?.storyId);
    saveProfile();
    AudioEngine.play('win');
    const soulText = soulReward > 0 ? ` + ${soulReward} 소울` : '';
    const dropText = dropped ? `\n🎁 장비 획득: [${dropped.name}] (${dropped.desc})` : '';
    showResult('🏆 승리!', `보상: +${reward.toLocaleString()} G${soulText}${dropText}`);
    return true;
  }
  if (state.player.hp <= 0) {
    state.winner = 'ai';
    profile.gold += 400;
    saveProfile();
    AudioEngine.play('lose');
    showResult('💀 패배...', '아군 마스터의 체력이 0이 되었습니다. (참가 보상 +400 G)');
    return true;
  }
  return false;
}

function showResult(title, desc) {
  document.getElementById('result-title').textContent = title;
  document.getElementById('result-desc').textContent = desc;
  document.getElementById('result-modal').classList.remove('hidden');
}

function startTurnFor(who) {
  who.maxMana = Math.min(MAX_MANA_CAP, who.maxMana + 1);
  who.mana = who.maxMana;
  for (let i = 0; i < 6; i++) {
    const u = who.slots[i];
    if (!u) continue;
    if (u.isMaster) { u.canAttack = true; continue; }
    u.movedThisTurn = false;
    if (u.keywords.includes('재생') && u.hp < u.maxHp) {
      u.hp = Math.min(u.maxHp, u.hp + 1);
    }
    if (u.frozenTurns > 0) {
      u.frozenTurns--;
      u.canAttack = false;
    } else {
      u.canAttack = true;
    }
  }
  drawCard(who);
}

function endPlayerTurn() {
  if (!state || state.active !== 'player' || state.winner) return;
  state.selectedHandIdx = null;
  state.selectedAttackerSlot = null;
  state.active = 'ai';
  addLog(`--- ${state.ai.name}의 턴 ---`, 'ai');
  startTurnFor(state.ai);
  render();
  if (!state.winner) setTimeout(runAiTurn, 520);
}

function runAiTurn() {
  if (!state || state.winner) return;
  const ai = state.ai;
  const pl = state.player;

  let acted = true;
  while (acted && !state.winner) {
    acted = false;
    const playableIdx = ai.hand.findIndex(id => CARD_DB[id].cost <= ai.mana);
    if (playableIdx === -1) break;
    const cardId = ai.hand[playableIdx];
    const card = CARD_DB[cardId];

    if (card.type === 'creature') {
      const freeSlot = [3, 4, 5, 0, 2].find(i => ai.slots[i] === null);
      if (freeSlot !== undefined) {
        ai.hand.splice(playableIdx, 1);
        ai.mana -= card.cost;
        summonUnit(ai, pl, cardId, freeSlot);
        acted = true;
      }
    } else if (card.type === 'trap') {
      if (ai.traps.length < 2) {
        ai.hand.splice(playableIdx, 1);
        ai.mana -= card.cost;
        ai.traps.push(cardId);
        addLog('상대가 함정 카드를 세트했습니다.', 'ai');
        acted = true;
      }
    } else if (card.type === 'magic') {
      let target = null;
      if (card.effect === 'damage_target' || card.effect === 'icebolt_target') {
        const enemyCreatures = [3, 4, 5, 0, 2].filter(i => pl.slots[i] !== null);
        target = enemyCreatures.length > 0 ? enemyCreatures[0] : 1;
      }
      ai.hand.splice(playableIdx, 1);
      ai.mana -= card.cost;
      castMagic(ai, pl, cardId, target);
      acted = true;
    }
    if (!acted) break;
  }

  if (checkWinner()) { render(); return; }

  for (let i = 0; i < 6; i++) {
    if (state.winner) break;
    const u = ai.slots[i];
    if (!u || !u.canAttack || (u.frozenTurns && u.frozenTurns > 0)) continue;
    if (u.isMaster && ai.hp <= 10) continue; // AI Master avoids suicidal attacks
    const targets = getValidAttackTargets(u, pl);
    if (targets.length === 0) continue;
    let chosen = targets.includes(1) ? 1 : targets[0];
    if (chosen !== 1) {
      targets.sort((a, b) => pl.slots[a].hp - pl.slots[b].hp);
      chosen = targets[0];
    }
    executeAttack(ai, pl, i, chosen);
  }

  if (!checkWinner()) {
    state.turn += 1;
    state.active = 'player';
    addLog(`=== ${state.turn}턴: 플레이어의 턴 ===`, 'system');
    startTurnFor(state.player);
  }
  render();
}

// === Player Battle Interactions ===
function onHandCardClick(idx) {
  if (!state || state.active !== 'player' || state.winner) return;
  vibrate(10);
  AudioEngine.play('tap');
  const cardId = state.player.hand[idx];
  const card = CARD_DB[cardId];
  showInspector(card);

  if (card.cost > state.player.mana) {
    state.selectedHandIdx = null;
    state.selectedAttackerSlot = null;
    render();
    return;
  }

  if (state.selectedHandIdx === idx) {
    if (card.type === 'trap') {
      if (state.player.traps.length >= 2) {
        showToast('함정 슬롯(최대 2장)이 가득 찼습니다.');
      } else {
        state.player.hand.splice(idx, 1);
        state.player.mana -= card.cost;
        state.player.traps.push(cardId);
        AudioEngine.play('trap');
        addLog(`함정 [${card.name}] 비공개 세트`, 'player');
      }
      state.selectedHandIdx = null;
      render();
      return;
    }
    if (card.type === 'magic' && card.effect !== 'damage_target' && card.effect !== 'icebolt_target') {
      state.player.hand.splice(idx, 1);
      state.player.mana -= card.cost;
      castMagic(state.player, state.ai, cardId, null);
      state.selectedHandIdx = null;
      render();
      return;
    }
  }

  state.selectedAttackerSlot = null;
  state.selectedHandIdx = (state.selectedHandIdx === idx) ? null : idx;
  render();
}

function onPlayerSlotClick(slotIdx) {
  if (!state || state.active !== 'player' || state.winner) return;

  if (state.selectedHandIdx !== null) {
    const cardId = state.player.hand[state.selectedHandIdx];
    const card = CARD_DB[cardId];
    if (card.type === 'creature' && slotIdx !== 1 && state.player.slots[slotIdx] === null) {
      state.player.hand.splice(state.selectedHandIdx, 1);
      state.player.mana -= card.cost;
      state.selectedHandIdx = null;
      summonUnit(state.player, state.ai, cardId, slotIdx);
      render();
      return;
    }
  }

  if (state.selectedAttackerSlot !== null && state.selectedAttackerSlot !== 1 && slotIdx !== 1) {
    const sel = state.player.slots[state.selectedAttackerSlot];
    if (sel && !sel.isMaster && !sel.movedThisTurn && slotIdx !== state.selectedAttackerSlot) {
      const dest = state.player.slots[slotIdx];
      if (!dest || (!dest.isMaster && !dest.movedThisTurn)) {
        state.player.slots[slotIdx] = sel;
        state.player.slots[state.selectedAttackerSlot] = dest || null;
        sel.movedThisTurn = true;
        if (dest) dest.movedThisTurn = true;
        AudioEngine.play('move');
        addLog(dest ? `[${sel.name}] ↔ [${dest.name}] 자리 교체!` : `[${sel.name}] 진영 이동!`, 'player');
        state.selectedAttackerSlot = null;
        render();
        return;
      }
    }
  }

  const u = state.player.slots[slotIdx];
  if (u) {
    if (!u.isMaster) showInspector(CARD_DB[u.cardId], u);
    const canSelect = u.isMaster ? u.canAttack : ((u.canAttack && u.frozenTurns === 0) || !u.movedThisTurn);
    if (canSelect) {
      AudioEngine.play('tap');
      state.selectedHandIdx = null;
      state.selectedAttackerSlot = (state.selectedAttackerSlot === slotIdx) ? null : slotIdx;
      render();
    }
  }
}

function onAiSlotClick(slotIdx) {
  if (!state || state.active !== 'player' || state.winner) return;

  if (state.selectedHandIdx !== null) {
    const cardId = state.player.hand[state.selectedHandIdx];
    const card = CARD_DB[cardId];
    if (card.type === 'magic' && (card.effect === 'damage_target' || card.effect === 'icebolt_target')) {
      if (slotIdx === 1 || state.ai.slots[slotIdx] !== null) {
        state.player.hand.splice(state.selectedHandIdx, 1);
        state.player.mana -= card.cost;
        state.selectedHandIdx = null;
        castMagic(state.player, state.ai, cardId, slotIdx);
        render();
        return;
      }
    }
  }

  if (state.selectedAttackerSlot !== null) {
    const atkUnit = state.player.slots[state.selectedAttackerSlot];
    const valid = getValidAttackTargets(atkUnit, state.ai);
    if (valid.includes(slotIdx)) {
      const atkSlot = state.selectedAttackerSlot;
      state.selectedAttackerSlot = null;
      executeAttack(state.player, state.ai, atkSlot, slotIdx);
      render();
      return;
    }
  }

  const u = state.ai.slots[slotIdx];
  if (u && !u.isMaster) showInspector(CARD_DB[u.cardId], u);
}

function showInspector(card, unit = null) {
  const el = ELEMENTS[card.element];
  const r = RARITY_INFO[card.rarity];
  const kwText = (card.keywords && card.keywords.length) ? ` [${card.keywords.join(',')}]` : '';
  const stats = card.type === 'creature'
    ? `⚔${unit ? unit.atk : card.atk} ♥${unit ? `${unit.hp}/${unit.maxHp}` : card.hp}`
    : (card.type === 'magic' ? '마법' : '함정');
  document.getElementById('inspector').innerHTML =
    `<span class="rarity-badge" style="color:${r.color};border:1px solid ${r.color};margin-right:4px;">${r.badge}</span>` +
    `<strong style="color:${el.color}">${el.icon}${card.name}</strong> (${card.cost}코·${stats}${kwText}) — ${card.desc}`;
}

function renderUnit(u, isPlayer, slotIdx) {
  if (u && u.isMaster) {
    const owner = isPlayer ? state.player : state.ai;
    const mClasses = ['unit', 'master-unit'];
    if (isPlayer && state.active === 'player' && u.canAttack) mClasses.push('can-attack');
    if (isPlayer && state.selectedAttackerSlot === slotIdx) mClasses.push('selected-attacker');
    return `
      <div class="${mClasses.join(' ')}">
        <div class="unit-top"><span class="unit-name">👑 ${owner.name}</span></div>
        <div class="unit-kw">마스터 · 소울 봉인</div>
        <div class="unit-stats">
          <span class="badge-atk">⚔ ${u.atk}</span>
          <span class="badge-hp">❤️ ${owner.hp}/${owner.maxHp}</span>
        </div>
      </div>`;
  }
  if (!u) return `<div class="slot-hint">${slotIdx < 3 ? '후열' : '전열'}</div>`;
  const el = ELEMENTS[u.element];
  const c = CARD_DB[u.cardId];
  const classes = ['unit', `rarity-${u.rarity}`];
  if (isPlayer && state.active === 'player' && u.canAttack && u.frozenTurns === 0) classes.push('can-attack');
  if (isPlayer && state.selectedAttackerSlot === slotIdx) classes.push('selected-attacker');
  if (u.frozenTurns > 0) classes.push('frozen');
  const kw = u.frozenTurns > 0 ? '❄️ 빙결' : (u.keywords.join(' ') || el.name);

  return `
    <div class="${classes.join(' ')}">
      <div class="unit-art-bg">${CardArt.renderSvg(c)}</div>
      <div class="unit-fg">
        <div class="unit-top"><span class="unit-name">${el.icon} ${u.name}</span></div>
        <div class="unit-kw">${kw}</div>
        <div class="unit-stats">
          <span class="badge-atk">⚔ ${u.atk}</span>
          <span class="badge-hp">♥ ${u.hp}</span>
        </div>
      </div>
    </div>`;
}

function render() {
  if (!state) return;
  const p = state.player;
  const ai = state.ai;

  document.getElementById('turn-label').textContent = `${state.turn}턴 · ${state.active === 'player' ? '내 턴' : 'AI 턴'}`;
  const readyAttackers = p.slots.filter(u => u && !u.isMaster && u.canAttack && u.frozenTurns === 0).length;
  const endBtn = document.getElementById('end-turn-btn');
  endBtn.disabled = state.active !== 'player' || !!state.winner;
  endBtn.textContent = (state.active === 'player' && readyAttackers > 0) ? `턴 종료 (${readyAttackers}) ▶` : '턴 종료 ▶';

  document.getElementById('ai-hp').textContent = `${ai.hp}/${ai.maxHp}`;
  document.getElementById('ai-mana').textContent = `${ai.mana}/${ai.maxMana}`;
  document.getElementById('ai-deck').textContent = `${ai.deck.length}`;
  document.getElementById('ai-hand-count').textContent = `${ai.hand.length}`;
  document.getElementById('ai-traps').innerHTML = [0, 1].map(i =>
    `<span class="trap-pip ${i < ai.traps.length ? 'active' : ''}">${i < ai.traps.length ? '🔮' : '·'}</span>`
  ).join('');

  document.getElementById('p-hp').textContent = `${p.hp}/${p.maxHp}`;
  document.getElementById('p-mana').textContent = `${p.mana}/${p.maxMana}`;
  document.getElementById('p-deck').textContent = `${p.deck.length}`;
  document.getElementById('p-grave').textContent = `${p.graveyard.length}`;
  document.getElementById('p-traps').innerHTML = [0, 1].map(i =>
    `<span class="trap-pip ${i < p.traps.length ? 'active' : ''}">${i < p.traps.length ? `🔮${CARD_DB[p.traps[i]].name.slice(0,3)}` : '함정'}</span>`
  ).join('');

  let validAttackTargets = [];
  if (state.selectedAttackerSlot !== null && p.slots[state.selectedAttackerSlot]) {
    validAttackTargets = getValidAttackTargets(p.slots[state.selectedAttackerSlot], ai);
  }
  const selectedHandCard = state.selectedHandIdx !== null ? CARD_DB[p.hand[state.selectedHandIdx]] : null;

  const aiGrid = document.getElementById('ai-grid');
  aiGrid.innerHTML = '';
  [0, 1, 2, 3, 4, 5].forEach(i => {
    const div = document.createElement('div');
    div.dataset.slot = i;
    div.className = 'slot' + (i === 1 ? ' master-slot' : '');
    const isSpellTarget = selectedHandCard && selectedHandCard.type === 'magic' && (selectedHandCard.effect === 'damage_target' || selectedHandCard.effect === 'icebolt_target') && (i === 1 || ai.slots[i] !== null);
    if (validAttackTargets.includes(i) || isSpellTarget) div.classList.add('attackable');
    div.innerHTML = renderUnit(ai.slots[i], false, i);
    div.onclick = () => onAiSlotClick(i);
    aiGrid.appendChild(div);
  });

  const pGrid = document.getElementById('player-grid');
  pGrid.innerHTML = '';
  const selUnit = state.selectedAttackerSlot !== null ? p.slots[state.selectedAttackerSlot] : null;
  [3, 4, 5, 0, 1, 2].forEach(i => {
    const div = document.createElement('div');
    div.dataset.slot = i;
    div.className = 'slot' + (i === 1 ? ' master-slot' : '');
    if (selectedHandCard && selectedHandCard.type === 'creature' && i !== 1 && p.slots[i] === null) {
      div.classList.add('targetable');
    } else if (selUnit && !selUnit.isMaster && !selUnit.movedThisTurn && i !== 1 && i !== state.selectedAttackerSlot) {
      const dest = p.slots[i];
      if (!dest || (!dest.isMaster && !dest.movedThisTurn)) div.classList.add('movable');
    }
    div.innerHTML = renderUnit(p.slots[i], true, i);
    div.onclick = () => onPlayerSlotClick(i);
    pGrid.appendChild(div);
  });

  const handEl = document.getElementById('hand-cards');
  handEl.innerHTML = '';
  p.hand.forEach((id, idx) => {
    const c = CARD_DB[id];
    const el = ELEMENTS[c.element];
    const playable = state.active === 'player' && c.cost <= p.mana;
    const cardDiv = document.createElement('div');
    cardDiv.className = `hand-card rarity-${c.rarity} ${state.selectedHandIdx === idx ? 'selected' : ''} ${!playable ? 'unplayable' : ''}`;
    const typeLabel = c.type === 'creature' ? '생물' : (c.type === 'magic' ? '마법' : '함정');
    const actionHint = (state.selectedHandIdx === idx && (c.type === 'trap' || (c.type === 'magic' && c.effect !== 'damage_target' && c.effect !== 'icebolt_target')))
      ? '<div class="tap-cast-hint">▶ 한 번 더 탭해 발동</div>' : '';

    cardDiv.innerHTML = `
      <div class="hc-top">
        <span class="hc-cost">${c.cost}</span>
        <span class="hc-type">${el.icon} ${typeLabel}</span>
      </div>
      <div class="hc-art">${CardArt.renderSvg(c)}</div>
      <div class="hc-name">${c.name}</div>
      ${actionHint || `<div class="hc-desc">${c.desc}</div>`}
      ${c.type === 'creature' ? `<div class="hc-stats"><span class="badge-atk">⚔ ${c.atk}</span><span class="badge-hp">♥ ${c.hp}</span></div>` : ''}
    `;
    cardDiv.onclick = () => onHandCardClick(idx);
    handEl.appendChild(cardDiv);
  });

  const logEl = document.getElementById('log-list');
  if (logEl) logEl.innerHTML = state.logs.map(l => `<div class="log-entry ${l.cls}">${l.msg}</div>`).join('');
}

// === Lobby & Economy Systems ===
function initSetup() {
  const customBtn = document.getElementById('use-custom-btn');
  if (customBtn) {
    customBtn.classList.toggle('primary', selectedPlayerDeck === 'custom');
    customBtn.textContent = selectedPlayerDeck === 'custom' ? '✔ 내 덱 선택됨' : '🛠 내 덱 선택';
  }
  const pGrid = document.getElementById('player-deck-grid');
  const aiSelect = document.getElementById('ai-deck-select');
  pGrid.innerHTML = '';
  aiSelect.innerHTML = '';

  Object.keys(STARTER_DECKS).forEach(key => {
    const d = STARTER_DECKS[key];
    const el = ELEMENTS[d.elementKey || 'fire'];
    const card = document.createElement('div');
    card.className = `deck-card ${key === selectedPlayerDeck ? 'selected' : ''}`;
    card.innerHTML = `
      <div class="el-icon">${el.icon}</div>
      <div class="deck-name" style="color:${el.color}">${d.name}</div>
      <div class="deck-desc">${d.desc}</div>
    `;
    card.onclick = () => {
      AudioEngine.play('tap');
      selectedPlayerDeck = key;
      initSetup();
    };
    pGrid.appendChild(card);

    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = d.name;
    if (key === selectedAiDeck) opt.selected = true;
    aiSelect.appendChild(opt);
  });
  aiSelect.onchange = (e) => { selectedAiDeck = e.target.value; };
}

function renderMissions() {
  const wrap = document.getElementById('mission-strip');
  if (!wrap) return;
  wrap.innerHTML = MISSIONS.map(m => {
    const cur = profile.missionStats[m.stat] || 0;
    const ready = cur >= m.target;
    const rewardTxt = `+${m.rewardGold.toLocaleString()}G${m.rewardSoul ? ` +${m.rewardSoul}💎` : ''}`;
    return `
      <div class="mission-chip ${ready ? 'ready' : ''}">
        <div>
          <strong>${m.title}</strong>
          <small>(${Math.min(cur, m.target)}/${m.target}) · ${rewardTxt}</small>
        </div>
        ${ready ? `<button class="primary mini-btn" onclick="claimMission('${m.id}')">수령</button>` : '<span class="mini-tag">진행중</span>'}
      </div>`;
  }).join('');
}

function claimMission(missionId) {
  const m = MISSIONS.find(x => x.id === missionId);
  if (!m) return;
  if ((profile.missionStats[m.stat] || 0) < m.target) return;
  profile.missionStats[m.stat] -= m.target;
  profile.gold += m.rewardGold;
  profile.soul += m.rewardSoul;
  AudioEngine.play('rare');
  saveProfile();
  showToast(`🎉 미션 완료! +${m.rewardGold.toLocaleString()}G${m.rewardSoul ? ` +${m.rewardSoul}💎` : ''}`);
  renderAllLobby();
}

function renderStory() {
  const grid = document.getElementById('story-grid');
  grid.innerHTML = '';
  STORY_STAGES.forEach(st => {
    const cleared = profile.clearedStories.includes(st.id);
    const div = document.createElement('div');
    div.className = `info-card ${cleared ? 'cleared' : ''}`;
    div.innerHTML = `
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <strong style="color:#fbbf24;">${st.title}</strong>
          ${cleared ? '<span style="color:#4ade80;font-size:0.74rem;font-weight:700;">✔ 클리어</span>' : ''}
        </div>
        <div style="font-size:0.78rem;color:#cbd5e1;margin-bottom:4px;">보스: ${st.enemyName} (HP ${st.hp})</div>
        <div style="font-size:0.74rem;color:var(--muted);">${st.desc}</div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span style="color:#fde68a;font-weight:700;font-size:0.78rem;">${st.rewardGold.toLocaleString()}G + ${st.rewardSoul}💎</span>
        <button class="primary" onclick="startStoryBattle('${st.id}')">도전</button>
      </div>
    `;
    grid.appendChild(div);
  });
}

function exchangeCurrency(dir) {
  if (dir === 'gold_to_soul') {
    if (profile.gold < SOUL_EXCHANGE_RATE) return;
    profile.gold -= SOUL_EXCHANGE_RATE;
    profile.soul += 1;
  } else if (dir === 'soul_to_gold') {
    if (profile.soul < 1) return;
    profile.soul -= 1;
    profile.gold += SOUL_EXCHANGE_RATE;
  }
  AudioEngine.play('magic');
  saveProfile();
  renderShop();
}

function renderShop() {
  const grid = document.getElementById('shop-grid');
  grid.innerHTML = '';
  Object.entries(SHOP_PACKS).forEach(([key, pack]) => {
    const isSoul = pack.currency === 'soul';
    const canAfford = isSoul ? profile.soul >= pack.cost : profile.gold >= pack.cost;
    const priceLabel = isSoul ? `💎 ${pack.cost} 소울` : `💰 ${pack.cost.toLocaleString()} G`;
    const btnLabel = pack.count === 1 ? '개봉 (1장)' : '구매 (5장)';
    const div = document.createElement('div');
    div.className = 'info-card';
    if (isSoul) div.style.borderColor = '#a855f7';
    div.innerHTML = `
      <div>
        <strong style="color:${isSoul ? '#e9d5ff' : '#38bdf8'};font-size:0.94rem;">🎁 ${pack.name}</strong>
        <p style="font-size:0.76rem;color:var(--muted);margin:5px 0 0;">${pack.desc}</p>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span style="color:${isSoul ? '#e9d5ff' : '#fde68a'};font-weight:800;font-size:0.84rem;">${priceLabel}</span>
        <button class="primary" ${!canAfford ? 'disabled' : ''} onclick="buyPack('${key}')">${btnLabel}</button>
      </div>
    `;
    grid.appendChild(div);
  });
}

function buyPack(packKey) {
  const pack = SHOP_PACKS[packKey];
  if (!pack) return;
  if (pack.currency === 'soul') {
    if (profile.soul < pack.cost) return;
    profile.soul -= pack.cost;
  } else {
    if (profile.gold < pack.cost) return;
    profile.gold -= pack.cost;
  }
  profile.missionStats.packs = (profile.missionStats.packs || 0) + 1;

  const nPool = pack.pool.filter(id => CARD_DB[id].rarity === 'N');
  const rPool = pack.pool.filter(id => CARD_DB[id].rarity === 'R');
  const srPool = pack.pool.filter(id => CARD_DB[id].rarity === 'SR');
  const drawCount = pack.count || 5;

  pendingPackCards = [];
  for (let i = 0; i < drawCount; i++) {
    let chosenPool = nPool;
    if (pack.guaranteed === 'SR') chosenPool = srPool;
    else if (pack.guaranteed === 'R') chosenPool = (Math.random() < 0.25 && srPool.length) ? srPool : rPool;
    else {
      const roll = Math.random();
      if (roll < 0.14 && srPool.length) chosenPool = srPool;
      else if (roll < 0.45 && rPool.length) chosenPool = rPool;
    }
    if (chosenPool.length === 0) chosenPool = pack.pool;
    const cardId = chosenPool[Math.floor(Math.random() * chosenPool.length)];
    pendingPackCards.push({ id: cardId, flipped: false });
    profile.collection[cardId] = (profile.collection[cardId] || 0) + 1;
  }
  AudioEngine.play('magic');
  saveProfile();
  renderPackReveal();
  renderAllLobby();
}

function flipPackCard(idx) {
  const item = pendingPackCards[idx];
  if (!item || item.flipped) return;
  item.flipped = true;
  const c = CARD_DB[item.id];
  AudioEngine.play(c.rarity === 'SR' || c.rarity === 'UR' ? 'rare' : 'flip');
  vibrate(c.rarity === 'SR' ? 25 : 10);
  renderPackReveal();
}

function flipAllPackCards() {
  let hasRare = false;
  pendingPackCards.forEach(item => {
    item.flipped = true;
    if (CARD_DB[item.id].rarity === 'SR' || CARD_DB[item.id].rarity === 'UR') hasRare = true;
  });
  AudioEngine.play(hasRare ? 'rare' : 'flip');
  renderPackReveal();
}

function renderPackReveal() {
  const area = document.getElementById('pack-open-area');
  const res = document.getElementById('pack-results');
  if (!pendingPackCards.length) { area.classList.add('hidden'); return; }
  area.classList.remove('hidden');
  res.innerHTML = pendingPackCards.map((item, idx) => {
    const c = CARD_DB[item.id];
    const r = RARITY_INFO[c.rarity];
    const el = ELEMENTS[c.element];
    if (!item.flipped) {
      return `
        <div class="pack-card-back rarity-${c.rarity}" onclick="flipPackCard(${idx})">
          <div class="back-emblem">✦</div>
          <small>탭하여 공개</small>
        </div>`;
    }
    return `
      <div class="hand-card rarity-${c.rarity} revealed" style="min-width:128px;border-color:${r.color};">
        <div class="hc-top">
          <span class="hc-cost">${c.cost}</span>
          <span class="rarity-badge" style="color:${r.color};border:1px solid ${r.color};">${r.badge}</span>
        </div>
        <div class="hc-art">${CardArt.renderSvg(c)}</div>
        <div class="hc-name">${el.icon} ${c.name}</div>
        <div class="hc-desc">${c.desc}</div>
      </div>`;
  }).join('');
}

function getAlbumStats() {
  const groups = { N: [], R: [], SR: [], UR: [] };
  Object.values(CARD_DB).forEach(c => groups[c.rarity].push(c));
  const regCount = (r) => groups[r].filter(c => profile.album[c.id]).length;
  const allLowerDone = ['N', 'R', 'SR'].every(r => regCount(r) === groups[r].length);
  return { groups, regCount, allLowerDone };
}

function registerCardToAlbum(cardId) {
  if ((profile.collection[cardId] || 0) < 1 || profile.album[cardId]) return;
  profile.album[cardId] = true;
  AudioEngine.play('summon');
  saveProfile();
  renderAlbum();
}

function registerAllToAlbum() {
  let added = 0;
  Object.keys(CARD_DB).forEach(id => {
    if ((profile.collection[id] || 0) >= 1 && !profile.album[id] && CARD_DB[id].rarity !== 'UR') {
      profile.album[id] = true;
      added++;
    }
  });
  if (added > 0) {
    AudioEngine.play('summon');
    showToast(`📥 ${added}종의 카드를 앨범에 등록했습니다!`);
  }
  saveProfile();
  renderAlbum();
}

function summonUltimate() {
  const { groups, allLowerDone } = getAlbumStats();
  if (!allLowerDone) return;
  const urList = groups.UR;
  const unownedUr = urList.filter(c => !profile.collection[c.id]);
  const pool = unownedUr.length > 0 ? unownedUr : urList;
  const picked = pool[Math.floor(Math.random() * pool.length)];
  profile.collection[picked.id] = (profile.collection[picked.id] || 0) + 1;
  profile.album[picked.id] = true;
  ['N', 'R', 'SR'].forEach(r => groups[r].forEach(c => { delete profile.album[c.id]; }));
  AudioEngine.play('rare');
  saveProfile();
  showToast(`🌟 울티메이트 소환! [${picked.name}] 획득!`, 3500);
  renderAllLobby();
}

function renderAlbum() {
  const { groups, regCount, allLowerDone } = getAlbumStats();
  document.getElementById('summon-ur-btn').disabled = !allLowerDone;

  const progEl = document.getElementById('album-progress');
  progEl.innerHTML = ['N', 'R', 'SR', 'UR'].map(r => {
    const cur = regCount(r);
    const tot = groups[r].length;
    const pct = tot ? Math.round((cur / tot) * 100) : 0;
    const info = RARITY_INFO[r];
    return `
      <div class="prog-box">
        <div style="display:flex;justify-content:space-between;font-size:0.78rem;font-weight:700;">
          <span style="color:${info.color}">${info.name} (${info.badge})</span>
          <span>${cur} / ${tot}</span>
        </div>
        <div class="prog-bar"><div class="prog-fill" style="width:${pct}%;background:${info.color};"></div></div>
      </div>`;
  }).join('');

  const fRarity = document.getElementById('album-filter-rarity')?.value || 'ALL';
  const fElement = document.getElementById('album-filter-element')?.value || 'ALL';
  const grid = document.getElementById('album-grid');
  grid.innerHTML = '';
  Object.values(CARD_DB).forEach(c => {
    if (fRarity !== 'ALL' && c.rarity !== fRarity) return;
    if (fElement !== 'ALL' && c.element !== fElement) return;
    const owned = profile.collection[c.id] || 0;
    const reg = !!profile.album[c.id];
    const r = RARITY_INFO[c.rarity];
    const el = ELEMENTS[c.element];
    const div = document.createElement('div');
    div.className = `col-card rarity-${c.rarity} ${owned === 0 ? 'locked' : ''} ${reg ? 'registered' : ''}`;
    div.innerHTML = `
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <span class="rarity-badge" style="color:${r.color};border:1px solid ${r.color};">${r.badge}</span>
          <span style="font-size:0.7rem;color:#94a3b8;">보유 ${owned}</span>
        </div>
        <div class="col-art">${CardArt.renderSvg(c)}</div>
        <div style="font-weight:700;margin-bottom:2px;">${el.icon} ${c.name}</div>
        <div style="font-size:0.68rem;color:var(--muted);">${c.type === 'creature' ? `⚔${c.atk} ♥${c.hp}` : c.type.toUpperCase()} · ${c.cost}코</div>
      </div>
      ${reg
        ? '<div style="color:#fbbf24;font-weight:700;font-size:0.72rem;">★ 앨범 등록됨</div>'
        : (owned > 0 && c.rarity !== 'UR'
          ? `<button style="padding:4px 8px;font-size:0.72rem;" onclick="registerCardToAlbum('${c.id}')">앨범 등록</button>`
          : `<div style="color:#64748b;font-size:0.7rem;">${c.rarity === 'UR' ? 'UR 소환 전용' : '미보유'}</div>`)}
    `;
    grid.appendChild(div);
  });
}

function disenchantAllDuplicates() {
  const dustValues = { N: 200, R: 500, SR: 1200, UR: 3000 };
  let totalGold = 0;
  let totalCards = 0;
  Object.keys(profile.collection).forEach(id => {
    const owned = profile.collection[id] || 0;
    const c = CARD_DB[id];
    if (owned > 3 && c) {
      const excess = owned - 3;
      profile.collection[id] = 3;
      totalCards += excess;
      totalGold += excess * (dustValues[c.rarity] || 200);
    }
  });
  if (totalCards === 0) {
    showToast('분해할 4장 이상 초과 카드가 없습니다.');
    return;
  }
  profile.gold += totalGold;
  AudioEngine.play('magic');
  saveProfile();
  showToast(`♻ 중복 ${totalCards}장 분해 → +${totalGold.toLocaleString()} G!`);
  renderAllLobby();
}

function upgradeMasterStat(kind) {
  const lv = kind === 'atk' ? (profile.upgrades.atkLv || 0) : (profile.upgrades.hpLv || 0);
  const cost = (kind === 'atk' ? 1200 : 1000) * (1 + lv);
  if (profile.gold < cost) return;
  profile.gold -= cost;
  if (kind === 'atk') profile.upgrades.atkLv = lv + 1;
  else profile.upgrades.hpLv = lv + 1;
  AudioEngine.play('summon');
  saveProfile();
  renderEquip();
}

function equipItem(itemId) {
  const item = ITEM_DB[itemId];
  if (!item || !(profile.inventory[itemId] > 0)) return;
  profile.equipped[item.slot] = (profile.equipped[item.slot] === itemId) ? null : itemId;
  AudioEngine.play('summon');
  saveProfile();
  renderEquip();
}

function sellItem(itemId) {
  const item = ITEM_DB[itemId];
  if (!item || !(profile.inventory[itemId] > 0)) return;
  profile.inventory[itemId] -= 1;
  if (profile.inventory[itemId] <= 0 && profile.equipped[item.slot] === itemId) {
    profile.equipped[item.slot] = null;
  }
  profile.gold += item.sell;
  AudioEngine.play('magic');
  saveProfile();
  renderEquip();
}

function renderEquip() {
  const mStats = getMasterStats();
  const atkLv = profile.upgrades.atkLv || 0;
  const hpLv = profile.upgrades.hpLv || 0;
  const atkCost = 1200 * (1 + atkLv);
  const hpCost = 1000 * (1 + hpLv);
  const wpName = profile.equipped.weapon ? ITEM_DB[profile.equipped.weapon].name : '없음';
  const arName = profile.equipped.armor ? ITEM_DB[profile.equipped.armor].name : '없음';

  const panel = document.getElementById('master-upgrade-panel');
  if (panel) {
    panel.innerHTML = `
      <div class="prog-box">
        <div style="font-weight:700;color:#fbbf24;margin-bottom:3px;font-size:0.82rem;">👑 마스터 능력치</div>
        <div style="font-size:0.82rem;">⚔ <strong>${mStats.atk}</strong> · ❤️ <strong>${mStats.hp}</strong></div>
        <div style="font-size:0.7rem;color:var(--muted);margin-top:2px;">무기: ${wpName} / 방어구: ${arName}</div>
      </div>
      <div class="prog-box" style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
        <div><div style="font-weight:700;font-size:0.8rem;">⚔ 공격 훈련 Lv.${atkLv}</div><div style="font-size:0.7rem;color:var(--muted);">ATK +1</div></div>
        <button class="primary mini-btn" ${profile.gold < atkCost ? 'disabled' : ''} onclick="upgradeMasterStat('atk')">${atkCost.toLocaleString()}G</button>
      </div>
      <div class="prog-box" style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
        <div><div style="font-weight:700;font-size:0.8rem;">❤️ 체력 훈련 Lv.${hpLv}</div><div style="font-size:0.7rem;color:var(--muted);">HP +3</div></div>
        <button class="primary mini-btn" ${profile.gold < hpCost ? 'disabled' : ''} onclick="upgradeMasterStat('hp')">${hpCost.toLocaleString()}G</button>
      </div>
    `;
  }

  const grid = document.getElementById('inventory-grid');
  if (!grid) return;
  grid.innerHTML = '';
  Object.values(ITEM_DB).forEach(it => {
    const qty = profile.inventory[it.id] || 0;
    const isEquipped = profile.equipped[it.slot] === it.id;
    const r = RARITY_INFO[it.tier];
    const div = document.createElement('div');
    div.className = `col-card ${qty === 0 ? 'locked' : ''} ${isEquipped ? 'registered' : ''}`;
    div.innerHTML = `
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <span class="rarity-badge" style="color:${r.color};border:1px solid ${r.color};">${r.badge}</span>
          <span style="font-size:0.7rem;color:#94a3b8;">보유 ${qty}</span>
        </div>
        <div style="font-weight:700;margin-bottom:2px;">${it.slot === 'weapon' ? '🗡' : '🛡'} ${it.name}</div>
        <div style="font-size:0.7rem;color:var(--muted);">${it.desc}</div>
      </div>
      ${qty > 0
        ? `<div style="display:flex;gap:4px;">
             <button style="flex:1;padding:4px 6px;font-size:0.72rem;" onclick="equipItem('${it.id}')">${isEquipped ? '해제' : '장착'}</button>
             <button style="padding:4px 6px;font-size:0.72rem;" onclick="sellItem('${it.id}')">+${it.sell}G</button>
           </div>`
        : '<div style="font-size:0.7rem;color:#64748b;">전투 파밍</div>'}
    `;
    grid.appendChild(div);
  });
}

function addCardToCustomDeck(cardId) {
  const owned = profile.collection[cardId] || 0;
  const inDeck = profile.customDeck.filter(id => id === cardId).length;
  if (profile.customDeck.length >= 20 || inDeck >= Math.min(3, owned)) return;
  profile.customDeck.push(cardId);
  AudioEngine.play('tap');
  saveProfile();
  renderDeckBuilder();
}

function removeCardFromCustomDeck(cardId) {
  const idx = profile.customDeck.indexOf(cardId);
  if (idx !== -1) profile.customDeck.splice(idx, 1);
  saveProfile();
  renderDeckBuilder();
}

function clearCustomDeck() { profile.customDeck = []; saveProfile(); renderDeckBuilder(); }

function autoFillCustomDeck() {
  profile.customDeck = [];
  const ownedIds = Object.keys(profile.collection).filter(id => profile.collection[id] > 0 && CARD_DB[id]);
  const order = { UR: 0, SR: 1, R: 2, N: 3 };
  ownedIds.sort((a, b) => order[CARD_DB[a].rarity] - order[CARD_DB[b].rarity]);
  for (const id of ownedIds) {
    const cap = Math.min(3, profile.collection[id]);
    for (let k = 0; k < cap && profile.customDeck.length < 20; k++) profile.customDeck.push(id);
  }
  AudioEngine.play('summon');
  saveProfile();
  renderDeckBuilder();
}

function renderDeckBuilder() {
  const prev = document.getElementById('custom-deck-preview');
  const counts = {};
  profile.customDeck.forEach(id => { counts[id] = (counts[id] || 0) + 1; });
  prev.innerHTML = profile.customDeck.length === 0
    ? '<span style="color:#64748b;">보유 카드를 클릭해 20장 덱을 채워보세요.</span>'
    : Object.entries(counts).map(([id, cnt]) =>
        `<button style="margin:2px;padding:3px 7px;font-size:0.72rem;" onclick="removeCardFromCustomDeck('${id}')">${CARD_DB[id].name} ×${cnt} ✕</button>`
      ).join('') + `<div style="margin-top:6px;color:#fbbf24;font-weight:700;">총 ${profile.customDeck.length} / 20장</div>`;

  const grid = document.getElementById('deckbuilder-grid');
  grid.innerHTML = '';
  Object.keys(profile.collection).forEach(id => {
    const owned = profile.collection[id];
    const c = CARD_DB[id];
    if (!owned || !c) return;
    const inDeck = counts[id] || 0;
    const r = RARITY_INFO[c.rarity];
    const el = ELEMENTS[c.element];
    const div = document.createElement('div');
    div.className = `col-card rarity-${c.rarity}`;
    div.innerHTML = `
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <span class="rarity-badge" style="color:${r.color};border:1px solid ${r.color};">${r.badge}</span>
          <span style="font-size:0.7rem;color:#94a3b8;">${inDeck}/${owned}</span>
        </div>
        <div class="col-art">${CardArt.renderSvg(c)}</div>
        <div style="font-weight:700;margin-bottom:2px;">${el.icon} ${c.name}</div>
        <div style="font-size:0.68rem;color:var(--muted);">${c.cost}코 · ${c.type === 'creature' ? `⚔${c.atk} ♥${c.hp}` : c.type}</div>
      </div>
      <button style="padding:4px 8px;font-size:0.72rem;" ${(profile.customDeck.length >= 20 || inDeck >= Math.min(3, owned)) ? 'disabled' : ''} onclick="addCardToCustomDeck('${id}')">+ 추가</button>
    `;
    grid.appendChild(div);
  });
}

function selectCustomDeck() {
  if (profile.customDeck.length !== 20) {
    showToast(`내 덱이 ${profile.customDeck.length}/20장입니다. '덱' 탭에서 20장을 채워주세요!`);
    return;
  }
  selectedPlayerDeck = 'custom';
  AudioEngine.play('tap');
  initSetup();
}

function switchLobbyTab(tabName) {
  AudioEngine.play('tap');
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tabName));
  document.querySelectorAll('.lobby-tab').forEach(el => el.classList.add('hidden'));
  document.getElementById(`tab-${tabName}`).classList.remove('hidden');
  renderAllLobby();
}

function backToSetup() {
  document.getElementById('game-screen').classList.add('hidden');
  document.getElementById('result-modal').classList.add('hidden');
  document.getElementById('setup-screen').classList.remove('hidden');
  AudioEngine.setBgmMode('lobby');
  renderAllLobby();
}

function toggleLogModal() {
  const m = document.getElementById('log-modal');
  if (m) m.classList.toggle('hidden');
}

function toggleTutorialModal(forceShow = null) {
  const m = document.getElementById('tutorial-modal');
  if (!m) return;
  if (forceShow === true) m.classList.remove('hidden');
  else if (forceShow === false) {
    m.classList.add('hidden');
    profile.seenTutorial = true;
    saveProfile();
  } else {
    m.classList.toggle('hidden');
  }
}

function toggleBgmBtn() {
  const on = AudioEngine.toggleBgm();
  document.getElementById('bgm-btn').textContent = on ? '🎶' : '🎵';
}

function toggleSfxBtn() {
  const on = AudioEngine.toggleSfx();
  document.getElementById('sfx-btn').textContent = on ? '🔊' : '🔇';
}

function renderAllLobby() {
  saveProfile();
  initSetup();
  renderMissions();
  renderStory();
  renderShop();
  renderAlbum();
  renderEquip();
  renderDeckBuilder();
}

window.addEventListener('keydown', (e) => {
  if (!state || state.winner) return;
  const gameScreen = document.getElementById('game-screen');
  if (gameScreen.classList.contains('hidden')) return;
  if (e.code === 'Escape') {
    state.selectedHandIdx = null;
    state.selectedAttackerSlot = null;
    render();
  } else if (e.code === 'Space' && state.active === 'player') {
    e.preventDefault();
    endPlayerTurn();
  }
});

window.addEventListener('DOMContentLoaded', () => {
  renderAllLobby();
  if (!profile.seenTutorial) toggleTutorialModal(true);
});
