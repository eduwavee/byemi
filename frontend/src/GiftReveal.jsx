import React, { useEffect, useMemo, useState } from "react";
import { GiftCardArt, renderGiftCard } from "./GiftArt";
import { shareFile } from "./api";
import { firstName, fmtDateNumeric, giftDesign, giftValueLabel, toLocalDateStr } from "./utils";

// Página pública que ve la clienta al abrir el link de su gift card.
// No pide clave ni lee datos del celular: todo viene dentro del link.

const AUTO_OPEN_MS = 2600;
const OPEN_MS = 1700;

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export default function GiftReveal({ gift }) {
  const [stage, setStage] = useState(() => (reducedMotion() ? "done" : "closed")); // closed | opening | done
  const [run, setRun] = useState(0); // para "ver de nuevo"
  const [saving, setSaving] = useState(false);
  const d = giftDesign(gift.design);
  const name = firstName(gift.toName);
  const expired = gift.expires && gift.expires < toLocalDateStr(new Date());

  useEffect(() => {
    document.title = `Un regalo para ${name} 🎁`;
  }, [name]);

  const open = () => {
    if (stage !== "closed") return;
    setStage("opening");
  };

  // se abre sola si no la tocan
  useEffect(() => {
    if (stage === "closed") {
      const t = setTimeout(open, AUTO_OPEN_MS);
      return () => clearTimeout(t);
    }
    if (stage === "opening") {
      const t = setTimeout(() => setStage("done"), OPEN_MS);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, run]);

  const replay = () => {
    setRun((r) => r + 1);
    setStage("closed");
  };

  const confetti = useMemo(() => {
    const colors = [d.accent, d.colors[0], d.colors[1], "#FFEFB8", "#CDEEDF", "#FFFFFF"];
    return Array.from({ length: 44 }, (_, i) => {
      const angle = (i / 44) * Math.PI * 2 + Math.random() * 0.4;
      const dist = 120 + Math.random() * 150;
      return {
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist * 0.8 - 60,
        r: Math.round(Math.random() * 720 - 360),
        c: colors[i % colors.length],
        round: i % 3 === 0,
        delay: Math.random() * 0.15,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, gift.design]);

  const save = async () => {
    setSaving(true);
    try {
      await shareFile(await renderGiftCard(gift), `gift-card-${gift.code}.png`);
    } catch {
      // si el usuario cancela o el navegador no deja, no pasa nada
    } finally {
      setSaving(false);
    }
  };

  const booking = gift.salonWhatsApp
    ? `https://wa.me/${gift.salonWhatsApp}?text=${encodeURIComponent(
        `¡Hola! Soy ${gift.toName}. Tengo la gift card ${gift.code} 🎁 (vale por ${giftValueLabel(gift)}) y quiero reservar un turno 💅`
      )}`
    : "";

  const style = { "--g1": d.colors[0], "--g2": d.colors[1], "--g3": d.colors[2], "--gAccent": d.accent, "--gInk": d.ink };

  return (
    <div className={`reveal reveal-${stage}`} style={style} key={run}>
      <div className="revealInner">
        <div className="revealBrand">
          by <em>Emi</em>
          <span>Nails studio</span>
        </div>

        <div className="revealHeadline" aria-live="polite">
          {stage === "done" ? (
            <h1>¡Es para vos, {name}! 💖</h1>
          ) : (
            <>
              <h1>{name}, tenés un regalo</h1>
              <p>Tocá la caja para abrirlo</p>
            </>
          )}
        </div>

        <div className="revealStage">
          {stage !== "done" && (
            <button className="giftBox" onClick={open} aria-label="Abrir el regalo">
              <span className="boxGlow" aria-hidden="true" />
              <span className="boxLid" aria-hidden="true">
                <span className="bowLoop bowLeft" />
                <span className="bowLoop bowRight" />
                <span className="bowKnot" />
                <span className="ribbonV" />
              </span>
              <span className="boxBody" aria-hidden="true">
                <span className="ribbonV" />
              </span>
            </button>
          )}

          {stage === "opening" && (
            <div className="confetti" aria-hidden="true">
              {confetti.map((p, i) => (
                <span
                  key={i}
                  className={p.round ? "confettiDot" : "confettiBit"}
                  style={{ "--x": `${p.x}px`, "--y": `${p.y}px`, "--r": `${p.r}deg`, background: p.c, animationDelay: `${0.25 + p.delay}s` }}
                />
              ))}
            </div>
          )}

          {stage !== "closed" && (
            <div className="revealCard">
              <GiftCardArt card={gift} />
            </div>
          )}
        </div>

        {stage === "done" && (
          <div className="revealDetails">
            {gift.message && <p className="revealMessage">“{gift.message}”</p>}
            {gift.from && <p className="revealFrom">De parte de {gift.from}</p>}

            <div className="revealFacts">
              <div>
                <span>Vale por</span>
                <b>{giftValueLabel(gift)}</b>
              </div>
              <div>
                <span>Código</span>
                <b className="revealCode">{gift.code}</b>
              </div>
              {gift.expires && (
                <div>
                  <span>{expired ? "Venció el" : "Válida hasta"}</span>
                  <b>{fmtDateNumeric(gift.expires)}</b>
                </div>
              )}
            </div>

            {expired && <p className="revealWarn">Esta gift card ya venció. Escribile al salón para ver si se puede usar igual.</p>}

            <div className="revealActions">
              {booking && (
                <a className="primaryBtn revealBtn" href={booking} target="_blank" rel="noreferrer">
                  Reservar mi turno
                </a>
              )}
              <button className="secondaryBtn revealBtn" onClick={save} disabled={saving}>
                {saving ? "Guardando…" : "Guardar la tarjeta"}
              </button>
            </div>
            <p className="revealHint">Mostrá el código cuando vayas al salón.</p>
            <button className="linkBtn" onClick={replay}>Ver la animación de nuevo</button>
          </div>
        )}
      </div>
    </div>
  );
}
