// src/js/app.js — AffittiApp con vista Calendario disponibilità

import {
  db, auth, login, logout, onAuthChange,
  listenApartments, updateApartmentStatus,
  listenAllBookings, addBooking, updateBooking, deleteBooking,
  getHouseRules, saveHouseRules,
} from "./firebase.js";

// ── STATO GLOBALE ──────────────────────────────────────────────
const state = {
  user: null,
  role: null,
  page: "calendario",
  apartments: [],
  bookings: [],
  activeApartmentId: null,
  rulesLang: "it",
  rulesCache: {},
  unsubscribers: [],
  calMonth: new Date().getMonth(),
  calYear:  new Date().getFullYear(),
};

const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];
const isEditor = () => state.role === "editor";

// Colori base per ogni appartamento (riga libera)
const APT_COLORS = ["#e8a87c", "#f6e58d", "#badc58", "#7ed6df"];
const APT_TEXT   = ["#7a4a1e", "#7a6a00", "#2d5a00", "#006a7a"];

function showToast(msg, type = "") {
  const old = $(".toast"); if (old) old.remove();
  const t = document.createElement("div");
  t.className = `toast${type ? " " + type : ""}`;
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2800);
}

function formatDate(ts) {
  if (!ts) return "—";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleDateString("it-IT", { day: "2-digit", month: "short" });
}

function initials(name) {
  return (name || "?").split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
}

function toDate(ts) {
  if (!ts) return null;
  if (ts.toDate) return ts.toDate();
  return new Date(ts);
}

// ── SERVICE WORKER ─────────────────────────────────────────────
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () =>
    navigator.serviceWorker.register("/sw.js").catch(console.error)
  );
}

// ── AUTH ───────────────────────────────────────────────────────
onAuthChange((user, role) => {
  state.user = user; state.role = role;
  if (!user) { renderLogin(); }
  else { renderApp(); startListeners(); navigateTo("calendario"); }
});

// ── LOGIN ──────────────────────────────────────────────────────
function renderLogin() {
  document.body.innerHTML = `
    <div class="login-screen">
      <div class="login-logo">🏠 AffittiApp</div>
      <p class="login-sub">Gestionale appartamenti vacanze</p>
      <div class="card" style="width:100%;max-width:340px">
        <div class="form-group">
          <label class="form-label">Email</label>
          <input id="login-email" class="form-input" type="email" autocomplete="email" placeholder="nome@email.com">
        </div>
        <div class="form-group">
          <label class="form-label">Password</label>
          <input id="login-pwd" class="form-input" type="password" autocomplete="current-password" placeholder="••••••••">
        </div>
        <div id="login-err" class="text-sm hidden" style="color:var(--occupied);margin-bottom:0.75rem"></div>
        <button id="login-btn" class="btn btn-primary btn-full">Accedi</button>
      </div>
    </div>`;
  $("#login-btn").addEventListener("click", async () => {
    const email = $("#login-email").value.trim();
    const pwd   = $("#login-pwd").value;
    $("#login-btn").textContent = "…";
    try { await login(email, pwd); }
    catch { $("#login-err").textContent = "Credenziali non valide."; $("#login-err").classList.remove("hidden"); $("#login-btn").textContent = "Accedi"; }
  });
  ["login-email","login-pwd"].forEach(id =>
    document.getElementById(id)?.addEventListener("keydown", e => { if (e.key==="Enter") $("#login-btn").click(); })
  );
}

// ── APP SHELL ──────────────────────────────────────────────────
function renderApp() {
  document.body.innerHTML = `
    <div class="app-shell">
      <header class="top-bar">
        <span class="logo">🏠 AffittiApp</span>
        <div class="user-pill">
          <span class="role-badge ${state.role==="editor"?"":"readonly"}">${state.role==="editor"?"Editor":"Sola lettura"}</span>
          <button id="logout-btn" class="btn btn-ghost btn-sm" style="padding:0.2rem 0.5rem;font-size:0.7rem">Esci</button>
        </div>
      </header>
      <main class="main-content" id="main-content"></main>
      <nav class="bottom-nav">
        <button class="nav-item" data-page="calendario">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
          Calendario
        </button>
        <button class="nav-item" data-page="dashboard">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
          Stato
        </button>
        <button class="nav-item" data-page="bookings">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
          Prenotazioni
        </button>
        <button class="nav-item" data-page="rules">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
          Regole
        </button>
      </nav>
    </div>`;

  $$(".nav-item").forEach(btn =>
    btn.addEventListener("click", () => navigateTo(btn.dataset.page))
  );
  $("#logout-btn").addEventListener("click", async () => {
    state.unsubscribers.forEach(fn => fn());
    state.unsubscribers = [];
    await logout();
  });
}

