import React, { useState, useEffect, useRef } from "react";
import { api } from "./api";
import { fmtMoney, REWARD_TYPES, rewardDetail } from "./utils";

const WEEKDAYS = [
  { n: 1, label: "Lun" },
  { n: 2, label: "Mar" },
  { n: 3, label: "Mié" },
  { n: 4, label: "Jue" },
  { n: 5, label: "Vie" },
  { n: 6, label: "Sáb" },
  { n: 0, label: "Dom" },
];

const EXPORTS = [
  { key: "ingresos", label: "Ingresos" },
  { key: "gastos", label: "Gastos" },
  { key: "clientas", label: "Clientas" },
  { key: "turnos", label: "Turnos" },
  { key: "giftcards", label: "Gift cards" },
];

export default function Ajustes({ catalog, setCatalog, agendaCfg, setAgendaCfg, loyalty, setLoyalty, salon, setSalon, flash, onLogout }) {
  return (
    <>
      <div className="sectionIntro">
        <h2 className="sectionTitle">Ajustes</h2>
        <p className="sectionSub">Copias de seguridad, precios, puntos, horario y clave.</p>
      </div>
      <Backup flash={flash} />
      <PriceList catalog={catalog} setCatalog={setCatalog} flash={flash} />
      <Loyalty loyalty={loyalty} setLoyalty={setLoyalty} catalog={catalog} flash={flash} />
      <SalonData salon={salon} setSalon={setSalon} flash={flash} />
      <WorkHours agendaCfg={agendaCfg} setAgendaCfg={setAgendaCfg} flash={flash} />
      <Password flash={flash} onLogout={onLogout} />
    </>
  );
}

function PriceList({ catalog, setCatalog, flash }) {
  const [draft, setDraft] = useState(catalog);
  useEffect(() => setDraft(catalog), [catalog]);

  const update = (kind, i, patch) =>
    setDraft((d) => ({ ...d, [kind]: d[kind].map((item, j) => (j === i ? { ...item, ...patch } : item)) }));
  const remove = (kind, i) => setDraft((d) => ({ ...d, [kind]: d[kind].filter((_, j) => j !== i) }));
  const add = (kind) =>
    setDraft((d) => ({
      ...d,
      [kind]: [...d[kind], kind === "services" ? { name: "", price: 0, duration: 90 } : { name: "", price: 0 }],
    }));

  const save = async () => {
    try {
      setCatalog(await api.saveCatalog(draft));
      flash("Precios guardados.");
    } catch (err) {
      flash(err.message || "No se pudieron guardar los precios.");
    }
  };

  const numberInput = (value, onChange, label, width = 96) => (
    <input
      className="smallInput"
      style={{ width }}
      type="number"
      min="0"
      inputMode="numeric"
      value={value || ""}
      placeholder="0"
      onChange={(e) => onChange(Number(e.target.value))}
      aria-label={label}
    />
  );

  return (
    <div className="card">
      <div className="cardHeader">
        <h2 className="h2">Lista de precios</h2>
      </div>
      <p className="hint" style={{ marginTop: -6 }}>
        Con precios cargados, el monto de la Caja se completa solo. La duración se usa para ver los horarios libres de la Agenda.
      </p>

      <div className="fieldLabel" style={{ marginTop: 14 }}>Servicios</div>
      <div className="priceHead" aria-hidden="true">
        <span>Nombre</span><span>Precio $</span><span>Min.</span><span />
      </div>
      {draft.services.map((s, i) => (
        <div key={i} className="priceRow">
          <input
            className="labelInput"
            value={s.name}
            placeholder="Nombre del servicio"
            onChange={(e) => update("services", i, { name: e.target.value })}
            aria-label="Nombre del servicio"
          />
          {numberInput(s.price, (v) => update("services", i, { price: v }), `Precio de ${s.name}`)}
          {numberInput(s.duration, (v) => update("services", i, { duration: v }), `Duración de ${s.name} en minutos`, 60)}
          <button className="iconBtn" onClick={() => remove("services", i)} aria-label={`Quitar ${s.name}`}>×</button>
        </div>
      ))}
      <button className="linkBtn" onClick={() => add("services")}>+ Agregar servicio</button>

      <div className="fieldLabel" style={{ marginTop: 18 }}>Extras</div>
      {draft.extras.map((x, i) => (
        <div key={i} className="priceRow priceRowExtra">
          <input
            className="labelInput"
            value={x.name}
            placeholder="Nombre del extra"
            onChange={(e) => update("extras", i, { name: e.target.value })}
            aria-label="Nombre del extra"
          />
          {numberInput(x.price, (v) => update("extras", i, { price: v }), `Precio de ${x.name}`)}
          <button className="iconBtn" onClick={() => remove("extras", i)} aria-label={`Quitar ${x.name}`}>×</button>
        </div>
      ))}
      <button className="linkBtn" onClick={() => add("extras")}>+ Agregar extra</button>

      <div className="formActions" style={{ marginTop: 14 }}>
        <button className="primaryBtn" onClick={save}>Guardar precios</button>
      </div>
    </div>
  );
}

