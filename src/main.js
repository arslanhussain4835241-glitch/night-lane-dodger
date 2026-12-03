import { ACHIEVEMENTS } from './config.js';
import { PersistenceManager } from './storage.js';
import { GAME_STATES, GameSimulation } from './simulation.js';
import { HighwayRenderer } from './renderer.js';
import { SoundEngine } from './audio.js';

const persistence = new PersistenceManager();
const initialSettings = persistence.getSettings();

const sound = new SoundEngine({
  muted: initialSettings.muted,
  musicEnabled: initialSettings.musicEnabled,
});

const canvas = document.getElementById('game-canvas');
const renderer = new HighwayRenderer(canvas);
renderer.setReducedMotion(initialSettings.reducedMotion);

// DOM elements
const els = {
  headerBest: document.getElementById('header-best'),
  hudScore: document.getElementById('hud-score'),
  hudBest: document.getElementById('hud-best'),
  hudSpeed: document.getElementById('hud-speed'),
  hudSpeedMode: document.getElementById('hud-speed-mode'),
  hudTime: document.getElementById('hud-time'),
  hudDist: document.getElementById('hud-dist'),
  hudCloseCalls: document.getElementById('hud-close-calls'),
  startBestScore: document.getElementById('start-best-score'),
  startAchCount: document.getElementById('start-ach-count'),

  overlayStart: document.getElementById('overlay-start'),
  overlayPause: document.getElementById('overlay-pause'),
  overlayGameOver: document.getElementById('overlay-gameover'),
  overlayAchievements: document.getElementById('overlay-achievements'),
  overlayRules: document.getElementById('overlay-rules'),

  pauseScore: document.getElementById('pause-score'),
  pauseTime: document.getElementById('pause-time'),
  pauseDist: document.getElementById('pause-dist'),
  pauseClose: document.getElementById('pause-close'),

  gameoverNewBest: document.getElementById('gameover-new-best'),
  gameoverScore: document.getElementById('gameover-score'),
  gameoverBest: document.getElementById('gameover-best'),
  gameoverDist: document.getElementById('gameover-dist'),
  gameoverTime: document.getElementById('gameover-time'),
  gameoverClose: document.getElementById('gameover-close'),
  gameoverUnlockedBox: document.getElementById('gameover-unlocked-box'),
  gameoverUnlockedList: document.getElementById('gameover-unlocked-list'),

  achievementsList: document.getElementById('achievements-list'),
  careerStatsFooter: document.getElementById('career-stats-footer'),
  toast: document.getElementById('achievement-toast'),
  toastTitle: document.getElementById('toast-title'),

  btnPlay: document.getElementById('btn-play'),
  btnResume: document.getElementById('btn-resume'),
  btnPauseRestart: document.getElementById('btn-pause-restart'),
  btnPlayAgain: document.getElementById('btn-play-again'),
  btnBackMenu: document.getElementById('btn-back-menu'),
  btnMute: document.getElementById('btn-mute'),
  muteIcon: document.getElementById('mute-icon'),
  btnMusic: document.getElementById('btn-music'),
  btnPauseHeader: document.getElementById('btn-pause-header'),
  pauseIcon: document.getElementById('pause-icon'),

  btnSteerLeft: document.getElementById('btn-steer-left'),
  btnSteerRight: document.getElementById('btn-steer-right'),
  btnBoost: document.getElementById('btn-boost'),
  btnBrake: document.getElementById('btn-brake'),

  navStart: document.getElementById('nav-start'),
  navPlay: document.getElementById('nav-play'),
  navAchievements: document.getElementById('nav-achievements'),
  navRules: document.getElementById('nav-rules'),

  btnCloseAchievements: document.getElementById('btn-close-achievements'),
  btnCloseRules: document.getElementById('btn-close-rules'),
  toggleReducedMotion: document.getElementById('toggle-reduced-motion'),
  highwayFrame: document.getElementById('highway-frame'),
};

let activeInfoModal = null; // 'achievements' | 'rules' | null
let toastTimer = null;

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatNumber(n) {
  return Math.floor(n).toLocaleString('en-US');
}

