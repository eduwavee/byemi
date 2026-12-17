// Antes esto hablaba con un backend (Express + SQLite). Ahora hace lo mismo pero
// guardando todo en el celular (ver db.js), así que no hace falta pagar un servidor
// y la app anda sin internet. Las funciones mantienen los mismos nombres y respuestas.
import { tx, getAll, getByIndex, get, put, remove, getConfig, setConfig, uid, stamp, STORES } from "./db";
import {
  DEFAULT_LOYALTY,
  DEFAULT_REMINDERS,
  REMINDER_KEYS,
  computeDiscounts,
  giftStatus,
  parseDate,
  payLabel,
  paymentSplit,
  pointsFor,
  sumPayments,
} from "./utils";

const SESSION_KEY = "byemi:session";
const MIN_LENGTH = 4;

const fail = (message) => {
  throw new Error(message);
};

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const byCreated = (a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0);
const sameName = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

// ---------- config por defecto (la misma que tenía el backend) ----------

const DEFAULTS = {
  split: {
    insumos: 30,
    ganancia: 50,
    otroLabel: "Meta: Televisor",
    otro: 20,
    otroGoal: 0,
    otroGoalSince: null,
  },
  reminders: DEFAULT_REMINDERS,
  // precios en 0 = no autocompletar el monto
  catalog: {
    services: [
      { name: "Kapping", price: 0, duration: 90 },
      { name: "Softgel", price: 0, duration: 90 },
      { name: "Esculpidas", price: 0, duration: 120 },
      { name: "Esculpidas Híbridas", price: 0, duration: 120 },
    ],
    extras: [
      { name: "Largo L/XL", price: 0 },
      { name: "Extensión de uñas", price: 0 },
      { name: "Remoción colega", price: 0 },
    ],
  },
  // daysOff: 0 = domingo ... 6 = sabado
  agenda: { start: "09:00", end: "19:00", daysOff: [0] },
  // sistema de puntos: reglas y premios, todo editable desde Ajustes
  loyalty: DEFAULT_LOYALTY,
  // datos del salón: WhatsApp (links), alias para la seña y seña sugerida
  salon: { phone: "", alias: "", depositDefault: 0 },
  // insumos: { id, name, qty, min, unit }
  stock: { items: [] },
};

const PAY_KEYS = ["efectivo", "transferencia", "mixto"];
const cleanMethod = (m) => (PAY_KEYS.includes(m) ? m : "");
const cleanDepositMethod = (m) => (m === "efectivo" || m === "transferencia" ? m : "");

const readConfig = async (key) => ({ ...DEFAULTS[key], ...(await getConfig(key)) });

// ---------- clave ----------
// La clave protege la app si alguien agarra el celular. Se guarda como hash PBKDF2.

const toHex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
const randomHex = (bytes) => toHex(crypto.getRandomValues(new Uint8Array(bytes)));

async function hashWith(password, salt) {
  const enc = new TextEncoder();
  if (!crypto.subtle) {
    // solo pasa en http (probando por la red local); en la app publicada siempre hay https
    let h = 0x811c9dc5;
    for (const b of enc.encode(salt + password)) h = Math.imul(h ^ b, 0x01000193) >>> 0;
    return `fnv:${h.toString(16)}`;
  }
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: enc.encode(salt), iterations: 150000, hash: "SHA-256" },
    key,
    256
  );
  return toHex(bits);
}

async function sha256(text) {
  if (!crypto.subtle) return text;
  return toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

const readSession = () => {
  try {
    return localStorage.getItem(SESSION_KEY) || "";
  } catch {
    return "";
  }
};

async function newSession(authCfg) {
  const token = randomHex(32);
  await setConfig("auth", { ...authCfg, session: await sha256(token) });
  try {
    localStorage.setItem(SESSION_KEY, token);
  } catch {
    // sin storage: hay que entrar cada vez
  }
}

async function checkPassword(password) {
  const a = await getConfig("auth");
  return !!a && (await hashWith(String(password || ""), a.salt)) === a.hash;
}

async function makeAuth(password) {
  const salt = randomHex(16);
  return { salt, hash: await hashWith(password, salt) };
}

// ---------- fotos ----------
// Se guardan como Blob en IndexedDB y se muestran con URLs temporales del navegador.

const photoUrls = new Map();

const urlFor = (photo) => {
  if (!photoUrls.has(photo.id)) photoUrls.set(photo.id, URL.createObjectURL(photo.blob));
  return photoUrls.get(photo.id);
};

const forgetUrl = (id) => {
  const url = photoUrls.get(id);
  if (url) URL.revokeObjectURL(url);
  photoUrls.delete(id);
};

export const photoUrl = (file) => photoUrls.get(file) || "";

const dataUrlToBlob = async (dataUrl) => (await fetch(dataUrl)).blob();

const blobToDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

// ---------- clientas ----------

const cleanClient = (body) => {
  const birthday = String(body.birthday || "").trim();
  const c = {
    name: String(body.name || "").trim(),
    phone: String(body.phone || "").trim(),
    service: String(body.service || "").trim(),
    notes: String(body.notes || "").trim(),
    // formato MM-DD, sin año
    birthday: /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(birthday) ? birthday : "",
  };
  if (!c.name) fail("El nombre es obligatorio");
  return c;
};

// un cobro es de la clienta si quedó vinculado a su ficha o, en los cobros viejos, por el nombre
const isClientEntry = (e, client) =>
  !e.kind && (e.clientId ? e.clientId === client.id : sameName(e.name, client.name));

const pointsBalance = (moves, clientId) =>
  moves.reduce((sum, m) => (m.clientId === clientId ? sum + (Number(m.points) || 0) : sum), 0);

const giftView = (g, today) => ({
  id: g.id,
  code: g.code,
  kind: g.kind,
  service: g.service,
  amount: g.amount,
  balance: g.balance,
  expires: g.expires,
  status: giftStatus(g, today),
});

function withStats(client, { entries, appointments, photos, points, giftcards, today }) {
  const visits = entries.filter((e) => isClientEntry(e, client));
  const mine = appointments.filter((a) => a.clientId === client.id);
  const next = mine
    .filter((a) => a.date >= today && !a.entryId && !a.status)
    .map((a) => a.date)
    .sort()[0];
  return {
    id: client.id,
    name: client.name,
    phone: client.phone,
    service: client.service,
    notes: client.notes,
    birthday: client.birthday,
    lastVisit: visits.reduce((max, e) => (!max || e.date > max ? e.date : max), null),
    visits: visits.length,
    totalSpent: visits.reduce((s, e) => s + e.amount, 0),
    nextAppointment: next || null,
    noShows: mine.filter((a) => a.status === "noshow").length,
    cancellations: mine.filter((a) => a.status === "cancelled").length,
    points: pointsBalance(points, client.id),
    giftCards: giftcards
      .filter((g) => g.clientId === client.id && giftStatus(g, today) === "activa")
      .map((g) => giftView(g, today)),
    photos: photos
      .filter((p) => p.clientId === client.id)
      .sort((a, b) => byCreated(b, a))
      .map((p) => {
        urlFor(p);
        return { id: p.id, file: p.id, createdAt: p.createdAt };
      }),
  };
}

async function loadClients(filterId) {
  const [clients, entries, appointments, photos, points, giftcards] = await Promise.all(
    ["clients", "entries", "appointments", "photos", "points", "giftcards"].map(getAll)
  );
  const ctx = { entries, appointments, photos, points, giftcards, today: todayStr() };
  return clients
    .filter((c) => !filterId || c.id === filterId)
    .sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }))
    .map((c) => withStats(c, ctx));
}

