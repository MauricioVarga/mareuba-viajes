import React, { useState, useMemo } from "react";
import * as XLSX from "xlsx";
import { Field, Badge, card, inputCls, btnPrimary, btnGhost, ErrorBanner, fmtFecha, avisar } from "./ui";
import { cerrarViajeAdmin, getUrlComprobante, revisarAlerta, deshacerRevisionAlerta, mensajeAmigable } from "./data";
import { AnularViaje } from "./ChoferView";

/* ----------------------------------------------------------------------
   Piezas de administración agregadas en la Etapa 3:
   - VerFoto: abre la foto de un comprobante (errores dentro de la pantalla)
   - AlertasLista: lista de avisos (la usan Admin y Gerente)
   - AdminAlertas: pestaña de avisos con acciones (cerrar / anular viaje)
   - CerrarViajeAdmin: cierra un viaje que el chofer dejó abierto
   - AdminGastosViaje: combustible y peajes con foto, filtros y Excel
---------------------------------------------------------------------- */

const btnAccion = "inline-flex items-center min-h-[44px] px-2 text-sm font-medium hover:underline";

// "Ver foto": si el comprobante es una ruta de foto, genera un link temporal.
// Los comprobantes viejos (texto libre, sin foto) se muestran como texto.
export function VerFoto({ path }) {
  const [estado, setEstado] = useState("listo"); // listo | cargando | error
  if (!path) return null;
  if (!path.includes("/")) return <span className="text-xs text-[#555555]">Ticket: {path}</span>;
  const abrir = async () => {
    setEstado("cargando");
    try {
      const url = await getUrlComprobante(path);
      window.open(url, "_blank", "noopener,noreferrer");
      setEstado("listo");
    } catch {
      setEstado("error");
    }
  };
  return (
    <span>
      <button type="button" onClick={abrir} disabled={estado === "cargando"} className={btnAccion + " text-[#2E7D32]"}>
        {estado === "cargando" ? "Abriendo…" : "Ver foto"}
      </button>
      {estado === "error" && <span className="text-xs text-[#D32F2F] ml-1">No se pudo abrir (puede que todavía no haya terminado de subirse).</span>}
    </span>
  );
}

/* ---------------------------- Avisos ---------------------------------- */

