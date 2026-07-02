// src/js/firebase.js
// ─────────────────────────────────────────────────────────────
// Inizializzazione Firebase + metodi CRUD per l'app
// Sostituisci i valori di firebaseConfig con quelli del tuo progetto
// ─────────────────────────────────────────────────────────────

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import {
  getFirestore,
  collection,
  doc,
  getDocs,
  getDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";

// ── CONFIG ─────────────────────────────────────────────────────
// 🔴 SOSTITUISCI con i tuoi dati da Firebase Console → Impostazioni progetto
const firebaseConfig = {
  apiKey: "AIzaSyBChARTc0VVqIW6lv2yAowFcL66tEFSgqY",
  authDomain: "villa-jadranka-app.firebaseapp.com",
  projectId: "villa-jadranka-app",
  storageBucket: "villa-jadranka-app.firebasestorage.app",
  messagingSenderId: "251960392947",
  appId: "1:251960392947:web:cf4e757b222460bebd0b86",
  measurementId: "G-CEZ6LQ5801"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

// ── AUTH ───────────────────────────────────────────────────────

export async function login(email, password) {
  return signInWithEmailAndPassword(auth, email, password);
}

export async function logout() {
  return signOut(auth);
}

/**
 * Ascolta i cambi di stato autenticazione.
 * Restituisce il ruolo dell'utente dal documento Firestore /users/{uid}
 * @param {Function} callback - (user, role) => void
 */
export function onAuthChange(callback) {
  onAuthStateChanged(auth, async (user) => {
    if (!user) return callback(null, null);
    const snap = await getDoc(doc(db, "users", user.uid));
    const role = snap.exists() ? snap.data().role : "readonly";
    callback(user, role);
  });
}

// ── APARTMENTS ─────────────────────────────────────────────────

/** Ascolta in real-time tutti gli appartamenti */
export function listenApartments(callback) {
  return onSnapshot(collection(db, "apartments"), (snap) => {
    const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    callback(data);
  });
}

/**
 * Aggiorna lo stato di un appartamento
 * @param {string} apartmentId
 * @param {string} status - 'free' | 'arriving' | 'occupied' | 'cleaning'
 */
export async function updateApartmentStatus(apartmentId, status) {
  return updateDoc(doc(db, "apartments", apartmentId), {
    status,
    updatedAt: serverTimestamp(),
  });
}

// ── BOOKINGS ───────────────────────────────────────────────────

/** Ascolta in real-time le prenotazioni di un appartamento */
export function listenBookings(apartmentId, callback) {
  const q = query(
    collection(db, "bookings"),
    where("apartmentId", "==", apartmentId),
    orderBy("checkIn", "asc")
  );
  return onSnapshot(q, (snap) => {
    const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    callback(data);
  });
}

/** Recupera tutte le prenotazioni (per la dashboard) */
export function listenAllBookings(callback) {
  const q = query(collection(db, "bookings"), orderBy("checkIn", "asc"));
  return onSnapshot(q, (snap) => {
    const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    callback(data);
  });
}

/**
 * Aggiunge una nuova prenotazione
 * @param {Object} booking - { apartmentId, guestName, nationality, checkIn, checkOut, notes, cleaningDone, linenChanged }
 */
export async function addBooking(booking) {
  return addDoc(collection(db, "bookings"), {
    ...booking,
    cleaningDone: false,
    linenChanged: false,
    createdAt: serverTimestamp(),
  });
}

/** Aggiorna una prenotazione esistente */
export async function updateBooking(bookingId, data) {
  return updateDoc(doc(db, "bookings", bookingId), {
    ...data,
    updatedAt: serverTimestamp(),
  });
}

/** Elimina una prenotazione */
export async function deleteBooking(bookingId) {
  return deleteDoc(doc(db, "bookings", bookingId));
}

// ── HOUSE RULES ────────────────────────────────────────────────

/** Recupera i regolamenti di un appartamento (it + en) */
export async function getHouseRules(apartmentId) {
  const snap = await getDoc(doc(db, "houseRules", apartmentId));
  return snap.exists() ? snap.data() : null;
}

/** Salva/aggiorna i regolamenti */
export async function saveHouseRules(apartmentId, rules) {
  // rules = { it: { wifi, checkin, checkout, waste, emergency, ... }, en: { ... } }
  return updateDoc(doc(db, "houseRules", apartmentId), {
    ...rules,
    updatedAt: serverTimestamp(),
  });
}

// ── SEED DATA (esegui una volta dalla console per popolare il DB) ──────────────
// Incolla nella console del browser dopo aver fatto login come editor:
//
// import { seedDatabase } from './src/js/firebase.js';
// seedDatabase();
//
export async function seedDatabase() {
  const apartments = [
    { name: "Appartamento 1 – Centro", status: "free", color: "#6366f1" },
    { name: "Appartamento 2 – Mare", status: "occupied", color: "#0ea5e9" },
    { name: "Appartamento 3 – Colline", status: "cleaning", color: "#10b981" },
  ];
  for (const apt of apartments) {
    await addDoc(collection(db, "apartments"), {
      ...apt,
      createdAt: serverTimestamp(),
    });
  }
  console.log("✅ Seed completato");
}
