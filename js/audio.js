// Aether Tactica — Self-Contained Procedural Web Audio Engine (Zero External Dependencies)
// Supports Lobby & Battle looping chiptune-fantasy BGM + rich layered SFX

const AudioEngine = (() => {
  let ctx = null;
  let sfxEnabled = true;
  let bgmEnabled = false;
  let bgmMode = 'lobby'; // 'lobby' | 'battle'
  let bgmTimer = null;
  let stepIdx = 0;

  function ensureCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTone(freq, dur, type = 'triangle', vol = 0.08, delay = 0, slideTo = null) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  // Pentatonic / Minor fantasy progressions (Hz)
  const LOBBY_MELODY = [293.66, 349.23, 440.0, 523.25, 440.0, 392.0, 349.23, 329.63,
                        293.66, 349.23, 440.0, 587.33, 523.25, 440.0, 392.0, 349.23];
  const LOBBY_BASS   = [146.83, 146.83, 116.54, 116.54, 130.81, 130.81, 110.0, 110.0];

  const BATTLE_MELODY = [329.63, 392.0, 493.88, 392.0, 440.0, 523.25, 493.88, 392.0,
                         329.63, 392.0, 587.33, 523.25, 493.88, 440.0, 392.0, 329.63];
  const BATTLE_BASS   = [164.81, 164.81, 130.81, 146.83, 164.81, 164.81, 123.47, 146.83];

  function tickBgm() {
    if (!bgmEnabled) return;
    const isBattle = bgmMode === 'battle';
    const mel = isBattle ? BATTLE_MELODY : LOBBY_MELODY;
    const bas = isBattle ? BATTLE_BASS : LOBBY_BASS;
    const note = mel[stepIdx % mel.length];
    const bass = bas[Math.floor(stepIdx / 2) % bas.length];

    playTone(note, isBattle ? 0.16 : 0.28, isBattle ? 'square' : 'triangle', isBattle ? 0.032 : 0.042, 0);
    if (stepIdx % 2 === 0) {
      playTone(bass, isBattle ? 0.24 : 0.42, 'sine', 0.05, 0);
    }
    stepIdx = (stepIdx + 1) % mel.length;
  }

  function startBgmLoop() {
    stopBgmLoop();
    if (!bgmEnabled) return;
    const tempoMs = bgmMode === 'battle' ? 195 : 310;
    tickBgm();
    bgmTimer = setInterval(tickBgm, tempoMs);
  }

  function stopBgmLoop() {
    if (bgmTimer) {
      clearInterval(bgmTimer);
      bgmTimer = null;
    }
  }

  function setBgmMode(mode) {
    if (bgmMode === mode) return;
    bgmMode = mode;
    stepIdx = 0;
    if (bgmEnabled) startBgmLoop();
  }

  function toggleBgm() {
    bgmEnabled = !bgmEnabled;
    if (bgmEnabled) {
      ensureCtx();
      startBgmLoop();
    } else {
      stopBgmLoop();
    }
    return bgmEnabled;
  }

  function toggleSfx() {
    sfxEnabled = !sfxEnabled;
    return sfxEnabled;
  }

  function play(type) {
    if (!sfxEnabled) return;
    try {
      if (type === 'tap') {
        playTone(620, 0.05, 'sine', 0.05, 0, 760);
      } else if (type === 'summon') {
        playTone(280, 0.14, 'triangle', 0.11, 0, 520);
        playTone(420, 0.16, 'sine', 0.08, 0.05, 680);
      } else if (type === 'move') {
        playTone(360, 0.09, 'triangle', 0.07, 0, 480);
      } else if (type === 'attack') {
        playTone(210, 0.13, 'sawtooth', 0.13, 0, 72);
        playTone(120, 0.11, 'square', 0.08, 0.03, 55);
      } else if (type === 'magic') {
        playTone(480, 0.14, 'sine', 0.09, 0, 880);
        playTone(720, 0.18, 'triangle', 0.08, 0.07, 1120);
      } else if (type === 'freeze') {
        playTone(980, 0.12, 'sine', 0.08, 0, 1420);
        playTone(1320, 0.16, 'triangle', 0.06, 0.06, 860);
      } else if (type === 'trap') {
        playTone(460, 0.09, 'square', 0.09, 0, 260);
        playTone(310, 0.16, 'sawtooth', 0.09, 0.08, 170);
      } else if (type === 'flip') {
        playTone(520, 0.08, 'triangle', 0.08, 0, 780);
      } else if (type === 'rare') {
        playTone(523.25, 0.14, 'triangle', 0.1, 0);
        playTone(659.25, 0.14, 'triangle', 0.1, 0.09);
        playTone(783.99, 0.18, 'triangle', 0.11, 0.18);
        playTone(1046.5, 0.28, 'sine', 0.12, 0.27);
      } else if (type === 'win') {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => playTone(f, 0.22, 'triangle', 0.11, i * 0.11));
      } else if (type === 'lose') {
        [349.23, 311.13, 277.18, 220.0].forEach((f, i) => playTone(f, 0.24, 'sawtooth', 0.07, i * 0.13));
      }
    } catch (_) {}
  }

  return {
    play,
    toggleBgm,
    toggleSfx,
    setBgmMode,
    isBgmOn: () => bgmEnabled,
    isSfxOn: () => sfxEnabled
  };
})();
