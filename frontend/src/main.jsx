import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import GiftReveal from "./GiftReveal.jsx";
import TurnosPage from "./TurnosPage.jsx";
import PuntosPage from "./PuntosPage.jsx";
import { readGiftLink, readLinkData, PUNTOS_HASH, TURNOS_HASH } from "./utils";
import "./styles.css";

// Los links que se mandan a las clientas (gift card, horarios libres, puntos) abren su página
// pública, sin clave y sin tocar los datos del salón. Cualquier otra dirección abre la app.
function pageFor(hash) {
  const gift = readGiftLink(hash);
  if (gift) return <GiftReveal gift={gift} />;
  const turnos = readLinkData(hash, TURNOS_HASH);
  if (turnos && Array.isArray(turnos.g)) return <TurnosPage data={turnos} />;
  const puntos = readLinkData(hash, PUNTOS_HASH);
  if (puntos && puntos.n) return <PuntosPage data={puntos} />;
  return <App />;
}

// si se abre otro link en la misma pestaña (solo cambia el #), se recarga para mostrar la página que corresponde
window.addEventListener("hashchange", () => window.location.reload());

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>{pageFor(window.location.hash)}</React.StrictMode>
);

// guarda la app en el celu para que abra sin internet
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}