// ---------- cobros ----------

const entryView = (e) => ({
  id: e.id,
  name: e.name,
  clientId: e.clientId || null,
  amount: e.amount,
  gross: e.gross || e.amount,
  discounts: e.discounts || [],
  time: e.time,
  serviceType: e.serviceType,
  extras: e.extras || [],
  payMethod: e.payMethod || "",
  cashPart: e.cashPart || 0,
  deposit: e.deposit || 0,
  depositMethod: e.depositMethod || "",
  kind: e.kind || "",
});

// ---------- gift cards ----------

// sin letras que se confundan (0/O, 1/I)
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newCode = (taken) => {
  let code;
  do {
    code = "EMI-" + Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
  } while (taken.has(code));
  return code;
};

const usedOf = (card) => (card.redemptions || []).reduce((s, r) => s + (Number(r.amount) || 0), 0);

// ---------- turnos ----------

async function appointmentView(a, clientsById) {
  const c = clientsById ? clientsById.get(a.clientId) : await get("clients", a.clientId);
  return {
    id: a.id,
    clientId: a.clientId,
    date: a.date,
    time: a.time,
    service: a.service,
    deposit: a.deposit,
    depositMethod: a.depositMethod || "",
    remindedAt: a.remindedAt || null,
    done: !!a.entryId,
    status: a.status || "",
    keptDeposit: !!a.forfeitEntryId,
    name: c ? c.name : "",
    phone: c ? c.phone : "",
  };
}

async function saveAppointment(id, body) {
  const { clientId, date, time, service, deposit, depositMethod } = body;
  if (!clientId || !date) fail("Falta la clienta o la fecha");
  if (!(await get("clients", clientId))) fail("Clienta no encontrada");
  const current = id ? await get("appointments", id) : null;
  if (id && !current) fail("Turno no encontrado");
  const appt = {
    id: id || uid(),
    entryId: null,
    remindedAt: null,
    createdAt: stamp(),
    ...current,
    clientId,
    date,
    time: time || "",
    service: service || "",
    deposit: Math.max(0, Number(deposit) || 0),
    depositMethod: cleanDepositMethod(depositMethod),
  };
  await put("appointments", appt);
  return appointmentView(appt);
}

// ---------- resumen ----------

const toDateObj = (str) => {
  const [y, m, d] = str.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const toStr = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// semana de lunes a domingo, que contiene la fecha dada
function getWeekRange(dateStr) {
  const d = toDateObj(dateStr);
  const day = d.getDay(); // 0 = domingo ... 6 = sabado
  const monday = new Date(d);
  monday.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return { start: toStr(monday), end: toStr(sunday) };
}

// mes calendario que contiene la fecha dada
function getMonthRange(dateStr) {
  const d = toDateObj(dateStr);
  return {
    start: toStr(new Date(d.getFullYear(), d.getMonth(), 1)),
    end: toStr(new Date(d.getFullYear(), d.getMonth() + 1, 0)),
  };
}

function getPreviousRange(range, start) {
  const first = toDateObj(start);
  if (range === "week") {
    first.setDate(first.getDate() - 7);
    return getWeekRange(toStr(first));
  }
  return getMonthRange(toStr(new Date(first.getFullYear(), first.getMonth() - 1, 1)));
}

const inRange = (start, end) => (r) => r.date >= start && r.date <= end;
const totals = (rows) => ({ total: rows.reduce((s, r) => s + r.amount, 0), count: rows.length });

const WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const clientKey = (e) => e.clientId || String(e.name || "").trim().toLowerCase();

// números del período: ticket promedio, clientas nuevas y que volvieron, días y horarios fuertes, faltas
function buildStats(rows, entries, appointments, clients, start, end) {
  const services = rows.filter((r) => !r.kind);
  const servicesTotal = services.reduce((s, r) => s + r.amount, 0);
  const named = services.filter((r) => r.clientId || (r.name && r.name !== "Clienta"));
  const inPeriod = new Set(named.map(clientKey));
  const before = new Set(entries.filter((e) => !e.kind && e.date < start).map(clientKey));
  const returning = [...inPeriod].filter((k) => before.has(k)).length;

  const weekdays = WEEKDAYS.map((label) => ({ label, total: 0, count: 0 }));
  for (const r of services) {
    const w = weekdays[parseDate(r.date).getDay()];
    w.total += r.amount;
    w.count += 1;
  }
  const appts = appointments.filter(inRange(start, end));
  const hours = new Map();
  for (const a of appts) {
    if (!a.time || a.status === "cancelled") continue;
    const h = a.time.slice(0, 2);
    hours.set(h, (hours.get(h) || 0) + 1);
  }
  return {
    ticket: services.length ? servicesTotal / services.length : 0,
    visits: services.length,
    newClients: clients.filter((c) => {
      const d = (c.createdAt || "").slice(0, 10);
      return d >= start && d <= end;
    }).length,
    returning,
    firstTime: inPeriod.size - returning,
    weekdays: [...weekdays.slice(1), weekdays[0]], // de lunes a domingo
    topHours: [...hours]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([h, count]) => ({ hour: `${h}:00`, count })),
    appointments: appts.filter((a) => a.status !== "cancelled").length,
    noShows: appts.filter((a) => a.status === "noshow").length,
    cancellations: appts.filter((a) => a.status === "cancelled").length,
  };
}

