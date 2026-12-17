import React, { useState, useEffect, useCallback, useMemo } from "react";
import { api, shareFile } from "./api";
import { GiftCardArt, renderGiftCard } from "./GiftArt";
import {
  addDays,
  fillTemplate,
  firstName,
  fmtDateNumeric,
  fmtMoney,
  giftLink,
  payLabel,
  whatsAppLink,
  GIFT_DESIGNS,
  PAY_METHODS,
} from "./utils";

const NEW_CLIENT = "__new";
const DEFAULT_MESSAGE = "Un mimo para tus manos 💅";
const WA_TEXT = "¡Hola {nombre}! 🎁 Te llegó un regalo de by Emi. Abrilo acá 👉 {link}";

const STATUS_LABEL = { activa: "Activa", usada: "Usada", vencida: "Vencida" };

export default function GiftCards({ today, clients, catalog, flash, reloadClients, presetClientId, onPresetUsed }) {
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("activas");
  const [editor, setEditor] = useState(null); // null | { id?, draft }
  const [shareCard, setShareCard] = useState(null);

  const load = useCallback(async () => {
    try {
      setCards(await api.getGiftCards());
    } catch {
      flash("No se pudieron cargar las gift cards.");
    } finally {
      setLoading(false);
    }
  }, [flash]);

  useEffect(() => {
    load();
  }, [load]);

  const shown = useMemo(
    () => (filter === "activas" ? cards.filter((c) => c.status === "activa") : cards),
    [cards, filter]
  );

  const openNew = (clientId = "", message = DEFAULT_MESSAGE) =>
    setEditor({
      draft: {
        clientId,
        newClient: { name: "", phone: "" },
        from: "",
        message,
        kind: "service",
        service: catalog.services[0]?.name || "",
        amount: "",
        expires: addDays(today, 90),
        design: "rosa",
        paidMethod: "",
        price: "",
      },
    });

  const openEdit = (c) =>
    setEditor({
      id: c.id,
      draft: {
        clientId: c.hasClient ? c.clientId : NEW_CLIENT,
        newClient: { name: c.hasClient ? "" : c.toName, phone: "" },
        from: c.from,
        message: c.message,
        kind: c.kind,
        service: c.service,
        amount: c.amount || "",
        expires: c.expires,
        design: c.design,
        paidMethod: c.paidMethod,
        price: c.price || "",
      },
    });

  // desde Avisos (cumpleaños): abre una nueva ya dirigida a esa clienta
  useEffect(() => {
    if (!presetClientId) return;
    openNew(presetClientId, "¡Feliz cumple! 🎂 Un mimo para tus manos 💅");
    onPresetUsed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetClientId]);

  const afterSave = async (saved, isNew) => {
    setEditor(null);
    await load();
    reloadClients();
    if (isNew) setShareCard(saved.id);
  };

  const toggleUsed = async (c, used) => {
    try {
      await api.setGiftCardUsed(c.id, used);
      flash(used ? "Gift card marcada como usada." : "Gift card activa de nuevo.");
      load();
      reloadClients();
    } catch (err) {
      flash(err.message || "No se pudo cambiar.");
    }
  };

  const cardForShare = cards.find((c) => c.id === shareCard);

  return (
    <>
      <div className="searchRow">
        <div className="segmented segmentedInline">
          <button className={`segBtn ${filter === "activas" ? "segActive" : ""}`} onClick={() => setFilter("activas")}>
            Activas
          </button>
          <button className={`segBtn ${filter === "todas" ? "segActive" : ""}`} onClick={() => setFilter("todas")}>
            Todas
          </button>
        </div>
        <button className="primaryBtn" onClick={() => openNew()}>+ Nueva</button>
      </div>

      {loading ? (
        <div className="card emptyState">Cargando…</div>
      ) : shown.length === 0 ? (
        <div className="card emptyState">
          {cards.length === 0
            ? "Todavía no hiciste ninguna gift card. Tocá “+ Nueva” para regalar un servicio o un monto."
            : "No hay gift cards activas."}
        </div>
      ) : (
        <div className="clientList">
          {shown.map((c) => (
            <article key={c.id} className="clientCard giftItem">
              <GiftCardArt card={c} />
              <div className="giftInfo">
                <div className="giftInfoTop">
                  <span className={`statusPill status-${c.status}`}>{STATUS_LABEL[c.status]}</span>
                  <span className="hint">{c.code}</span>
                </div>
                <div className="clientMeta">
                  {c.kind === "amount" && c.status === "activa" && c.balance < c.amount && (
                    <span>Le quedan {fmtMoney(c.balance)} de {fmtMoney(c.amount)} ·</span>
                  )}
                  {c.expires && <span>Vence {fmtDateNumeric(c.expires)} ·</span>}
                  <span>{c.paidMethod ? `Pagada ${fmtMoney(c.price)} (${payLabel(c.paidMethod).toLowerCase()})` : "Sin cobrar / regalo"}</span>
                </div>
              </div>
              <div className="clientActions">
                <button className="linkBtn" onClick={() => openEdit(c)}>Editar</button>
                <div className="giftActions">
                  {c.status === "activa" && (
                    <button className="secondaryBtn" onClick={() => toggleUsed(c, true)}>Marcar usada</button>
                  )}
                  {c.status === "usada" && (c.redemptions || []).some((r) => r.manual) && (
                    <button className="secondaryBtn" onClick={() => toggleUsed(c, false)}>Deshacer</button>
                  )}
                  <button className="softBtn" onClick={() => setShareCard(c.id)}>Compartir</button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {editor && (
        <GiftEditor
          editor={editor}
          today={today}
          clients={clients}
          catalog={catalog}
          flash={flash}
          onClose={() => setEditor(null)}
          onSaved={afterSave}
          onDeleted={() => {
            setEditor(null);
            load();
            reloadClients();
          }}
        />
      )}

      {cardForShare && <ShareSheet card={cardForShare} flash={flash} onClose={() => setShareCard(null)} />}
    </>
  );
}

function GiftEditor({ editor, today, clients, catalog, flash, onClose, onSaved, onDeleted }) {
  const [draft, setDraft] = useState(editor.draft);
  const [priceTouched, setPriceTouched] = useState(!!editor.id);
  const [saving, setSaving] = useState(false);
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));

  const servicePrice = (name) => catalog.services.find((s) => s.name === name)?.price || 0;

  // el precio de venta se completa solo con el valor de la gift card
  useEffect(() => {
    if (priceTouched) return;
    const v = draft.kind === "amount" ? Number(draft.amount) || 0 : servicePrice(draft.service);
    setDraft((d) => ({ ...d, price: v ? String(v) : "" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.kind, draft.amount, draft.service, priceTouched]);

  const isNew = draft.clientId === NEW_CLIENT;
  const recipient = isNew ? draft.newClient.name : clients.find((c) => c.id === draft.clientId)?.name || "";
  const customService = draft.kind === "service" && draft.service && !catalog.services.some((s) => s.name === draft.service);
  const [otherService, setOtherService] = useState(customService);

  const preview = {
    ...draft,
    toName: recipient || "Nombre",
    amount: Number(draft.amount) || 0,
    code: editor.id ? undefined : "EMI-····",
  };

  const save = async (e) => {
    e.preventDefault();
    if (!draft.clientId) return flash("Elegí para quién es.");
    if (isNew && !draft.newClient.name.trim()) return flash("Poné el nombre de la clienta nueva.");
    setSaving(true);
    try {
      const body = {
        ...draft,
        clientId: isNew ? "" : draft.clientId,
        newClient: isNew ? draft.newClient : null,
      };
      const saved = await api.saveGiftCard(editor.id || null, body);
      flash(
        editor.id
          ? "Gift card actualizada."
          : `Gift card creada${isNew ? ` y ficha de ${draft.newClient.name.trim()} guardada` : ""}.`
      );
      onSaved(saved, !editor.id);
    } catch (err) {
      flash(err.message || "No se pudo guardar.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!window.confirm("¿Borrar esta gift card? Si la habías cobrado, también se borra ese cobro de la Caja.")) return;
    try {
      await api.deleteGiftCard(editor.id);
      flash("Gift card borrada.");
      onDeleted();
    } catch {
      flash("No se pudo borrar.");
    }
  };

  return (
    <div className="sheetBackdrop" onClick={onClose}>
      <form
        className="sheet"
        onSubmit={save}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={editor.id ? "Editar gift card" : "Nueva gift card"}
      >
        <div className="sheetHandle" aria-hidden="true" />
        <div className="cardHeader">
          <h2 className="h2">{editor.id ? "Editar gift card" : "Nueva gift card"}</h2>
          <button type="button" className="linkBtn" onClick={onClose}>Cerrar</button>
        </div>

        <GiftCardArt card={preview} />

        <div className="field" style={{ marginTop: 14 }}>
          <span className="fieldLabel">Diseño</span>
          <div className="designRow">
            {GIFT_DESIGNS.map((d) => (
              <button
                type="button"
                key={d.key}
                className={`designSwatch ${draft.design === d.key ? "designActive" : ""}`}
                style={{ background: `linear-gradient(135deg, ${d.colors[0]}, ${d.colors[1]})` }}
                onClick={() => set({ design: d.key })}
                aria-label={`Diseño ${d.label}`}
                aria-pressed={draft.design === d.key}
              />
            ))}
          </div>
        </div>

        <label className="field">
          <span className="fieldLabel">Para</span>
          <select className="input" value={draft.clientId} onChange={(e) => set({ clientId: e.target.value })}>
            <option value="">Elegí una clienta…</option>
            <option value={NEW_CLIENT}>+ Clienta nueva (le armo la ficha)</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>

        {isNew && (
          <div className="fieldRow">
            <label className="field">
              <span className="fieldLabel">Nombre</span>
              <input
                className="input"
                value={draft.newClient.name}
                onChange={(e) => set({ newClient: { ...draft.newClient, name: e.target.value } })}
                autoFocus
              />
            </label>
            <label className="field">
              <span className="fieldLabel">WhatsApp</span>
              <input
                className="input"
                type="tel"
                inputMode="tel"
                value={draft.newClient.phone}
                onChange={(e) => set({ newClient: { ...draft.newClient, phone: e.target.value } })}
              />
            </label>
          </div>
        )}

        <div className="field">
          <span className="fieldLabel">Vale por</span>
          <div className="segmented">
            <button type="button" className={`segBtn ${draft.kind === "service" ? "segActive" : ""}`} onClick={() => set({ kind: "service" })}>
              Un servicio
            </button>
            <button type="button" className={`segBtn ${draft.kind === "amount" ? "segActive" : ""}`} onClick={() => set({ kind: "amount" })}>
              Un monto en $
            </button>
          </div>
          {draft.kind === "service" ? (
            <>
              <div className="chipRow">
                {catalog.services.map((s) => (
                  <button
                    type="button"
                    key={s.name}
                    className={`chip ${!otherService && draft.service === s.name ? "chipActive" : ""}`}
                    onClick={() => {
                      setOtherService(false);
                      set({ service: s.name });
                    }}
                  >
                    {s.name}
                  </button>
                ))}
                <button
                  type="button"
                  className={`chip ${otherService ? "chipActive" : ""}`}
                  onClick={() => {
                    setOtherService(true);
                    set({ service: "" });
                  }}
                >
                  Otro…
                </button>
              </div>
              {otherService && (
                <input
                  className="input"
                  style={{ marginTop: 10 }}
                  placeholder="Ej: Kapping + nail art"
                  value={draft.service}
                  onChange={(e) => set({ service: e.target.value })}
                />
              )}
            </>
          ) : (
            <input
              className="input"
              type="number"
              min="0"
              inputMode="numeric"
              placeholder="Ej: 20000"
              value={draft.amount}
              onChange={(e) => set({ amount: e.target.value })}
              aria-label="Monto de la gift card"
            />
          )}
        </div>

        <div className="fieldRow">
          <label className="field">
            <span className="fieldLabel">De parte de</span>
            <input className="input" placeholder="Opcional" value={draft.from} onChange={(e) => set({ from: e.target.value })} />
          </label>
          <label className="field">
            <span className="fieldLabel">Vence</span>
            <input className="input" type="date" min={today} value={draft.expires} onChange={(e) => set({ expires: e.target.value })} />
          </label>
        </div>
        {draft.expires && (
          <button type="button" className="linkBtn" style={{ marginTop: -8, marginBottom: 10 }} onClick={() => set({ expires: "" })}>
            Sin vencimiento
          </button>
        )}

        <label className="field">
          <span className="fieldLabel">Mensaje</span>
          <textarea
            className="input textarea"
            rows={2}
            maxLength={90}
            value={draft.message}
            onChange={(e) => set({ message: e.target.value })}
            placeholder="Ej: ¡Feliz cumple!"
          />
        </label>

        <div className="field">
          <span className="fieldLabel">¿Te la pagaron?</span>
          <div className="chipRow">
            {PAY_METHODS.filter((m) => m.key !== "mixto").map((m) => (
              <button
                type="button"
                key={m.key}
                className={`chip chipPay ${draft.paidMethod === m.key ? "chipActive" : ""}`}
                onClick={() => set({ paidMethod: m.key })}
              >
                {m.label}
              </button>
            ))}
            {draft.paidMethod === "mixto" && <button type="button" className="chip chipPay chipActive">Las dos</button>}
            <button
              type="button"
              className={`chip ${!draft.paidMethod ? "chipActive" : ""}`}
              onClick={() => set({ paidMethod: "" })}
            >
              No / es un regalo
            </button>
          </div>
          {draft.paidMethod && (
            <div className="mixRow">
              <label className="fieldInline">
                <span className="hint">Te pagaron $</span>
                <input
                  className="smallInput"
                  style={{ width: 110 }}
                  type="number"
                  min="0"
                  inputMode="numeric"
                  value={draft.price}
                  onChange={(e) => {
                    setPriceTouched(true);
                    set({ price: e.target.value });
                  }}
                />
              </label>
              <span className="hint">Se anota en la Caja de {editor.id ? "ese día" : "hoy"}.</span>
            </div>
          )}
        </div>

        <div className="formActions">
          {editor.id && <button type="button" className="dangerLink" onClick={remove}>Borrar gift card</button>}
          <button type="submit" className="primaryBtn" disabled={saving}>
            {saving ? "Guardando…" : editor.id ? "Guardar cambios" : "Crear gift card"}
          </button>
        </div>
      </form>
    </div>
  );
}

function ShareSheet({ card, flash, onClose }) {
  const [busy, setBusy] = useState(false);
  const [salonPhone, setSalonPhone] = useState(null); // null = cargando
  const [phoneDraft, setPhoneDraft] = useState("");

  useEffect(() => {
    api.getSalon().then((s) => setSalonPhone(s.phone || "")).catch(() => setSalonPhone(""));
  }, []);

  const saveSalonPhone = async () => {
    if (!phoneDraft.trim()) return flash("Poné tu número de WhatsApp.");
    try {
      const saved = await api.saveSalon({ phone: phoneDraft });
      setSalonPhone(saved.phone);
      flash("Listo: el link ya tiene el botón para reservar.");
    } catch {
      flash("No se pudo guardar.");
    }
  };

  const link = giftLink(card, salonPhone || "");
  const text = fillTemplate(WA_TEXT, { nombre: firstName(card.toName), link });
  // si la clienta tiene WhatsApp en la ficha, va directo a su chat; si no, se elige el contacto
  const wa = whatsAppLink(card.phone, text) || `https://wa.me/?text=${encodeURIComponent(text)}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      flash("Link copiado.");
    } catch {
      window.prompt("Copiá el link:", link);
    }
  };

  const shareImage = async () => {
    setBusy(true);
    try {
      await shareFile(await renderGiftCard(card), `gift-card-${card.code}.png`);
    } catch {
      flash("No se pudo armar la imagen.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sheetBackdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Compartir gift card">
        <div className="sheetHandle" aria-hidden="true" />
        <div className="cardHeader">
          <h2 className="h2">Gift card para {firstName(card.toName)}</h2>
          <button type="button" className="linkBtn" onClick={onClose}>Cerrar</button>
        </div>
        <GiftCardArt card={card} />

        <p className="hint" style={{ marginTop: 12 }}>
          Mandale el link: cuando lo abre aparece una caja de regalo que se abre con su tarjeta adentro, el código y un botón para reservar turno.
        </p>

        {salonPhone === "" && (
          <div className="perksBox" style={{ marginTop: 12 }}>
            <div className="fieldLabel">Tu WhatsApp (para el botón “Reservar mi turno”)</div>
            <div className="form" style={{ marginBottom: 0 }}>
              <input
                className="input"
                type="tel"
                inputMode="tel"
                placeholder="Ej: 11 2345 6789"
                value={phoneDraft}
                onChange={(e) => setPhoneDraft(e.target.value)}
              />
              <button type="button" className="secondaryBtn" onClick={saveSalonPhone}>Guardar</button>
            </div>
          </div>
        )}

        <div className="shareActions">
          <a className="primaryBtn shareMain" href={wa} target="_blank" rel="noreferrer">
            Mandar link por WhatsApp
          </a>
          <div className="shareRow">
            <button type="button" className="secondaryBtn" onClick={copy}>Copiar link</button>
            <a className="secondaryBtn shareLinkBtn" href={link} target="_blank" rel="noreferrer">Ver cómo le llega</a>
          </div>
          <button type="button" className="linkBtn" onClick={shareImage} disabled={busy}>
            {busy ? "Armando la imagen…" : "Prefiero mandar la imagen"}
          </button>
        </div>
        <p className="hint" style={{ marginTop: 8 }}>
          Si después editás la gift card, mandale el link de nuevo: el link lleva los datos que tenía cuando lo mandaste.
        </p>
      </div>
    </div>
  );
}
