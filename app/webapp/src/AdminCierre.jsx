import React, { useState, useMemo } from "react";
import { card, inputCls, btnPrimary, btnGhost, Badge, ErrorBanner, fmtFecha, avisar } from "./ui";
import { cerrarMes, reabrirMes, mensajeAmigable } from "./data";
import { periodoDe, nombreMes, descargarExcelMes } from "./exportMensual";

/* Cierre mensual + Excel contable. Solo administración.
   Un mes cerrado queda bloqueado en la base de datos: nadie puede agregar
   ni modificar viajes, combustible, peajes ni caja de ese mes (hasta que
   administración lo reabra, dejando un motivo registrado). */

const aPeriodoFecha = (p) => `${p}-01`;

export default function AdminCierre({ cierres = [], viajes, cargamentos, combustible, peajes, todosMovimientosCaja, catalogos, usuarios, reload }) {
  const hoy = periodoDe(new Date().toISOString());
  const meses = useMemo(() => {
    const s = new Set(viajes.map((v) => periodoDe(v.fecha_hora_salida)));
    cierres.forEach((c) => s.add(String(c.periodo).slice(0, 7)));
    s.add(hoy);
    return [...s].sort().reverse();
  }, [viajes, cierres, hoy]);
  const [periodo, setPeriodo] = useState(() => meses.find((m) => m < hoy) || hoy);
  const [nota, setNota] = useState("");
  const [motivo, setMotivo] = useState("");
  const [confirmando, setConfirmando] = useState(null); // "cerrar" | "reabrir"
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState("");

  const vigente = cierres.find((c) => String(c.periodo).slice(0, 7) === periodo && !c.reabierto_en);
  const historial = cierres.filter((c) => String(c.periodo).slice(0, 7) === periodo);
  const enCurso = viajes.filter((v) => v.id_estado === "EST_CURSO" && periodoDe(v.fecha_hora_salida) === periodo).length;
  const esMesActualOFuturo = periodo >= hoy;

  const ejecutar = async (fn, textoOk) => {
    setTrabajando(true); setError("");
    try {
      await fn();
      avisar(textoOk);
      setConfirmando(null); setNota(""); setMotivo("");
      await reload();
    } catch (e) {
      setError(mensajeAmigable(e));
    } finally { setTrabajando(false); }
  };

  const descargar = () =>
    descargarExcelMes(periodo, { viajes, cargamentos, combustible, peajes, movimientos: todosMovimientosCaja || [], catalogos, usuarios });

  return (
    <div className="space-y-5 max-w-2xl">
      <div className={card}>
        <label className="block text-sm font-medium mb-1">Mes</label>
        <select className={inputCls} value={periodo} onChange={(e) => { setPeriodo(e.target.value); setConfirmando(null); setError(""); }} aria-label="Mes">
          {meses.map((m) => <option key={m} value={m}>{nombreMes(m)}</option>)}
        </select>

        <div className="mt-4 flex items-center gap-2">
          {vigente ? <Badge tone="red">Cerrado</Badge> : <Badge tone="green">Abierto</Badge>}
          {vigente && <span className="text-xs text-[#555555]">desde {fmtFecha(vigente.cerrado_en)}</span>}
        </div>
        {vigente?.nota && <div className="text-sm text-[#555555] mt-1">Nota: {vigente.nota}</div>}

        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={btnGhost} onClick={descargar}>Descargar Excel del mes</button>
        </div>
      </div>

      <div className={card}>
        {!vigente ? (
          <>
            <div className="font-medium mb-1">Cerrar {nombreMes(periodo)}</div>
            <p className="text-sm text-[#555555] mb-3">
              Al cerrar el mes, nadie podrá agregar ni modificar viajes, combustible, peajes ni movimientos de caja de ese período. Si hace falta corregir algo, se puede reabrir dejando un motivo.
            </p>
            {esMesActualOFuturo && <p className="text-sm text-[#B26A00] mb-3">Solo se pueden cerrar meses que ya terminaron.</p>}
            {enCurso > 0 && <p className="text-sm text-[#B26A00] mb-3">Hay {enCurso} viaje(s) todavía en curso en este mes. Cerralos o anulalos antes de cerrar el mes (pestaña Alertas).</p>}
            {confirmando === "cerrar" ? (
              <div className="space-y-3">
                <input className={inputCls} placeholder="Nota (opcional)" value={nota} onChange={(e) => setNota(e.target.value)} aria-label="Nota del cierre" />
                <div className="flex gap-2">
                  <button type="button" className={btnPrimary} disabled={trabajando} onClick={() => ejecutar(() => cerrarMes(aPeriodoFecha(periodo), nota), "Mes cerrado")}>
                    {trabajando ? "Cerrando…" : "Sí, cerrar el mes"}
                  </button>
                  <button type="button" className={btnGhost} onClick={() => setConfirmando(null)}>Cancelar</button>
                </div>
              </div>
            ) : (
              <button type="button" className={btnPrimary} disabled={esMesActualOFuturo || enCurso > 0} onClick={() => setConfirmando("cerrar")}>Cerrar mes</button>
            )}
          </>
        ) : (
          <>
            <div className="font-medium mb-1">Reabrir {nombreMes(periodo)}</div>
            <p className="text-sm text-[#555555] mb-3">Solo para corregir algo puntual. Queda registrado quién reabrió y por qué. Después conviene volver a cerrarlo.</p>
            {confirmando === "reabrir" ? (
              <div className="space-y-3">
                <input className={inputCls} placeholder="Motivo (obligatorio, mínimo 5 letras)" value={motivo} onChange={(e) => setMotivo(e.target.value)} aria-label="Motivo de la reapertura" />
                <div className="flex gap-2">
                  <button type="button" className={btnPrimary} disabled={trabajando || motivo.trim().length < 5} onClick={() => ejecutar(() => reabrirMes(aPeriodoFecha(periodo), motivo.trim()), "Mes reabierto")}>
                    {trabajando ? "Reabriendo…" : "Sí, reabrir"}
                  </button>
                  <button type="button" className={btnGhost} onClick={() => setConfirmando(null)}>Cancelar</button>
                </div>
              </div>
            ) : (
              <button type="button" className={btnGhost} onClick={() => setConfirmando("reabrir")}>Reabrir mes</button>
            )}
          </>
        )}
        {error && <div className="mt-3"><ErrorBanner message={error} /></div>}
      </div>

      {historial.length > 0 && (
        <div className={card}>
          <div className="font-medium mb-2">Historial de {nombreMes(periodo)}</div>
          <ul className="text-sm space-y-2">
            {historial.map((c) => (
              <li key={c.id_cierre} className="border-b border-[#CCCCCC]/40 pb-2">
                Cerrado el {fmtFecha(c.cerrado_en)}{c.nota ? ` — ${c.nota}` : ""}
                {c.reabierto_en && <div className="text-[#B26A00]">Reabierto el {fmtFecha(c.reabierto_en)}: {c.motivo_reapertura}</div>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