function buildSummary(entries, expenses, start, end) {
  const rows = entries.filter(inRange(start, end));
  const groupBy = (key) => {
    const map = new Map();
    for (const r of rows) {
      if (!r[key]) continue;
      const g = map.get(r[key]) || { total: 0, count: 0 };
      g.total += r.amount;
      g.count += 1;
      map.set(r[key], g);
    }
    return map;
  };
  const days = [...groupBy("date")]
    .map(([date, g]) => ({ date, ...g }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const serviceBreakdown = [...groupBy("serviceType")]
    .map(([service_type, g]) => ({ service_type, ...g }))
    .sort((a, b) => b.total - a.total);
  return {
    start,
    end,
    ...totals(rows),
    days,
    serviceBreakdown,
    byMethod: sumPayments(rows),
    discountsTotal: rows.reduce((s, r) => s + (r.discounts || []).reduce((a, d) => a + d.amount, 0), 0),
    expensesTotal: totals(expenses.filter(inRange(start, end))).total,
  };
}

// ---------- export ----------

const yesNo = (v) => (v ? "Sí" : "No");

const EXPORTS = {
  ingresos: async () => ({
    rows: (await getAll("entries"))
      .sort((a, b) => (a.date === b.date ? byCreated(a, b) : a.date < b.date ? -1 : 1))
      .map((r) => {
        const split = paymentSplit(r);
        return {
          ...r,
          extras: (r.extras || []).join(", "),
          pago: payLabel(r.payMethod),
          efectivo: split.efectivo,
          transferencia: split.transferencia,
          descuentos: (r.discounts || []).map((d) => `${d.label} (-${d.amount})`).join(", "),
        };
      }),
    columns: {
      date: "Fecha",
      time: "Hora",
      name: "Clienta",
      serviceType: "Servicio",
      extras: "Extras",
      amount: "Cobrado",
      pago: "Forma de pago",
      efectivo: "Efectivo",
      transferencia: "Transferencia",
      descuentos: "Descuentos",
    },
  }),
  gastos: async () => ({
    rows: (await getAll("expenses")).sort((a, b) => (a.date === b.date ? byCreated(a, b) : a.date < b.date ? -1 : 1)),
    columns: { date: "Fecha", description: "Detalle", amount: "Monto" },
  }),
  clientas: async () => ({
    rows: (await getAll("clients"))
      .sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }))
      .map((c) => ({ ...c, createdAt: (c.createdAt || "").slice(0, 10) })),
    columns: { name: "Nombre", phone: "WhatsApp", service: "Servicio habitual", birthday: "Cumpleaños (MM-DD)", notes: "Notas", createdAt: "Alta" },
  }),
  turnos: async () => {
    const clients = new Map((await getAll("clients")).map((c) => [c.id, c]));
    return {
      rows: (await getAll("appointments"))
        .sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : 1))
        .map((a) => ({ ...a, name: clients.get(a.clientId)?.name || "", done: yesNo(a.entryId) })),
      columns: { date: "Fecha", time: "Hora", name: "Clienta", service: "Servicio", deposit: "Seña", done: "Vino" },
    };
  },
  giftcards: async () => {
    const today = todayStr();
    return {
      rows: (await getAll("giftcards"))
        .sort(byCreated)
        .map((g) => ({
          ...g,
          valor: g.kind === "amount" ? g.amount : g.service,
          saldo: g.kind === "amount" ? g.balance : "",
          estado: giftStatus(g, today),
          pago: g.paidMethod ? payLabel(g.paidMethod) : "Sin cobrar",
          alta: (g.createdAt || "").slice(0, 10),
        })),
      columns: {
        code: "Código",
        toName: "Para",
        from: "De parte de",
        valor: "Vale por",
        saldo: "Saldo",
        estado: "Estado",
        expires: "Vence",
        price: "Precio",
        pago: "Pago",
        alta: "Alta",
      },
    };
  },
};

// Excel en español usa ";" como separador. El BOM hace que respete los acentos.
const csvCell = (v) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// en el celu abre el menú de compartir (Guardar en Archivos, Drive, WhatsApp...);
// en la compu descarga el archivo
async function saveFile(blob, filename) {
  const file = new File([blob], filename, { type: blob.type });
  const touch = window.matchMedia?.("(pointer: coarse)").matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return true;
    } catch (err) {
      if (err.name === "AbortError") return false;
      // si compartir falla por otro motivo, se intenta la descarga común
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}

// para compartir la imagen de una gift card
export const shareFile = saveFile;

// ---------- backup ----------

// convierte "2025-03-01 14:22:11" (formato SQLite, en UTC) a ISO
const isoFrom = (v) => {
  if (!v) return stamp();
  const s = String(v);
  return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s) ? `${s.replace(" ", "T")}Z` : s;
};
const pick = (r, camel, snake) => (r[camel] !== undefined ? r[camel] : r[snake]);
const parseList = (v) => {
  if (Array.isArray(v)) return v;
  try {
    return JSON.parse(v || "[]");
  } catch {
    return [];
  }
};

