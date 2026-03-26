// js/UIController.js
// ─────────────────────────────────────────────────────────
// UI state machine: screens, modals, DOM bindings
// ─────────────────────────────────────────────────────────

import { getRank, getRankProgress } from './LeaderboardService.js';

export class UIController {
  constructor() {
    // screens
    this.screens = {
      menu:    document.getElementById('menuScreen'),
      lobby:   document.getElementById('lobbyScreen'),
      game:    document.getElementById('gameScreen'),
    };
    // modals
    this.modals = {
      leaderboard: document.getElementById('leaderboardModal'),
      settings:    document.getElementById('settingsModal'),
      gameOver:    document.getElementById('gameOverModal'),
    };
    this.currentScreen = 'menu';
    this._toastTimer = null;
  }

  // ── Screen routing ─────────────────────────────────────
  showScreen(name) {
    Object.entries(this.screens).forEach(([k, el]) => {
      el.classList.toggle('active', k === name);
    });
    this.currentScreen = name;
  }

  // ── Toast notifications ───────────────────────────────
  toast(msg, duration = 3000, type = 'info') {
    const el  = document.getElementById('toast');
    const msg2 = document.getElementById('toastMsg');
    if (!el || !msg2) return;

    clearTimeout(this._toastTimer);
    msg2.textContent = msg;
    el.style.borderColor = type === 'error' ? 'var(--neon-pink)'
                         : type === 'success' ? 'var(--neon-green)'
                         : 'var(--border-glow)';
    el.classList.remove('hidden');
    el.style.opacity = '1';

    this._toastTimer = setTimeout(() => {
      el.style.opacity = '0';
      setTimeout(() => el.classList.add('hidden'), 300);
    }, duration);
  }

  // ── Modal ─────────────────────────────────────────────
  openModal(name)  { this.modals[name]?.classList.add('open'); }
  closeModal(name) { this.modals[name]?.classList.remove('open'); }

  // ── Game HUD ──────────────────────────────────────────
  updateScore(score) {
    this._setText('scoreDisplay', score.toLocaleString());
  }
  updateLevel(level, pct) {
    this._setText('levelDisplay', level);
    const bar = document.getElementById('levelBar');
    if (bar) bar.style.width = pct + '%';
  }
  updateLines(lines) {
    this._setText('linesDisplay', lines);
  }
  updateCombo(combo) {
    const el = document.getElementById('comboDisplay');
    if (!el) return;
    el.textContent = `x${combo}`;
    if (combo > 1) {
      el.classList.remove('combo-flash');
      void el.offsetWidth; // reflow
      el.classList.add('combo-flash');
    }
  }
  updateOpponentScore(score) {
    this._setText('oppScoreDisplay', score.toLocaleString());
  }
  updateOpponentLines(lines) {
    this._setText('oppLinesDisplay', lines);
  }
  updateAttacks(sent, recv) {
    this._setText('attacksSent', sent);
    this._setText('attacksRecv', recv);
  }
  setPlayerName(name, el = 'playerNameDisplay') {
    this._setText(el, name);
  }
  setOpponentName(name) {
    this._setText('opponentNameDisplay', name);
  }
  setGameMode(mode) {
    this._setText('gameMode', mode);
  }
  setRound(r) {
    this._setText('roundDisplay', r);
  }
  updateTimer(seconds) {
    const m = String(Math.floor(seconds / 60)).padStart(2,'0');
    const s = String(seconds % 60).padStart(2,'0');
    this._setText('gameTimer', `${m}:${s}`);
  }

  // ── Garbage indicator ─────────────────────────────────
  showGarbageIndicator(lines) {
    const bar  = document.getElementById('garbageBar');
    const cont = document.getElementById('garbageIndicators');
    if (!bar || !cont) return;

    bar.classList.remove('hidden');
    cont.innerHTML = '';
    for (let i = 0; i < Math.min(lines, 20); i++) {
      const dot = document.createElement('div');
      dot.className = 'w-3 h-3 rounded-sm';
      dot.style.background = i < 4 ? '#ff006e' : '#ff7700';
      dot.style.boxShadow = '0 0 4px currentColor';
      cont.appendChild(dot);
    }
    setTimeout(() => bar.classList.add('hidden'), 4000);
  }

  // ── Score popup ───────────────────────────────────────
  spawnScorePopup(text, x, y) {
    const cont = document.getElementById('scorePopups');
    if (!cont) return;
    const el = document.createElement('div');
    el.className = 'score-popup';
    el.textContent = text;
    el.style.left = (x || 50) + '%';
    el.style.top  = (y || 40) + '%';
    el.style.transform = 'translateX(-50%)';
    cont.appendChild(el);
    setTimeout(() => el.remove(), 1200);
  }

  // ── Countdown ─────────────────────────────────────────
  async showCountdown(from = 3) {
    const overlay = document.getElementById('countdownOverlay');
    const num     = document.getElementById('countdownNum');
    if (!overlay || !num) return;
    overlay.classList.remove('hidden');

    for (let i = from; i >= 0; i--) {
      num.textContent = i === 0 ? 'GO!' : i;
      num.style.color = i === 0 ? '#00ff88' : '#ffe600';
      num.classList.remove('count-pulse');
      void num.offsetWidth;
      num.classList.add('count-pulse');
      await this._sleep(900);
    }
    overlay.classList.add('hidden');
  }
  _sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

