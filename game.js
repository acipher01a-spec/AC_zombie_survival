'use strict';
/* =========================================================================
   AC ZOMBIE SURVIVAL - game.js
   Complete top-down pixel art zombie survival shooter.
   No external assets. Pure Canvas2D + DOM UI.
   ========================================================================= */

/* ------------------------------------------------------------------ */
/* CANVAS SETUP                                                        */
/* ------------------------------------------------------------------ */
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const menuCanvas = document.getElementById('menuBgCanvas');
const mctx = menuCanvas.getContext('2d');

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  menuCanvas.width = window.innerWidth;
  menuCanvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();
ctx.imageSmoothingEnabled = false;
mctx.imageSmoothingEnabled = false;

/* ------------------------------------------------------------------ */
/* UTILITIES                                                           */
/* ------------------------------------------------------------------ */
const TAU = Math.PI * 2;
function rand(a, b) { return a + Math.random() * (b - a); }
function randInt(a, b) { return Math.floor(rand(a, b + 1)); }
function choice(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function dist2(x1, y1, x2, y2) { const dx = x2 - x1, dy = y2 - y1; return dx * dx + dy * dy; }
function dist(x1, y1, x2, y2) { return Math.sqrt(dist2(x1, y1, x2, y2)); }
function lerp(a, b, t) { return a + (b - a) * t; }
function snap(v, g) { return Math.round(v / g) * g; }
function angleTo(x1, y1, x2, y2) { return Math.atan2(y2 - y1, x2 - x1); }
function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec));
  const m = Math.floor(sec / 60), s = sec % 60;
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

/* ------------------------------------------------------------------ */
/* AUDIO ENGINE (procedural, no external sound files)                  */
/* ------------------------------------------------------------------ */
const AudioEngine = (function () {
  let ctx = null, master = null, sfxGain = null, musicGain = null, ambientGain = null, noiseBuf = null;
  let musicTimer = null, currentMusicMode = null, unlocked = false;
  let ambientTimer = null, ambientTimer2 = null, currentAmbientMode = null;

  function ensureCtx() {
    if (ctx || unlocked === 'failed') return;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = 0.6; master.connect(ctx.destination);
      sfxGain = ctx.createGain(); sfxGain.gain.value = 1; sfxGain.connect(master);
      musicGain = ctx.createGain(); musicGain.gain.value = 0.35; musicGain.connect(master);
      ambientGain = ctx.createGain(); ambientGain.gain.value = 0.5; ambientGain.connect(master);
      noiseBuf = makeNoiseBuffer(1.0);
    } catch (e) { unlocked = 'failed'; ctx = null; }
  }
  function makeNoiseBuffer(sec) {
    const size = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(1, size, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < size; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }
  function unlock() {
    ensureCtx();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume();
    unlocked = true;
  }
  function setVolume(v01) { if (master) master.gain.value = clamp(v01, 0, 1); }

  function tone(freq, dur, type, gainVal, slideTo, dest) {
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(Math.max(1, freq), t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, gainVal), t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(dest || sfxGain);
    osc.start(t0); osc.stop(t0 + dur + 0.03);
  }
  function noiseBurst(dur, gainVal, filterFreq, filterType, dest) {
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    let node = src;
    if (filterFreq) {
      const f = ctx.createBiquadFilter();
      f.type = filterType || 'bandpass';
      f.frequency.value = filterFreq;
      node.connect(f); node = f;
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainVal, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    node.connect(g); g.connect(dest || sfxGain);
    src.start(t0); src.stop(t0 + dur + 0.03);
  }

  function shoot(weaponId) {
    if (!ctx) return;
    const w = WEAPONS[weaponId];
    const name = w ? w.name : '';
    switch (name) {
      case 'SHOTGUN': noiseBurst(0.18, 0.5, 900, 'lowpass'); tone(140, 0.12, 'square', 0.22); break;
      case 'SNIPER RIFLE': noiseBurst(0.25, 0.45, 2600); tone(90, 0.3, 'sawtooth', 0.28, 40); break;
      case 'ROCKET LAUNCHER': noiseBurst(0.3, 0.55, 500, 'lowpass'); tone(70, 0.35, 'square', 0.28); break;
      case 'RAILGUN': tone(2000, 0.15, 'sawtooth', 0.28, 200); noiseBurst(0.15, 0.3, 3500); break;
      case 'MINIGUN': noiseBurst(0.05, 0.2, 2200); break;
      case 'LASER GUN': tone(1600, 0.06, 'square', 0.14, 800); break;
      case 'LASER CANNON': tone(2200, 0.09, 'sawtooth', 0.24, 300); noiseBurst(0.1, 0.2, 4000); break;
      case 'PLASMA RIFLE': tone(500, 0.1, 'sawtooth', 0.2, 150); noiseBurst(0.08, 0.15, 1200); break;
      case 'DESERT EAGLE': noiseBurst(0.12, 0.4, 1100, 'lowpass'); tone(160, 0.15, 'square', 0.24); break;
      case 'COMBAT SHOTGUN': noiseBurst(0.2, 0.52, 850, 'lowpass'); tone(130, 0.13, 'square', 0.22); break;
      case 'FLAMETHROWER': noiseBurst(0.06, 0.25, 550, 'lowpass'); tone(85, 0.05, 'sawtooth', 0.1); break;
      case 'PULSE CANNON': tone(1800, 0.12, 'sawtooth', 0.26, 250); noiseBurst(0.12, 0.25, 3000); break;
      default: noiseBurst(0.07, 0.26, 1800); tone(180, 0.05, 'square', 0.14); break;
    }
  }
  function reloadClick() { tone(320, 0.05, 'square', 0.12); setTimeout(() => tone(420, 0.05, 'square', 0.12), 90); }
  function hit() { noiseBurst(0.05, 0.16, 700, 'lowpass'); }
  function zombieDeath() { noiseBurst(0.18, 0.28, 500, 'lowpass'); tone(160, 0.2, 'sawtooth', 0.18, 40); }
  function playerHurt() { tone(140, 0.15, 'sawtooth', 0.24, 60); }
  function explosion(big) { noiseBurst(big ? 0.5 : 0.3, big ? 0.55 : 0.38, 300, 'lowpass'); tone(big ? 60 : 80, big ? 0.4 : 0.25, 'square', 0.28, 20); }
  function levelUp() { [0, 4, 7, 12].forEach((semi, i) => setTimeout(() => tone(220 * Math.pow(2, semi / 12), 0.18, 'triangle', 0.18), i * 90)); }
  function waveStart() { tone(300, 0.2, 'triangle', 0.16, 600); }
  function bossWarn() { tone(500, 0.35, 'sawtooth', 0.2, 250); }
  function bossDefeat() { [0, 7, 12, 16].forEach((semi, i) => setTimeout(() => tone(220 * Math.pow(2, semi / 12), 0.25, 'triangle', 0.2), i * 110)); }
  function victory() { [0, 4, 7, 12, 16].forEach((semi, i) => setTimeout(() => tone(260 * Math.pow(2, semi / 12), 0.3, 'triangle', 0.2), i * 130)); }
  function gameOver() { [0, -3, -7].forEach((semi, i) => setTimeout(() => tone(220 * Math.pow(2, semi / 12), 0.4, 'sawtooth', 0.18), i * 180)); }
  function click() { tone(700, 0.04, 'square', 0.1); }

  function stopMusic() { if (musicTimer) { clearInterval(musicTimer); musicTimer = null; } currentMusicMode = null; }
  function startMenuMusic() {
    if (currentMusicMode === 'menu') return;
    stopMusic();
    currentMusicMode = 'menu';
    const notes = [220, 246.94, 196, 174.61];
    let i = 0;
    musicTimer = setInterval(() => {
      if (!ctx) return;
      const t0 = ctx.currentTime;
      const osc = ctx.createOscillator(); osc.type = 'sine';
      osc.frequency.setValueAtTime(notes[i % notes.length], t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.11, t0 + 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.8);
      osc.connect(g); g.connect(musicGain);
      osc.start(t0); osc.stop(t0 + 1.9);
      i++;
    }, 2000);
  }
  function startBattleMusic() {
    if (currentMusicMode === 'battle') return;
    stopMusic();
    currentMusicMode = 'battle';
    const bassNotes = [55, 55, 73.42, 61.74];
    let step = 0;
    musicTimer = setInterval(() => {
      if (!ctx) return;
      const t0 = ctx.currentTime;
      noiseBurst(0.08, 0.2, 120, 'lowpass');
      const osc = ctx.createOscillator(); osc.type = 'triangle';
      osc.frequency.setValueAtTime(bassNotes[step % bassNotes.length], t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.16, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
      osc.connect(g); g.connect(musicGain);
      osc.start(t0); osc.stop(t0 + 0.4);
      if (step % 2 === 1) noiseBurst(0.03, 0.07, 6000, 'highpass');
      step++;
    }, 380);
  }
  /* Boss fight music: faster tempo, more dissonant, driving stabs on top
     of the bassline - clearly distinct from the normal battle groove. */
  function startBossMusic() {
    if (currentMusicMode === 'boss') return;
    stopMusic();
    currentMusicMode = 'boss';
    const bassNotes = [49, 49, 46.25, 51.91, 43.65, 49];
    let step = 0;
    musicTimer = setInterval(() => {
      if (!ctx) return;
      const t0 = ctx.currentTime;
      noiseBurst(0.06, 0.24, 140, 'lowpass');
      const osc = ctx.createOscillator(); osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(bassNotes[step % bassNotes.length], t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.2, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
      osc.connect(g); g.connect(musicGain);
      osc.start(t0); osc.stop(t0 + 0.25);
      if (step % 3 === 0) {
        const stab = ctx.createOscillator(); stab.type = 'square';
        stab.frequency.setValueAtTime(bassNotes[step % bassNotes.length] * 4, t0);
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.09, t0);
        sg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
        stab.connect(sg); sg.connect(musicGain);
        stab.start(t0); stab.stop(t0 + 0.13);
      }
      if (step % 4 === 3) noiseBurst(0.04, 0.1, 5000, 'highpass');
      step++;
    }, 230);
  }

  /* ---------------------------------------------------------------- */
  /* AMBIENT BIOME LOOPS - independent from music, plays continuously  */
  /* during gameplay so each map/arena has its own sonic character.    */
  /* ---------------------------------------------------------------- */
  function stopAmbient() {
    if (ambientTimer) { clearInterval(ambientTimer); ambientTimer = null; }
    if (ambientTimer2) { clearInterval(ambientTimer2); ambientTimer2 = null; }
    currentAmbientMode = null;
  }
  function startAmbient(biomeId) {
    if (currentAmbientMode === biomeId) return;
    stopAmbient();
    currentAmbientMode = biomeId;
    if (!ctx) return;
    switch (biomeId) {
      case 'beach':
        // soft rolling surf noise
        ambientTimer = setInterval(() => { noiseBurst(2.4, 0.09, 500, 'lowpass', ambientGain); }, 2600);
        ambientTimer2 = setInterval(() => { if (Math.random() < 0.4) tone(rand(1200, 1800), 0.15, 'sine', 0.02, null, ambientGain); }, 4000);
        break;
      case 'city':
        // distant hum + occasional alarm blip / metal creak
        ambientTimer = setInterval(() => { tone(70, 3, 'sawtooth', 0.03, 68, ambientGain); }, 3200);
        ambientTimer2 = setInterval(() => { if (Math.random() < 0.3) { tone(880, 0.12, 'square', 0.05, 660, ambientGain); } }, 5000);
        break;
      case 'forest':
        // wind swells + occasional creak / distant crow-like chirp
        ambientTimer = setInterval(() => { noiseBurst(2.8, 0.06, 350, 'bandpass', ambientGain); }, 3400);
        ambientTimer2 = setInterval(() => { if (Math.random() < 0.35) tone(rand(400, 700), 0.25, 'triangle', 0.03, rand(250, 400), ambientGain); }, 4600);
        break;
      case 'space':
        // low drone + sparse electronic beeps
        ambientTimer = setInterval(() => { tone(46, 4, 'sine', 0.045, 44, ambientGain); }, 4200);
        ambientTimer2 = setInterval(() => { if (Math.random() < 0.4) tone(rand(900, 1500), 0.08, 'square', 0.03, null, ambientGain); }, 3000);
        break;
      default:
        // industrial wasteland: distant wind + metallic groans
        ambientTimer = setInterval(() => { noiseBurst(2.2, 0.05, 220, 'lowpass', ambientGain); }, 3000);
        ambientTimer2 = setInterval(() => { if (Math.random() < 0.3) tone(rand(60, 120), 0.4, 'sawtooth', 0.03, null, ambientGain); }, 5200);
        break;
    }
  }

  return {
    unlock, setVolume, shoot, reloadClick, hit, zombieDeath, playerHurt, explosion,
    levelUp, waveStart, bossWarn, bossDefeat, victory, gameOver, click,
    startMenuMusic, startBattleMusic, startBossMusic, stopMusic,
    startAmbient, stopAmbient
  };
})();
window.addEventListener('pointerdown', () => AudioEngine.unlock(), { once: true });
window.addEventListener('keydown', () => AudioEngine.unlock(), { once: true });

/* ------------------------------------------------------------------ */
/* SAVE SYSTEM (best-run stats, banked XP currency, purchased weapons)  */
/* ------------------------------------------------------------------ */
const SAVE_KEY = 'ac_zombie_survival_save_v1';
function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) throw 0;
    const d = JSON.parse(raw);
    return {
      bestScore: d.bestScore || 0,
      bestWave: d.bestWave || 0,
      bestTime: d.bestTime || 0,
      highestLevel: d.highestLevel || 1,
      totalKills: d.totalKills || 0,
      bankedXp: d.bankedXp || 0,
      purchasedWeapons: Array.isArray(d.purchasedWeapons) ? d.purchasedWeapons : [],
      purchasedSkins: Array.isArray(d.purchasedSkins) ? d.purchasedSkins : [],
      equippedSkin: d.equippedSkin || null,
      purchasedArmors: Array.isArray(d.purchasedArmors) ? d.purchasedArmors : [],
      equippedArmor: d.equippedArmor || null,
      purchasedAbilities: Array.isArray(d.purchasedAbilities) ? d.purchasedAbilities : ['sprint'],
      equippedAbility: d.equippedAbility || 'sprint',
      hpBonus: d.hpBonus || 0,
      skillLevels: (d.skillLevels && typeof d.skillLevels === 'object') ? d.skillLevels : {}
    };
  } catch (e) {
    return { bestScore: 0, bestWave: 0, bestTime: 0, highestLevel: 1, totalKills: 0, bankedXp: 0, purchasedWeapons: [], purchasedSkins: [], equippedSkin: null, purchasedArmors: [], equippedArmor: null, purchasedAbilities: ['sprint'], equippedAbility: 'sprint', hpBonus: 0, skillLevels: {} };
  }
}
let saveData = loadSave();
function persistSave() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(saveData)); } catch (e) {}
}
function updateSaveAfterRun(stats) {
  saveData.bestScore = Math.max(saveData.bestScore, stats.score);
  saveData.bestWave = Math.max(saveData.bestWave, stats.wave);
  saveData.bestTime = Math.max(saveData.bestTime, stats.timeSurvived);
  saveData.highestLevel = Math.max(saveData.highestLevel, stats.level);
  saveData.totalKills += stats.kills;
  saveData.bankedXp += Math.floor(stats.xpEarned || 0);
  persistSave();
}

/* ------------------------------------------------------------------ */
/* SETTINGS (difficulty, survival duration, audio, screen shake)        */
/* ------------------------------------------------------------------ */
const SETTINGS_KEY = 'ac_zombie_survival_settings_v1';
function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) throw 0;
    const d = JSON.parse(raw);
    return {
      difficultyMult: d.difficultyMult || 1,
      gameLength: d.gameLength || 600,
      volume: d.volume !== undefined ? d.volume : 60,
      shake: d.shake !== undefined ? d.shake : true,
      graphics: d.graphics || 'high',
      map: d.map || 'default'
    };
  } catch (e) {
    return { difficultyMult: 1, gameLength: 600, volume: 60, shake: true, graphics: 'high', map: 'default' };
  }
}
let settingsData = loadSettings();
function persistSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settingsData)); } catch (e) {}
}

