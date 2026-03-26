// js/main.js
// ─────────────────────────────────────────────────────────
// Main controller: bootstraps all systems, game loop,
// input handling, multiplayer orchestration
// ─────────────────────────────────────────────────────────

import { GameEngine, COLS, ROWS, BLOCK, PIECES } from './GameEngine.js';
import { MultiplayerManager } from './MultiplayerManager.js';
import { LeaderboardService, getRank, getRankProgress } from './LeaderboardService.js';
import { UIController } from './UIController.js';
import { AudioEngine } from './AudioEngine.js';

// ─────────────────────────────────────────────────────────
// Wait for Firebase to init
// ─────────────────────────────────────────────────────────
async function waitForFirebase() {
  return new Promise(resolve => {
    const check = () => window._fbApp ? resolve(window._fbApp) : setTimeout(check, 50);
    check();
  });
}

// ─────────────────────────────────────────────────────────
// App
// ─────────────────────────────────────────────────────────
class TetrisBattle {
  constructor() {
    this.ui      = new UIController();
    this.audio   = new AudioEngine();
    this.mp      = null;
    this.lb      = null;
    this.engine  = null;  // my engine
    this.oppEng  = null;  // opponent mirror engine

    this.username   = '';
    this.gameMode   = 'solo'; // solo | quick | private
    this.isPlaying  = false;
    this.isPaused   = false;
    this.gameStartTime = 0;
    this.timerInterval = null;

    // Input state
    this.keys       = {};
    this.dasTimer   = null;
    this.arrTimer   = null;
    this.das        = 150; // ms
    this.arr        = 30;  // ms

    // Settings
    this.settings   = {
      sfx:    true,
      music:  true,
      ghost:  true,
      volume: 0.7,
    };

    // Sync
    this.syncInterval = null;
    this.lbUnsub      = null;

    // Round
    this.round = 1;

    // Powerup cooldowns
    this.powers = { freeze: 0, speed: 0, clear: 0 };
    this.POWER_COOLDOWN = 30000; // 30s

    this._raf = null;
    this._lastTime = 0;
  }

  // ─────────────────────────────────────────────────────
  async init() {
    const app = await waitForFirebase();

    this.mp = new MultiplayerManager(app);
    this.lb = new LeaderboardService(app);

    this._bindUI();
    this._bindKeys();
    this._loadSettings();

    // Restore saved username
    const saved = localStorage.getItem('tetris_username');
    if (saved) {
      document.getElementById('usernameInput').value = saved;
      this._setUsername(saved);
    }

    this.ui.showScreen('menu');
  }

