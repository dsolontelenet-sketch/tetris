// js/GameEngine.js
// ─────────────────────────────────────────────────────────
// Core Tetris logic: board, pieces, physics, scoring
// ─────────────────────────────────────────────────────────

export const COLS = 10;
export const ROWS = 20;
export const BLOCK = 30; // px per cell

export const COLORS = {
  I: '#00f5ff', O: '#ffe600', T: '#8b00ff',
  S: '#00ff88', Z: '#ff006e', J: '#0066ff', L: '#ff7700',
  G: '#2a2a3a', // garbage
};

export const GLOW_COLORS = {
  I: 'rgba(0,245,255,0.6)',   O: 'rgba(255,230,0,0.6)',
  T: 'rgba(139,0,255,0.6)',   S: 'rgba(0,255,136,0.6)',
  Z: 'rgba(255,0,110,0.6)',   J: 'rgba(0,102,255,0.6)',
  L: 'rgba(255,119,0,0.6)',   G: 'rgba(42,42,58,0.3)',
};

// SRS rotation tables
export const PIECES = {
  I: {
    shape: [
      [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]],
      [[0,0,1,0],[0,0,1,0],[0,0,1,0],[0,0,1,0]],
      [[0,0,0,0],[0,0,0,0],[1,1,1,1],[0,0,0,0]],
      [[0,1,0,0],[0,1,0,0],[0,1,0,0],[0,1,0,0]],
    ],
    color: 'I',
  },
  O: {
    shape: [
      [[0,1,1,0],[0,1,1,0],[0,0,0,0],[0,0,0,0]],
      [[0,1,1,0],[0,1,1,0],[0,0,0,0],[0,0,0,0]],
      [[0,1,1,0],[0,1,1,0],[0,0,0,0],[0,0,0,0]],
      [[0,1,1,0],[0,1,1,0],[0,0,0,0],[0,0,0,0]],
    ],
    color: 'O',
  },
  T: {
    shape: [
      [[0,1,0],[1,1,1],[0,0,0]],
      [[0,1,0],[0,1,1],[0,1,0]],
      [[0,0,0],[1,1,1],[0,1,0]],
      [[0,1,0],[1,1,0],[0,1,0]],
    ],
    color: 'T',
  },
  S: {
    shape: [
      [[0,1,1],[1,1,0],[0,0,0]],
      [[0,1,0],[0,1,1],[0,0,1]],
      [[0,0,0],[0,1,1],[1,1,0]],
      [[1,0,0],[1,1,0],[0,1,0]],
    ],
    color: 'S',
  },
  Z: {
    shape: [
      [[1,1,0],[0,1,1],[0,0,0]],
      [[0,0,1],[0,1,1],[0,1,0]],
      [[0,0,0],[1,1,0],[0,1,1]],
      [[0,1,0],[1,1,0],[1,0,0]],
    ],
    color: 'Z',
  },
  J: {
    shape: [
      [[1,0,0],[1,1,1],[0,0,0]],
      [[0,1,1],[0,1,0],[0,1,0]],
      [[0,0,0],[1,1,1],[0,0,1]],
      [[0,1,0],[0,1,0],[1,1,0]],
    ],
    color: 'J',
  },
  L: {
    shape: [
      [[0,0,1],[1,1,1],[0,0,0]],
      [[0,1,0],[0,1,0],[0,1,1]],
      [[0,0,0],[1,1,1],[1,0,0]],
      [[1,1,0],[0,1,0],[0,1,0]],
    ],
    color: 'L',
  },
};

// SRS wall kick offsets [from_rotation][kick_index] = [dx,dy]
const WALL_KICKS = {
  '01': [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],
  '10': [[0,0],[1,0],[1,-1],[0,2],[1,2]],
  '12': [[0,0],[1,0],[1,-1],[0,2],[1,2]],
  '21': [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],
  '23': [[0,0],[1,0],[1,1],[0,-2],[1,-2]],
  '32': [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],
  '30': [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],
  '03': [[0,0],[1,0],[1,1],[0,-2],[1,2]],
};