/* ------------------------------------------------------------------ */
/* SAVED RUN (manual mid-game checkpoint)                               */
/* ------------------------------------------------------------------ */
const RUN_KEY = 'ac_zombie_survival_run_v1';
function hasSavedRun() {
  try { return !!localStorage.getItem(RUN_KEY); } catch (e) { return false; }
}
function clearSavedRun() {
  try { localStorage.removeItem(RUN_KEY); } catch (e) {}
}
function saveRunState() {
  try {
    const data = {
      player: {
        x: player.x, y: player.y, hp: player.hp, maxHp: player.maxHp, armor: player.armor,
        baseDamageMult: player.baseDamageMult, fireRateMult: player.fireRateMult, speedMult: player.speedMult,
        critBonus: player.critBonus, magSizeMult: player.magSizeMult, reloadSpeedMult: player.reloadSpeedMult,
        bulletSpeedMult: player.bulletSpeedMult, xpGainMult: player.xpGainMult, speed: player.speed,
        level: player.level, xp: player.xp, xpToNext: player.xpToNext,
        weapons: player.weapons.slice(), equipSlots: player.equipSlots.slice(), activeSlot: player.activeSlot
      },
      waveNumber, elapsedTime, score, zombiesKilled, bossesDefeated, runXpEarned,
      gameLength: GAME_LENGTH, difficultyMult
    };
    localStorage.setItem(RUN_KEY, JSON.stringify(data));
    return true;
  } catch (e) { return false; }
}
function loadRunState() {
  try {
    const raw = localStorage.getItem(RUN_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    GAME_LENGTH = data.gameLength || GAME_LENGTH;
    difficultyMult = data.difficultyMult || difficultyMult;
    resetGame();
    Object.assign(player, data.player);
    for (const wid of player.weapons) { player.ammo[wid] = effectiveMag(WEAPONS[wid]); player.reloading[wid] = false; }
    waveNumber = data.waveNumber;
    elapsedTime = data.elapsedTime;
    score = data.score;
    zombiesKilled = data.zombiesKilled;
    bossesDefeated = data.bossesDefeated;
    runXpEarned = data.runXpEarned || 0;
    computeBossWaves();
    startWaveSpawns(waveNumber);
    state = 'playing';
    showScreen(null);
    el('hud').classList.remove('hidden');
    if (isTouchDevice) {
      el('mobileControls').classList.remove('hidden');
      el('pauseBtnMobile').classList.remove('hidden');
    }
    AudioEngine.startBattleMusic();
    AudioEngine.startAmbient(settingsData.map);
    playStartFx();
    return true;
  } catch (e) { return false; }
}

/* ------------------------------------------------------------------ */
/* WEAPON DEFINITIONS (10 unique weapons)                              */
/* ------------------------------------------------------------------ */
const WEAPONS = [
  { id: 0, name: 'PISTOL', dmg: 16, fireRate: 380, mag: 12, reload: 950, bulletSpeed: 780, range: 520, crit: 0.06, pellets: 1, spread: 0.03, color: '#f2f2f2', trailColor: '#ffe680', starter: true },
  { id: 1, name: 'SMG', dmg: 7, fireRate: 90, mag: 30, reload: 1150, bulletSpeed: 820, range: 420, crit: 0.04, pellets: 1, spread: 0.08, color: '#d8d8d8', trailColor: '#ffe680' },
  { id: 2, name: 'ASSAULT RIFLE', dmg: 13, fireRate: 145, mag: 30, reload: 1450, bulletSpeed: 880, range: 560, crit: 0.07, pellets: 1, spread: 0.045, color: '#e0e0e0', trailColor: '#ffe680' },
  { id: 3, name: 'SHOTGUN', dmg: 9, fireRate: 720, mag: 6, reload: 1750, bulletSpeed: 700, range: 260, crit: 0.05, pellets: 7, spread: 0.34, color: '#e8c07d', trailColor: '#ffb84d' },
  { id: 4, name: 'SNIPER RIFLE', dmg: 95, fireRate: 1250, mag: 5, reload: 1950, bulletSpeed: 1500, range: 950, crit: 0.3, pellets: 1, spread: 0.005, color: '#9fd18a', trailColor: '#c8ffbf' },
  { id: 5, name: 'LASER GUN', dmg: 11, fireRate: 75, mag: 60, reload: 1350, bulletSpeed: 1300, range: 620, crit: 0.09, pellets: 1, spread: 0.02, color: '#66e0ff', trailColor: '#a6f2ff', energy: true },
  { id: 6, name: 'PLASMA RIFLE', dmg: 26, fireRate: 300, mag: 20, reload: 1650, bulletSpeed: 620, range: 560, crit: 0.1, pellets: 1, spread: 0.03, color: '#c77dff', trailColor: '#e0b3ff', splash: 46 },
  { id: 7, name: 'MINIGUN', dmg: 8, fireRate: 55, mag: 100, reload: 2900, bulletSpeed: 880, range: 520, crit: 0.05, pellets: 1, spread: 0.1, color: '#ffd166', trailColor: '#fff0b3', spinup: true },
  { id: 8, name: 'ROCKET LAUNCHER', dmg: 130, fireRate: 1500, mag: 4, reload: 2400, bulletSpeed: 480, range: 650, crit: 0.05, pellets: 1, spread: 0.01, color: '#8c6a4a', trailColor: '#ff9955', splash: 95 },
  { id: 9, name: 'RAILGUN', dmg: 150, fireRate: 1850, mag: 3, reload: 2700, bulletSpeed: 1700, range: 1100, crit: 0.18, pellets: 1, spread: 0.002, color: '#ffffff', trailColor: '#9be8ff', piercing: true },
  { id: 10, name: 'LASER CANNON', dmg: 58, fireRate: 170, mag: 40, reload: 1500, bulletSpeed: 1650, range: 950, crit: 0.15, pellets: 1, spread: 0.01, color: '#4de8ff', trailColor: '#c8fbff', piercing: true, energy: true, glow: true },
  /* --- NEW WEAPONS --- */
  { id: 11, name: 'DESERT EAGLE', dmg: 42, fireRate: 480, mag: 7, reload: 1300, bulletSpeed: 950, range: 620, crit: 0.22, pellets: 1, spread: 0.015, color: '#c9c9c9', trailColor: '#ffe4a3' },
  { id: 12, name: 'COMBAT SHOTGUN', dmg: 12, fireRate: 380, mag: 9, reload: 1900, bulletSpeed: 740, range: 320, crit: 0.06, pellets: 8, spread: 0.3, color: '#d4a24c', trailColor: '#ffb84d' },
  { id: 13, name: 'FLAMETHROWER', dmg: 6, fireRate: 40, mag: 140, reload: 2500, bulletSpeed: 460, range: 230, crit: 0.02, pellets: 1, spread: 0.2, color: '#ff7b00', trailColor: '#ffb347', fire: true },
  { id: 14, name: 'PULSE CANNON', dmg: 72, fireRate: 900, mag: 6, reload: 2000, bulletSpeed: 1450, range: 880, crit: 0.22, pellets: 1, spread: 0.008, color: '#ff4da6', trailColor: '#ffb3d9', splash: 60, glow: true }
];

/* ------------------------------------------------------------------ */
/* WEAPON ICONS (procedural pixel-art silhouettes, cached as data URLs) */
/* ------------------------------------------------------------------ */
function buildGunIcon(w) {
  const cvs = document.createElement('canvas');
  cvs.width = 64; cvs.height = 32;
  const c = cvs.getContext('2d');
  c.imageSmoothingEnabled = false;
  const body = w.color || '#cccccc';
  const dark = '#1a1a1a';
  const metal = '#3a3a3a';
  function rect(x, y, wd, ht, col) { c.fillStyle = col; c.fillRect(x, y, wd, ht); }
  // grip
  rect(14, 16, 7, 12, dark);
  // frame/body
  rect(8, 12, 26, 9, metal);
  rect(8, 12, 26, 3, body);
  switch (w.name) {
    case 'PISTOL':
      rect(30, 14, 16, 5, metal);
      break;
    case 'DESERT EAGLE':
      rect(30, 13, 20, 6, metal); rect(30, 13, 20, 2, body);
      break;
    case 'SMG':
      rect(30, 14, 20, 5, metal); rect(10, 21, 6, 8, dark);
      break;
    case 'ASSAULT RIFLE':
      rect(30, 13, 28, 5, metal); rect(20, 21, 6, 10, dark); rect(4, 10, 4, 8, dark);
      break;
    case 'SHOTGUN':
    case 'COMBAT SHOTGUN':
      rect(30, 12, 30, 7, '#5a3d1f'); rect(30, 12, 30, 2, body);
      break;
    case 'SNIPER RIFLE':
      rect(30, 14, 34, 4, metal); rect(38, 8, 14, 5, dark);
      break;
    case 'LASER GUN':
    case 'LASER CANNON':
    case 'PULSE CANNON':
    case 'PLASMA RIFLE':
      rect(30, 12, 26, 8, metal); rect(30, 14, 26, 3, body);
      c.shadowColor = body; c.shadowBlur = 6; rect(52, 14, 4, 3, body); c.shadowBlur = 0;
      break;
    case 'MINIGUN':
      for (let i = 0; i < 5; i++) rect(28 + i * 6, 10, 3, 14, metal);
      rect(6, 20, 10, 8, dark);
      break;
    case 'ROCKET LAUNCHER':
      rect(26, 9, 34, 14, '#4a3a2a'); rect(26, 9, 34, 3, body);
      break;
    case 'RAILGUN':
      rect(28, 10, 32, 4, metal); rect(28, 17, 32, 4, metal); rect(28, 13, 32, 4, body);
      break;
    case 'FLAMETHROWER':
      rect(28, 11, 26, 10, '#3a2a1a'); rect(10, 18, 10, 10, '#8c3a1a');
      break;
    default:
      rect(30, 14, 18, 5, metal);
  }
  return cvs.toDataURL();
}
WEAPONS.forEach(w => { w.icon = buildGunIcon(w); });

/* Shop prices (banked XP currency, earned after each run). Deliberately
   very expensive - these are permanent, powerful, run-skipping unlocks.
   Prices are ~3.5x the original balance, and the new Laser Cannon (10)
   is the single most expensive item in the shop. */
const SHOP_PRICES = {
  1: 3150,    // SMG
  2: 5600,    // ASSAULT RIFLE
  3: 7000,    // SHOTGUN
  4: 9800,    // SNIPER RIFLE
  5: 12600,   // LASER GUN
  6: 15400,   // PLASMA RIFLE
  7: 18900,   // MINIGUN
  8: 23100,   // ROCKET LAUNCHER
  9: 29750,   // RAILGUN
  10: 42000,  // LASER CANNON (new, top-tier)
  11: 8200,   // DESERT EAGLE
  12: 17500,  // COMBAT SHOTGUN
  13: 27800,  // FLAMETHROWER (fire weapon)
  14: 36500   // PULSE CANNON
};

/* Character skin colors, purchasable & equippable in the shop.
   Yellow is the default free look, so it's intentionally excluded. */
const SKIN_COLORS = [
  { id: 'red', name: 'RED', hex: '#ff3b3b', price: 2200 },
  { id: 'green', name: 'GREEN', hex: '#3ddc46', price: 2200 },
  { id: 'blue', name: 'BLUE', hex: '#3b9dff', price: 2200 },
  { id: 'purple', name: 'PURPLE', hex: '#b34dff', price: 2600 },
  { id: 'pink', name: 'PINK', hex: '#ff6ec7', price: 2600 },
  { id: 'brown', name: 'BROWN', hex: '#8c5a2b', price: 1800 },
  { id: 'turquoise', name: 'TURQUOISE', hex: '#2dd9c7', price: 2600 }
];

/* Armor / protective gear, purchasable & equippable in the shop.
   Grants a flat, permanent armor value (reduces incoming damage). Expensive on purpose. */
const ARMOR_ITEMS = [
  { id: 'vest', name: 'KEVLAR VEST', armor: 15, price: 6500 },
  { id: 'riot', name: 'RIOT GEAR', armor: 30, price: 13800 },
  { id: 'tactical', name: 'TACTICAL PLATE', armor: 48, price: 22500 },
  { id: 'exo', name: 'EXO SUIT', armor: 70, price: 34000 },
  { id: 'titan', name: 'TITAN ARMOR', armor: 100, price: 49500 }
];

/* Special abilities, purchasable & equipped one at a time. Activated with E,
   lasts a short burst, then needs several minutes to recharge. */
const SPECIAL_ABILITIES = [
  { id: 'sprint', name: 'ADRENALINE RUSH', desc: 'Move speed x2.5', icon: '\u21C9', price: 0, starter: true, duration: 5, cooldown: 360, color: '#7cff6b' },
  { id: 'invincible', name: 'INFINITE LIFE', desc: 'Immune to all damage', icon: '\u2764', price: 16000, duration: 5, cooldown: 360, color: '#ff5c5c' },
  { id: 'damage', name: 'BERSERK SURGE', desc: 'Weapon damage x2', icon: '\u2694', price: 19500, duration: 5, cooldown: 360, color: '#ff9b3b' },
  { id: 'freeze', name: 'CRYO FIELD', desc: 'All zombies slowed 65%', icon: '\u2744', price: 15000, duration: 5, cooldown: 360, color: '#66e0ff' },
  { id: 'vampire', name: 'BLOOD DRAIN', desc: 'Heal on every kill', icon: '\u2665', price: 17500, duration: 5, cooldown: 360, color: '#ff3b7f' },
  { id: 'overclock', name: 'OVERCLOCK', desc: 'Unlimited ammo, no reload', icon: '\u25A4', price: 21000, duration: 5, cooldown: 360, color: '#ffd166' }
];

/* Permanent max-HP upgrades. Each purchase adds +10 max HP (up to +100 total),
   with a steeply rising, very expensive price. */
const HP_UPGRADE_STEP = 10;
const HP_UPGRADE_MAX = 100;
const HP_UPGRADE_BASE_PRICE = 100000;
function hpUpgradePrice(currentBonus) {
  const stepIndex = Math.round(currentBonus / HP_UPGRADE_STEP); // 0-based next purchase index
  return HP_UPGRADE_BASE_PRICE * (stepIndex + 1);
}

/* ------------------------------------------------------------------ */
/* PERMANENT SKILL TREE (separate currency sink from weapons/armor)     */
/* Bought with the same banked XP, but these are small permanent        */
/* passive multipliers stacked on top of everything else, forever.      */
/* ------------------------------------------------------------------ */
const SKILL_TREE_DEFS = [
  { id: 'crit', name: 'DEADEYE', icon: '\u2726', desc: '+1% permanent crit chance / level', maxLevel: 10, baseCost: 1500, growth: 1.32 },
  { id: 'reload', name: 'QUICK HANDS', icon: '\u21BB', desc: '+4% permanent reload speed / level', maxLevel: 10, baseCost: 1200, growth: 1.3 },
  { id: 'mag', name: 'AMMO CACHE', icon: '\u25A4', desc: '+3% permanent magazine size / level', maxLevel: 10, baseCost: 1400, growth: 1.3 },
  { id: 'dmg', name: 'HEAVY HITTER', icon: '\u2694', desc: '+2% permanent damage / level', maxLevel: 10, baseCost: 2500, growth: 1.35 },
  { id: 'speed', name: 'FLEET FOOT', icon: '\u21C9', desc: '+2% permanent move speed / level', maxLevel: 8, baseCost: 1300, growth: 1.3 },
  { id: 'xp', name: 'FAST LEARNER', icon: '\u2605', desc: '+3% permanent XP gain / level', maxLevel: 8, baseCost: 1600, growth: 1.3 },
  { id: 'armor', name: 'IRON SKIN', icon: '\u26E8', desc: '+2 permanent armor / level', maxLevel: 10, baseCost: 1800, growth: 1.3 },
  { id: 'dodgeCd', name: 'PHANTOM STEP', icon: '\u2933', desc: '-5% dodge roll cooldown / level', maxLevel: 6, baseCost: 2000, growth: 1.35 },
  { id: 'abilityCd', name: 'ADRENAL FOCUS', icon: '\u2764', desc: '-5% special ability cooldown / level', maxLevel: 6, baseCost: 2200, growth: 1.35 }
];
function skillLevel(id) { return (saveData.skillLevels && saveData.skillLevels[id]) || 0; }
function skillCost(def) { return Math.round(def.baseCost * Math.pow(def.growth, skillLevel(def.id))); }
function buySkillLevel(id) {
  const def = SKILL_TREE_DEFS.find(s => s.id === id);
  if (!def) return;
  const lvl = skillLevel(id);
  if (lvl >= def.maxLevel) return;
  const cost = skillCost(def);
  if (saveData.bankedXp < cost) return;
  saveData.bankedXp -= cost;
  if (!saveData.skillLevels) saveData.skillLevels = {};
  saveData.skillLevels[id] = lvl + 1;
  persistSave();
  AudioEngine.levelUp();
  renderSkillTree();
}
function applySkillTreeToPlayer(p) {
  p.critBonus += skillLevel('crit') * 0.01;
  p.reloadSpeedMult *= (1 + skillLevel('reload') * 0.04);
  p.magSizeMult *= (1 + skillLevel('mag') * 0.03);
  p.baseDamageMult *= (1 + skillLevel('dmg') * 0.02);
  p.speedMult *= (1 + skillLevel('speed') * 0.02);
  p.xpGainMult *= (1 + skillLevel('xp') * 0.03);
  p.armor += skillLevel('armor') * 2;
  p.dodgeCdMult = Math.max(0.4, 1 - skillLevel('dodgeCd') * 0.05);
  p.abilityCdMult = Math.max(0.4, 1 - skillLevel('abilityCd') * 0.05);
}

/* ------------------------------------------------------------------ */
/* ZOMBIE TYPE DEFINITIONS                                             */
/* ------------------------------------------------------------------ */
const ZOMBIE_TYPES = {
  walker: { name: 'WALKER', speed: 55, hp: 30, dmg: 8, radius: 14, xp: 10, score: 10, color: '#4caf50', dark: '#2e6b30', minWave: 1 },
  runner: { name: 'RUNNER', speed: 145, hp: 16, dmg: 6, radius: 12, xp: 12, score: 14, color: '#8bd13a', dark: '#4f7a1f', minWave: 2 },
  tank: { name: 'TANK', speed: 32, hp: 170, dmg: 22, radius: 22, xp: 30, score: 40, color: '#2f5d34', dark: '#173a1c', minWave: 4 },
  crawler: { name: 'CRAWLER', speed: 110, hp: 14, dmg: 5, radius: 9, xp: 11, score: 12, color: '#6b8f3a', dark: '#3d521f', minWave: 3 },
  toxic: { name: 'TOXIC', speed: 50, hp: 36, dmg: 8, radius: 15, xp: 16, score: 20, color: '#7fff5a', dark: '#3f8f2a', minWave: 5, toxic: true },
  armored: { name: 'ARMORED', speed: 46, hp: 90, dmg: 12, radius: 16, xp: 22, score: 28, color: '#5a6b5a', dark: '#333d33', minWave: 6, armor: 0.5 },
  exploder: { name: 'EXPLODER', speed: 95, hp: 22, dmg: 0, radius: 13, xp: 18, score: 22, color: '#c9c93a', dark: '#7a7a1f', minWave: 4, exploder: true },
  /* --- NEW ZOMBIE TYPES --- */
  spitter: { name: 'SPITTER', speed: 58, hp: 34, dmg: 9, radius: 14, xp: 20, score: 24, color: '#9fcf3a', dark: '#556b1a', minWave: 7, ranged: true, rangedRange: 620, rangedCd: 2.6 },
  wraith: { name: 'WRAITH \u0634\u0628\u200C\u0631\u0648\u062D', speed: 92, hp: 24, dmg: 11, radius: 13, xp: 24, score: 30, color: '#b9b9ff', dark: '#4a4a7a', minWave: 9, cloak: true }
};

/* ------------------------------------------------------------------ */
/* MAP / BIOME DEFINITIONS                                             */
/* ------------------------------------------------------------------ */
const BIOMES = {
  default: {
    name: 'INDUSTRIAL WASTELAND', ground: '#232320', grid: 'rgba(0,0,0,0.15)', border: '#111',
    ambient: 'rgba(0,0,0,0)', propTypes: ['barrel', 'crate', 'car', 'fence', 'light', 'sign', 'stripe', 'aclogo', 'tree', 'trash', 'barrier']
  },
  beach: {
    name: 'COASTAL SHORE', ground: '#d8c58a', grid: 'rgba(90,70,20,0.14)', border: '#0e3a52',
    ambient: 'rgba(40,140,200,0.07)', propTypes: ['palm', 'beachball', 'driftwood', 'umbrella', 'rock', 'crate', 'barrel']
  },
  city: {
    name: 'CITY RUINS', ground: '#2b2b30', grid: 'rgba(255,255,255,0.05)', border: '#111',
    ambient: 'rgba(255,180,60,0.04)', propTypes: ['car', 'fence', 'light', 'sign', 'stripe', 'aclogo', 'trash', 'barrier', 'crate']
  },
  forest: {
    name: 'DARK FOREST', ground: '#1b2417', grid: 'rgba(0,50,0,0.16)', border: '#0a1a0a',
    ambient: 'rgba(20,60,20,0.12)', propTypes: ['tree', 'tree', 'tree', 'rock', 'log', 'crate', 'barrel']
  },
  space: {
    name: 'DERELICT STATION', ground: '#0c0c16', grid: 'rgba(100,150,255,0.09)', border: '#000',
    ambient: 'rgba(80,80,255,0.09)', propTypes: ['panel', 'strut', 'crate', 'barrel', 'light', 'aclogo']
  }
};
function currentBiome() { return BIOMES[settingsData.map] || BIOMES.default; }

/* ------------------------------------------------------------------ */
/* BOSS TYPE DEFINITIONS                                               */
/* ------------------------------------------------------------------ */
const BOSS_TYPES = {
  brute: { name: 'BRUTE', hp: 1400, dmg: 30, speed: 42, radius: 40, color: '#7a3b2e', dark: '#4a2018' },
  tank: { name: 'TANK', hp: 2200, dmg: 24, speed: 26, radius: 46, color: '#3b4a3b', dark: '#20281f', armor: 0.35 },
  infector: { name: 'INFECTOR', hp: 1000, dmg: 14, speed: 46, radius: 34, color: '#7fff5a', dark: '#3f7a2a', spawner: true, ranged: true },
  butcher: { name: 'BUTCHER', hp: 1100, dmg: 26, speed: 68, radius: 34, color: '#8c1c1c', dark: '#4a0d0d', dasher: true },
  nestqueen: { name: 'NEST QUEEN', hp: 1900, dmg: 18, speed: 34, radius: 42, color: '#a35abf', dark: '#5c2e6b', spawner: true },
  /* --- NEW, more powerful bosses --- */
  reaper: { name: 'REAPER', hp: 1700, dmg: 32, speed: 58, radius: 36, color: '#1a1a1a', dark: '#000000', teleport: true, cloak: true },
  juggernaut: { name: 'JUGGERNAUT', hp: 2800, dmg: 38, speed: 30, radius: 50, color: '#5a3b1a', dark: '#2e1d0d', armor: 0.25, slam: true },
  warlord: { name: 'WARLORD', hp: 2000, dmg: 28, speed: 50, radius: 38, color: '#b3341a', dark: '#5c1a0d', dasher: true, ranged: true, spawner: true }
};
let BOSS_WAVES_ACTIVE = [10, 20];
let totalWavesCache = 20;
function computeBossWaves() {
  const totalWaves = Math.max(2, Math.round(GAME_LENGTH / 30));
  totalWavesCache = totalWaves;
  const mid = Math.max(2, Math.floor(totalWaves / 2));
  const arr = [mid];
  if (totalWaves !== mid) arr.push(totalWaves);
  BOSS_WAVES_ACTIVE = arr;
  return totalWaves;
}

/* ------------------------------------------------------------------ */
/* UPGRADE DEFINITIONS                                                 */
/* ------------------------------------------------------------------ */
const UPGRADE_DEFS = [
  { key: 'damage', icon: '\u2694', name: '+DAMAGE', desc: p => `Weapon damage +${p}%`, base: 12 },
  { key: 'fireRate', icon: '\u26A1', name: '+FIRE RATE', desc: p => `Fire rate +${p}%`, base: 10 },
  { key: 'maxHp', icon: '\u2764', name: '+MAX HP', desc: p => `Max HP +${p}`, base: 15 },
  { key: 'speed', icon: '\u21C9', name: '+SPEED', desc: p => `Move speed +${p}%`, base: 8 },
  { key: 'armor', icon: '\u26E8', name: '+ARMOR', desc: p => `Armor +${p}`, base: 4 },
  { key: 'crit', icon: '\u2726', name: '+CRIT CHANCE', desc: p => `Crit chance +${p}%`, base: 4 },
  { key: 'magSize', icon: '\u25A4', name: '+MAGAZINE', desc: p => `Magazine size +${p}%`, base: 15 },
  { key: 'reloadSpeed', icon: '\u21BB', name: '+RELOAD SPEED', desc: p => `Reload speed +${p}%`, base: 12 },
  { key: 'bulletSpeed', icon: '\u2192', name: '+BULLET SPEED', desc: p => `Bullet speed +${p}%`, base: 10 },
  { key: 'xpGain', icon: '\u2605', name: '+XP GAIN', desc: p => `XP gain +${p}%`, base: 10 }
];

/* ------------------------------------------------------------------ */
/* INPUT                                                               */
/* ------------------------------------------------------------------ */
const keys = {};
let mouseX = 0, mouseY = 0, mouseDown = false;
window.addEventListener('keydown', e => {
  keys[e.code] = true;
  if (state === 'playing') {
    if (e.code === 'KeyR') tryReload();
    if (e.code === 'Digit1') switchToSlot(0);
    if (e.code === 'Digit2') switchToSlot(1);
    if (e.code === 'Digit3') switchToSlot(2);
    if (e.code === 'Digit4') switchToSlot(3);
    if (e.code === 'Digit5') switchToSlot(4);
    if (e.code === 'KeyE') useAbility();
    if (e.code === 'Space') { tryDodge(); e.preventDefault(); }
    if (e.code === 'Escape') togglePause();
  } else if (state === 'paused' && e.code === 'Escape') {
    togglePause();
  }
});
window.addEventListener('keyup', e => { keys[e.code] = false; });
canvas.addEventListener('mousemove', e => { mouseX = e.clientX; mouseY = e.clientY; });
canvas.addEventListener('mousedown', e => { if (e.button === 0) mouseDown = true; });
window.addEventListener('mouseup', e => { if (e.button === 0) mouseDown = false; });
canvas.addEventListener('wheel', e => {
  if (state !== 'playing') return;
  cycleWeapon(e.deltaY > 0 ? 1 : -1);
  e.preventDefault();
}, { passive: false });

/* Mobile joystick */
let isTouchDevice = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
let joyVec = { x: 0, y: 0 };
let mobileShooting = false;
(function setupJoystick() {
  const zone = document.getElementById('joystickZone');
  const stick = document.getElementById('joystickStick');
  let touchId = null, originX = 0, originY = 0;
  const maxR = 45;
  function start(e) {
    const t = e.changedTouches[0];
    touchId = t.identifier;
    const r = zone.getBoundingClientRect();
    originX = r.left + r.width / 2;
    originY = r.top + r.height / 2;
    e.preventDefault();
  }
  function move(e) {
    for (const t of e.changedTouches) {
      if (t.identifier !== touchId) continue;
      let dx = t.clientX - originX, dy = t.clientY - originY;
      const d = Math.min(maxR, Math.hypot(dx, dy));
      const a = Math.atan2(dy, dx);
      dx = Math.cos(a) * d; dy = Math.sin(a) * d;
      stick.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      joyVec.x = dx / maxR; joyVec.y = dy / maxR;
      e.preventDefault();
    }
  }
  function end(e) {
    for (const t of e.changedTouches) {
      if (t.identifier !== touchId) continue;
      touchId = null;
      joyVec.x = 0; joyVec.y = 0;
      stick.style.transform = 'translate(-50%, -50%)';
    }
  }
  zone.addEventListener('touchstart', start, { passive: false });
  zone.addEventListener('touchmove', move, { passive: false });
  zone.addEventListener('touchend', end, { passive: false });
  zone.addEventListener('touchcancel', end, { passive: false });
})();

function setupHoldButton(id, onDown, onUp) {
  const el = document.getElementById(id);
  el.addEventListener('touchstart', e => { e.preventDefault(); onDown && onDown(); });
  el.addEventListener('touchend', e => { e.preventDefault(); onUp && onUp(); });
  el.addEventListener('mousedown', e => { onDown && onDown(); });
  el.addEventListener('mouseup', e => { onUp && onUp(); });
}
setupHoldButton('btnShoot', () => mobileShooting = true, () => mobileShooting = false);
setupHoldButton('btnReloadMobile', () => tryReload());
setupHoldButton('btnSwitchWeapon', () => cycleWeapon());
setupHoldButton('btnAbility', () => useAbility());
document.getElementById('pauseBtnMobile').addEventListener('click', () => togglePause());
document.getElementById('pauseBtnMobile').addEventListener('touchstart', e => { e.preventDefault(); togglePause(); });

/* ------------------------------------------------------------------ */
/* WORLD / ARENA                                                       */
/* ------------------------------------------------------------------ */
const WORLD_W = 2800, WORLD_H = 2800;
let props = [];
function generateProps(count, w, h, borderBand, types) {
  // Props are placed only in a band near the arena walls, keeping the
  // open play field clean and readable (player must always be easy to see).
  const list = [];
  types = types || ['barrel', 'crate', 'car', 'fence', 'light', 'sign', 'stripe', 'aclogo', 'tree', 'trash', 'barrier'];
  for (let i = 0; i < count; i++) {
    let x, y;
    const edge = randInt(0, 3);
    if (edge === 0) { x = rand(30, w - 30); y = rand(30, borderBand); }
    else if (edge === 1) { x = rand(30, w - 30); y = rand(h - borderBand, h - 30); }
    else if (edge === 2) { x = rand(30, borderBand); y = rand(30, h - 30); }
    else { x = rand(w - borderBand, w - 30); y = rand(30, h - 30); }
    const type = choice(types);
    list.push({ type, x, y, rot: choice([0, 0, 0, 90]), variant: randInt(0, 2) });
  }
  return list;
}

/* ------------------------------------------------------------------ */
/* PIXEL-ART PRIMITIVE DRAWING (blocky / low-res style)                 */
/* ------------------------------------------------------------------ */
function px(x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}
function pxOn(c, x, y, w, h, color) {
  c.fillStyle = color;
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawProp(c, p, sx, sy) {
  c.save();
  c.translate(sx, sy);
  switch (p.type) {
    case 'barrel':
      pxOn(c, -10, -18, 20, 30, '#3a3a3a');
      pxOn(c, -10, -18, 20, 6, '#b30000');
      pxOn(c, -10, 0, 20, 6, '#ffcc00');
      pxOn(c, -10, -18, 3, 30, '#1a1a1a');
      break;
    case 'crate':
      pxOn(c, -14, -14, 28, 28, '#6b4a2b');
      pxOn(c, -14, -14, 28, 4, '#4a3018');
      pxOn(c, -14, 10, 28, 4, '#4a3018');
      pxOn(c, -2, -14, 4, 28, '#4a3018');
      break;
    case 'car':
      pxOn(c, -34, -16, 68, 32, '#2b2b33');
      pxOn(c, -24, -24, 48, 14, '#3a3a44');
      pxOn(c, -20, -20, 40, 8, '#111');
      pxOn(c, -30, 12, 12, 8, '#111');
      pxOn(c, 18, 12, 12, 8, '#111');
      pxOn(c, -34, -16, 68, 4, '#b30000');
      break;
    case 'fence':
      for (let i = -30; i <= 30; i += 10) pxOn(c, i, -20, 3, 40, '#555');
      pxOn(c, -30, -18, 60, 4, '#666');
      pxOn(c, -30, 14, 60, 4, '#666');
      break;
    case 'light':
      pxOn(c, -3, -60, 6, 60, '#333');
      pxOn(c, -10, -70, 20, 12, '#222');
      pxOn(c, -6, -68, 12, 8, '#ffcc00');
      break;
    case 'sign':
      pxOn(c, -2, -30, 4, 30, '#444');
      pxOn(c, -16, -46, 32, 20, '#b30000');
      pxOn(c, -13, -43, 26, 14, '#1a1a1a');
      pxOn(c, -10, -40, 20, 3, '#fff');
      pxOn(c, -10, -34, 14, 3, '#fff');
      break;
    case 'stripe':
      for (let i = -20; i < 20; i += 8) {
        pxOn(c, i, -6, 6, 12, (Math.floor(i / 8) % 2 === 0) ? '#ffcc00' : '#111');
      }
      break;
    case 'aclogo':
      pxOn(c, -16, -16, 32, 32, '#111');
      c.strokeStyle = '#ffcc00'; c.lineWidth = 2; c.strokeRect(-16, -16, 32, 32);
      c.fillStyle = '#ffcc00';
      c.font = 'bold 16px monospace';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('AC', 0, 1);
      break;
    case 'tree':
      pxOn(c, -3, -10, 6, 24, '#3a2a1a');
      pxOn(c, -16, -40, 32, 32, '#233d23');
      pxOn(c, -10, -34, 20, 20, '#1b301b');
      break;
    case 'trash':
      pxOn(c, -6, -4, 8, 8, '#555');
      pxOn(c, 4, -2, 6, 6, '#444');
      pxOn(c, -2, 2, 5, 5, '#666');
      break;
    case 'barrier':
      pxOn(c, -24, -10, 48, 16, '#e0e0e0');
      for (let i = -20; i < 24; i += 12) pxOn(c, i, -10, 6, 16, '#111');
      break;
    /* --- NEW BIOME PROPS --- */
    case 'palm':
      pxOn(c, -4, -4, 8, 34, '#6b4a2b');
      pxOn(c, -2, -30, 4, 26, '#5a3d22');
      c.fillStyle = '#2f7d32';
      for (const a of [-1.1, -0.5, 0, 0.5, 1.1]) {
        c.save(); c.translate(0, -30); c.rotate(a);
        c.fillRect(-3, -20, 6, 22);
        c.restore();
      }
      break;
    case 'beachball':
      c.fillStyle = '#e8e8e8'; c.beginPath(); c.arc(0, 0, 9, 0, TAU); c.fill();
      c.fillStyle = '#ff3b3b'; c.beginPath(); c.moveTo(0, -9); c.arc(0, 0, 9, -Math.PI / 2, -Math.PI / 6); c.fill();
      c.fillStyle = '#3b9dff'; c.beginPath(); c.moveTo(0, -9); c.arc(0, 0, 9, Math.PI, Math.PI + Math.PI / 3); c.fill();
      break;
    case 'driftwood':
      pxOn(c, -20, -4, 40, 8, '#8a7150');
      pxOn(c, -16, -6, 8, 4, '#6b563a');
      pxOn(c, 6, -6, 8, 4, '#6b563a');
      break;
    case 'umbrella':
      pxOn(c, -2, -6, 4, 40, '#e0e0e0');
      c.fillStyle = '#ff6ec7';
      c.beginPath(); c.moveTo(-26, -6); c.lineTo(26, -6); c.lineTo(0, -34); c.closePath(); c.fill();
      c.fillStyle = '#3b9dff';
      c.beginPath(); c.moveTo(-26, -6); c.lineTo(-9, -6); c.lineTo(-13, -28); c.closePath(); c.fill();
      break;
    case 'rock':
      pxOn(c, -14, -4, 28, 14, '#6b6b6b');
      pxOn(c, -9, -12, 20, 10, '#7a7a7a');
      pxOn(c, -14, 6, 28, 3, '#4a4a4a');
      break;
    case 'log':
      pxOn(c, -22, -6, 44, 12, '#4a3520');
      pxOn(c, -22, -6, 44, 3, '#5f4429');
      pxOn(c, -24, -6, 4, 12, '#3a2818');
      pxOn(c, 20, -6, 4, 12, '#3a2818');
      break;
    case 'panel':
      pxOn(c, -18, -30, 36, 44, '#1c2430');
      pxOn(c, -18, -30, 36, 6, '#3a4a5c');
      for (let i = -12; i < 18; i += 10) pxOn(c, i, -20, 4, 4, '#66e0ff');
      break;
    case 'strut':
      pxOn(c, -4, -46, 8, 46, '#2a3038');
      pxOn(c, -14, -46, 28, 8, '#3a424c');
      pxOn(c, -4, -46, 8, 8, '#ffcc00');
      break;
  }
  c.restore();
}

/* ------------------------------------------------------------------ */
/* CHARACTER / ZOMBIE SPRITE DRAWING                                    */
/* ------------------------------------------------------------------ */
function drawPlayer(c, sx, sy, aimAngle, walkPhase, hitFlash, accentColor) {
  const accent = accentColor || '#ffcc00';
  c.save();
  c.translate(sx, sy);
  const bob = Math.sin(walkPhase) * 2;
  // shadow
  c.fillStyle = 'rgba(0,0,0,0.4)';
  c.beginPath(); c.ellipse(0, 16, 12, 5, 0, 0, TAU); c.fill();
  // legs
  pxOn(c, -7, 2 + bob, 5, 12, '#111');
  pxOn(c, 2, 2 - bob, 5, 12, '#111');
  pxOn(c, -7, 12 + bob, 5, 3, accent);
  pxOn(c, 2, 12 - bob, 5, 3, accent);
  // body
  pxOn(c, -9, -12, 18, 18, hitFlash ? '#ff5555' : '#161616');
  pxOn(c, -9, -12, 18, 4, accent);
  pxOn(c, -3, -6, 6, 6, '#f2c48a');
  // AC chest logo
  c.fillStyle = accent;
  c.font = 'bold 7px monospace';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('AC', 0, -8);
  // head
  pxOn(c, -6, -24, 12, 12, '#f2c48a');
  pxOn(c, -7, -27, 14, 8, '#1a1208');
  // gun arm pointing toward aim
  c.save();
  c.rotate(aimAngle);
  pxOn(c, 0, -3, 18, 5, '#2b2b2b');
  pxOn(c, 14, -4, 5, 7, '#444');
  c.restore();
  c.restore();
}

function drawZombie(c, z, sx, sy) {
  const def = ZOMBIE_TYPES[z.type];
  c.save();
  c.globalAlpha = def.cloak ? clamp(z.cloakAlpha, 0.15, 1) : 1;
  c.translate(sx, sy);
  const r = def.radius * z.scale;
  c.fillStyle = 'rgba(0,0,0,0.35)';
  c.beginPath(); c.ellipse(0, r * 0.75, r * 0.9, r * 0.35, 0, 0, TAU); c.fill();
  const wob = Math.sin(z.animPhase) * (r * 0.08);
  // body
  const bodyColor = z.hitFlash > 0 ? '#ffffff' : def.color;
  pxOn(c, -r * 0.6, -r * 0.5 + wob, r * 1.2, r * 1.1, bodyColor);
  pxOn(c, -r * 0.6, -r * 0.5 + wob, r * 1.2, r * 0.25, def.dark);
  // head
  pxOn(c, -r * 0.4, -r * 1.1 + wob, r * 0.8, r * 0.7, bodyColor);
  pxOn(c, -r * 0.35, -r * 0.9 + wob, r * 0.18, r * 0.18, '#8b0000');
  pxOn(c, r * 0.15, -r * 0.9 + wob, r * 0.18, r * 0.18, '#8b0000');
  // limbs
  pxOn(c, -r * 0.85, -r * 0.3 + wob, r * 0.28, r * 0.7, def.dark);
  pxOn(c, r * 0.55, -r * 0.3 - wob, r * 0.28, r * 0.7, def.dark);
  if (def.armor) {
    c.strokeStyle = '#999'; c.lineWidth = 2;
    c.strokeRect(-r * 0.6, -r * 0.5 + wob, r * 1.2, r * 1.1);
  }
  if (z.isBoss) {
    ctx.fillStyle = '#fff';
  }
  // health bar above head
  c.globalAlpha = 1;
  const barW = Math.max(20, r * 1.3);
  const barX = -barW / 2, barY = -r * 1.1 - 10 - wob;
  c.fillStyle = 'rgba(0,0,0,0.6)';
  c.fillRect(barX - 1, barY - 1, barW + 2, 5);
  const hpPct = clamp(z.hp / (z.maxHp || def.hp), 0, 1);
  c.fillStyle = hpPct > 0.5 ? '#7cff6b' : (hpPct > 0.25 ? '#ffcc00' : '#ff3b3b');
  c.fillRect(barX, barY, barW * hpPct, 3);
  c.restore();
  z.hitFlash = Math.max(0, z.hitFlash - 1);
}

/* ------------------------------------------------------------------ */
/* MENU BACKGROUND (static post-apocalyptic pixel scene)                */
/* ------------------------------------------------------------------ */
let menuProps = null;
function drawMenuBackground() {
  const w = menuCanvas.width, h = menuCanvas.height;
  if (!menuProps) {
    menuProps = [];
    for (let i = 0; i < 60; i++) {
      menuProps.push({
        type: choice(['barrel', 'crate', 'car', 'fence', 'light', 'sign', 'stripe', 'aclogo', 'tree', 'barrier']),
        x: rand(0, w), y: rand(h * 0.45, h)
      });
    }
    menuProps.sort((a, b) => a.y - b.y);
  }
  const grad = mctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#0d0d12');
  grad.addColorStop(1, '#1a1a1a');
  mctx.fillStyle = grad;
  mctx.fillRect(0, 0, w, h);
  // road
  mctx.fillStyle = '#232323';
  mctx.fillRect(0, h * 0.55, w, h * 0.45);
  for (let x = -50; x < w + 50; x += 60) {
    mctx.fillStyle = 'rgba(0,0,0,0.25)';
    mctx.fillRect(x, h * 0.55, 30, h * 0.45);
  }
  // buildings silhouettes
  mctx.fillStyle = '#141418';
  let bx = 0;
  let seedIdx = 0;
  while (bx < w) {
    const bw = 60 + (seedIdx * 37) % 90;
    const bh = 120 + (seedIdx * 53) % 220;
    mctx.fillRect(bx, h * 0.55 - bh, bw, bh);
    mctx.fillStyle = '#1f1f26';
    for (let wy = h * 0.55 - bh + 10; wy < h * 0.55 - 10; wy += 22) {
      for (let wx = bx + 8; wx < bx + bw - 8; wx += 18) {
        mctx.fillStyle = ((wx + wy) % 53 < 20) ? '#3a3a1a' : '#101014';
        mctx.fillRect(wx, wy, 10, 12);
      }
    }
    mctx.fillStyle = '#141418';
    bx += bw + 4;
    seedIdx++;
  }
  for (const p of menuProps) drawProp(mctx, p, p.x, p.y);
}

/* ------------------------------------------------------------------ */
/* GAME STATE                                                          */
/* ------------------------------------------------------------------ */
let state = 'menu'; // menu, howto, settings, playing, paused, levelup, gameover, victory
let elapsedTime = 0; // survival time in seconds
let lastTs = 0;
let shakeAmt = 0;
let shakeEnabled = settingsData.shake;
let graphicsQuality = settingsData.graphics; // 'low' | 'medium' | 'high'

let GAME_LENGTH = settingsData.gameLength; // survival duration in seconds (adjustable in Settings)
let difficultyMult = settingsData.difficultyMult; // adjustable in Settings (0.5 - 2.0)

let player, bulletPool, zombiePool, particlePool, hazardPool, projPool;
let camX = 0, camY = 0;
let waveNumber = 1, waveTimer = 0, waveIntervalBase = 30;
let toSpawnThisWave = 0, spawnCooldown = 0;
let bossActive = null;
let bossesDefeated = 0;
let zombiesKilled = 0;
let bannerTimer = 0, bannerText = '';
let bossWarnTimer = 0, bossWarnStage = 0;
let wavePauseForBoss = false;
let score = 0;
let runXpEarned = 0;
let arenaLayoutProps = [];

function equippedArmorValue() {
  const id = saveData.equippedArmor;
  if (!id) return 0;
  const a = ARMOR_ITEMS.find(a => a.id === id);
  return a ? a.armor : 0;
}
function newPlayer() {
  const baseHp = 100 + (saveData.hpBonus || 0);
  const p = {
    x: WORLD_W / 2, y: WORLD_H / 2,
    hp: baseHp, maxHp: baseHp,
    armor: equippedArmorValue(),
    baseDamageMult: 1, fireRateMult: 1, speedMult: 1, critBonus: 0,
    magSizeMult: 1, reloadSpeedMult: 1, bulletSpeedMult: 1, xpGainMult: 1,
    speed: 190,
    level: 1, xp: 0, xpToNext: 200,
    weapons: [0],
    equipSlots: [0, null, null, null, null],
    activeSlot: 0,
    ammo: {}, reloading: {}, reloadEnd: {},
    lastShot: 0,
    walkPhase: 0,
    hitFlash: 0,
    abilityCooldown: 0, abilityActive: 0, activeAbilityId: null,
    dodgeCooldown: 0, dodgeInvuln: 0, dodgeTimer: 0, dodgeDirX: 0, dodgeDirY: 0,
    freezeFieldActive: 0,
    dodgeCdMult: 1, abilityCdMult: 1
  };
  applySkillTreeToPlayer(p);
  return p;
}

function makeBulletPool(n) {
  const arr = [];
  for (let i = 0; i < n; i++) arr.push({ active: false });
  return arr;
}
function makeZombiePool(n) {
  const arr = [];
  for (let i = 0; i < n; i++) arr.push({ active: false, hitFlash: 0 });
  return arr;
}
function makeParticlePool(n) {
  const arr = [];
  for (let i = 0; i < n; i++) arr.push({ active: false });
  return arr;
}
function makeHazardPool(n) {
  const arr = [];
  for (let i = 0; i < n; i++) arr.push({ active: false });
  return arr;
}
function makeProjPool(n) {
  const arr = [];
  for (let i = 0; i < n; i++) arr.push({ active: false });
  return arr;
}

const MAX_BULLETS = 260, MAX_ZOMBIES = 50, MAX_PARTICLES = 260, MAX_HAZARDS = 20, MAX_PROJ = 20;

const HOTBAR_SIZE = 5;
function applyPurchasedLoadout() {
  const purchased = (saveData.purchasedWeapons || []).filter(id => id !== 0 && WEAPONS[id]);
  player.weapons = [0, ...purchased];
  const slots = new Array(HOTBAR_SIZE).fill(null);
  let idx = 0;
  for (const wid of purchased) { if (idx >= HOTBAR_SIZE) break; slots[idx] = wid; idx++; }
  if (idx < HOTBAR_SIZE) slots[idx] = 0;
  player.equipSlots = slots;
  player.activeSlot = 0;
}

function resetGame() {
  player = newPlayer();
  for (const w of WEAPONS) { player.ammo[w.id] = w.mag; player.reloading[w.id] = false; }
  applyPurchasedLoadout();
  for (const wid of player.weapons) { player.ammo[wid] = effectiveMag(WEAPONS[wid]); }
  bulletPool = makeBulletPool(MAX_BULLETS);
  zombiePool = makeZombiePool(MAX_ZOMBIES);
  particlePool = makeParticlePool(MAX_PARTICLES);
  hazardPool = makeHazardPool(MAX_HAZARDS);
  projPool = makeProjPool(MAX_PROJ);
  elapsedTime = 0;
  waveNumber = 1; waveTimer = 0;
  toSpawnThisWave = 0; spawnCooldown = 0;
  bossActive = null; bossesDefeated = 0; zombiesKilled = 0;
  score = 0;
  runXpEarned = 0;
  bannerTimer = 1.6; bannerText = 'WAVE 1';
  bossWarnTimer = 0; bossWarnStage = 0;
  wavePauseForBoss = false;
  bloodDecals = [];
  ringPool = [];
  damageNumbers = [];
  hitMarkerTimer = 0;
  arenaLayoutProps = generateProps(130, WORLD_W, WORLD_H, 230, currentBiome().propTypes);
  computeBossWaves();
  startWaveSpawns(1);
}

/* ------------------------------------------------------------------ */
/* WEAPON HELPERS                                                      */
/* ------------------------------------------------------------------ */
function activeWeaponId() {
  const id = player.equipSlots[player.activeSlot];
  return (id === null || id === undefined) ? player.equipSlots.find(x => x !== null) : id;
}
function activeWeapon() { return WEAPONS[activeWeaponId()]; }

function effectiveMag(w) { return Math.max(1, Math.round(w.mag * player.magSizeMult)); }
function effectiveFireRate(w) { return Math.max(30, w.fireRate / player.fireRateMult); }
function effectiveReload(w) { return Math.max(200, w.reload / player.reloadSpeedMult); }
function effectiveDamage(w) {
  let mult = player.baseDamageMult;
  if (player.abilityActive > 0 && player.activeAbilityId === 'damage') mult *= 2;
  return w.dmg * mult;
}
function effectiveBulletSpeed(w) { return w.bulletSpeed * player.bulletSpeedMult; }
function effectiveCrit(w) { return w.crit + player.critBonus; }

function switchToSlot(i) {
  if (player.equipSlots[i] !== null && player.equipSlots[i] !== undefined) {
    player.activeSlot = i;
  }
}
function cycleWeapon(dir) {
  dir = dir || 1;
  for (let n = 1; n <= HOTBAR_SIZE; n++) {
    const idx = ((player.activeSlot + dir * n) % HOTBAR_SIZE + HOTBAR_SIZE) % HOTBAR_SIZE;
    if (player.equipSlots[idx] !== null) { player.activeSlot = idx; return; }
  }
}
function grantWeapon(weaponId) {
  if (player.weapons.includes(weaponId)) return;
  player.weapons.push(weaponId);
  const emptySlot = player.equipSlots.findIndex(s => s === null);
  if (emptySlot !== -1) player.equipSlots[emptySlot] = weaponId;
  else player.equipSlots[player.activeSlot] = weaponId;
  player.ammo[weaponId] = effectiveMag(WEAPONS[weaponId]);
}

function tryReload() {
  const wid = activeWeaponId();
  const w = WEAPONS[wid];
  if (player.reloading[wid]) return;
  if (player.ammo[wid] >= effectiveMag(w)) return;
  player.reloading[wid] = true;
  player.reloadEnd[wid] = performance.now() + effectiveReload(w);
  AudioEngine.reloadClick();
}

function equippedAbilityDef() {
  const id = saveData.equippedAbility || 'sprint';
  return SPECIAL_ABILITIES.find(a => a.id === id) || SPECIAL_ABILITIES[0];
}
function useAbility() {
  if (player.abilityCooldown > 0) return;
  const ab = equippedAbilityDef();
  player.activeAbilityId = ab.id;
  player.abilityActive = ab.duration;
  player.abilityCooldown = ab.cooldown * (player.abilityCdMult || 1);
  if (ab.id === 'freeze') player.freezeFieldActive = ab.duration;
  if (ab.id === 'overclock') { const wid = activeWeaponId(); player.ammo[wid] = effectiveMag(WEAPONS[wid]); player.reloading[wid] = false; }
  spawnBanner(ab.name + '!', 0.9);
  AudioEngine.levelUp();
}

/* Dodge roll: always available, free, short cooldown - separate from the
   purchased ability slot. Space bar (or the mobile ABL-hold is used for
   the main ability; dodge is keyboard/space only by design). */
const DODGE_COOLDOWN = 3;
const DODGE_DURATION = 0.18;
const DODGE_SPEED = 900;
function tryDodge() {
  if (state !== 'playing') return;
  if (player.dodgeCooldown > 0) return;
  let mx = 0, my = 0;
  if (keys['KeyW']) my -= 1;
  if (keys['KeyS']) my += 1;
  if (keys['KeyA']) mx -= 1;
  if (keys['KeyD']) mx += 1;
  if (isTouchDevice) { mx += joyVec.x; my += joyVec.y; }
  const len = Math.hypot(mx, my);
  if (len > 0.01) { mx /= len; my /= len; }
  else { const a = player.lastAim || 0; mx = Math.cos(a); my = Math.sin(a); }
  player.dodgeDirX = mx; player.dodgeDirY = my;
  player.dodgeTimer = DODGE_DURATION;
  player.dodgeInvuln = DODGE_DURATION + 0.15;
  player.dodgeCooldown = DODGE_COOLDOWN * (player.dodgeCdMult || 1);
  AudioEngine.click();
}

/* ------------------------------------------------------------------ */
/* SHOOTING                                                             */
/* ------------------------------------------------------------------ */
function fireWeapon(aimAngle) {
  const wid = activeWeaponId();
  const w = WEAPONS[wid];
  const now = performance.now();
  const overclock = player.abilityActive > 0 && player.activeAbilityId === 'overclock';
  if (!overclock) {
    if (player.reloading[wid]) return;
    if (player.ammo[wid] <= 0) { tryReload(); return; }
  }
  let rate = effectiveFireRate(w);
  if (now - player.lastShot < rate) return;
  player.lastShot = now;
  if (!overclock) player.ammo[wid]--;
  const dmg = effectiveDamage(w);
  const bSpeed = effectiveBulletSpeed(w);
  for (let p = 0; p < w.pellets; p++) {
    const spread = (Math.random() - 0.5) * 2 * w.spread;
    const a = aimAngle + spread;
    spawnBullet(player.x, player.y, a, dmg, bSpeed, w);
  }
  spawnMuzzleFlash(player.x, player.y, aimAngle, w);
  AudioEngine.shoot(wid);
  if (!overclock && player.ammo[wid] <= 0) tryReload();
}

function spawnBullet(x, y, angle, dmg, speed, w) {
  const b = bulletPool.find(b => !b.active);
  if (!b) return;
  b.active = true;
  b.x = x + Math.cos(angle) * 20;
  b.y = y + Math.sin(angle) * 20;
  b.vx = Math.cos(angle) * speed;
  b.vy = Math.sin(angle) * speed;
  b.dmg = dmg;
  b.range = w.range;
  b.traveled = 0;
  b.piercing = !!w.piercing;
  b.splash = w.splash || 0;
  b.crit = Math.random() < effectiveCrit(w);
  if (b.crit) b.dmg *= 2;
  b.color = w.trailColor;
  b.glow = !!w.glow;
  b.fire = !!w.fire;
  b.hitSet = b.hitSet || new Set();
  b.hitSet.clear();
  b.fromEnemy = false;
}

function spawnEnemyProjectile(x, y, angle, dmg, speed, ptype) {
  const p = projPool.find(p => !p.active);
  if (!p) return;
  p.active = true;
  p.x = x; p.y = y;
  p.vx = Math.cos(angle) * speed;
  p.vy = Math.sin(angle) * speed;
  p.dmg = dmg;
  p.life = 3;
  p.ptype = ptype || 'plasma';
}

/* ------------------------------------------------------------------ */
/* GRAPHICS QUALITY                                                     */
/* ------------------------------------------------------------------ */
/* Controls particle density, blood decals, and glow/light rendering.
   'low' keeps things cheap for weak devices; 'high' is full spectacle. */
function qualityMult() {
  return graphicsQuality === 'low' ? 0.35 : (graphicsQuality === 'medium' ? 0.7 : 1.25);
}
function glowEnabled() { return graphicsQuality !== 'low'; }
function decalsEnabled() { return graphicsQuality !== 'low'; }
function qN(n) { return Math.max(1, Math.round(n * qualityMult())); }

/* ------------------------------------------------------------------ */
/* PARTICLES / EFFECTS                                                  */
/* ------------------------------------------------------------------ */
function spawnParticle(x, y, vx, vy, color, life, size, glow) {
  const pt = particlePool.find(p => !p.active);
  if (!pt) return;
  pt.active = true;
  pt.x = x; pt.y = y; pt.vx = vx; pt.vy = vy;
  pt.color = color; pt.life = life; pt.maxLife = life; pt.size = size;
  pt.glow = !!glow && glowEnabled();
}
function spawnMuzzleFlash(x, y, angle, w) {
  const n = qN(w && w.glow ? 5 : 3);
  for (let i = 0; i < n; i++) {
    spawnParticle(x + Math.cos(angle) * 22, y + Math.sin(angle) * 22,
      Math.cos(angle) * rand(50, 120), Math.sin(angle) * rand(50, 120),
      (w && w.glow) ? '#8ff5ff' : '#ffe680', 0.12, 4);
  }
  if (glowEnabled()) {
    spawnParticle(x + Math.cos(angle) * 20, y + Math.sin(angle) * 20, 0, 0,
      (w && w.glow) ? 'rgba(120,240,255,0.9)' : 'rgba(255,220,120,0.85)', 0.1, 26, true);
  }
}
/* Ground blood decals: persistent-ish splats so the arena visibly gets
   gorier as a fight drags on, capped so it never balloons memory. */
let bloodDecals = [];
const MAX_BLOOD_DECALS = 160;
function spawnBloodDecal(x, y, color) {
  if (!decalsEnabled()) return;
  bloodDecals.push({ x, y, r: rand(6, 16), color: color || '#4a0000', a: rand(0.35, 0.6) });
  if (bloodDecals.length > MAX_BLOOD_DECALS) bloodDecals.splice(0, bloodDecals.length - MAX_BLOOD_DECALS);
}
function spawnBlood(x, y, color) {
  const n = qN(14);
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU);
    spawnParticle(x, y, Math.cos(a) * rand(30, 180), Math.sin(a) * rand(30, 180), color || '#8b0000', rand(0.3, 0.65), rand(2, 5));
  }
  for (let i = 0; i < qN(2); i++) spawnBloodDecal(x + rand(-14, 14), y + rand(-14, 14), color);
}
/* Expanding ring shockwave, used for boss slams / teleports / explosions. */
let ringPool = [];
const MAX_RINGS = 24;
function spawnRing(x, y, color, maxRadius, life) {
  const r = ringPool.find(r => !r.active);
  const ring = r || { active: false };
  if (!r && ringPool.length < MAX_RINGS) ringPool.push(ring);
  else if (!r) return;
  ring.active = true; ring.x = x; ring.y = y; ring.color = color;
  ring.maxRadius = maxRadius; ring.life = life; ring.maxLife = life;
}
function updateRings(dt) {
  for (const r of ringPool) {
    if (!r.active) continue;
    r.life -= dt;
    if (r.life <= 0) r.active = false;
  }
}
function spawnExplosion(x, y, big) {
  const n = qN(big ? 34 : 18);
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU);
    spawnParticle(x, y, Math.cos(a) * rand(60, 280), Math.sin(a) * rand(60, 280), choice(['#ff8c00', '#ffcc00', '#ff3b3b', '#fff2b3']), rand(0.3, 0.65), big ? 7 : 4);
  }
  if (glowEnabled()) {
    spawnParticle(x, y, 0, 0, 'rgba(255,180,60,0.95)', big ? 0.35 : 0.22, big ? 90 : 55, true);
  }
  spawnRing(x, y, big ? '#ffcc55' : '#ff9933', big ? 140 : 80, big ? 0.5 : 0.35);
  addShake(big ? 14 : 6);
  AudioEngine.explosion(big);
}
/* Boss ground-slam shockwave: visual + damages the player if caught inside. */
function bossShockwave(x, y, radius, dmg) {
  spawnExplosion(x, y, true);
  spawnRing(x, y, '#ffaa33', radius, 0.55);
  if (dist(x, y, player.x, player.y) < radius) damagePlayer(dmg);
  for (const z of zombiePool) { if (z.active && dist2(x, y, z.x, z.y) < radius * radius) damageZombie(z, dmg * 0.5, false, false); }
}
function spawnLevelUpFx(x, y) {
  const n = qN(24);
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU);
    spawnParticle(x, y, Math.cos(a) * rand(40, 160), Math.sin(a) * -Math.abs(rand(60, 200)), '#ffcc00', rand(0.5, 0.9), 4);
  }
  if (glowEnabled()) spawnParticle(x, y, 0, 0, 'rgba(255,204,0,0.8)', 0.5, 60, true);
}
function addShake(v) { if (shakeEnabled) shakeAmt = Math.min(24, shakeAmt + v); }

