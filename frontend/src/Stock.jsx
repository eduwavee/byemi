import React, { useState } from "react";
import { api } from "./api";
import { lowStock } from "./utils";

// Insumos: cuánto queda de cada cosa y un mínimo. Lo que baja del mínimo aparece en "Para comprar".
export default function Stock({ stock, setStock, flash }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState([]);
  const low = lowStock(stock);

  const startEdit = () => {
    setDraft(stock.length ? stock : [{ id: "", name: "", qty: 0, min: 1, unit: "" }]);
    setEditing(true);
  };

  const update = (i, patch) => setDraft((d) => d.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const save = async () => {
    try {
      setStock(await api.saveStock(draft));
      setEditing(false);
      flash("Insumos guardados.");
    } catch {
      flash("No se pudo guardar.");
    }
  };

  const adjust = async (item, delta) => {
    const prev = stock;
    setStock((list) => list.map((x) => (x.id === item.id ? { ...x, qty: Math.max(0, x.qty + delta) } : x)));
    try {
      await api.adjustStock(item.id, delta);
    } catch {
      setStock(prev);
      flash("No se pudo guardar.");
    }
  };

  return (
    <>
      <div className="groupHeader">
        <h3 className="groupTitle">Insumos</h3>
        {!editing && (
          <button className="softBtn" onClick={startEdit}>{stock.length ? "Editar lista" : "+ Armar lista"}</button>
        )}
      </div>

      {editing ? (
        <div className="card">
          <p className="hint" style={{ marginTop: 0 }}>
            Anotá cuánto tenés de cada cosa y desde cuánto querés que te avise para comprar.
          </p>
          <div className="stockHead" aria-hidden="true">
            <span>Insumo</span><span>Hay</span><span>Avisar con</span><span />
          </div>
          {draft.map((x, i) => (
            <div key={x.id || `n${i}`} className="stockEditRow">
              <input className="labelInput" value={x.name} placeholder="Ej: Gel base" onChange={(e) => update(i, { name: e.target.value })} aria-label="Nombre del insumo" />
              <input className="smallInput" type="number" min="0" inputMode="numeric" value={x.qty} onChange={(e) => update(i, { qty: e.target.value })} aria-label={`Cuánto hay de ${x.name}`} />
              <input className="smallInput" type="number" min="0" inputMode="numeric" value={x.min} onChange={(e) => update(i, { min: e.target.value })} aria-label={`Mínimo de ${x.name}`} />
              <button className="iconBtn" onClick={() => setDraft((d) => d.filter((_, j) => j !== i))} aria-label={`Quitar ${x.name}`}>×</button>
            </div>
          ))}
          <button className="linkBtn" onClick={() => setDraft((d) => [...d, { id: "", name: "", qty: 0, min: 1, unit: "" }])}>
            + Agregar insumo
          </button>
          <div className="formActions" style={{ marginTop: 12 }}>
            <button className="linkBtn" onClick={() => setEditing(false)}>Cancelar</button>
            <button className="primaryBtn" onClick={save}>Guardar insumos</button>
          </div>
        </div>
      ) : stock.length === 0 ? (
        <div className="card emptyState">
          Anotá tus geles, esmaltes, tips y demás, y te aviso cuando te estés quedando sin algo.
        </div>
      ) : (
        <>
          {low.length > 0 && (
            <div className="buyBox">
              <b>Para comprar:</b> {low.map((x) => `${x.name} (${x.qty === 0 ? "no queda" : `queda${x.qty === 1 ? "" : "n"} ${x.qty}`})`).join(" · ")}
            </div>
          )}
          <div className="card cardList">
            {stock.map((x) => {
              const isLow = x.qty <= x.min;
              return (
                <div key={x.id} className={`turnoRow ${isLow ? "stockLow" : ""}`}>
                  <div className="turnoMain">
                    <div className="entryName">{x.name}</div>
                    <div className="entryTime">{isLow ? "¡Reponer!" : `Te aviso cuando queden ${x.min}`}</div>
                  </div>
                  <div className="stepper">
                    <button onClick={() => adjust(x, -1)} disabled={x.qty === 0} aria-label={`Usé uno de ${x.name}`}>−</button>
                    <b aria-live="polite">{x.qty}</b>
                    <button onClick={() => adjust(x, 1)} aria-label={`Agregar uno de ${x.name}`}>+</button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
