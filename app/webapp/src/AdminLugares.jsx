import React, { useState, useMemo } from "react";
import { Field, card, inputCls, btnPrimary, btnGhost, ErrorBanner, avisar } from "./ui";
import { unirLugares, actualizarCatalogo, mensajeAmigable } from "./data";
import { detectarPosiblesDuplicados } from "./lugares";

/* Panel de la pestaña Lugares (administración):
   - lugares cargados por choferes, para confirmar o unir con uno existente
   - posibles duplicados sugeridos
   - unión manual de dos lugares (con motivo, queda registrada) */

const btnAccion = "inline-flex items-center min-h-[44px] px-2 text-sm font-medium hover:underline";

export default function AdminLugares({ lugares, viajes, combustible = [], peajes = [], usuarios = [], reload }) {
  const [union, setUnion] = useState(null); // { conservar, descartar }
  const [error, setError] = useState("");
  const activos = useMemo(() => lugares.filter((l) => l.activo !== false), [lugares]);
  const porRevisar = activos.filter((l) => l.a_revisar);
  const pares = useMemo(() => detectarPosiblesDuplicados(lugares), [lugares]);

  const usos = (id) => viajes.filter((v) => v.id_origen === id || v.id_destino === id).length;
  const quien = (id) => { const u = usuarios.find((x) => x.id_usuario === id); return u ? `${u.nombre} ${u.apellido}` : "un chofer"; };

  const confirmar = async (l) => {
    setError("");
    try { await actualizarCatalogo("lugares", "id_lugar", l.id_lugar, { a_revisar: false }); avisar(`«${l.nombre_lugar}» confirmado`); await reload(); }
    catch (e) { setError(mensajeAmigable(e)); }
  };

  if (union) {
    return <UnirLugares activos={activos} inicial={union} viajes={viajes} combustible={combustible} peajes={peajes}
      onDone={() => { setUnion(null); reload(); }} onCancel={() => setUnion(null)} />;
  }

  return (
    <div className="space-y-4 mb-6">
      <div className="flex gap-2 flex-wrap">
        <button className={btnGhost} onClick={() => setUnion({ conservar: "", descartar: "" })}>Unir dos lugares</button>
      </div>
      {error && <ErrorBanner message={error} />}

      {porRevisar.length > 0 && (
        <div className={card}>
          <div className="font-medium mb-1">Lugares nuevos para revisar ({porRevisar.length})</div>
          <p className="text-xs text-[#555555] mb-2">Los cargó un chofer desde el celular. Confirmalos si están bien; si es un lugar que ya existía con otro nombre, unilo.</p>
          {porRevisar.map((l) => (
            <div key={l.id_lugar} className="flex items-center justify-between gap-2 border-t border-[#CCCCCC]/40 py-1">
              <div className="text-sm"><b>{l.nombre_lugar}</b> <span className="text-xs text-[#555555]">· cargado por {quien(l.creado_por)} · {usos(l.id_lugar)} viaje(s)</span></div>
              <div className="flex gap-1 shrink-0">
                <button className={btnAccion + " text-[#2E7D32]"} onClick={() => confirmar(l)} aria-label={`Confirmar ${l.nombre_lugar}`}>Confirmar</button>
                <button className={btnAccion + " text-[#555555]"} onClick={() => setUnion({ conservar: "", descartar: l.id_lugar })} aria-label={`Unir ${l.nombre_lugar} con otro`}>Unir con otro</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {pares.length > 0 && (
        <div className={card}>
          <div className="font-medium mb-1">Posibles duplicados ({pares.length})</div>
          <p className="text-xs text-[#555555] mb-2">Nombres parecidos entre lugares activos. Revisá si son el mismo.</p>
          {pares.map(([a, b]) => {
            const [conservar, descartar] = usos(a.id_lugar) >= usos(b.id_lugar) ? [a, b] : [b, a];
            return (
              <div key={a.id_lugar + b.id_lugar} className="flex items-center justify-between gap-2 border-t border-[#CCCCCC]/40 py-1">
                <div className="text-sm">«{a.nombre_lugar}» <span className="text-[#555555]">y</span> «{b.nombre_lugar}»</div>
                <button className={btnAccion + " text-[#2E7D32] shrink-0"} onClick={() => setUnion({ conservar: conservar.id_lugar, descartar: descartar.id_lugar })}
                  aria-label={`Unir ${a.nombre_lugar} y ${b.nombre_lugar}`}>Unir…</button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function UnirLugares({ activos, inicial, viajes, combustible, peajes, onDone, onCancel }) {
  const [conservar, setConservar] = useState(inicial.conservar || "");
  const [descartar, setDescartar] = useState(inicial.descartar || "");
  const [motivo, setMotivo] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  const nombre = (id) => activos.find((l) => l.id_lugar === id)?.nombre_lugar || "";
  const conteo = (id) => ({
    origen: viajes.filter((v) => v.id_origen === id).length,
    destino: viajes.filter((v) => v.id_destino === id).length,
    comb: combustible.filter((c) => c.id_lugar === id).length,
    peajes: peajes.filter((p) => p.id_lugar === id).length,
  });
  const n = descartar ? conteo(descartar) : null;

  const revisar = () => {
    setError("");
    if (!conservar || !descartar) return setError("Elegí los dos lugares.");
    if (conservar === descartar) return setError("Elegí dos lugares distintos.");
    if (motivo.trim().length < 5) return setError("Escribí el motivo de la unión (mínimo 5 letras).");
    setConfirmando(true);
  };
  const confirmar = async () => {
    setEnviando(true); setError("");
    try {
      await unirLugares({ id_conservar: conservar, id_descartar: descartar, motivo: motivo.trim() });
      avisar(`«${nombre(descartar)}» se unió a «${nombre(conservar)}»`);
      onDone();
    } catch (e) { setError(mensajeAmigable(e)); setConfirmando(false); }
    finally { setEnviando(false); }
  };

  return (
    <div className={card + " max-w-lg"}>
      <div className="text-base font-medium mb-1">Unir dos lugares</div>
      <p className="text-xs text-[#555555] mb-3">Todos los viajes, combustibles y peajes del lugar a descartar pasan al que se conserva. El descartado queda desactivado (no se borra) y la unión queda registrada.</p>
      <Field label="Lugar que se conserva">
        <select className={inputCls} aria-label="Lugar que se conserva" value={conservar} onChange={(e) => { setConservar(e.target.value); setConfirmando(false); }}>
          <option value="">Elegir…</option>
          {activos.map((l) => <option key={l.id_lugar} value={l.id_lugar}>{l.nombre_lugar}</option>)}
        </select>
      </Field>
      <Field label="Lugar duplicado (se descarta)">
        <select className={inputCls} aria-label="Lugar duplicado" value={descartar} onChange={(e) => { setDescartar(e.target.value); setConfirmando(false); }}>
          <option value="">Elegir…</option>
          {activos.map((l) => <option key={l.id_lugar} value={l.id_lugar}>{l.nombre_lugar}</option>)}
        </select>
      </Field>
      <Field label="Motivo (obligatorio)">
        <input className={inputCls} aria-label="Motivo de la unión" value={motivo} onChange={(e) => { setMotivo(e.target.value); setConfirmando(false); }} placeholder="Ej: era el mismo lote, mal escrito" />
      </Field>
      {error && <ErrorBanner message={error} />}
      {confirmando && n && (
        <div role="alert" className="bg-[#F9A825]/15 border border-[#F9A825] rounded-xl p-3 text-sm mb-3">
          Pasan a «{nombre(conservar)}»: {n.origen} viaje(s) como origen, {n.destino} como destino, {n.comb} carga(s) de combustible y {n.peajes} peaje(s).
          «{nombre(descartar)}» queda desactivado. Esto no se puede deshacer desde la app.
        </div>
      )}
      <div className="flex gap-2">
        {confirmando
          ? <button className={btnPrimary} disabled={enviando} onClick={confirmar}>{enviando ? "Uniendo…" : "Sí, unir"}</button>
          : <button className={btnPrimary} onClick={revisar}>Revisar unión</button>}
        <button className={btnGhost} onClick={onCancel}>Cancelar</button>
      </div>
    </div>
  );
}