/* ------------------------------------------------------------------ */
/* DAMAGE NUMBERS + HITMARKER                                          */
/* ------------------------------------------------------------------ */
let damageNumbers = [];
const MAX_DMG_NUMBERS = 60;
function spawnDamageNumber(x, y, amount, crit) {
  if (damageNumbers.length >= MAX_DMG_NUMBERS) damageNumbers.shift();
  damageNumbers.push({ active: true, x: x + rand(-6, 6), y, text: (crit ? 'CRIT ' : '') + Math.round(amount), crit: !!crit, life: 0.6, maxLife: 0.6 });
}
function updateDamageNumbers(dt) {
  for (let i = damageNumbers.length - 1; i >= 0; i--) {
    const dn = damageNumbers[i];
    dn.life -= dt;
    if (dn.life <= 0) damageNumbers.splice(i, 1);
  }
}
let hitMarkerTimer = 0, hitMarkerCrit = false;
function triggerHitmarker(crit) {
  hitMarkerTimer = 0.18;
  hitMarkerCrit = !!crit;
}
function updateHitmarkerDOM() {
  const hm = el('hitmarker');
  if (!hm) return;
  if (hitMarkerTimer > 0) {
    hm.style.left = mouseX + 'px';
    hm.style.top = mouseY + 'px';
    hm.classList.toggle('crit', hitMarkerCrit);
    hm.classList.remove('hidden');
  } else {
    hm.classList.add('hidden');
  }
}

