export const toLocalDateStr = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

export const parseDate = (dateStr) => {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export const fmtMoney = (n) => "$" + Math.round(n || 0).toLocaleString("es-AR");

export const fmtDateLabel = (dateStr) =>
  parseDate(dateStr).toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" });

export const fmtShortDate = (dateStr) =>
  parseDate(dateStr).toLocaleDateString("es-AR", { weekday: "short", day: "numeric", month: "short" });

// dias enteros entre dos fechas YYYY-MM-DD (b - a)
export const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 86400000);

export const addDays = (dateStr, n) => {
  const d = parseDate(dateStr);
  d.setDate(d.getDate() + n);
  return toLocalDateStr(d);
};

export const lastVisitLabel = (lastVisit, today) => {
  if (!lastVisit) return "Sin visitas registradas";
  const days = daysBetween(lastVisit, today);
  if (days <= 0) return "Vino hoy";
  if (days === 1) return "Vino ayer";
  if (days < 14) return `Vino hace ${days} días`;
  return `Vino hace ${Math.floor(days / 7)} semanas`;
};

export const DEFAULT_CATALOG = {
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
};

export const DEFAULT_AGENDA = { start: "09:00", end: "19:00", daysOff: [0] };

// precio sugerido: servicio + extras (0 si no hay precios cargados)
export const suggestedPrice = (catalog, service, extras = []) => {
  const s = catalog.services.find((x) => x.name === service);
  const extrasTotal = extras.reduce(
    (sum, name) => sum + (catalog.extras.find((x) => x.name === name)?.price || 0),
    0
  );
  return (s?.price || 0) + extrasTotal;
};

export const serviceDuration = (catalog, service) =>
  catalog.services.find((x) => x.name === service)?.duration || 90;

// ---------- horas ----------

export const timeToMin = (t) => {
  const [h, m] = String(t || "0:0").split(":").map(Number);
  return h * 60 + m;
};
export const minToTime = (min) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

// lunes de la semana que contiene la fecha
export const weekStart = (dateStr) => {
  const d = parseDate(dateStr);
  const day = d.getDay();
  d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
  return toLocalDateStr(d);
};

// ---------- cumpleaños (MM-DD) ----------

export const MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

export const fmtBirthday = (mmdd) => {
  if (!mmdd) return "";
  const [m, d] = mmdd.split("-").map(Number);
  return `${d} de ${MONTHS[m - 1]}`;
};

// dias que faltan para el proximo cumple (0 = hoy)
export const daysToBirthday = (mmdd, today) => {
  if (!mmdd) return null;
  const [m, d] = mmdd.split("-").map(Number);
  const t = parseDate(today);
  let next = new Date(t.getFullYear(), m - 1, d);
  if (next < t) next = new Date(t.getFullYear() + 1, m - 1, d);
  return Math.round((next - t) / 86400000);
};

// ---------- fotos ----------

// achica la foto en el celu antes de subirla (lado mayor 1400px, JPEG)
export async function compressImage(file, maxSide = 1400, quality = 0.82) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas.toDataURL("image/jpeg", quality);
}

// arma el numero para wa.me. Asume Argentina si no trae codigo de pais.
export const toWhatsAppNumber = (phone) => {
  let digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("54")) return digits;
  if (digits.startsWith("0")) digits = digits.slice(1);
  return digits.length === 10 ? `549${digits}` : digits;
};

export const whatsAppLink = (phone, text) => {
  const num = toWhatsAppNumber(phone);
  const query = text ? `?text=${encodeURIComponent(text)}` : "";
  return num ? `https://wa.me/${num}${query}` : "";
};

export const fillTemplate = (template, vars) =>
  template.replace(/\{(\w+)\}/g, (match, key) => (vars[key] !== undefined ? vars[key] : match));

export const firstName = (name) => String(name || "").trim().split(/\s+/)[0];

// ---------- forma de pago ----------

