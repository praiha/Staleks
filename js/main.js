(function (global) {
  'use strict';

  const Staleks = (global.Staleks = global.Staleks || {});
  const HS_KEY = 'staleks_highscores_v2';
  const HS_LEGACY_KEY = 'staleks_highscores_v1';
  const PREFS_KEY = 'staleks_prefs_v2';
  const PREFS_LEGACY_KEY = 'staleks_prefs_v1';

  const MODE_META = {
    classic: {
      badge: 'CLSC',
      label: 'Classic ST',
      desc: 'Pure 1986 Atari ST rules: random Dalek scatter and risky random Teleport.'
    },
    deterministic: {
      badge: 'DET',
      label: 'Deterministic',
      desc: 'Reproducible wave formations for fair practice, paired with classic unlimited risky Teleport.'
    },
    tactical: {
      badge: 'TACT',
      label: 'Tactical',
      desc: 'Reproducible wave formations, 2–4 Arena Pillars, and Targeted Blink (recharged by 3+ multi-crashes).'
    }
  };

  function normalizeModeKey(mode) {
    return MODE_META[mode] ? mode : 'classic';
  }

  function loadPrefs() {
    try {
      const raw = global.localStorage.getItem(PREFS_KEY);
      if (raw) {
        return JSON.parse(raw);
      }
      const legacyRaw = global.localStorage.getItem(PREFS_LEGACY_KEY);
      if (legacyRaw) {
        const legacy = JSON.parse(legacyRaw);
        return {
          theme: legacy.theme,
          safeGuard: legacy.safeGuard,
          sound: legacy.sound,
          startLevel: legacy.startLevel,
          mode: 'classic'
        };
      }
      return {};
    } catch (_) {
      return {};
    }
  }

  function savePrefs(prefs) {
    try {
      global.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch (_) {}
  }

  function emptyHighScores() {
    return { classic: [], deterministic: [], tactical: [] };
  }

  function sortAndTrimScores(list) {
    return list
      .filter((entry) => entry && typeof entry.score === 'number')
      .sort((a, b) => b.score - a.score || b.level - a.level)
      .slice(0, 5);
  }

  function loadHighScores() {
    const buckets = emptyHighScores();
    try {
      const raw = global.localStorage.getItem(HS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        for (const mode of Object.keys(buckets)) {
          if (Array.isArray(parsed?.[mode])) {
            buckets[mode] = sortAndTrimScores(parsed[mode]);
          }
        }
        return buckets;
      }
      const legacyRaw = global.localStorage.getItem(HS_LEGACY_KEY);
      if (legacyRaw) {
        const legacyList = JSON.parse(legacyRaw);
        if (Array.isArray(legacyList)) {
          for (const entry of legacyList) {
            const m = normalizeModeKey(entry?.mode);
            buckets[m].push(entry);
          }
          for (const mode of Object.keys(buckets)) {
            buckets[mode] = sortAndTrimScores(buckets[mode]);
          }
          saveHighScores(buckets);
        }
      }
    } catch (_) {}
    return buckets;
  }

  function saveHighScores(buckets) {
    try {
      global.localStorage.setItem(HS_KEY, JSON.stringify(buckets));
    } catch (_) {}
  }

  function qualifyHighScore(score, list) {
    if (score <= 0) return false;
    if (list.length < 5) return true;
    return score > list[list.length - 1].score;
  }

  function renderLeaderboardHtml(list, mode) {
    const modeLabel = MODE_META[mode]?.label || 'Classic ST';
    if (!list.length) {
      return `<p class="gameover-reason">No saved ${escapeHtml(modeLabel)} commanders yet — survive a wave to set the benchmark!</p>`;
    }
    const rows = list
      .map(
        (entry, idx) =>
          `<tr><td>#${idx + 1}</td><td>${escapeHtml(entry.name)}</td><td class="num">W${entry.level}</td><td class="num">${entry.score}</td></tr>`
      )
      .join('');
    return `<table class="lb-table"><thead><tr><th>Rank</th><th>Callsign</th><th class="num">Wave</th><th class="num">Score</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (ch) => {
      switch (ch) {
        case '&': return '&amp;';
        case '<': return '&lt;';
        case '>': return '&gt;';
        case '"': return '&quot;';
        default: return '&#39;';
      }
    });
  }

  function init() {
    const engine = new Staleks.Engine();
    const audio = Staleks.Audio;
    const canvas = document.getElementById('game-canvas');
    const canvasHolder = document.getElementById('canvas-holder');
    const renderer = new Staleks.Renderer(canvas, engine);

    // UI elements
    const btnTheme = document.getElementById('btn-theme');
    const labelTheme = document.getElementById('label-theme');
    const btnSafeguard = document.getElementById('btn-safeguard');
    const labelSafeguard = document.getElementById('label-safeguard');
    const btnSound = document.getElementById('btn-sound');
    const labelSound = document.getElementById('label-sound');
    const btnHelp = document.getElementById('btn-help');
    const selectMode = document.getElementById('select-mode');
    const selectStartLevel = document.getElementById('select-start-level');
    const btnNewGame = document.getElementById('btn-newgame');

    const hudLevel = document.getElementById('hud-level');
    const hudScore = document.getElementById('hud-score');
    const hudBest = document.getElementById('hud-best');
    const hudDaleks = document.getElementById('hud-daleks');
    const hudSonic = document.getElementById('hud-sonic');
    const hudSonicCard = document.getElementById('hud-sonic-card');
    const hudBlink = document.getElementById('hud-blink');
    const hudBlinkCard = document.getElementById('hud-blink-card');
    const hudTicker = document.getElementById('hud-ticker');

    const actWait = document.getElementById('act-wait');
    const actSonic = document.getElementById('act-sonic');
    const btnSonicCount = document.getElementById('btn-sonic-count');
    const actTeleport = document.getElementById('act-teleport');
    const actTeleportLabel = document.getElementById('act-teleport-label');
    const btnBlinkCount = document.getElementById('btn-blink-count');
    const actLastStand = document.getElementById('act-laststand');

    const overlayStart = document.getElementById('overlay-start');
    const startOverlayMode = document.getElementById('start-overlay-mode');
    const startModeDesc = document.getElementById('start-mode-desc');
    const startOverlayLevel = document.getElementById('start-overlay-level');
    const btnPlayStart = document.getElementById('btn-play-start');
    const btnOpenHelpStart = document.getElementById('btn-open-help-start');

    const overlayClear = document.getElementById('overlay-clear');
    const clearTitle = document.getElementById('clear-title');
    const clearBreakdown = document.getElementById('clear-breakdown');
    const btnNextWave = document.getElementById('btn-next-wave');

    const modalHelp = document.getElementById('modal-help');
    const btnCloseHelp = document.getElementById('btn-close-help');
    const helpLbTabs = document.getElementById('help-lb-tabs');
    const helpLeaderboard = document.getElementById('help-leaderboard');

    const modalGameOver = document.getElementById('modal-gameover');
    const btnCloseGameOver = document.getElementById('btn-close-gameover');
    const goReason = document.getElementById('gameover-reason');
    const goScore = document.getElementById('go-score');
    const goLevel = document.getElementById('go-level');
    const goDestroyed = document.getElementById('go-destroyed');
    const goTurns = document.getElementById('go-turns');
    const hsForm = document.getElementById('highscore-form');
    const hsName = document.getElementById('hs-name');
    const goLbTabs = document.getElementById('go-lb-tabs');
    const goLeaderboard = document.getElementById('go-leaderboard');
    const btnPlayAgain = document.getElementById('btn-play-again');

    let prefs = Object.assign(
      { theme: 'neo', safeGuard: true, sound: true, startLevel: 1, mode: 'classic' },
      loadPrefs()
    );
    let highScores = loadHighScores();
    let lastStandTimer = null;
    let scoreSubmittedThisGame = false;
    let blinkTargeting = false;
    let activeHelpLbMode = 'classic';
    let activeGoLbMode = 'classic';

    function normalizeMode(mode) {
      return normalizeModeKey(mode);
    }

    function renderModeLeaderboard(tabsEl, containerEl, mode) {
      const m = normalizeMode(mode);
      const buttons = tabsEl.querySelectorAll('.lb-tab');
      for (const btn of buttons) {
        btn.classList.toggle('active', btn.dataset.lbMode === m);
      }
      containerEl.innerHTML = renderLeaderboardHtml(highScores[m] || [], m);
    }

    function exitBlinkTargeting() {
      if (!blinkTargeting) return;
      blinkTargeting = false;
      renderer.setBlinkTargets(null);
      actTeleport.classList.remove('targeting');
    }

    function applyMode(mode) {
      prefs.mode = normalizeMode(mode);
      selectMode.value = prefs.mode;
      startOverlayMode.value = prefs.mode;
      startModeDesc.textContent = MODE_META[prefs.mode].desc;
      engine.setMode(prefs.mode);
      exitBlinkTargeting();
      savePrefs(prefs);
    }

    function clampStartLevel(val) {
      const parsed = Number.parseInt(val, 10);
      return Number.isFinite(parsed) ? Math.min(12, Math.max(1, parsed)) : 1;
    }

    function populateStartLevelOptions() {
      const topOpts = [];
      const overlayOpts = [];
      for (let lvl = 1; lvl <= 12; lvl++) {
        const daleksCount = Math.min(60, lvl * 5);
        topOpts.push(`<option value="${lvl}">${lvl} (${daleksCount})</option>`);
        overlayOpts.push(`<option value="${lvl}">Wave ${lvl} (${daleksCount} Daleks)</option>`);
      }
      selectStartLevel.innerHTML = topOpts.join('');
      startOverlayLevel.innerHTML = overlayOpts.join('');
    }

    function applyStartLevel(level) {
      prefs.startLevel = clampStartLevel(level);
      const valStr = String(prefs.startLevel);
      selectStartLevel.value = valStr;
      startOverlayLevel.value = valStr;
      savePrefs(prefs);
    }

    function stopLastStandLoop() {
      if (lastStandTimer !== null) {
        global.clearInterval(lastStandTimer);
        lastStandTimer = null;
      }
    }

    function applyTheme(theme) {
      prefs.theme = theme === 'mono' ? 'mono' : 'neo';
      document.documentElement.setAttribute('data-theme', prefs.theme);
      labelTheme.textContent = prefs.theme === 'mono' ? 'SM124 Mono' : 'Neo-ST';
      renderer.setTheme(prefs.theme);
      savePrefs(prefs);
    }

    function applySafeGuard(enabled) {
      prefs.safeGuard = Boolean(enabled);
      btnSafeguard.classList.toggle('active', prefs.safeGuard);
      btnSafeguard.setAttribute('aria-pressed', String(prefs.safeGuard));
      labelSafeguard.textContent = prefs.safeGuard ? 'ON' : 'OFF';
      renderer.setSafeGuard(prefs.safeGuard);
      savePrefs(prefs);
    }

    function applySound(enabled) {
      prefs.sound = Boolean(enabled);
      btnSound.classList.toggle('active', prefs.sound);
      btnSound.setAttribute('aria-pressed', String(prefs.sound));
      labelSound.textContent = prefs.sound ? 'ON' : 'OFF';
      audio.setEnabled(prefs.sound);
      savePrefs(prefs);
    }

    function setTicker(msg, tone = '') {
      hudTicker.textContent = msg;
      hudTicker.classList.remove('alert', 'good');
      if (tone) hudTicker.classList.add(tone);
    }

    function updateHud() {
      const modeScores = highScores[engine.mode] || [];
      const best = modeScores.length ? Math.max(modeScores[0].score, engine.score) : engine.score;
      hudLevel.textContent = String(engine.level);
      hudScore.textContent = String(engine.score);
      hudBest.textContent = String(best);
      hudDaleks.textContent = String(engine.daleks.length);
      hudSonic.textContent = String(engine.sonicCharges);
      btnSonicCount.textContent = String(engine.sonicCharges);

      hudSonicCard.classList.toggle('charged', engine.sonicCharges > 0);
      hudSonicCard.classList.toggle('empty', engine.sonicCharges <= 0);

      const isTactical = engine.mode === 'tactical';
      hudBlinkCard.classList.toggle('hidden', !isTactical);
      if (isTactical) {
        hudBlink.textContent = String(engine.blinkCharges);
        hudBlinkCard.classList.toggle('charged', engine.blinkCharges > 0);
        hudBlinkCard.classList.toggle('empty', engine.blinkCharges <= 0);
        actTeleportLabel.textContent = blinkTargeting ? 'Cancel Blink' : 'Targeted Blink';
        btnBlinkCount.textContent = String(engine.blinkCharges);
        btnBlinkCount.classList.remove('hidden');
      } else {
        actTeleportLabel.textContent = 'Teleport';
        btnBlinkCount.classList.add('hidden');
      }

      const isPlaying = engine.status === 'playing';
      const safeMoves = isPlaying ? engine.getSafeMoves() : [];
      const cornered = isPlaying && safeMoves.length === 0;

      actWait.disabled = !isPlaying;
      actSonic.disabled = !isPlaying || engine.sonicCharges <= 0;
      actTeleport.disabled = !isPlaying || (isTactical && engine.blinkCharges <= 0);
      actLastStand.disabled = !isPlaying;

      actSonic.classList.toggle('urgent', cornered && engine.sonicCharges > 0);
      actTeleport.classList.toggle(
        'urgent',
        cornered && engine.sonicCharges <= 0 && (!isTactical || engine.blinkCharges > 0)
      );

      if (cornered && !blinkTargeting) {
        if (isTactical) {
          setTicker(
            engine.sonicCharges > 0 || engine.blinkCharges > 0
              ? 'NO SAFE STEP! Use Sonic Screwdriver (S) or Targeted Blink (T)!'
              : 'NO SAFE STEP and out of charges!',
            'alert'
          );
        } else {
          setTicker('NO SAFE STEP! Use Sonic Screwdriver (S) or Teleport (T)!', 'alert');
        }
      }
    }

    function resizeCanvas() {
      const rect = canvasHolder.getBoundingClientRect();
      renderer.resize(rect.width, rect.height);
    }

    function startFreshGame() {
      stopLastStandLoop();
      exitBlinkTargeting();
      renderer.clearEffects();
      overlayStart.classList.add('hidden');
      overlayClear.classList.add('hidden');
      modalGameOver.classList.add('hidden');
      scoreSubmittedThisGame = false;

      engine.startNewGame(prefs.startLevel, prefs.mode);
      updateHud();
      setTicker(`Wave ${engine.level} (${MODE_META[engine.mode].badge}) — ${engine.daleks.length} Daleks deployed.`);
    }

    function handleTurnResult(event) {
      if (!event) return;
      if (event.blocked) {
        if (event.reason === 'unsafe') {
          audio.playBlocked();
          setTicker('Safe Guard blocked a lethal step! Toggle Safe Guard off to override.', 'alert');
        } else if (event.reason === 'pillar') {
          audio.playBlocked();
          setTicker('Solid Arena Pillar blocking that tile.', 'alert');
        } else if (event.reason === 'no_sonic') {
          audio.playBlocked();
          setTicker('Sonic Screwdriver already spent on this wave!', 'alert');
        } else if (event.reason === 'no_blink') {
          audio.playBlocked();
          setTicker('No Blink charges! Trigger a 3+ multi-crash to earn one.', 'alert');
        }
        return;
      }

      renderer.triggerTurnAnimation(event);

      const destroyedCount =
        (event.destroyedDaleks ? event.destroyedDaleks.length : 0) +
        (event.vaporizedDaleks ? event.vaporizedDaleks.length : 0);

      if (event.action === 'sonic') {
        audio.playSonic();
      } else if (event.action === 'teleport' || event.action === 'blink') {
        audio.playTeleport();
      } else if (event.action === 'last_stand') {
        audio.playLastStandTick(event.lastStandStep || 0);
      } else if (destroyedCount === 0 && event.status !== 'game_over') {
        audio.playStep();
      }

      if (event.destroyedDaleks && event.destroyedDaleks.length > 0) {
        audio.playCrash(event.destroyedDaleks.length);
      }

      if (event.status === 'level_clear') {
        stopLastStandLoop();
        audio.playLevelClear();
        const b = event.bonusEarned || { waveBonus: 50 * engine.level, sonicBonus: 0, totalBonus: 50 * engine.level };
        clearTitle.textContent = `Wave ${engine.level} Complete!`;
        clearBreakdown.innerHTML =
          `<div class="bonus-row"><span>Wave Clear Bonus</span><span>+${b.waveBonus}</span></div>` +
          `<div class="bonus-row"><span>Unused Sonic Bonus</span><span>+${b.sonicBonus}</span></div>` +
          `<div class="bonus-row"><strong>Total Bonus</strong><strong>+${b.totalBonus}</strong></div>`;
        overlayClear.classList.remove('hidden');
        setTicker(`Wave ${engine.level} cleared! +${b.totalBonus} bonus points.`, 'good');
      } else if (event.status === 'game_over') {
        stopLastStandLoop();
        audio.playGameOver();
        showGameOver(event.outcome);
      } else if (event.blinkEarned > 0) {
        setTicker(
          `MULTI-CRASH! Scrapped ${destroyedCount} Daleks (+${event.pointsEarned} pts) & earned +1 Blink!`,
          'good'
        );
      } else if (destroyedCount > 0) {
        setTicker(
          `Scrapped ${destroyedCount} Dalek${destroyedCount > 1 ? 's' : ''} (+${event.pointsEarned} pts)!`,
          'good'
        );
      } else if (event.action === 'blink') {
        setTicker('Targeted Blink complete!');
      } else if (event.action === 'teleport') {
        setTicker('Emergency teleport complete — hold steady!');
      } else if (event.action !== 'last_stand') {
        setTicker(`${engine.daleks.length} Daleks remaining.`);
      }

      updateHud();
    }

    function showGameOver(outcome) {
      goReason.textContent =
        outcome === 'dead_heap'
          ? 'You collided directly into a smoldering scrap heap.'
          : 'A Dalek caught up with you — EXTERMINATED!';
      goScore.textContent = String(engine.score);
      goLevel.textContent = String(engine.level);
      goDestroyed.textContent = String(engine.totalDestroyed);
      goTurns.textContent = String(engine.turns);

      const modeScores = highScores[engine.mode] || [];
      const qualifies = !scoreSubmittedThisGame && qualifyHighScore(engine.score, modeScores);
      hsForm.classList.toggle('hidden', !qualifies);
      activeGoLbMode = engine.mode;
      renderModeLeaderboard(goLbTabs, goLeaderboard, activeGoLbMode);
      modalGameOver.classList.remove('hidden');
      setTicker('Game Over — press Enter or New Game to try again.', 'alert');
      if (qualifies) {
        hsName.value = '';
        global.setTimeout(() => hsName.focus(), 40);
      }
    }

    function beginNextWave() {
      if (engine.status !== 'level_clear') return;
      exitBlinkTargeting();
      overlayClear.classList.add('hidden');
      renderer.clearEffects();
      engine.advanceLevel();
      updateHud();
      setTicker(`Wave ${engine.level} — ${engine.daleks.length} Daleks incoming!`);
    }

    function toggleBlinkTargeting() {
      if (engine.status !== 'playing') return;
      if (engine.mode !== 'tactical') {
        handleTurnResult(engine.useTeleport());
        return;
      }
      if (blinkTargeting) {
        exitBlinkTargeting();
        updateHud();
        setTicker('Blink targeting cancelled.');
        return;
      }
      if (engine.blinkCharges <= 0) {
        audio.playBlocked();
        setTicker('No Blink charges! Trigger a 3+ multi-crash to earn one.', 'alert');
        return;
      }
      const targets = engine.getValidBlinkTargets();
      if (targets.length === 0) {
        audio.playBlocked();
        setTicker('No safe Blink destination available!', 'alert');
        return;
      }
      blinkTargeting = true;
      renderer.setBlinkTargets(targets);
      actTeleport.classList.add('targeting');
      updateHud();
      setTicker('BLINK TARGETING: Click any highlighted safe tile (Esc or T to cancel).', 'good');
    }

    function startLastStand() {
      if (engine.status !== 'playing') return;
      exitBlinkTargeting();
      const res = engine.beginLastStand();
      if (res.blocked) return;
      updateHud();
      setTicker('LAST STAND ACTIVE — 2× points per Dalek destroyed!', 'good');

      const first = engine.stepLastStand();
      handleTurnResult(first);
      if (engine.status === 'last_stand') {
        lastStandTimer = global.setInterval(() => {
          if (engine.status !== 'last_stand') {
            stopLastStandLoop();
            return;
          }
          const ev = engine.stepLastStand();
          handleTurnResult(ev);
        }, 160);
      }
    }

    function isModalOpen() {
      return !modalHelp.classList.contains('hidden') || !modalGameOver.classList.contains('hidden');
    }

    // Event wiring
    btnTheme.addEventListener('click', () => {
      applyTheme(prefs.theme === 'neo' ? 'mono' : 'neo');
    });

    btnSafeguard.addEventListener('click', () => {
      applySafeGuard(!prefs.safeGuard);
      updateHud();
    });

    btnSound.addEventListener('click', () => {
      applySound(!prefs.sound);
    });

    btnHelp.addEventListener('click', () => {
      activeHelpLbMode = engine.mode;
      renderModeLeaderboard(helpLbTabs, helpLeaderboard, activeHelpLbMode);
      modalHelp.classList.remove('hidden');
    });

    btnOpenHelpStart.addEventListener('click', () => {
      activeHelpLbMode = engine.mode;
      renderModeLeaderboard(helpLbTabs, helpLeaderboard, activeHelpLbMode);
      modalHelp.classList.remove('hidden');
    });

    helpLbTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.lb-tab');
      if (!btn) return;
      activeHelpLbMode = normalizeMode(btn.dataset.lbMode);
      renderModeLeaderboard(helpLbTabs, helpLeaderboard, activeHelpLbMode);
    });

    goLbTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.lb-tab');
      if (!btn) return;
      activeGoLbMode = normalizeMode(btn.dataset.lbMode);
      renderModeLeaderboard(goLbTabs, goLeaderboard, activeGoLbMode);
    });

    btnCloseHelp.addEventListener('click', () => {
      modalHelp.classList.add('hidden');
    });

    modalHelp.addEventListener('click', (e) => {
      if (e.target === modalHelp) modalHelp.classList.add('hidden');
    });

    btnCloseGameOver.addEventListener('click', () => {
      modalGameOver.classList.add('hidden');
    });

    btnNewGame.addEventListener('click', startFreshGame);
    btnPlayStart.addEventListener('click', startFreshGame);

    function onStartLevelChange(e) {
      applyStartLevel(e.target.value);
      e.target.blur();
      if (engine.status === 'ready') {
        engine.startLevel(prefs.startLevel);
        engine.status = 'ready';
        updateHud();
        setTicker(`Ready on Wave ${engine.level} (${engine.daleks.length} Daleks).`);
      }
    }

    selectStartLevel.addEventListener('change', onStartLevelChange);
    startOverlayLevel.addEventListener('change', onStartLevelChange);

    function onModeChange(e) {
      applyMode(e.target.value);
      e.target.blur();
      if (engine.status === 'ready') {
        engine.startLevel(prefs.startLevel);
        engine.status = 'ready';
        updateHud();
        setTicker(`Ready — ${MODE_META[engine.mode].badge} Wave ${engine.level} (${engine.daleks.length} Daleks).`);
      } else {
        updateHud();
        setTicker(`Mode switched to ${MODE_META[engine.mode].badge}. Press New Game to restart under new rules.`);
      }
    }

    selectMode.addEventListener('change', onModeChange);
    startOverlayMode.addEventListener('change', onModeChange);

    btnPlayAgain.addEventListener('click', startFreshGame);
    btnNextWave.addEventListener('click', beginNextWave);

    actWait.addEventListener('click', () => {
      exitBlinkTargeting();
      handleTurnResult(engine.stepPlayer(0, 0, { safeGuard: prefs.safeGuard }));
    });
    actSonic.addEventListener('click', () => {
      exitBlinkTargeting();
      handleTurnResult(engine.useSonic());
    });
    actTeleport.addEventListener('click', toggleBlinkTargeting);
    actLastStand.addEventListener('click', startLastStand);

    hsForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (scoreSubmittedThisGame) return;
      const callsign = (hsName.value || 'DOCTOR').trim().slice(0, 16) || 'DOCTOR';
      const modeKey = normalizeMode(engine.mode);
      const bucket = highScores[modeKey] || [];
      bucket.push({
        name: callsign.toUpperCase(),
        mode: modeKey,
        score: engine.score,
        level: engine.level,
        date: new Date().toISOString().slice(0, 10)
      });
      highScores[modeKey] = sortAndTrimScores(bucket);
      saveHighScores(highScores);
      scoreSubmittedThisGame = true;
      hsForm.classList.add('hidden');
      activeGoLbMode = modeKey;
      renderModeLeaderboard(goLbTabs, goLeaderboard, activeGoLbMode);
      updateHud();
    });

    // Mouse & Touch on Canvas
    canvas.addEventListener('mousemove', (e) => {
      renderer.setHoverFromClient(e.clientX, e.clientY);
    });
    canvas.addEventListener('mouseleave', () => {
      renderer.clearHover();
    });
    canvas.addEventListener('click', (e) => {
      if (engine.status !== 'playing') return;
      if (blinkTargeting) {
        const cell = renderer.screenToCell(e.clientX, e.clientY);
        if (!cell) return;
        const res = engine.useBlink(cell.x, cell.y);
        if (res.blocked) {
          audio.playBlocked();
          setTicker('Pick a highlighted safe Blink tile (Esc or T to cancel).', 'alert');
          return;
        }
        exitBlinkTargeting();
        handleTurnResult(res);
        return;
      }
      const step = renderer.setHoverFromClient(e.clientX, e.clientY);
      if (!step) return;
      handleTurnResult(engine.stepPlayer(step.dx, step.dy, { safeGuard: prefs.safeGuard }));
    });

    // Keyboard controls
    const KEY_MOVES = {
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      Numpad8: [0, -1],
      Numpad2: [0, 1],
      Numpad4: [-1, 0],
      Numpad6: [1, 0],
      Numpad7: [-1, -1],
      Numpad9: [1, -1],
      Numpad1: [-1, 1],
      Numpad3: [1, 1],
      Numpad5: [0, 0]
    };

    const CHAR_MOVES = {
      k: [0, -1],
      j: [0, 1],
      h: [-1, 0],
      y: [-1, -1],
      u: [1, -1],
      b: [-1, 1],
      n: [1, 1],
      '5': [0, 0],
      '.': [0, 0]
    };

    global.addEventListener('keydown', (e) => {
      const activeTag = document.activeElement ? document.activeElement.tagName : '';
      if (activeTag === 'INPUT' || activeTag === 'SELECT') {
        return;
      }

      if (e.key === 'Escape') {
        if (blinkTargeting) {
          exitBlinkTargeting();
          updateHud();
          setTicker('Blink targeting cancelled.');
          return;
        }
        if (!modalHelp.classList.contains('hidden')) {
          modalHelp.classList.add('hidden');
        }
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        if (modalHelp.classList.contains('hidden')) {
          activeHelpLbMode = engine.mode;
          renderModeLeaderboard(helpLbTabs, helpLeaderboard, activeHelpLbMode);
          modalHelp.classList.remove('hidden');
        } else {
          modalHelp.classList.add('hidden');
        }
        return;
      }

      if (isModalOpen()) {
        if (e.key === 'Enter' && !modalGameOver.classList.contains('hidden')) {
          e.preventDefault();
          startFreshGame();
        }
        return;
      }

      if (!overlayStart.classList.contains('hidden')) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          startFreshGame();
        }
        return;
      }

      if (!overlayClear.classList.contains('hidden')) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          beginNextWave();
        }
        return;
      }

      if (engine.status !== 'playing') return;

      if (KEY_MOVES[e.code]) {
        e.preventDefault();
        exitBlinkTargeting();
        const [dx, dy] = KEY_MOVES[e.code];
        handleTurnResult(engine.stepPlayer(dx, dy, { safeGuard: prefs.safeGuard }));
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        exitBlinkTargeting();
        handleTurnResult(engine.stepPlayer(0, 0, { safeGuard: prefs.safeGuard }));
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === 's') {
        e.preventDefault();
        exitBlinkTargeting();
        handleTurnResult(engine.useSonic());
      } else if (lower === 't') {
        e.preventDefault();
        toggleBlinkTargeting();
      } else if (lower === 'l') {
        e.preventDefault();
        startLastStand();
      } else if (CHAR_MOVES[lower]) {
        e.preventDefault();
        exitBlinkTargeting();
        const [dx, dy] = CHAR_MOVES[lower];
        handleTurnResult(engine.stepPlayer(dx, dy, { safeGuard: prefs.safeGuard }));
      }
    });

    global.addEventListener('resize', resizeCanvas);

    // Boot
    populateStartLevelOptions();
    applyTheme(prefs.theme);
    applySafeGuard(prefs.safeGuard);
    applySound(prefs.sound);
    applyMode(prefs.mode);
    applyStartLevel(prefs.startLevel);
    engine.startLevel(prefs.startLevel);
    engine.status = 'ready';
    resizeCanvas();
    updateHud();
  }

  document.addEventListener('DOMContentLoaded', init);
})(typeof window !== 'undefined' ? window : globalThis);