export function AlertasLista({ alertas, onCerrar, onAnular, onIrA, onRevisar, maximo }) {
  const [verTodas, setVerTodas] = useState(false);
  const [revisando, setRevisando] = useState(null); // id de la alerta con el cuadro de nota abierto
  const [nota, setNota] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const lista = !verTodas && maximo ? alertas.slice(0, maximo) : alertas;
  if (alertas.length === 0) {
    return <div className={card + " text-sm text-[#2E7D32]"}>✓ No hay nada para revisar: sin viajes abiertos de más, sin anomalías en los últimos 30 días.</div>;
  }
  const confirmarRevision = async (a) => {
    if (nota.trim().length < 5) return setError("Escribí una nota breve (mínimo 5 letras): por ejemplo, qué verificaste.");
    setEnviando(true); setError("");
    try {
      await onRevisar(a, nota.trim());
      setRevisando(null); setNota("");
    } catch (e) {
      setError(mensajeAmigable(e));
    } finally { setEnviando(false); }
  };
  return (
    <div className="space-y-2">
      {lista.map((a) => (
        <div key={a.id} className={card + " py-3"}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-[#1A1A1A]">{a.titulo}</div>
              <div className="text-xs text-[#555555] mt-0.5">{a.detalle}</div>
            </div>
            <span className="shrink-0"><Badge tone={a.severidad === "alta" ? "red" : "amber"}>{a.severidad === "alta" ? "Urgente" : "Revisar"}</Badge></span>
          </div>
          <div className="flex gap-3 mt-1 flex-wrap">
            {a.tipo === "VIAJE_ABIERTO" && onCerrar && <button className={btnAccion + " text-[#2E7D32]"} onClick={() => onCerrar(a.viaje)}>Cerrar viaje</button>}
            {a.tipo === "VIAJE_ABIERTO" && onAnular && <button className={btnAccion + " text-[#D32F2F]"} onClick={() => onAnular(a.viaje)}>Anular viaje</button>}
            {onIrA && a.destino?.etiqueta && <button className={btnAccion + " text-[#2E7D32]"} onClick={() => onIrA(a.destino)}>{a.destino.etiqueta}</button>}
            {onRevisar && !a.sinRevision && revisando !== a.id && (
              <button className={btnAccion + " text-[#555555]"} onClick={() => { setRevisando(a.id); setNota(""); setError(""); }}>Marcar como revisada</button>
            )}
          </div>
          {onRevisar && revisando === a.id && (
            <div className="mt-2 space-y-2">
              <input className={inputCls} aria-label="Nota de revisión" placeholder="Nota (obligatoria): qué verificaste, ej: hablé con el chofer, es correcto" value={nota} onChange={(e) => setNota(e.target.value)} />
              {error && <ErrorBanner message={error} />}
              <div className="flex gap-2">
                <button className={btnPrimary} disabled={enviando} onClick={() => confirmarRevision(a)}>{enviando ? "Guardando…" : "Confirmar revisión"}</button>
                <button className={btnGhost} onClick={() => { setRevisando(null); setError(""); }}>Cancelar</button>
              </div>
            </div>
          )}
        </div>
      ))}
      {maximo && alertas.length > maximo && (
        <button className={btnAccion} onClick={() => setVerTodas(!verTodas)}>
          {verTodas ? "Ver menos" : `Ver las ${alertas.length} alertas`}
        </button>
      )}
    </div>
  );
}

export function AdminAlertas({ alertas, catalogos, cargamentos, usuarios, reload, revisiones = [], onIrA }) {
  const [accion, setAccion] = useState(null); // { tipo: "cerrar" | "anular", viaje }
  const [verRevisadas, setVerRevisadas] = useState(false);
  const [error, setError] = useState("");
  if (accion?.tipo === "cerrar") {
    return <CerrarViajeAdmin catalogos={catalogos} cargamentos={cargamentos} usuarios={usuarios} viaje={accion.viaje}
      onDone={() => { setAccion(null); reload(); }} onCancel={() => setAccion(null)} />;
  }
  if (accion?.tipo === "anular") {
    return <AnularViaje viaje={accion.viaje} onDone={() => { setAccion(null); reload(); }} onCancel={() => setAccion(null)} />;
  }
  const quien = (id) => { const u = usuarios.find((x) => x.id_usuario === id); return u ? `${u.nombre} ${u.apellido}` : "—"; };
  const revisar = async (a, nota) => {
    await revisarAlerta({ clave: a.clave, tipo: a.tipo, titulo: a.titulo, nota });
    avisar("Alerta marcada como revisada");
    await reload();
  };
  const deshacer = async (clave) => {
    setError("");
    try { await deshacerRevisionAlerta(clave); avisar("Revisión deshecha: la alerta vuelve a la lista si todavía corresponde"); await reload(); }
    catch (e) { setError(mensajeAmigable(e)); }
  };
  return (
    <div>
      <div className="text-sm text-[#555555] mb-3">
        Situaciones que conviene revisar (últimos 30 días; los viajes abiertos y los saldos negativos se muestran siempre).
        Cuando verifiques una, tocá "Marcar como revisada" y dejá una nota: deja de aparecer, salvo que los datos cambien.
      </div>
      <AlertasLista alertas={alertas} onCerrar={(viaje) => setAccion({ tipo: "cerrar", viaje })} onAnular={(viaje) => setAccion({ tipo: "anular", viaje })}
        onIrA={onIrA} onRevisar={revisar} />
      {revisiones.length > 0 && (
        <div className="mt-5">
          <button className={btnAccion + " text-[#555555]"} onClick={() => setVerRevisadas(!verRevisadas)}>
            {verRevisadas ? "Ocultar revisadas" : `Ver revisadas (${revisiones.length})`}
          </button>
          {error && <ErrorBanner message={error} />}
          {verRevisadas && (
            <div className="space-y-2 mt-2">
              {revisiones.map((r) => (
                <div key={r.id_revision} className={card + " py-3"}>
                  <div className="text-sm font-medium text-[#1A1A1A]">{r.titulo || r.clave}</div>
                  <div className="text-xs text-[#555555]">Revisada por {quien(r.revisado_por)} el {fmtFecha(r.revisado_en)}: “{r.nota}”</div>
                  <button className={btnAccion + " text-[#D32F2F]"} onClick={() => deshacer(r.clave)}>Deshacer revisión</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ------------------- Cerrar un viaje que quedó abierto ---------------- */

export function CerrarViajeAdmin({ catalogos, cargamentos, usuarios, viaje, onDone, onCancel }) {
  const misCargamentos = cargamentos.filter((c) => c.id_viaje === viaje.id_viaje);
  const [odometroFinal, setOdometroFinal] = useState("");
  const [cantidades, setCantidades] = useState(Object.fromEntries(misCargamentos.map((c) => [c.id_cargamento, String(c.cantidad_inicial)])));
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  const chofer = usuarios.find((u) => u.id_usuario === viaje.id_chofer);
  const lugar = (id) => catalogos.lugares.find((l) => l.id_lugar === id)?.nombre_lugar || "—";
  const vehiculo = catalogos.vehiculos.find((v) => v.id_vehiculo === viaje.id_vehiculo)?.nombre_vehiculo || "—";
  const unidad = (idCarga) => {
    const c = catalogos.cargas.find((x) => x.id_carga === idCarga);
    return catalogos.unidades.find((u) => u.id_unidad === c?.id_unidad)?.nombre_unidad || "";
  };

  const submit = async () => {
    setError("");
    if (odometroFinal === "" || Number(odometroFinal) < viaje.odometro_inicial) return setError(`El odómetro final debe ser mayor o igual a ${viaje.odometro_inicial}.`);
    const mal = misCargamentos.filter((c) => !(Number(cantidades[c.id_cargamento]) > 0));
    if (mal.length) return setError("Cargá la cantidad recibida de cada carga (mayor a 0).");
    if (motivo.trim().length < 5) return setError("Explicá brevemente por qué cerrás el viaje (queda registrado).");
    setEnviando(true);
    try {
      await cerrarViajeAdmin({ id_viaje: viaje.id_viaje, odometro_final: odometroFinal, cantidadesPorCargamento: cantidades, motivo, observacionesPrevias: viaje.observaciones || "" });
      onDone();
    } catch (e) {
      setError(e.message || "No se pudo cerrar el viaje.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className={card + " max-w-xl"}>
      <div className="text-base font-medium text-[#1A1A1A] mb-1">Cerrar viaje {viaje.numero_viaje != null ? `#${viaje.numero_viaje}` : ""} (quedó abierto)</div>
      <div className="text-sm text-[#555555] mb-1">{chofer ? `${chofer.nombre} ${chofer.apellido}` : "Chofer"} · {vehiculo}</div>
      <div className="text-sm text-[#555555] mb-1">{lugar(viaje.id_origen)} → {lugar(viaje.id_destino)}</div>
      <div className="text-sm text-[#555555] mb-4">Salida: {fmtFecha(viaje.fecha_hora_salida)} · odómetro inicial {viaje.odometro_inicial.toLocaleString()} km</div>
      <div className="text-xs rounded-lg p-3 mb-4" style={{ backgroundColor: "#FFF3CD", color: "#856404" }}>
        La hora de llegada se registra con la hora actual. Si no tenés el dato real, usá lo que sepas del chofer y anotalo en el motivo.
      </div>

      <Field label="Odómetro final (km)">
        <input type="number" inputMode="numeric" className={inputCls} value={odometroFinal} onChange={(e) => setOdometroFinal(e.target.value)} placeholder={`Mayor o igual a ${viaje.odometro_inicial}`} />
      </Field>

      <div className="mb-2 text-sm font-medium text-[#555555]">Cantidad recibida en destino</div>
      {misCargamentos.map((c) => {
        const carga = catalogos.cargas.find((x) => x.id_carga === c.id_carga);
        return (
          <div key={c.id_cargamento} className="flex gap-2 mb-2 items-center">
            <div className="w-40 text-sm text-[#555555]">{carga?.nombre_carga} <span className="text-xs">({unidad(c.id_carga) || "—"})</span></div>
            <input type="number" inputMode="decimal" className={inputCls} value={cantidades[c.id_cargamento]}
              onChange={(e) => setCantidades({ ...cantidades, [c.id_cargamento]: e.target.value })} />
          </div>
        );
      })}
      <div className="text-xs text-[#555555] mb-3">Viene cargado lo mismo que salió (sin merma). Corregilo si sabés que fue distinto.</div>

      <Field label="Motivo del cierre (obligatorio)">
        <textarea className={inputCls} rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej: el chofer avisó por teléfono que terminó y no pudo cargarlo." />
      </Field>

      <ErrorBanner message={error} />
      <div className="flex gap-2">
        <button className={btnPrimary} disabled={enviando} onClick={submit}>{enviando ? "Cerrando…" : "Cerrar viaje"}</button>
        <button className={btnGhost} onClick={onCancel}>Volver</button>
      </div>
    </div>
  );
}

/* --------------------- Combustible y peajes (con fotos) ---------------- */

const dia = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const PAGINA = 50;

export function AdminGastosViaje({ combustible, peajes, viajes, usuarios, catalogos }) {
  const [tipo, setTipo] = useState("TODOS");
  const [idChofer, setIdChofer] = useState("TODOS");
  const [idVehiculo, setIdVehiculo] = useState("TODOS");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [soloSinFoto, setSoloSinFoto] = useState(false);
  const [mostrar, setMostrar] = useState(PAGINA);

  const nombreChofer = (id) => { const u = usuarios.find((x) => x.id_usuario === id); return u ? `${u.nombre} ${u.apellido}`.trim() : "—"; };
  const nombreVehiculo = (id) => catalogos.vehiculos.find((v) => v.id_vehiculo === id)?.nombre_vehiculo || "—";

  const filas = useMemo(() => {
    const porViaje = new Map(viajes.map((v) => [v.id_viaje, v]));
    const comb = combustible.map((c) => ({
      key: "c" + c.id_combustible, tipo: "COMBUSTIBLE", fecha: c.fecha, id_chofer: c.usuario_registro_id, id_vehiculo: c.id_vehiculo,
      numero_viaje: porViaje.get(c.id_viaje)?.numero_viaje ?? null, valor: Number(c.litros), comprobante: c.comprobante,
    }));
    const peaj = peajes.map((p) => {
      const v = porViaje.get(p.id_viaje);
      return { key: "p" + p.id_peaje, tipo: "PEAJE", fecha: p.fecha, id_chofer: p.usuario_registro_id, id_vehiculo: v?.id_vehiculo, numero_viaje: v?.numero_viaje ?? null, valor: Number(p.monto), comprobante: p.comprobante };
    });
    return [...comb, ...peaj].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
  }, [combustible, peajes, viajes]);

  const filtradas = filas.filter((f) => {
    if (tipo !== "TODOS" && f.tipo !== tipo) return false;
    if (idChofer !== "TODOS" && f.id_chofer !== idChofer) return false;
    if (idVehiculo !== "TODOS" && f.id_vehiculo !== idVehiculo) return false;
    if (desde && new Date(f.fecha) < dia(desde)) return false;
    if (hasta && new Date(f.fecha) >= new Date(dia(hasta).getTime() + 86400e3)) return false;
    if (soloSinFoto && f.comprobante) return false;
    return true;
  });

  const totalLitros = filtradas.filter((f) => f.tipo === "COMBUSTIBLE").reduce((s, f) => s + f.valor, 0);
  const totalPeajes = filtradas.filter((f) => f.tipo === "PEAJE").reduce((s, f) => s + f.valor, 0);
  const sinFoto = filtradas.filter((f) => !f.comprobante).length;
  const choferes = usuarios.filter((u) => u.id_rol === "ROL_OP");

  const exportar = () => {
    const rows = [["Fecha", "Tipo", "Chofer", "Vehículo", "Viaje", "Litros", "Monto ($)", "Comprobante"]];
    filtradas.forEach((f) => rows.push([
      fmtFecha(f.fecha), f.tipo === "COMBUSTIBLE" ? "Combustible" : "Peaje", nombreChofer(f.id_chofer), nombreVehiculo(f.id_vehiculo),
      f.numero_viaje ?? "", f.tipo === "COMBUSTIBLE" ? f.valor : "", f.tipo === "PEAJE" ? f.valor : "", f.comprobante ? "Con foto/ticket" : "Sin comprobante",
    ]));
    const hoja = XLSX.utils.aoa_to_sheet(rows);
    hoja["!cols"] = rows[0].map((_, i) => ({ wch: Math.max(10, ...rows.map((r) => String(r[i] ?? "").length)) + 2 }));
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, "Combustible y peajes");
    XLSX.writeFile(libro, `combustible_peajes_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const cambiar = (setter) => (e) => { setter(e.target.value); setMostrar(PAGINA); };

  return (
    <div className="space-y-4">
      <div className={card}>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <select aria-label="Tipo" className={inputCls} value={tipo} onChange={cambiar(setTipo)}>
            <option value="TODOS">Combustible y peajes</option><option value="COMBUSTIBLE">Solo combustible</option><option value="PEAJE">Solo peajes</option>
          </select>
          <select aria-label="Chofer" className={inputCls} value={idChofer} onChange={cambiar(setIdChofer)}>
            <option value="TODOS">Todos los choferes</option>
            {choferes.map((u) => <option key={u.id_usuario} value={u.id_usuario}>{u.nombre} {u.apellido}</option>)}
          </select>
          <select aria-label="Vehículo" className={inputCls} value={idVehiculo} onChange={cambiar(setIdVehiculo)}>
            <option value="TODOS">Todos los vehículos</option>
            {catalogos.vehiculos.map((v) => <option key={v.id_vehiculo} value={v.id_vehiculo}>{v.nombre_vehiculo}</option>)}
          </select>
          <label className="text-xs text-[#555555]">Desde<input type="date" className={inputCls} value={desde} onChange={cambiar(setDesde)} /></label>
          <label className="text-xs text-[#555555]">Hasta<input type="date" className={inputCls} value={hasta} onChange={cambiar(setHasta)} /></label>
          <label className="flex items-center gap-2 text-sm text-[#1A1A1A] cursor-pointer min-h-[56px]">
            <input type="checkbox" checked={soloSinFoto} onChange={(e) => { setSoloSinFoto(e.target.checked); setMostrar(PAGINA); }} /> Solo sin comprobante
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-[#555555]">
          <span>{filtradas.length} registros</span>
          <span>Combustible: <b className="font-mono text-[#1A1A1A]">{totalLitros.toLocaleString("es-AR", { maximumFractionDigits: 1 })} L</b></span>
          <span>Peajes: <b className="font-mono text-[#1A1A1A]">${totalPeajes.toLocaleString("es-AR", { minimumFractionDigits: 2 })}</b></span>
          <span className={sinFoto > 0 ? "text-[#D32F2F]" : ""}>Sin comprobante: {sinFoto}</span>
          <button className={btnGhost + " ml-auto"} onClick={exportar}>Exportar Excel</button>
        </div>
      </div>

      <div className="space-y-2">
        {filtradas.length === 0 && <div className="text-sm text-[#555555]/70">No hay registros para mostrar.</div>}
        {filtradas.slice(0, mostrar).map((f) => (
          <div key={f.key} className={card + " flex items-center justify-between gap-3 py-3"}>
            <div>
              <div className="text-sm font-medium text-[#1A1A1A]">
                {f.tipo === "COMBUSTIBLE" ? "Combustible" : "Peaje"} · {nombreChofer(f.id_chofer)}
              </div>
              <div className="text-xs text-[#555555]">{fmtFecha(f.fecha)} · {nombreVehiculo(f.id_vehiculo)}{f.numero_viaje != null ? ` · viaje #${f.numero_viaje}` : ""}</div>
              <div className="text-xs">{f.comprobante ? <VerFoto path={f.comprobante} /> : <span className="text-[#555555]/70">Sin comprobante</span>}</div>
            </div>
            <div className="font-mono text-sm text-[#1A1A1A] whitespace-nowrap">
              {f.tipo === "COMBUSTIBLE" ? `${f.valor.toLocaleString("es-AR", { maximumFractionDigits: 1 })} L` : `$${f.valor.toLocaleString("es-AR", { minimumFractionDigits: 2 })}`}
            </div>
          </div>
        ))}
        {filtradas.length > mostrar && <button className={btnGhost} onClick={() => setMostrar(mostrar + PAGINA)}>Mostrar más ({filtradas.length - mostrar} restantes)</button>}
      </div>
    </div>
  );
}
