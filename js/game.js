(() => {
  "use strict";

  const STORAGE_SCORE = "neonVanguard.highScore";
  const STORAGE_MUTE = "neonVanguard.mute";
  const STORAGE_BOARD = "neonVanguard.leaderboard";
  const STORAGE_NAME = "neonVanguard.lastName";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const wrap = document.getElementById("game-wrap");

  const el = {
    hud: document.getElementById("hud"),
    score: document.getElementById("score"),
    hiScore: document.getElementById("hi-score"),
    wave: document.getElementById("wave"),
    shields: document.getElementById("shields"),
    mute: document.getElementById("mute"),
    waveBanner: document.getElementById("wave-banner"),
    start: document.getElementById("screen-start"),
    scores: document.getElementById("screen-scores"),
    help: document.getElementById("screen-help"),
    over: document.getElementById("screen-over"),
    pause: document.getElementById("screen-pause"),
    bestStart: document.getElementById("best-start"),
    bestOver: document.getElementById("best-over"),
    finalScore: document.getElementById("final-score"),
    finalWave: document.getElementById("final-wave"),
    newBest: document.getElementById("new-best"),
    btnPlay: document.getElementById("btn-play"),
    btnRetry: document.getElementById("btn-retry"),
    btnMenu: document.getElementById("btn-menu"),
    btnScores: document.getElementById("btn-scores"),
    btnHelp: document.getElementById("btn-help"),
    btnScoresBack: document.getElementById("btn-scores-back"),
    btnHelpBack: document.getElementById("btn-help-back"),
    btnSoundMenu: document.getElementById("btn-sound-menu"),
    btnSoundPause: document.getElementById("btn-sound-pause"),
    btnPause: document.getElementById("btn-pause"),
    btnResume: document.getElementById("btn-resume"),
    btnPauseMenu: document.getElementById("btn-pause-menu"),
    scoreBody: document.getElementById("score-body"),
    scoreEmpty: document.getElementById("score-empty"),
    scoreTable: document.getElementById("score-table"),
    nameEntry: document.getElementById("name-entry"),
    nameInput: document.getElementById("name-input"),
    nameStatus: document.getElementById("name-status"),
    btnSaveScore: document.getElementById("btn-save-score"),
    touch: document.getElementById("touch-controls"),
    stick: document.getElementById("stick"),
    knob: document.getElementById("stick-knob"),
    fire: document.getElementById("btn-fire"),
  };

  let W = 0;
  let H = 0;
  let dpr = 1;

  const keys = new Set();
  const stick = { active: false, x: 0, y: 0, id: null };
  let fireHeld = false;
  let mouseFire = false;

  const state = {
    screen: "menu", // menu | scores | help | play | over | pause
    score: 0,
    highScore: 0,
    wave: 1,
    time: 0,
    waveTime: 0,
    spawnAcc: 0,
    shake: 0,
    flash: 0,
    newBest: false,
    killCount: 0,
    scoreAcc: 0,
    restartLock: 0,
    paused: false,
    pendingEntry: false,
    savedEntry: false,
    preferTouch: false,
  };

  const player = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    r: 15,
    hp: 3,
    maxHp: 3,
    cooldown: 0,
    iframes: 0,
    tilt: 0,
  };

  /** @type {any[]} */
  let asteroids = [];
  /** @type {any[]} */
  let bullets = [];
  /** @type {any[]} */
  let particles = [];
  /** @type {any[]} */
  let floaters = [];
  /** @type {any[]} */
  let stars = [];

  let last = performance.now();
  let bannerTimer = 0;

  // ---------------------------------------------------------------------------
  // Audio (never throws — a blocked AudioContext must not block Play)
  // ---------------------------------------------------------------------------
  const audio = {
    ctx: null,
    master: null,
    muted: false,

    initMute() {
      try {
        this.muted = localStorage.getItem(STORAGE_MUTE) === "1";
      } catch (_) {
        this.muted = false;
      }
      this.syncButton();
    },

    ensure() {
      try {
        if (!this.ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          this.ctx = new AC();
          this.master = this.ctx.createGain();
          this.master.gain.value = this.muted ? 0 : 0.55;
          this.master.connect(this.ctx.destination);
        }
        if (this.ctx.state === "suspended") {
          this.ctx.resume().catch(() => {});
        }
      } catch (_) {}
    },

    setMuted(m) {
      this.muted = m;
      try {
        localStorage.setItem(STORAGE_MUTE, m ? "1" : "0");
      } catch (_) {}
      try {
        if (this.master && this.ctx) {
          const g = this.master.gain;
          const t = this.ctx.currentTime;
          g.cancelScheduledValues(t);
          g.setValueAtTime(g.value, t);
          g.linearRampToValueAtTime(m ? 0 : 0.55, t + 0.06);
        }
      } catch (_) {}
      this.syncButton();
    },

    toggle() {
      this.ensure();
      this.setMuted(!this.muted);
    },

    syncButton() {
      const pressed = this.muted ? "true" : "false";
      const label = this.muted ? "Unmute sound" : "Mute sound";
      const text = this.muted ? "SOUND: OFF" : "SOUND: ON";
      if (el.mute) {
        el.mute.setAttribute("aria-pressed", pressed);
        el.mute.setAttribute("aria-label", label);
        el.mute.title = this.muted ? "Unmute (M)" : "Mute (M)";
      }
      for (const btn of [el.btnSoundMenu, el.btnSoundPause]) {
        if (!btn) continue;
        btn.setAttribute("aria-pressed", pressed);
        btn.textContent = text;
      }
    },

    tone(freq, dur, type, gain, slide) {
      if (!this.ctx || this.muted) return;
      try {
        const t = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = type || "square";
        osc.frequency.setValueAtTime(freq, t);
        if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slide), t + dur);
        g.gain.setValueAtTime(gain, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(g);
        g.connect(this.master);
        osc.start(t);
        osc.stop(t + dur + 0.02);
      } catch (_) {}
    },

    noise(dur, gain, freq) {
      if (!this.ctx || this.muted) return;
      try {
        const t = this.ctx.currentTime;
        const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(freq || 900, t);
        filter.frequency.exponentialRampToValueAtTime(120, t + dur);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(gain, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        src.connect(filter);
        filter.connect(g);
        g.connect(this.master);
        src.start(t);
        src.stop(t + dur + 0.02);
      } catch (_) {}
    },

    laser() {
      this.tone(880 + Math.random() * 80, 0.09, "square", 0.07, 240);
    },
    explode(size) {
      const g = size === "large" ? 0.28 : size === "medium" ? 0.18 : 0.12;
      this.noise(size === "large" ? 0.32 : 0.18, g, size === "large" ? 700 : 1100);
      this.tone(size === "large" ? 140 : 200, 0.16, "sawtooth", 0.08, 50);
    },
    hit() {
      this.noise(0.28, 0.3, 600);
      this.tone(180, 0.25, "sawtooth", 0.12, 70);
    },
    ui() {
      this.tone(660, 0.07, "triangle", 0.08);
      this.tone(990, 0.1, "triangle", 0.05);
    },
    start() {
      this.tone(392, 0.12, "square", 0.08);
      setTimeout(() => this.tone(523, 0.12, "square", 0.08), 80);
      setTimeout(() => this.tone(784, 0.18, "square", 0.09), 160);
    },
    gameOver() {
      this.tone(392, 0.2, "sawtooth", 0.1, 200);
      setTimeout(() => this.tone(261, 0.35, "sawtooth", 0.1, 80), 180);
    },
    waveUp() {
      this.tone(523, 0.1, "square", 0.08);
      setTimeout(() => this.tone(659, 0.1, "square", 0.08), 90);
      setTimeout(() => this.tone(784, 0.16, "square", 0.1), 180);
    },
  };

  // ---------------------------------------------------------------------------
  // Leaderboard + HUD
  // ---------------------------------------------------------------------------
  function loadHighScore() {
    try {
      const n = parseInt(localStorage.getItem(STORAGE_SCORE) || "0", 10);
      state.highScore = Number.isFinite(n) ? n : 0;
    } catch (_) {
      state.highScore = 0;
    }
    const board = loadBoard();
    if (board.length && board[0].score > state.highScore) {
      state.highScore = board[0].score;
    }
  }

  function saveHighScore() {
    try {
      localStorage.setItem(STORAGE_SCORE, String(state.highScore));
    } catch (_) {}
  }

  function loadBoard() {
    let board = [];
    try {
      const raw = localStorage.getItem(STORAGE_BOARD);
      board = raw ? JSON.parse(raw) : [];
    } catch (_) {
      board = [];
    }
    if (!Array.isArray(board)) board = [];
    return board
      .filter((e) => e && Number.isFinite(Number(e.score)))
      .map((e) => ({
        name: sanitizeName(e.name) || "ACE",
        score: Math.max(0, Math.floor(Number(e.score))),
        wave: Math.max(1, Math.floor(Number(e.wave) || 1)),
        date: typeof e.date === "string" ? e.date : new Date().toISOString(),
      }))
      .sort((a, b) => b.score - a.score || b.wave - a.wave)
      .slice(0, 10);
  }

  // Import a single best-score from the previous game version, once, at boot only.
  // Never run this during a live game-over or it would invent an "ACE" row for the current run.
  function migrateLegacyScore() {
    const board = loadBoard();
    if (board.length) return;
    let stored = 0;
    try {
      stored = parseInt(localStorage.getItem(STORAGE_SCORE) || "0", 10);
    } catch (_) {
      stored = 0;
    }
    if (!Number.isFinite(stored) || stored <= 0) return;
    saveBoard([{
      name: "ACE",
      score: stored,
      wave: 1,
      date: new Date().toISOString(),
    }]);
  }

  function saveBoard(board) {
    try {
      localStorage.setItem(STORAGE_BOARD, JSON.stringify(board.slice(0, 10)));
    } catch (_) {}
  }

  function sanitizeName(raw) {
    let s = String(raw || "")
      .replace(/[^\w \-]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toUpperCase();
    if (s.length > 10) s = s.slice(0, 10);
    return s;
  }

  function isValidName(s) {
    return s.length >= 3 && s.length <= 10;
  }

  function lastName() {
    try {
      return sanitizeName(localStorage.getItem(STORAGE_NAME) || "");
    } catch (_) {
      return "";
    }
  }

  function rememberName(name) {
    try {
      localStorage.setItem(STORAGE_NAME, name);
    } catch (_) {}
  }

  function qualifies(score) {
    if (score <= 0) return false;
    const board = loadBoard();
    return board.length < 10 || score > board[board.length - 1].score;
  }

  function submitScore(name, score, wave) {
    const clean = sanitizeName(name);
    if (!isValidName(clean)) return false;
    const board = loadBoard();
    board.push({
      name: clean,
      score: Math.floor(score),
      wave: Math.max(1, Math.floor(wave)),
      date: new Date().toISOString(),
    });
    board.sort((a, b) => b.score - a.score || b.wave - a.wave);
    saveBoard(board.slice(0, 10));
    rememberName(clean);
    if (score > state.highScore) {
      state.highScore = Math.floor(score);
      saveHighScore();
    }
    return true;
  }

  function formatDate(iso) {
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return "—";
      return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
    } catch (_) {
      return "—";
    }
  }

  function renderBoard() {
    const board = loadBoard();
    el.scoreBody.innerHTML = "";
    const empty = board.length === 0;
    el.scoreEmpty.hidden = !empty;
    el.scoreTable.hidden = empty;
    board.forEach((row, i) => {
      const tr = document.createElement("tr");
      tr.innerHTML =
        "<td>" + (i + 1) + "</td>" +
        "<td>" + escapeHtml(row.name) + "</td>" +
        "<td>" + row.score + "</td>" +
        "<td>" + row.wave + "</td>" +
        "<td>" + escapeHtml(formatDate(row.date)) + "</td>";
      el.scoreBody.appendChild(tr);
    });
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function maybeSavePending() {
    if (!state.pendingEntry || state.savedEntry) return;
    const name = sanitizeName(el.nameInput.value);
    if (isValidName(name)) {
      if (submitScore(name, state.score, state.wave)) {
        state.savedEntry = true;
        state.pendingEntry = false;
      }
    }
  }

  function setScore(n) {
    state.score = Math.max(0, Math.floor(n));
    el.score.textContent = String(state.score);
    if (state.score > state.highScore) {
      state.highScore = state.score;
      state.newBest = true;
      el.hiScore.textContent = String(state.highScore);
    }
  }

  function renderShields() {
    el.shields.innerHTML = "";
    for (let i = 0; i < player.maxHp; i++) {
      const pip = document.createElement("span");
      pip.className = "pip" + (i < player.hp ? "" : " empty");
      el.shields.appendChild(pip);
    }
  }

  function showBanner(text) {
    el.waveBanner.textContent = text;
    el.waveBanner.hidden = false;
    bannerTimer = 1.6;
  }

  function syncMenuScores() {
    el.bestStart.textContent = String(state.highScore);
    el.bestOver.textContent = String(state.highScore);
    el.hiScore.textContent = String(state.highScore);
  }

  function hideAllPanels() {
    el.start.hidden = true;
    el.scores.hidden = true;
    el.help.hidden = true;
    el.over.hidden = true;
    el.pause.hidden = true;
  }

  // ---------------------------------------------------------------------------
  // Layout
  // ---------------------------------------------------------------------------
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const vv = window.visualViewport;
    W = Math.max(1, Math.round(vv && vv.width ? vv.width : window.innerWidth));
    H = Math.max(1, Math.round(vv && vv.height ? vv.height : window.innerHeight));
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (stars.length === 0) seedStars();
  }

  function isTouchUI() {
    return state.preferTouch ||
      window.matchMedia("(hover: none) and (pointer: coarse)").matches ||
      (navigator.maxTouchPoints || 0) > 0;
  }

  function showTouchControls(on) {
    el.touch.hidden = !on;
  }

  function seedStars() {
    stars = [];
    const count = Math.min(180, Math.floor((W * H) / 9000));
    for (let i = 0; i < count; i++) {
      stars.push({
        x: Math.random() * W,
        y: Math.random() * H,
        z: Math.random() * 3 + 0.3,
        p: Math.random() * Math.PI * 2,
        tw: 0.5 + Math.random() * 1.5,
      });
    }
  }

  function rand(a, b) {
    return a + Math.random() * (b - a);
  }

  function pick(arr) {
    return arr[(Math.random() * arr.length) | 0];
  }

  function isTyping() {
    const a = document.activeElement;
    if (!a) return false;
    const tag = a.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || a.isContentEditable;
  }

  // ---------------------------------------------------------------------------
  // Entities
  // ---------------------------------------------------------------------------
  function resetPlayer() {
    player.x = W * 0.5;
    player.y = H * 0.76;
    player.vx = 0;
    player.vy = 0;
    player.hp = player.maxHp;
    player.cooldown = 0;
    player.iframes = 1.2;
    player.tilt = 0;
  }

  function makeAsteroid(kind, x, y, vx, vy) {
    const specs = {
      large: { r: rand(38, 50), hp: 3, spin: rand(-1.1, 1.1) },
      medium: { r: rand(22, 32), hp: 2, spin: rand(-1.8, 1.8) },
      small: { r: rand(11, 17), hp: 1, spin: rand(-2.8, 2.8) },
    };
    const s = specs[kind];
    const verts = [];
    const n = 7 + ((Math.random() * 4) | 0);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.12, 0.12);
      const rr = s.r * rand(0.72, 1.14);
      verts.push({ a, r: rr });
    }
    const palette = kind === "large"
      ? { stroke: "#ff4ae0", fill: "rgba(90, 0, 70, 0.45)", core: "#ffb0f0" }
      : kind === "medium"
        ? { stroke: "#c56bff", fill: "rgba(50, 0, 90, 0.4)", core: "#e0b0ff" }
        : { stroke: "#4ef0ff", fill: "rgba(0, 50, 80, 0.4)", core: "#b8ffff" };
    return {
      kind,
      x, y, vx, vy,
      r: s.r,
      hp: s.hp,
      maxHp: s.hp,
      angle: rand(0, Math.PI * 2),
      spin: s.spin,
      verts,
      palette,
    };
  }

  function spawnAsteroid(forcedKind, attract) {
    const wave = attract ? 1 : state.wave;
    let kind = forcedKind;
    if (!kind) {
      const r = Math.random();
      if (wave < 2) kind = r < 0.45 ? "large" : r < 0.8 ? "medium" : "small";
      else if (wave < 4) kind = r < 0.28 ? "large" : r < 0.65 ? "medium" : "small";
      else kind = r < 0.18 ? "large" : r < 0.5 ? "medium" : "small";
    }

    const speed = (kind === "small" ? rand(90, 160) : kind === "medium" ? rand(70, 120) : rand(50, 95))
      * (1 + (wave - 1) * 0.12);
    const edge = Math.random();
    let x, y, vx, vy;
    const sideChance = wave >= 3 ? 0.28 : 0.08;
    if (edge < sideChance) {
      const left = Math.random() < 0.5;
      x = left ? -40 : W + 40;
      y = rand(40, H * 0.55);
      vx = (left ? 1 : -1) * speed * rand(0.6, 1);
      vy = speed * rand(0.2, 0.7);
    } else {
      x = rand(30, W - 30);
      y = -50;
      vx = rand(-50, 50) * (1 + wave * 0.05);
      vy = speed;
    }
    asteroids.push(makeAsteroid(kind, x, y, vx, vy));
  }

  function shoot() {
    if (state.screen !== "play" || state.paused || player.hp <= 0) return;
    if (player.cooldown > 0) return;
    player.cooldown = Math.max(0.09, 0.16 - state.wave * 0.008);
    const tilt = player.tilt;
    const speed = 820;
    const spread = 0.04 * tilt;
    bullets.push({
      x: player.x + Math.sin(tilt) * 16,
      y: player.y - 22,
      vx: Math.sin(tilt + spread) * speed,
      vy: -Math.cos(tilt) * speed,
      r: 3.2,
      life: 1.1,
    });
    for (let i = 0; i < 4; i++) {
      particles.push({
        x: player.x,
        y: player.y - 20,
        vx: rand(-40, 40),
        vy: rand(-160, -40),
        life: rand(0.12, 0.22),
        max: 0.22,
        r: rand(1.2, 2.4),
        color: pick(["#fff", "#00f0ff", "#b8ffff"]),
        decay: 1,
      });
    }
    player.vy += 18;
    audio.laser();
  }

  function burst(x, y, count, colors, speed, life) {
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const s = rand(speed * 0.2, speed);
      particles.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: rand(life * 0.4, life),
        max: life,
        r: rand(1.2, 3.6),
        color: pick(colors),
        decay: 1,
      });
    }
  }

  function shockwave(x, y, color) {
    particles.push({
      x, y, vx: 0, vy: 0,
      life: 0.35,
      max: 0.35,
      r: 8,
      grow: 180,
      color,
      decay: 1,
      ring: true,
    });
  }

  function addFloater(x, y, text) {
    floaters.push({ x, y, text, life: 0.8, vy: -50 });
  }

  function destroyAsteroid(a, scored) {
    const colors = a.kind === "small"
      ? ["#4ef0ff", "#ffffff", "#00f0ff", "#9cf"]
      : a.kind === "medium"
        ? ["#c56bff", "#ffffff", "#ff2bd6", "#e0b0ff"]
        : ["#ff4ae0", "#ffd36a", "#ffffff", "#ff2bd6"];
    burst(a.x, a.y, a.kind === "large" ? 28 : a.kind === "medium" ? 18 : 12, colors, a.kind === "large" ? 280 : 200, 0.55);
    shockwave(a.x, a.y, a.palette.stroke);
    audio.explode(a.kind);

    if (scored) {
      const pts = (a.kind === "large" ? 200 : a.kind === "medium" ? 100 : 50) + (state.wave - 1) * 15;
      setScore(state.score + pts);
      addFloater(a.x, a.y, "+" + pts);
      state.killCount++;
    }

    const idx = asteroids.indexOf(a);
    if (idx >= 0) asteroids.splice(idx, 1);

    if (a.kind === "large") {
      for (let i = 0; i < 2; i++) {
        asteroids.push(makeAsteroid(
          "medium",
          a.x + rand(-10, 10),
          a.y + rand(-10, 10),
          a.vx + rand(-80, 80),
          a.vy * 0.4 + rand(-20, 90)
        ));
      }
    } else if (a.kind === "medium") {
      for (let i = 0; i < 2; i++) {
        asteroids.push(makeAsteroid(
          "small",
          a.x + rand(-8, 8),
          a.y + rand(-8, 8),
          a.vx + rand(-110, 110),
          a.vy * 0.4 + rand(-20, 110)
        ));
      }
    }
  }

  function hitPlayer(a) {
    if (player.iframes > 0) return;
    player.hp -= 1;
    player.iframes = 1.5;
    state.shake = 14;
    state.flash = 0.35;
    renderShields();
    audio.hit();
    burst(player.x, player.y, 22, ["#00f0ff", "#ff2bd6", "#ffffff"], 260, 0.5);
    shockwave(player.x, player.y, "#00f0ff");
    if (a) destroyAsteroid(a, false);
    if (player.hp <= 0) gameOver();
  }

  // ---------------------------------------------------------------------------
  // Game flow
  // ---------------------------------------------------------------------------
  function startGame() {
    try { audio.ensure(); audio.start(); } catch (_) {}
    state.screen = "play";
    state.paused = false;
    state.score = 0;
    state.wave = 1;
    state.time = 0;
    state.waveTime = 0;
    state.spawnAcc = 0.4;
    state.shake = 0;
    state.flash = 0;
    state.newBest = false;
    state.killCount = 0;
    state.scoreAcc = 0;
    state.restartLock = 0;
    state.pendingEntry = false;
    state.savedEntry = false;
    asteroids = [];
    bullets = [];
    particles = [];
    floaters = [];
    resetPlayer();
    el.score.textContent = "0";
    el.wave.textContent = "1";
    hideAllPanels();
    el.newBest.hidden = true;
    el.nameEntry.hidden = true;
    el.hud.hidden = false;
    el.btnPause.hidden = false;
    document.body.classList.add("playing");
    showTouchControls(isTouchUI());
    renderShields();
    showBanner("WAVE 1");
    try { wrap.focus({ preventScroll: true }); } catch (_) { try { wrap.focus(); } catch (__) {} }
    for (let i = 0; i < 3; i++) spawnAsteroid(i === 0 ? "large" : "medium");
  }

  function gameOver() {
    if (state.screen !== "play") return;
    state.screen = "over";
    state.paused = false;
    audio.gameOver();
    state.restartLock = 0.7;
    saveHighScore();
    burst(player.x, player.y, 40, ["#00f0ff", "#ff2bd6", "#ffd36a", "#fff"], 320, 0.8);
    el.finalScore.textContent = String(state.score);
    if (el.finalWave) el.finalWave.textContent = String(state.wave);
    syncMenuScores();
    el.newBest.hidden = !state.newBest;
    const madeBoard = qualifies(state.score);
    state.pendingEntry = madeBoard;
    state.savedEntry = false;
    el.nameEntry.hidden = !madeBoard;
    el.nameStatus.textContent = "";
    el.nameStatus.classList.remove("error");
    if (madeBoard) {
      el.nameInput.value = lastName();
      setTimeout(() => {
        try { el.nameInput.focus(); el.nameInput.select(); } catch (_) {}
      }, 50);
    }
    hideAllPanels();
    el.over.hidden = false;
    el.hud.hidden = false;
    el.btnPause.hidden = true;
    document.body.classList.remove("playing");
    showTouchControls(false);
    fireHeld = false;
    mouseFire = false;
    stick.active = false;
    stick.x = 0;
    stick.y = 0;
    resetKnob();
  }

  function showMenu() {
    maybeSavePending();
    state.screen = "menu";
    state.paused = false;
    hideAllPanels();
    el.start.hidden = false;
    el.hud.hidden = true;
    el.btnPause.hidden = true;
    document.body.classList.remove("playing");
    showTouchControls(false);
    fireHeld = false;
    mouseFire = false;
    endStick({});
    syncMenuScores();
    try { el.btnPlay.focus({ preventScroll: true }); } catch (_) { try { el.btnPlay.focus(); } catch (__) {} }
  }

  function showScores() {
    maybeSavePending();
    state.screen = "scores";
    state.paused = false;
    hideAllPanels();
    renderBoard();
    el.scores.hidden = false;
    el.hud.hidden = true;
    el.btnPause.hidden = true;
    document.body.classList.remove("playing");
    showTouchControls(false);
  }

  function showHelp() {
    state.screen = "help";
    hideAllPanels();
    el.help.hidden = false;
    el.hud.hidden = true;
    el.btnPause.hidden = true;
  }

  function setPaused(on) {
    if (state.screen !== "play" && !(state.screen === "pause" && !on)) return;
    if (state.screen !== "play" && state.screen !== "pause") return;
    state.paused = !!on;
    if (state.paused) {
      state.screen = "pause";
      el.pause.hidden = false;
      fireHeld = false;
      mouseFire = false;
      keys.clear();
      endStick({});
      showTouchControls(false);
      try { el.btnResume.focus({ preventScroll: true }); } catch (_) {}
    } else {
      state.screen = "play";
      el.pause.hidden = true;
      showTouchControls(isTouchUI());
      last = performance.now();
      try { wrap.focus({ preventScroll: true }); } catch (_) {}
    }
  }

  function togglePause() {
    if (state.screen === "play") setPaused(true);
    else if (state.screen === "pause") setPaused(false);
  }

  // ---------------------------------------------------------------------------
  // Update / draw
  // ---------------------------------------------------------------------------
  function spawnRate() {
    return Math.max(0.28, 1.15 - (state.wave - 1) * 0.12);
  }

  function update(dt) {
    state.time += dt;
    if (state.restartLock > 0) state.restartLock = Math.max(0, state.restartLock - dt);
    if (bannerTimer > 0) {
      bannerTimer -= dt;
      if (bannerTimer <= 0) el.waveBanner.hidden = true;
    }
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 28);
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt);

    if (state.screen !== "play") {
      if (asteroids.length < 5 && Math.random() < dt * 0.8) {
        spawnAsteroid(pick(["large", "medium", "small"]), true);
      }
      updateAsteroids(dt, true);
      updateParticles(dt);
      return;
    }

    state.waveTime += dt;
    const nextAt = 18 + state.wave * 2;
    if (state.waveTime >= nextAt) {
      state.wave += 1;
      state.waveTime = 0;
      el.wave.textContent = String(state.wave);
      showBanner("WAVE " + state.wave);
      audio.waveUp();
    }

    state.scoreAcc += dt * (4 + state.wave);
    if (state.scoreAcc >= 1) {
      const add = Math.floor(state.scoreAcc);
      state.scoreAcc -= add;
      setScore(state.score + add);
    }

    updatePlayer(dt);

    if (fireHeld || mouseFire || keys.has(" ")) shoot();

    state.spawnAcc += dt;
    const rate = spawnRate();
    while (state.spawnAcc >= rate) {
      state.spawnAcc -= rate;
      spawnAsteroid();
      if (state.wave >= 5 && Math.random() < 0.25) spawnAsteroid("small");
    }

    updateBullets(dt);
    updateAsteroids(dt, false);
    collisions();
    updateParticles(dt);
  }

  function updatePlayer(dt) {
    let ax = 0;
    let ay = 0;
    if (keys.has("arrowleft") || keys.has("a")) ax -= 1;
    if (keys.has("arrowright") || keys.has("d")) ax += 1;
    if (keys.has("arrowup") || keys.has("w")) ay -= 1;
    if (keys.has("arrowdown") || keys.has("s")) ay += 1;
    if (stick.active) {
      ax += stick.x;
      ay += stick.y;
    }
    const mag = Math.hypot(ax, ay);
    if (mag > 1) {
      ax /= mag;
      ay /= mag;
    }

    const accel = 2800;
    const maxSpeed = 520;
    player.vx += ax * accel * dt;
    player.vy += ay * accel * dt;

    const damp = Math.pow(0.08, dt);
    if (ax === 0) player.vx *= damp;
    if (ay === 0) player.vy *= damp;

    const spd = Math.hypot(player.vx, player.vy);
    if (spd > maxSpeed) {
      player.vx = (player.vx / spd) * maxSpeed;
      player.vy = (player.vy / spd) * maxSpeed;
    }

    player.x += player.vx * dt;
    player.y += player.vy * dt;

    const touch = isTouchUI();
    const side = touch ? (H < 520 ? 86 : 100) : 22;
    const top = 70;
    const bot = touch ? (H < 520 ? 108 : 150) : 28;
    player.x = Math.max(side, Math.min(W - side, player.x));
    player.y = Math.max(top, Math.min(H - bot, player.y));

    player.tilt += (ax * 0.35 - player.tilt) * Math.min(1, dt * 10);
    player.cooldown = Math.max(0, player.cooldown - dt);
    if (player.iframes > 0) player.iframes = Math.max(0, player.iframes - dt);

    if (Math.random() < 0.9) {
      particles.push({
        x: player.x + rand(-4, 4) - Math.sin(player.tilt) * 6,
        y: player.y + 16,
        vx: rand(-20, 20) - player.vx * 0.1,
        vy: rand(40, 120),
        life: rand(0.15, 0.35),
        max: 0.35,
        r: rand(1.4, 3.2),
        color: pick(["#ff2bd6", "#ff8ae8", "#00f0ff", "#ffd36a"]),
        decay: 1,
      });
    }
  }

  function updateBullets(dt) {
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0 || b.y < -20 || b.x < -20 || b.x > W + 20) {
        bullets.splice(i, 1);
      }
    }
  }

  function updateAsteroids(dt, attract) {
    for (let i = asteroids.length - 1; i >= 0; i--) {
      const a = asteroids[i];
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      a.angle += a.spin * dt;
      if (a.y > H + 80 || a.x < -100 || a.x > W + 100) {
        asteroids.splice(i, 1);
      }
    }
  }

  function collisions() {
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      for (let j = 0; j < asteroids.length; j++) {
        const a = asteroids[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        if (dx * dx + dy * dy < (a.r + b.r) * (a.r + b.r)) {
          bullets.splice(i, 1);
          a.hp -= 1;
          burst(b.x, b.y, 6, [a.palette.stroke, "#fff"], 140, 0.25);
          if (a.hp <= 0) destroyAsteroid(a, true);
          break;
        }
      }
    }

    if (player.hp <= 0) return;
    const pr = player.r * 0.78;
    for (let j = 0; j < asteroids.length; j++) {
      const a = asteroids[j];
      const dx = a.x - player.x;
      const dy = a.y - player.y;
      if (dx * dx + dy * dy < (a.r + pr) * (a.r + pr)) {
        hitPlayer(a);
        break;
      }
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.ring) p.r += (p.grow || 0) * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      f.y += f.vy * dt;
      f.life -= dt;
      if (f.life <= 0) floaters.splice(i, 1);
    }
  }

  function draw() {
    const sx = state.shake ? rand(-state.shake, state.shake) : 0;
    const sy = state.shake ? rand(-state.shake, state.shake) : 0;
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    ctx.translate(sx, sy);

    drawBackdrop();
    drawSynthGrid();
    drawStars();
    drawParticles(false);
    drawAsteroids();
    drawBullets();
    if (state.screen === "play" || state.screen === "pause") drawShip();
    drawParticles(true);
    drawFloaters();

    if (state.flash > 0) {
      ctx.fillStyle = `rgba(255, 80, 180, ${state.flash * 0.35})`;
      ctx.fillRect(-20, -20, W + 40, H + 40);
    }

    ctx.restore();
  }

  function drawBackdrop() {
    const g = ctx.createRadialGradient(W * 0.5, H * 0.2, 20, W * 0.5, H * 0.4, Math.max(W, H) * 0.85);
    g.addColorStop(0, "#1c0a42");
    g.addColorStop(0.45, "#0b031c");
    g.addColorStop(1, "#05010d");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    drawNebula(W * 0.22, H * 0.28, 260, "rgba(255, 43, 214, 0.10)");
    drawNebula(W * 0.78, H * 0.18, 300, "rgba(0, 180, 255, 0.10)");
    drawNebula(W * 0.6, H * 0.55, 220, "rgba(120, 40, 255, 0.08)");
  }

  function drawNebula(x, y, r, color) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawStars() {
    const t = state.time;
    ctx.save();
    for (const s of stars) {
      const tw = 0.45 + 0.55 * Math.sin(t * s.tw + s.p);
      const drift = (t * (8 + s.z * 18)) % (H + 20);
      const y = (s.y + drift) % (H + 20) - 10;
      ctx.globalAlpha = tw;
      ctx.fillStyle = s.z > 2 ? "#ffffff" : s.z > 1.2 ? "#b8ffff" : "#7aa0ff";
      const sz = s.z * 0.85;
      ctx.fillRect(s.x, y, sz, sz);
      if (s.z > 2.2) {
        ctx.globalAlpha = tw * 0.35;
        ctx.fillRect(s.x - 1.5, y, sz + 3, 0.6);
      }
    }
    ctx.restore();
  }

  function drawSynthGrid() {
    const vpX = W * 0.5;
    const vpY = H * 0.4;
    const scroll = (state.time * (0.22 + (state.screen === "play" ? state.wave * 0.015 : 0.01))) % 1;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, vpY, W, H - vpY);
    ctx.clip();

    ctx.lineWidth = 1;
    const rows = 18;
    for (let i = 0; i < rows; i++) {
      const p = (i + scroll) / rows;
      const y = vpY + Math.pow(p, 1.55) * (H - vpY + 20);
      ctx.strokeStyle = `rgba(0, 240, 255, ${0.04 + 0.22 * p})`;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    const cols = 16;
    for (let i = -cols; i <= cols; i++) {
      const xBottom = vpX + i * (W / 9);
      ctx.strokeStyle = "rgba(0, 240, 255, 0.14)";
      ctx.beginPath();
      ctx.moveTo(vpX, vpY);
      ctx.lineTo(xBottom, H + 40);
      ctx.stroke();
    }

    const hg = ctx.createLinearGradient(0, vpY - 8, 0, vpY + 60);
    hg.addColorStop(0, "rgba(255, 43, 214, 0.0)");
    hg.addColorStop(0.2, "rgba(255, 43, 214, 0.35)");
    hg.addColorStop(0.45, "rgba(0, 240, 255, 0.2)");
    hg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = hg;
    ctx.fillRect(0, vpY - 8, W, 80);
    ctx.restore();
  }

  function drawAsteroids() {
    for (const a of asteroids) {
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(a.angle);
      ctx.beginPath();
      for (let i = 0; i < a.verts.length; i++) {
        const v = a.verts[i];
        const x = Math.cos(v.a) * v.r;
        const y = Math.sin(v.a) * v.r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = a.palette.fill;
      ctx.fill();
      ctx.shadowColor = a.palette.stroke;
      ctx.shadowBlur = 18;
      ctx.strokeStyle = a.palette.stroke;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(0, 0, a.r * 0.22, 0, Math.PI * 2);
      ctx.fillStyle = a.palette.core;
      ctx.globalAlpha = 0.55 + 0.25 * Math.sin(state.time * 4 + a.angle);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawBullets() {
    ctx.save();
    for (const b of bullets) {
      ctx.shadowColor = "#00f0ff";
      ctx.shadowBlur = 16;
      const g = ctx.createLinearGradient(b.x, b.y + 12, b.x, b.y - 10);
      g.addColorStop(0, "rgba(0, 240, 255, 0)");
      g.addColorStop(0.4, "#00f0ff");
      g.addColorStop(1, "#ffffff");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(b.x, b.y, 2.2, 9, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawShip() {
    const blink = player.iframes > 0 && !state.paused && Math.sin(state.time * 28) > 0;
    if (blink) return;
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.tilt);

    const eg = ctx.createRadialGradient(0, 20, 0, 0, 22, 28);
    eg.addColorStop(0, "rgba(255, 43, 214, 0.85)");
    eg.addColorStop(0.4, "rgba(255, 43, 214, 0.25)");
    eg.addColorStop(1, "rgba(255, 43, 214, 0)");
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.arc(0, 22, 28, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowColor = "#00f0ff";
    ctx.shadowBlur = 22;
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(14, 8);
    ctx.lineTo(6, 4);
    ctx.lineTo(8, 16);
    ctx.lineTo(0, 10);
    ctx.lineTo(-8, 16);
    ctx.lineTo(-6, 4);
    ctx.lineTo(-14, 8);
    ctx.closePath();
    ctx.fillStyle = "rgba(0, 30, 50, 0.9)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#00f0ff";
    ctx.stroke();

    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(4, 0);
    ctx.lineTo(0, 2);
    ctx.lineTo(-4, 0);
    ctx.closePath();
    ctx.fillStyle = "#b8ffff";
    ctx.fill();

    if (player.iframes > 0) {
      ctx.shadowBlur = 0;
      ctx.strokeStyle = `rgba(0, 240, 255, ${Math.min(1, player.iframes)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawParticles(front) {
    ctx.save();
    for (const p of particles) {
      const isFront = !p.ring;
      if (front && !isFront) continue;
      if (!front && isFront) continue;
      const a = Math.max(0, p.life / p.max);
      ctx.globalAlpha = a;
      if (p.ring) {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3 * a;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * a, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawFloaters() {
    ctx.save();
    ctx.font = "700 14px Orbitron, sans-serif";
    ctx.textAlign = "center";
    ctx.shadowColor = "#ffd36a";
    ctx.shadowBlur = 8;
    for (const f of floaters) {
      ctx.globalAlpha = Math.max(0, f.life / 0.8);
      ctx.fillStyle = "#ffd36a";
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Input
  // ---------------------------------------------------------------------------
  function keyName(e) {
    if (e.key === " ") return " ";
    return e.key.toLowerCase();
  }

  function onKeyDown(e) {
    const k = keyName(e);

    if (isTyping()) {
      if (k === "escape") {
        el.nameInput.blur();
      }
      return;
    }

    if (["arrowleft", "arrowright", "arrowup", "arrowdown", " ", "w", "a", "s", "d"].includes(k)) {
      e.preventDefault();
    }
    keys.add(k);
    if (e.repeat) return;

    if (k === "m") {
      audio.toggle();
      return;
    }
    if (k === "p" || k === "escape") {
      if (state.screen === "play" || state.screen === "pause") {
        e.preventDefault();
        togglePause();
      }
      return;
    }

    const onButton = e.target && e.target.closest && e.target.closest("button, a");
    if ((k === "enter" || k === " ") && state.screen === "menu") {
      if (onButton && onButton.id !== "btn-play") return;
      e.preventDefault();
      startGame();
    } else if ((k === "enter" || k === " ") && state.screen === "over" && state.restartLock <= 0) {
      if (onButton && onButton.id !== "btn-retry") return;
      e.preventDefault();
      maybeSavePending();
      startGame();
    } else if ((k === "enter" || k === " ") && state.screen === "pause") {
      if (onButton && onButton.id !== "btn-resume") return;
      e.preventDefault();
      setPaused(false);
    }
  }

  function onKeyUp(e) {
    keys.delete(keyName(e));
  }

  function resetKnob() {
    el.knob.style.transform = "translate(0px, 0px)";
  }

  function bindStick(e) {
    if (e.pointerId === undefined) return;
    stick.active = true;
    stick.id = e.pointerId;
    try { el.stick.setPointerCapture(e.pointerId); } catch (_) {}
    moveStick(e);
  }

  function moveStick(e) {
    if (!stick.active || e.pointerId !== stick.id) return;
    const rect = el.stick.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const max = rect.width * 0.36;
    const m = Math.hypot(dx, dy);
    if (m > max) {
      dx = (dx / m) * max;
      dy = (dy / m) * max;
    }
    stick.x = dx / max;
    stick.y = dy / max;
    el.knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  function endStick(e) {
    if (e && stick.id !== null && e.pointerId !== undefined && e.pointerId !== stick.id) return;
    stick.active = false;
    stick.id = null;
    stick.x = 0;
    stick.y = 0;
    resetKnob();
  }

  function bindPress(node, fn) {
    if (!node) return;
    let locked = false;
    const go = (e) => {
      if (e) {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
      }
      if (locked) return;
      locked = true;
      try {
        audio.ensure();
        fn(e);
      } finally {
        setTimeout(() => { locked = false; }, 350);
      }
    };
    // touchend + preventDefault is the reliable iOS Safari path (and unlocks AudioContext).
    node.addEventListener("touchstart", (e) => {
      state.preferTouch = true;
      audio.ensure();
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
    node.addEventListener("touchend", go, { passive: false });
    node.addEventListener("click", go);
    node.addEventListener("pointerup", (e) => {
      if (e.pointerType === "touch" || e.pointerType === "pen") go(e);
    });
  }

  function loop(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (!document.hidden) {
      if (!state.paused) update(dt);
      draw();
    }
    requestAnimationFrame(loop);
  }

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------
  function boot() {
    loadHighScore();
    loadBoard();
    audio.initMute();
    syncMenuScores();
    resize();
    showMenu();

    for (let i = 0; i < 4; i++) spawnAsteroid(pick(["large", "medium", "small"]), true);

    window.addEventListener("resize", resize);
    window.addEventListener("orientationchange", () => setTimeout(resize, 80));
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", resize);
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    bindPress(el.btnPlay, () => { audio.ensure(); audio.ui(); startGame(); });
    bindPress(el.btnRetry, () => {
      if (state.restartLock > 0) return;
      audio.ensure();
      audio.ui();
      maybeSavePending();
      startGame();
    });
    bindPress(el.btnMenu, () => { audio.ui(); showMenu(); });
    bindPress(el.btnScores, () => { audio.ensure(); audio.ui(); showScores(); });
    bindPress(el.btnHelp, () => { audio.ensure(); audio.ui(); showHelp(); });
    bindPress(el.btnScoresBack, () => { audio.ui(); showMenu(); });
    bindPress(el.btnHelpBack, () => { audio.ui(); showMenu(); });
    bindPress(el.btnSoundMenu, () => audio.toggle());
    bindPress(el.btnSoundPause, () => audio.toggle());
    bindPress(el.mute, () => audio.toggle());
    bindPress(el.btnPause, () => { if (state.screen === "play") setPaused(true); });
    bindPress(el.btnResume, () => setPaused(false));
    bindPress(el.btnPauseMenu, () => { audio.ui(); showMenu(); });

    el.nameEntry.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = sanitizeName(el.nameInput.value);
      if (!isValidName(name)) {
        el.nameStatus.textContent = "Name must be 3–10 letters or numbers.";
        el.nameStatus.classList.add("error");
        return;
      }
      if (submitScore(name, state.score, state.wave)) {
        state.savedEntry = true;
        state.pendingEntry = false;
        el.nameStatus.textContent = "SAVED TO LOCAL BOARD";
        el.nameStatus.classList.remove("error");
        syncMenuScores();
        audio.ui();
      }
    });

    canvas.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch") return; // touchstart handles iOS
      if (state.screen !== "play" || state.paused) return;
      if (e.target === el.fire || e.target === el.stick || el.stick.contains(e.target)) return;
      mouseFire = true;
      audio.ensure();
      shoot();
    });
    canvas.addEventListener("touchstart", (e) => {
      if (state.screen !== "play" || state.paused) return;
      if (e.target === el.fire || e.target === el.stick || el.stick.contains(e.target)) return;
      if (e.cancelable) e.preventDefault();
      mouseFire = true;
      audio.ensure();
      shoot();
    }, { passive: false });
    canvas.addEventListener("touchend", () => { mouseFire = false; }, { passive: true });
    canvas.addEventListener("touchcancel", () => { mouseFire = false; }, { passive: true });
    window.addEventListener("pointerup", () => { mouseFire = false; });
    window.addEventListener("pointercancel", () => { mouseFire = false; });

    el.fire.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch") return;
      e.preventDefault();
      e.stopPropagation();
      fireHeld = true;
      el.fire.classList.add("firing");
      audio.ensure();
      shoot();
    });
    const releaseFire = () => {
      fireHeld = false;
      el.fire.classList.remove("firing");
    };
    el.fire.addEventListener("pointerup", releaseFire);
    el.fire.addEventListener("pointercancel", releaseFire);
    el.fire.addEventListener("pointerleave", releaseFire);

    el.stick.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch") return;
      e.preventDefault();
      e.stopPropagation();
      bindStick(e);
    });
    el.stick.addEventListener("pointermove", moveStick);
    el.stick.addEventListener("pointerup", endStick);
    el.stick.addEventListener("pointercancel", endStick);

    const unlockAudio = () => { audio.ensure(); };
    document.addEventListener("touchstart", unlockAudio, { capture: true, passive: true });
    document.addEventListener("pointerdown", unlockAudio, { capture: true });
    document.addEventListener("click", unlockAudio, { capture: true });

    window.addEventListener("touchstart", (e) => {
      state.preferTouch = true;
      audio.ensure();
      if (state.screen === "play" && !state.paused) showTouchControls(true);
    }, { passive: true });

    // Block page scroll / bounce / pinch-zoom, except when a menu panel itself must scroll.
    const inScrollablePanel = (target) => {
      const panel = target && target.closest && target.closest(".panel");
      if (!panel || panel.hidden) return false;
      return panel.scrollHeight > panel.clientHeight + 1;
    };
    document.addEventListener("touchmove", (e) => {
      if (state.screen === "play" && !state.paused) {
        if (e.cancelable) e.preventDefault();
        return;
      }
      if (e.touches && e.touches.length > 1) {
        if (e.cancelable) e.preventDefault();
        return;
      }
      const target = e.target;
      if (target && target.closest && target.closest("input, textarea")) return;
      if (inScrollablePanel(target)) return;
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
    ["gesturestart", "gesturechange", "gestureend"].forEach((ev) => {
      document.addEventListener(ev, (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    });

    // Touch fallbacks for stick + FIRE (iOS Safari can be flaky with pointer capture).
    const touchPos = (e, id) => {
      const list = e.touches && e.touches.length ? e.touches : e.changedTouches;
      if (!list || !list.length) return null;
      if (id != null) {
        for (let i = 0; i < list.length; i++) {
          if ("t" + list[i].identifier === id) return list[i];
        }
      }
      return list[0];
    };
    el.stick.addEventListener("touchstart", (e) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      state.preferTouch = true;
      const t = e.changedTouches[0];
      if (!t || stick.active) return;
      stick.active = true;
      stick.id = "t" + t.identifier;
      moveStick({ pointerId: stick.id, clientX: t.clientX, clientY: t.clientY });
    }, { passive: false });
    el.stick.addEventListener("touchmove", (e) => {
      if (e.cancelable) e.preventDefault();
      const t = touchPos(e, stick.id);
      if (!t || !stick.active) return;
      moveStick({ pointerId: stick.id, clientX: t.clientX, clientY: t.clientY });
    }, { passive: false });
    const endStickTouch = (e) => {
      if (e.cancelable) e.preventDefault();
      if (!stick.active || typeof stick.id !== "string" || stick.id.charAt(0) !== "t") return;
      const t = e.changedTouches && e.changedTouches[0];
      if (t && stick.id !== "t" + t.identifier) return;
      endStick({ pointerId: stick.id });
    };
    el.stick.addEventListener("touchend", endStickTouch, { passive: false });
    el.stick.addEventListener("touchcancel", endStickTouch, { passive: false });

    el.fire.addEventListener("touchstart", (e) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      state.preferTouch = true;
      fireHeld = true;
      el.fire.classList.add("firing");
      audio.ensure();
      shoot();
    }, { passive: false });
    const releaseFireTouch = (e) => {
      if (e.cancelable) e.preventDefault();
      fireHeld = false;
      el.fire.classList.remove("firing");
    };
    el.fire.addEventListener("touchend", releaseFireTouch, { passive: false });
    el.fire.addEventListener("touchcancel", releaseFireTouch, { passive: false });

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        keys.clear();
        fireHeld = false;
        mouseFire = false;
        endStick({});
        saveHighScore();
        if (state.screen === "play") setPaused(true);
      } else {
        last = performance.now();
      }
    });
    window.addEventListener("pagehide", saveHighScore);

    last = performance.now();
    requestAnimationFrame(loop);

    try {
      window.NEON_VANGUARD = {
        snapshot() {
          return {
            screen: state.screen,
            score: state.score,
            wave: state.wave,
            paused: state.paused,
            pending: state.pendingEntry,
            saved: state.savedEntry,
            high: state.highScore,
          };
        },
        endRun() {
          if (state.screen === "play") {
            player.hp = 0;
            gameOver();
          }
        },
      };
    } catch (_) {}
  }

  boot();
})();
