import React, { useEffect, useMemo, useState } from "react";
import { api } from "./api";
import { addDays, freeGaps, makeLink, parseDate, startTimes, toWhatsAppNumber, TURNOS_HASH } from "./utils";

const RANGES = [
  { days: 7, label: "Esta semana" },
  { days: 14, label: "2 semanas" },
  { days: 21, label: "3 semanas" },
];

// Arma el link con los horarios libres de los próximos días, para mandar o poner en Instagram.
// Es una foto del momento: si se llena la agenda, se manda uno nuevo.
export default function ShareSlots({ today, catalog, agendaCfg, salon, setSalon, flash, onClose }) {
  const [days, setDays] = useState(14);
  const [appts, setAppts] = useState(null);
  const [picked, setPicked] = useState(() => catalog.services.map((s) => s.name));
  const [showPrices, setShowPrices] = useState(() => catalog.services.some((s) => s.price > 0));
  const [phoneDraft, setPhoneDraft] = useState("");

  useEffect(() => {
    api
      .getAppointments(today, addDays(today, 30))
      .then(setAppts)
      .catch(() => flash("No se pudo leer la agenda."));
  }, [today, flash]);

  const services = catalog.services.filter((s) => picked.includes(s.name));
  const minLength = Math.max(30, Math.min(...services.map((s) => s.duration || 60)));

  const gaps = useMemo(() => {
    if (!appts || !services.length) return [];
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes() + 60; // al menos una hora de aviso
    const out = [];
    for (let i = 0; i < days; i++) {
      const date = addDays(today, i);
      if (agendaCfg.daysOff.includes(parseDate(date).getDay())) continue;
      const items = appts.filter((a) => a.date === date);
      const g = freeGaps({ date, items, agendaCfg, catalog, today, nowMin, minLength });
      if (g.length) out.push([date, g]);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appts, days, picked, agendaCfg, catalog, today]);

  const slotCount = gaps.reduce(
    (sum, [, g]) => sum + startTimes(g, Math.min(...services.map((s) => s.duration || 60))).length,
    0
  );

  const link = makeLink(TURNOS_HASH, {
    w: toWhatsAppNumber(salon.phone) || undefined,
    t: today,
    s: services.map((s) => [s.name, s.duration || 60, showPrices ? s.price || 0 : 0]),
    g: gaps,
  });
  const text = `¡Hola! 💅 Estos son mis horarios libres. Elegí el que te quede mejor y me escribís desde ahí: ${link}`;
  const wa = `https://wa.me/?text=${encodeURIComponent(text)}`;

  const toggle = (name) =>
    setPicked((p) => (p.includes(name) ? p.filter((x) => x !== name) : [...p, name]));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      flash("Link copiado. Pegalo en tu bio de Instagram o donde quieras.");
    } catch {
      window.prompt("Copiá el link:", link);
    }
  };

  const savePhone = async () => {
    if (!phoneDraft.trim()) return flash("Poné tu número de WhatsApp.");
    try {
      setSalon(await api.saveSalon({ phone: phoneDraft }));
    } catch {
      flash("No se pudo guardar.");
    }
  };

  return (
    <div className="sheetBackdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Mandar horarios libres">
        <div className="sheetHandle" aria-hidden="true" />
        <div className="cardHeader">
          <h2 className="h2">Mandar mis horarios libres</h2>
          <button type="button" className="linkBtn" onClick={onClose}>Cerrar</button>
        </div>
        <p className="hint" style={{ marginTop: -6 }}>
          La clienta abre el link, elige servicio, día y hora, y te escribe por WhatsApp con el turno ya armado. Vos lo confirmás y lo agendás.
        </p>

        {!salon.phone && (
          <div className="perksBox" style={{ marginTop: 12 }}>
            <div className="fieldLabel">Primero, tu WhatsApp (ahí te van a escribir)</div>
            <div className="form" style={{ marginBottom: 0 }}>
              <input className="input" type="tel" inputMode="tel" placeholder="Ej: 11 2345 6789" value={phoneDraft} onChange={(e) => setPhoneDraft(e.target.value)} />
              <button type="button" className="secondaryBtn" onClick={savePhone}>Guardar</button>
            </div>
          </div>
        )}

        <div className="field" style={{ marginTop: 14 }}>
          <span className="fieldLabel">Qué días mostrar</span>
          <div className="segmented" style={{ marginBottom: 0 }}>
            {RANGES.map((r) => (
              <button key={r.days} type="button" className={`segBtn ${days === r.days ? "segActive" : ""}`} onClick={() => setDays(r.days)}>
                {r.label}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="fieldLabel">Qué servicios</span>
          <div className="chipRow">
            {catalog.services.map((s) => (
              <button key={s.name} type="button" className={`chip ${picked.includes(s.name) ? "chipActive" : ""}`} onClick={() => toggle(s.name)}>
                {s.name}
              </button>
            ))}
          </div>
        </div>

        <label className="switch" style={{ marginBottom: 12 }}>
          <input type="checkbox" checked={showPrices} onChange={(e) => setShowPrices(e.target.checked)} />
          <span>Mostrar precios</span>
        </label>

        <div className={`slotSummary ${slotCount ? "" : "slotSummaryEmpty"}`}>
          {appts === null
            ? "Calculando…"
            : !services.length
              ? "Elegí al menos un servicio."
              : slotCount
                ? `Se van a ver ${gaps.length} ${gaps.length === 1 ? "día" : "días"} con horarios libres.`
                : "No tenés horarios libres en esos días."}
        </div>

        <div className="shareActions">
          <a className={`primaryBtn shareMain ${!salon.phone || !services.length ? "isDisabled" : ""}`} href={wa} target="_blank" rel="noreferrer">
            Mandar por WhatsApp
          </a>
          <div className="shareRow">
            <button type="button" className="secondaryBtn" onClick={copy} disabled={!salon.phone || !services.length}>Copiar link</button>
            <a className="secondaryBtn shareLinkBtn" href={link} target="_blank" rel="noreferrer">Ver cómo se ve</a>
          </div>
        </div>
        <p className="hint" style={{ marginTop: 8 }}>
          El link muestra los horarios libres de hoy. Cuando se te llene la agenda, mandá uno nuevo.
        </p>
      </div>
    </div>
  );
}
