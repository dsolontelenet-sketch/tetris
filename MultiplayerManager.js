// js/MultiplayerManager.js
// ─────────────────────────────────────────────────────────
// Firebase Firestore real-time multiplayer engine
// Handles: matchmaking, rooms, game sync, garbage attacks
// ─────────────────────────────────────────────────────────

import {
  getFirestore,
  collection, doc, addDoc, setDoc, updateDoc, deleteDoc,
  getDoc, getDocs, query, where, orderBy, limit,
  onSnapshot, serverTimestamp, arrayUnion,
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

export class MultiplayerManager {
  constructor(app) {
    this.db         = getFirestore(app);
    this.roomId     = null;
    this.playerId   = null; // 'player1' or 'player2'
    this.username   = null;
    this.opponent   = null;
    this.roomDoc    = null;
    this.unsubscribers = [];

    this.callbacks = {
      onOpponentJoined:  () => {},
      onOpponentState:   () => {},
      onGarbageReceived: () => {},
      onOpponentDead:    () => {},
      onMatchEnd:        () => {},
      onRoomClosed:      () => {},
      onOpponentLeft:    () => {},
    };
  }

  setUsername(name) { this.username = name; }

  // ── Quick match (auto-matchmaking) ───────────────────
  async quickMatch() {
    // look for open rooms
    const q = query(
      collection(this.db, 'rooms'),
      where('status', '==', 'waiting'),
      where('mode', '==', 'quick'),
      limit(5)
    );
    const snap = await getDocs(q);
    const available = snap.docs.filter(d => d.data().player1 !== this.username);

    if (available.length > 0) {
      // join existing room
      const roomDoc = available[0];
      return await this._joinRoom(roomDoc.id);
    } else {
      // create new room
      return await this._createRoom('quick');
    }
  }

  // ── Create private room ───────────────────────────────
  async createPrivateRoom() {
    return await this._createRoom('private');
  }

  async _createRoom(mode) {
    const roomData = {
      player1:   this.username,
      player2:   null,
      status:    'waiting',
      mode,
      createdAt: serverTimestamp(),
      state1:    null,
      state2:    null,
      garbage1:  0, // garbage pending for player1
      garbage2:  0, // garbage pending for player2
      dead1:     false,
      dead2:     false,
      winner:    null,
    };
    const ref = await addDoc(collection(this.db, 'rooms'), roomData);
    this.roomId   = ref.id;
    this.playerId = 'player1';
    this._listenRoom();
    return { roomId: this.roomId, playerId: 'player1' };
  }

  async _joinRoom(roomId) {
    const ref  = doc(this.db, 'rooms', roomId);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error('Room not found');
    const data = snap.data();
    if (data.status !== 'waiting') throw new Error('Room is full');

    await updateDoc(ref, {
      player2: this.username,
      status: 'playing',
    });

    this.roomId   = roomId;
    this.playerId = 'player2';
    this.opponent = data.player1;
    this._listenRoom();
    return { roomId, playerId: 'player2' };
  }

  // ── Join by room code ─────────────────────────────────
  async joinByCode(code) {
    const roomId = code.toUpperCase();
    try {
      return await this._joinRoom(roomId);
    } catch {
      // also try as document ID prefix
      const q = query(
        collection(this.db, 'rooms'),
        where('status', '==', 'waiting'),
        limit(20)
      );
      const snap = await getDocs(q);
      const match = snap.docs.find(d => d.id.startsWith(code) || d.id.slice(-6).toUpperCase() === code);
      if (!match) throw new Error('Room not found');
      return await this._joinRoom(match.id);
    }
  }

  // ── Real-time room listener ───────────────────────────
  _listenRoom() {
    const ref = doc(this.db, 'rooms', this.roomId);
    const unsub = onSnapshot(ref, snap => {
      if (!snap.exists()) {
        this.callbacks.onRoomClosed();
        return;
      }
      const data = snap.data();

      // opponent joined
      if (this.playerId === 'player1' && data.player2 && !this.opponent) {
        this.opponent = data.player2;
        this.callbacks.onOpponentJoined(data.player2);
      }

      // opponent state sync
      const oppState = this.playerId === 'player1' ? data.state2 : data.state1;
      if (oppState) this.callbacks.onOpponentState(oppState);

      // garbage
      const garbageField = this.playerId === 'player1' ? 'garbage1' : 'garbage2';
      const garbageAmt = data[garbageField] || 0;
      if (garbageAmt > 0) {
        this.callbacks.onGarbageReceived(garbageAmt);
        // clear it
        updateDoc(ref, { [garbageField]: 0 });
      }

      // opponent death
      const oppDead = this.playerId === 'player1' ? data.dead2 : data.dead1;
      if (oppDead) this.callbacks.onOpponentDead();

      // match over
      if (data.winner) {
        const iWon = data.winner === this.username;
        this.callbacks.onMatchEnd(iWon, data.winner);
      }

      // opponent left
      if (data.status === 'playing') {
        const oppField = this.playerId === 'player1' ? 'player2' : 'player1';
        if (!data[oppField] && data.status !== 'waiting') {
          this.callbacks.onOpponentLeft();
        }
      }
    });
    this.unsubscribers.push(unsub);
  }

  // ── Sync my game state ────────────────────────────────
  async syncState(state) {
    if (!this.roomId) return;
    const stateField = this.playerId === 'player1' ? 'state1' : 'state2';
    try {
      await updateDoc(doc(this.db, 'rooms', this.roomId), {
        [stateField]: state,
        lastUpdate:   serverTimestamp(),
      });
    } catch {}
  }

  // ── Send garbage ──────────────────────────────────────
  async sendGarbage(lines) {
    if (!this.roomId || lines <= 0) return;
    const garbageField = this.playerId === 'player1' ? 'garbage2' : 'garbage1';
    try {
      const ref  = doc(this.db, 'rooms', this.roomId);
      const snap = await getDoc(ref);
      const cur  = snap.data()?.[garbageField] || 0;
      await updateDoc(ref, { [garbageField]: cur + lines });
    } catch {}
  }

  // ── Signal death ──────────────────────────────────────
  async signalDeath() {
    if (!this.roomId) return;
    const deadField = this.playerId === 'player1' ? 'dead1' : 'dead2';
    try {
      await updateDoc(doc(this.db, 'rooms', this.roomId), {
        [deadField]: true,
      });
    } catch {}
  }

  // ── Signal winner ─────────────────────────────────────
  async signalWinner(winnerName) {
    if (!this.roomId) return;
    try {
      await updateDoc(doc(this.db, 'rooms', this.roomId), {
        winner: winnerName,
        status: 'finished',
        endedAt: serverTimestamp(),
      });
    } catch {}
  }

  // ── Cleanup ───────────────────────────────────────────
  async cleanup() {
    this.unsubscribers.forEach(fn => fn());
    this.unsubscribers = [];

    if (!this.roomId) return;
    try {
      const ref  = doc(this.db, 'rooms', this.roomId);
      const snap = await getDoc(ref);
      if (!snap.exists()) return;
      const data = snap.data();
      // if room not finished, mark it
      if (data.status === 'playing' || data.status === 'waiting') {
        await updateDoc(ref, { status: 'closed' });
      }
    } catch {}

    this.roomId   = null;
    this.playerId = null;
    this.opponent = null;
  }

  // ── Get room short code ───────────────────────────────
  getRoomCode() {
    if (!this.roomId) return '';
    return this.roomId.slice(-6).toUpperCase();
  }
}