function navigateTo(page) {
  state.page = page;
  $$(".nav-item").forEach(b => b.classList.toggle("active", b.dataset.page === page));
  const main = $("#main-content");
  if (!main) return;
  if (page === "calendario") renderCalendario(main);
  else if (page === "dashboard") renderDashboard(main);
  else if (page === "bookings") renderBookings(main);
  else if (page === "rules") renderRules(main);
}

function startListeners() {
  const u1 = listenApartments(apts => {
    state.apartments = apts;
    if (state.page === "calendario") renderCalendario($("#main-content"));
    if (state.page === "dashboard")  renderDashboard($("#main-content"));
    if (state.page === "bookings")   renderBookings($("#main-content"));
  });
  const u2 = listenAllBookings(bks => {
    state.bookings = bks;
    if (state.page === "calendario") renderCalendario($("#main-content"));
    if (state.page === "dashboard")  renderDashboard($("#main-content"));
    if (state.page === "bookings")   renderBookings($("#main-content"));
  });
  state.unsubscribers.push(u1, u2);
}

// ══════════════════════════════════════════════════════════════
// ── PAGINA: CALENDARIO DISPONIBILITÀ ──────────────────────────
// ══════════════════════════════════════════════════════════════

const MESI_IT = ["Gennaio","Febbraio","Marzo","Aprile","Maggio","Giugno",
                 "Luglio","Agosto","Settembre","Ottobre","Novembre","Dicembre"];
const GIORNI_BREVI = ["Do","Lu","Ma","Me","Gi","Ve","Sa"];