// acepta tanto el backup nuevo como el que bajaba la versión con servidor
async function normalizeBackup(data) {
  if (!data || !Array.isArray(data.entries) || !Array.isArray(data.clients)) {
    fail("Ese archivo no es un backup de by Emi.");
  }
  const list = (name) => (Array.isArray(data[name]) ? data[name] : []);
  const entries = list("entries").map((r) => ({
    id: r.id || uid(),
    date: r.date,
    name: r.name || "Clienta",
    amount: Number(r.amount) || 0,
    time: r.time || "",
    serviceType: pick(r, "serviceType", "service_type") || "",
    extras: parseList(r.extras),
    clientId: r.clientId || null,
    kind: r.kind || "",
    payMethod: cleanMethod(r.payMethod),
    cashPart: Number(r.cashPart) || 0,
    deposit: Number(r.deposit) || 0,
    depositMethod: cleanDepositMethod(r.depositMethod),
    gross: Number(r.gross) || Number(r.amount) || 0,
    discounts: Array.isArray(r.discounts) ? r.discounts : [],
    createdAt: isoFrom(pick(r, "createdAt", "created_at")),
  }));
  const expenses = list("expenses").map((r) => ({
    id: r.id || uid(),
    date: r.date,
    description: r.description || "Gasto",
    amount: Number(r.amount) || 0,
    createdAt: isoFrom(pick(r, "createdAt", "created_at")),
  }));
  const clients = list("clients").map((r) => ({
    id: r.id || uid(),
    name: r.name || "",
    phone: r.phone || "",
    service: r.service || "",
    notes: r.notes || "",
    birthday: r.birthday || "",
    createdAt: isoFrom(pick(r, "createdAt", "created_at")),
  }));
  const appointments = list("appointments").map((r) => ({
    id: r.id || uid(),
    clientId: pick(r, "clientId", "client_id"),
    date: r.date,
    time: r.time || "",
    service: r.service || "",
    deposit: Number(r.deposit) || 0,
    depositMethod: cleanDepositMethod(r.depositMethod),
    status: ["noshow", "cancelled"].includes(r.status) ? r.status : "",
    forfeitEntryId: r.forfeitEntryId || null,
    entryId: pick(r, "entryId", "entry_id") || null,
    remindedAt: pick(r, "remindedAt", "reminded_at") || null,
    createdAt: isoFrom(pick(r, "createdAt", "created_at")),
  }));
  // el backup del servidor no traía las imágenes, solo el nombre del archivo
  const withData = list("photos").filter((p) => p.dataUrl);
  const photos = [];
  for (const p of withData) {
    photos.push({
      id: p.id || uid(),
      clientId: p.clientId,
      blob: await dataUrlToBlob(p.dataUrl),
      createdAt: isoFrom(p.createdAt),
    });
  }
  const config = Object.entries(data.config || {})
    .filter(([key]) => key in DEFAULTS)
    .map(([key, value]) => ({ key, value }));
  return {
    entries,
    expenses,
    clients,
    appointments,
    photos,
    giftcards: list("giftcards"),
    points: list("points"),
    config,
    skippedPhotos: list("photos").length - withData.length,
  };
}

// ---------- API ----------

