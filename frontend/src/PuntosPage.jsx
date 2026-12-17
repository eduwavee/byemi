import React, { useEffect, useState } from "react";
import { firstName, fmtDateNumeric, fmtMoney } from "./utils";

// Página pública de la tarjeta de puntos de una clienta. Los datos vienen dentro del link.

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// cuenta de 0 al número con una curva suave
function useCountUp(target, ms = 1400, delay = 350) {
  const [value, setValue] = useState(reducedMotion() ? target : 0);
  useEffect(() => {
    if (reducedMotion()) return undefined;
    let raf;
    let start;
    const timer = setTimeout(() => {
      const step = (t) => {
        start = start ?? t;
        const p = Math.min(1, (t - start) / ms);
        setValue(Math.round(target * (1 - Math.pow(1 - p, 3))));
        if (p < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }, delay);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [target, ms, delay]);
  return value;
}

export default function PuntosPage({ data }) {
  const points = Math.max(0, Number(data.p) || 0);
  const rewards = (data.r || [])
    .map(([name, cost, detail]) => ({ name, cost: Number(cost) || 0, detail }))
    .sort((a, b) => a.cost - b.cost);
  const ready = rewards.filter((r) => r.cost <= points);
  const next = rewards.find((r) => r.cost > points);
  const shown = useCountUp(points);
  const [grow, setGrow] = useState(reducedMotion());
  const name = firstName(data.n);

  useEffect(() => {
    document.title = `Tus puntos, ${name} ⭐`;
    const t = setTimeout(() => setGrow(true), 500);
    return () => clearTimeout(t);
  }, [name]);

  const wa = data.w
    ? `https://wa.me/${data.w}?text=${encodeURIComponent(`¡Hola! Soy ${data.n}, tengo ${points} puntos ⭐ y quiero reservar un turno 💅`)}`
    : "";
  const rules = [
    data.v > 0 && `${data.v} puntos por cada visita`,
    data.e > 0 && data.q > 0 && `${data.q} ${data.q === 1 ? "punto" : "puntos"} por cada ${fmtMoney(data.e)} que pagás`,
  ].filter(Boolean);

  return (
    <div className="publicPage pointsPage">
      <div className="publicInner">
        <div className="revealBrand">
          by <em>Emi</em>
          <span>Nails studio</span>
        </div>

        <header className="publicHead">
          <h1>¡Hola, {name}! ✨</h1>
          <p>Esta es tu tarjeta de puntos</p>
        </header>

        <div className="pointsCard">
          <span className="sparkle s1" aria-hidden="true">✦</span>
          <span className="sparkle s2" aria-hidden="true">✦</span>
          <span className="sparkle s3" aria-hidden="true">✦</span>
          <div className="pointsCardLabel">Tus puntos</div>
          <div className="pointsCardNumber" aria-label={`${points} puntos`}>{shown}</div>
          {data.t && <div className="pointsCardDate">al {fmtDateNumeric(data.t)}</div>}
          {next && (
            <div className="pointsNext">
              <div className="pointsTrack">
                <div className="pointsFill" style={{ width: grow ? `${Math.min(100, (points / next.cost) * 100)}%` : 0 }} />
              </div>
              <span>Te faltan <b>{next.cost - points}</b> para {next.name}</span>
            </div>
          )}
        </div>

        {ready.length > 0 && (
          <div className="readyBanner">
            🎉 ¡Ya podés canjear {ready.length === 1 ? ready[0].name : `${ready.length} premios`}! Avisame en tu próximo turno.
          </div>
        )}

        {rewards.length > 0 && (
          <section className="publicStep" style={{ animationDelay: "0.3s" }}>
            <div className="stepLabel">Premios</div>
            {rewards.map((r, i) => {
              const ok = r.cost <= points;
              return (
                <div key={r.name} className={`rewardRow ${ok ? "rewardOk" : ""}`}>
                  <div className="rewardTopLine">
                    <b>{r.name}</b>
                    <span>{ok ? "¡Lo tenés! 💖" : `${r.cost} pts`}</span>
                  </div>
                  {r.detail && <div className="rewardDetail">{r.detail}</div>}
                  <div className="pointsTrack small">
                    <div
                      className="pointsFill"
                      style={{ width: grow ? `${Math.min(100, (points / r.cost) * 100)}%` : 0, transitionDelay: `${0.15 * i}s` }}
                    />
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {rules.length > 0 && (
          <p className="pointsRules">Sumás {rules.join(" y ")}.</p>
        )}

        {wa && (
          <a className="primaryBtn revealBtn" href={wa} target="_blank" rel="noreferrer">
            Reservar mi turno
          </a>
        )}
      </div>
    </div>
  );
}
