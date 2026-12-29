(function (global) {
  'use strict';

  const Staleks = (global.Staleks = global.Staleks || {});

  const COLS = 28;
  const ROWS = 18;
  const MAX_DALEKS = 60;
  const BASE_DALEK_POINTS = 10;
  const BLINK_RADIUS = 6;
  const MAX_BLINK_CHARGES = 3;
  const VALID_MODES = ['tactical', 'deterministic', 'classic'];

  function keyOf(x, y) {
    return `${x},${y}`;
  }

  function parseKey(key) {
    const parts = key.split(',');
    return { x: Number(parts[0]), y: Number(parts[1]) };
  }

  function chebyshevDist(ax, ay, bx, by) {
    return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function generatePillars(level) {
    const pattern = level % 4;
    if (pattern === 1) return [[8, 9], [19, 9]];
    if (pattern === 2) return [[8, 5], [19, 5], [8, 12], [19, 12]];
    if (pattern === 3) return [[14, 4], [14, 13]];
    return [[14, 4], [14, 13], [7, 9], [20, 9]];
  }

  function generateDeterministicSpawns(level, count, player, pillarsSet) {
    const anchors = [];
    const form = level % 5;

    if (form === 1) {
      // Perimeter Ring
      for (let x = 2; x < COLS - 2; x += 3) {
        anchors.push({ x, y: 1 }, { x, y: ROWS - 2 });
      }
      for (let y = 3; y < ROWS - 3; y += 3) {
        anchors.push({ x: 1, y }, { x: COLS - 2, y });
      }
    } else if (form === 2) {
      // Twin East/West Pincers
      for (let y = 1; y < ROWS - 1; y += 2) {
        anchors.push({ x: 2, y }, { x: COLS - 3, y }, { x: 5, y }, { x: COLS - 6, y });
      }
    } else if (form === 3) {
      // Four-Corner Squads
      const offsets = [
        [1, 1], [3, 1], [1, 3], [3, 3], [5, 2], [2, 5], [4, 4]
      ];
      for (const [ox, oy] of offsets) {
        anchors.push(
          { x: ox, y: oy },
          { x: COLS - 1 - ox, y: oy },
          { x: ox, y: ROWS - 1 - oy },
          { x: COLS - 1 - ox, y: ROWS - 1 - oy }
        );
      }
    } else if (form === 4) {
      // Diamond Encirclement
      for (let d = 5; d <= 12; d += 2) {
        for (let dx = -d; dx <= d; dx += 2) {
          const dy = d - Math.abs(dx);
          anchors.push({ x: player.x + dx, y: player.y + dy });
          if (dy !== 0) anchors.push({ x: player.x + dx, y: player.y - dy });
        }
      }
    } else {
      // Cross-Axis Vanguard
      for (let dx = 4; dx <= 12; dx += 2) {
        anchors.push({ x: player.x - dx, y: player.y }, { x: player.x + dx, y: player.y });
        anchors.push({ x: player.x - dx, y: 2 }, { x: player.x + dx, y: ROWS - 3 });
      }
      for (let dy = 4; dy <= 8; dy += 2) {
        anchors.push({ x: player.x, y: player.y - dy }, { x: player.x, y: player.y + dy });
      }
    }

    const used = new Set();
    const spawns = [];

    function tryAdd(x, y) {
      if (spawns.length >= count) return false;
      if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return false;
      if (chebyshevDist(x, y, player.x, player.y) < 4) return false;
      const k = keyOf(x, y);
      if (pillarsSet.has(k) || used.has(k)) return false;
      used.add(k);
      spawns.push({ x, y });
      return true;
    }

    for (const pt of anchors) {
      tryAdd(pt.x, pt.y);
    }

    if (spawns.length < count) {
      const remaining = [];
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          const k = keyOf(x, y);
          if (chebyshevDist(x, y, player.x, player.y) >= 4 && !pillarsSet.has(k) && !used.has(k)) {
            remaining.push({ x, y });
          }
        }
      }
      const seededRng = mulberry32(level * 2654435761);
      for (let i = remaining.length - 1; i > 0; i--) {
        const j = Math.floor(seededRng() * (i + 1));
        const tmp = remaining[i];
        remaining[i] = remaining[j];
        remaining[j] = tmp;
      }
      for (let i = 0; i < remaining.length && spawns.length < count; i++) {
        tryAdd(remaining[i].x, remaining[i].y);
      }
    }

    return spawns;
  }

  class GameEngine {
    constructor(rng = Math.random) {
      this.rng = rng;
      this.COLS = COLS;
      this.ROWS = ROWS;
      this.BLINK_RADIUS = BLINK_RADIUS;
      this.MAX_BLINK_CHARGES = MAX_BLINK_CHARGES;
      this.nextDalekId = 1;
      this.mode = 'classic';
      this.resetState();
    }

    setMode(mode) {
      this.mode = VALID_MODES.includes(mode) ? mode : 'classic';
    }

    resetState() {
      this.level = 1;
      this.score = 0;
      this.turns = 0;
      this.totalDestroyed = 0;
      this.player = { x: Math.floor(COLS / 2), y: Math.floor(ROWS / 2) };
      this.daleks = [];
      this.heaps = new Set();
      this.pillars = new Set();
      this.sonicCharges = 1;
      this.blinkCharges = this.mode === 'tactical' ? 1 : 0;
      this.status = 'ready';
      this.outcome = null;
      this.lastLevelBonus = null;
      this.lastStandStep = 0;
    }

    startNewGame(startLevel = 1, mode = this.mode) {
      const parsed = Number.parseInt(startLevel, 10);
      const lvl = Number.isFinite(parsed) ? Math.min(12, Math.max(1, parsed)) : 1;
      this.setMode(mode);
      this.resetState();
      this.startLevel(lvl);
    }

    startLevel(level) {
      this.level = level;
      this.player = { x: Math.floor(COLS / 2), y: Math.floor(ROWS / 2) };
      this.heaps = new Set();
      this.pillars = new Set();
      this.daleks = [];
      this.sonicCharges = 1;
      this.blinkCharges =
        this.mode === 'tactical' ? Math.min(MAX_BLINK_CHARGES, Math.max(1, this.blinkCharges)) : 0;
      this.status = 'playing';
      this.outcome = null;
      this.lastLevelBonus = null;
      this.lastStandStep = 0;

      if (this.mode === 'tactical') {
        for (const [px, py] of generatePillars(level)) {
          this.pillars.add(keyOf(px, py));
        }
      }

      const count = Math.min(MAX_DALEKS, level * 5);
      let spawnCoords;

      if (this.mode === 'tactical' || this.mode === 'deterministic') {
        spawnCoords = generateDeterministicSpawns(level, count, this.player, this.pillars);
      } else {
        const candidates = [];
        for (let y = 0; y < ROWS; y++) {
          for (let x = 0; x < COLS; x++) {
            if (chebyshevDist(x, y, this.player.x, this.player.y) >= 3) {
              candidates.push({ x, y });
            }
          }
        }
        for (let i = candidates.length - 1; i > 0; i--) {
          const j = Math.floor(this.rng() * (i + 1));
          const tmp = candidates[i];
          candidates[i] = candidates[j];
          candidates[j] = tmp;
        }
        spawnCoords = candidates.slice(0, count);
      }

      for (const pos of spawnCoords) {
        this.daleks.push({
          id: this.nextDalekId++,
          x: pos.x,
          y: pos.y
        });
      }
    }

    isInBounds(x, y) {
      return x >= 0 && x < COLS && y >= 0 && y < ROWS;
    }

    hasHeap(x, y) {
      return this.heaps.has(keyOf(x, y));
    }

    hasPillar(x, y) {
      return this.pillars.has(keyOf(x, y));
    }

    getDalekAt(x, y) {
      return this.daleks.find((d) => d.x === x && d.y === y) || null;
    }

    simulateDalekStep(
      targetX,
      targetY,
      dalekList = this.daleks,
      heapsSet = this.heaps,
      pillarsSet = this.pillars
    ) {
      const buckets = new Map();
      const dalekMoves = [];

      for (const d of dalekList) {
        const nx = d.x + Math.sign(targetX - d.x);
        const ny = d.y + Math.sign(targetY - d.y);
        dalekMoves.push({ id: d.id, fromX: d.x, fromY: d.y, toX: nx, toY: ny });
        const k = keyOf(nx, ny);
        if (!buckets.has(k)) {
          buckets.set(k, []);
        }
        buckets.get(k).push({ id: d.id, x: nx, y: ny, fromX: d.x, fromY: d.y });
      }

      let killedPlayer = false;
      const survivors = [];
      const destroyed = [];
      const newHeaps = [];
      const collisions = [];

      for (const [k, group] of buckets.entries()) {
        const pos = parseKey(k);
        if (pos.x === targetX && pos.y === targetY) {
          killedPlayer = true;
        }

        if (pillarsSet.has(k)) {
          for (const d of group) {
            destroyed.push({ id: d.id, x: pos.x, y: pos.y, reason: 'pillar' });
          }
          collisions.push({ x: pos.x, y: pos.y, count: group.length, kind: 'pillar' });
        } else if (heapsSet.has(k)) {
          for (const d of group) {
            destroyed.push({ id: d.id, x: pos.x, y: pos.y, reason: 'heap' });
          }
          collisions.push({ x: pos.x, y: pos.y, count: group.length, kind: 'heap' });
        } else if (group.length >= 2) {
          for (const d of group) {
            destroyed.push({ id: d.id, x: pos.x, y: pos.y, reason: 'crash' });
          }
          newHeaps.push({ x: pos.x, y: pos.y });
          collisions.push({ x: pos.x, y: pos.y, count: group.length, kind: 'crash' });
        } else {
          survivors.push({ id: group[0].id, x: pos.x, y: pos.y });
        }
      }

      return { killedPlayer, survivors, dalekMoves, destroyed, newHeaps, collisions };
    }

    isMoveSafe(nx, ny) {
      if (!this.isInBounds(nx, ny)) return false;
      if (this.hasPillar(nx, ny)) return false;
      if (this.hasHeap(nx, ny)) return false;
      const sim = this.simulateDalekStep(nx, ny, this.daleks, this.heaps, this.pillars);
      return !sim.killedPlayer;
    }

    getSafeMoves() {
      const safe = [];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = this.player.x + dx;
          const ny = this.player.y + dy;
          if (this.isMoveSafe(nx, ny)) {
            safe.push({ dx, dy, x: nx, y: ny });
          }
        }
      }
      return safe;
    }

    _resolveDaleksTurn(isLastStand) {
      const sim = this.simulateDalekStep(
        this.player.x,
        this.player.y,
        this.daleks,
        this.heaps,
        this.pillars
      );
      this.daleks = sim.survivors;

      for (const h of sim.newHeaps) {
        this.heaps.add(keyOf(h.x, h.y));
      }

      const perDalek = isLastStand ? BASE_DALEK_POINTS * 2 : BASE_DALEK_POINTS;
      const pointsEarned = sim.destroyed.length * perDalek;
      if (!sim.killedPlayer) {
        this.score += pointsEarned;
      }
      this.totalDestroyed += sim.destroyed.length;

      let blinkEarned = 0;
      if (
        this.mode === 'tactical' &&
        !sim.killedPlayer &&
        sim.destroyed.length >= 3 &&
        this.blinkCharges < MAX_BLINK_CHARGES
      ) {
        this.blinkCharges += 1;
        blinkEarned = 1;
      }

      let bonusEarned = null;
      if (sim.killedPlayer) {
        this.status = 'game_over';
        this.outcome = 'exterminated';
      } else if (this.daleks.length === 0) {
        this.status = 'level_clear';
        this.outcome = 'cleared';
        const waveBonus = 50 * this.level;
        const sonicBonus = this.sonicCharges > 0 ? 25 : 0;
        const totalBonus = waveBonus + sonicBonus;
        this.score += totalBonus;
        bonusEarned = { waveBonus, sonicBonus, totalBonus };
        this.lastLevelBonus = bonusEarned;
      }

      return {
        dalekMoves: sim.dalekMoves,
        destroyedDaleks: sim.destroyed,
        newHeaps: sim.newHeaps,
        collisions: sim.collisions,
        pointsEarned: sim.killedPlayer ? 0 : pointsEarned,
        blinkEarned,
        bonusEarned,
        outcome: this.outcome,
        status: this.status,
        safeMovesCount: this.status === 'playing' ? this.getSafeMoves().length : 0
      };
    }

    stepPlayer(dx, dy, { safeGuard = true } = {}) {
      if (this.status !== 'playing') {
        return { blocked: true, reason: 'not_playing' };
      }
      if (![-1, 0, 1].includes(dx) || ![-1, 0, 1].includes(dy)) {
        return { blocked: true, reason: 'invalid_delta' };
      }

      const nx = this.player.x + dx;
      const ny = this.player.y + dy;
      if (!this.isInBounds(nx, ny)) {
        return { blocked: true, reason: 'bounds' };
      }
      if (this.hasPillar(nx, ny)) {
        return { blocked: true, reason: 'pillar', targetX: nx, targetY: ny };
      }
      if (safeGuard && !this.isMoveSafe(nx, ny)) {
        return { blocked: true, reason: 'unsafe', targetX: nx, targetY: ny };
      }

      const playerFrom = { x: this.player.x, y: this.player.y };
      this.player = { x: nx, y: ny };
      this.turns += 1;

      if (this.hasHeap(nx, ny)) {
        this.status = 'game_over';
        this.outcome = 'dead_heap';
        return {
          blocked: false,
          action: 'step',
          playerFrom,
          playerTo: { x: nx, y: ny },
          dalekMoves: [],
          destroyedDaleks: [],
          newHeaps: [],
          collisions: [],
          pointsEarned: 0,
          bonusEarned: null,
          outcome: 'dead_heap',
          status: 'game_over',
          safeMovesCount: 0
        };
      }

      const turn = this._resolveDaleksTurn(false);
      return Object.assign(
        {
          blocked: false,
          action: dx === 0 && dy === 0 ? 'wait' : 'step',
          playerFrom,
          playerTo: { x: nx, y: ny }
        },
        turn
      );
    }

    useSonic() {
      if (this.status !== 'playing') {
        return { blocked: true, reason: 'not_playing' };
      }
      if (this.sonicCharges <= 0) {
        return { blocked: true, reason: 'no_sonic' };
      }

      this.sonicCharges -= 1;
      this.turns += 1;

      const vaporized = [];
      const remaining = [];
      for (const d of this.daleks) {
        if (chebyshevDist(d.x, d.y, this.player.x, this.player.y) <= 1) {
          vaporized.push({ id: d.id, x: d.x, y: d.y, reason: 'sonic' });
        } else {
          remaining.push(d);
        }
      }

      this.daleks = remaining;
      const sonicPoints = vaporized.length * BASE_DALEK_POINTS;
      this.score += sonicPoints;
      this.totalDestroyed += vaporized.length;

      const playerPos = { x: this.player.x, y: this.player.y };

      if (this.daleks.length === 0) {
        this.status = 'level_clear';
        this.outcome = 'cleared';
        const waveBonus = 50 * this.level;
        const sonicBonus = 0;
        const bonusEarned = { waveBonus, sonicBonus, totalBonus: waveBonus };
        this.score += waveBonus;
        this.lastLevelBonus = bonusEarned;
        return {
          blocked: false,
          action: 'sonic',
          playerFrom: playerPos,
          playerTo: playerPos,
          vaporizedDaleks: vaporized,
          dalekMoves: [],
          destroyedDaleks: [],
          newHeaps: [],
          collisions: [],
          pointsEarned: sonicPoints,
          bonusEarned,
          outcome: 'cleared',
          status: 'level_clear',
          safeMovesCount: 0
        };
      }

      const turn = this._resolveDaleksTurn(false);
      return Object.assign(
        {
          blocked: false,
          action: 'sonic',
          playerFrom: playerPos,
          playerTo: playerPos,
          vaporizedDaleks: vaporized
        },
        turn,
        {
          pointsEarned: turn.outcome === 'exterminated' ? sonicPoints : sonicPoints + turn.pointsEarned
        }
      );
    }

    useTeleport() {
      if (this.status !== 'playing') {
        return { blocked: true, reason: 'not_playing' };
      }

      const occupied = new Set(this.heaps);
      for (const pk of this.pillars) {
        occupied.add(pk);
      }
      for (const d of this.daleks) {
        occupied.add(keyOf(d.x, d.y));
      }
      occupied.add(keyOf(this.player.x, this.player.y));

      const emptyTiles = [];
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          if (!occupied.has(keyOf(x, y))) {
            emptyTiles.push({ x, y });
          }
        }
      }

      if (emptyTiles.length === 0) {
        return { blocked: true, reason: 'no_space' };
      }

      const pick = emptyTiles[Math.floor(this.rng() * emptyTiles.length)];
      const playerFrom = { x: this.player.x, y: this.player.y };
      this.player = { x: pick.x, y: pick.y };
      this.turns += 1;

      const turn = this._resolveDaleksTurn(false);
      return Object.assign(
        {
          blocked: false,
          action: 'teleport',
          teleported: true,
          playerFrom,
          playerTo: { x: pick.x, y: pick.y }
        },
        turn
      );
    }

    getValidBlinkTargets(radius = BLINK_RADIUS) {
      const targets = [];
      const fallback = [];
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          if (x === this.player.x && y === this.player.y) continue;
          if (this.hasPillar(x, y) || this.hasHeap(x, y) || this.getDalekAt(x, y)) continue;
          if (!this.isMoveSafe(x, y)) continue;
          if (chebyshevDist(x, y, this.player.x, this.player.y) <= radius) {
            targets.push({ x, y });
          } else {
            fallback.push({ x, y });
          }
        }
      }
      return targets.length > 0 ? targets : fallback;
    }

    useBlink(tx, ty) {
      if (this.mode !== 'tactical') {
        return { blocked: true, reason: 'wrong_mode' };
      }
      if (this.status !== 'playing') {
        return { blocked: true, reason: 'not_playing' };
      }
      if (this.blinkCharges <= 0) {
        return { blocked: true, reason: 'no_blink' };
      }

      const valid = this.getValidBlinkTargets();
      const match = valid.find((t) => t.x === tx && t.y === ty);
      if (!match) {
        return { blocked: true, reason: 'invalid_blink_target' };
      }

      this.blinkCharges -= 1;
      const playerFrom = { x: this.player.x, y: this.player.y };
      this.player = { x: tx, y: ty };
      this.turns += 1;

      const turn = this._resolveDaleksTurn(false);
      return Object.assign(
        {
          blocked: false,
          action: 'blink',
          teleported: true,
          playerFrom,
          playerTo: { x: tx, y: ty }
        },
        turn
      );
    }

    beginLastStand() {
      if (this.status !== 'playing') {
        return { blocked: true, reason: 'not_playing' };
      }
      this.status = 'last_stand';
      this.lastStandStep = 0;
      return { blocked: false, status: 'last_stand' };
    }

    stepLastStand() {
      if (this.status !== 'last_stand') {
        return { blocked: true, reason: 'not_last_stand' };
      }
      this.turns += 1;
      this.lastStandStep += 1;
      const pos = { x: this.player.x, y: this.player.y };
      const turn = this._resolveDaleksTurn(true);
      return Object.assign(
        {
          blocked: false,
          action: 'last_stand',
          lastStandStep: this.lastStandStep,
          playerFrom: pos,
          playerTo: pos
        },
        turn
      );
    }

    advanceLevel() {
      this.startLevel(this.level + 1);
    }
  }

  Staleks.Engine = GameEngine;
})(typeof window !== 'undefined' ? window : globalThis);