export const PAY_METHODS = [
  { key: "efectivo", label: "Efectivo", short: "Efectivo" },
  { key: "transferencia", label: "Transferencia", short: "Transf." },
  { key: "mixto", label: "Las dos", short: "Efvo. + transf." },
];

export const payLabel = (method, short = false) => {
  const m = PAY_METHODS.find((x) => x.key === method);
  return m ? (short ? m.short : m.label) : "Sin indicar";
};

// reparte lo cobrado en efectivo / transferencia / sin indicar.
// La seña se pagó aparte (cuando se agendó el turno), con su propia forma de pago.
export function paymentSplit(entry) {
  const out = { efectivo: 0, transferencia: 0, sinIndicar: 0 };
  const amount = Number(entry.amount) || 0;
  const deposit = Math.min(amount, Number(entry.deposit) || 0);
  const addTo = (method, value) => {
    if (value <= 0) return;
    if (method === "efectivo" || method === "transferencia") out[method] += value;
    else out.sinIndicar += value;
  };
  addTo(entry.depositMethod, deposit);
  const rest = amount - deposit;
  if (entry.payMethod === "mixto") {
    const cash = Math.min(rest, Math.max(0, Number(entry.cashPart) || 0));
    addTo("efectivo", cash);
    addTo("transferencia", rest - cash);
  } else {
    addTo(entry.payMethod, rest);
  }
  return out;
}

export function sumPayments(entries) {
  const total = { efectivo: 0, transferencia: 0, sinIndicar: 0 };
  for (const e of entries) {
    const s = paymentSplit(e);
    total.efectivo += s.efectivo;
    total.transferencia += s.transferencia;
    total.sinIndicar += s.sinIndicar;
  }
  return total;
}

// ---------- puntos ----------

export const DEFAULT_LOYALTY = {
  enabled: true,
  perVisit: 10,
  amountEvery: 1000,
  amountPoints: 1,
  rewards: [
    { id: "r1", name: "10% de descuento", points: 100, type: "percent", value: 10, service: "" },
    { id: "r2", name: "Extra de regalo", points: 150, type: "other", value: 0, service: "" },
    { id: "r3", name: "Service gratis", points: 400, type: "service", value: 0, service: "Kapping" },
  ],
};

export const REWARD_TYPES = [
  { key: "percent", label: "Descuento %" },
  { key: "fixed", label: "Descuento $" },
  { key: "service", label: "Servicio gratis" },
  { key: "other", label: "Otro regalo" },
];

// puntos que suma un cobro: fijos por visita + por cada $X que paga
export const pointsFor = (amount, loyalty) => {
  if (!loyalty?.enabled) return 0;
  const every = Number(loyalty.amountEvery) || 0;
  const perAmount = every > 0 ? Math.floor((Number(amount) || 0) / every) * (Number(loyalty.amountPoints) || 0) : 0;
  return Math.max(0, (Number(loyalty.perVisit) || 0) + perAmount);
};

export const rewardDetail = (r) => {
  if (r.type === "percent") return `${r.value}% off`;
  if (r.type === "fixed") return `${fmtMoney(r.value)} off`;
  if (r.type === "service") return `${r.service || "Servicio"} gratis`;
  return "Regalo";
};

// ---------- gift cards ----------

export const GIFT_DESIGNS = [
  { key: "rosa", label: "Rosa", colors: ["#F9C9D6", "#F4A7BE", "#FDE3EA"], ink: "#3E2431", accent: "#C8436A" },
  { key: "lila", label: "Lila", colors: ["#DCCDF6", "#B9A2EE", "#EFE8FC"], ink: "#2E2250", accent: "#6E53B8" },
  { key: "durazno", label: "Durazno", colors: ["#FFDCC7", "#F9B9A0", "#FFEFE4"], ink: "#4A2A1E", accent: "#B85A36" },
  { key: "menta", label: "Menta", colors: ["#CDEEDF", "#9FD9C0", "#E9F8F1"], ink: "#1F3D31", accent: "#2F7D5B" },
  { key: "noche", label: "Noche", colors: ["#3E2431", "#6E3A55", "#8E4E6E"], ink: "#FFF5F7", accent: "#F9C9D6" },
];