function renderCalendario(container) {
  const year  = state.calYear;
  const month = state.calMonth;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today = new Date();

  // Costruisci mappa occupazione: { aptId: Set<"YYYY-MM-DD"> }
  const occupied  = {}; // date occupate (prenotazione)
  const checkinD  = {}; // date check-in
  const checkoutD = {}; // date check-out
  const guestName = {}; // aptId+date → nome ospite

  state.apartments.forEach(apt => {
    occupied[apt.id]  = new Set();
    checkinD[apt.id]  = new Set();
    checkoutD[apt.id] = new Set();
  });

  state.bookings.forEach(b => {
    const ci = toDate(b.checkIn);
    const co = toDate(b.checkOut);
    if (!ci || !co) return;

    // Itera ogni giorno della prenotazione
    const cur = new Date(ci);
    while (cur <= co) {
      const key = `${cur.getFullYear()}-${String(cur.getMonth()+1).padStart(2,"0")}-${String(cur.getDate()).padStart(2,"0")}`;
      if (occupied[b.apartmentId]) {
        occupied[b.apartmentId].add(key);
        guestName[b.apartmentId + key] = b.guestName;
      }
      cur.setDate(cur.getDate() + 1);
    }
    // Marca esplicitamente check-in e check-out
    const ciKey = ci.toISOString().slice(0,10);
    const coKey = co.toISOString().slice(0,10);
    if (checkinD[b.apartmentId])  checkinD[b.apartmentId].add(ciKey);
    if (checkoutD[b.apartmentId]) checkoutD[b.apartmentId].add(coKey);
  });

  // ── INTESTAZIONE GIORNI ──────────────────────────────────────
  let headerCells = `<div class="cal-apt-label"></div>`;
  for (let d = 1; d <= daysInMonth; d++) {
    const dow = new Date(year, month, d).getDay(); // 0=domenica
    const isSun = dow === 0;
    const isSat = dow === 6;
    const isToday = year === today.getFullYear() && month === today.getMonth() && d === today.getDate();
    headerCells += `
      <div class="cal-day-header ${isSun||isSat?"cal-weekend":""} ${isToday?"cal-today-header":""}">
        <span class="cal-day-num">${d}</span>
        <span class="cal-day-name">${GIORNI_BREVI[dow]}</span>
      </div>`;
  }

  // ── RIGHE APPARTAMENTI ───────────────────────────────────────
  let rows = "";
  state.apartments.forEach((apt, idx) => {
    const baseColor = APT_COLORS[idx % APT_COLORS.length];
    const textColor = APT_TEXT[idx % APT_TEXT.length];
    const aptShort  = apt.name.split("–")[0].trim(); // "App. 1"

    let cells = `<div class="cal-apt-label" style="background:${baseColor};color:${textColor}">${aptShort}</div>`;

    for (let d = 1; d <= daysInMonth; d++) {
      const dow  = new Date(year, month, d).getDay();
      const isSun = dow === 0;
      const isSat = dow === 6;
      const dateKey = `${year}-${String(month+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
      const isOcc  = occupied[apt.id]?.has(dateKey);
      const isCi   = checkinD[apt.id]?.has(dateKey);
      const isCo   = checkoutD[apt.id]?.has(dateKey);
      const isToday = year===today.getFullYear()&&month===today.getMonth()&&d===today.getDate();
      const guest  = guestName[apt.id + dateKey] || "";

      let cellStyle = isOcc
        ? `background:#ef4444;color:#fff`
        : `background:${baseColor};color:${textColor}`;
      if (isSun || isSat) cellStyle += isOcc ? ";opacity:0.85" : ";filter:brightness(0.88)";

      let icon = "";
      if (isCi && isCo) icon = `<span class="cal-icon">⇄</span>`;
      else if (isCi)    icon = `<span class="cal-icon">→</span>`;
      else if (isCo)    icon = `<span class="cal-icon">←</span>`;

      cells += `
        <div class="cal-cell ${isOcc?"cal-occ":""} ${isToday?"cal-today":""}"
             style="${cellStyle}"
             data-apt="${apt.id}" data-date="${dateKey}" data-guest="${guest}"
             title="${guest ? guest + (isCi?" (check-in)":isCo?" (check-out)":"") : "Libero"}">
          ${icon}
        </div>`;
    }
    rows += `<div class="cal-row">${cells}</div>`;
  });

  // ── LEGENDA ──────────────────────────────────────────────────
  const legenda = `
    <div class="cal-legenda">
      <span class="leg-item"><span class="leg-dot" style="background:#e8a87c"></span>Libero</span>
      <span class="leg-item"><span class="leg-dot" style="background:#ef4444"></span>Occupato</span>
      <span class="leg-item"><span style="font-size:0.75rem">→</span> Check-in</span>
      <span class="leg-item"><span style="font-size:0.75rem">←</span> Check-out</span>
    </div>`;

  container.innerHTML = `
    <div class="cal-header-nav">
      <button id="cal-prev" class="btn btn-ghost btn-sm">◀</button>
      <span class="cal-month-label">${MESI_IT[month]} ${year}</span>
      <button id="cal-next" class="btn btn-ghost btn-sm">▶</button>
    </div>

    <div class="cal-scroll-wrap">
      <div class="cal-grid" style="--days:${daysInMonth}">
        <div class="cal-row cal-row-header">${headerCells}</div>
        ${rows}
      </div>
    </div>

    ${legenda}

    ${isEditor() ? `<button id="cal-add-btn" class="btn btn-primary btn-full mt-1">+ Nuova prenotazione</button>` : ""}`;

  // Navigazione mesi
  $("#cal-prev", container).addEventListener("click", () => {
    if (state.calMonth === 0) { state.calMonth = 11; state.calYear--; }
    else state.calMonth--;
    renderCalendario(container);
  });
  $("#cal-next", container).addEventListener("click", () => {
    if (state.calMonth === 11) { state.calMonth = 0; state.calYear++; }
    else state.calMonth++;
    renderCalendario(container);
  });

  // Click su cella occupata → mostra ospite
  $$(".cal-cell.cal-occ", container).forEach(cell => {
    cell.addEventListener("click", () => {
      const guest = cell.dataset.guest;
      const date  = cell.dataset.date;
      if (guest) showToast(`${guest} · ${date}`);
    });
  });

  // Nuova prenotazione
  $("#cal-add-btn", container)?.addEventListener("click", () => openBookingModal(null));
}