function SalonData({ salon, setSalon, flash }) {
  const [draft, setDraft] = useState(salon);
  useEffect(() => setDraft(salon), [salon]);
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));

  const save = async (e) => {
    e.preventDefault();
    try {
      setSalon(await api.saveSalon(draft));
      flash("Datos guardados.");
    } catch {
      flash("No se pudo guardar.");
    }
  };

  return (
    <form className="card" onSubmit={save}>
      <div className="cardHeader">
        <h2 className="h2">Datos del salón</h2>
      </div>
      <label className="field">
        <span className="fieldLabel">Tu WhatsApp</span>
        <input className="input" type="tel" inputMode="tel" placeholder="Ej: 11 2345 6789" value={draft.phone} onChange={(e) => set({ phone: e.target.value })} />
        <span className="hint">Para que las clientas te escriban desde los links de gift cards, turnos libres y puntos.</span>
      </label>
      <div className="fieldRow">
        <label className="field">
          <span className="fieldLabel">Alias o CBU</span>
          <input className="input" placeholder="Ej: emi.nails.mp" value={draft.alias} onChange={(e) => set({ alias: e.target.value })} />
        </label>
        <label className="field">
          <span className="fieldLabel">Seña sugerida $</span>
          <input className="input" type="number" min="0" inputMode="numeric" placeholder="0" value={draft.depositDefault || ""} onChange={(e) => set({ depositDefault: e.target.value })} />
        </label>
      </div>
      <p className="hint" style={{ marginTop: -6 }}>
        El alias y la seña van solos en el mensaje de confirmación cuando agendás un turno.
      </p>
      <div className="formActions">
        <button type="submit" className="primaryBtn">Guardar datos</button>
      </div>
    </form>
  );
}

let tempId = 0;

