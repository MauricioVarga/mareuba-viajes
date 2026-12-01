import React, { useState, useMemo, useEffect } from "react";
import * as XLSX from "xlsx";
import { Field, Badge, card, inputCls, btnPrimary, btnGhost, ErrorBanner, ROLES, fmtFecha } from "./ui";
import { corregirViaje, crearCatalogo, actualizarCatalogo, eliminarCatalogo, actualizarRolUsuario, registrarReposicionCaja, ajustarSaldoCaja, corregirCantidad, getCorreccionesViaje, mensajeAmigable } from "./data";
import { ViajeRow, AnularViaje } from "./ChoferView";
import { AdminAlertas, AdminGastosViaje, CerrarViajeAdmin, VerFoto } from "./AdminExtras";
import { calcularAlertas } from "./alertas";
import AdminCierre from "./AdminCierre";
import AdminMantenimiento from "./AdminMantenimiento";
import AdminLugares from "./AdminLugares";

export default function AdminView({ catalogos, viajes, cargamentos, usuarios, reload, todosMovimientosCaja, saldosCaja, combustible = [], peajes = [], usuarioId, planes = [], cierres = [], revisiones = [] }) {
  const [tab, setTab] = useState("viajes");
  const [foco, setFoco] = useState(null); // a dónde nos llevó una alerta: { tab, id_viaje?, id_chofer? }
  const irA = (destino) => { setFoco(destino); setTab(destino.tab); };
  const alertas = useMemo(
    () => calcularAlertas({ viajes, cargamentos, combustible, catalogos, usuarios, saldosCaja, planes, movimientosCaja: todosMovimientosCaja, revisadas: revisiones.map((r) => r.clave) }),
    [viajes, cargamentos, combustible, catalogos, usuarios, saldosCaja, planes, todosMovimientosCaja, revisiones]
  );
  const tabs = [
    ["viajes", "Viajes"], ["alertas", alertas.length > 0 ? `Alertas (${alertas.length})` : "Alertas"], ["gastos", "Combustible y peajes"], ["mantenimiento", "Mantenimiento"], ["cierre", "Cierre mensual"], ["vehiculos", "Vehículos"], ["cargas", "Cargas"], ["lugares", "Lugares"], ["maestros", "Maestros"], ["caja", "Caja Chica"], ["usuarios", "Usuarios"],
  ];
  return (
    <div>
      <div className="flex gap-1 mb-5 border-b border-[#CCCCCC]/50 overflow-x-auto">
        {tabs.map(([k, l]) => (
          <button key={k} onClick={() => { setFoco(null); setTab(k); }}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors whitespace-nowrap ${tab === k ? "border-[#2E7D32] text-[#1A1A1A]" : "border-transparent text-[#555555] hover:text-[#1A1A1A]"}`}>
            {l}
          </button>
        ))}
      </div>
      {tab === "viajes" && <AdminViajes catalogos={catalogos} viajes={viajes} cargamentos={cargamentos} usuarios={usuarios} reload={reload} abrirViajeId={foco?.id_viaje} />}
      {tab === "alertas" && <AdminAlertas alertas={alertas} catalogos={catalogos} cargamentos={cargamentos} usuarios={usuarios} reload={reload} revisiones={revisiones} onIrA={irA} />}
      {tab === "gastos" && <AdminGastosViaje combustible={combustible} peajes={peajes} viajes={viajes} usuarios={usuarios} catalogos={catalogos} />}
      {tab === "mantenimiento" && <AdminMantenimiento planes={planes} viajes={viajes} catalogos={catalogos} reload={reload} />}
      {tab === "cierre" && <AdminCierre cierres={cierres} viajes={viajes} cargamentos={cargamentos} combustible={combustible} peajes={peajes} todosMovimientosCaja={todosMovimientosCaja} catalogos={catalogos} usuarios={usuarios} reload={reload} />}
      {tab === "vehiculos" && (
        <AdminCatalogo tabla="vehiculos" pk="id_vehiculo" items={catalogos.vehiculos} reload={reload}
          campos={[
            { key: "patente", label: "Patente", mayusculas: true, requerido: true },
            { key: "nombre_vehiculo", label: "Nombre", requerido: true },
            { key: "id_tipo_vehiculo", label: "Tipo", type: "select", opciones: catalogos.tiposVehiculo, pk: "id_tipo_vehiculo", labelKey: "nombre_tipo_vehiculo" },
            { key: "marca", label: "Marca" },
            { key: "modelo", label: "Modelo" },
            { key: "anio", label: "Año", type: "number", min: 1970, max: new Date().getFullYear() + 1 },
          ]}
          nuevo={() => ({ patente: "", nombre_vehiculo: "", id_tipo_vehiculo: catalogos.tiposVehiculo[0]?.id_tipo_vehiculo || "", marca: "", modelo: "", anio: "" })} />
      )}
      {tab === "cargas" && (
        <AdminCatalogo tabla="cargas" pk="id_carga" items={catalogos.cargas} reload={reload}
          campos={[
            { key: "nombre_carga", label: "Nombre", requerido: true },
            { key: "id_tipo_carga", label: "Tipo", type: "select", opciones: catalogos.tiposCarga, pk: "id_tipo_carga", labelKey: "nombre_tipo_carga" },
            { key: "id_unidad", label: "Unidad", type: "select", opciones: catalogos.unidades, pk: "id_unidad", labelKey: "nombre_unidad" },
            { key: "id_metodo_medicion", label: "Método de medición", type: "select", opciones: catalogos.metodosMedicion, pk: "id_metodo_medicion", labelKey: "nombre_metodo_medicion" },
          ]}
          nuevo={() => ({
            nombre_carga: "",
            id_tipo_carga: catalogos.tiposCarga[0]?.id_tipo_carga || "",
            id_unidad: catalogos.unidades[0]?.id_unidad || "",
            id_metodo_medicion: catalogos.metodosMedicion[0]?.id_metodo_medicion || "",
          })} />
      )}
      {tab === "lugares" && (
        <>
        <AdminLugares lugares={catalogos.lugares} viajes={viajes} combustible={combustible} peajes={peajes} usuarios={usuarios} reload={reload} />
        <AdminCatalogo tabla="lugares" pk="id_lugar" items={catalogos.lugares} reload={reload}
          campos={[
            { key: "nombre_lugar", label: "Nombre", requerido: true },
            { key: "id_tipo_lugar", label: "Tipo de lugar", type: "select", opciones: catalogos.tiposLugar, pk: "id_tipo_lugar", labelKey: "nombre_tipo_lugar" },
            { key: "ubicacion", label: "Ubicación" },
            { key: "provincia", label: "Provincia" },
          ]}
          nuevo={() => ({ nombre_lugar: "", id_tipo_lugar: catalogos.tiposLugar[0]?.id_tipo_lugar || "", ubicacion: "", provincia: "" })} />
        </>
      )}
      {tab === "maestros" && <AdminMaestros catalogos={catalogos} reload={reload} />}
      {tab === "caja" && (
        <AdminCajaChica catalogos={catalogos} usuarios={usuarios} saldosCaja={saldosCaja} movimientos={todosMovimientosCaja} reload={reload} choferInicial={foco?.id_chofer} />
      )}
      {tab === "usuarios" && <AdminUsuarios usuarios={usuarios} reload={reload} usuarioId={usuarioId} />}
    </div>
  );
}

const PAGINA_VIAJES = 50;
const diaLocal = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };

function AdminViajes({ catalogos, viajes, cargamentos, usuarios, reload, abrirViajeId }) {
  // Si venimos de una alerta, se abre directo el viaje en cuestión: en curso -> cerrarlo; finalizado/anulado -> corregirlo.
  const viajeFoco = abrirViajeId ? viajes.find((x) => x.id_viaje === abrirViajeId) : null;
  const [editando, setEditando] = useState(viajeFoco && viajeFoco.id_estado === "EST_FIN" ? viajeFoco.id_viaje : null);
  const [anulando, setAnulando] = useState(null);
  const [cerrando, setCerrando] = useState(viajeFoco && viajeFoco.id_estado === "EST_CURSO" ? viajeFoco : null);
  const [filtroChofer, setFiltroChofer] = useState("TODOS");
  const [filtroEstado, setFiltroEstado] = useState("TODOS");
  const [filtroVehiculo, setFiltroVehiculo] = useState("TODOS");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [mostrar, setMostrar] = useState(PAGINA_VIAJES);

  const choferesConViajes = useMemo(() => {
    const ids = [...new Set(viajes.map((v) => v.id_chofer))];
    return ids
      .map((id) => usuarios.find((u) => u.id_usuario === id))
      .filter(Boolean)
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [viajes, usuarios]);

  const viajesFiltrados = viajes.filter((v) => {
    if (filtroChofer !== "TODOS" && v.id_chofer !== filtroChofer) return false;
    if (filtroEstado !== "TODOS" && v.id_estado !== filtroEstado) return false;
    if (filtroVehiculo !== "TODOS" && v.id_vehiculo !== filtroVehiculo) return false;
    const f = new Date(v.fecha_hora_salida);
    if (desde && f < diaLocal(desde)) return false;
    if (hasta && f >= new Date(diaLocal(hasta).getTime() + 86400e3)) return false;
    return true;
  });
  const cambiar = (setter) => (e) => { setter(e.target.value); setMostrar(PAGINA_VIAJES); };

  if (editando) {
    const v = viajes.find((x) => x.id_viaje === editando);
    return <EditarViajeAdmin catalogos={catalogos} viaje={v} cargamentos={cargamentos} onDone={() => { setEditando(null); reload(); }} onCancel={() => setEditando(null)} />;
  }
  if (anulando) {
    return <AnularViaje viaje={anulando} onDone={() => { setAnulando(null); reload(); }} onCancel={() => setAnulando(null)} />;
  }
  if (cerrando) {
    return <CerrarViajeAdmin catalogos={catalogos} cargamentos={cargamentos} usuarios={usuarios} viaje={cerrando}
      onDone={() => { setCerrando(null); reload(); }} onCancel={() => setCerrando(null)} />;
  }

  return (
    <div className="space-y-3">
      <div className={card}>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <select aria-label="Estado" className={inputCls} value={filtroEstado} onChange={cambiar(setFiltroEstado)}>
            <option value="TODOS">Todos los estados</option>
            <option value="EST_CURSO">En curso</option>
            <option value="EST_FIN">Finalizados</option>
            <option value="EST_ANULADO">Anulados</option>
          </select>
          <select aria-label="Chofer" className={inputCls} value={filtroChofer} onChange={cambiar(setFiltroChofer)}>
            <option value="TODOS">Todos los choferes</option>
            {choferesConViajes.map((u) => (
              <option key={u.id_usuario} value={u.id_usuario}>{u.nombre} {u.apellido}</option>
            ))}
          </select>
          <select aria-label="Vehículo" className={inputCls} value={filtroVehiculo} onChange={cambiar(setFiltroVehiculo)}>
            <option value="TODOS">Todos los vehículos</option>
            {catalogos.vehiculos.map((v) => <option key={v.id_vehiculo} value={v.id_vehiculo}>{v.nombre_vehiculo}</option>)}
          </select>
          <label className="text-xs text-[#555555]">Desde<input type="date" className={inputCls} value={desde} onChange={cambiar(setDesde)} /></label>
          <label className="text-xs text-[#555555]">Hasta<input type="date" className={inputCls} value={hasta} onChange={cambiar(setHasta)} /></label>
        </div>
        <div className="text-sm text-[#555555] mt-3">
          {viajesFiltrados.length} viajes. Tocá uno finalizado para corregirlo, o uno en curso para cerrarlo.
        </div>
      </div>
      <div className="space-y-2">
        {viajesFiltrados.length === 0 && <div className="text-sm text-[#555555]/70">No hay viajes para mostrar.</div>}
        {viajesFiltrados.slice(0, mostrar).map((v) => (
          <ViajeRow key={v.id_viaje} catalogos={catalogos} cargamentos={cargamentos} v={v} usuarios={usuarios} mostrarChofer
            onClick={v.id_estado === "EST_FIN" ? () => setEditando(v.id_viaje) : v.id_estado === "EST_CURSO" ? () => setCerrando(v) : undefined}
            onAnular={(viaje) => setAnulando(viaje)} />
        ))}
        {viajesFiltrados.length > mostrar && (
          <button className={btnGhost} onClick={() => setMostrar(mostrar + PAGINA_VIAJES)}>Mostrar más ({viajesFiltrados.length - mostrar} restantes)</button>
        )}
      </div>
    </div>
  );
}

export function EditarViajeAdmin({ catalogos, viaje, cargamentos = [], onDone, onCancel }) {
  const [idDestino, setIdDestino] = useState(viaje.id_destino);
  const [odometroFinal, setOdometroFinal] = useState(viaje.odometro_final);
  const [observaciones, setObservaciones] = useState(viaje.observaciones || "");
  const misCargas = cargamentos.filter((c) => c.id_viaje === viaje.id_viaje);
  const [cantidades, setCantidades] = useState(Object.fromEntries(misCargas.map((c) => [c.id_cargamento, { INICIAL: String(c.cantidad_inicial), DESTINO: c.cantidad_destino == null ? "" : String(c.cantidad_destino) }])));
  const [motivo, setMotivo] = useState("");
  const [historial, setHistorial] = useState([]);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    let vivo = true;
    getCorreccionesViaje(viaje.id_viaje).then((h) => vivo && setHistorial(h)).catch(() => {});
    return () => { vivo = false; };
  }, [viaje.id_viaje]);

  const nombreCarga = (id) => catalogos.cargas.find((c) => c.id_carga === id)?.nombre_carga || "Carga";
  const unidad = (id) => {
    const c = catalogos.cargas.find((x) => x.id_carga === id);
    return catalogos.unidades.find((u) => u.id_unidad === c?.id_unidad)?.nombre_unidad || "";
  };
  // Cambios reales de cantidades (comparando con lo guardado)
  const cambios = misCargas.flatMap((c) => ["INICIAL", "DESTINO"].flatMap((campo) => {
    const original = campo === "INICIAL" ? c.cantidad_inicial : c.cantidad_destino;
    const nuevo = cantidades[c.id_cargamento][campo];
    if (nuevo === "" || original == null || Number(nuevo) === Number(original)) return [];
    return [{ id_cargamento: c.id_cargamento, campo, valor: Number(nuevo), anterior: Number(original) }];
  }));

  const submit = async () => {
    setError("");
    if (Number(odometroFinal) < viaje.odometro_inicial) return setError(`Debe ser mayor o igual a ${viaje.odometro_inicial}.`);
    if (cambios.some((c) => !(c.valor > 0))) return setError("Las cantidades tienen que ser mayores que cero.");
    if (cambios.length > 0 && motivo.trim().length < 5) return setError("Para corregir cantidades escribí el motivo (mínimo 5 letras): queda registrado.");
    setEnviando(true);
    try {
      for (const c of cambios) await corregirCantidad({ id_cargamento: c.id_cargamento, campo: c.campo, valor: c.valor, motivo });
      await corregirViaje({ id_viaje: viaje.id_viaje, id_destino: idDestino, odometro_final: odometroFinal, observaciones: observaciones.trim() });
      onDone();
    } catch (e) {
      setError(mensajeAmigable(e));
    } finally {
      setEnviando(false);
    }
  };
  const setCant = (id, campo, v) => setCantidades((p) => ({ ...p, [id]: { ...p[id], [campo]: v } }));

  return (
    <div className={card + " max-w-lg"}>
      <div className="text-base font-medium text-[#1A1A1A] mb-4">Corregir viaje #{viaje.numero_viaje}</div>
      <Field label="Destino">
        <select className={inputCls} value={idDestino} onChange={(e) => setIdDestino(e.target.value)}>
          {catalogos.lugares.map((l) => <option key={l.id_lugar} value={l.id_lugar}>{l.nombre_lugar}</option>)}
        </select>
      </Field>
      <Field label="Odómetro final">
        <input type="number" className={inputCls} value={odometroFinal} onChange={(e) => setOdometroFinal(e.target.value)} />
      </Field>

      {misCargas.length > 0 && (
        <div className="mb-3">
          <div className="text-sm font-medium mb-2">Cantidades de la carga</div>
          {misCargas.map((c) => (
            <div key={c.id_cargamento} className="grid grid-cols-2 gap-3 mb-2">
              <Field label={`${nombreCarga(c.id_carga)} · cargada (${unidad(c.id_carga)})`}>
                <input type="number" inputMode="decimal" className={inputCls} aria-label={`Cantidad cargada de ${nombreCarga(c.id_carga)}`} value={cantidades[c.id_cargamento].INICIAL} onChange={(e) => setCant(c.id_cargamento, "INICIAL", e.target.value)} />
              </Field>
              <Field label={`recibida (${unidad(c.id_carga)})`}>
                <input type="number" inputMode="decimal" className={inputCls} aria-label={`Cantidad recibida de ${nombreCarga(c.id_carga)}`} value={cantidades[c.id_cargamento].DESTINO} onChange={(e) => setCant(c.id_cargamento, "DESTINO", e.target.value)} />
              </Field>
            </div>
          ))}
          {cambios.length > 0 && (
            <Field label="Motivo de la corrección de cantidades (obligatorio)">
              <input className={inputCls} aria-label="Motivo de la corrección de cantidades" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej: el chofer cargó mal el inicio; confirmado con el remito" />
            </Field>
          )}
        </div>
      )}

      <Field label="Observaciones">
        <textarea className={inputCls} rows={3} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} />
      </Field>
      <ErrorBanner message={error} />
      <div className="flex gap-2">
        <button className={btnPrimary} disabled={enviando} onClick={submit}>{enviando ? "Guardando…" : "Guardar corrección"}</button>
        <button className={btnGhost} onClick={onCancel}>Cancelar</button>
      </div>

      {historial.length > 0 && (
        <div className="mt-5 border-t border-[#CCCCCC]/50 pt-3">
          <div className="text-sm font-medium mb-1">Historial de correcciones de cantidades</div>
          <ul className="text-xs text-[#555555] space-y-1">
            {historial.map((h) => (
              <li key={h.id_correccion}>
                {fmtFecha(h.corregido_en)} · {h.campo === "INICIAL" ? "cargada" : "recibida"}: {Number(h.valor_anterior).toLocaleString("es-AR")} → {Number(h.valor_nuevo).toLocaleString("es-AR")} · “{h.motivo}”
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function AdminCatalogo({ tabla, pk, items, campos, nuevo, reload }) {
  // formulario === null -> nada abierto
  // formulario === { modo: "crear", valores } | { modo: "editar", id, valores }
  const [formulario, setFormulario] = useState(null);
  const [error, setError] = useState("");

  const abrirCrear = () => { setError(""); setFormulario({ modo: "crear", valores: nuevo() }); };
  const abrirEditar = (item) => { setError(""); setFormulario({ modo: "editar", id: item[pk], valores: { ...item } }); };
  const cerrar = () => { setFormulario(null); setError(""); };

  const setValor = (key, val) => setFormulario((f) => ({ ...f, valores: { ...f.valores, [key]: val } }));

  // Prepara los valores para la base: sin espacios de más, número vacío o
  // texto vacío -> "sin dato" (null). Antes un "Año" vacío viajaba como ""
  // y la base lo rechazaba con un error técnico en inglés.
  const limpiar = (valores) =>
    Object.fromEntries(
      Object.entries(valores).map(([k, v]) => {
        const f = campos.find((x) => x.key === k);
        if (typeof v === "string") v = v.trim();
        if (f?.mayusculas && typeof v === "string") v = v.toUpperCase().replace(/[\s-]+/g, "");
        if (f?.type === "number") return [k, v === "" || v == null ? null : Number(v)];
        if (v === "" && f && f.type !== "select") return [k, null];
        return [k, v];
      })
    );

  const validar = (valores) => {
    const faltan = campos.filter((f) => f.requerido && (valores[f.key] == null || valores[f.key] === ""));
    if (faltan.length) return `Completá: ${faltan.map((f) => f.label).join(", ")}.`;
    for (const f of campos) {
      const v = valores[f.key];
      if (f.type === "number" && v != null) {
        if (Number.isNaN(v)) return `${f.label}: ingresá un número válido.`;
        if ((f.min != null && v < f.min) || (f.max != null && v > f.max)) return `${f.label}: tiene que estar entre ${f.min} y ${f.max}.`;
      }
    }
    return "";
  };

  const traducirError = (e) => {
    if (/ux_lugares_nombre_activo/.test(e?.message || "")) return mensajeAmigable(e);
    if (e?.code === "23505") return "Ya existe un registro con ese valor (por ejemplo, una patente repetida).";
    if (e?.code === "23514") return "Algún dato no cumple las reglas de la base (revisá el año).";
    if (e?.code === "42501") return "No tenés permiso para hacer este cambio.";
    return e?.message || "No se pudo guardar.";
  };

  const guardar = async () => {
    setError("");
    const valores = limpiar(formulario.modo === "crear" ? formulario.valores : Object.fromEntries(campos.map((f) => [f.key, formulario.valores[f.key]])));
    const problema = validar(valores);
    if (problema) return setError(problema);
    try {
      if (formulario.modo === "crear") {
        await crearCatalogo(tabla, valores);
      } else {
        // No se reenvían pk/activo/timestamps: solo los campos editables del formulario
        await actualizarCatalogo(tabla, pk, formulario.id, valores);
      }
      setFormulario(null);
      reload();
    } catch (e) {
      setError(traducirError(e));
    }
  };

  const toggleActivo = async (item) => {
    setError("");
    try {
      await actualizarCatalogo(tabla, pk, item[pk], { activo: !item.activo });
      reload();
    } catch (e) {
      setError(traducirError(e));
    }
  };

  // Para mostrar el nombre legible (no el código) de los campos tipo select en el listado
  const valorMostrable = (item, f) => {
    if (f.type === "select") {
      const opcion = (f.opciones || []).find((o) => o[f.pk] === item[f.key]);
      return opcion ? opcion[f.labelKey] : item[f.key];
    }
    return item[f.key];
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-3">
        <div className="text-sm text-[#555555]">{items.length} registrados</div>
        {!formulario && <button className={btnPrimary} onClick={abrirCrear}>+ Nuevo</button>}
      </div>

      {formulario && (
        <div className={card + " mb-3"}>
          <div className="text-sm font-medium text-[#1A1A1A] mb-3">{formulario.modo === "crear" ? "Nuevo registro" : "Editar registro"}</div>
          <div className="grid grid-cols-2 gap-3 mb-3">
            {campos.map((f) => (
              <Field key={f.key} label={f.label}>
                {f.type === "select" ? (
                  <select className={inputCls} value={formulario.valores[f.key]} onChange={(e) => setValor(f.key, e.target.value)}>
                    {(f.opciones || []).map((o) => (
                      <option key={o[f.pk]} value={o[f.pk]}>{o[f.labelKey]}</option>
                    ))}
                  </select>
                ) : (
                  <input type={f.type === "number" ? "number" : "text"} min={f.min} max={f.max} className={inputCls} value={formulario.valores[f.key] ?? ""}
                    onChange={(e) => setValor(f.key, e.target.value)} />
                )}
              </Field>
            ))}
          </div>
          <ErrorBanner message={error} />
          <div className="flex gap-2">
            <button className={btnPrimary} onClick={guardar}>Guardar</button>
            <button className={btnGhost} onClick={cerrar}>Cancelar</button>
          </div>
        </div>
      )}

      {!formulario && <ErrorBanner message={error} />}

      <div className="space-y-2">
        {items.map((item) => (
          <div key={item[pk]} className={card + " flex justify-between items-center py-3"}>
            <div className="text-sm text-[#1A1A1A]">{campos.map((f) => valorMostrable(item, f)).filter(Boolean).join(" · ")}</div>
            <div className="flex items-center gap-3">
              <button onClick={() => abrirEditar(item)} className="min-h-[44px] px-2 text-xs text-[#555555] hover:text-[#2E7D32] font-medium">Editar</button>
              <button onClick={() => toggleActivo(item)} className="min-h-[44px] px-1 text-xs">
                <Badge tone={item.activo ? "green" : "slate"}>{item.activo ? "Activo" : "Inactivo"}</Badge>
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function AdminMaestros({ catalogos, reload }) {
  const [sub, setSub] = useState("tipos_carga");
  const grupos = [
    { key: "tipos_carga", label: "Tipos de carga", tabla: "tipos_carga", pk: "id_tipo_carga", labelField: "nombre_tipo_carga", items: catalogos.tiposCarga },
    { key: "unidades", label: "Unidades de medida", tabla: "unidades", pk: "id_unidad", labelField: "nombre_unidad", items: catalogos.unidades },
    { key: "tipos_vehiculo", label: "Tipos de vehículo", tabla: "tipos_vehiculo", pk: "id_tipo_vehiculo", labelField: "nombre_tipo_vehiculo", items: catalogos.tiposVehiculo },
    { key: "metodos_medicion", label: "Métodos de medición", tabla: "metodos_medicion", pk: "id_metodo_medicion", labelField: "nombre_metodo_medicion", items: catalogos.metodosMedicion },
    { key: "tipos_lugar", label: "Tipos de lugar", tabla: "tipos_lugar", pk: "id_tipo_lugar", labelField: "nombre_tipo_lugar", items: catalogos.tiposLugar },
  ];
  const activo = grupos.find((g) => g.key === sub);

  return (
    <div>
      <div className="text-sm text-[#555555] mb-3">
        Estos son los catálogos base que alimentan los desplegables del resto de la app.
      </div>
      <div className="flex gap-2 mb-4 flex-wrap">
        {grupos.map((g) => (
          <button key={g.key} onClick={() => setSub(g.key)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${sub === g.key ? "bg-[#2E7D32] text-white" : "bg-[#F8F9FA] text-[#555555] hover:bg-[#CCCCCC]/40"}`}>
            {g.label} ({g.items.length})
          </button>
        ))}
      </div>
      <AdminCatalogoSimple key={activo.key} tabla={activo.tabla} pk={activo.pk} labelField={activo.labelField} items={activo.items} reload={reload} />
    </div>
  );
}

