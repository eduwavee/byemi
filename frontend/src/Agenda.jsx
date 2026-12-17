import React, { useState, useEffect, useCallback, useMemo } from "react";
import { api } from "./api";
import ShareSlots from "./ShareSlots";
import {
  addDays,
  confirmationText,
  freeGaps,
  whatsAppLink,
  fmtMoney,
  payLabel,
  PAY_METHODS,
  fmtShortDate,
  minToTime,
  parseDate,
  serviceDuration,
  timeToMin,
  weekStart,
} from "./utils";

const NEW_CLIENT = "__new";

export default function Agenda({
  today,
  clients,
  catalog,
  agendaCfg,
  salon,
  setSalon,
  reminderCfg,
  flash,
  preselectClientId,
  onPreselectUsed,
  onChanged,
  onAttend,
}) {
  const [from, setFrom] = useState(() => weekStart(today));
  const [appts, setAppts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sheet, setSheet] = useState(null); // null | { id?, draft }
  const [sharing, setSharing] = useState(false);

  const to = addDays(from, 6);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setAppts(await api.getAppointments(from, to));
    } catch {
      flash("No se pudo cargar la agenda.");
    } finally {
      setLoading(false);
    }
  }, [from, to, flash]);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = useCallback(
    (date, time = "", clientId = "") => {
      const c = clients.find((x) => x.id === clientId);
      setSheet({ draft: { clientId, date, time, service: c?.service || "", deposit: "", depositMethod: "" } });
    },
    [clients]
  );

  // llega desde Clientas -> "Agendar turno"
  useEffect(() => {
    if (!preselectClientId) return;
    openNew(addDays(today, 1), "", preselectClientId);
    onPreselectUsed();
  }, [preselectClientId, openNew, onPreselectUsed, today]);

  const openEdit = (a) =>
    setSheet({
      id: a.id,
      draft: {
        clientId: a.clientId,
        date: a.date,
        time: a.time,
        service: a.service,
        deposit: a.deposit || "",
        depositMethod: a.depositMethod || "",
      },
    });

  const afterChange = () => {
    setSheet(null);
    load();
    onChanged();
  };

  const minDuration = Math.max(30, Math.min(...catalog.services.map((s) => s.duration || 60)));

  const days = useMemo(() => {
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(from, i);
      const items = appts.filter((a) => a.date === date);
      const off = agendaCfg.daysOff.includes(parseDate(date).getDay());
      const free =
        off || date < today ? [] : freeGaps({ date, items, agendaCfg, catalog, today, nowMin, minLength: minDuration });
      return { date, items, off, free };
    });
  }, [from, appts, agendaCfg, today, catalog, minDuration]);

  // "No vino" / "Canceló": si dejó seña, se pregunta si se la queda (y va a la Caja)
  const changeStatus = async (a, status) => {
    let keepDeposit = false;
    if (status && a.deposit > 0) {
      keepDeposit = window.confirm(
        `${a.name} había dejado ${fmtMoney(a.deposit)} de seña. ¿Te la quedás? Si tocás Aceptar, se anota en la Caja de hoy.`
      );
    }
    try {
      await api.setAppointmentStatus(a.id, status, { keepDeposit });
      flash(status === "noshow" ? "Marcado: no vino." : status === "cancelled" ? "Marcado: canceló. El horario quedó libre." : "El turno volvió a estar pendiente.");
      afterChange();
    } catch (err) {
      flash(err.message || "No se pudo cambiar.");
    }
  };

  const weekLabel = `${fmtShortDate(from)} – ${fmtShortDate(to)}`;

  return (
    <>
      <div className="sectionIntro">
        <h2 className="sectionTitle">Agenda</h2>
        <p className="sectionSub">
          Horario {agendaCfg.start} a {agendaCfg.end}. Tocá un horario libre para agendar.
        </p>
        <button className="secondaryBtn shareSlotsBtn" onClick={() => setSharing(true)}>
          📲 Mandar mis horarios libres
        </button>
      </div>

      <div className="dateNav">
        <button className="navBtn" onClick={() => setFrom(addDays(from, -7))} aria-label="Semana anterior">‹</button>
        <div className="dateBox">
          <div className="dateLabel">{weekLabel}</div>
          {from !== weekStart(today) && (
            <button className="linkBtn" onClick={() => setFrom(weekStart(today))}>Ir a esta semana</button>
          )}
        </div>
        <button className="navBtn" onClick={() => setFrom(addDays(from, 7))} aria-label="Semana siguiente">›</button>
      </div>

      {loading && appts.length === 0 ? (
        <div className="card emptyState">Cargando…</div>
      ) : (
        days.map((d) => (
          <section key={d.date} className={`dayCard ${d.date === today ? "dayToday" : ""} ${d.date < today ? "dayPast" : ""}`}>
            <div className="dayHeader">
              <div>
                <span className="dayName">{fmtShortDate(d.date)}</span>
                {d.date === today && <span className="todayPill">Hoy</span>}
              </div>
              {!d.off && d.date >= today && (
                <button className="softBtn" onClick={() => openNew(d.date)}>+ Turno</button>
              )}
            </div>

            {d.off && d.items.length === 0 && <div className="dayEmpty">No trabajás este día</div>}
            {!d.off && d.items.length === 0 && d.free.length === 0 && (
              <div className="dayEmpty">{d.date < today ? "Sin turnos" : "Sin horarios libres"}</div>
            )}

            {d.items.map((a) => (
              <div key={a.id} className={`apptRow ${a.done ? "apptDone" : ""} ${a.status ? "apptOff" : ""}`}>
                <button className="apptMain" onClick={() => openEdit(a)} aria-label={`Editar turno de ${a.name}`}>
                  <span className="turnoTime">{a.time || "—"}</span>
                  <span className="apptInfo">
                    <span className="entryName">{a.name}</span>
                    <span className="apptTags">
                      {a.service && <span className="tag">{a.service}</span>}
                      {a.status && (
                        <span className="tag tagOff">
                          {a.status === "noshow" ? "No vino" : "Canceló"}
                          {a.keptDeposit && " · seña retenida"}
                        </span>
                      )}
                      {a.deposit > 0 && (
                        <span className="tag tagMint">
                          Seña {fmtMoney(a.deposit)}
                          {a.depositMethod && ` · ${payLabel(a.depositMethod, true).toLowerCase()}`}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
                {a.done ? (
                  <span className="doneMark">✓ Vino</span>
                ) : (
                  !a.status &&
                  a.date <= today && (
                    <span className="apptBtns">
                      <button className="ghostBtn smallBtn" onClick={() => changeStatus(a, "noshow")}>No vino</button>
                      <button className="primaryBtn smallBtn" onClick={() => onAttend(a)}>Vino</button>
                    </span>
                  )
                )}
              </div>
            ))}

            {d.free.length > 0 && (
              <div className="freeRow">
                {d.free.map(([s, e]) => (
                  <button key={s} className="freeSlot" onClick={() => openNew(d.date, minToTime(s))}>
                    Libre {minToTime(s)}–{minToTime(e)}
                  </button>
                ))}
              </div>
            )}
          </section>
        ))
      )}

      {sheet && (
        <TurnoSheet
          sheet={sheet}
          today={today}
          clients={clients}
          catalog={catalog}
          appts={appts}
          salon={salon}
          reminderCfg={reminderCfg}
          flash={flash}
          onClose={() => setSheet(null)}
          onSaved={afterChange}
          onStatus={changeStatus}
        />
      )}

      {sharing && (
        <ShareSlots
          today={today}
          catalog={catalog}
          agendaCfg={agendaCfg}
          salon={salon}
          setSalon={setSalon}
          flash={flash}
          onClose={() => setSharing(false)}
        />
      )}
    </>
  );
}

function TurnoSheet({ sheet, today, clients, catalog, appts, salon, reminderCfg, flash, onClose, onSaved, onStatus }) {
  const [draft, setDraft] = useState(sheet.draft);
  const [created, setCreated] = useState(null); // turno recién agendado: se ofrece mandar la confirmación
  const current = sheet.id ? appts.find((a) => a.id === sheet.id) : null;
  const [newClient, setNewClient] = useState({ name: "", phone: "" });
  const [saving, setSaving] = useState(false);
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));

  const pickClient = (id) => {
    const c = clients.find((x) => x.id === id);
    set({ clientId: id, service: c?.service || draft.service });
  };

  // aviso si se pisa con otro turno del mismo dia
  const overlap = useMemo(() => {
    if (!draft.time) return null;
    const s = timeToMin(draft.time);
    const e = s + serviceDuration(catalog, draft.service);
    return appts.find((a) => {
      if (a.id === sheet.id || a.date !== draft.date || !a.time || a.status) return false;
      const as = timeToMin(a.time);
      const ae = as + serviceDuration(catalog, a.service);
      return s < ae && as < e;
    });
  }, [draft, appts, catalog, sheet.id]);

  const save = async (e) => {
    e.preventDefault();
    if (!draft.clientId) return flash("Elegí una clienta.");
    if (draft.clientId === NEW_CLIENT && !newClient.name.trim()) return flash("Poné el nombre de la clienta.");
    if (!draft.date) return flash("Elegí el día.");
    if (Number(draft.deposit) > 0 && !draft.depositMethod) return flash("Elegí cómo te pagó la seña.");
    setSaving(true);
    try {
      let clientId = draft.clientId;
      if (clientId === NEW_CLIENT) {
        const created = await api.addClient({ ...newClient, service: draft.service });
        clientId = created.id;
      }
      const body = { ...draft, clientId, deposit: Number(draft.deposit) || 0 };
      if (sheet.id) {
        await api.updateAppointment(sheet.id, body);
        flash("Turno actualizado.");
        onSaved();
      } else {
        setCreated(await api.addAppointment(body));
      }
    } catch (err) {
      flash(err.message || "No se pudo guardar el turno.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!window.confirm("¿Borrar este turno?")) return;
    try {
      await api.deleteAppointment(sheet.id);
      flash("Turno borrado.");
      onSaved();
    } catch {
      flash("No se pudo borrar el turno.");
    }
  };

  if (created) {
    const wa = whatsAppLink(created.phone, confirmationText(created, { reminderCfg, salon, today }));
    return (
      <div className="sheetBackdrop" onClick={onSaved}>
        <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Turno agendado">
          <div className="sheetHandle" aria-hidden="true" />
          <div className="confirmDone">
            <div className="confirmCheck" aria-hidden="true">✓</div>
            <h2 className="h2">¡Turno agendado!</h2>
            <p className="hint">
              {created.name} · {created.service || "turno"} · {fmtShortDate(created.date)} {created.time && `a las ${created.time}`}
            </p>
          </div>
          {wa ? (
            <>
              <p className="confirmPreview">{confirmationText(created, { reminderCfg, salon, today })}</p>
              {!created.deposit && !(salon?.alias && salon?.depositDefault > 0) && (
                <p className="hint">Tip: cargá tu alias y una seña sugerida en Ajustes → Datos del salón y este mensaje ya le pide la seña.</p>
              )}
            </>
          ) : (
            <p className="hint">Agregale el WhatsApp en la ficha para poder mandarle la confirmación.</p>
          )}
          <div className="formActions" style={{ marginTop: 14 }}>
            <button type="button" className="linkBtn" onClick={onSaved}>Listo</button>
            {wa && (
              <a className="waBtn" href={wa} target="_blank" rel="noreferrer" onClick={() => setTimeout(onSaved, 300)}>
                Mandar confirmación
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="sheetBackdrop" onClick={onClose}>
      <form
        className="sheet"
        onSubmit={save}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={sheet.id ? "Editar turno" : "Nuevo turno"}
      >
        <div className="sheetHandle" aria-hidden="true" />
        <div className="cardHeader">
          <h2 className="h2">{sheet.id ? "Editar turno" : "Nuevo turno"}</h2>
          <button type="button" className="linkBtn" onClick={onClose}>Cerrar</button>
        </div>

        <label className="field">
          <span className="fieldLabel">Clienta</span>
          <select className="input" value={draft.clientId} onChange={(e) => pickClient(e.target.value)}>
            <option value="">Elegí una clienta…</option>
            <option value={NEW_CLIENT}>+ Clienta nueva</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>

        {draft.clientId === NEW_CLIENT && (
          <div className="fieldRow">
            <label className="field">
              <span className="fieldLabel">Nombre</span>
              <input
                className="input"
                value={newClient.name}
                onChange={(e) => setNewClient((c) => ({ ...c, name: e.target.value }))}
                autoFocus
              />
            </label>
            <label className="field">
              <span className="fieldLabel">WhatsApp</span>
              <input
                className="input"
                type="tel"
                inputMode="tel"
                value={newClient.phone}
                onChange={(e) => setNewClient((c) => ({ ...c, phone: e.target.value }))}
              />
            </label>
          </div>
        )}

        <div className="fieldRow">
          <label className="field">
            <span className="fieldLabel">Día</span>
            <input
              className="input"
              type="date"
              min={sheet.id ? undefined : today}
              value={draft.date}
              onChange={(e) => set({ date: e.target.value })}
            />
          </label>
          <label className="field">
            <span className="fieldLabel">Hora</span>
            <input className="input" type="time" value={draft.time} onChange={(e) => set({ time: e.target.value })} />
          </label>
        </div>

        <div className="field">
          <span className="fieldLabel">Servicio</span>
          <div className="chipRow">
            {catalog.services.map((s) => (
              <button
                type="button"
                key={s.name}
                className={`chip ${draft.service === s.name ? "chipActive" : ""}`}
                onClick={() => set({ service: s.name })}
              >
                {s.name}
              </button>
            ))}
          </div>
        </div>

        <label className="field fieldInline">
          <span className="fieldLabel" style={{ marginBottom: 0 }}>Seña $</span>
          <input
            className="smallInput"
            style={{ width: 120 }}
            type="number"
            min="0"
            inputMode="decimal"
            placeholder="0"
            value={draft.deposit}
            onChange={(e) => set({ deposit: e.target.value })}
          />
        </label>

        {Number(draft.deposit) > 0 && (
          <div className="field">
            <span className="fieldLabel">¿Cómo te pagó la seña?</span>
            <div className="chipRow">
              {PAY_METHODS.filter((m) => m.key !== "mixto").map((m) => (
                <button
                  type="button"
                  key={m.key}
                  className={`chip chipPay ${draft.depositMethod === m.key ? "chipActive" : ""}`}
                  onClick={() => set({ depositMethod: m.key })}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {overlap && (
          <div className="warnBox">
            Se superpone con el turno de {overlap.name} a las {overlap.time}.
          </div>
        )}

        {current && !current.done && (
          <div className="statusRow">
            {current.status ? (
              <>
                <span className="hint">
                  {current.status === "noshow" ? "Marcado: no vino." : "Marcado: canceló."}
                  {current.keptDeposit && " La seña quedó anotada en la Caja."}
                </span>
                <button type="button" className="linkBtn" onClick={() => onStatus(current, "")}>Volver a pendiente</button>
              </>
            ) : (
              <>
                {current.phone && (
                  <a className="waBtn" href={whatsAppLink(current.phone, confirmationText(current, { reminderCfg, salon, today }))} target="_blank" rel="noreferrer">
                    Mandar confirmación
                  </a>
                )}
                {current.date <= today && (
                  <button type="button" className="ghostBtn smallBtn" onClick={() => onStatus(current, "noshow")}>No vino</button>
                )}
                <button type="button" className="ghostBtn smallBtn" onClick={() => onStatus(current, "cancelled")}>Canceló</button>
              </>
            )}
          </div>
        )}

        <div className="formActions">
          {sheet.id && (
            <button type="button" className="dangerLink" onClick={remove}>Borrar turno</button>
          )}
          <button type="submit" className="primaryBtn" disabled={saving}>
            {saving ? "Guardando…" : "Guardar turno"}
          </button>
        </div>
      </form>
    </div>
  );
}