export const giftDesign = (key) => GIFT_DESIGNS.find((d) => d.key === key) || GIFT_DESIGNS[0];

export const giftValueLabel = (g) => (g.kind === "amount" ? fmtMoney(g.amount) : g.service || "Un servicio");

// activa | usada | vencida
export const giftStatus = (g, today) => {
  if (g.kind === "amount" ? (Number(g.balance) || 0) <= 0 : !!g.usedAt) return "usada";
  if (g.expires && g.expires < today) return "vencida";
  return "activa";
};

export const fmtDateNumeric = (dateStr) => (dateStr ? parseDate(dateStr).toLocaleDateString("es-AR") : "");

// ---------- descuentos al cobrar ----------

// Lo que se descuenta del precio por un premio de puntos y/o una gift card.
// "gross" es el precio del servicio; lo que queda es lo que se cobra en plata.
export function computeDiscounts({ gross, reward, giftCard, catalog }) {
  const price = Math.max(0, Number(gross) || 0);
  let left = price;
  const discounts = [];
  const servicePrice = (name) => catalog.services.find((s) => s.name === name)?.price || 0;

  if (reward) {
    let off = 0;
    if (reward.type === "percent") off = Math.round((price * (Number(reward.value) || 0)) / 100);
    else if (reward.type === "fixed") off = Number(reward.value) || 0;
    else if (reward.type === "service") off = servicePrice(reward.service) || price;
    off = Math.min(left, Math.max(0, off));
    left -= off;
    discounts.push({ type: "reward", refId: reward.id, label: `Premio: ${reward.name}`, amount: off });
  }
  if (giftCard) {
    const off =
      giftCard.kind === "amount"
        ? Math.min(left, Number(giftCard.balance) || 0)
        : Math.min(left, servicePrice(giftCard.service) || left);
    left -= off;
    discounts.push({ type: "giftcard", refId: giftCard.id, label: `Gift card ${giftCard.code}`, amount: off });
  }
  return { discounts, toCharge: left, discountTotal: price - left };
}

// ---------- link de la gift card ----------
// La app no tiene servidor: los datos de la tarjeta viajan dentro del link, después del "#".
// Esa parte nunca se manda a ningún servidor; solo la lee el celular que abre el link.

export const GIFT_HASH = "#regalo=";

const toBase64Url = (text) => {
  const bin = Array.from(new TextEncoder().encode(text), (b) => String.fromCharCode(b)).join("");
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromBase64Url = (str) => {
  const bin = atob(str.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

export function giftLink(card, salonPhone, origin = window.location.origin) {
  const data = {
    n: card.toName,
    k: card.kind,
    s: card.kind === "service" ? card.service : undefined,
    a: card.kind === "amount" ? card.amount : undefined,
    c: card.code,
    m: card.message || undefined,
    f: card.from || undefined,
    e: card.expires || undefined,
    d: card.design,
    w: toWhatsAppNumber(salonPhone) || undefined,
  };
  return `${origin}/${GIFT_HASH}${toBase64Url(JSON.stringify(data))}`;
}

export function readGiftLink(hash) {
  if (!hash || !hash.startsWith(GIFT_HASH)) return null;
  try {
    const d = JSON.parse(fromBase64Url(hash.slice(GIFT_HASH.length)));
    if (!d || !d.n || !d.c) return null;
    return {
      toName: String(d.n),
      kind: d.k === "amount" ? "amount" : "service",
      service: String(d.s || ""),
      amount: Number(d.a) || 0,
      code: String(d.c),
      message: String(d.m || ""),
      from: String(d.f || ""),
      expires: /^\d{4}-\d{2}-\d{2}$/.test(d.e || "") ? d.e : "",
      design: String(d.d || "rosa"),
      salonWhatsApp: String(d.w || "").replace(/\D/g, ""),
    };
  } catch {
    return null;
  }
}