  // ── Game overlay (pause/game over) ───────────────────
  showOverlay(title, subtitle) {
    const el = document.getElementById('gameOverlay');
    if (!el) return;
    this._setText('overlayTitle', title);
    this._setText('overlaySubtitle', subtitle || '');
    el.classList.add('show');
  }
  hideOverlay() {
    document.getElementById('gameOverlay')?.classList.remove('show');
  }

  // ── Board shake effect ────────────────────────────────
  shakeboard() {
    const el = document.getElementById('mainBoardWrapper');
    if (!el) return;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }

  // ── Game over modal ───────────────────────────────────
  showGameOver(opts = {}) {
    const { won, score, lines, level, isBattle } = opts;
    const title = document.getElementById('gameOverTitle');
    const sub   = document.getElementById('gameOverSub');
    const badge = document.getElementById('winBadge');

    if (title) {
      title.textContent = won ? 'VICTORY!' : 'GAME OVER';
      title.style.color = won ? 'var(--neon-green)' : 'var(--neon-pink)';
      title.style.textShadow = won
        ? '0 0 20px var(--neon-green)'
        : '0 0 20px var(--neon-pink)';
    }
    if (sub) sub.textContent = won ? 'Outstanding performance!' : 'Keep training, soldier.';
    if (badge) badge.classList.toggle('hidden', !won);

    this._setText('goScore', (score || 0).toLocaleString());
    this._setText('goLines', lines || 0);
    this._setText('goLevel', level || 1);

    this.openModal('gameOver');
  }

  // ── Lobby UI ──────────────────────────────────────────
  setLobbyTitle(text)  { this._setText('lobbyTitle', text); }
  setLobbyStatus(text) { this._setText('lobbyStatus', text); }
  showRoomCode(code) {
    document.getElementById('roomCodeDisplay')?.classList.remove('hidden');
    this._setText('roomCodeValue', code);
  }
  setLobbyP1(name) { this._setText('lobbyP1Name', name || '---'); }
  setLobbyP2(name, ready = false) {
    this._setText('lobbyP2Name', name || 'Waiting...');
    const status = document.getElementById('lobbyP2Status');
    if (status) {
      status.textContent = ready ? 'READY' : '---';
      status.style.color = ready ? 'var(--neon-green)' : '';
    }
    const dot = document.querySelector('#lobbyScreen .conn-dot.red');
    if (dot && name) {
      dot.classList.remove('red');
      dot.style.background = 'var(--neon-green)';
    }
  }
  showJoinInput() {
    document.getElementById('joinRoomInput')?.classList.remove('hidden');
    document.getElementById('joinRoomConfirmBtn')?.classList.remove('hidden');
  }

  // ── Stats bar (menu) ──────────────────────────────────
  updateMyStats(stats) {
    if (!stats) return;
    const bar = document.getElementById('myStatsBar');
    if (bar) bar.classList.remove('hidden');

    this._setText('statWins',    stats.wins || 0);
    this._setText('statLosses',  stats.losses || 0);
    this._setText('statGames',   stats.totalGames || 0);
    const wr = stats.totalGames ? Math.round((stats.wins / stats.totalGames) * 100) : 0;
    this._setText('statWinRate', wr + '%');

    const rank = getRank(stats.wins || 0);
    const prog = getRankProgress(stats.wins || 0);
    this._setText('rankLabel', rank.name);
    this._setText('rankNext',  `→ ${rank.next}`);
    const fill = document.getElementById('tierFill');
    if (fill) fill.style.width = prog + '%';
  }

  // ── Leaderboard ───────────────────────────────────────
  renderLeaderboard(players, myUsername) {
    const cont = document.getElementById('leaderboardList');
    if (!cont) return;

    if (!players.length) {
      cont.innerHTML = '<div class="text-center text-gray-500 py-8 font-mono-game">No players yet</div>';
      return;
    }

    cont.innerHTML = '';
    const medals = ['🥇','🥈','🥉'];

    players.forEach((p, i) => {
      const wr = p.totalGames ? Math.round((p.wins / p.totalGames) * 100) : 0;
      const rank = getRank(p.wins || 0);
      const isMe = p.username === myUsername;

      const row = document.createElement('div');
      row.className = `lb-row${isMe ? ' me' : ''}`;
      row.innerHTML = `
        <div class="font-orbitron text-xs ${i < 3 ? '' : 'text-gray-500'}">
          ${i < 3 ? medals[i] : '#' + (i + 1)}
        </div>
        <div>
          <div class="font-mono-game text-sm ${isMe ? 'text-cyan-300' : ''}">
            ${p.username}${isMe ? ' ◀' : ''}
          </div>
          <div class="text-xs font-orbitron" style="color:${rank.color}">${rank.name}</div>
        </div>
        <div class="font-orbitron text-sm text-green-400">${p.wins || 0}</div>
        <div class="font-orbitron text-sm text-pink-400">${p.losses || 0}</div>
        <div class="font-mono-game text-xs text-gray-400">${p.totalGames || 0}</div>
        <div class="font-orbitron text-sm text-yellow-400">${wr}%</div>
      `;
      cont.appendChild(row);
    });
  }

  // ── Power-up UI ───────────────────────────────────────
  setPowerupActive(power, active) {
    const slot = document.querySelector(`.powerup-slot[data-power="${power}"]`);
    if (slot) slot.classList.toggle('active', active);
  }

  // ── Connection dot ────────────────────────────────────
  setConnected(ok) {
    const dot = document.getElementById('connDot');
    if (!dot) return;
    dot.className = 'conn-dot' + (ok ? '' : ' red');
  }

  // ── Helper ────────────────────────────────────────────
  _setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }
}