function showAchievementToast(id) {
  const def = ACHIEVEMENTS.find((a) => a.id === id);
  if (!def) return;
  els.toastTitle.textContent = def.title;
  els.toast.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, 3200);
}

const sim = new GameSimulation({
  persistence,
  onEvent(type, payload) {
    if (type === 'laneChanged') {
      sound.playLaneSwitch(payload.delta);
    } else if (type === 'closeCall') {
      sound.playCloseCall();
    } else if (type === 'achievementUnlocked') {
      sound.playAchievement();
      showAchievementToast(payload.id);
    } else if (type === 'crashed') {
      sound.stopMusic();
      sound.playCrash();
      populateGameOver(payload);
      syncOverlays();
    } else if (type === 'runStarted') {
      sound.playStart();
      sound.startMusic();
      syncOverlays();
    } else if (type === 'paused') {
      sound.stopMusic();
      populatePause();
      syncOverlays();
    } else if (type === 'resumed') {
      sound.startMusic();
      syncOverlays();
    } else if (type === 'menuEntered') {
      sound.stopMusic();
      syncOverlays();
    }
  },
});

function populatePause() {
  els.pauseScore.textContent = formatNumber(sim.score);
  els.pauseTime.textContent = formatTime(sim.elapsedTime);
  els.pauseDist.textContent = `${formatNumber(sim.distanceMeters)} M`;
  els.pauseClose.textContent = String(sim.closeCalls);
}

function populateGameOver(payload) {
  const finalScore = payload?.finalScore ?? Math.floor(sim.score);
  const bestScore = payload?.bestScore ?? sim.bestScore;
  const isNewBest = Boolean(payload?.isNewBest ?? sim.isNewBest);
  const newlyUnlocked = payload?.newlyUnlocked ?? sim.newlyUnlockedAchievements;

  els.gameoverScore.textContent = formatNumber(finalScore);
  els.gameoverBest.textContent = formatNumber(bestScore);
  els.gameoverDist.textContent = `${formatNumber(sim.distanceMeters)} M`;
  els.gameoverTime.textContent = formatTime(sim.elapsedTime);
  els.gameoverClose.textContent = String(sim.closeCalls);
  els.gameoverNewBest.classList.toggle('hidden', !isNewBest);

  while (els.gameoverUnlockedList.firstChild) {
    els.gameoverUnlockedList.removeChild(els.gameoverUnlockedList.firstChild);
  }

  if (newlyUnlocked.length > 0) {
    els.gameoverUnlockedBox.classList.remove('hidden');
    for (const id of newlyUnlocked) {
      const def = ACHIEVEMENTS.find((a) => a.id === id);
      if (!def) continue;
      const chip = document.createElement('span');
      chip.className = 'ach-chip';
      chip.textContent = def.title;
      els.gameoverUnlockedList.appendChild(chip);
    }
  } else {
    els.gameoverUnlockedBox.classList.add('hidden');
  }
}

function renderAchievementsModal() {
  const map = persistence.getAchievementsMap();
  while (els.achievementsList.firstChild) {
    els.achievementsList.removeChild(els.achievementsList.firstChild);
  }

  for (const def of ACHIEVEMENTS) {
    const unlocked = Boolean(map[def.id]);
    const card = document.createElement('div');
    card.className = unlocked ? 'ach-card unlocked' : 'ach-card';

    const iconWrap = document.createElement('div');
    iconWrap.className = 'ach-icon-wrap';
    const icon = document.createElement('span');
    icon.className = 'material-symbols-outlined';
    icon.textContent = def.icon;
    iconWrap.appendChild(icon);

    const meta = document.createElement('div');
    meta.className = 'ach-meta';
    const title = document.createElement('strong');
    title.textContent = def.title;
    const desc = document.createElement('span');
    desc.textContent = def.description;
    meta.appendChild(title);
    meta.appendChild(desc);

    const status = document.createElement('span');
    status.className = 'ach-status';
    status.textContent = unlocked ? 'UNLOCKED' : def.targetText;

    card.appendChild(iconWrap);
    card.appendChild(meta);
    card.appendChild(status);
    els.achievementsList.appendChild(card);
  }

  while (els.careerStatsFooter.firstChild) {
    els.careerStatsFooter.removeChild(els.careerStatsFooter.firstChild);
  }
  const runsSpan = document.createElement('span');
  runsSpan.textContent = `Runs: ${persistence.data.totalRuns}`;
  const closeSpan = document.createElement('span');
  closeSpan.textContent = `Career Close Calls: ${persistence.data.totalCloseCalls}`;
  els.careerStatsFooter.appendChild(runsSpan);
  els.careerStatsFooter.appendChild(closeSpan);
}