// ══════════════════════════════════════════════════════════════
// ── PAGINA: DASHBOARD STATO ────────────────────────────────────
// ══════════════════════════════════════════════════════════════
const STATUS_MAP = {
  free:     { label: "Libero",    css: "status-free" },
  arriving: { label: "In Arrivo", css: "status-arriving" },
  occupied: { label: "Occupato",  css: "status-occupied" },
  cleaning: { label: "Pulizia",   css: "status-cleaning" },
};

function renderDashboard(container) {
  const today = new Date();
  const cards = state.apartments.map(apt => {
    const aptBookings = state.bookings.filter(b => b.apartmentId === apt.id);
    const current = aptBookings.find(b => {
      const ci = toDate(b.checkIn); const co = toDate(b.checkOut);
      return ci <= today && co >= today;
    });
    const next = aptBookings.find(b => (toDate(b.checkIn) || 0) > today);
    const st = STATUS_MAP[apt.status] || STATUS_MAP.free;

    return `
      <div class="card apartment-card" data-id="${apt.id}">
        <div class="apt-header">
          <span class="apt-name">${apt.name}</span>
          <span class="status-badge ${st.css}">${st.label}</span>
        </div>
        ${current ? `<div class="text-sm text-mid">👤 <strong>${current.guestName}</strong> → esce ${formatDate(current.checkOut)}</div>` : ""}
        ${next ? `<div class="text-sm text-mid">📅 Prossimo: ${next.guestName} dal ${formatDate(next.checkIn)}</div>` : ""}
        ${isEditor() ? `
        <div class="flex gap-sm" style="flex-wrap:wrap;margin-top:0.25rem">
          ${["free","arriving","occupied","cleaning"].map(s => `
            <button class="btn btn-ghost btn-sm change-status" data-apt="${apt.id}" data-status="${s}"
              ${apt.status===s?'style="border-color:var(--accent);color:var(--accent-lt)"':""}>
              ${STATUS_MAP[s].label}
            </button>`).join("")}
        </div>` : ""}
      </div>`;
  }).join("");

  container.innerHTML = `
    <p class="section-title">Stato Appartamenti</p>
    ${cards || '<p class="empty-state">Nessun appartamento. Esegui seedDatabase().</p>'}`;

  $$(".change-status", container).forEach(btn => {
    btn.addEventListener("click", async e => {
      e.stopPropagation();
      try { await updateApartmentStatus(btn.dataset.apt, btn.dataset.status); showToast("Stato aggiornato ✓"); }
      catch(err) { showToast(err.message, "error"); }
    });
  });

  $$(".apartment-card", container).forEach(card => {
    card.addEventListener("click", () => {
      state.activeApartmentId = card.dataset.id;
      navigateTo("bookings");
    });
  });
}