/* ------------------------------------------------------------------ */
/* MINIMAP                                                             */
/* ------------------------------------------------------------------ */
function drawMinimap() {
  if (!player) return;
  const size = 150, margin = 18;
  const mx = margin, my = canvas.height - size - margin;
  ctx.save();
  ctx.fillStyle = 'rgba(8,8,8,0.6)';
  ctx.fillRect(mx, my, size, size);
  ctx.strokeStyle = '#ffcc00';
  ctx.lineWidth = 2;
  ctx.strokeRect(mx, my, size, size);
  const scale = size / WORLD_W;
  // zombies
  for (const z of zombiePool) {
    if (!z.active) continue;
    const def = ZOMBIE_TYPES[z.type];
    const zx = mx + z.x * scale, zy = my + z.y * scale;
    ctx.fillStyle = def.cloak ? 'rgba(185,185,255,0.7)' : '#ff4444';
    ctx.fillRect(zx - 1.5, zy - 1.5, 3, 3);
  }
  // boss
  if (bossActive) {
    const bx = mx + bossActive.x * scale, by = my + bossActive.y * scale;
    ctx.fillStyle = '#cc44ff';
    ctx.beginPath(); ctx.arc(bx, by, 5, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke();
  }
  // player
  const px_ = mx + player.x * scale, py_ = my + player.y * scale;
  ctx.fillStyle = '#33ff66';
  ctx.beginPath(); ctx.arc(px_, py_, 4, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke();
  // view frustum box
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.strokeRect(mx + camX * scale, my + camY * scale, canvas.width * scale, canvas.height * scale);
  ctx.restore();
}

function spawnToxicHazard(x, y) {
  const h = hazardPool.find(h => !h.active);
  if (!h) return;
  h.active = true; h.x = x; h.y = y; h.radius = 44; h.life = 6; h.tick = 0;
}

/* ------------------------------------------------------------------ */
/* ZOMBIE SPAWNING                                                     */
/* ------------------------------------------------------------------ */
function currentDifficulty() { return (1 + (waveNumber - 1) * 0.10) * difficultyMult; }

function pickZombieType() {
  const avail = Object.entries(ZOMBIE_TYPES).filter(([k, v]) => v.minWave <= waveNumber);
  // weight walkers/runners more common, specials rarer but scale with wave
  const weights = avail.map(([k, v]) => {
    if (k === 'walker') return 30;
    if (k === 'runner') return 20;
    return 8 + Math.min(20, waveNumber);
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rand(0, total);
  for (let i = 0; i < avail.length; i++) {
    if (r < weights[i]) return avail[i][0];
    r -= weights[i];
  }
  return 'walker';
}

function aliveZombieCount() {
  let c = zombiePool.reduce((a, z) => a + (z.active ? 1 : 0), 0);
  if (bossActive) c++;
  return c;
}

function spawnZombie(type) {
  const z = zombiePool.find(z => !z.active);
  if (!z) return null;
  const def = ZOMBIE_TYPES[type];
  const diff = currentDifficulty();
  const a = rand(0, TAU);
  const spawnDist = rand(700, 950);
  z.active = true;
  z.type = type;
  z.x = clamp(player.x + Math.cos(a) * spawnDist, 30, WORLD_W - 30);
  z.y = clamp(player.y + Math.sin(a) * spawnDist, 30, WORLD_H - 30);
  z.hp = def.hp * (1 + (diff - 1) * 0.85);
  z.maxHp = z.hp;
  z.speed = def.speed * (1 + (diff - 1) * 0.18);
  z.dmg = def.dmg * (1 + (diff - 1) * 0.5);
  z.scale = 1;
  z.hitFlash = 0;
  z.animPhase = rand(0, TAU);
  z.attackCd = 0;
  z.isBoss = false;
  z.exploding = false;
  z.rangedCd = def.ranged ? rand(0.5, def.rangedCd) : 0;
  z.cloakAlpha = 1;
  z.burning = false;
  return z;
}

function startWaveSpawns(wave) {
  if (BOSS_WAVES_ACTIVE.includes(wave)) {
    toSpawnThisWave = Math.floor(6 + wave * 0.6);
    wavePauseForBoss = true;
    bossWarnStage = 1;
    bossWarnTimer = 1.6;
    AudioEngine.bossWarn();
    addShake(6);
  } else {
    toSpawnThisWave = Math.round(Math.min(8 + wave * 3, 140) * clamp(difficultyMult, 0.5, 1.8));
    wavePauseForBoss = false;
  }
  spawnCooldown = 0;
}

function updateSpawning(dt) {
  if (bossWarnStage > 0) {
    bossWarnTimer -= dt;
    if (bossWarnTimer <= 0) {
      bossWarnStage++;
      if (bossWarnStage === 2) { bossWarnTimer = 1.4; AudioEngine.bossWarn(); addShake(10); }
      else if (bossWarnStage === 3) { spawnBoss(); bossWarnStage = 0; bossWarnTimer = 0; addShake(14); }
    }
    return;
  }
  if (toSpawnThisWave <= 0) return;
  spawnCooldown -= dt;
  if (spawnCooldown <= 0 && aliveZombieCount() < MAX_ZOMBIES) {
    const diff = currentDifficulty();
    const burstSize = wavePauseForBoss ? 1 : (waveNumber > 8 ? randInt(1, 3) : 1);
    for (let i = 0; i < burstSize && toSpawnThisWave > 0 && aliveZombieCount() < MAX_ZOMBIES; i++) {
      spawnZombie(pickZombieType());
      toSpawnThisWave--;
    }
    const baseInterval = wavePauseForBoss ? 2.2 : Math.max(0.28, 1.1 - diff * 0.06);
    spawnCooldown = baseInterval;
  }
}

/* ------------------------------------------------------------------ */
/* BOSS LOGIC                                                          */
/* ------------------------------------------------------------------ */
function spawnBoss() {
  const type = choice(Object.keys(BOSS_TYPES));
  const def = BOSS_TYPES[type];
  const diff = currentDifficulty();
  const a = rand(0, TAU);
  bossActive = {
    type, x: clamp(player.x + Math.cos(a) * 500, 60, WORLD_W - 60),
    y: clamp(player.y + Math.sin(a) * 500, 60, WORLD_H - 60),
    hp: def.hp * (1 + (diff - 1) * 0.6), maxHp: def.hp * (1 + (diff - 1) * 0.6),
    dmg: def.dmg * (1 + (diff - 1) * 0.4),
    speed: def.speed,
    radius: def.radius,
    animPhase: 0,
    attackCd: 2,
    dashCd: 3,
    dashing: 0,
    spawnCd: 4,
    rangedCd: 2.5,
    hitFlash: 0,
    teleportCd: 3.5,
    teleportFlash: 0,
    slamCd: 4,
    slamWarn: 0,
    cloakAlpha: 1,
    enraged: false
  };
  spawnBanner(def.name, 1.8);
  addShake(10);
}

function updateBoss(dt) {
  const b = bossActive;
  if (!b) return;
  const def = BOSS_TYPES[b.type];
  b.animPhase += dt * 4;
  const d = dist(b.x, b.y, player.x, player.y);
  const ang = angleTo(b.x, b.y, player.x, player.y);

  // Enrage: once below 30% HP, every boss gets meaningfully more dangerous.
  if (!b.enraged && b.hp <= b.maxHp * 0.3) {
    b.enraged = true;
    b.dmg *= 1.3;
    b.speed *= 1.25;
    spawnBanner('ENRAGED!', 1.2);
    addShake(10);
  }

  let spd = b.speed;
  if (b.dashing > 0) { spd *= 3.2; b.dashing -= dt; }
  if (def.dasher) {
    b.dashCd -= dt;
    if (b.dashCd <= 0 && d < 500) { b.dashing = 0.4; b.dashCd = 3.5; }
  }

  // JUGGERNAUT ground slam: telegraphs, freezes in place, then a huge
  // radial shockwave that hurts the player if they don't back off.
  if (def.slam) {
    if (b.slamWarn > 0) {
      b.slamWarn -= dt;
      if (b.slamWarn <= 0) {
        bossShockwave(b.x, b.y, 210, b.dmg * 1.4);
        b.slamCd = b.enraged ? 3.6 : 5.2;
      }
    } else {
      b.slamCd -= dt;
      if (b.slamCd <= 0 && d < 280) {
        b.slamWarn = 0.75;
        spawnRing(b.x, b.y, '#ffaa33', 210, 0.75);
        spawnBanner('SLAM INCOMING!', 0.75);
      }
    }
  }

  // REAPER teleport: blinks next to the player at random intervals.
  if (def.teleport) {
    b.teleportCd -= dt;
    if (b.teleportCd <= 0) {
      b.teleportCd = b.enraged ? rand(2.5, 3.8) : rand(4, 6);
      const ta = rand(0, TAU);
      const td = rand(200, 360);
      b.x = clamp(player.x + Math.cos(ta) * td, 40, WORLD_W - 40);
      b.y = clamp(player.y + Math.sin(ta) * td, 40, WORLD_H - 40);
      b.teleportFlash = 12;
      spawnExplosion(b.x, b.y, false);
      spawnRing(b.x, b.y, '#cc55ff', 90, 0.4);
      addShake(6);
    }
  }

  // REAPER cloak: flickers near-invisible and moves faster while phased.
  if (def.cloak) {
    b.cloakAlpha = 0.32 + 0.68 * (0.5 + 0.5 * Math.sin(b.animPhase * 0.6));
    if (b.cloakAlpha < 0.55) spd *= 1.55;
  } else {
    b.cloakAlpha = 1;
  }

  const frozen = b.slamWarn > 0;
  if (!frozen && !(def.ranged && d < 260)) {
    b.x += Math.cos(ang) * spd * dt;
    b.y += Math.sin(ang) * spd * dt;
  }
  b.x = clamp(b.x, 40, WORLD_W - 40);
  b.y = clamp(b.y, 40, WORLD_H - 40);

  b.attackCd -= dt;
  if (d < b.radius + 26 && b.attackCd <= 0) {
    damagePlayer(b.dmg);
    b.attackCd = 1.0;
    addShake(8);
  }

  if (def.spawner) {
    b.spawnCd -= dt;
    if (b.spawnCd <= 0 && aliveZombieCount() < MAX_ZOMBIES - 3) {
      b.spawnCd = 4.5;
      for (let i = 0; i < 2; i++) {
        const a2 = rand(0, TAU);
        const z = spawnZombie(choice(['walker', 'runner']));
        if (z) { z.x = clamp(b.x + Math.cos(a2) * 60, 20, WORLD_W - 20); z.y = clamp(b.y + Math.sin(a2) * 60, 20, WORLD_H - 20); }
      }
    }
  }
  if (def.ranged) {
    b.rangedCd -= dt;
    if (b.rangedCd <= 0 && d < 700) {
      b.rangedCd = 2.6;
      spawnEnemyProjectile(b.x, b.y, ang, b.dmg * 0.6, 260);
    }
  }
  b.hitFlash = Math.max(0, b.hitFlash - 1);
  b.teleportFlash = Math.max(0, b.teleportFlash - 1);
}

function killBoss() {
  const def = BOSS_TYPES[bossActive.type];
  spawnExplosion(bossActive.x, bossActive.y, true);
  score += 500;
  gainXp(220);
  bossesDefeated++;
  spawnBanner('BOSS DEFEATED!', 1.6);
  AudioEngine.bossDefeat();
  bossActive = null;
  toSpawnThisWave = Math.max(toSpawnThisWave, 4);
  wavePauseForBoss = false;
}

/* ------------------------------------------------------------------ */
/* XP / LEVELING                                                       */
/* ------------------------------------------------------------------ */
function gainXp(amount) {
  const gained = amount * player.xpGainMult;
  player.xp += gained;
  runXpEarned += gained;
  while (player.xp >= player.xpToNext) {
    player.xp -= player.xpToNext;
    player.level++;
    player.xpToNext = Math.floor(200 + (player.level - 1) * 130);
    triggerLevelUp();
  }
}

let pendingLevelUps = 0;
function triggerLevelUp() {
  pendingLevelUps++;
  if (state === 'playing') showLevelUpScreen();
}

function randomUpgradeChoices() {
  const choices = [];
  const pool = [...UPGRADE_DEFS];
  const lockedWeapons = WEAPONS.filter(w => !player.weapons.includes(w.id));
  const offerWeapon = lockedWeapons.length > 0 && Math.random() < 0.55;
  let n = 3;
  if (offerWeapon) {
    const w = choice(lockedWeapons);
    choices.push({ type: 'weapon', weapon: w });
    n--;
    lockedWeapons.splice(lockedWeapons.indexOf(w), 1);
  }
  while (n > 0 && pool.length > 0) {
    const idx = randInt(0, pool.length - 1);
    choices.push({ type: 'stat', def: pool[idx] });
    pool.splice(idx, 1);
    n--;
  }
  // shuffle
  for (let i = choices.length - 1; i > 0; i--) {
    const j = randInt(0, i);
    [choices[i], choices[j]] = [choices[j], choices[i]];
  }
  return choices;
}

function applyUpgrade(choice) {
  if (choice.type === 'weapon') {
    grantWeapon(choice.weapon.id);
  } else {
    const key = choice.def.key;
    const lvl = player.level;
    const scale = 1 + lvl * 0.06;
    switch (key) {
      case 'damage': player.baseDamageMult += 0.12 * scale; break;
      case 'fireRate': player.fireRateMult += 0.10 * scale; break;
      case 'maxHp': { const add = Math.round(15 * scale); player.maxHp += add; player.hp += add; break; }
      case 'speed': player.speedMult += 0.08 * scale; break;
      case 'armor': player.armor += 4 * scale; break;
      case 'crit': player.critBonus += 0.04 * scale; break;
      case 'magSize': player.magSizeMult += 0.15 * scale; break;
      case 'reloadSpeed': player.reloadSpeedMult += 0.12 * scale; break;
      case 'bulletSpeed': player.bulletSpeedMult += 0.10 * scale; break;
      case 'xpGain': player.xpGainMult += 0.10 * scale; break;
    }
  }
}

/* ------------------------------------------------------------------ */
/* DAMAGE                                                              */
/* ------------------------------------------------------------------ */
function damagePlayer(amount) {
  if (player.dodgeInvuln > 0) return;
  if (player.abilityActive > 0 && player.activeAbilityId === 'invincible') return;
  const reduced = amount * (1 - clamp(player.armor / (player.armor + 100), 0, 0.75));
  player.hp -= reduced;
  player.hitFlash = 8;
  addShake(4);
  AudioEngine.playerHurt();
  if (player.hp <= 0) {
    player.hp = 0;
    endGame(false);
  }
}

function damageZombie(z, dmg, crit, showMarker) {
  const def = ZOMBIE_TYPES[z.type];
  let d = dmg;
  if (def.armor) d *= (1 - def.armor);
  z.hp -= d;
  z.hitFlash = 6;
  spawnBlood(z.x, z.y, '#8b0000');
  AudioEngine.hit();
  spawnDamageNumber(z.x, z.y - def.radius, d, crit);
  if (showMarker) triggerHitmarker(crit);
  if (z.hp <= 0) killZombie(z);
}

function spawnDeathFx(z) {
  const def = ZOMBIE_TYPES[z.type];
  const n = qN(1);
  if (z.burning) {
    // FIRE DEATH: charring ash + embers, no big gore spray
    for (let i = 0; i < qN(16); i++) {
      const a = rand(0, TAU);
      spawnParticle(z.x, z.y, Math.cos(a) * rand(20, 90), Math.sin(a) * rand(20, 90) - 30, choice(['#ff8c00', '#ff3b3b', '#4a2a1a']), rand(0.4, 0.8), rand(3, 6), true);
    }
    spawnBloodDecal(z.x, z.y, '#1a1008');
    AudioEngine.explosion(false);
  } else if (def.armor) {
    // ARMORED: metal sparks + gore
    for (let i = 0; i < qN(12); i++) {
      const a = rand(0, TAU);
      spawnParticle(z.x, z.y, Math.cos(a) * rand(60, 220), Math.sin(a) * rand(60, 220), choice(['#dddddd', '#999999', '#ffcc00']), rand(0.25, 0.5), rand(2, 4), true);
    }
    spawnBlood(z.x, z.y, '#5c0000');
  } else if (def.toxic) {
    // TOXIC: dissolves into a green vapor cloud
    for (let i = 0; i < qN(20); i++) {
      const a = rand(0, TAU);
      spawnParticle(z.x, z.y, Math.cos(a) * rand(10, 60), Math.sin(a) * rand(10, 60) - 20, '#7fff5a', rand(0.5, 1.0), rand(4, 9), true);
    }
    spawnBloodDecal(z.x, z.y, '#1a3a0a');
  } else if (Math.random() < 0.45) {
    // DISMEMBERMENT: chunky gib particles flung further & bigger than normal blood
    for (let i = 0; i < qN(10); i++) {
      const a = rand(0, TAU);
      spawnParticle(z.x, z.y, Math.cos(a) * rand(90, 260), Math.sin(a) * rand(90, 260), choice(['#8b0000', '#5c0000', '#3a2a1a']), rand(0.4, 0.75), rand(4, 8));
    }
    spawnBlood(z.x, z.y, '#5c0000');
    for (let i = 0; i < qN(3); i++) spawnBloodDecal(z.x + rand(-26, 26), z.y + rand(-26, 26), '#4a0000');
  } else {
    // default gore spray
    spawnBlood(z.x, z.y, '#5c0000');
  }
}

function killZombie(z) {
  z.active = false;
  zombiesKilled++;
  const def = ZOMBIE_TYPES[z.type];
  score += def.score;
  gainXp(def.xp);
  spawnDeathFx(z);
  AudioEngine.zombieDeath();
  if (def.toxic) spawnToxicHazard(z.x, z.y);
  if (def.exploder) {
    spawnExplosion(z.x, z.y, false);
  }
  if (player.abilityActive > 0 && player.activeAbilityId === 'vampire') {
    player.hp = Math.min(player.maxHp, player.hp + 8);
  }
}

function damageBoss(dmg, crit, showMarker) {
  const b = bossActive;
  if (!b) return;
  const def = BOSS_TYPES[b.type];
  let d = dmg;
  if (def.armor) d *= (1 - def.armor);
  b.hp -= d;
  b.hitFlash = 6;
  spawnBlood(b.x, b.y, '#5c0000');
  AudioEngine.hit();
  spawnDamageNumber(b.x, b.y - b.radius, d, crit);
  if (showMarker) triggerHitmarker(crit);
  if (b.hp <= 0) killBoss();
}

/* ------------------------------------------------------------------ */
/* UPDATE LOOP                                                         */
/* ------------------------------------------------------------------ */
function updatePlayerMovement(dt) {
  if (player.dodgeTimer > 0) {
    player.x += player.dodgeDirX * DODGE_SPEED * dt;
    player.y += player.dodgeDirY * DODGE_SPEED * dt;
    player.dodgeTimer -= dt;
    player.x = clamp(player.x, 10, WORLD_W - 10);
    player.y = clamp(player.y, 10, WORLD_H - 10);
    return;
  }
  let mx = 0, my = 0;
  if (keys['KeyW']) my -= 1;
  if (keys['KeyS']) my += 1;
  if (keys['KeyA']) mx -= 1;
  if (keys['KeyD']) mx += 1;
  if (isTouchDevice) { mx += joyVec.x; my += joyVec.y; }
  const len = Math.hypot(mx, my);
  if (len > 0.001) {
    mx /= Math.max(len, 1); my /= Math.max(len, 1);
    let spd = player.speed * player.speedMult;
    if (player.abilityActive > 0 && player.activeAbilityId === 'sprint') spd *= 2.5;
    player.x += mx * spd * dt;
    player.y += my * spd * dt;
    player.walkPhase += dt * 10;
  }
  player.x = clamp(player.x, 20, WORLD_W - 20);
  player.y = clamp(player.y, 20, WORLD_H - 20);
}

function getAimAngle() {
  if (isTouchDevice && mobileShooting) {
    // auto-aim nearest zombie
    let best = null, bd = Infinity;
    for (const z of zombiePool) {
      if (!z.active) continue;
      const d = dist2(player.x, player.y, z.x, z.y);
      if (d < bd) { bd = d; best = z; }
    }
    if (bossActive) {
      const d = dist2(player.x, player.y, bossActive.x, bossActive.y);
      if (d < bd) best = bossActive;
    }
    if (best) return angleTo(player.x, player.y, best.x, best.y);
    return player.walkPhase;
  }
  const wx = mouseX + camX, wy = mouseY + camY;
  return angleTo(player.x, player.y, wx, wy);
}

function updateShooting(dt, aimAngle) {
  const shooting = isTouchDevice ? mobileShooting : mouseDown;
  if (shooting) fireWeapon(aimAngle);
  const wid = activeWeaponId();
  const w = WEAPONS[wid];
  if (player.reloading[wid] && performance.now() >= player.reloadEnd[wid]) {
    player.reloading[wid] = false;
    player.ammo[wid] = effectiveMag(w);
  }
}

function updateBullets(dt) {
  for (const b of bulletPool) {
    if (!b.active) continue;
    b.x += b.vx * dt; b.y += b.vy * dt;
    b.traveled += Math.hypot(b.vx * dt, b.vy * dt);
    if (b.traveled > b.range) { b.active = false; continue; }
    if (b.x < 0 || b.x > WORLD_W || b.y < 0 || b.y > WORLD_H) { b.active = false; continue; }
    let hit = false;
    for (const z of zombiePool) {
      if (!z.active || b.hitSet.has(z)) continue;
      const def = ZOMBIE_TYPES[z.type];
      if (dist2(b.x, b.y, z.x, z.y) < (def.radius * 0.8) * (def.radius * 0.8)) {
        damageZombie(z, b.dmg, b.crit, true);
        if (b.splash) doSplash(b.x, b.y, b.splash, b.dmg * 0.6);
        if (b.fire) { z.burning = true; z.burnEnd = performance.now() + 2500; z.burnTick = 0.35; z.burnDmg = Math.max(2, b.dmg * 0.35); }
        b.hitSet.add(z);
        hit = true;
        if (!b.piercing) break;
      }
    }
    if (!hit && bossActive) {
      if (dist2(b.x, b.y, bossActive.x, bossActive.y) < (bossActive.radius * 0.85) * (bossActive.radius * 0.85)) {
        damageBoss(b.dmg, b.crit, true);
        if (b.splash) doSplash(b.x, b.y, b.splash, b.dmg * 0.6);
        hit = true;
      }
    }
    if (hit && !b.piercing) b.active = false;
  }
}

function doSplash(x, y, radius, dmg) {
  spawnExplosion(x, y, radius > 60);
  for (const z of zombiePool) {
    if (!z.active) continue;
    if (dist2(x, y, z.x, z.y) < radius * radius) damageZombie(z, dmg, false, false);
  }
  if (bossActive && dist2(x, y, bossActive.x, bossActive.y) < radius * radius) damageBoss(dmg, false, false);
}

function updateZombies(dt) {
  const freezeOn = player.freezeFieldActive > 0;
  for (const z of zombiePool) {
    if (!z.active) continue;
    z.animPhase += dt * 8;
    const def = ZOMBIE_TYPES[z.type];
    if (z.burning) {
      z.burnTick -= dt;
      if (z.burnTick <= 0) { z.burnTick = 0.35; damageZombie(z, z.burnDmg, false, false); spawnParticle(z.x, z.y, rand(-20, 20), rand(-40, -10), '#ff9433', 0.35, 3, true); }
      if (performance.now() > z.burnEnd) z.burning = false;
      if (!z.active) continue;
    }
    const d = dist(z.x, z.y, player.x, player.y);
    const ang = angleTo(z.x, z.y, player.x, player.y);
    if (def.exploder && d < 34) {
      damagePlayer(z.dmg > 0 ? z.dmg : 22);
      spawnExplosion(z.x, z.y, false);
      z.active = false;
      zombiesKilled++;
      score += def.score;
      gainXp(def.xp);
      continue;
    }
    // SPITTER: keeps its distance and lobs acid globs instead of closing in
    if (def.ranged) {
      z.rangedCd -= dt;
      const preferredRange = def.rangedRange * 0.55;
      if (d < preferredRange - 40) {
        z.x -= Math.cos(ang) * z.speed * spdMultFor(freezeOn) * dt; // back off
        z.y -= Math.sin(ang) * z.speed * spdMultFor(freezeOn) * dt;
      } else if (d > def.rangedRange) {
        z.x += Math.cos(ang) * z.speed * spdMultFor(freezeOn) * dt;
        z.y += Math.sin(ang) * z.speed * spdMultFor(freezeOn) * dt;
      }
      if (z.rangedCd <= 0 && d < def.rangedRange) {
        z.rangedCd = def.rangedCd;
        spawnEnemyProjectile(z.x, z.y, ang, z.dmg, 340, 'acid');
      }
      z.x = clamp(z.x, 10, WORLD_W - 10);
      z.y = clamp(z.y, 10, WORLD_H - 10);
      continue;
    }
    // WRAITH: flickers translucent/near-invisible and speeds up while phased
    if (def.cloak) {
      z.cloakAlpha = 0.22 + 0.78 * (0.5 + 0.5 * Math.sin(z.animPhase * 0.7));
    }
    const cloakSpeedMult = (def.cloak && z.cloakAlpha < 0.5) ? 1.6 : 1;
    const spdMult = spdMultFor(freezeOn) * cloakSpeedMult;
    if (d > def.radius + 16) {
      z.x += Math.cos(ang) * z.speed * spdMult * dt;
      z.y += Math.sin(ang) * z.speed * spdMult * dt;
    } else {
      z.attackCd -= dt;
      if (z.attackCd <= 0) {
        damagePlayer(z.dmg);
        z.attackCd = 0.85;
      }
    }
    z.x = clamp(z.x, 10, WORLD_W - 10);
    z.y = clamp(z.y, 10, WORLD_H - 10);
  }
}
function spdMultFor(freezeOn) { return freezeOn ? 0.35 : 1; }

function updateHazards(dt) {
  for (const h of hazardPool) {
    if (!h.active) continue;
    h.life -= dt;
    h.tick -= dt;
    if (h.life <= 0) { h.active = false; continue; }
    if (dist(h.x, h.y, player.x, player.y) < h.radius && h.tick <= 0) {
      damagePlayer(4);
      h.tick = 0.5;
    }
  }
}

function updateProjectiles(dt) {
  for (const p of projPool) {
    if (!p.active) continue;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) { p.active = false; continue; }
    if (dist(p.x, p.y, player.x, player.y) < 20) {
      damagePlayer(p.dmg);
      if (p.ptype === 'acid') spawnToxicHazard(p.x, p.y);
      p.active = false;
    }
  }
}

function updateParticles(dt) {
  for (const pt of particlePool) {
    if (!pt.active) continue;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    pt.vx *= 0.92; pt.vy *= 0.92;
    pt.life -= dt;
    if (pt.life <= 0) pt.active = false;
  }
}

function updateWaveTiming(dt) {
  const newElapsed = elapsedTime + dt;
  const oldWave = Math.floor(elapsedTime / waveIntervalBase) + 1;
  const newWave = Math.floor(newElapsed / waveIntervalBase) + 1;
  elapsedTime = newElapsed;
  if (newWave !== oldWave && newWave <= totalWavesCache + 3) {
    waveNumber = newWave;
    spawnBanner('WAVE ' + waveNumber, 1.4);
    AudioEngine.waveStart();
    startWaveSpawns(waveNumber);
  }
  if (elapsedTime >= GAME_LENGTH) {
    endGame(true);
  }
}

function spawnBanner(text, dur) {
  bannerText = text; bannerTimer = dur;
}

function update(dt) {
  if (state !== 'playing') return;
  updateWaveTiming(dt);
  updateSpawning(dt);
  updatePlayerMovement(dt);
  const aim = getAimAngle();
  player.lastAim = aim;
  updateShooting(dt, aim);
  updateBullets(dt);
  updateZombies(dt);
  updateBoss(dt);
  updateHazards(dt);
  updateProjectiles(dt);
  updateParticles(dt);
  updateRings(dt);
  updateDamageNumbers(dt);
  if (hitMarkerTimer > 0) hitMarkerTimer -= dt;
  if (bossActive) AudioEngine.startBossMusic(); else AudioEngine.startBattleMusic();
  if (bannerTimer > 0) bannerTimer -= dt;
  if (player.hitFlash > 0) player.hitFlash--;
  if (player.abilityActive > 0) player.abilityActive -= dt;
  if (player.abilityCooldown > 0) player.abilityCooldown -= dt;
  if (player.dodgeCooldown > 0) player.dodgeCooldown -= dt;
  if (player.dodgeInvuln > 0) player.dodgeInvuln -= dt;
  if (player.freezeFieldActive > 0) player.freezeFieldActive -= dt;
  shakeAmt *= 0.88;
  updateHUD();
}

/* ------------------------------------------------------------------ */
/* RENDER                                                              */
/* ------------------------------------------------------------------ */
function worldToScreen(x, y) { return [x - camX, y - camY]; }

function render() {
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  if (state === 'menu' || state === 'howto' || state === 'settings' || state === 'shop' || state === 'skilltree') return;

  camX = clamp(player.x - w / 2, 0, WORLD_W - w);
  camY = clamp(player.y - h / 2, 0, WORLD_H - h);
  let ox = 0, oy = 0;
  if (shakeAmt > 0.1) { ox = rand(-shakeAmt, shakeAmt); oy = rand(-shakeAmt, shakeAmt); }

  ctx.save();
  ctx.translate(ox, oy);

  // ground (biome-dependent)
  const biome = currentBiome();
  ctx.fillStyle = biome.ground;
  ctx.fillRect(-camX, -camY, WORLD_W, WORLD_H);
  ctx.fillStyle = biome.grid;
  const gridSize = 64;
  const startGX = Math.floor(camX / gridSize) * gridSize;
  const startGY = Math.floor(camY / gridSize) * gridSize;
  for (let gx = startGX; gx < camX + w + gridSize; gx += gridSize) {
    for (let gy = startGY; gy < camY + h + gridSize; gy += gridSize) {
      if (((gx / gridSize) + (gy / gridSize)) % 2 === 0) {
        ctx.fillRect(gx - camX, gy - camY, gridSize, gridSize);
      }
    }
  }
  // world border hazard stripes
  ctx.fillStyle = biome.border;
  ctx.fillRect(-camX, -camY, WORLD_W, 8);
  ctx.fillRect(-camX, WORLD_H - 8 - camY, WORLD_W, 8);
  ctx.fillRect(-camX, -camY, 8, WORLD_H);
  ctx.fillRect(WORLD_W - 8 - camX, -camY, 8, WORLD_H);

  // props (culled)
  for (const p of arenaLayoutProps) {
    const sx = p.x - camX, sy = p.y - camY;
    if (sx < -60 || sx > w + 60 || sy < -80 || sy > h + 60) continue;
    drawProp(ctx, p, sx, sy);
  }

  // blood decals (persistent gore on the ground)
  for (const bd of bloodDecals) {
    const sx = bd.x - camX, sy = bd.y - camY;
    if (sx < -20 || sx > w + 20 || sy < -20 || sy > h + 20) continue;
    ctx.globalAlpha = bd.a;
    ctx.fillStyle = bd.color;
    ctx.beginPath(); ctx.ellipse(sx, sy, bd.r, bd.r * 0.6, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }

  // hazards (toxic pools)
  for (const hz of hazardPool) {
    if (!hz.active) continue;
    const sx = hz.x - camX, sy = hz.y - camY;
    ctx.fillStyle = 'rgba(120,255,80,0.28)';
    ctx.beginPath(); ctx.arc(sx, sy, hz.radius, 0, TAU); ctx.fill();
  }

  // particles (behind characters is fine for blood, but draw after for visibility)
  // zombies
  for (const z of zombiePool) {
    if (!z.active) continue;
    const sx = z.x - camX, sy = z.y - camY;
    if (sx < -60 || sx > w + 60 || sy < -60 || sy > h + 60) continue;
    drawZombie(ctx, z, sx, sy);
  }

  // boss
  if (bossActive) drawBoss(ctx, bossActive, bossActive.x - camX, bossActive.y - camY);

  // player
  drawPlayer(ctx, player.x - camX, player.y - camY, player.lastAim || 0, player.walkPhase, player.hitFlash > 0, currentSkinColor());

  // bullets
  for (const b of bulletPool) {
    if (!b.active) continue;
    const sx = b.x - camX, sy = b.y - camY;
    if (b.glow && glowEnabled()) {
      ctx.save();
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 14;
      ctx.fillStyle = b.color;
      ctx.fillRect(sx - 4, sy - 4, 8, 8);
      ctx.restore();
    } else {
      ctx.fillStyle = b.color;
      ctx.fillRect(sx - 3, sy - 3, 6, 6);
    }
  }
  // enemy projectiles
  for (const p of projPool) {
    if (!p.active) continue;
    const sx = p.x - camX, sy = p.y - camY;
    ctx.fillStyle = p.ptype === 'acid' ? '#9fe040' : '#9aff5a';
    ctx.fillRect(sx - 4, sy - 4, 8, 8);
  }

  // particles
  for (const pt of particlePool) {
    if (!pt.active) continue;
    const sx = pt.x - camX, sy = pt.y - camY;
    ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
    if (pt.glow) {
      const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, pt.size);
      grad.addColorStop(0, pt.color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(sx, sy, pt.size, 0, TAU); ctx.fill();
    } else {
      ctx.fillStyle = pt.color;
      ctx.fillRect(sx - pt.size / 2, sy - pt.size / 2, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;
  }

  // shockwave rings (boss slams, teleports, explosions)
  for (const r of ringPool) {
    if (!r.active) continue;
    const sx = r.x - camX, sy = r.y - camY;
    const t = 1 - clamp(r.life / r.maxLife, 0, 1);
    ctx.globalAlpha = clamp(r.life / r.maxLife, 0, 1) * 0.8;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(sx, sy, r.maxRadius * t, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // biome ambient light wash (screen-space, drawn last inside world transform)
  if (biome.ambient && biome.ambient !== 'rgba(0,0,0,0)') {
    ctx.fillStyle = biome.ambient;
    ctx.fillRect(-camX, -camY, WORLD_W, WORLD_H);
  }

  // floating damage numbers (world space)
  for (const dn of damageNumbers) {
    if (!dn.active) continue;
    const sx = dn.x - camX, sy = dn.y - camY - (1 - dn.life / dn.maxLife) * 34;
    ctx.globalAlpha = clamp(dn.life / dn.maxLife, 0, 1);
    ctx.font = dn.crit ? 'bold 15px monospace' : 'bold 11px monospace';
    ctx.fillStyle = dn.crit ? '#ff3b3b' : '#ffe680';
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.lineWidth = 3;
    ctx.strokeText(dn.text, sx, sy);
    ctx.fillText(dn.text, sx, sy);
    ctx.globalAlpha = 1;
  }

  ctx.restore();

  // ---- screen-space overlays (unaffected by camera shake) ----
  if (state === 'playing' || state === 'paused' || state === 'levelup') drawMinimap();
  if (state === 'playing') drawCrosshair();
  updateHitmarkerDOM();
}

/* ------------------------------------------------------------------ */
/* CROSSHAIR (follows the mouse / aim point, replaces the OS cursor)   */
/* ------------------------------------------------------------------ */
function drawCrosshair() {
  const x = mouseX, y = mouseY;
  ctx.save();
  ctx.strokeStyle = '#ff3b3b';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, 12, 0, TAU); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 19, y); ctx.lineTo(x - 6, y);
  ctx.moveTo(x + 6, y); ctx.lineTo(x + 19, y);
  ctx.moveTo(x, y - 19); ctx.lineTo(x, y - 6);
  ctx.moveTo(x, y + 6); ctx.lineTo(x, y + 19);
  ctx.stroke();
  ctx.fillStyle = '#ff3b3b';
  ctx.beginPath(); ctx.arc(x, y, 1.6, 0, TAU); ctx.fill();
  ctx.restore();
}

function drawBoss(c, b, sx, sy) {
  const def = BOSS_TYPES[b.type];
  c.save();
  c.globalAlpha = b.cloakAlpha !== undefined ? b.cloakAlpha : 1;
  c.translate(sx, sy);
  c.fillStyle = 'rgba(0,0,0,0.4)';
  c.beginPath(); c.ellipse(0, b.radius * 0.8, b.radius, b.radius * 0.35, 0, 0, TAU); c.fill();
  const wob = Math.sin(b.animPhase) * 3;
  const color = b.hitFlash > 0 ? '#fff' : (b.teleportFlash > 0 ? '#e0aaff' : def.color);
  pxOn(c, -b.radius, -b.radius * 0.6 + wob, b.radius * 2, b.radius * 1.5, color);
  pxOn(c, -b.radius, -b.radius * 0.6 + wob, b.radius * 2, b.radius * 0.35, def.dark);
  pxOn(c, -b.radius * 0.5, -b.radius * 1.5 + wob, b.radius, b.radius * 0.9, color);
  pxOn(c, -b.radius * 0.4, -b.radius * 1.2 + wob, b.radius * 0.25, b.radius * 0.25, '#ff0000');
  pxOn(c, b.radius * 0.15, -b.radius * 1.2 + wob, b.radius * 0.25, b.radius * 0.25, '#ff0000');
  c.strokeStyle = b.enraged ? '#ff3b3b' : '#ffcc00'; c.lineWidth = b.enraged ? 3 : 2;
  c.strokeRect(-b.radius, -b.radius * 0.6 + wob, b.radius * 2, b.radius * 1.5);
  if (b.slamWarn > 0) {
    c.strokeStyle = '#ffaa33'; c.lineWidth = 3;
    c.beginPath(); c.arc(0, b.radius * 0.5, b.radius * 1.3, 0, TAU); c.stroke();
  }
  c.restore();
  b.hitFlash = Math.max(0, b.hitFlash - 1);
}

/* ------------------------------------------------------------------ */
/* HUD UPDATE                                                          */
/* ------------------------------------------------------------------ */
const el = id => document.getElementById(id);
function updateHUD() {
  el('hpText').textContent = `${Math.max(0, Math.ceil(player.hp))} / ${player.maxHp}`;
  el('hpFill').style.width = clamp(player.hp / player.maxHp * 100, 0, 100) + '%';
  el('levelText').textContent = 'LEVEL ' + player.level;
  el('armorFill').style.width = clamp(player.armor / (player.armor + 60) * 100, 0, 100) + '%';
  el('waveText').textContent = 'WAVE ' + waveNumber;
  el('timeText').textContent = fmtTime(elapsedTime) + ' / ' + fmtTime(GAME_LENGTH);
  el('zombieCountText').textContent = 'ZOMBIES: ' + aliveZombieCount();
  el('scoreText').textContent = 'SCORE: ' + score;
  el('xpFill').style.width = clamp(player.xp / player.xpToNext * 100, 0, 100) + '%';
  el('xpText').textContent = `XP ${Math.floor(player.xp)} / ${player.xpToNext}`;
  const wid = activeWeaponId();
  const w = WEAPONS[wid];
  el('weaponName').innerHTML = `<img class="hud-weapon-icon" src="${w.icon}" alt="">${w.name}`;
  const reloadingNow = player.reloading[wid];
  const overclockOn = player.abilityActive > 0 && player.activeAbilityId === 'overclock';
  el('ammoText').textContent = overclockOn ? '\u221E / \u221E' : (reloadingNow ? 'RELOADING...' : `${player.ammo[wid]} / ${effectiveMag(w)}`);
  renderWeaponSlots();
  updateAbilityHUD();
  if (bossActive) {
    el('bossBarWrap').classList.remove('hidden');
    el('bossName').textContent = BOSS_TYPES[bossActive.type].name;
    el('bossFill').style.width = clamp(bossActive.hp / bossActive.maxHp * 100, 0, 100) + '%';
  } else {
    el('bossBarWrap').classList.add('hidden');
  }
  const banner = el('waveBanner');
  if (bannerTimer > 0) { banner.textContent = bannerText; banner.classList.remove('hidden'); }
  else banner.classList.add('hidden');

  const warn = el('bossWarning');
  const warnFlash = el('bossWarnFlash');
  if (bossWarnStage === 1) {
    warn.textContent = '\u26A0 WARNING \u26A0';
    warn.className = 'boss-warn-stage1';
    warn.classList.remove('hidden');
    if (warnFlash) warnFlash.classList.remove('hidden');
  } else if (bossWarnStage === 2) {
    warn.textContent = '\u2620 BOSS INCOMING \u2620';
    warn.className = 'boss-warn-stage2';
    warn.classList.remove('hidden');
    if (warnFlash) warnFlash.classList.remove('hidden');
  } else {
    warn.classList.add('hidden');
    if (warnFlash) warnFlash.classList.add('hidden');
  }
}

function updateAbilityHUD() {
  const ab = equippedAbilityDef();
  const box = el('abilityBox');
  if (box) {
    el('abilityIconName').textContent = ab.icon + ' ' + ab.name;
    let status;
    if (player.abilityActive > 0) status = 'ACTIVE ' + Math.ceil(player.abilityActive) + 's';
    else if (player.abilityCooldown > 0) status = fmtTime(player.abilityCooldown);
    else status = 'READY (E)';
    el('abilityStatus').textContent = status;
    box.classList.toggle('ability-active', player.abilityActive > 0);
    box.classList.toggle('ability-ready', player.abilityCooldown <= 0 && player.abilityActive <= 0);
  }
  const dodgeEl = el('dodgeStatus');
  if (dodgeEl) {
    dodgeEl.textContent = player.dodgeCooldown > 0 ? ('DODGE ' + player.dodgeCooldown.toFixed(1) + 's') : 'DODGE READY (SPACE)';
    dodgeEl.classList.toggle('ability-ready', player.dodgeCooldown <= 0);
  }
}

let lastSlotRender = '';
function renderWeaponSlots() {
  const key = player.equipSlots.join(',') + '|' + player.activeSlot;
  if (key === lastSlotRender) return;
  lastSlotRender = key;
  const cont = el('weaponSlots');
  cont.innerHTML = '';
  player.equipSlots.forEach((wid, i) => {
    const d = document.createElement('div');
    d.className = 'weapon-slot' + (i === player.activeSlot ? ' active' : '');
    if (wid !== null) {
      const w = WEAPONS[wid];
      d.innerHTML = `<img src="${w.icon}" alt="${w.name}" title="${w.name}">`;
    } else {
      d.textContent = '';
    }
    cont.appendChild(d);
  });
}

/* ------------------------------------------------------------------ */
/* LEVEL UP SCREEN                                                     */
/* ------------------------------------------------------------------ */
function showLevelUpScreen() {
  state = 'levelup';
  canvas.classList.remove('crosshair-active');
  el('levelUpScreen').classList.remove('hidden');
  spawnLevelUpFx(player.x, player.y);
  AudioEngine.levelUp();
  const choices = randomUpgradeChoices();
  const cont = el('upgradeChoices');
  cont.innerHTML = '';
  el('levelupSubtitle').textContent = 'LEVEL ' + player.level + ' \u2014 CHOOSE ONE';
  choices.forEach(c => {
    const card = document.createElement('div');
    card.className = 'upgrade-card';
    if (c.type === 'weapon') {
      card.innerHTML = `<div class="u-icon"><img src="${c.weapon.icon}" alt="${c.weapon.name}" style="height:24px;image-rendering:pixelated;"></div><div class="u-name">${c.weapon.name}</div><div class="u-desc">Unlock new weapon</div>`;
    } else {
      const pctVal = Math.round(c.def.base * (1 + player.level * 0.06));
      card.innerHTML = `<div class="u-icon">${c.def.icon}</div><div class="u-name">${c.def.name}</div><div class="u-desc">${c.def.desc(pctVal)}</div>`;
    }
    card.addEventListener('click', () => selectUpgrade(c));
    cont.appendChild(card);
  });
}
function selectUpgrade(c) {
  applyUpgrade(c);
  pendingLevelUps--;
  el('levelUpScreen').classList.add('hidden');
  if (pendingLevelUps > 0) {
    showLevelUpScreen();
  } else {
    state = 'playing';
    canvas.classList.add('crosshair-active');
  }
}

/* ------------------------------------------------------------------ */
/* GAME FLOW / SCREEN MANAGEMENT                                       */
/* ------------------------------------------------------------------ */
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden'));
  if (id) el(id).classList.remove('hidden');
}

/* ------------------------------------------------------------------ */
/* SHOP                                                                 */
/* ------------------------------------------------------------------ */
function renderShop() {
  el('shopBalance').textContent = saveData.bankedXp;
  const grid = el('shopGrid');
  grid.innerHTML = '';
  for (const w of WEAPONS) {
    if (w.id === 0) continue; // pistol is a free starter weapon
    const price = SHOP_PRICES[w.id];
    const owned = saveData.purchasedWeapons.includes(w.id);
    const affordable = saveData.bankedXp >= price;
    const card = document.createElement('div');
    card.className = 'shop-card' + (owned ? ' owned' : (affordable ? ' affordable' : ''));
    card.innerHTML = `
      <div class="s-icon-wrap"><img src="${w.icon}" alt="${w.name}"></div>
      <div class="s-name">${w.name}</div>
      <div class="s-stats">DMG ${w.dmg} &middot; RATE ${Math.round(1000 / w.fireRate * 10) / 10}/s &middot; MAG ${w.mag}</div>
      <div class="s-price">${owned ? 'OWNED' : price + ' XP'}</div>
      <button class="s-buy-btn" ${owned ? 'disabled' : (affordable ? '' : 'disabled')}>${owned ? 'EQUIPPED AT START' : (affordable ? 'BUY' : 'NOT ENOUGH XP')}</button>
    `;
    if (!owned && affordable) {
      card.querySelector('.s-buy-btn').addEventListener('click', () => buyWeapon(w.id));
    }
    grid.appendChild(card);
  }
  renderArmorShop();
  renderAbilityShop();
  renderSkinShop();
  renderHpShop();
}
function buyWeapon(id) {
  const price = SHOP_PRICES[id];
  if (saveData.purchasedWeapons.includes(id)) return;
  if (saveData.bankedXp < price) return;
  saveData.bankedXp -= price;
  saveData.purchasedWeapons.push(id);
  persistSave();
  AudioEngine.levelUp();
  renderShop();
}

/* ------------------------------------------------------------------ */
/* ARMOR / PROTECTIVE GEAR (shop)                                       */
/* ------------------------------------------------------------------ */
function renderArmorShop() {
  const grid = el('armorGrid');
  if (!grid) return;
  grid.innerHTML = '';
  el('armorBalance').textContent = saveData.bankedXp;
  for (const a of ARMOR_ITEMS) {
    const owned = saveData.purchasedArmors.includes(a.id);
    const equipped = saveData.equippedArmor === a.id;
    const affordable = saveData.bankedXp >= a.price;
    const card = document.createElement('div');
    card.className = 'shop-card' + (equipped ? ' equipped' : (owned ? ' owned' : (affordable ? ' affordable' : '')));
    card.innerHTML = `
      <div class="s-name">${a.name}</div>
      <div class="s-stats">ARMOR +${a.armor}</div>
      <div class="s-price">${owned ? (equipped ? 'EQUIPPED' : 'OWNED') : a.price + ' XP'}</div>
      <button class="s-buy-btn" ${equipped ? 'disabled' : (owned || affordable ? '' : 'disabled')}>${owned ? (equipped ? 'EQUIPPED' : 'EQUIP') : (affordable ? 'BUY' : 'NOT ENOUGH XP')}</button>
    `;
    if (!equipped && (owned || affordable)) {
      card.querySelector('.s-buy-btn').addEventListener('click', () => owned ? equipArmor(a.id) : buyArmor(a.id));
    }
    grid.appendChild(card);
  }
}
function buyArmor(id) {
  const a = ARMOR_ITEMS.find(a => a.id === id);
  if (!a || saveData.purchasedArmors.includes(id)) return;
  if (saveData.bankedXp < a.price) return;
  saveData.bankedXp -= a.price;
  saveData.purchasedArmors.push(id);
  saveData.equippedArmor = id;
  persistSave();
  AudioEngine.levelUp();
  renderShop();
}
function equipArmor(id) {
  saveData.equippedArmor = id;
  persistSave();
  AudioEngine.click();
  renderShop();
}

/* ------------------------------------------------------------------ */
/* SPECIAL ABILITIES (shop)                                             */
/* ------------------------------------------------------------------ */
function renderAbilityShop() {
  const grid = el('abilityGrid');
  if (!grid) return;
  grid.innerHTML = '';
  el('abilityBalance').textContent = saveData.bankedXp;
  for (const a of SPECIAL_ABILITIES) {
    const owned = a.starter || saveData.purchasedAbilities.includes(a.id);
    const equipped = (saveData.equippedAbility || 'sprint') === a.id;
    const affordable = saveData.bankedXp >= a.price;
    const card = document.createElement('div');
    card.className = 'shop-card' + (equipped ? ' equipped' : (owned ? ' owned' : (affordable ? ' affordable' : '')));
    card.innerHTML = `
      <div class="s-name">${a.icon} ${a.name}</div>
      <div class="s-stats">${a.desc} &middot; ${a.duration}s / ${Math.round(a.cooldown / 60)}min CD</div>
      <div class="s-price">${owned ? (equipped ? 'EQUIPPED' : 'OWNED') : a.price + ' XP'}</div>
      <button class="s-buy-btn" ${equipped ? 'disabled' : (owned || affordable ? '' : 'disabled')}>${owned ? (equipped ? 'EQUIPPED' : 'EQUIP') : (affordable ? 'BUY' : 'NOT ENOUGH XP')}</button>
    `;
    if (!equipped && (owned || affordable)) {
      card.querySelector('.s-buy-btn').addEventListener('click', () => owned ? equipAbility(a.id) : buyAbility(a.id));
    }
    grid.appendChild(card);
  }
}
function buyAbility(id) {
  const a = SPECIAL_ABILITIES.find(a => a.id === id);
  if (!a || saveData.purchasedAbilities.includes(id)) return;
  if (saveData.bankedXp < a.price) return;
  saveData.bankedXp -= a.price;
  saveData.purchasedAbilities.push(id);
  saveData.equippedAbility = id;
  persistSave();
  AudioEngine.levelUp();
  renderShop();
}
function equipAbility(id) {
  saveData.equippedAbility = id;
  persistSave();
  AudioEngine.click();
  renderShop();
}

/* ------------------------------------------------------------------ */
/* MAX HP UPGRADES (shop)                                                */
/* ------------------------------------------------------------------ */
function renderHpShop() {
  const box = el('hpShopBox');
  if (!box) return;
  el('hpBalance').textContent = saveData.bankedXp;
  const bonus = saveData.hpBonus || 0;
  const maxed = bonus >= HP_UPGRADE_MAX;
  const price = hpUpgradePrice(bonus);
  const affordable = saveData.bankedXp >= price;
  el('hpCurrentVal').textContent = (100 + bonus);
  const btn = el('btnBuyHp');
  if (maxed) {
    el('hpNextInfo').textContent = 'MAX HP FULLY UPGRADED';
    btn.textContent = 'MAXED OUT';
    btn.disabled = true;
  } else {
    el('hpNextInfo').textContent = `+${HP_UPGRADE_STEP} MAX HP \u2014 ${price} XP`;
    btn.textContent = affordable ? 'BUY +10 MAX HP' : 'NOT ENOUGH XP';
    btn.disabled = !affordable;
  }
}
function buyHpUpgrade() {
  const bonus = saveData.hpBonus || 0;
  if (bonus >= HP_UPGRADE_MAX) return;
  const price = hpUpgradePrice(bonus);
  if (saveData.bankedXp < price) return;
  saveData.bankedXp -= price;
  saveData.hpBonus = bonus + HP_UPGRADE_STEP;
  persistSave();
  AudioEngine.levelUp();
  renderShop();
}

/* ------------------------------------------------------------------ */
/* CHARACTER SKINS (shop)                                               */
/* ------------------------------------------------------------------ */
function currentSkinColor() {
  const id = saveData.equippedSkin;
  if (!id) return '#ffcc00';
  const s = SKIN_COLORS.find(s => s.id === id);
  return s ? s.hex : '#ffcc00';
}
function renderSkinShop() {
  const grid = el('skinGrid');
  if (!grid) return;
  grid.innerHTML = '';
  el('skinBalance').textContent = saveData.bankedXp;

  // Default yellow is always available and free.
  const defaultCard = document.createElement('div');
  const defaultEquipped = !saveData.equippedSkin;
  defaultCard.className = 'shop-card skin-card owned' + (defaultEquipped ? ' equipped' : '');
  defaultCard.innerHTML = `
    <div class="s-swatch" style="background:#ffcc00"></div>
    <div class="s-name">DEFAULT</div>
    <div class="s-price">${defaultEquipped ? 'EQUIPPED' : 'OWNED'}</div>
    <button class="s-buy-btn" ${defaultEquipped ? 'disabled' : ''}>${defaultEquipped ? 'EQUIPPED' : 'EQUIP'}</button>
  `;
  if (!defaultEquipped) {
    defaultCard.querySelector('.s-buy-btn').addEventListener('click', () => equipSkin(null));
  }
  grid.appendChild(defaultCard);

  for (const s of SKIN_COLORS) {
    const owned = saveData.purchasedSkins.includes(s.id);
    const equipped = saveData.equippedSkin === s.id;
    const affordable = saveData.bankedXp >= s.price;
    const card = document.createElement('div');
    card.className = 'shop-card skin-card' + (equipped ? ' equipped' : (owned ? ' owned' : (affordable ? ' affordable' : '')));
    card.innerHTML = `
      <div class="s-swatch" style="background:${s.hex}"></div>
      <div class="s-name">${s.name}</div>
      <div class="s-price">${owned ? (equipped ? 'EQUIPPED' : 'OWNED') : s.price + ' XP'}</div>
      <button class="s-buy-btn" ${equipped ? 'disabled' : (owned || affordable ? '' : 'disabled')}>${owned ? (equipped ? 'EQUIPPED' : 'EQUIP') : (affordable ? 'BUY' : 'NOT ENOUGH XP')}</button>
    `;
    if (!equipped && (owned || affordable)) {
      card.querySelector('.s-buy-btn').addEventListener('click', () => owned ? equipSkin(s.id) : buySkin(s.id));
    }
    grid.appendChild(card);
  }
}
function buySkin(id) {
  const s = SKIN_COLORS.find(s => s.id === id);
  if (!s || saveData.purchasedSkins.includes(id)) return;
  if (saveData.bankedXp < s.price) return;
  saveData.bankedXp -= s.price;
  saveData.purchasedSkins.push(id);
  saveData.equippedSkin = id;
  persistSave();
  AudioEngine.levelUp();
  renderShop();
}
function equipSkin(id) {
  saveData.equippedSkin = id;
  persistSave();
  AudioEngine.click();
  renderShop();
}

/* ------------------------------------------------------------------ */
/* SKILL TREE SCREEN                                                    */
/* ------------------------------------------------------------------ */
function renderSkillTree() {
  const grid = el('skillGrid');
  if (!grid) return;
  grid.innerHTML = '';
  el('skillBalance').textContent = saveData.bankedXp;
  for (const def of SKILL_TREE_DEFS) {
    const lvl = skillLevel(def.id);
    const maxed = lvl >= def.maxLevel;
    const cost = maxed ? 0 : skillCost(def);
    const affordable = !maxed && saveData.bankedXp >= cost;
    const card = document.createElement('div');
    card.className = 'shop-card skill-card' + (maxed ? ' maxed' : (affordable ? ' affordable' : ''));
    card.innerHTML = `
      <div class="s-name">${def.icon} ${def.name}</div>
      <div class="s-level">LEVEL ${lvl} / ${def.maxLevel}</div>
      <div class="s-stats">${def.desc}</div>
      <div class="s-price">${maxed ? 'MAXED' : cost + ' XP'}</div>
      <button class="s-buy-btn" ${maxed ? 'disabled' : (affordable ? '' : 'disabled')}>${maxed ? 'MAXED OUT' : (affordable ? 'LEVEL UP' : 'NOT ENOUGH XP')}</button>
    `;
    if (!maxed && affordable) {
      card.querySelector('.s-buy-btn').addEventListener('click', () => buySkillLevel(def.id));
    }
    grid.appendChild(card);
  }
}

function goToMenu() {
  state = 'menu';
  showScreen('mainMenu');
  canvas.classList.remove('crosshair-active');
  el('hud').classList.add('hidden');
  el('mobileControls').classList.add('hidden');
  el('pauseBtnMobile').classList.add('hidden');
  el('bestScoreVal').textContent = saveData.bestScore;
  el('bankedXpVal').textContent = saveData.bankedXp;
  el('btnContinue').classList.toggle('hidden', !hasSavedRun());
  AudioEngine.stopAmbient();
  AudioEngine.startMenuMusic();
}

function playStartFx() {
  const fx = el('startFx');
  if (!fx) return;
  fx.classList.remove('hidden');
  void fx.offsetWidth; // restart CSS animation
  fx.classList.add('play');
  addShake(16);
  AudioEngine.explosion(true);
  setTimeout(() => { fx.classList.add('hidden'); fx.classList.remove('play'); }, 900);
}
function startGame() {
  resetGame();
  state = 'playing';
  showScreen(null);
  canvas.classList.add('crosshair-active');
  el('hud').classList.remove('hidden');
  if (isTouchDevice) {
    el('mobileControls').classList.remove('hidden');
    el('pauseBtnMobile').classList.remove('hidden');
  }
  AudioEngine.startBattleMusic();
  AudioEngine.startAmbient(settingsData.map);
  playStartFx();
}

function togglePause() {
  if (state === 'playing') { state = 'paused'; showScreen('pauseScreen'); canvas.classList.remove('crosshair-active'); AudioEngine.stopMusic(); AudioEngine.click(); }
  else if (state === 'paused') { state = 'playing'; showScreen(null); canvas.classList.add('crosshair-active'); AudioEngine.startBattleMusic(); AudioEngine.click(); }
}

function endGame(victory) {
  if (state === 'gameover' || state === 'victory') return;
  AudioEngine.stopMusic();
  clearSavedRun();
  const stats = {
    score, wave: waveNumber, timeSurvived: elapsedTime, level: player.level, kills: zombiesKilled, bosses: bossesDefeated, xpEarned: runXpEarned
  };
  updateSaveAfterRun(stats);
  state = victory ? 'victory' : 'gameover';
  canvas.classList.remove('crosshair-active');
  const targetId = victory ? 'victoryStats' : 'gameOverStats';
  el(targetId).innerHTML = `
    <div>TIME SURVIVED <span>${fmtTime(stats.timeSurvived)}</span></div>
    <div>WAVES COMPLETED <span>${stats.wave}</span></div>
    <div>ZOMBIES KILLED <span>${stats.kills}</span></div>
    <div>BOSSES DEFEATED <span>${stats.bosses}</span></div>
    <div>FINAL LEVEL <span>${stats.level}</span></div>
    <div>FINAL SCORE <span>${stats.score}</span></div>
    <div>XP BANKED <span>+${Math.floor(stats.xpEarned)}</span></div>
  `;
  if (victory) {
    AudioEngine.victory();
    showScreen('victoryScreen');
  } else {
    AudioEngine.gameOver();
    playWastedFx(() => showScreen('gameOverScreen'));
  }
}

/* ------------------------------------------------------------------ */
/* GTA-STYLE "WASTED" DEATH CINEMATIC                                  */
/* ------------------------------------------------------------------ */
function playWastedFx(callback) {
  const wastedEl = el('wastedScreen');
  const container = document.getElementById('game-container');
  if (!wastedEl || !container) { callback(); return; }
  container.classList.add('desaturate');
  wastedEl.classList.remove('hidden');
  void wastedEl.offsetWidth; // restart CSS animation
  wastedEl.classList.add('show');
  setTimeout(() => {
    wastedEl.classList.remove('show');
    wastedEl.classList.add('hidden');
    container.classList.remove('desaturate');
    callback();
  }, 2500);
}

/* ------------------------------------------------------------------ */
/* UI EVENT WIRING                                                     */
/* ------------------------------------------------------------------ */
el('btnPlay').addEventListener('click', startGame);
el('btnContinue').addEventListener('click', () => { if (!loadRunState()) goToMenu(); });
el('btnShop').addEventListener('click', () => { state = 'shop'; showScreen('shopScreen'); renderShop(); });
el('btnShopBack').addEventListener('click', goToMenu);
el('btnSkillTree').addEventListener('click', () => { state = 'skilltree'; showScreen('skillTreeScreen'); renderSkillTree(); });
el('btnSkillTreeBack').addEventListener('click', goToMenu);
el('btnBuyHp').addEventListener('click', buyHpUpgrade);
el('btnHowTo').addEventListener('click', () => { state = 'howto'; showScreen('howToScreen'); });
el('btnHowToBack').addEventListener('click', goToMenu);
el('btnSettings').addEventListener('click', () => { state = 'settings'; showScreen('settingsScreen'); });
el('btnSettingsBack').addEventListener('click', goToMenu);
el('btnResetSave').addEventListener('click', () => {
  saveData = { bestScore: 0, bestWave: 0, bestTime: 0, highestLevel: 1, totalKills: 0, bankedXp: 0, purchasedWeapons: [], purchasedSkins: [], equippedSkin: null, purchasedArmors: [], equippedArmor: null, purchasedAbilities: ['sprint'], equippedAbility: 'sprint', hpBonus: 0, skillLevels: {} };
  persistSave();
  clearSavedRun();
  el('bestScoreVal').textContent = saveData.bestScore;
  el('bankedXpVal').textContent = saveData.bankedXp;
  el('btnContinue').classList.add('hidden');
});
el('shakeToggle').addEventListener('change', e => { shakeEnabled = e.target.checked; settingsData.shake = shakeEnabled; persistSettings(); });
el('volumeSlider').addEventListener('input', e => { AudioEngine.setVolume(e.target.value / 100); settingsData.volume = +e.target.value; persistSettings(); });
AudioEngine.setVolume(el('volumeSlider').value / 100);
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('.pixel-btn')) AudioEngine.click(); });

el('mapSelect').value = settingsData.map;
el('mapSelect').addEventListener('change', e => {
  settingsData.map = e.target.value;
  persistSettings();
});

el('difficultySlider').value = Math.round(settingsData.difficultyMult * 100);
el('difficultyVal').textContent = el('difficultySlider').value + '%';
el('difficultySlider').addEventListener('input', e => {
  const pct = +e.target.value;
  el('difficultyVal').textContent = pct + '%';
  difficultyMult = pct / 100;
  settingsData.difficultyMult = difficultyMult;
  persistSettings();
});

const GFX_LABELS = ['LOW', 'MEDIUM', 'HIGH'];
const GFX_VALUES = ['low', 'medium', 'high'];
el('graphicsSlider').value = Math.max(0, GFX_VALUES.indexOf(graphicsQuality));
el('graphicsVal').textContent = GFX_LABELS[el('graphicsSlider').value];
el('graphicsSlider').addEventListener('input', e => {
  const idx = +e.target.value;
  graphicsQuality = GFX_VALUES[idx];
  el('graphicsVal').textContent = GFX_LABELS[idx];
  settingsData.graphics = graphicsQuality;
  persistSettings();
});

el('durationSlider').value = settingsData.gameLength;
el('durationVal').textContent = fmtTime(settingsData.gameLength);
el('durationSlider').addEventListener('input', e => {
  const secs = +e.target.value;
  el('durationVal').textContent = fmtTime(secs);
  GAME_LENGTH = secs;
  settingsData.gameLength = secs;
  persistSettings();
});

el('btnResume').addEventListener('click', togglePause);
el('btnSaveGame').addEventListener('click', () => {
  const ok = saveRunState();
  const btn = el('btnSaveGame');
  const original = 'SAVE GAME';
  btn.textContent = ok ? 'SAVED!' : 'SAVE FAILED';
  setTimeout(() => { btn.textContent = original; }, 1200);
});
el('btnRestart').addEventListener('click', startGame);
el('btnMainMenu').addEventListener('click', goToMenu);

el('btnRestartGO').addEventListener('click', startGame);
el('btnMainMenuGO').addEventListener('click', goToMenu);
el('btnRestartV').addEventListener('click', startGame);
el('btnMainMenuV').addEventListener('click', goToMenu);

/* ------------------------------------------------------------------ */
/* MAIN LOOP                                                           */
/* ------------------------------------------------------------------ */
function loop(ts) {
  if (!lastTs) lastTs = ts;
  let dt = (ts - lastTs) / 1000;
  lastTs = ts;
  dt = Math.min(dt, 0.05); // avoid huge jumps on tab switch
  if (state === 'playing') update(dt);
  render();
  if (state === 'menu') drawMenuBackground();
  requestAnimationFrame(loop);
}

goToMenu();
requestAnimationFrame(loop);

/* ------------------------------------------------------------------ */
/* PWA: register service worker for offline / installable support     */
/* ------------------------------------------------------------------ */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}