function syncNavPills() {
  const pills = [els.navStart, els.navPlay, els.navAchievements, els.navRules];
  for (const p of pills) p.classList.remove('active');

  if (activeInfoModal === 'achievements') {
    els.navAchievements.classList.add('active');
  } else if (activeInfoModal === 'rules') {
    els.navRules.classList.add('active');
  } else if (sim.state === GAME_STATES.MENU) {
    els.navStart.classList.add('active');
  } else {
    els.navPlay.classList.add('active');
  }
}

function syncOverlays() {
  els.overlayStart.classList.toggle(
    'hidden',
    sim.state !== GAME_STATES.MENU || activeInfoModal !== null
  );
  els.overlayPause.classList.toggle(
    'hidden',
    sim.state !== GAME_STATES.PAUSED || activeInfoModal !== null
  );
  els.overlayGameOver.classList.toggle(
    'hidden',
    sim.state !== GAME_STATES.GAME_OVER || activeInfoModal !== null
  );
  els.overlayAchievements.classList.toggle('hidden', activeInfoModal !== 'achievements');
  els.overlayRules.classList.toggle('hidden', activeInfoModal !== 'rules');

  els.pauseIcon.textContent = sim.state === GAME_STATES.PAUSED ? 'play_arrow' : 'pause';
  syncNavPills();
}

function updateAudioButtons() {
  const s = persistence.getSettings();
  els.muteIcon.textContent = s.muted ? 'volume_off' : 'volume_up';
  els.btnMute.classList.toggle('muted-off', s.muted);
  els.btnMusic.classList.toggle('muted-off', !s.musicEnabled || s.muted);
}

function updateHud() {
  const scoreInt = Math.floor(sim.score);
  const bestInt = Math.max(sim.bestScore, persistence.getBestScore());
  els.hudScore.textContent = String(scoreInt).padStart(5, '0');
  els.hudBest.textContent = formatNumber(bestInt);
  els.headerBest.textContent = String(bestInt).padStart(5, '0');
  els.startBestScore.textContent = `${formatNumber(bestInt)} PTS`;

  const unlockedCount = Object.values(persistence.getAchievementsMap()).filter(Boolean).length;
  els.startAchCount.textContent = `${unlockedCount} / ${ACHIEVEMENTS.length}`;

  els.hudSpeed.textContent = String(sim.getDisplayMph());
  if (sim.manualThrottle > 0) {
    els.hudSpeedMode.textContent = 'BOOSTING';
  } else if (sim.manualThrottle < 0) {
    els.hudSpeedMode.textContent = 'BRAKING';
  } else {
    els.hudSpeedMode.textContent = 'AUTO CRUISE';
  }

  els.hudTime.textContent = formatTime(sim.elapsedTime);
  els.hudDist.textContent = formatNumber(sim.distanceMeters);
  els.hudCloseCalls.textContent = String(sim.closeCalls);
}

function openInfoModal(kind) {
  if (sim.state === GAME_STATES.PLAYING) {
    sim.pause();
  }
  activeInfoModal = kind;
  if (kind === 'achievements') {
    renderAchievementsModal();
  }
  syncOverlays();
}

function closeInfoModal() {
  activeInfoModal = null;
  syncOverlays();
}

function startOrRestartRun() {
  activeInfoModal = null;
  sim.startRun();
  updateHud();
  syncOverlays();
}

// Button Event Wiring
els.btnPlay.addEventListener('click', startOrRestartRun);
els.btnPlayAgain.addEventListener('click', startOrRestartRun);
els.btnPauseRestart.addEventListener('click', startOrRestartRun);

