import React from "react";
import { fmtDateNumeric, giftDesign, giftValueLabel } from "./utils";

// ---------- el diseño de la tarjeta ----------
// La vista en pantalla (CSS) y la imagen que se comparte (canvas) usan las mismas medidas:
// la tarjeta mide 1200 x 750 y en pantalla 1cqw = 12px de la imagen.

const PETALS = [0, 72, 144, 216, 288];

function Flower({ color }) {
  return (
    <svg className="giftFlower" viewBox="-100 -100 200 200" aria-hidden="true">
      {PETALS.map((a) => (
        <circle key={a} cx={Math.cos(((a - 90) * Math.PI) / 180) * 48} cy={Math.sin(((a - 90) * Math.PI) / 180) * 48} r="44" fill={color} />
      ))}
      <circle r="26" fill={color} />
    </svg>
  );
}

export function GiftCardArt({ card }) {
  const d = giftDesign(card.design);
  const style = {
    "--g1": d.colors[0],
    "--g2": d.colors[1],
    "--g3": d.colors[2],
    "--gInk": d.ink,
    "--gAccent": d.accent,
  };
  return (
    <div className="giftArt" style={style} role="img" aria-label={`Gift card para ${card.toName}, vale por ${giftValueLabel(card)}`}>
      <span className="giftBlob giftBlobA" />
      <span className="giftBlob giftBlobB" />
      <Flower color={d.accent} />
      <div className="giftTop">
        <span className="giftBrand">by <em>Emi</em></span>
        <span className="giftEyebrow">GIFT CARD</span>
      </div>
      <div className="giftLabel" style={{ top: "28%" }}>PARA</div>
      <div className="giftName">{card.toName}</div>
      <div className="giftLabel" style={{ top: "51%" }}>VALE POR</div>
      <div className="giftValue">{giftValueLabel(card)}</div>
      {card.message && <div className="giftMessage">{card.message}</div>}
      <div className="giftFoot">
        <span>{card.from ? `De: ${card.from}` : ""}</span>
        <span className="giftCode">
          {card.code && <b>{card.code}</b>}
          {card.expires && <span>Vence {fmtDateNumeric(card.expires)}</span>}
        </span>
      </div>
    </div>
  );
}

export async function renderGiftCard(card) {
  const W = 1200;
  const H = 750;
  const PAD = 72;
  const d = giftDesign(card.design);
  const serif = "Fraunces, Georgia, serif";
  const sans = "'DM Sans', system-ui, sans-serif";
  if (document.fonts?.load) {
    await Promise.all(
      [`600 80px ${serif}`, `italic 600 80px ${serif}`, `500 30px ${sans}`, `700 30px ${sans}`].map((f) =>
        document.fonts.load(f).catch(() => {})
      )
    );
  }

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const x = canvas.getContext("2d");

  x.beginPath();
  x.roundRect ? x.roundRect(0, 0, W, H, 48) : x.rect(0, 0, W, H);
  x.clip();

  const bg = x.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, d.colors[0]);
  bg.addColorStop(1, d.colors[1]);
  x.fillStyle = bg;
  x.fillRect(0, 0, W, H);

  const circle = (cx, cy, r) => {
    x.beginPath();
    x.arc(cx, cy, r, 0, Math.PI * 2);
    x.fill();
  };
  x.fillStyle = d.colors[2];
  x.globalAlpha = 0.45;
  circle(W - 60, H + 60, 330);
  circle(W - 40, -80, 200);
  // flor (mismas proporciones que el SVG: centro en 84% / 70%, 30% del ancho)
  x.globalAlpha = 0.13;
  x.fillStyle = d.accent;
  const fx = W * 0.84;
  const fy = H * 0.7;
  const k = (W * 0.3) / 200;
  // un solo trazo con todos los pétalos, para que no se oscurezcan donde se cruzan
  const flower = new Path2D();
  const addCircle = (cx, cy, r) => {
    flower.moveTo(cx + r, cy);
    flower.arc(cx, cy, r, 0, Math.PI * 2);
  };
  for (const a of PETALS) {
    const rad = ((a - 90) * Math.PI) / 180;
    addCircle(fx + Math.cos(rad) * 48 * k, fy + Math.sin(rad) * 48 * k, 44 * k);
  }
  addCircle(fx, fy, 26 * k);
  x.fill(flower);
  x.globalAlpha = 1;

  const text = (str, px, py, font, color, align = "left", maxWidth) => {
    x.font = font;
    x.fillStyle = color;
    x.textAlign = align;
    x.textBaseline = "alphabetic";
    x.fillText(str, px, py, maxWidth);
  };
  const spaced = (on) => {
    if ("letterSpacing" in x) x.letterSpacing = on ? "6px" : "0px";
  };
  // achica la letra hasta que entre en el ancho
  const fit = (str, weight, family, size, maxW) => {
    let s = size;
    x.font = `${weight} ${s}px ${family}`;
    while (s > 30 && x.measureText(str).width > maxW) {
      s -= 4;
      x.font = `${weight} ${s}px ${family}`;
    }
    return `${weight} ${s}px ${family}`;
  };

  // marca
  x.font = `500 34px ${sans}`;
  const byW = x.measureText("by ").width;
  text("by ", PAD, 104, `500 34px ${sans}`, d.ink);
  text("Emi", PAD + byW, 104, `italic 600 46px ${serif}`, d.accent);
  spaced(true);
  text("GIFT CARD", W - PAD, 100, `700 24px ${sans}`, d.accent, "right");

  // para / vale por
  text("PARA", PAD, H * 0.28 + 22, `700 22px ${sans}`, d.ink);
  spaced(false);
  const name = card.toName || "";
  text(name, PAD, H * 0.28 + 102, fit(name, "italic 600", serif, 80, W - PAD * 2), d.ink);
  spaced(true);
  text("VALE POR", PAD, H * 0.51 + 22, `700 22px ${sans}`, d.ink);
  spaced(false);
  const value = giftValueLabel(card);
  text(value, PAD, H * 0.51 + 112, fit(value, "600", serif, 96, W - PAD * 2), d.accent);

  if (card.message) {
    text(card.message, PAD, H * 0.51 + 170, fit(card.message, "500", sans, 30, W * 0.62), d.ink);
  }

  // pie
  if (card.from) text(`De: ${card.from}`, PAD, H - 62, `500 28px ${sans}`, d.ink, "left", W * 0.5);
  if (card.code) {
    spaced(true);
    text(card.code, W - PAD, card.expires ? H - 96 : H - 62, `700 30px ${sans}`, d.ink, "right");
    spaced(false);
  }
  if (card.expires) text(`Vence ${fmtDateNumeric(card.expires)}`, W - PAD, H - 58, `500 24px ${sans}`, d.ink, "right");

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No se pudo armar la imagen"))), "image/png")
  );
}