export const api = {
  async authStatus() {
    const a = await getConfig("auth");
    const token = readSession();
    return { configured: !!a, valid: !!a && !!token && (await sha256(token)) === a.session };
  },
  async setupPassword(password) {
    if (await getConfig("auth")) fail("La clave ya está creada.");
    if (String(password || "").length < MIN_LENGTH) fail(`La clave tiene que tener al menos ${MIN_LENGTH} caracteres.`);
    await newSession(await makeAuth(String(password)));
  },
  async login(password) {
    if (!(await checkPassword(password))) fail("Clave incorrecta.");
    await newSession(await getConfig("auth"));
  },
  async logout() {
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {
      // idem
    }
  },
  async changePassword(current, next) {
    if (!(await checkPassword(current))) fail("La clave actual no es correcta.");
    if (String(next || "").length < MIN_LENGTH) fail(`La clave nueva tiene que tener al menos ${MIN_LENGTH} caracteres.`);
    await newSession(await makeAuth(String(next)));
  },

  // ----- caja -----
  async getEntries(date) {
    return (await getByIndex("entries", "date", date)).sort(byCreated).map(entryView);
  },
  async getDates() {
    const dates = new Set((await getAll("entries")).map((e) => e.date));
    return [...dates].sort().reverse();
  },
  // amount = precio del servicio. Si se usa un premio o una gift card, se descuenta
  // y lo que queda guardado como "amount" es la plata que realmente se cobró.
  async addEntry(date, { name, amount, time, serviceType, extras, appointmentId, clientId, payMethod, cashPart, rewardId, giftCardId }) {
    const gross = Number(amount);
    if (!gross || gross <= 0) fail("Monto invalido");
    const [loyalty, catalog] = await Promise.all([readConfig("loyalty"), readConfig("catalog")]);
    const reward = rewardId ? (loyalty.rewards || []).find((r) => r.id === rewardId) : null;
    if (rewardId && !reward) fail("Ese premio ya no existe");

    return tx(["entries", "appointments", "clients", "points", "giftcards"], "readwrite", async (s, d) => {
      const appt = appointmentId ? await d(s.appointments.get(appointmentId)) : null;
      // la ficha: la del turno, la elegida o la que tenga el mismo nombre
      let client = null;
      const wantedId = appt?.clientId || clientId;
      if (wantedId) client = await d(s.clients.get(wantedId));
      if (!client && name) client = (await d(s.clients.getAll())).find((c) => sameName(c.name, name)) || null;

      if (reward) {
        if (!client) fail("Para canjear un premio, el cobro tiene que ser de una clienta con ficha");
        const moves = await d(s.points.index("clientId").getAll(client.id));
        if (pointsBalance(moves, client.id) < reward.points) fail("No le alcanzan los puntos para ese premio");
      }
      const card = giftCardId ? await d(s.giftcards.get(giftCardId)) : null;
      if (giftCardId && (!card || giftStatus(card, todayStr()) !== "activa")) fail("Esa gift card ya no está activa");

      const { discounts, toCharge } = computeDiscounts({ gross, reward, giftCard: card, catalog });
      const deposit = appt ? Math.min(toCharge, Number(appt.deposit) || 0) : 0;
      const method = toCharge - deposit > 0 ? cleanMethod(payMethod) : "";
      const entry = {
        id: uid(),
        date,
        name: (client?.name || name || "Clienta").trim() || "Clienta",
        clientId: client?.id || null,
        amount: toCharge,
        gross,
        discounts,
        time: time || "",
        serviceType: serviceType || "",
        extras: Array.isArray(extras) ? extras : [],
        payMethod: method,
        cashPart: method === "mixto" ? Math.max(0, Number(cashPart) || 0) : 0,
        deposit,
        depositMethod: deposit ? cleanDepositMethod(appt.depositMethod) : "",
        kind: "",
        createdAt: stamp(),
      };
      s.entries.put(entry);
      // si viene de un turno ("Vino"), lo marca como atendido
      if (appt) s.appointments.put({ ...appt, entryId: entry.id });

      if (client && loyalty.enabled) {
        const earned = pointsFor(toCharge, loyalty);
        if (earned > 0) {
          s.points.put({ id: uid(), clientId: client.id, entryId: entry.id, date, points: earned, reason: `Visita: ${entry.serviceType || "servicio"}`, createdAt: stamp() });
        }
      }
      if (reward) {
        s.points.put({ id: uid(), clientId: client.id, entryId: entry.id, date, points: -reward.points, reason: `Canje: ${reward.name}`, createdAt: stamp() });
      }
      if (card) {
        const used = discounts.find((x) => x.type === "giftcard")?.amount || 0;
        s.giftcards.put({
          ...card,
          balance: card.kind === "amount" ? Math.max(0, (Number(card.balance) || 0) - used) : card.balance,
          usedAt: card.kind === "amount" ? card.usedAt || null : date,
          redemptions: [...(card.redemptions || []), { date, entryId: entry.id, amount: used }],
        });
      }
      return entryView(entry);
    });
  },
  // cambiar la forma de pago después de cargado el cobro
  async updateEntryPayment(id, { payMethod, cashPart, depositMethod }) {
    const entry = await get("entries", id);
    if (!entry) fail("Cobro no encontrado");
    const method = cleanMethod(payMethod);
    const updated = {
      ...entry,
      payMethod: method,
      cashPart: method === "mixto" ? Math.max(0, Number(cashPart) || 0) : 0,
      depositMethod: depositMethod !== undefined ? cleanDepositMethod(depositMethod) : entry.depositMethod || "",
    };
    await tx(["entries", "giftcards"], "readwrite", async (s, d) => {
      s.entries.put(updated);
      // si es la venta de una gift card, la tarjeta también registra cómo se pagó
      if (entry.kind === "giftcard" && entry.giftCardId) {
        const card = await d(s.giftcards.get(entry.giftCardId));
        if (card) s.giftcards.put({ ...card, paidMethod: method });
      }
    });
    return entryView(updated);
  },
  async deleteEntry(id) {
    await tx(["entries", "appointments", "points", "giftcards"], "readwrite", async (s, d) => {
      const entry = await d(s.entries.get(id));
      s.entries.delete(id);
      // el turno vuelve a quedar pendiente si se borra su cobro
      for (const appt of await d(s.appointments.index("entryId").getAll(id))) {
        s.appointments.put({ ...appt, entryId: null });
      }
      if (entry?.kind === "sena") {
        for (const appt of await d(s.appointments.getAll())) {
          if (appt.forfeitEntryId === id) s.appointments.put({ ...appt, forfeitEntryId: null });
        }
      }
      // se devuelven los puntos ganados y los canjeados con ese cobro
      for (const key of await d(s.points.index("entryId").getAllKeys(id))) s.points.delete(key);
      // y la gift card usada vuelve a tener saldo
      for (const card of await d(s.giftcards.getAll())) {
        const r = (card.redemptions || []).find((x) => x.entryId === id);
        if (r) {
          s.giftcards.put({
            ...card,
            balance: card.kind === "amount" ? (Number(card.balance) || 0) + r.amount : card.balance,
            usedAt: card.kind === "amount" ? card.usedAt || null : null,
            redemptions: card.redemptions.filter((x) => x.entryId !== id),
          });
        }
        if (entry?.kind === "giftcard" && card.saleEntryId === id) {
          s.giftcards.put({ ...card, saleEntryId: null, paidMethod: "" });
        }
      }
    });
  },

  async getExpenses(date) {
    return (await getByIndex("expenses", "date", date)).sort(byCreated).map(({ id, description, amount }) => ({ id, description, amount }));
  },
  async addExpense(date, body) {
    const amount = Number(body.amount);
    if (!amount || amount <= 0) fail("Monto invalido");
    const expense = { id: uid(), date, description: String(body.description || "").trim() || "Gasto", amount, createdAt: stamp() };
    await put("expenses", expense);
    return { id: expense.id, description: expense.description, amount };
  },
  deleteExpense: (id) => remove("expenses", id),

  getSplit: () => readConfig("split"),
  async saveSplit({ insumos, ganancia, otro, otroLabel, otroGoal, otroGoalSince }) {
    if (Number(insumos) + Number(ganancia) + Number(otro) !== 100) fail("Los porcentajes deben sumar 100");
    const current = await readConfig("split");
    return setConfig("split", {
      insumos: Number(insumos),
      ganancia: Number(ganancia),
      otro: Number(otro),
      otroLabel: otroLabel || "Otro",
      otroGoal: otroGoal !== undefined ? Number(otroGoal) || 0 : current.otroGoal || 0,
      otroGoalSince: otroGoalSince !== undefined ? otroGoalSince : current.otroGoalSince || null,
    });
  },
  // reinicia el progreso de la meta desde hoy
  resetGoal: async () => setConfig("split", { ...(await readConfig("split")), otroGoalSince: todayStr() }),

  async getSummary(range, date) {
    const [entries, expenses, appointments, clients] = await Promise.all(
      ["entries", "expenses", "appointments", "clients"].map(getAll)
    );
    const { start, end } = range === "week" ? getWeekRange(date) : getMonthRange(date);
    const prev = getPreviousRange(range, start);
    return {
      ...buildSummary(entries, expenses, start, end),
      stats: buildStats(entries.filter(inRange(start, end)), entries, appointments, clients, start, end),
      previous: { ...prev, ...totals(entries.filter(inRange(prev.start, prev.end))) },
    };
  },
  // total historico (o desde una fecha), para la barra de la meta
  getAllTime: async (since) => totals((await getAll("entries")).filter((e) => !since || e.date >= since)),

  // ----- configuracion -----
  getCatalog: () => readConfig("catalog"),
  async saveCatalog(catalog) {
    const cleanList = (list, withDuration) =>
      (Array.isArray(list) ? list : [])
        .map((item) => ({
          name: String(item.name || "").trim(),
          price: Math.max(0, Number(item.price) || 0),
          ...(withDuration ? { duration: Math.max(15, Number(item.duration) || 60) } : {}),
        }))
        .filter((item) => item.name);
    const services = cleanList(catalog.services, true);
    const extras = cleanList(catalog.extras, false);
    if (services.length === 0) fail("Tiene que haber al menos un servicio");
    const names = services.map((s) => s.name.toLowerCase());
    if (new Set(names).size !== names.length) fail("Hay servicios con el mismo nombre");
    return setConfig("catalog", { services, extras });
  },
  getAgendaConfig: () => readConfig("agenda"),
  async saveAgendaConfig({ start, end, daysOff }) {
    const validTime = (t) => /^\d{2}:\d{2}$/.test(t || "");
    if (!validTime(start) || !validTime(end) || start >= end) {
      fail("Revisá el horario: la entrada tiene que ser antes que la salida");
    }
    const days = (Array.isArray(daysOff) ? daysOff : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
    return setConfig("agenda", { start, end, daysOff: [...new Set(days)] });
  },
  getReminderConfig: () => readConfig("reminders"),
  async saveReminderConfig(body) {
    const days = Number(body.serviceDays);
    if (REMINDER_KEYS.some((k) => !String(body[k] || "").trim()) || !days || days < 1) fail("Completá los mensajes y los días");
    const out = { serviceDays: days };
    for (const k of REMINDER_KEYS) out[k] = String(body[k]);
    return setConfig("reminders", out);
  },

  // ----- clientas -----
  getClients: () => loadClients(),
  async addClient(body) {
    const client = { id: uid(), ...cleanClient(body), createdAt: stamp() };
    await put("clients", client);
    return (await loadClients(client.id))[0];
  },
  async updateClient(id, body) {
    const current = await get("clients", id);
    if (!current) fail("Clienta no encontrada");
    await put("clients", { ...current, ...cleanClient(body) });
    return (await loadClients(id))[0];
  },
  // borra tambien sus turnos y fotos
  async deleteClient(id) {
    const photoIds = await tx(["clients", "appointments", "photos", "points"], "readwrite", async (s, d) => {
      s.clients.delete(id);
      for (const key of await d(s.points.index("clientId").getAllKeys(id))) s.points.delete(key);
      for (const key of await d(s.appointments.index("clientId").getAllKeys(id))) s.appointments.delete(key);
      const keys = await d(s.photos.index("clientId").getAllKeys(id));
      for (const key of keys) s.photos.delete(key);
      return keys;
    });
    photoIds.forEach(forgetUrl);
  },
  // la imagen ya viene achicada (ver compressImage)
  async addPhoto(clientId, dataUrl) {
    if (!(await get("clients", clientId))) fail("Clienta no encontrada");
    if (!/^data:image\/jpeg;base64,/.test(dataUrl || "")) fail("Formato de imagen no soportado");
    const photo = { id: uid(), clientId, blob: await dataUrlToBlob(dataUrl), createdAt: stamp() };
    await put("photos", photo);
    urlFor(photo);
    return { id: photo.id, file: photo.id, createdAt: photo.createdAt };
  },
  async deletePhoto(id) {
    await remove("photos", id);
    forgetUrl(id);
  },

  // ----- turnos -----
  async getAppointments(from, to) {
    const [appts, clients] = await Promise.all([getAll("appointments"), getAll("clients")]);
    const byId = new Map(clients.map((c) => [c.id, c]));
    const list = appts
      .filter((a) => byId.has(a.clientId) && a.date >= (from || "0000-00-00") && a.date <= (to || "9999-99-99"))
      .sort((a, b) => (a.date === b.date ? (a.time < b.time ? -1 : a.time > b.time ? 1 : 0) : a.date < b.date ? -1 : 1));
    return Promise.all(list.map((a) => appointmentView(a, byId)));
  },
  addAppointment: (appt) => saveAppointment(null, appt),
  updateAppointment: (id, appt) => saveAppointment(id, appt),
  // marca que ya se mando el recordatorio
  async markReminded(id) {
    const appt = await get("appointments", id);
    if (!appt) fail("Turno no encontrado");
    const updated = { ...appt, remindedAt: new Date().toISOString() };
    await put("appointments", updated);
    return appointmentView(updated);
  },
  deleteAppointment: (id) => remove("appointments", id),

  getSalon: () => readConfig("salon"),
  async saveSalon(body) {
    const current = await readConfig("salon");
    const next = { ...current, ...body };
    return setConfig("salon", {
      phone: String(next.phone || "").trim(),
      alias: String(next.alias || "").trim(),
      depositDefault: Math.max(0, Number(next.depositDefault) || 0),
    });
  },

  // ----- insumos -----
  getStock: async () => (await readConfig("stock")).items || [],
  async saveStock(items) {
    const clean = (Array.isArray(items) ? items : [])
      .map((x) => ({
        id: x.id || uid(),
        name: String(x.name || "").trim(),
        qty: Math.max(0, Number(x.qty) || 0),
        min: Math.max(0, Number(x.min) || 0),
        unit: String(x.unit || "").trim(),
      }))
      .filter((x) => x.name);
    await setConfig("stock", { items: clean });
    return clean;
  },
  async adjustStock(id, delta) {
    const items = (await readConfig("stock")).items || [];
    const next = items.map((x) => (x.id === id ? { ...x, qty: Math.max(0, (Number(x.qty) || 0) + delta) } : x));
    await setConfig("stock", { items: next });
    return next;
  },

  // ----- faltas y cancelaciones -----
  // status: "" (normal) | "noshow" (no vino) | "cancelled" (canceló). Si se queda con la seña, se anota en la Caja.
  async setAppointmentStatus(id, status, { keepDeposit = false } = {}) {
    const clean = ["noshow", "cancelled"].includes(status) ? status : "";
    return tx(["appointments", "entries", "clients"], "readwrite", async (s, d) => {
      const appt = await d(s.appointments.get(id));
      if (!appt) fail("Turno no encontrado");
      if (appt.entryId && clean) fail("Ese turno ya está cobrado");
      let forfeitEntryId = appt.forfeitEntryId || null;
      if (forfeitEntryId && (!clean || !keepDeposit)) {
        s.entries.delete(forfeitEntryId);
        forfeitEntryId = null;
      }
      if (clean && keepDeposit && appt.deposit > 0 && !forfeitEntryId) {
        const client = await d(s.clients.get(appt.clientId));
        const entry = {
          id: uid(),
          date: todayStr(),
          time: new Date().toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }),
          createdAt: stamp(),
          name: client?.name || "Clienta",
          clientId: appt.clientId,
          amount: appt.deposit,
          gross: appt.deposit,
          discounts: [],
          serviceType: clean === "noshow" ? "Seña (no vino)" : "Seña (canceló)",
          extras: [],
          payMethod: "",
          cashPart: 0,
          deposit: appt.deposit,
          depositMethod: cleanDepositMethod(appt.depositMethod),
          kind: "sena",
        };
        s.entries.put(entry);
        forfeitEntryId = entry.id;
      }
      const updated = { ...appt, status: clean, forfeitEntryId };
      s.appointments.put(updated);
      const client = await d(s.clients.get(appt.clientId));
      return appointmentView(updated, new Map(client ? [[client.id, client]] : []));
    });
  },

  // ----- puntos -----
  getLoyalty: () => readConfig("loyalty"),
  async saveLoyalty({ enabled, perVisit, amountEvery, amountPoints, rewards }) {
    const types = ["percent", "fixed", "service", "other"];
    const list = (Array.isArray(rewards) ? rewards : [])
      .map((r) => ({
        id: r.id || uid(),
        name: String(r.name || "").trim(),
        points: Math.max(1, Math.round(Number(r.points) || 0)),
        type: types.includes(r.type) ? r.type : "other",
        value: Math.max(0, Number(r.value) || 0),
        service: String(r.service || ""),
      }))
      .filter((r) => r.name);
    for (const r of list) {
      if (r.type === "percent" && (r.value <= 0 || r.value > 100)) fail(`"${r.name}": el descuento tiene que ser entre 1 y 100%`);
      if (r.type === "fixed" && r.value <= 0) fail(`"${r.name}": poné cuánta plata descuenta`);
      if (r.type === "service" && !r.service) fail(`"${r.name}": elegí qué servicio regala`);
    }
    return setConfig("loyalty", {
      enabled: !!enabled,
      perVisit: Math.max(0, Math.round(Number(perVisit) || 0)),
      amountEvery: Math.max(0, Math.round(Number(amountEvery) || 0)),
      amountPoints: Math.max(0, Math.round(Number(amountPoints) || 0)),
      rewards: list,
    });
  },
  async getPointsHistory(clientId) {
    return (await getByIndex("points", "clientId", clientId)).sort((a, b) => byCreated(b, a));
  },
  // sumar o restar puntos a mano (con un motivo)
  async adjustPoints(clientId, points, reason) {
    const n = Math.round(Number(points) || 0);
    if (!n) fail("Poné cuántos puntos");
    if (!(await get("clients", clientId))) fail("Clienta no encontrada");
    const move = { id: uid(), clientId, entryId: null, date: todayStr(), points: n, reason: String(reason || "").trim() || (n > 0 ? "Puntos de regalo" : "Ajuste"), createdAt: stamp() };
    await put("points", move);
    return move;
  },
  // canje desde la ficha (por ejemplo un regalo que no es descuento)
  async redeemReward(clientId, rewardId) {
    const loyalty = await readConfig("loyalty");
    const reward = (loyalty.rewards || []).find((r) => r.id === rewardId);
    if (!reward) fail("Ese premio ya no existe");
    return tx("points", "readwrite", async (s, d) => {
      const moves = await d(s.points.index("clientId").getAll(clientId));
      if (pointsBalance(moves, clientId) < reward.points) fail("No le alcanzan los puntos");
      const move = { id: uid(), clientId, entryId: null, date: todayStr(), points: -reward.points, reason: `Canje: ${reward.name}`, createdAt: stamp() };
      s.points.put(move);
      return move;
    });
  },
  deletePointsMove: (id) => remove("points", id),

  // ----- gift cards -----
  async getGiftCards() {
    const [cards, clients] = await Promise.all([getAll("giftcards"), getAll("clients")]);
    const byId = new Map(clients.map((c) => [c.id, c]));
    const today = todayStr();
    return cards
      .sort((a, b) => byCreated(b, a))
      .map((g) => {
        const c = byId.get(g.clientId);
        return {
          ...g,
          toName: c ? c.name : g.toName,
          phone: c ? c.phone : "",
          hasClient: !!c,
          used: usedOf(g),
          status: giftStatus(g, today),
        };
      });
  },
  // crea o edita. Si es para una clienta nueva, le arma la ficha. Si se la pagaron, anota el cobro en la Caja.
  async saveGiftCard(id, body) {
    const kind = body.kind === "amount" ? "amount" : "service";
    const amount = Math.max(0, Number(body.amount) || 0);
    const service = String(body.service || "").trim();
    if (kind === "amount" && amount <= 0) fail("Poné el monto de la gift card");
    if (kind === "service" && !service) fail("Elegí por qué servicio vale");
    if (!body.clientId && !String(body.newClient?.name || "").trim()) fail("Elegí para quién es");
    const paidMethod = PAY_KEYS.includes(body.paidMethod) ? body.paidMethod : "";
    const price = Math.max(0, Number(body.price) || 0);
    if (paidMethod && price <= 0) fail("Poné cuánto te pagaron por la gift card");
    const expires = /^\d{4}-\d{2}-\d{2}$/.test(body.expires || "") ? body.expires : "";

    return tx(["giftcards", "clients", "entries"], "readwrite", async (s, d) => {
      const current = id ? await d(s.giftcards.get(id)) : null;
      if (id && !current) fail("Gift card no encontrada");

      let client;
      if (body.clientId) {
        client = await d(s.clients.get(body.clientId));
        if (!client) fail("Clienta no encontrada");
      } else {
        client = { id: uid(), ...cleanClient({ name: body.newClient.name, phone: body.newClient.phone }), createdAt: stamp() };
        s.clients.put(client);
      }

      const taken = new Set((await d(s.giftcards.getAll())).map((g) => g.code));
      const used = current ? usedOf(current) : 0;
      const card = {
        id: id || uid(),
        code: current?.code || newCode(taken),
        createdAt: current?.createdAt || stamp(),
        redemptions: current?.redemptions || [],
        usedAt: current?.usedAt || null,
        saleEntryId: current?.saleEntryId || null,
        clientId: client.id,
        toName: client.name,
        from: String(body.from || "").trim(),
        message: String(body.message || "").trim(),
        kind,
        service: kind === "service" ? service : "",
        amount: kind === "amount" ? amount : 0,
        balance: kind === "amount" ? Math.max(0, amount - used) : 0,
        expires,
        design: String(body.design || "rosa"),
        paidMethod,
        price: paidMethod ? price : 0,
      };

      // el cobro de la venta en la Caja
      const sale = card.saleEntryId ? await d(s.entries.get(card.saleEntryId)) : null;
      if (paidMethod) {
        const entry = {
          id: sale?.id || uid(),
          date: sale?.date || todayStr(),
          time: sale?.time || new Date().toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }),
          createdAt: sale?.createdAt || stamp(),
          name: `Gift card para ${client.name}`,
          clientId: null,
          amount: price,
          gross: price,
          discounts: [],
          serviceType: "Gift card",
          extras: [],
          payMethod: paidMethod,
          cashPart: paidMethod === "mixto" ? sale?.cashPart || 0 : 0,
          deposit: 0,
          depositMethod: "",
          kind: "giftcard",
          giftCardId: card.id,
        };
        s.entries.put(entry);
        card.saleEntryId = entry.id;
      } else if (sale) {
        s.entries.delete(sale.id);
        card.saleEntryId = null;
      }
      s.giftcards.put(card);
      return { ...card, newClientId: body.clientId ? null : client.id };
    });
  },
  // borra la gift card y, si se había cobrado, también ese cobro de la Caja
  async deleteGiftCard(id) {
    await tx(["giftcards", "entries"], "readwrite", async (s, d) => {
      const card = await d(s.giftcards.get(id));
      if (card?.saleEntryId) s.entries.delete(card.saleEntryId);
      s.giftcards.delete(id);
    });
  },
  // marcarla como usada (o deshacerlo) sin pasar por la Caja
  async setGiftCardUsed(id, used) {
    const card = await get("giftcards", id);
    if (!card) fail("Gift card no encontrada");
    const today = todayStr();
    let updated;
    if (card.kind === "amount") {
      const redemptions = used
        ? [...(card.redemptions || []), { date: today, entryId: null, amount: card.balance, manual: true }]
        : (card.redemptions || []).filter((r) => !r.manual);
      updated = { ...card, redemptions, balance: Math.max(0, card.amount - usedOf({ redemptions })) };
    } else {
      updated = {
        ...card,
        usedAt: used ? today : null,
        redemptions: used ? card.redemptions || [] : (card.redemptions || []).filter((r) => !r.manual),
      };
      if (used && !updated.redemptions.length) updated.redemptions = [{ date: today, entryId: null, amount: 0, manual: true }];
    }
    await put("giftcards", updated);
    return updated;
  },

  // ----- backup -----
  async exportCsv(table) {
    const { rows, columns } = await EXPORTS[table]();
    const keys = Object.keys(columns);
    const lines = [keys.map((k) => csvCell(columns[k])).join(";"), ...rows.map((r) => keys.map((k) => csvCell(r[k])).join(";"))];
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    return saveFile(blob, `byemi-${table}.csv`);
  },
  // copia completa, con las fotos y sin la clave
  async exportBackup() {
    const [entries, expenses, clients, appointments, photos, config, giftcards, points] = await Promise.all(
      STORES.map(getAll)
    );
    const backup = {
      app: "byemi",
      version: 2,
      exportedAt: new Date().toISOString(),
      entries,
      expenses,
      clients,
      appointments,
      photos: await Promise.all(
        photos.map(async ({ blob, ...p }) => ({ ...p, dataUrl: await blobToDataUrl(blob) }))
      ),
      config: Object.fromEntries(config.filter((c) => c.key in DEFAULTS).map((c) => [c.key, c.value])),
      giftcards,
      points,
    };
    const blob = new Blob([JSON.stringify(backup)], { type: "application/json" });
    const saved = await saveFile(blob, `byemi-backup-${todayStr()}.json`);
    if (saved) await setConfig("lastBackup", backup.exportedAt);
    return saved;
  },
  // reemplaza todos los datos del celular por los del archivo (la clave no se toca)
  async importBackup(file) {
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch {
      fail("No se pudo leer el archivo.");
    }
    const b = await normalizeBackup(data);
    await tx(STORES, "readwrite", (s) => {
      for (const name of ["entries", "expenses", "clients", "appointments", "photos", "giftcards", "points"]) {
        s[name].clear();
        for (const row of b[name]) s[name].put(row);
      }
      for (const row of b.config) s.config.put(row);
    });
    [...photoUrls.keys()].forEach(forgetUrl);
    return { clients: b.clients.length, entries: b.entries.length, skippedPhotos: b.skippedPhotos };
  },
  async getBackupInfo() {
    const [lastBackup, entries, clients] = await Promise.all([
      getConfig("lastBackup"),
      tx("entries", "readonly", (s, d) => d(s.entries.count())),
      tx("clients", "readonly", (s, d) => d(s.clients.count())),
    ]);
    return { lastBackup, hasData: entries + clients > 0 };
  },
};
