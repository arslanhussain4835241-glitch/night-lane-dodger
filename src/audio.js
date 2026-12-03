/**
 * Web Audio synthesizer for arcade sound effects and adaptive synthwave night-drive music.
 * Fails gracefully if Web Audio is unsupported or blocked.
 */
export class SoundEngine {
  constructor({ muted = false, musicEnabled = true } = {}) {
    this.muted = muted;
    this.musicEnabled = musicEnabled;
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;

    this.musicPlaying = false;
    this.stepIndex = 0;
    this.schedulerTimer = null;
    this.difficultyFactor = 0;
  }

  ensureContext() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return true;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.7;
      this.masterGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicEnabled ? 0.24 : 0;
      this.musicGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.55;
      this.sfxGain.connect(this.masterGain);
      return true;
    } catch {
      return false;
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.7, this.ctx.currentTime, 0.02);
    }
  }

  setMusicEnabled(enabled) {
    this.musicEnabled = Boolean(enabled);
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(
        this.musicEnabled ? 0.24 : 0,
        this.ctx.currentTime,
        0.04
      );
    }
    if (!this.musicEnabled) {
      this.stopMusic();
    }
  }

  setDifficulty(factor) {
    this.difficultyFactor = Math.max(0, Math.min(1, factor));
  }

  playTone({ freq, endFreq = null, duration = 0.12, type = 'sine', gain = 0.2, targetGain = null }) {
    if (this.muted || !this.ensureContext()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    osc.connect(g);
    g.connect(targetGain || this.sfxGain);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playLaneSwitch(direction = 1) {
    const startFreq = direction > 0 ? 220 : 260;
    const endFreq = direction > 0 ? 340 : 190;
    this.playTone({ freq: startFreq, endFreq, duration: 0.085, type: 'triangle', gain: 0.16 });
  }

  playStart() {
    if (this.muted || !this.ensureContext()) return;
    const notes = [261.63, 329.63, 392.0, 523.25];
    notes.forEach((n, idx) => {
      setTimeout(() => {
        this.playTone({ freq: n, duration: 0.12, type: 'sawtooth', gain: 0.13 });
      }, idx * 55);
    });
  }

  playCloseCall() {
    if (this.muted || !this.ensureContext()) return;
    this.playTone({ freq: 587.33, endFreq: 880, duration: 0.11, type: 'triangle', gain: 0.24 });
    setTimeout(() => {
      this.playTone({ freq: 880, endFreq: 1174.66, duration: 0.14, type: 'sine', gain: 0.2 });
    }, 65);
  }

  playAchievement() {
    if (this.muted || !this.ensureContext()) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      setTimeout(() => {
        this.playTone({ freq: n, duration: 0.16, type: 'triangle', gain: 0.18 });
      }, idx * 70);
    });
  }

  playCrash() {
    if (this.muted || !this.ensureContext()) return;
    const now = this.ctx.currentTime;

    // Sub impact drop
    this.playTone({ freq: 145, endFreq: 34, duration: 0.42, type: 'sawtooth', gain: 0.36 });

    // Filtered noise burst
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.38);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.35));
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + 0.36);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.42, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    noise.start(now);
  }

  startMusic() {
    if (!this.musicEnabled || this.musicPlaying) return;
    if (!this.ensureContext()) return;
    this.musicPlaying = true;
    this.scheduleNextStep();
  }

  stopMusic() {
    this.musicPlaying = false;
    if (this.schedulerTimer) {
      clearTimeout(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  scheduleNextStep() {
    if (!this.musicPlaying || !this.musicEnabled) return;

    // Synthwave beat scales gently from ~110 BPM to ~132 BPM with game pace
    const bpm = 110 + this.difficultyFactor * 22;
    const stepMs = (60 / bpm / 2) * 1000; // 8th-note steps

    if (!this.muted && this.ctx && this.ctx.state === 'running') {
      this.triggerMusicStep(this.stepIndex);
    }

    this.stepIndex = (this.stepIndex + 1) % 16;
    this.schedulerTimer = setTimeout(() => this.scheduleNextStep(), stepMs);
  }

  triggerMusicStep(step) {
    // Classic night-drive minor progression (A minor -> F -> G -> E)
    const bassProg = [
      110, 110, 110, 110, // A2
      87.31, 87.31, 87.31, 87.31, // F2
      98.0, 98.0, 98.0, 98.0, // G2
      82.41, 82.41, 98.0, 110.0, // E2 -> G2 -> A2
    ];
    const arpProg = [
      440, 523.25, 659.25, 523.25,
      349.23, 440, 523.25, 440,
      392.0, 493.88, 587.33, 493.88,
      329.63, 440, 493.88, 659.25,
    ];

    // Driving 8th-note synthwave bass
    this.playTone({
      freq: bassProg[step],
      duration: 0.14,
      type: 'sawtooth',
      gain: 0.14,
      targetGain: this.musicGain,
    });

    // Shimmering lead arpeggio on alternating steps
    if (step % 2 === 0) {
      this.playTone({
        freq: arpProg[step],
        duration: 0.12,
        type: 'triangle',
        gain: 0.08,
        targetGain: this.musicGain,
      });
    }

    // Soft kick pulse on beats 0, 4, 8, 12
    if (step % 4 === 0) {
      this.playTone({
        freq: 115,
        endFreq: 42,
        duration: 0.11,
        type: 'sine',
        gain: 0.25,
        targetGain: this.musicGain,
      });
    }
  }
}