function Loyalty({ loyalty, setLoyalty, catalog, flash }) {
  const [draft, setDraft] = useState(loyalty);
  useEffect(() => setDraft(loyalty), [loyalty]);

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const updateReward = (i, patch) =>
    setDraft((d) => ({ ...d, rewards: d.rewards.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const removeReward = (i) => setDraft((d) => ({ ...d, rewards: d.rewards.filter((_, j) => j !== i) }));
  const addReward = () =>
    setDraft((d) => ({
      ...d,
      rewards: [...d.rewards, { id: `new-${++tempId}`, name: "", points: 100, type: "percent", value: 10, service: "" }],
    }));

  const save = async () => {
    try {
      // los premios nuevos reciben su id definitivo al guardar
      const body = { ...draft, rewards: draft.rewards.map((r) => (String(r.id).startsWith("new-") ? { ...r, id: "" } : r)) };
      setLoyalty(await api.saveLoyalty(body));
      flash("Puntos y premios guardados.");
    } catch (err) {
      flash(err.message || "No se pudo guardar.");
    }
  };

  const example = Number(draft.perVisit || 0) + (Number(draft.amountEvery) > 0 ? Math.floor(20000 / draft.amountEvery) * Number(draft.amountPoints || 0) : 0);

  return (
    <div className="card">
      <div className="cardHeader">
        <h2 className="h2">Puntos y premios</h2>
        <label className="switch">
          <input type="checkbox" checked={!!draft.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
          <span>{draft.enabled ? "Activado" : "Apagado"}</span>
        </label>
      </div>
      <p className="hint" style={{ marginTop: -6 }}>
        Cada vez que cobrás a una clienta con ficha, suma puntos. Con los puntos canjea los premios que vos armes.
      </p>

      {draft.enabled && (
        <>
          <div className="fieldLabel" style={{ marginTop: 14 }}>Cómo se ganan</div>
          <div className="ruleRow">
            <span>Por cada visita</span>
            <input className="smallInput" type="number" min="0" inputMode="numeric" value={draft.perVisit} onChange={(e) => set({ perVisit: e.target.value })} aria-label="Puntos por visita" />
            <span className="hint">pts</span>
          </div>
          <div className="ruleRow">
            <span>Por cada $</span>
            <input className="smallInput" style={{ width: 90 }} type="number" min="0" inputMode="numeric" value={draft.amountEvery} onChange={(e) => set({ amountEvery: e.target.value })} aria-label="Cada cuánta plata" />
            <span className="hint">que paga,</span>
            <input className="smallInput" type="number" min="0" inputMode="numeric" value={draft.amountPoints} onChange={(e) => set({ amountPoints: e.target.value })} aria-label="Puntos por esa plata" />
            <span className="hint">pts</span>
          </div>
          <p className="hint">Ejemplo: una clienta que paga {fmtMoney(20000)} suma <b>{example} puntos</b>. Poné 0 en lo que no quieras usar.</p>

          <div className="fieldLabel" style={{ marginTop: 18 }}>Premios</div>
          {draft.rewards.length === 0 && <p className="hint">Todavía no hay premios. Agregá uno.</p>}
          {draft.rewards.map((r, i) => (
            <div key={r.id} className="rewardEdit">
              <div className="rewardTop">
                <input className="labelInput" value={r.name} placeholder="Nombre del premio (ej: 10% off)" onChange={(e) => updateReward(i, { name: e.target.value })} aria-label="Nombre del premio" />
                <button className="iconBtn" onClick={() => removeReward(i)} aria-label={`Quitar ${r.name}`}>×</button>
              </div>
              <div className="rewardFields">
                <label className="fieldInline">
                  <span className="hint">Cuesta</span>
                  <input className="smallInput" type="number" min="1" inputMode="numeric" value={r.points} onChange={(e) => updateReward(i, { points: e.target.value })} aria-label="Puntos que cuesta" />
                  <span className="hint">pts</span>
                </label>
                <select className="smallSelect" value={r.type} onChange={(e) => updateReward(i, { type: e.target.value })} aria-label="Tipo de premio">
                  {REWARD_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
                </select>
                {r.type === "percent" && (
                  <label className="fieldInline">
                    <input className="smallInput" type="number" min="1" max="100" value={r.value} onChange={(e) => updateReward(i, { value: e.target.value })} aria-label="Porcentaje" />
                    <span className="hint">%</span>
                  </label>
                )}
                {r.type === "fixed" && (
                  <label className="fieldInline">
                    <span className="hint">$</span>
                    <input className="smallInput" style={{ width: 96 }} type="number" min="1" value={r.value} onChange={(e) => updateReward(i, { value: e.target.value })} aria-label="Monto del descuento" />
                  </label>
                )}
                {r.type === "service" && (
                  <select className="smallSelect" value={r.service} onChange={(e) => updateReward(i, { service: e.target.value })} aria-label="Servicio que regala">
                    <option value="">Elegí servicio…</option>
                    {catalog.services.map((sv) => <option key={sv.name} value={sv.name}>{sv.name}</option>)}
                  </select>
                )}
              </div>
              {r.name && <div className="rewardPreview">{rewardDetail(r)}</div>}
            </div>
          ))}
          <button className="linkBtn" onClick={addReward}>+ Agregar premio</button>
        </>
      )}

      <div className="formActions" style={{ marginTop: 14 }}>
        <button className="primaryBtn" onClick={save}>Guardar puntos</button>
      </div>
    </div>
  );
}

function WorkHours({ agendaCfg, setAgendaCfg, flash }) {
  const [draft, setDraft] = useState(agendaCfg);
  useEffect(() => setDraft(agendaCfg), [agendaCfg]);

  const toggleDay = (n) =>
    setDraft((d) => ({
      ...d,
      daysOff: d.daysOff.includes(n) ? d.daysOff.filter((x) => x !== n) : [...d.daysOff, n],
    }));

  const save = async () => {
    try {
      setAgendaCfg(await api.saveAgendaConfig(draft));
      flash("Horario guardado.");
    } catch (err) {
      flash(err.message || "No se pudo guardar el horario.");
    }
  };

  return (
    <div className="card">
      <div className="cardHeader">
        <h2 className="h2">Horario de trabajo</h2>
      </div>
      <div className="fieldRow">
        <label className="field">
          <span className="fieldLabel">Desde</span>
          <input className="input" type="time" value={draft.start} onChange={(e) => setDraft((d) => ({ ...d, start: e.target.value }))} />
        </label>
        <label className="field">
          <span className="fieldLabel">Hasta</span>
          <input className="input" type="time" value={draft.end} onChange={(e) => setDraft((d) => ({ ...d, end: e.target.value }))} />
        </label>
      </div>
      <div className="field">
        <span className="fieldLabel">Días que trabajás</span>
        <div className="chipRow">
          {WEEKDAYS.map(({ n, label }) => (
            <button
              key={n}
              type="button"
              className={`chip ${draft.daysOff.includes(n) ? "" : "chipActive"}`}
              onClick={() => toggleDay(n)}
              aria-pressed={!draft.daysOff.includes(n)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="formActions">
        <button className="primaryBtn" onClick={save}>Guardar horario</button>
      </div>
    </div>
  );
}

function Backup({ flash }) {
  const [lastBackup, setLastBackup] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef(null);

  useEffect(() => {
    api.getBackupInfo().then((info) => setLastBackup(info.lastBackup)).catch(() => {});
  }, []);

  const run = async (fn, okMsg) => {
    setBusy(true);
    try {
      if (await fn()) flash(okMsg);
    } catch (err) {
      flash(err.message || "No se pudo hacer.");
    } finally {
      setBusy(false);
    }
  };

  const backup = () =>
    run(async () => {
      const saved = await api.exportBackup();
      if (saved) setLastBackup(new Date().toISOString());
      return saved;
    }, "Backup listo. Guardalo en Drive, en tu mail o mandátelo por WhatsApp.");

  const restore = async (file) => {
    if (!file) return;
    if (!confirm("Esto reemplaza TODOS los datos de este celular por los del archivo. ¿Seguimos?")) return;
    setBusy(true);
    try {
      const res = await api.importBackup(file);
      const note = res.skippedPhotos ? ` (${res.skippedPhotos} fotos no venían en el archivo)` : "";
      alert(`Listo: se cargaron ${res.clients} clientas y ${res.entries} cobros${note}.`);
      window.location.reload();
    } catch (err) {
      flash(err.message || "No se pudo restaurar el backup.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card">
      <div className="cardHeader">
        <h2 className="h2">Backup</h2>
      </div>
      <p className="hint" style={{ marginTop: -6 }}>
        Tus datos se guardan solo en este celular. Si se pierde, se rompe o borrás la app, se pierden con él.
        Hacé un backup completo una vez por semana y guardalo fuera del celu (Drive, mail o WhatsApp).
      </p>
      <p className="hint" style={{ marginTop: 8 }}>
        {lastBackup ? `Último backup: ${new Date(lastBackup).toLocaleDateString("es-AR")}.` : "Todavía no hiciste ningún backup."}
      </p>
      <div className="formActions" style={{ marginTop: 14 }}>
        <button className="primaryBtn" disabled={busy} onClick={backup}>
          Backup completo
        </button>
      </div>

      <div className="fieldLabel" style={{ marginTop: 18 }}>Planillas para Excel</div>
      <div className="chipRow">
        {EXPORTS.map((x) => (
          <button key={x.key} className="secondaryBtn" disabled={busy} onClick={() => run(() => api.exportCsv(x.key), "Planilla lista.")}>
            {x.label}
          </button>
        ))}
      </div>

      <div className="fieldLabel" style={{ marginTop: 18 }}>Celular nuevo</div>
      <p className="hint">Para pasar tus datos a otro celular, abrí la app ahí y cargá el último backup.</p>
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          restore(e.target.files[0]);
          e.target.value = "";
        }}
      />
      <button className="linkBtn" disabled={busy} onClick={() => fileInput.current.click()}>
        Cargar un backup
      </button>
    </div>
  );
}

function Password({ flash, onLogout }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");

  const change = async (e) => {
    e.preventDefault();
    if (next !== repeat) return flash("Las claves nuevas no coinciden.");
    try {
      await api.changePassword(current, next);
      setCurrent("");
      setNext("");
      setRepeat("");
      flash("Clave cambiada.");
    } catch (err) {
      flash(err.message || "No se pudo cambiar la clave.");
    }
  };

  return (
    <form className="card" onSubmit={change}>
      <div className="cardHeader">
        <h2 className="h2">Clave de acceso</h2>
        <button type="button" className="linkBtn" onClick={onLogout}>Cerrar sesión</button>
      </div>
      <label className="field">
        <span className="fieldLabel">Clave actual</span>
        <input className="input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
      </label>
      <div className="fieldRow">
        <label className="field">
          <span className="fieldLabel">Clave nueva</span>
          <input className="input" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        </label>
        <label className="field">
          <span className="fieldLabel">Repetila</span>
          <input className="input" type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
        </label>
      </div>
      <div className="formActions">
        <button type="submit" className="secondaryBtn">Cambiar clave</button>
      </div>
    </form>
  );
}