// ══════════════════════════════════════════════════════════════
// ── PAGINA: PRENOTAZIONI ───────────────────────────────────────
// ══════════════════════════════════════════════════════════════
function renderBookings(container) {
  const filterAptId = state.activeApartmentId;
  const filtered = filterAptId
    ? state.bookings.filter(b => b.apartmentId === filterAptId)
    : state.bookings;

  const aptOptions = state.apartments.map(a => `<option value="${a.id}">${a.name}</option>`).join("");

  const bookingsList = filtered.length === 0
    ? `<p class="empty-state">Nessuna prenotazione.</p>`
    : filtered.map(b => {
        const apt = state.apartments.find(a => a.id === b.apartmentId);
        return `
          <div class="booking-item">
            <div class="booking-avatar">${initials(b.guestName)}</div>
            <div class="booking-info">
              <div class="booking-name">${b.guestName} ${b.nationality?"🌍 "+b.nationality:""}</div>
              <div class="booking-dates">${apt?.name||"?"} | ${formatDate(b.checkIn)} → ${formatDate(b.checkOut)}</div>
              <div class="booking-flags">
                ${b.cleaningDone?"✅":"⬜"} Pulizia &nbsp;
                ${b.linenChanged?"✅":"⬜"} Biancheria
                ${b.notes?`· 📝 ${b.notes.slice(0,30)}${b.notes.length>30?"…":""}` : ""}
              </div>
            </div>
            ${isEditor() ? `
            <div class="flex gap-sm">
              <button class="btn btn-ghost btn-sm edit-booking" data-id="${b.id}">✏️</button>
              <button class="btn btn-danger btn-sm del-booking" data-id="${b.id}">🗑</button>
            </div>` : ""}
          </div>`;
      }).join("");

  container.innerHTML = `
    <p class="section-title">Prenotazioni</p>
    <div class="card" style="margin-bottom:1rem">
      <div class="form-group" style="margin-bottom:0">
        <label class="form-label">Filtra per appartamento</label>
        <select id="apt-filter" class="form-select">
          <option value="">Tutti</option>${aptOptions}
        </select>
      </div>
    </div>
    <div class="card" style="margin-bottom:1rem">${bookingsList}</div>
    ${isEditor() ? `<button id="add-booking-btn" class="btn btn-primary btn-full">+ Nuova prenotazione</button>` : ""}`;

  const sel = $("#apt-filter");
  if (sel) {
    sel.value = filterAptId || "";
    sel.addEventListener("change", () => { state.activeApartmentId = sel.value||null; renderBookings(container); });
  }
  $$(".del-booking", container).forEach(btn => {
    btn.addEventListener("click", async () => {
      if (!confirm("Eliminare questa prenotazione?")) return;
      try { await deleteBooking(btn.dataset.id); showToast("Eliminata"); }
      catch(e) { showToast(e.message,"error"); }
    });
  });
  $$(".edit-booking", container).forEach(btn => {
    btn.addEventListener("click", () => {
      const b = state.bookings.find(x => x.id === btn.dataset.id);
      if (b) openBookingModal(b);
    });
  });
  $("#add-booking-btn")?.addEventListener("click", () => openBookingModal(null));
}

// ── MODAL PRENOTAZIONE ─────────────────────────────────────────
function openBookingModal(booking) {
  const isNew = !booking;
  const aptOptions = state.apartments.map(a =>
    `<option value="${a.id}" ${booking?.apartmentId===a.id?"selected":""}>${a.name}</option>`
  ).join("");
  const toInputDate = ts => {
    if (!ts) return "";
    const d = toDate(ts);
    return d ? d.toISOString().slice(0,10) : "";
  };

  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.innerHTML = `
    <div class="modal-sheet">
      <div class="modal-handle"></div>
      <h3 class="modal-title">${isNew?"Nuova prenotazione":"Modifica prenotazione"}</h3>
      <div class="form-group">
        <label class="form-label">Appartamento *</label>
        <select id="m-apt" class="form-select">${aptOptions}</select>
      </div>
      <div class="form-group">
        <label class="form-label">Nome ospite *</label>
        <input id="m-name" class="form-input" value="${booking?.guestName||""}" placeholder="Mario Rossi">
      </div>
      <div class="form-group">
        <label class="form-label">Nazionalità</label>
        <input id="m-nation" class="form-input" value="${booking?.nationality||""}" placeholder="Italiana">
      </div>
      <div class="flex gap-sm">
        <div class="form-group" style="flex:1">
          <label class="form-label">Check-in *</label>
          <input id="m-cin" class="form-input" type="date" value="${toInputDate(booking?.checkIn)}">
        </div>
        <div class="form-group" style="flex:1">
          <label class="form-label">Check-out *</label>
          <input id="m-cout" class="form-input" type="date" value="${toInputDate(booking?.checkOut)}">
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">Note</label>
        <textarea id="m-notes" class="form-textarea">${booking?.notes||""}</textarea>
      </div>
      <div class="divider"></div>
      <label class="check-row"><input type="checkbox" id="m-clean" ${booking?.cleaningDone?"checked":""}><span class="check-label">Pulizia effettuata ✅</span></label>
      <label class="check-row"><input type="checkbox" id="m-linen" ${booking?.linenChanged?"checked":""}><span class="check-label">Biancheria cambiata ✅</span></label>
      <div class="divider"></div>
      <div class="flex gap-sm">
        <button id="m-cancel" class="btn btn-ghost" style="flex:1">Annulla</button>
        <button id="m-save" class="btn btn-primary" style="flex:2">Salva</button>
      </div>
    </div>`;

  document.body.appendChild(overlay);
  const close = () => overlay.remove();
  $("#m-cancel", overlay).addEventListener("click", close);
  overlay.addEventListener("click", e => { if (e.target===overlay) close(); });
  $("#m-save", overlay).addEventListener("click", async () => {
    const data = {
      apartmentId:  $("#m-apt",overlay).value,
      guestName:    $("#m-name",overlay).value.trim(),
      nationality:  $("#m-nation",overlay).value.trim(),
      checkIn:      $("#m-cin",overlay).value,
      checkOut:     $("#m-cout",overlay).value,
      notes:        $("#m-notes",overlay).value.trim(),
      cleaningDone: $("#m-clean",overlay).checked,
      linenChanged: $("#m-linen",overlay).checked,
    };
    if (!data.guestName||!data.checkIn||!data.checkOut) { showToast("Compila i campi obbligatori","error"); return; }
    try {
      if (isNew) await addBooking(data);
      else await updateBooking(booking.id, data);
      showToast(isNew?"Prenotazione aggiunta ✓":"Aggiornata ✓");
      close();
      // Aggiorna vista calendario se attiva
      if (state.page==="calendario") renderCalendario($("#main-content"));
    } catch(e) { showToast(e.message,"error"); }
  });
}