const WALL_KICKS_I = {
  '01': [[0,0],[-2,0],[1,0],[-2,-1],[1,2]],
  '10': [[0,0],[2,0],[-1,0],[2,1],[-1,-2]],
  '12': [[0,0],[-1,0],[2,0],[-1,2],[2,-1]],
  '21': [[0,0],[1,0],[-2,0],[1,-2],[-2,1]],
  '23': [[0,0],[2,0],[-1,0],[2,1],[-1,-2]],
  '32': [[0,0],[-2,0],[1,0],[-2,-1],[1,2]],
  '30': [[0,0],[1,0],[-2,0],[1,-2],[-2,1]],
  '03': [[0,0],[-1,0],[2,0],[-1,2],[2,-1]],
};

const PIECE_TYPES = ['I','O','T','S','Z','J','L'];

// ── Score tables ──────────────────────────────────────────
const LINE_SCORE  = [0, 100, 300, 500, 800];
const COMBO_BONUS = [0, 50, 100, 150, 200, 250, 300, 400, 500];
const GARBAGE_TABLE = [0, 0, 1, 2, 4]; // lines cleared → garbage sent

export class GameEngine {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx    = canvas.getContext('2d');
    this.opts   = { showGhost: true, ...opts };

    canvas.width  = COLS * BLOCK;
    canvas.height = ROWS * BLOCK;