// Catálogos "código + nombre" (tipos de carga, unidades, etc.): a diferencia
// de vehículos/cargas/lugares, la clave acá es un código de texto que
// elige el propio administrador (ej: "TC_LIQ"), no se genera solo. Y en
// vez de desactivar, se elimina — pero la base rechaza el borrado si el
// código ya está siendo usado por alguna carga/vehículo/lugar, así que no
// hay riesgo de dejar referencias rotas.
function AdminCatalogoSimple({ tabla, pk, labelField, items, reload }) {
  const [formulario, setFormulario] = useState(null); // { modo: "crear"|"editar", id, codigo, nombre }
  const [error, setError] = useState("");

  const abrirCrear = () => { setError(""); setFormulario({ modo: "crear", codigo: "", nombre: "" }); };
  const abrirEditar = (item) => { setError(""); setFormulario({ modo: "editar", id: item[pk], codigo: item[pk], nombre: item[labelField] }); };
  const cerrar = () => { setFormulario(null); setError(""); };

  const guardar = async () => {
    setError("");
    if (!formulario.codigo.trim() || !formulario.nombre.trim()) return setError("Completá código y nombre.");
    try {
      if (formulario.modo === "crear") {
        await crearCatalogo(tabla, { [pk]: formulario.codigo.trim().toUpperCase().replace(/\s+/g, "_"), [labelField]: formulario.nombre.trim() });
      } else {
        await actualizarCatalogo(tabla, pk, formulario.id, { [labelField]: formulario.nombre.trim() });
      }
      setFormulario(null);
      reload();
    } catch (e) {
      setError(e.message.includes("duplicate") ? "Ese código ya existe." : e.message);
    }
  };

  const eliminar = async (item) => {
    setError("");
    try {
      await eliminarCatalogo(tabla, pk, item[pk]);
      reload();
    } catch (e) {
      setError(`No se pudo eliminar "${item[labelField]}": ya está en uso en algún registro existente.`);
    }
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-3">
        <div className="text-sm text-[#555555]">{items.length} registrados</div>
        {!formulario && <button className={btnPrimary} onClick={abrirCrear}>+ Nuevo</button>}
      </div>

      {formulario && (
        <div className={card + " mb-3"}>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <Field label="Código (sin espacios, ej: TC_LIQ)">
              <input className={inputCls} value={formulario.codigo} disabled={formulario.modo === "editar"}
                onChange={(e) => setFormulario({ ...formulario, codigo: e.target.value })} />
            </Field>
            <Field label="Nombre">
              <input className={inputCls} value={formulario.nombre} onChange={(e) => setFormulario({ ...formulario, nombre: e.target.value })} />
            </Field>
          </div>
          <ErrorBanner message={error} />
          <div className="flex gap-2">
            <button className={btnPrimary} onClick={guardar}>Guardar</button>
            <button className={btnGhost} onClick={cerrar}>Cancelar</button>
          </div>
        </div>
      )}

      {!formulario && <ErrorBanner message={error} />}

      <div className="space-y-2">
        {items.map((item) => (
          <div key={item[pk]} className={card + " flex justify-between items-center py-3"}>
            <div>
              <div className="text-sm text-[#1A1A1A]">{item[labelField]}</div>
              <div className="text-xs text-[#555555]/70 font-mono">{item[pk]}</div>
            </div>
            <div className="flex items-center gap-3">
              <button onClick={() => abrirEditar(item)} className="min-h-[44px] px-2 text-xs text-[#555555] hover:text-[#2E7D32] font-medium">Editar</button>
              <button onClick={() => eliminar(item)} className="min-h-[44px] px-2 text-xs text-[#555555] hover:text-red-600 font-medium">Eliminar</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function AdminCajaChica({ catalogos, usuarios, saldosCaja, movimientos, reload, choferInicial }) {
  const [formulario, setFormulario] = useState(false);
  const [ajustando, setAjustando] = useState(false);
  const [filtroChofer, setFiltroChofer] = useState(choferInicial || "TODOS");
  const [error, setError] = useState("");

  const choferes = usuarios.filter((u) => u.id_rol === "ROL_OP");
  const choferesActivos = choferes.filter((u) => u.activo !== false); // a un usuario desactivado no se le repone caja
  const movimientosFiltrados = filtroChofer === "TODOS" ? movimientos : movimientos.filter((m) => m.id_chofer === filtroChofer);

  const nombreChofer = (id) => {
    const u = usuarios.find((x) => x.id_usuario === id);
    return u ? `${u.nombre} ${u.apellido}` : "—";
  };
  const nombreCategoria = (id) => catalogos.categoriasCaja.find((c) => c.id_categoria === id)?.nombre_categoria || id;
  const esIngreso = (id) => catalogos.categoriasCaja.find((c) => c.id_categoria === id)?.tipo_movimiento === "INGRESO";

  const exportarCsv = () => {
    const filas = [["Chofer", "Fecha", "Categoría", "Tipo", "Monto", "Observaciones"]];
    movimientosFiltrados.forEach((m) => {
      filas.push([
        nombreChofer(m.id_chofer), fmtFecha(m.fecha), nombreCategoria(m.id_categoria),
        esIngreso(m.id_categoria) ? "Ingreso" : "Egreso", m.monto, (m.observaciones || "").replace(/\n/g, " "),
      ]);
    });
    const hoja = XLSX.utils.aoa_to_sheet(filas);
    hoja["!cols"] = filas[0].map((_, i) => ({ wch: Math.max(10, ...filas.map((f) => String(f[i] ?? "").length)) + 2 }));
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, "Caja Chica");
    XLSX.writeFile(libro, `caja_chica_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="space-y-5">
      <div>
        <div className="text-sm font-medium text-[#555555] mb-2">Saldo por chofer</div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {saldosCaja.map((s) => (
            <div key={s.id_chofer} className={card}>
              <div className="text-xs text-[#555555]">{s.chofer}</div>
              <div className={`text-xl font-semibold mt-1 font-mono ${Number(s.saldo) < 0 ? "text-[#D32F2F]" : "text-[#1A1A1A]"}`}>
                ${Number(s.saldo).toLocaleString("es-AR", { minimumFractionDigits: 2 })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {formulario ? (
        <RegistrarReposicion choferes={choferesActivos} onDone={() => { setFormulario(false); reload(); }} onCancel={() => setFormulario(false)} />
      ) : ajustando ? (
        <AjustarSaldoCaja choferes={choferes} saldosCaja={saldosCaja} onDone={() => { setAjustando(false); reload(); }} onCancel={() => setAjustando(false)} />
      ) : (
        <div className="flex gap-2 flex-wrap">
          <button className={btnPrimary} onClick={() => setFormulario(true)}>+ Registrar reposición de caja</button>
          <button className={btnGhost} onClick={() => setAjustando(true)}>Ajustar saldo</button>
        </div>
      )}

      <div>
        <div className="flex items-center justify-between gap-3 mb-2">
          <div className="text-sm font-medium text-[#555555]">Movimientos</div>
          <div className="flex gap-2">
            <select className={inputCls + " w-auto"} value={filtroChofer} onChange={(e) => setFiltroChofer(e.target.value)}>
              <option value="TODOS">Todos los choferes</option>
              {choferes.map((u) => <option key={u.id_usuario} value={u.id_usuario}>{u.nombre} {u.apellido}</option>)}
            </select>
            <button className={btnGhost} onClick={exportarCsv}>Exportar Excel</button>
          </div>
        </div>
        <div className="space-y-2">
          {movimientosFiltrados.length === 0 && <div className="text-sm text-[#555555]/70">No hay movimientos para mostrar.</div>}
          {movimientosFiltrados.map((m) => (
            <div key={m.id_movimiento} className={card + " flex items-center justify-between"}>
              <div>
                <div className="text-sm font-medium text-[#1A1A1A]">{nombreChofer(m.id_chofer)} · {nombreCategoria(m.id_categoria)}</div>
                <div className="text-xs text-[#555555]">{fmtFecha(m.fecha)}</div>
                {m.observaciones && <div className="text-xs text-[#555555] italic">"{m.observaciones}"</div>}
                {m.comprobante && <div className="text-xs"><VerFoto path={m.comprobante} /></div>}
              </div>
              <div className={`font-mono text-sm ${esIngreso(m.id_categoria) ? "text-[#2E7D32]" : "text-[#D32F2F]"}`}>
                {esIngreso(m.id_categoria) ? "+" : "−"}${Number(m.monto).toLocaleString("es-AR", { minimumFractionDigits: 2 })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const plata = (n) => `$${Number(n).toLocaleString("es-AR", { minimumFractionDigits: 2 })}`;

// Corrige un saldo que no coincide con la plata real. El administrador
// escribe lo que realmente hay; la app calcula la diferencia y la registra
// como un ajuste (con motivo), sin borrar nada de lo anterior.
export function AjustarSaldoCaja({ choferes, saldosCaja, onDone, onCancel }) {
  const [idChofer, setIdChofer] = useState(choferes[0]?.id_usuario || "");
  const [saldoReal, setSaldoReal] = useState("");
  const [motivo, setMotivo] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  const saldoActual = Number(saldosCaja.find((s) => s.id_chofer === idChofer)?.saldo || 0);
  const real = Number(saldoReal);
  const diferencia = Math.round((real - saldoActual) * 100) / 100;
  const signo = diferencia > 0 ? "MAS" : "MENOS";

  const revisar = () => {
    setError("");
    if (!idChofer) return setError("Elegí un chofer.");
    if (saldoReal === "" || !Number.isFinite(real) || real < 0) return setError("Escribí el saldo real (la plata que realmente tiene), en $.");
    if (diferencia === 0) return setError("El saldo del sistema ya coincide con el real: no hace falta ajustar.");
    if (motivo.trim().length < 5) return setError("Escribí el motivo del ajuste (mínimo 5 letras).");
    setConfirmando(true);
  };
  const confirmar = async () => {
    setEnviando(true); setError("");
    try {
      await ajustarSaldoCaja({ id_chofer: idChofer, signo, monto: Math.abs(diferencia), motivo });
      onDone();
    } catch (e) { setError(mensajeAmigable(e)); setConfirmando(false); }
    finally { setEnviando(false); }
  };

  return (
    <div className={card + " max-w-md"}>
      <div className="text-base font-medium text-[#1A1A1A] mb-1">Ajustar saldo de caja</div>
      <p className="text-xs text-[#555555] mb-4">Para cuando el saldo del sistema no coincide con la plata real y no hay gastos ni comprobantes que expliquen la diferencia. Queda registrado con tu nombre y el motivo; los movimientos anteriores no se tocan.</p>
      <Field label="Chofer">
        <select className={inputCls} aria-label="Chofer" value={idChofer} onChange={(e) => { setIdChofer(e.target.value); setConfirmando(false); }}>
          {choferes.map((u) => <option key={u.id_usuario} value={u.id_usuario}>{u.nombre} {u.apellido}{u.activo === false ? " (inactivo)" : ""}</option>)}
        </select>
      </Field>
      <div className="text-sm mb-3">Saldo según el sistema: <span className="font-mono font-semibold">{plata(saldoActual)}</span></div>
      <Field label="Saldo real, contado ($)">
        <input type="number" inputMode="decimal" className={inputCls} aria-label="Saldo real" value={saldoReal} onChange={(e) => { setSaldoReal(e.target.value); setConfirmando(false); }} placeholder="0" />
      </Field>
      <Field label="Motivo (obligatorio)">
        <textarea className={inputCls} rows={2} aria-label="Motivo" value={motivo} onChange={(e) => { setMotivo(e.target.value); setConfirmando(false); }} placeholder="Ej: diferencia de arqueo del 30/11, sin comprobantes" />
      </Field>
      <ErrorBanner message={error} />
      {confirmando ? (
        <div className="bg-[#F9A825]/15 border border-[#F9A825] rounded-xl p-3 text-sm mb-3" role="alert">
          Se va a registrar un ajuste {signo === "MAS" ? "a favor" : "en contra"} de <b>{plata(Math.abs(diferencia))}</b>.
          El saldo pasa de {plata(saldoActual)} a <b>{plata(real)}</b>. Esto no se puede deshacer (solo compensar con otro ajuste).
        </div>
      ) : null}
      <div className="flex gap-2">
        {confirmando
          ? <button className={btnPrimary} disabled={enviando} onClick={confirmar}>{enviando ? "Guardando…" : "Sí, registrar ajuste"}</button>
          : <button className={btnPrimary} onClick={revisar}>Revisar ajuste</button>}
        <button className={btnGhost} onClick={onCancel}>Cancelar</button>
      </div>
    </div>
  );
}

function RegistrarReposicion({ choferes, onDone, onCancel }) {
  const [idChofer, setIdChofer] = useState(choferes[0]?.id_usuario || "");
  const [monto, setMonto] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  const submit = async () => {
    setError("");
    if (!idChofer) return setError("Elegí un chofer.");
    if (!monto || Number(monto) <= 0) return setError("Ingresá un monto válido.");
    setEnviando(true);
    try {
      await registrarReposicionCaja({ id_chofer: idChofer, monto: Number(monto), observaciones: observaciones.trim() });
      onDone();
    } catch (e) {
      setError(e.message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className={card + " max-w-md"}>
      <div className="text-base font-medium text-[#1A1A1A] mb-4">Registrar reposición de caja</div>
      <Field label="Chofer">
        <select className={inputCls} value={idChofer} onChange={(e) => setIdChofer(e.target.value)}>
          {choferes.map((u) => <option key={u.id_usuario} value={u.id_usuario}>{u.nombre} {u.apellido}</option>)}
        </select>
      </Field>
      <Field label="Monto ($)">
        <input type="number" className={inputCls} value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="0" />
      </Field>
      <Field label="Observaciones (opcional)">
        <textarea className={inputCls} rows={2} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} />
      </Field>
      <ErrorBanner message={error} />
      <div className="flex gap-2">
        <button className={btnPrimary} disabled={enviando} onClick={submit}>{enviando ? "Guardando…" : "Registrar"}</button>
        <button className={btnGhost} onClick={onCancel}>Cancelar</button>
      </div>
    </div>
  );
}

function AdminUsuarios({ usuarios, reload, usuarioId }) {
  const [editando, setEditando] = useState(null); // { id_usuario, nombre, apellido }
  const [confirmando, setConfirmando] = useState(null); // usuario a desactivar
  const [error, setError] = useState("");

  const cambiarRol = async (id_usuario, id_rol) => {
    setError("");
    try {
      await actualizarRolUsuario(id_usuario, id_rol);
      reload();
    } catch (e) {
      setError(e.message || "No se pudo cambiar el rol.");
      reload(); // vuelve a mostrar el rol real
    }
  };

  const cambiarActivo = async (u, activo) => {
    setError("");
    try {
      await actualizarCatalogo("usuarios", "id_usuario", u.id_usuario, { activo });
      setConfirmando(null);
      reload();
    } catch (e) {
      setConfirmando(null);
      setError(e.message || "No se pudo cambiar el estado del usuario.");
    }
  };

  const guardarNombre = async () => {
    setError("");
    if (!editando.nombre.trim()) return setError("El nombre no puede estar vacío.");
    try {
      await actualizarCatalogo("usuarios", "id_usuario", editando.id_usuario, {
        nombre: editando.nombre.trim(), apellido: editando.apellido.trim(),
      });
      setEditando(null);
      reload();
    } catch (e) {
      setError(e.message);
    }
  };

  const ordenados = [...usuarios].sort((a, b) => (b.activo !== false) - (a.activo !== false) || a.nombre.localeCompare(b.nombre));

  return (
    <div>
      <div className="text-sm text-[#555555] mb-3">
        {usuarios.filter((u) => u.activo !== false).length} usuarios activos. Para dar de alta uno nuevo: Supabase → Authentication → Users → Invite user.
        Un usuario desactivado no puede entrar a la app; sus viajes y gastos quedan guardados.
      </div>
      {!editando && <ErrorBanner message={error} />}
      <div className="space-y-2">
        {ordenados.map((u) => {
          const activo = u.activo !== false;
          const soyYo = u.id_usuario === usuarioId;
          return (
            <div key={u.id_usuario} className={card + " py-3 " + (activo ? "" : "bg-[#F8F9FA]")}>
              {editando?.id_usuario === u.id_usuario ? (
                <div>
                  <div className="grid grid-cols-2 gap-3 mb-3">
                    <Field label="Nombre">
                      <input className={inputCls} value={editando.nombre} onChange={(e) => setEditando({ ...editando, nombre: e.target.value })} />
                    </Field>
                    <Field label="Apellido">
                      <input className={inputCls} value={editando.apellido} onChange={(e) => setEditando({ ...editando, apellido: e.target.value })} />
                    </Field>
                  </div>
                  <ErrorBanner message={error} />
                  <div className="flex gap-2">
                    <button className={btnPrimary} onClick={guardarNombre}>Guardar</button>
                    <button className={btnGhost} onClick={() => { setEditando(null); setError(""); }}>Cancelar</button>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="flex justify-between items-center gap-2 flex-wrap">
                    <div>
                      <div className={"text-sm " + (activo ? "text-[#1A1A1A]" : "text-[#555555]")}>
                        {u.nombre} {u.apellido} {soyYo && <span className="text-xs text-[#555555]">(vos)</span>} {!activo && <Badge tone="slate">Desactivado</Badge>}
                      </div>
                      <div className="text-xs text-[#555555]">{u.email}</div>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <button onClick={() => setEditando({ id_usuario: u.id_usuario, nombre: u.nombre, apellido: u.apellido })}
                        className="min-h-[44px] px-2 text-xs text-[#555555] hover:text-[#2E7D32] font-medium">
                        Editar
                      </button>
                      <select className={inputCls + " w-auto"} value={u.id_rol} disabled={soyYo || !activo}
                        title={soyYo ? "No podés cambiar tu propio rol" : undefined}
                        onChange={(e) => cambiarRol(u.id_usuario, e.target.value)}>
                        {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                      {!soyYo && (activo ? (
                        <button className="min-h-[44px] px-2 text-xs text-[#D32F2F] hover:underline font-medium" onClick={() => setConfirmando(u)}>Desactivar</button>
                      ) : (
                        <button className="min-h-[44px] px-2 text-xs text-[#2E7D32] hover:underline font-medium" onClick={() => cambiarActivo(u, true)}>Reactivar</button>
                      ))}
                    </div>
                  </div>
                  {confirmando?.id_usuario === u.id_usuario && (
                    <div className="mt-3 p-3 rounded-lg text-sm" style={{ backgroundColor: "#FFF3CD", color: "#856404" }}>
                      <div className="mb-2 font-medium">
                        ¿Desactivar a {u.nombre} {u.apellido}? No va a poder entrar a la app. Sus viajes, gastos y fotos se conservan, y lo podés reactivar cuando quieras.
                      </div>
                      <div className="flex gap-2">
                        <button className="inline-flex items-center justify-center min-h-[48px] bg-[#D32F2F] text-white font-bold text-sm px-4 rounded-xl" onClick={() => cambiarActivo(u, false)}>Sí, desactivar</button>
                        <button className={btnGhost + " !min-h-[48px]"} onClick={() => setConfirmando(null)}>Volver</button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