  // ─────────────────────────────────────────────────────
  // UI Bindings
  // ─────────────────────────────────────────────────────
  _bindUI() {
    // Username
    document.getElementById('setUsernameBtn')?.addEventListener('click', () => {
      const val = document.getElementById('usernameInput')?.value.trim();
      if (val) this._setUsername(val);
    });
    document.getElementById('usernameInput')?.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        const val = e.target.value.trim();
        if (val) this._setUsername(val);
      }
    });

    // Mode buttons
    document.getElementById('soloBtn')?.addEventListener('click', () => this._startSolo());
    document.getElementById('quickMatchBtn')?.addEventListener('click', () => this._startQuickMatch());
    document.getElementById('createRoomBtn')?.addEventListener('click', () => this._createRoom());
    document.getElementById('joinRoomBtn')?.addEventListener('click', () => this._showJoinRoom());

    // Leaderboard
    document.getElementById('leaderboardBtn')?.addEventListener('click', () => {
      this._loadLeaderboard();
      this.ui.openModal('leaderboard');
    });
    document.getElementById('closeLbBtn')?.addEventListener('click', () => this.ui.closeModal('leaderboard'));

    // Settings
    document.getElementById('settingsBtn')?.addEventListener('click', () => this.ui.openModal('settings'));
    document.getElementById('closeSettingsBtn')?.addEventListener('click', () => this.ui.closeModal('settings'));

    // Settings controls
    document.getElementById('sfxToggle')?.addEventListener('change', e => {
      this.settings.sfx = e.target.checked;
      this.audio.setSfxEnabled(e.target.checked);
      this._saveSettings();
    });
    document.getElementById('musicToggle')?.addEventListener('change', e => {
      this.settings.music = e.target.checked;
      this.audio.setMusicEnabled(e.target.checked);
      this._saveSettings();
    });
    document.getElementById('ghostToggle')?.addEventListener('change', e => {
      this.settings.ghost = e.target.checked;
      if (this.engine) this.engine.opts.showGhost = e.target.checked;
    });
    document.getElementById('volumeSlider')?.addEventListener('input', e => {
      const v = e.target.value / 100;
      this.settings.volume = v;
      this.audio.setVolume(v);
    });
    document.getElementById('dasSlider')?.addEventListener('input', e => {
      this.das = parseInt(e.target.value);
      document.getElementById('dasVal').textContent = this.das;
    });
    document.getElementById('arrSlider')?.addEventListener('input', e => {
      this.arr = parseInt(e.target.value);
      document.getElementById('arrVal').textContent = this.arr;
    });

    // Game controls
    document.getElementById('pauseBtn')?.addEventListener('click', () => this._togglePause());
    document.getElementById('surrenderBtn')?.addEventListener('click', () => this._surrender());
    document.getElementById('resumeBtn')?.addEventListener('click', () => this._togglePause());
    document.getElementById('menuFromGameBtn')?.addEventListener('click', () => this._returnToMenu());

    // Lobby
    document.getElementById('cancelLobbyBtn')?.addEventListener('click', () => this._cancelLobby());
    document.getElementById('joinRoomConfirmBtn')?.addEventListener('click', () => this._joinRoomByCode());

    // Game over
    document.getElementById('playAgainBtn')?.addEventListener('click', () => {
      this.ui.closeModal('gameOver');
      if (this.gameMode === 'solo') this._startSolo();
      else this._startQuickMatch();
    });
    document.getElementById('menuFromGoBtn')?.addEventListener('click', () => {
      this.ui.closeModal('gameOver');
      this._returnToMenu();
    });

    // Power-ups
    document.querySelectorAll('.powerup-slot').forEach(slot => {
      slot.addEventListener('click', () => this._usePower(slot.dataset.power));
    });

    // Leaderboard sort buttons
    window.lbSort = (field) => this._loadLeaderboard(field);

    // Mobile controls
    window.mobileControl = (action) => this._handleAction(action);
  }

  // ─────────────────────────────────────────────────────
  // Keyboard input
  // ─────────────────────────────────────────────────────
  _bindKeys() {
    document.addEventListener('keydown', e => {
      if (e.repeat) return;
      this.keys[e.code] = true;

      if (!this.isPlaying || this.isPaused) {
        if (e.code === 'Escape') this._togglePause();
        return;
      }

      switch (e.code) {
        case 'ArrowLeft':  case 'KeyA': this._startDAS('left');  break;
        case 'ArrowRight': case 'KeyD': this._startDAS('right'); break;
        case 'ArrowDown':  case 'KeyS': this._startSoftDrop();   break;
        case 'ArrowUp':    case 'KeyW': this._rotate(1);          break;
        case 'KeyZ':                    this._rotate(-1);          break;
        case 'Space':
          e.preventDefault();
          this._hardDrop();
          break;
        case 'KeyC': case 'ShiftLeft': case 'ShiftRight':
          this._hold();
          break;
        case 'Escape': case 'KeyP':
          this._togglePause();
          break;
        case 'KeyF': this._usePower('freeze'); break;
        case 'KeyV': this._usePower('speed');  break;
        case 'KeyX': this._usePower('clear');  break;
      }
    });

    document.addEventListener('keyup', e => {
      this.keys[e.code] = false;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA' ||
          e.code === 'ArrowRight'|| e.code === 'KeyD') {
        this._stopDAS();
      }
      if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        this._stopSoftDrop();
      }
    });
  }

  _handleAction(action) {
    if (!this.isPlaying || this.isPaused) return;
    switch (action) {
      case 'left':   this.engine?.moveLeft();  break;
      case 'right':  this.engine?.moveRight(); break;
      case 'rotate': this._rotate(1);           break;
      case 'down':   this.engine?.softDrop();  break;
      case 'drop':   this._hardDrop();          break;
      case 'hold':   this._hold();              break;
    }
  }

  // DAS (Delayed Auto-Shift)
  _startDAS(dir) {
    this._stopDAS();
    const move = () => {
      if (!this.engine || this.isPaused) return;
      if (dir === 'left')  { this.engine.moveLeft();  this.audio.playMove(); }
      if (dir === 'right') { this.engine.moveRight(); this.audio.playMove(); }
    };
    move();
    this.dasTimer = setTimeout(() => {
      this.arrTimer = setInterval(move, this.arr);
    }, this.das);
  }
  _stopDAS() {
    clearTimeout(this.dasTimer);
    clearInterval(this.arrTimer);
  }

  // Soft drop
  _softDropInterval = null;
  _startSoftDrop() {
    this._stopSoftDrop();
    const drop = () => this.engine?.softDrop();
    drop();
    this._softDropInterval = setInterval(drop, 50);
  }
  _stopSoftDrop() { clearInterval(this._softDropInterval); }

  _rotate(dir)  {
    this.engine?.rotate(dir);
    this.audio.playRotate();
  }
  _hardDrop()  {
    this.engine?.hardDrop();
    this.audio.playHardDrop();
  }
  _hold()      {
    this.engine?.holdPiece();
    this.audio.playHold();
    this._renderPreviews();
  }

  // ─────────────────────────────────────────────────────
  // Username
  // ─────────────────────────────────────────────────────
  async _setUsername(name) {
    this.username = name;
    localStorage.setItem('tetris_username', name);
    this.mp.setUsername(name);
    this.lb.setUsername(name);

    const status = document.getElementById('usernameStatus');
    if (status) {
      status.textContent = `✓ Welcome, ${name}`;
      status.classList.remove('hidden');
    }

    try {
      const stats = await this.lb.getOrCreatePlayer();
      this.ui.updateMyStats(stats);
      this.ui.setPlayerName(name);
    } catch (e) {
      this.ui.toast('Could not connect to server', 2000, 'error');
    }
  }

  // ─────────────────────────────────────────────────────
  // Game modes
  // ─────────────────────────────────────────────────────
  _requireUsername() {
    if (!this.username) {
      this.ui.toast('Please set your callsign first!', 3000, 'error');
      document.getElementById('usernameInput')?.focus();
      return false;
    }
    return true;
  }

  async _startSolo() {
    if (!this._requireUsername()) return;
    this.gameMode = 'solo';
    this.ui.setGameMode('SOLO PRACTICE');
    this.ui.setOpponentName('---');
    document.getElementById('opponentSection').style.opacity = '0.3';
    this._launchGame(false);
  }

  async _startQuickMatch() {
    if (!this._requireUsername()) return;
    this.gameMode = 'quick';
    this.ui.showScreen('lobby');
    this.ui.setLobbyTitle('SEARCHING...');
    this.ui.setLobbyStatus('Finding an opponent');
    this.ui.setLobbyP1(this.username);
    this.ui.setLobbyP2('Waiting...');

    try {
      const { roomId, playerId } = await this.mp.quickMatch();
      this._setupMultiplayer(roomId, playerId);

      if (playerId === 'player2') {
        // we joined, game starts now
        this.ui.setLobbyStatus('Opponent found! Starting...');
        this.ui.setLobbyP2(this.mp.opponent, true);
        setTimeout(() => this._launchGame(true), 1500);
      } else {
        // we're host, waiting
        this.ui.setLobbyStatus(`Room: ${this.mp.getRoomCode()} — waiting for opponent`);
      }
    } catch (e) {
      this.ui.toast('Matchmaking failed: ' + e.message, 3000, 'error');
      this.ui.showScreen('menu');
    }
  }

  async _createRoom() {
    if (!this._requireUsername()) return;
    this.gameMode = 'private';
    this.ui.showScreen('lobby');
    this.ui.setLobbyTitle('ROOM CREATED');
    this.ui.setLobbyP1(this.username);
    this.ui.setLobbyP2('Waiting...');

    try {
      const { roomId, playerId } = await this.mp.createPrivateRoom();
      const code = this.mp.getRoomCode();
      this.ui.showRoomCode(code);
      this.ui.setLobbyStatus('Share the room code with your friend');
      this._setupMultiplayer(roomId, playerId);
    } catch (e) {
      this.ui.toast('Could not create room', 3000, 'error');
      this.ui.showScreen('menu');
    }
  }

  _showJoinRoom() {
    if (!this._requireUsername()) return;
    this.gameMode = 'private';
    this.ui.showScreen('lobby');
    this.ui.setLobbyTitle('JOIN ROOM');
    this.ui.setLobbyStatus('Enter the room code');
    this.ui.showJoinInput();
    this.ui.setLobbyP1(this.username);
  }

  async _joinRoomByCode() {
    const code = document.getElementById('roomCodeInput')?.value.trim().toUpperCase();
    if (!code || code.length < 4) {
      this.ui.toast('Enter a valid room code', 2000, 'error');
      return;
    }
    try {
      const { roomId, playerId } = await this.mp.joinByCode(code);
      this._setupMultiplayer(roomId, playerId);
      this.ui.setLobbyP2(this.mp.opponent, true);
      this.ui.setLobbyStatus('Joined! Starting...');
      setTimeout(() => this._launchGame(true), 1500);
    } catch (e) {
      this.ui.toast('Room not found: ' + e.message, 3000, 'error');
    }
  }

  // ─────────────────────────────────────────────────────
  // Multiplayer setup
  // ─────────────────────────────────────────────────────
  _setupMultiplayer(roomId, playerId) {
    this.mp.callbacks.onOpponentJoined = (name) => {
      this.ui.setLobbyP2(name, true);
      this.ui.setLobbyStatus('Opponent found! Starting...');
      this.ui.toast(`${name} joined!`, 2000, 'success');
      setTimeout(() => this._launchGame(true), 1500);
    };

    this.mp.callbacks.onOpponentState = (state) => {
      if (this.oppEng) {
        this.oppEng.applyOpponentState(state);
        this.oppEng.render(true);
        this.ui.updateOpponentScore(state.score || 0);
        this.ui.updateOpponentLines(state.lines || 0);
      }
    };

    this.mp.callbacks.onGarbageReceived = (lines) => {
      if (!this.engine) return;
      this.engine.receiveGarbage(lines);
      this.ui.showGarbageIndicator(lines);
      this.ui.shakeboard();
      this.audio.playGarbage();
      this.ui.updateAttacks(this.engine.attacksSent, this.engine.attacksRecv);
    };

    this.mp.callbacks.onOpponentDead = async () => {
      // I won!
      this.audio.playWin();
      await this._endGame(true);
    };

    this.mp.callbacks.onMatchEnd = async (iWon, winner) => {
      if (!this.isPlaying) return;
      this.isPlaying = false;
      await this._endGame(iWon);
    };

    this.mp.callbacks.onOpponentLeft = () => {
      this.ui.toast('Opponent disconnected — you win!', 3000, 'success');
      this._endGame(true);
    };

    this.mp.callbacks.onRoomClosed = () => {
      if (this.isPlaying) {
        this.ui.toast('Room closed', 2000);
        this._returnToMenu();
      }
    };
  }

  // ─────────────────────────────────────────────────────
  // Launch game
  // ─────────────────────────────────────────────────────
  async _launchGame(isMulti) {
    this.ui.showScreen('game');
    this.ui.setGameMode(isMulti ? '1v1 BATTLE' : 'SOLO PRACTICE');
    this.ui.setPlayerName(this.username);
    this.ui.setConnected(isMulti);
    this.ui.hideOverlay();
    this.ui.closeModal('gameOver');

    // Reset powers
    this.powers = { freeze: 0, speed: 0, clear: 0 };
    document.querySelectorAll('.powerup-slot').forEach(s => s.classList.remove('active'));

    // Init engines
    const mainCanvas = document.getElementById('mainCanvas');
    this.engine = new GameEngine(mainCanvas, { showGhost: this.settings.ghost });

    if (isMulti) {
      const oppCanvas = document.getElementById('opponentCanvas');
      oppCanvas.width  = COLS * 12;
      oppCanvas.height = ROWS * 12;
      this.oppEng = new GameEngine(oppCanvas, { showGhost: false });
      document.getElementById('opponentSection').style.opacity = '1';

      const oppName = this.mp.opponent || 'Opponent';
      this.ui.setOpponentName(oppName);
    }

    // Callbacks
    this.engine.callbacks.onScore = (score, cleared, combo) => {
      this.ui.updateScore(score);
      const lines = this.engine.lines;
      const level = this.engine.level;
      const pct   = (lines % 10) * 10;
      this.ui.updateLevel(level, pct);
      this.ui.updateLines(lines);
      this.ui.updateCombo(combo);

      if (cleared > 0) {
        this.audio.playLineClear(cleared);
        if (combo > 1) this.audio.playCombo(combo);

        // Score popups
        const labels = ['', 'SINGLE', 'DOUBLE', 'TRIPLE', 'TETRIS!'];
        const label  = cleared === 4 ? '🔥 TETRIS!' : labels[cleared];
        this.ui.spawnScorePopup(label);
        if (this.engine.btbActive && cleared === 4) {
          setTimeout(() => this.ui.spawnScorePopup('B2B +BONUS', 60, 50), 200);
        }
      }
    };

    this.engine.callbacks.onLineClear = (cleared) => {
      if (isMulti && cleared > 0) {
        const garbage = Math.max(0, cleared - 1 + (cleared === 4 ? 1 : 0));
        if (garbage > 0) {
          this.mp.sendGarbage(garbage);
          this.audio.playSendGarbage();
          this.ui.updateAttacks(this.engine.attacksSent, this.engine.attacksRecv);
        }
      }
    };

    this.engine.callbacks.onGarbage = (lines) => {
      if (!isMulti) return;
      this.mp.sendGarbage(lines);
      this.audio.playSendGarbage();
    };

    this.engine.callbacks.onLock = () => {
      this.audio.playLock();
      this._renderPreviews();
    };

    this.engine.callbacks.onDeath = async () => {
      if (!this.isPlaying) return;
      this.isPlaying = false;
      this.audio.playLose();
      if (isMulti) {
        await this.mp.signalDeath();
        await this.mp.signalWinner(this.mp.opponent);
      }
      await this._endGame(false);
    };

    // Countdown then start
    await this.ui.showCountdown(3);

    this.isPlaying  = true;
    this.isPaused   = false;
    this._lastTime  = performance.now();
    this.gameStartTime = Date.now();

    this._startTimer();
    this._startSyncLoop(isMulti);
    this._startGameLoop();

    this.audio.startMusic();
    this._renderPreviews();
  }

  // ─────────────────────────────────────────────────────
  // Game loop
  // ─────────────────────────────────────────────────────
  _startGameLoop() {
    const loop = (ts) => {
      if (!this.isPlaying) return;
      const dt = ts - this._lastTime;
      this._lastTime = ts;

      if (!this.isPaused && this.engine) {
        this.engine.update(dt);
        this.engine.render();
      }

      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  }

  _stopGameLoop() {
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
  }

  // ─────────────────────────────────────────────────────
  // Sync loop (multiplayer)
  // ─────────────────────────────────────────────────────
  _startSyncLoop(isMulti) {
    if (!isMulti) return;
    this.syncInterval = setInterval(async () => {
      if (!this.isPlaying || !this.engine) return;
      const state = this.engine.serialize();
      await this.mp.syncState(state);
    }, 100); // 10 Hz sync
  }

  _stopSyncLoop() {
    clearInterval(this.syncInterval);
    this.syncInterval = null;
  }

  // ─────────────────────────────────────────────────────
  // Timer
  // ─────────────────────────────────────────────────────
  _startTimer() {
    let elapsed = 0;
    this.timerInterval = setInterval(() => {
      if (!this.isPaused) {
        elapsed++;
        this.ui.updateTimer(elapsed);
      }
    }, 1000);
  }
  _stopTimer() {
    clearInterval(this.timerInterval);
    this.timerInterval = null;
  }

  // ─────────────────────────────────────────────────────
  // Preview rendering
  // ─────────────────────────────────────────────────────
  _renderPreviews() {
    if (!this.engine) return;
    const next = this.engine.peekNext();
    const hold = this.engine.held;
    this.engine.renderPreview(document.getElementById('nextCanvas'), next);
    this.engine.renderPreview(document.getElementById('holdCanvas'), hold);
  }

  // ─────────────────────────────────────────────────────
  // Pause
  // ─────────────────────────────────────────────────────
  _togglePause() {
    if (!this.isPlaying) return;
    this.isPaused = !this.isPaused;
    if (this.engine) this.engine.paused = this.isPaused;

    if (this.isPaused) {
      this.ui.showOverlay('PAUSED', 'Press ESC or P to resume');
      this.audio.stopMusic();
    } else {
      this.ui.hideOverlay();
      if (this.settings.music) this.audio.startMusic();
    }
  }

  // ─────────────────────────────────────────────────────
  // Surrender
  // ─────────────────────────────────────────────────────
  async _surrender() {
    if (!this.isPlaying) return;
    if (!confirm('Surrender this match?')) return;
    this.isPlaying = false;
    if (this.gameMode !== 'solo') {
      await this.mp.signalDeath();
      await this.mp.signalWinner(this.mp.opponent);
    }
    await this._endGame(false);
  }

  // ─────────────────────────────────────────────────────
  // End game
  // ─────────────────────────────────────────────────────
  async _endGame(won) {
    this.isPlaying = false;
    this._stopGameLoop();
    this._stopTimer();
    this._stopSyncLoop();
    this.audio.stopMusic();

    const score = this.engine?.score || 0;
    const lines = this.engine?.lines || 0;
    const level = this.engine?.level || 1;
    const duration = Math.floor((Date.now() - this.gameStartTime) / 1000);

    // Record to leaderboard
    try {
      if (this.gameMode !== 'solo') {
        await this.lb.recordResult(won, score);
        await this.lb.logMatch(this.mp.opponent, won ? this.username : this.mp.opponent, duration);
      }
      const stats = await this.lb.getMyStats();
      this.ui.updateMyStats(stats);
    } catch {}

    // Show game over modal
    this.ui.showGameOver({ won, score, lines, level, isBattle: this.gameMode !== 'solo' });

    // Cleanup
    if (this.gameMode !== 'solo') await this.mp.cleanup();
  }

  // ─────────────────────────────────────────────────────
  // Lobby cancel
  // ─────────────────────────────────────────────────────
  async _cancelLobby() {
    await this.mp.cleanup();
    this.ui.showScreen('menu');
  }

  // ─────────────────────────────────────────────────────
  // Return to menu
  // ─────────────────────────────────────────────────────
  async _returnToMenu() {
    this.isPlaying = false;
    this._stopGameLoop();
    this._stopTimer();
    this._stopSyncLoop();
    this.audio.stopMusic();
    this.ui.hideOverlay();

    if (this.gameMode !== 'solo') await this.mp.cleanup();

    this.ui.showScreen('menu');
  }

  // ─────────────────────────────────────────────────────
  // Leaderboard
  // ─────────────────────────────────────────────────────
  async _loadLeaderboard(field = 'wins') {
    if (this.lbUnsub) this.lbUnsub();
    this.lbUnsub = this.lb.listenLeaderboard(field, (players) => {
      this.ui.renderLeaderboard(players, this.username);
    });
  }

  // ─────────────────────────────────────────────────────
  // Power-ups
  // ─────────────────────────────────────────────────────
  _usePower(power) {
    if (!this.isPlaying || this.isPaused) return;
    if (this.gameMode === 'solo') return;

    const now = Date.now();
    if (this.powers[power] > now) {
      const rem = Math.ceil((this.powers[power] - now) / 1000);
      this.ui.toast(`${power} on cooldown: ${rem}s`, 1500);
      return;
    }

    this.powers[power] = now + this.POWER_COOLDOWN;
    this.audio.playPowerup();

    switch (power) {
      case 'freeze':
        // Signal freeze via room doc
        this.mp.syncState({ ...this.engine.serialize(), freeze: true });
        this.ui.toast('❄️ FREEZE sent!', 2000, 'success');
        setTimeout(() => this.mp.syncState({ ...this.engine.serialize(), freeze: false }), 3000);
        break;

      case 'speed':
        // Temp speed boost for self
        const origInterval = this.engine.dropInterval.bind(this.engine);
        this.engine.dropInterval = () => Math.max(50, origInterval() * 0.5);
        this.ui.toast('⚡ SPEED BOOST!', 2000, 'success');
        setTimeout(() => { if (this.engine) this.engine.dropInterval = origInterval; }, 5000);
        break;

      case 'clear':
        // Clear bottom row
        if (this.engine) {
          this.engine.board.pop();
          this.engine.board.unshift(new Array(10).fill(null));
          this.ui.toast('💥 ROW CLEARED!', 2000, 'success');
        }
        break;
    }

    // Update cooldown UI
    const slot = document.querySelector(`.powerup-slot[data-power="${power}"]`);
    if (slot) {
      slot.style.opacity = '0.3';
      setTimeout(() => { slot.style.opacity = '1'; }, this.POWER_COOLDOWN);
    }
  }

  // ─────────────────────────────────────────────────────
  // Settings persistence
  // ─────────────────────────────────────────────────────
  _saveSettings() {
    localStorage.setItem('tetris_settings', JSON.stringify(this.settings));
  }

  _loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem('tetris_settings') || '{}');
      Object.assign(this.settings, s);
      if (document.getElementById('sfxToggle'))   document.getElementById('sfxToggle').checked   = this.settings.sfx;
      if (document.getElementById('musicToggle')) document.getElementById('musicToggle').checked = this.settings.music;
      if (document.getElementById('ghostToggle')) document.getElementById('ghostToggle').checked = this.settings.ghost;
      if (document.getElementById('volumeSlider')) document.getElementById('volumeSlider').value = (this.settings.volume || 0.7) * 100;
      this.audio.setSfxEnabled(this.settings.sfx);
      this.audio.setVolume(this.settings.volume || 0.7);
    } catch {}
  }
}

// ─────────────────────────────────────────────────────────
// Bootstrap
// ─────────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', async () => {
  const app = new TetrisBattle();
  await app.init();
});