els.btnResume.addEventListener('click', () => {
  sim.resume();
  syncOverlays();
});

els.btnBackMenu.addEventListener('click', () => {
  activeInfoModal = null;
  sim.returnToMenu();
  updateHud();
  syncOverlays();
});

els.btnPauseHeader.addEventListener('click', () => {
  if (activeInfoModal) {
    closeInfoModal();
    return;
  }
  sim.togglePause();
  syncOverlays();
});

els.btnMute.addEventListener('click', () => {
  const current = persistence.getSettings();
  const next = persistence.updateSettings({ muted: !current.muted });
  sound.setMuted(next.muted);
  updateAudioButtons();
});

els.btnMusic.addEventListener('click', () => {
  const current = persistence.getSettings();
  const next = persistence.updateSettings({ musicEnabled: !current.musicEnabled });
  sound.setMusicEnabled(next.musicEnabled);
  if (next.musicEnabled && sim.state === GAME_STATES.PLAYING) {
    sound.startMusic();
  }
  updateAudioButtons();
});

els.navStart.addEventListener('click', () => {
  activeInfoModal = null;
  sim.returnToMenu();
  updateHud();
  syncOverlays();
});

els.navPlay.addEventListener('click', () => {
  if (sim.state === GAME_STATES.PAUSED) {
    activeInfoModal = null;
    sim.resume();
  } else if (sim.state !== GAME_STATES.PLAYING) {
    startOrRestartRun();
  } else {
    closeInfoModal();
  }
});

els.navAchievements.addEventListener('click', () => openInfoModal('achievements'));
els.navRules.addEventListener('click', () => openInfoModal('rules'));
els.btnCloseAchievements.addEventListener('click', closeInfoModal);
els.btnCloseRules.addEventListener('click', closeInfoModal);

els.toggleReducedMotion.checked = initialSettings.reducedMotion;
els.toggleReducedMotion.addEventListener('change', (e) => {
  const reduced = Boolean(e.target.checked);
  persistence.updateSettings({ reducedMotion: reduced });
  renderer.setReducedMotion(reduced);
});

// Steering & Speed Touch / Pointer Controls
function bindSteerPad(btn, delta) {
  const trigger = (e) => {
    e.preventDefault();
    btn.classList.add('pressed');
    sim.steer(delta);
    setTimeout(() => btn.classList.remove('pressed'), 120);
  };
  btn.addEventListener('pointerdown', trigger);
}

bindSteerPad(els.btnSteerLeft, -1);
bindSteerPad(els.btnSteerRight, 1);

function bindHoldPad(btn, throttleVal) {
  const start = (e) => {
    e.preventDefault();
    btn.classList.add('pressed');
    sim.setManualThrottle(throttleVal);
  };
  const stop = () => {
    btn.classList.remove('pressed');
    if (sim.manualThrottle === throttleVal) {
      sim.setManualThrottle(0);
    }
  };
  btn.addEventListener('pointerdown', start);
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);
}

bindHoldPad(els.btnBoost, 1);
bindHoldPad(els.btnBrake, -1);

// Swipe Gesture Detection on Highway Frame
let swipeStartX = null;
let swipeStartY = null;
let swipeHandled = false;

els.highwayFrame.addEventListener('pointerdown', (e) => {
  if (sim.state !== GAME_STATES.PLAYING || activeInfoModal) return;
  swipeStartX = e.clientX;
  swipeStartY = e.clientY;
  swipeHandled = false;
});

els.highwayFrame.addEventListener('pointermove', (e) => {
  if (swipeStartX === null || swipeHandled || sim.state !== GAME_STATES.PLAYING) return;
  const dx = e.clientX - swipeStartX;
  const dy = e.clientY - swipeStartY;

  if (Math.abs(dx) >= 28 && Math.abs(dx) > Math.abs(dy)) {
    sim.steer(dx > 0 ? 1 : -1);
    swipeHandled = true;
  } else if (Math.abs(dy) >= 34 && Math.abs(dy) > Math.abs(dx)) {
    sim.setManualThrottle(dy < 0 ? 1 : -1);
  }
});

