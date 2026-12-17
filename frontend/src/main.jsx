import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import GiftReveal from "./GiftReveal.jsx";
import { readGiftLink } from "./utils";
import "./styles.css";

// el link de una gift card abre la página del regalo, sin clave y sin tocar los datos del salón
const gift = readGiftLink(window.location.hash);

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>{gift ? <GiftReveal gift={gift} /> : <App />}</React.StrictMode>
);

// guarda la app en el celu para que abra sin internet
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}
