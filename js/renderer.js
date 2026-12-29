(function (global) {
  'use strict';

  const Staleks = (global.Staleks = global.Staleks || {});

  const ANIM_DURATION_MS = 140;

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  class GameRenderer {
    constructor(canvas, engine) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.engine = engine;
      this.theme = 'neo';
      this.safeGuard = true;

      this.cellSize = 28;
      this.offsetX = 0;
      this.offsetY = 0;
      this.dpr = 1;

      this.hoverCell = null;
      this.hoverStep = null;
      this.blinkTargets = null;

      // Active animation state
      this.anim = null;
      this.particles = [];
      this.rings = [];
      this.beams = [];
      this.popups = [];
      this.shakeTime = 0;
      this.shakeAmp = 0;
      this.lastFrameTime = performance.now();

      this._loop = this._loop.bind(this);
      requestAnimationFrame(this._loop);
    }

    setTheme(theme) {
      this.theme = theme === 'mono' ? 'mono' : 'neo';
    }

    setSafeGuard(enabled) {
      this.safeGuard = Boolean(enabled);
    }

    setBlinkTargets(targets) {
      if (!targets) {
        this.blinkTargets = null;
        return;
      }
      const set = new Set();
      for (const t of targets) {
        set.add(`${t.x},${t.y}`);
      }
      this.blinkTargets = set;
    }

    resize(containerWidth, containerHeight) {
      const cols = this.engine.COLS;
      const rows = this.engine.ROWS;
      const pad = 8;
      const availW = Math.max(240, containerWidth - pad * 2);
      const availH = Math.max(180, containerHeight - pad * 2);

      const cell = Math.max(12, Math.floor(Math.min(availW / cols, availH / rows)));
      const cssW = cell * cols;
      const cssH = cell * rows;

      this.cellSize = cell;
      this.dpr = Math.min(2, global.devicePixelRatio || 1);

      this.canvas.style.width = `${cssW}px`;
      this.canvas.style.height = `${cssH}px`;
      this.canvas.width = Math.floor(cssW * this.dpr);
      this.canvas.height = Math.floor(cssH * this.dpr);
    }

    screenToCell(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const x = ((clientX - rect.left) / rect.width) * this.engine.COLS;
      const y = ((clientY - rect.top) / rect.height) * this.engine.ROWS;
      const cx = Math.floor(x);
      const cy = Math.floor(y);
      if (!this.engine.isInBounds(cx, cy)) return null;
      return { x: cx, y: cy };
    }

    setHoverFromClient(clientX, clientY) {
      const cell = this.screenToCell(clientX, clientY);
      this.hoverCell = cell;
      if (!cell || this.engine.status !== 'playing') {
        this.hoverStep = null;
        return null;
      }
      const dx = Math.sign(cell.x - this.engine.player.x);
      const dy = Math.sign(cell.y - this.engine.player.y);
      this.hoverStep = {
        dx,
        dy,
        x: this.engine.player.x + dx,
        y: this.engine.player.y + dy
      };
      return this.hoverStep;
    }

    clearHover() {
      this.hoverCell = null;
      this.hoverStep = null;
      this.blinkTargets = null;
    }

    clearEffects() {
      this.anim = null;
      this.particles = [];
      this.rings = [];
      this.beams = [];
      this.popups = [];
      this.shakeTime = 0;
      this.shakeAmp = 0;
    }

    triggerTurnAnimation(event) {
      if (!event || event.blocked) return;

      const now = performance.now();
      const dalekMap = new Map();
      if (event.dalekMoves) {
        for (const m of event.dalekMoves) {
          dalekMap.set(m.id, m);
        }
      }

      this.anim = {
        start: now,
        duration: ANIM_DURATION_MS,
        isTeleport: Boolean(event.teleported),
        playerFrom: event.playerFrom || this.engine.player,
        playerTo: event.playerTo || this.engine.player,
        dalekMap
      };

      // Teleport / Blink vertical beams
      if (event.teleported && event.playerFrom && event.playerTo) {
        this.beams.push({ x: event.playerFrom.x, y: event.playerFrom.y, life: 0, maxLife: 0.35, kind: 'out' });
        this.beams.push({ x: event.playerTo.x, y: event.playerTo.y, life: 0, maxLife: 0.42, kind: 'in' });
        this._spawnPopup(
          event.playerTo.x,
          event.playerTo.y,
          event.action === 'blink' ? 'BLINK!' : 'WARP!',
          'purple'
        );
      }

      if (event.blinkEarned > 0) {
        this._spawnPopup(this.engine.player.x, Math.max(0, this.engine.player.y - 1), '+1 BLINK!', 'purple');
      }

      // Sonic shockwave & vaporized Daleks
      if (event.action === 'sonic') {
        this.rings.push({
          x: this.engine.player.x,
          y: this.engine.player.y,
          life: 0,
          maxLife: 0.36
        });
        const vapCount = event.vaporizedDaleks ? event.vaporizedDaleks.length : 0;
        if (event.vaporizedDaleks) {
          for (const d of event.vaporizedDaleks) {
            this._spawnBurst(d.x, d.y, 14, 'cyan');
          }
        }
        this._spawnPopup(
          this.engine.player.x,
          this.engine.player.y,
          vapCount > 0 ? `SONIC +${vapCount * 10}` : 'SONIC!',
          'cyan'
        );
      }

      // Dalek crashes / heap collisions
      if (event.collisions && event.collisions.length > 0) {
        const mult = event.action === 'last_stand' ? 20 : 10;
        let totalCrashCount = 0;
        for (const c of event.collisions) {
          totalCrashCount += c.count;
          this._spawnBurst(c.x, c.y, 10 + c.count * 5, c.kind === 'crash' ? 'amber' : 'red');
          const pts = c.count * mult;
          const label =
            c.count >= 3
              ? `MEGA +${pts}`
              : c.count === 2
              ? `CRASH +${pts}`
              : `+${pts}`;
          this._spawnPopup(c.x, c.y, label, c.count >= 2 ? 'amber' : 'green');
        }
        if (totalCrashCount >= 2) {
          this.shakeTime = 0.18;
          this.shakeAmp = Math.min(6, 2 + totalCrashCount);
        }
      }

      if (event.outcome === 'exterminated' || event.outcome === 'dead_heap') {
        this._spawnBurst(this.engine.player.x, this.engine.player.y, 26, 'red');
        this.shakeTime = 0.32;
        this.shakeAmp = 7;
      }
    }

    _spawnBurst(gx, gy, count, tone) {
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
        const speed = 1.4 + Math.random() * 3.6;
        this.particles.push({
          gx: gx + 0.5,
          gy: gy + 0.5,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0,
          maxLife: 0.25 + Math.random() * 0.25,
          size: 2 + Math.random() * 2.5,
          tone
        });
      }
    }

    _spawnPopup(gx, gy, text, tone) {
      this.popups.push({
        gx: gx + 0.5,
        gy: gy + 0.15,
        text,
        tone,
        life: 0,
        maxLife: 0.78
      });
    }

    _palette() {
      if (this.theme === 'mono') {
        return {
          bg: '#f4f4f0',
          bgAlt: '#ebebdf',
          gridLine: '#cfcfc5',
          safeFill: 'rgba(17, 17, 17, 0.08)',
          dangerFill: 'rgba(17, 17, 17, 0.16)',
          dangerStroke: '#111111',
          hoverStroke: '#111111',
          player: '#111111',
          playerCore: '#f4f4f0',
          dalek: '#111111',
          dalekEye: '#f4f4f0',
          heap: '#111111',
          heapHighlight: '#f4f4f0',
          pillarFill: '#111111',
          pillarRim: '#f4f4f0',
          blinkFill: 'rgba(17, 17, 17, 0.14)',
          blinkStroke: '#111111',
          fxPrimary: '#111111',
          fxAccent: '#111111'
        };
      }
      return {
        bg: '#090e18',
        bgAlt: '#0e1523',
        gridLine: '#1a2538',
        safeFill: 'rgba(56, 189, 248, 0.18)',
        dangerFill: 'rgba(239, 68, 68, 0.16)',
        dangerStroke: 'rgba(239, 68, 68, 0.85)',
        hoverStroke: '#38bdf8',
        player: '#38bdf8',
        playerCore: '#e0f2fe',
        dalek: '#f59e0b',
        dalekEye: '#ef4444',
        heap: '#64748b',
        heapHighlight: '#f97316',
        pillarFill: '#334155',
        pillarRim: '#94a3b8',
        blinkFill: 'rgba(168, 85, 247, 0.2)',
        blinkStroke: '#c084fc',
        fxPrimary: '#38bdf8',
        fxAccent: '#f59e0b'
      };
    }

    _loop(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;
      this._updateEffects(dt, now);
      this._draw(now);
      requestAnimationFrame(this._loop);
    }

    _updateEffects(dt, now) {
      if (this.anim && now - this.anim.start >= this.anim.duration) {
        this.anim = null;
      }
      if (this.shakeTime > 0) {
        this.shakeTime = Math.max(0, this.shakeTime - dt);
      }

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life += dt;
        p.gx += p.vx * dt;
        p.gy += p.vy * dt;
        p.vx *= 0.92;
        p.vy *= 0.92;
        if (p.life >= p.maxLife) this.particles.splice(i, 1);
      }

      for (let i = this.rings.length - 1; i >= 0; i--) {
        this.rings[i].life += dt;
        if (this.rings[i].life >= this.rings[i].maxLife) this.rings.splice(i, 1);
      }

      for (let i = this.beams.length - 1; i >= 0; i--) {
        this.beams[i].life += dt;
        if (this.beams[i].life >= this.beams[i].maxLife) this.beams.splice(i, 1);
      }

      for (let i = this.popups.length - 1; i >= 0; i--) {
        const pop = this.popups[i];
        pop.life += dt;
        pop.gy -= dt * 0.9;
        if (pop.life >= pop.maxLife) this.popups.splice(i, 1);
      }
    }

    _draw(now) {
      const ctx = this.ctx;
      const cols = this.engine.COLS;
      const rows = this.engine.ROWS;
      const cs = this.cellSize;
      const pal = this._palette();

      ctx.save();
      ctx.scale(this.dpr, this.dpr);

      const width = cols * cs;
      const height = rows * cs;

      // Background
      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, 0, width, height);

      // Screen shake
      if (this.shakeTime > 0) {
        const mag = this.shakeAmp * (this.shakeTime / 0.25);
        ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
      }

      // Subtle checkerboard & grid
      ctx.fillStyle = pal.bgAlt;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          if ((x + y) % 2 === 1) {
            ctx.fillRect(x * cs, y * cs, cs, cs);
          }
        }
      }

      ctx.strokeStyle = pal.gridLine;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x <= cols; x++) {
        ctx.moveTo(x * cs + 0.5, 0);
        ctx.lineTo(x * cs + 0.5, height);
      }
      for (let y = 0; y <= rows; y++) {
        ctx.moveTo(0, y * cs + 0.5);
        ctx.lineTo(width, y * cs + 0.5);
      }
      ctx.stroke();

      // Safe Guard adjacent markers & hover highlight
      if (this.engine.status === 'playing') {
        this._drawTacticalOverlay(ctx, cs, pal);
      }

      // Compute animation progress
      let t = 1;
      if (this.anim) {
        t = easeOutCubic(Math.min(1, (now - this.anim.start) / this.anim.duration));
      }

      // Indestructible arena pillars (Tactical mode)
      if (this.engine.pillars) {
        for (const key of this.engine.pillars) {
          const parts = key.split(',');
          const px = Number(parts[0]);
          const py = Number(parts[1]);
          this._drawPillar(ctx, px * cs, py * cs, cs, pal);
        }
      }

      // Scrap heaps
      for (const key of this.engine.heaps) {
        const parts = key.split(',');
        const hx = Number(parts[0]);
        const hy = Number(parts[1]);
        this._drawHeap(ctx, hx * cs, hy * cs, cs, pal, now);
      }

      // Player position (interpolated unless teleporting)
      let px = this.engine.player.x;
      let py = this.engine.player.y;
      if (this.anim && !this.anim.isTeleport) {
        px = this.anim.playerFrom.x + (this.anim.playerTo.x - this.anim.playerFrom.x) * t;
        py = this.anim.playerFrom.y + (this.anim.playerTo.y - this.anim.playerFrom.y) * t;
      }

      // Daleks (living)
      for (const d of this.engine.daleks) {
        let dx = d.x;
        let dy = d.y;
        if (this.anim && this.anim.dalekMap.has(d.id)) {
          const m = this.anim.dalekMap.get(d.id);
          dx = m.fromX + (m.toX - m.fromX) * t;
          dy = m.fromY + (m.toY - m.fromY) * t;
        }
        this._drawDalek(ctx, dx * cs, dy * cs, cs, pal, px - dx, py - dy);
      }

      // Player sprite
      this._drawPlayer(ctx, px * cs, py * cs, cs, pal, now);

      // FX: Teleport beams, Sonic rings, particles, popups
      this._drawEffects(ctx, cs, pal);

      ctx.restore();
    }

    _drawTacticalOverlay(ctx, cs, pal) {
      if (this.blinkTargets) {
        for (const key of this.blinkTargets) {
          const parts = key.split(',');
          const bx = Number(parts[0]);
          const by = Number(parts[1]);
          ctx.fillStyle = pal.blinkFill;
          ctx.fillRect(bx * cs + 1, by * cs + 1, cs - 2, cs - 2);
          ctx.strokeStyle = pal.blinkStroke;
          ctx.lineWidth = 1;
          ctx.strokeRect(bx * cs + 2, by * cs + 2, cs - 4, cs - 4);
        }

        if (this.hoverCell && this.engine.isInBounds(this.hoverCell.x, this.hoverCell.y)) {
          const hx = this.hoverCell.x;
          const hy = this.hoverCell.y;
          const isValid = this.blinkTargets.has(`${hx},${hy}`);
          ctx.strokeStyle = isValid ? pal.hoverStroke : pal.dangerStroke;
          ctx.lineWidth = 2.5;
          ctx.strokeRect(hx * cs + 2, hy * cs + 2, cs - 4, cs - 4);
        }
        return;
      }

      const p = this.engine.player;

      if (this.safeGuard) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = p.x + dx;
            const ny = p.y + dy;
            if (!this.engine.isInBounds(nx, ny)) continue;
            if (!this.engine.isMoveSafe(nx, ny)) {
              const x0 = nx * cs;
              const y0 = ny * cs;
              ctx.fillStyle = pal.dangerFill;
              ctx.fillRect(x0 + 1, y0 + 1, cs - 2, cs - 2);

              ctx.strokeStyle = pal.dangerStroke;
              ctx.lineWidth = 1.5;
              const m = Math.max(4, cs * 0.22);
              ctx.beginPath();
              ctx.moveTo(x0 + m, y0 + m);
              ctx.lineTo(x0 + cs - m, y0 + cs - m);
              ctx.moveTo(x0 + cs - m, y0 + m);
              ctx.lineTo(x0 + m, y0 + cs - m);
              ctx.stroke();
            }
          }
        }
      }

      if (this.hoverStep && this.engine.isInBounds(this.hoverStep.x, this.hoverStep.y)) {
        const tx = this.hoverStep.x;
        const ty = this.hoverStep.y;
        const safe = this.engine.isMoveSafe(tx, ty);
        const x0 = tx * cs;
        const y0 = ty * cs;

        ctx.fillStyle = safe ? pal.safeFill : pal.dangerFill;
        ctx.fillRect(x0 + 1, y0 + 1, cs - 2, cs - 2);

        ctx.strokeStyle = safe ? pal.hoverStroke : pal.dangerStroke;
        ctx.lineWidth = 2;
        ctx.strokeRect(x0 + 2, y0 + 2, cs - 4, cs - 4);
      }
    }

    _drawPlayer(ctx, x0, y0, cs, pal, now) {
      const cx = x0 + cs * 0.5;
      const cy = y0 + cs * 0.5;
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.006);

      ctx.save();
      if (this.engine.status === 'game_over') {
        ctx.strokeStyle = pal.dangerStroke;
        ctx.lineWidth = 2.5;
        const r = cs * 0.32;
        ctx.beginPath();
        ctx.moveTo(cx - r, cy - r);
        ctx.lineTo(cx + r, cy + r);
        ctx.moveTo(cx + r, cy - r);
        ctx.lineTo(cx - r, cy + r);
        ctx.stroke();
        ctx.restore();
        return;
      }

      // Outer tactical beacon ring
      ctx.strokeStyle = pal.player;
      ctx.globalAlpha = this.theme === 'mono' ? 1 : 0.45 + pulse * 0.35;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, cs * (0.37 + pulse * 0.04), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Stylized Doctor / commander silhouette
      ctx.fillStyle = pal.player;
      // Shoulders / coat
      ctx.beginPath();
      ctx.moveTo(cx - cs * 0.24, y0 + cs * 0.84);
      ctx.lineTo(cx - cs * 0.18, y0 + cs * 0.46);
      ctx.lineTo(cx + cs * 0.18, y0 + cs * 0.46);
      ctx.lineTo(cx + cs * 0.24, y0 + cs * 0.84);
      ctx.closePath();
      ctx.fill();

      // Head
      ctx.beginPath();
      ctx.arc(cx, y0 + cs * 0.31, cs * 0.14, 0, Math.PI * 2);
      ctx.fill();

      // Bright core indicator
      ctx.fillStyle = pal.playerCore;
      ctx.beginPath();
      ctx.arc(cx, y0 + cs * 0.62, cs * 0.065, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _drawDalek(ctx, x0, y0, cs, pal, dirX, dirY) {
      const cx = x0 + cs * 0.5;
      ctx.save();

      // Tapered armored skirt
      ctx.fillStyle = pal.dalek;
      ctx.beginPath();
      ctx.moveTo(cx - cs * 0.3, y0 + cs * 0.86);
      ctx.lineTo(cx - cs * 0.2, y0 + cs * 0.4);
      ctx.lineTo(cx + cs * 0.2, y0 + cs * 0.4);
      ctx.lineTo(cx + cs * 0.3, y0 + cs * 0.86);
      ctx.closePath();
      ctx.fill();

      // Dome head
      ctx.beginPath();
      ctx.arc(cx, y0 + cs * 0.34, cs * 0.17, Math.PI, 0);
      ctx.closePath();
      ctx.fill();

      // Skirt sensor bumps
      ctx.fillStyle = pal.bg;
      const bumpR = Math.max(1.3, cs * 0.045);
      for (let row = 0; row < 2; row++) {
        const by = y0 + cs * (0.56 + row * 0.16);
        for (let col = -1; col <= 1; col++) {
          ctx.beginPath();
          ctx.arc(cx + col * cs * 0.13, by, bumpR, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Dynamic eye-stalk aiming toward player
      const len = Math.hypot(dirX, dirY) || 1;
      const nx = dirX / len;
      const ny = dirY / len;
      const eyeStartX = cx;
      const eyeStartY = y0 + cs * 0.27;
      const eyeEndX = eyeStartX + nx * cs * 0.26;
      const eyeEndY = eyeStartY + ny * cs * 0.18;

      ctx.strokeStyle = pal.dalek;
      ctx.lineWidth = Math.max(1.5, cs * 0.06);
      ctx.beginPath();
      ctx.moveTo(eyeStartX, eyeStartY);
      ctx.lineTo(eyeEndX, eyeEndY);
      ctx.stroke();

      ctx.fillStyle = pal.dalekEye;
      ctx.beginPath();
      ctx.arc(eyeEndX, eyeEndY, Math.max(2, cs * 0.075), 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _drawPillar(ctx, x0, y0, cs, pal) {
      const pad = Math.max(2, cs * 0.12);
      const inner = Math.max(4, cs * 0.28);
      ctx.save();
      ctx.fillStyle = pal.pillarFill;
      ctx.fillRect(x0 + pad, y0 + pad, cs - pad * 2, cs - pad * 2);

      ctx.strokeStyle = pal.pillarRim;
      ctx.lineWidth = Math.max(1.5, cs * 0.06);
      ctx.strokeRect(x0 + pad, y0 + pad, cs - pad * 2, cs - pad * 2);
      ctx.strokeRect(x0 + inner, y0 + inner, cs - inner * 2, cs - inner * 2);
      ctx.restore();
    }

    _drawHeap(ctx, x0, y0, cs, pal, now) {
      const cx = x0 + cs * 0.5;
      const cy = y0 + cs * 0.54;
      const r = cs * 0.34;
      ctx.save();

      ctx.fillStyle = pal.heap;
      ctx.beginPath();
      ctx.moveTo(cx - r, y0 + cs * 0.84);
      ctx.lineTo(cx - r * 0.85, cy - r * 0.15);
      ctx.lineTo(cx - r * 0.3, cy - r * 0.72);
      ctx.lineTo(cx + r * 0.1, cy - r * 0.3);
      ctx.lineTo(cx + r * 0.55, cy - r * 0.65);
      ctx.lineTo(cx + r * 0.95, cy + r * 0.1);
      ctx.lineTo(cx + r, y0 + cs * 0.84);
      ctx.closePath();
      ctx.fill();

      // Jagged crossbars / embers
      ctx.strokeStyle = pal.heapHighlight;
      ctx.lineWidth = Math.max(1.2, cs * 0.05);
      const glow = this.theme === 'mono' ? 1 : 0.55 + 0.45 * Math.sin(now * 0.008 + x0);
      ctx.globalAlpha = glow;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.45, cy + r * 0.15);
      ctx.lineTo(cx + r * 0.4, cy - r * 0.25);
      ctx.moveTo(cx - r * 0.2, cy - r * 0.3);
      ctx.lineTo(cx + r * 0.3, cy + r * 0.28);
      ctx.stroke();

      ctx.restore();
    }

    _drawEffects(ctx, cs, pal) {
      // Teleport beams
      for (const b of this.beams) {
        const p = b.life / b.maxLife;
        const alpha = b.kind === 'out' ? 1 - p : Math.sin(p * Math.PI);
        const cx = (b.x + 0.5) * cs;
        const w = cs * (0.45 * (1 - p * 0.5));
        ctx.save();
        ctx.globalAlpha = Math.max(0, alpha * 0.85);
        ctx.fillStyle = this.theme === 'mono' ? '#111111' : '#a855f7';
        ctx.fillRect(cx - w / 2, 0, w, this.engine.ROWS * cs);
        ctx.restore();
      }

      // Sonic shockwave rings
      for (const ring of this.rings) {
        const p = ring.life / ring.maxLife;
        const cx = (ring.x + 0.5) * cs;
        const cy = (ring.y + 0.5) * cs;
        const radius = cs * (0.4 + p * 1.45);
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.strokeStyle = pal.fxPrimary;
        ctx.lineWidth = Math.max(2, 4 * (1 - p));
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Burst particles
      for (const pt of this.particles) {
        const p = pt.life / pt.maxLife;
        ctx.save();
        ctx.globalAlpha = 1 - p;
        if (this.theme === 'mono') {
          ctx.fillStyle = '#111111';
        } else if (pt.tone === 'cyan') {
          ctx.fillStyle = '#38bdf8';
        } else if (pt.tone === 'red') {
          ctx.fillStyle = '#ef4444';
        } else {
          ctx.fillStyle = '#f59e0b';
        }
        ctx.fillRect(pt.gx * cs - pt.size / 2, pt.gy * cs - pt.size / 2, pt.size, pt.size);
        ctx.restore();
      }

      // Floating score popups
      ctx.save();
      ctx.font = `700 ${Math.max(11, Math.round(cs * 0.42))}px Consolas, monospace`;
      ctx.textAlign = 'center';
      for (const pop of this.popups) {
        const p = pop.life / pop.maxLife;
        ctx.globalAlpha = Math.max(0, 1 - p * p);
        if (this.theme === 'mono') {
          ctx.fillStyle = '#111111';
        } else if (pop.tone === 'cyan') {
          ctx.fillStyle = '#38bdf8';
        } else if (pop.tone === 'purple') {
          ctx.fillStyle = '#c084fc';
        } else if (pop.tone === 'green') {
          ctx.fillStyle = '#4ade80';
        } else {
          ctx.fillStyle = '#fbbf24';
        }
        ctx.fillText(pop.text, pop.gx * cs, pop.gy * cs);
      }
      ctx.restore();
    }
  }

  Staleks.Renderer = GameRenderer;
})(typeof window !== 'undefined' ? window : globalThis);