const clearSwipe = () => {
  swipeStartX = null;
  swipeStartY = null;
  swipeHandled = false;
  if (sim.manualThrottle !== 0 && !keysHeld.up && !keysHeld.down) {
    sim.setManualThrottle(0);
  }
};
window.addEventListener('pointerup', clearSwipe);
window.addEventListener('pointercancel', clearSwipe);

// Keyboard Controls
const keysHeld = { up: false, down: false };

function syncKeyboardThrottle() {
  if (keysHeld.up && !keysHeld.down) sim.setManualThrottle(1);
  else if (keysHeld.down && !keysHeld.up) sim.setManualThrottle(-1);
  else sim.setManualThrottle(0);
}

window.addEventListener('keydown', (e) => {
  const key = e.key;

  if (key === 'm' || key === 'M') {
    els.btnMute.click();
    return;
  }

  if (activeInfoModal) {
    if (key === 'Escape') closeInfoModal();
    return;
  }

  if (key === 'p' || key === 'P' || key === 'Escape') {
    if (sim.state === GAME_STATES.PLAYING || sim.state === GAME_STATES.PAUSED) {
      e.preventDefault();
      sim.togglePause();
      syncOverlays();
    }
    return;
  }

  if (key === 'r' || key === 'R') {
    if (sim.state === GAME_STATES.GAME_OVER || sim.state === GAME_STATES.PAUSED) {
      e.preventDefault();
      startOrRestartRun();
    }
    return;
  }

  if (key === 'Enter' || key === ' ') {
    if (sim.state === GAME_STATES.MENU || sim.state === GAME_STATES.GAME_OVER) {
      e.preventDefault();
      startOrRestartRun();
      return;
    }
  }

  if (sim.state !== GAME_STATES.PLAYING) return;

  if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
    e.preventDefault();
    if (!e.repeat) sim.steer(-1);
  } else if (key === 'ArrowRight' || key === 'd' || key === 'D') {
    e.preventDefault();
    if (!e.repeat) sim.steer(1);
  } else if (key === 'ArrowUp' || key === 'w' || key === 'W') {
    e.preventDefault();
    keysHeld.up = true;
    syncKeyboardThrottle();
  } else if (key === 'ArrowDown' || key === 's' || key === 'S') {
    e.preventDefault();
    keysHeld.down = true;
    syncKeyboardThrottle();
  }
});

window.addEventListener('keyup', (e) => {
  const key = e.key;
  if (key === 'ArrowUp' || key === 'w' || key === 'W') {
    keysHeld.up = false;
    syncKeyboardThrottle();
  } else if (key === 'ArrowDown' || key === 's' || key === 'S') {
    keysHeld.down = false;
    syncKeyboardThrottle();
  }
});

// Auto-pause if tab becomes hidden during active gameplay
document.addEventListener('visibilitychange', () => {
  if (document.hidden && sim.state === GAME_STATES.PLAYING) {
    sim.pause();
    syncOverlays();
  }
});

window.addEventListener('resize', () => renderer.resize());

// Single requestAnimationFrame Game Loop
let lastTimestamp = 0;
let rafId = null;

function tick(timestamp) {
  if (!lastTimestamp) lastTimestamp = timestamp;
  const dt = (timestamp - lastTimestamp) / 1000;
  lastTimestamp = timestamp;

  sim.update(dt);
  sound.setDifficulty(sim.difficultyFactor);
  renderer.render(sim);
  updateHud();

  rafId = requestAnimationFrame(tick);
}

// Initial boot
updateAudioButtons();
updateHud();
syncOverlays();
rafId = requestAnimationFrame(tick);

// Expose minimal read-only debug hook for automated browser checks
window.__NIGHT_LANE_DEBUG__ = {
  getState: () => ({
    state: sim.state,
    score: Math.floor(sim.score),
    bestScore: sim.bestScore,
    lane: sim.player.targetLane,
    speedMph: sim.getDisplayMph(),
    trafficCount: sim.traffic.length,
    closeCalls: sim.closeCalls,
  }),
};
