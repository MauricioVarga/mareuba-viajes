import React, { useState } from "react";
import { card, btnPrimary, btnGhost, fmtFecha } from "./ui";
import { descartarAccion, dependientesDe, ETIQUETAS_ACCION } from "./data";

/* -----------------------------------------------------------------------
   Lista de lo que quedó guardado en el celular esperando enviarse. Antes
   solo se veía un número ("Hay 3 cambios esperando"); ahora se ve QUÉ es
   cada cosa y, si la base la rechazó, POR QUÉ — con opción de reintentar
   o descartarla. Nada se borra sin que la persona lo confirme.
----------------------------------------------------------------------- */
export default function PanelPendientes({ cola, online, sincronizando, onReintentar, onCambio }) {
  const [abierto, setAbierto] = useState(false);
  const [confirmando, setConfirmando] = useState(null); // id de la acción a descartar

  const conError = cola.filter((a) => a.error).length;
  if (cola.length === 0) return null;

  const descartar = async (accion) => {
    await descartarAccion(accion.id);
    setConfirmando(null);
    onCambio();
  };

  const color = conError > 0
    ? { backgroundColor: "#FBEAEA", color: "#D32F2F", borderColor: "rgba(211,47,47,0.4)" }
    : { backgroundColor: "rgba(46,125,50,0.1)", color: "#2E7D32", borderColor: "rgba(46,125,50,0.2)" };

  let titulo;
  if (conError > 0) titulo = `${conError} cambio(s) no se pudieron enviar — tocá para ver por qué.`;
  else if (sincronizando) titulo = "Sincronizando cambios guardados…";
  else if (!online) titulo = `${cola.length} cambio(s) guardados en el celular. Se enviarán solos cuando vuelva la señal.`;
  else titulo = `${cola.length} cambio(s) esperando enviarse.`;

  return (
    <div className="mb-4">
      <button type="button" onClick={() => setAbierto(!abierto)}
        className="w-full text-left text-sm px-4 py-2.5 rounded-lg border font-medium" style={color}>
        {titulo} <span className="underline ml-1">{abierto ? "Ocultar" : "Ver detalle"}</span>
      </button>

      {abierto && (
        <div className="mt-2 space-y-2">
          {cola.map((a) => {
            const dependientes = dependientesDe(cola, a);
            return (
              <div key={a.id} className={card + " py-3"}>
                <div className="flex justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium text-[#1A1A1A]">{ETIQUETAS_ACCION[a.tipo] || a.tipo}</div>
                    <div className="text-xs text-[#555555]">Guardado: {fmtFecha(a.creado_en)}</div>
                  </div>
                  {!a.error && <div className="text-xs text-[#555555] self-center">Esperando…</div>}
                </div>
                {a.error && (
                  <div className="mt-2 text-sm rounded-lg p-2.5" style={{ backgroundColor: "#FBEAEA", color: "#D32F2F" }}>
                    {a.error}
                    {a.detalle && <div className="text-xs opacity-80 mt-1 font-mono break-words">{a.detalle}</div>}
                  </div>
                )}
                {a.error && (
                  confirmando === a.id ? (
                    <div className="mt-3">
                      <div className="text-sm text-[#1A1A1A] mb-2">
                        Se va a borrar de este celular y <b>no se va a enviar</b>
                        {dependientes.length > 0 ? `, junto con ${dependientes.length} acción(es) que dependen de ésta` : ""}. ¿Seguro?
                      </div>
                      <div className="flex gap-2">
                        <button className="inline-flex items-center justify-center min-h-[56px] bg-[#D32F2F] text-white font-bold text-sm px-5 rounded-xl"
                          onClick={() => descartar(a)}>Sí, descartar</button>
                        <button className={btnGhost} onClick={() => setConfirmando(null)}>Volver</button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 flex gap-2 flex-wrap">
                      <button className={btnPrimary} disabled={!online || sincronizando} onClick={onReintentar}>
                        {sincronizando ? "Reintentando…" : "Reintentar ahora"}
                      </button>
                      <button className={btnGhost} onClick={() => setConfirmando(a.id)}>Descartar</button>
                    </div>
                  )
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