// ══════════════════════════════════════════════════════════════
// ── PAGINA: REGOLAMENTI ────────────────────────────────────────
// ══════════════════════════════════════════════════════════════
function renderRules(container) {
  const aptOptions = state.apartments.map((a,i) =>
    `<option value="${a.id}" ${i===0?"selected":""}>${a.name}</option>`
  ).join("");

  container.innerHTML = `
    <p class="section-title">Regolamenti della Casa</p>
    <div class="card" style="margin-bottom:1rem">
      <div class="form-group" style="margin-bottom:0">
        <label class="form-label">Appartamento</label>
        <select id="rules-apt" class="form-select">${aptOptions}</select>
      </div>
    </div>
    <div class="tab-bar">
      <button class="tab-btn active" data-lang="it">🇮🇹 Italiano</button>
      <button class="tab-btn" data-lang="en">🇬🇧 English</button>
    </div>
    <div id="rules-content" class="card"><p class="empty-state">Caricamento…</p></div>
    ${isEditor()?`<button id="edit-rules-btn" class="btn btn-ghost btn-full mt-1">✏️ Modifica regolamenti</button>`:""}`;

  const loadRules = async () => {
    const aptId = $("#rules-apt",container).value;
    const lang  = state.rulesLang;
    const content = $("#rules-content",container);
    if (!aptId) return;
    if (!state.rulesCache[aptId]) {
      content.innerHTML = `<p class="empty-state">Caricamento…</p>`;
      const data = await getHouseRules(aptId);
      state.rulesCache[aptId] = data || defaultRules();
    }
    const rules = state.rulesCache[aptId]?.[lang] || {};
    content.innerHTML = renderRulesContent(rules, lang);
  };

  $$(".tab-btn",container).forEach(btn => {
    btn.addEventListener("click", () => {
      $$(".tab-btn",container).forEach(b => b.classList.toggle("active", b===btn));
      state.rulesLang = btn.dataset.lang;
      loadRules();
    });
  });
  $("#rules-apt",container).addEventListener("change", loadRules);
  loadRules();
  $("#edit-rules-btn")?.addEventListener("click", () => openRulesModal($("#rules-apt",container).value));
}