    this.reset();
  }

  reset() {
    this.board      = this._emptyBoard();
    this.score      = 0;
    this.lines      = 0;
    this.level      = 1;
    this.combo      = 0;
    this.piece      = null;
    this.held       = null;
    this.canHold    = true;
    this.bag        = [];
    this.nextBag    = [];
    this.gameOver   = false;
    this.paused     = false;
    this.dropTime   = 0;
    this.lockDelay  = 0;
    this.lockMoves  = 0;
    this.garbageQueue = [];
    this.attacksSent = 0;
    this.attacksRecv = 0;
    this.btbActive   = false; // back-to-back Tetris
    this.tSpin       = false;
    this.linesCleared = 0; // this drop

    this._fillBags();
    this.piece = this._nextPiece();

    this.callbacks = {
      onScore:   () => {},
      onLineClear: () => {},
      onGarbage: () => {},
      onDeath:   () => {},
      onLock:    () => {},
    };
  }

  // ── Board ──────────────────────────────────────────────
  _emptyBoard() {
    return Array.from({ length: ROWS }, () => new Array(COLS).fill(null));
  }

  // ── Bag system ────────────────────────────────────────
  _fillBag() {
    const bag = [...PIECE_TYPES];
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    return bag;
  }
  _fillBags() {
    this.bag     = this._fillBag();
    this.nextBag = this._fillBag();
  }
  _nextPiece() {
    if (this.bag.length === 0) {
      this.bag     = this.nextBag;
      this.nextBag = this._fillBag();
    }
    const type = this.bag.shift();
    return this._spawnPiece(type);
  }
  peekNext() {
    return this.bag[0] || this.nextBag[0];
  }
  _spawnPiece(type) {
    const p = PIECES[type];
    return {
      type, color: p.color,
      shape: p.shape,
      rotation: 0,
      x: type === 'I' ? 3 : 3,
      y: type === 'I' ? -1 : 0,
    };
  }

  // ── Collision ─────────────────────────────────────────
  _collides(piece, dx = 0, dy = 0, rot = null) {
    const r   = rot !== null ? rot : piece.rotation;
    const mat = piece.shape[r];
    for (let row = 0; row < mat.length; row++) {
      for (let col = 0; col < mat[row].length; col++) {
        if (!mat[row][col]) continue;
        const nx = piece.x + col + dx;
        const ny = piece.y + row + dy;
        if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
        if (ny < 0) continue;
        if (this.board[ny][nx]) return true;
      }
    }
    return false;
  }

  // ── Piece matrix cells ────────────────────────────────
  _cells(piece, rot = null) {
    const r   = rot !== null ? rot : piece.rotation;
    const mat = piece.shape[r];
    const out = [];
    for (let row = 0; row < mat.length; row++)
      for (let col = 0; col < mat[row].length; col++)
        if (mat[row][col]) out.push([piece.x + col, piece.y + row]);
    return out;
  }

  // ── Ghost piece ───────────────────────────────────────
  _ghostY() {
    let dy = 0;
    while (!this._collides(this.piece, 0, dy + 1)) dy++;
    return dy;
  }

  // ── Move left/right ───────────────────────────────────
  moveLeft()  { if (!this._collides(this.piece, -1, 0)) { this.piece.x--; this._resetLockDelay(); } }
  moveRight() { if (!this._collides(this.piece,  1, 0)) { this.piece.x++; this._resetLockDelay(); } }

  softDrop() {
    if (!this._collides(this.piece, 0, 1)) {
      this.piece.y++;
      this.score += 1;
      this.dropTime = 0;
    } else {
      this._lock();
    }
  }

  hardDrop() {
    let dy = 0;
    while (!this._collides(this.piece, 0, dy + 1)) dy++;
    this.piece.y += dy;
    this.score += dy * 2;
    this._lock();
  }

  // ── Rotate (SRS) ──────────────────────────────────────
  rotate(dir = 1) {
    const from = this.piece.rotation;
    const to   = (from + dir + 4) % 4;
    const key  = `${from}${to}`;
    const kicks = this.piece.type === 'I' ? WALL_KICKS_I : WALL_KICKS;
    const tests = kicks[key] || [[0,0]];

    for (const [kx, ky] of tests) {
      if (!this._collides(this.piece, kx, -ky, to)) {
        this.piece.rotation = to;
        this.piece.x += kx;
        this.piece.y -= ky;
        this._resetLockDelay();

        // T-spin detection
        if (this.piece.type === 'T') {
          this.tSpin = this._detectTSpin();
        } else {
          this.tSpin = false;
        }
        return;
      }
    }
  }

  _detectTSpin() {
    const corners = [
      [this.piece.x,   this.piece.y],
      [this.piece.x+2, this.piece.y],
      [this.piece.x,   this.piece.y+2],
      [this.piece.x+2, this.piece.y+2],
    ];
    let filled = 0;
    for (const [cx, cy] of corners) {
      if (cx < 0 || cx >= COLS || cy < 0 || cy >= ROWS) { filled++; continue; }
      if (this.board[cy]?.[cx]) filled++;
    }
    return filled >= 3;
  }

  // ── Hold ──────────────────────────────────────────────
  holdPiece() {
    if (!this.canHold) return;
    this.canHold = false;
    if (this.held) {
      const tmp   = this.held;
      this.held   = this.piece.type;
      this.piece  = this._spawnPiece(tmp);
    } else {
      this.held  = this.piece.type;
      this.piece = this._nextPiece();
    }
  }

  // ── Lock delay ───────────────────────────────────────
  _resetLockDelay() {
    if (this._onFloor()) {
      this.lockDelay = 0;
      this.lockMoves = Math.min(this.lockMoves + 1, 15);
    }
  }
  _onFloor() { return this._collides(this.piece, 0, 1); }

  // ── Lock piece ────────────────────────────────────────
  _lock() {
    // place on board
    for (const [cx, cy] of this._cells(this.piece)) {
      if (cy >= 0) this.board[cy][cx] = this.piece.color;
    }

    // clear lines
    const cleared = this._clearLines();
    this.linesCleared = cleared;

    // scoring
    this._addScore(cleared);

    // garbage
    const garbage = this._garbageAmount(cleared);
    if (garbage > 0) {
      this.attacksSent += garbage;
      this.callbacks.onGarbage(garbage);
    }

    // next piece
    this.piece  = this._nextPiece();
    this.canHold = true;
    this.lockDelay = 0;
    this.lockMoves = 0;
    this.tSpin = false;

    // flush incoming garbage
    if (cleared === 0 && this.garbageQueue.length > 0) {
      this._applyGarbage();
    }

    this.callbacks.onLock(cleared);

    // check death
    if (this._collides(this.piece, 0, 0)) {
      this.gameOver = true;
      this.callbacks.onDeath();
    }
  }

  _clearLines() {
    let cleared = 0;
    for (let r = ROWS - 1; r >= 0; r--) {
      if (this.board[r].every(c => c !== null)) {
        this.board.splice(r, 1);
        this.board.unshift(new Array(COLS).fill(null));
        cleared++;
        r++;
      }
    }
    if (cleared > 0) {
      this.lines += cleared;
      this.level  = Math.floor(this.lines / 10) + 1;
      this.callbacks.onLineClear(cleared);
    }
    return cleared;
  }

  _garbageAmount(cleared) {
    if (cleared === 0) return 0;

    let garbage = GARBAGE_TABLE[cleared] || 4;

    if (this.tSpin) {
      garbage = cleared === 1 ? 2 : cleared === 2 ? 4 : 6;
    }

    // back-to-back bonus
    if (cleared === 4 || this.tSpin) {
      if (this.btbActive) garbage++;
      this.btbActive = true;
    } else {
      this.btbActive = false;
    }

    // combo bonus
    if (cleared > 0) {
      this.combo++;
      garbage += Math.floor(this.combo / 2);
    } else {
      this.combo = 0;
    }

    return garbage;
  }

  _addScore(cleared) {
    if (cleared === 0) { this.combo = 0; return; }

    let base = LINE_SCORE[cleared] || 800;
    if (this.tSpin) base *= 2;
    if (this.btbActive && (cleared === 4 || this.tSpin)) base = Math.floor(base * 1.5);

    let comboBonus = COMBO_BONUS[Math.min(this.combo, COMBO_BONUS.length - 1)];
    this.score += (base + comboBonus) * this.level;
    this.combo++;
    this.callbacks.onScore(this.score, cleared, this.combo - 1);
  }

  // ── Incoming garbage ──────────────────────────────────
  receiveGarbage(lines) {
    this.attacksRecv += lines;
    this.garbageQueue.push(lines);
    this.callbacks.onGarbage && true;
  }

  _applyGarbage() {
    while (this.garbageQueue.length > 0) {
      const n = this.garbageQueue.shift();
      for (let i = 0; i < n; i++) {
        this.board.shift();
        const hole = Math.floor(Math.random() * COLS);
        const row  = new Array(COLS).fill('G');
        row[hole]  = null;
        this.board.push(row);
      }
    }
  }

  // ── Drop speed ────────────────────────────────────────
  dropInterval() {
    // level 1 = 1000ms, level 20 = 50ms
    return Math.max(50, 1000 - (this.level - 1) * 50);
  }

  // ── Update (called each tick) ─────────────────────────
  update(dt) {
    if (this.gameOver || this.paused) return;

    this.dropTime += dt;

    if (this._onFloor()) {
      this.lockDelay += dt;
      if (this.lockDelay > 500 || this.lockMoves >= 15) {
        this._lock();
        return;
      }
    } else {
      this.lockDelay = 0;
      this.lockMoves = 0;
    }

    if (this.dropTime > this.dropInterval()) {
      this.dropTime = 0;
      if (!this._collides(this.piece, 0, 1)) {
        this.piece.y++;
      }
    }
  }

  // ── Render ────────────────────────────────────────────
  render(mini = false) {
    const ctx = this.ctx;
    const B   = mini ? 12 : BLOCK;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    // background grid
    ctx.fillStyle = '#050a10';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    if (!mini) this._drawGrid(ctx, B);

    // board
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (this.board[r][c]) this._drawBlock(ctx, c, r, this.board[r][c], B);
      }
    }

    // ghost
    if (this.piece && this.opts.showGhost && !mini) {
      const dy = this._ghostY();
      if (dy > 0) this._drawGhost(ctx, this.piece, dy, B);
    }

    // active piece
    if (this.piece) {
      for (const [cx, cy] of this._cells(this.piece)) {
        if (cy >= 0) this._drawBlock(ctx, cx, cy, this.piece.color, B);
      }
    }
  }

  _drawGrid(ctx, B) {
    ctx.strokeStyle = 'rgba(0,245,255,0.04)';
    ctx.lineWidth   = 0.5;
    for (let c = 0; c <= COLS; c++) {
      ctx.beginPath();
      ctx.moveTo(c * B, 0); ctx.lineTo(c * B, ROWS * B);
      ctx.stroke();
    }
    for (let r = 0; r <= ROWS; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * B); ctx.lineTo(COLS * B, r * B);
      ctx.stroke();
    }
  }

  _drawBlock(ctx, x, y, color, B) {
    const c = COLORS[color] || color;
    const g = GLOW_COLORS[color] || 'rgba(255,255,255,0.3)';

    // main fill with gradient
    const grd = ctx.createLinearGradient(x * B, y * B, x * B + B, y * B + B);
    grd.addColorStop(0, c);
    grd.addColorStop(1, this._darken(c));
    ctx.fillStyle = grd;
    ctx.fillRect(x * B + 1, y * B + 1, B - 2, B - 2);

    // highlight
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(x * B + 1, y * B + 1, B - 2, 3);
    ctx.fillRect(x * B + 1, y * B + 1, 3, B - 2);

    // glow effect
    if (B >= 20) {
      ctx.shadowColor  = g;
      ctx.shadowBlur   = 8;
      ctx.strokeStyle  = c;
      ctx.lineWidth    = 0.5;
      ctx.strokeRect(x * B + 1, y * B + 1, B - 2, B - 2);
      ctx.shadowBlur   = 0;
    }
  }

  _drawGhost(ctx, piece, dy, B) {
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 1;
    for (const [cx, cy] of this._cells(piece)) {
      const gy = cy + dy;
      if (gy >= 0) {
        ctx.fillRect(cx * B + 1, gy * B + 1, B - 2, B - 2);
        ctx.strokeRect(cx * B + 1, gy * B + 1, B - 2, B - 2);
      }
    }
  }

  _darken(hex) {
    try {
      const n = parseInt(hex.slice(1), 16);
      const r = Math.floor(((n >> 16) & 0xff) * 0.6);
      const g = Math.floor(((n >>  8) & 0xff) * 0.6);
      const b = Math.floor(((n      ) & 0xff) * 0.6);
      return `rgb(${r},${g},${b})`;
    } catch { return hex; }
  }

  // ── Render preview piece (next/hold) ──────────────────
  renderPreview(canvas, type) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!type) return;

    const p   = PIECES[type];
    const mat = p.shape[0];
    const B   = 18;

    // find bounding box
    let minR = mat.length, maxR = 0, minC = mat[0].length, maxC = 0;
    for (let r = 0; r < mat.length; r++)
      for (let c = 0; c < mat[r].length; c++)
        if (mat[r][c]) {
          minR = Math.min(minR, r); maxR = Math.max(maxR, r);
          minC = Math.min(minC, c); maxC = Math.max(maxC, c);
        }

    const pw = (maxC - minC + 1) * B;
    const ph = (maxR - minR + 1) * B;
    const ox = (canvas.width  - pw) / 2 - minC * B;
    const oy = (canvas.height - ph) / 2 - minR * B;

    const color = p.color;
    for (let r = 0; r < mat.length; r++)
      for (let c = 0; c < mat[r].length; c++)
        if (mat[r][c]) {
          const x = ox + c * B, y = oy + r * B;
          this._drawBlock(ctx, 0, 0, color, 0); // dummy to reset shadow
          const mainColor = COLORS[color];
          const grd = ctx.createLinearGradient(x, y, x + B, y + B);
          grd.addColorStop(0, mainColor);
          grd.addColorStop(1, this._darken(mainColor));
          ctx.fillStyle = grd;
          ctx.fillRect(x + 1, y + 1, B - 2, B - 2);
          ctx.fillStyle = 'rgba(255,255,255,0.3)';
          ctx.fillRect(x + 1, y + 1, B - 2, 3);
          ctx.shadowColor = GLOW_COLORS[color];
          ctx.shadowBlur  = 8;
          ctx.strokeStyle = mainColor;
          ctx.lineWidth   = 0.5;
          ctx.strokeRect(x + 1, y + 1, B - 2, B - 2);
          ctx.shadowBlur  = 0;
        }
  }

  // ── Serialize board state (for multiplayer sync) ──────
  serialize() {
    return {
      board: this.board.map(r => r.map(c => c || '')),
      piece: this.piece ? {
        type: this.piece.type,
        x:    this.piece.x,
        y:    this.piece.y,
        rotation: this.piece.rotation,
      } : null,
      score:  this.score,
      lines:  this.lines,
      level:  this.level,
    };
  }

  // ── Deserialize opponent state ─────────────────────────
  applyOpponentState(state) {
    if (!state) return;
    this.board  = state.board.map(r => r.map(c => c || null));
    this.piece  = state.piece ? {
      ...state.piece,
      color: state.piece.type,
      shape: PIECES[state.piece.type]?.shape,
    } : null;
    this.score  = state.score;
    this.lines  = state.lines;
    this.level  = state.level;
  }
}
