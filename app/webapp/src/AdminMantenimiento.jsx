import React, { useState } from "react";
import { card, inputCls, btnPrimary, btnGhost, Badge, ErrorBanner, avisar } from "./ui";
import { crearPlanMantenimiento, actualizarPlanMantenimiento, registrarMantenimiento, mensajeAmigable } from "./data";
import { kmActualVehiculo, estadoMantenimiento } from "./mantenimiento";

/* Mantenimiento por kilómetros. Administración define planes
   ("cambio de aceite cada 15.000 km") y registra cuando se hicieron;
   Gerencia los ve. El semáforo compara con el odómetro más alto del vehículo. */

const n = (x) => Number(x).toLocaleString("es-AR");
const TONO = { OK: "green", PROXIMO: "amber", VENCIDO: "red", SIN_DATOS: "slate" };
const TEXTO = { OK: "Al día", PROXIMO: "Próximo", VENCIDO: "Vencido", SIN_DATOS: "Sin datos" };

export default function AdminMantenimiento({ planes = [], viajes, catalogos, reload, puedeEditar = true }) {
  const [form, setForm] = useState(null);       // alta de plan
  const [haciendo, setHaciendo] = useState(null); // { plan, km, obs }
  const [error, setError] = useState("");
  const [trabajando, setTrabajando] = useState(false);

  const nombreVeh = (id) => catalogos.vehiculos.find((v) => v.id_vehiculo === id)?.nombre_vehiculo || id;
  const activos = planes.filter((p) => p.activo);
  const filas = activos
    .map((p) => { const km = kmActualVehiculo(p.id_vehiculo, viajes); return { p, km, ...estadoMantenimiento(p, km) }; })
    .sort((a, b) => ({ VENCIDO: 0, PROXIMO: 1, SIN_DATOS: 2, OK: 3 }[a.estado] - { VENCIDO: 0, PROXIMO: 1, SIN_DATOS: 2, OK: 3 }[b.estado]));

  const correr = async (fn, ok) => {
    setTrabajando(true); setError("");
    try { await fn(); avisar(ok); setForm(null); setHaciendo(null); await reload(); }
    catch (e) { setError(mensajeAmigable(e)); }
    finally { setTrabajando(false); }
  };

  const guardarPlan = () => {
    if (!form.id_vehiculo) return setError("Elegí el vehículo.");
    if (!form.tarea.trim()) return setError("Escribí la tarea (por ejemplo: Cambio de aceite).");
    if (!(Number(form.cada_km) > 0)) return setError("Indicá cada cuántos km se repite (mayor que cero).");
    if (form.ultimo_km === "" || Number(form.ultimo_km) < 0) return setError("Indicá a qué km se hizo la última vez (si nunca, 0).");
    correr(() => crearPlanMantenimiento(form), "Plan creado");
  };

  return (
    <div className="space-y-5">
      {puedeEditar && !form && <button type="button" className={btnPrimary} onClick={() => { setForm({ id_vehiculo: "", tarea: "", cada_km: "", ultimo_km: "" }); setError(""); }}>Nuevo plan</button>}

      {form && (
        <div className={card + " max-w-xl space-y-3"}>
          <select className={inputCls} aria-label="Vehículo" value={form.id_vehiculo} onChange={(e) => setForm({ ...form, id_vehiculo: e.target.value })}>
            <option value="">Vehículo…</option>
            {catalogos.vehiculos.filter((v) => v.activo !== false).map((v) => <option key={v.id_vehiculo} value={v.id_vehiculo}>{v.nombre_vehiculo}</option>)}
          </select>
          <input className={inputCls} aria-label="Tarea" placeholder="Tarea (ej: Cambio de aceite)" value={form.tarea} onChange={(e) => setForm({ ...form, tarea: e.target.value })} />
          <input className={inputCls} aria-label="Cada cuántos km" type="number" inputMode="numeric" placeholder="Se repite cada (km)" value={form.cada_km} onChange={(e) => setForm({ ...form, cada_km: e.target.value })} />
          <input className={inputCls} aria-label="Km de la última vez" type="number" inputMode="numeric" placeholder="Se hizo por última vez a los (km)" value={form.ultimo_km} onChange={(e) => setForm({ ...form, ultimo_km: e.target.value })} />
          <div className="flex gap-2">
            <button type="button" className={btnPrimary} disabled={trabajando} onClick={guardarPlan}>{trabajando ? "Guardando…" : "Guardar plan"}</button>
            <button type="button" className={btnGhost} onClick={() => { setForm(null); setError(""); }}>Cancelar</button>
          </div>
        </div>
      )}
      {error && <ErrorBanner message={error} />}

      {filas.length === 0 ? (
        <div className={card + " text-sm text-[#555555]"}>Todavía no hay planes de mantenimiento.</div>
      ) : (
        <div className="space-y-3">
          {filas.map(({ p, km, estado, proximoKm, restante }) => (
            <div key={p.id_plan} className={card}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-medium">{nombreVeh(p.id_vehiculo)} — {p.tarea}</div>
                  <div className="text-sm text-[#555555]">
                    Cada {n(p.cada_km)} km · último a los {n(p.ultimo_km)} km · toca a los {n(proximoKm)} km
                  </div>
                  <div className="text-sm text-[#555555]">
                    {km == null ? "Sin viajes registrados para este vehículo." : restante < 0 ? `Va por ${n(km)} km: pasado por ${n(-restante)} km.` : `Va por ${n(km)} km: faltan ${n(restante)} km.`}
                  </div>
                </div>
                <Badge tone={TONO[estado]}>{TEXTO[estado]}</Badge>
              </div>
              {puedeEditar && (haciendo?.plan.id_plan === p.id_plan ? (
                <div className="mt-3 space-y-2">
                  <input className={inputCls} type="number" inputMode="numeric" aria-label="Km al hacerlo" value={haciendo.km} onChange={(e) => setHaciendo({ ...haciendo, km: e.target.value })} />
                  <input className={inputCls} aria-label="Observaciones" placeholder="Observaciones (opcional)" value={haciendo.obs} onChange={(e) => setHaciendo({ ...haciendo, obs: e.target.value })} />
                  <div className="flex gap-2">
                    <button type="button" className={btnPrimary} disabled={trabajando || !(Number(haciendo.km) >= 0) || haciendo.km === ""}
                      onClick={() => correr(() => registrarMantenimiento(p.id_plan, haciendo.km, haciendo.obs), "Mantenimiento registrado")}>
                      {trabajando ? "Guardando…" : "Confirmar"}
                    </button>
                    <button type="button" className={btnGhost} onClick={() => setHaciendo(null)}>Cancelar</button>
                  </div>
                </div>
              ) : (
                <div className="mt-3 flex gap-2 flex-wrap">
                  <button type="button" className={btnGhost} onClick={() => { setHaciendo({ plan: p, km: km ?? "", obs: "" }); setError(""); }}>Registrar que se hizo</button>
                  <button type="button" className={btnGhost} onClick={() => correr(() => actualizarPlanMantenimiento(p.id_plan, { activo: false }), "Plan desactivado")}>Desactivar</button>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
