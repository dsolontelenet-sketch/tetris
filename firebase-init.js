// js/firebase-init.js
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyC87bd9NJkAo8HxtBHVbAwcaO3J8GBVg58",
  authDomain: "tetris-3da0a.firebaseapp.com",
  projectId: "tetris-3da0a",
  storageBucket: "tetris-3da0a.firebasestorage.app",
  messagingSenderId: "813235069592",
  appId: "1:813235069592:web:491a51ab4f543b6ff0e6ed",
  measurementId: "G-1EHPECHSXS"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

// expose globally for other modules
window._fbApp = app;
window._fbDb = db;

export { app, db };
