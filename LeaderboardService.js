// js/LeaderboardService.js
// ─────────────────────────────────────────────────────────
// Player stats, leaderboard, and match history via Firestore
// ─────────────────────────────────────────────────────────

import {
  getFirestore,
  collection, doc, getDoc, getDocs, setDoc, updateDoc, addDoc,
  query, orderBy, limit, onSnapshot, serverTimestamp, increment,
  where,
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

export const RANK_TIERS = [
  { name: 'BRONZE',   min: 0,   color: '#cd7f32', next: 'SILVER',   nextMin: 5  },
  { name: 'SILVER',   min: 5,   color: '#aaaaaa', next: 'GOLD',     nextMin: 15 },
  { name: 'GOLD',     min: 15,  color: '#ffd700', next: 'PLATINUM', nextMin: 30 },
  { name: 'PLATINUM', min: 30,  color: '#00f5ff', next: 'DIAMOND',  nextMin: 60 },
  { name: 'DIAMOND',  min: 60,  color: '#b9f2ff', next: '---',      nextMin: 999 },
];

export function getRank(wins) {
  for (let i = RANK_TIERS.length - 1; i >= 0; i--) {
    if (wins >= RANK_TIERS[i].min) return RANK_TIERS[i];
  }
  return RANK_TIERS[0];
}

export function getRankProgress(wins) {
  const rank = getRank(wins);
  const idx  = RANK_TIERS.indexOf(rank);
  if (idx === RANK_TIERS.length - 1) return 100;
  const next = RANK_TIERS[idx + 1];
  return Math.min(100, Math.floor(((wins - rank.min) / (next.min - rank.min)) * 100));
}

export class LeaderboardService {
  constructor(app) {
    this.db         = getFirestore(app);
    this.playerDoc  = null;
    this.username   = null;
    this.unsubscribers = [];
  }

  setUsername(name) {
    this.username  = name;
    this.playerDoc = doc(this.db, 'players', name);
  }

  // ── Get or create player ──────────────────────────────
  async getOrCreatePlayer() {
    if (!this.username) return null;
    const snap = await getDoc(this.playerDoc);
    if (snap.exists()) return snap.data();

    const data = {
      username:   this.username,
      wins:       0,
      losses:     0,
      totalGames: 0,
      highScore:  0,
      createdAt:  serverTimestamp(),
    };
    await setDoc(this.playerDoc, data);
    return data;
  }

  // ── Record match result ───────────────────────────────
  async recordResult(won, score = 0) {
    if (!this.username) return;
    try {
      await updateDoc(this.playerDoc, {
        wins:       won ? increment(1) : increment(0),
        losses:     won ? increment(0) : increment(1),
        totalGames: increment(1),
        highScore:  score > 0 ? Math.max(score) : increment(0),
      });

      // For highScore, we need to check current value first
      const snap = await getDoc(this.playerDoc);
      const cur  = snap.data()?.highScore || 0;
      if (score > cur) {
        await updateDoc(this.playerDoc, { highScore: score });
      }
    } catch (e) {
      console.warn('LeaderboardService.recordResult:', e);
    }
  }

  // ── Log match to matches collection ──────────────────
  async logMatch(opponent, winner, duration = 0) {
    try {
      await addDoc(collection(this.db, 'matches'), {
        player1:   this.username,
        player2:   opponent || '---',
        winner,
        duration,
        timestamp: serverTimestamp(),
      });
    } catch {}
  }

  // ── Fetch top players ─────────────────────────────────
  async fetchTop(sortField = 'wins', count = 10) {
    try {
      const q = query(
        collection(this.db, 'players'),
        orderBy(sortField, 'desc'),
        limit(count)
      );
      const snap = await getDocs(q);
      return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (e) {
      console.warn('fetchTop error:', e);
      return [];
    }
  }

  // ── Real-time leaderboard listener ────────────────────
  listenLeaderboard(sortField = 'wins', onUpdate) {
    const q = query(
      collection(this.db, 'players'),
      orderBy(sortField, 'desc'),
      limit(10)
    );
    const unsub = onSnapshot(q, snap => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      onUpdate(data);
    });
    this.unsubscribers.push(unsub);
    return unsub;
  }

  // ── Get my stats ──────────────────────────────────────
  async getMyStats() {
    if (!this.username) return null;
    try {
      const snap = await getDoc(this.playerDoc);
      return snap.exists() ? snap.data() : null;
    } catch { return null; }
  }

  cleanup() {
    this.unsubscribers.forEach(fn => fn());
    this.unsubscribers = [];
  }
}
