import React, { useEffect, useMemo, useState } from "react";
import { fmtDateLabel, fmtDateNumeric, fmtMoney, minToTime, startTimes, toLocalDateStr } from "./utils";

// Página pública del link "horarios libres": elige servicio, día y hora, y escribe por WhatsApp.
// Los horarios vienen dentro del link (una foto de la agenda del día en que se mandó).

const fmtDuration = (min) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
};

const dayName = (date, today) => {
  if (date === today) return "Hoy";
  const label = fmtDateLabel(date);
  return label.charAt(0).toUpperCase() + label.slice(1).toLowerCase();
};

export default function TurnosPage({ data }) {
  const services = useMemo(
    () => (data.s || []).map(([name, duration, price]) => ({ name, duration: Number(duration) || 60, price: Number(price) || 0 })),
    [data]
  );
  const [service, setService] = useState(services.length === 1 ? services[0] : null);
  const [pick, setPick] = useState(null); // { date, min }

  useEffect(() => {
    document.title = "Reservá tu turno · by Emi";
  }, []);

  const now = new Date();
  const today = toLocalDateStr(now);
  const nowMin = now.getHours() * 60 + now.getMinutes() + 60;

  const days = useMemo(() => {
    if (!service) return [];
    return (data.g || [])
      .filter(([date]) => date >= today)
      .map(([date, gaps]) => ({
        date,
        times: startTimes(gaps, service.duration).filter((t) => date > today || t >= nowMin),
      }))
      .filter((d) => d.times.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service, data, today]);

  const chooseService = (s) => {
    setService(s);
    setPick(null);
  };

  const message = pick
    ? `¡Hola! 💅 Quiero reservar ${service.name} el ${fmtDateLabel(pick.date)} a las ${minToTime(pick.min)}. Mi nombre es `
    : "¡Hola! 💅 Quiero reservar un turno. ";
  const wa = data.w ? `https://wa.me/${data.w}?text=${encodeURIComponent(message)}` : "";

  return (
    <div className="publicPage">
      <div className="publicInner">
        <div className="revealBrand">
          by <em>Emi</em>
          <span>Nails studio</span>
        </div>

        <header className="publicHead">
          <h1>Reservá tu turno</h1>
          <p>Horarios libres al {fmtDateNumeric(data.t)}. Elegí y me escribís por WhatsApp para confirmarlo.</p>
        </header>

        <section className="publicStep" style={{ animationDelay: "0.1s" }}>
          <div className="stepLabel"><span>1</span> ¿Qué te querés hacer?</div>
          <div className="serviceGrid">
            {services.map((s) => (
              <button
                key={s.name}
                className={`serviceCard ${service?.name === s.name ? "serviceActive" : ""}`}
                onClick={() => chooseService(s)}
                aria-pressed={service?.name === s.name}
              >
                <b>{s.name}</b>
                <span>
                  {fmtDuration(s.duration)}
                  {s.price > 0 && ` · ${fmtMoney(s.price)}`}
                </span>
              </button>
            ))}
          </div>
        </section>

        {service && (
          <section className="publicStep" key={service.name}>
            <div className="stepLabel"><span>2</span> Elegí día y hora</div>
            {days.length === 0 ? (
              <div className="publicEmpty">
                No me quedan horarios para {service.name} en estos días.
                {wa && " Escribime y buscamos uno."}
              </div>
            ) : (
              days.map((d, i) => (
                <div key={d.date} className="slotDay" style={{ animationDelay: `${0.05 * i}s` }}>
                  <div className="slotDayName">{dayName(d.date, today)}</div>
                  <div className="slotTimes">
                    {d.times.map((t) => {
                      const active = pick?.date === d.date && pick?.min === t;
                      return (
                        <button
                          key={t}
                          className={`slotTime ${active ? "slotActive" : ""}`}
                          onClick={() => setPick(active ? null : { date: d.date, min: t })}
                          aria-pressed={active}
                        >
                          {minToTime(t)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </section>
        )}

        {!pick && wa && (
          <a className="linkBtn publicFallback" href={wa} target="_blank" rel="noreferrer">
            ¿No encontrás horario? Escribime
          </a>
        )}
      </div>

      {pick && (
        <div className="pickBar" role="status">
          <div className="pickInfo">
            <b>{service.name}</b>
            <span>
              {dayName(pick.date, today)} · {minToTime(pick.min)}
            </span>
          </div>
          {wa ? (
            <a className="primaryBtn" href={wa} target="_blank" rel="noreferrer">Pedir por WhatsApp</a>
          ) : (
            <span className="hint">Escribile al salón para reservar</span>
          )}
        </div>
      )}
    </div>
  );
}