function renderRulesContent(rules, lang) {
  if (!rules||!Object.keys(rules).length) return `<p class="empty-state">${lang==="it"?"Nessun regolamento.":"No rules added yet."}</p>`;
  const fields = [
    {key:"wifi",icon:"📶",label:lang==="it"?"Wi-Fi":"Wi-Fi"},
    {key:"checkin",icon:"🔑",label:"Check-in"},
    {key:"checkout",icon:"🚪",label:"Check-out"},
    {key:"waste",icon:"♻️",label:lang==="it"?"Raccolta rifiuti":"Waste disposal"},
    {key:"emergency",icon:"🆘",label:lang==="it"?"Emergenze":"Emergencies"},
    {key:"other",icon:"📋",label:lang==="it"?"Altre regole":"Other rules"},
  ];
  return fields.filter(f=>rules[f.key]).map(f =>
    `<div class="rule-block"><h4>${f.icon} ${f.label}</h4><p>${rules[f.key].replace(/\n/g,"<br>")}</p></div>`
  ).join('<div class="divider"></div>') || `<p class="empty-state">Nessun dato.</p>`;
}

function openRulesModal(aptId) {
  const existing = state.rulesCache[aptId] || defaultRules();
  const buildFields = (lang) => {
    const r = existing[lang]||{};
    return [
      ["wifi","📶 Wi-Fi / Password",r.wifi||""],
      ["checkin","🔑 Check-in",r.checkin||""],
      ["checkout","🚪 Check-out",r.checkout||""],
      ["waste","♻️ Rifiuti",r.waste||""],
      ["emergency","🆘 Emergenze",r.emergency||""],
      ["other","📋 Altre regole",r.other||""],
    ].map(([key,label,val]) => `
      <div class="form-group">
        <label class="form-label">${label}</label>
        <textarea class="form-textarea rule-field" data-lang="${lang}" data-key="${key}" style="min-height:54px">${val}</textarea>
      </div>`).join("");
  };

  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.innerHTML = `
    <div class="modal-sheet">
      <div class="modal-handle"></div>
      <h3 class="modal-title">✏️ Modifica Regolamenti</h3>
      <div class="tab-bar" id="rm-tabs">
        <button class="tab-btn active" data-lang="it">🇮🇹 Italiano</button>
        <button class="tab-btn" data-lang="en">🇬🇧 English</button>
      </div>
      <div id="rm-it">${buildFields("it")}</div>
      <div id="rm-en" class="hidden">${buildFields("en")}</div>
      <div class="flex gap-sm">
        <button id="rm-cancel" class="btn btn-ghost" style="flex:1">Annulla</button>
        <button id="rm-save" class="btn btn-primary" style="flex:2">Salva tutto</button>
      </div>
    </div>`;

  document.body.appendChild(overlay);
  const close = () => overlay.remove();
  $("#rm-cancel",overlay).addEventListener("click", close);
  overlay.addEventListener("click", e => { if (e.target===overlay) close(); });
  $$(".tab-btn",$("#rm-tabs",overlay)).forEach(btn => {
    btn.addEventListener("click", () => {
      $$(".tab-btn",$("#rm-tabs",overlay)).forEach(b => b.classList.toggle("active",b===btn));
      $("#rm-it",overlay).classList.toggle("hidden", btn.dataset.lang!=="it");
      $("#rm-en",overlay).classList.toggle("hidden", btn.dataset.lang!=="en");
    });
  });
  $("#rm-save",overlay).addEventListener("click", async () => {
    const rules = {it:{},en:{}};
    $$(".rule-field",overlay).forEach(ta => { rules[ta.dataset.lang][ta.dataset.key] = ta.value.trim(); });
    try {
      await saveHouseRules(aptId, rules);
      state.rulesCache[aptId] = rules;
      showToast("Regolamenti salvati ✓");
      close();
      renderRules($("#main-content"));
    } catch(e) { showToast(e.message,"error"); }
  });
}

function defaultRules() {
  return {
    it: { wifi:"", checkin:"Dalle 15:00", checkout:"Entro le 10:00", waste:"", emergency:"112 – Emergenze\n118 – Ambulanza\n115 – Vigili del Fuoco", other:"" },
    en: { wifi:"", checkin:"From 3:00 PM", checkout:"By 10:00 AM",   waste:"", emergency:"112 – Emergencies\n118 – Ambulance\n115 – Fire Department",  other:"" },
  };
}
