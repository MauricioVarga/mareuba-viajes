import React, { useState, useMemo, useEffect, useRef } from "react";
import { Field, Badge, card, inputCls, btnPrimary, btnGhost, btnLink, fmtFecha, ErrorBanner, KpiCard, ComboBox, CapturarFoto, avisar, avisarResultado } from "./ui";
import { buscarParecidos } from "./lugares";
import { iniciarViaje, finalizarViaje, crearLugar, anularViaje, registrarGastoCaja, adjuntarComprobante, getUltimoOdometro } from "./data";

function lugarNombre(catalogos, id) { return catalogos.lugares.find((l) => l.id_lugar === id)?.nombre_lugar || "—"; }
function vehiculoNombre(catalogos, id) { return catalogos.vehiculos.find((v) => v.id_vehiculo === id)?.nombre_vehiculo || "—"; }
// Unidad real de cada carga (Kg, Lts…), tal como está en el catálogo.
function unidadDeCarga(catalogos, idCarga) {
  const carga = catalogos.cargas.find((x) => x.id_carga === idCarga);
  return catalogos.unidades.find((u) => u.id_unidad === carga?.id_unidad)?.nombre_unidad || "";
}

export function ViajeRow({ catalogos, cargamentos, v, onClick, usuarios, mostrarChofer, onAnular }) {
  const misCargamentos = cargamentos.filter((c) => c.id_viaje === v.id_viaje);
  const chofer = mostrarChofer && usuarios ? usuarios.find((u) => u.id_usuario === v.id_chofer) : null;
  const pendienteDeSync = v.numero_viaje == null;
  const anulado = v.id_estado === "EST_ANULADO";
  return (
    <div className={card + " flex items-center justify-between " + (onClick ? "cursor-pointer hover:border-[#2E7D32]/50" : "")} onClick={onClick}>
      <div>
        <div className="text-sm font-medium text-[#1A1A1A]">
          {pendienteDeSync ? "Viaje nuevo" : `#${v.numero_viaje}`} · {lugarNombre(catalogos, v.id_origen)} → {lugarNombre(catalogos, v.id_destino)}
        </div>
        <div className="text-xs text-[#555555] mt-0.5">
          {chofer && <span className="font-medium text-[#555555]">{chofer.nombre} {chofer.apellido} · </span>}
          {vehiculoNombre(catalogos, v.id_vehiculo)} · {fmtFecha(v.fecha_hora_salida)}
        </div>
        <div className="text-xs text-[#555555]">
          {misCargamentos.map((c) => catalogos.cargas.find((x) => x.id_carga === c.id_carga)?.nombre_carga).join(", ")}
        </div>
        {v.observaciones && <div className="text-xs text-[#555555] italic mt-0.5">"{v.observaciones}"</div>}
        {anulado && v.motivo_anulacion && <div className="text-xs text-[#D32F2F] mt-0.5">Anulado: {v.motivo_anulacion}</div>}
        {onAnular && !anulado && (
          <button onClick={(e) => { e.stopPropagation(); onAnular(v); }} className={btnLink + " text-[#D32F2F] -ml-2"}>
            Anular viaje
          </button>
        )}
      </div>
      <div className="text-right">
        <div className="font-mono text-sm text-[#1A1A1A]">
          {v.odometro_final != null ? v.odometro_final - v.odometro_inicial : "—"} km
        </div>
        {pendienteDeSync ? (
          <Badge tone="amber">Sin sincronizar</Badge>
        ) : anulado ? (
          <Badge tone="slate">Anulado</Badge>
        ) : (
          <Badge tone={v.id_estado === "EST_FIN" ? "green" : "amber"}>{v.id_estado === "EST_FIN" ? "Finalizado" : "En curso"}</Badge>
        )}
      </div>
    </div>
  );
}

const HORAS_AVISO_VIAJE_ABIERTO = 12; // desde cuántas horas se le recuerda al chofer

export default function ChoferView({ catalogos, viajes, cargamentos, usuario, reload, misMovimientosCaja }) {
  const [mode, setMode] = useState("home"); // "home" | "iniciar" | "finalizar" | { tipo: "anular", viaje }
  const [tab, setTab] = useState("viajes"); // "viajes" | "resumen"
  const viajeEnCurso = viajes.find((v) => v.id_chofer === usuario.id_usuario && v.id_estado === "EST_CURSO");
  // El historial incluye los anulados (siguen visibles, para que el
  // chofer no "pierda de vista" un viaje que canceló); el Resumen, más
  // abajo, sí los excluye de las cuentas.
  const misViajesHistorial = viajes
    .filter((v) => v.id_chofer === usuario.id_usuario && (v.id_estado === "EST_FIN" || v.id_estado === "EST_ANULADO"))
    .sort((a, b) => new Date(b.fecha_hora_salida) - new Date(a.fecha_hora_salida));
  const misViajesFinalizados = misViajesHistorial.filter((v) => v.id_estado === "EST_FIN");

  // Último viaje propio (no anulado): sirve para precargar el vehículo y
  // para el botón "Repetir último viaje". El chofer siempre ve y puede
  // cambiar todo lo precargado.
  const ultimoViaje = misViajesHistorial.find((v) => v.id_estado !== "EST_ANULADO");
  const vehiculoActivo = (id) => catalogos.vehiculos.some((x) => x.id_vehiculo === id && x.activo);
  const lugarActivo = (id) => catalogos.lugares.some((x) => x.id_lugar === id && x.activo);
  const inicialSoloVehiculo = ultimoViaje && vehiculoActivo(ultimoViaje.id_vehiculo) ? { id_vehiculo: ultimoViaje.id_vehiculo } : null;
  const inicialRepetir = ultimoViaje
    ? {
        id_vehiculo: vehiculoActivo(ultimoViaje.id_vehiculo) ? ultimoViaje.id_vehiculo : "",
        id_origen: lugarActivo(ultimoViaje.id_origen) ? ultimoViaje.id_origen : "",
        id_destino: lugarActivo(ultimoViaje.id_destino) ? ultimoViaje.id_destino : "",
        cargas: cargamentos
          .filter((c) => c.id_viaje === ultimoViaje.id_viaje && catalogos.cargas.some((x) => x.id_carga === c.id_carga && x.activo))
          .map((c) => c.id_carga),
      }
    : null;

  if (mode === "iniciar" || mode === "repetir")
    return <IniciarViaje inicial={mode === "repetir" ? inicialRepetir : inicialSoloVehiculo} catalogos={catalogos} viajes={viajes} cargamentos={cargamentos} onDone={() => { setMode("home"); reload(); }} onCancel={() => setMode("home")} />;
  if (mode === "finalizar" && viajeEnCurso)
    return (
      <FinalizarViaje catalogos={catalogos} cargamentos={cargamentos} viaje={viajeEnCurso} viajes={viajes}
        onDone={() => { setMode("home"); reload(); }} onCancel={() => setMode("home")} />
    );
  if (mode?.tipo === "anular")
    return <AnularViaje viaje={mode.viaje} onDone={() => { setMode("home"); reload(); }} onCancel={() => setMode("home")} />;

  const horasAbierto = viajeEnCurso ? (Date.now() - new Date(viajeEnCurso.fecha_hora_salida).getTime()) / 3600e3 : 0;

  return (
    <div className="space-y-5">
      {viajeEnCurso && horasAbierto >= HORAS_AVISO_VIAJE_ABIERTO && (
        <div role="alert" className="bg-[#F9A825]/15 border border-[#F9A825] rounded-xl p-4 text-sm">
          <div className="font-medium mb-1">Tenés un viaje en curso hace {Math.floor(horasAbierto)} horas</div>
          <div className="mb-2">Si ya llegaste, finalizalo para que quede registrado. Si no corresponde, avisale a administración.</div>
          <button type="button" className={btnPrimary} onClick={() => setMode("finalizar")}>Finalizar viaje</button>
        </div>
      )}
      <div className="flex gap-1 border-b border-[#CCCCCC]/50">
        {[["viajes", "Mis viajes"], ["resumen", "Resumen"], ["caja", "Caja Chica"]].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`px-4 min-h-[56px] text-sm font-medium border-b-2 -mb-px transition-colors ${tab === k ? "border-[#2E7D32] text-[#1A1A1A]" : "border-transparent text-[#555555] hover:text-[#1A1A1A]"}`}>
            {l}
          </button>
        ))}
      </div>

      {tab === "resumen" ? (
        <ResumenChofer catalogos={catalogos} misViajes={misViajesFinalizados} cargamentos={cargamentos} />
      ) : tab === "caja" ? (
        <CajaChicaChofer catalogos={catalogos} movimientos={misMovimientosCaja} viajes={misViajesHistorial} reload={reload} />
      ) : (
        <>
          {viajeEnCurso ? (
            <div className={card + " border-amber-300 bg-amber-50"}>
              <div className="flex items-center justify-between">
                <div>
                  <Badge tone="amber">Viaje en curso</Badge>
                  <div className="text-lg font-medium text-[#1A1A1A] mt-2">
                    {lugarNombre(catalogos, viajeEnCurso.id_origen)} → {lugarNombre(catalogos, viajeEnCurso.id_destino)}
                  </div>
                  <div className="text-sm text-[#555555] mt-1">
                    {vehiculoNombre(catalogos, viajeEnCurso.id_vehiculo)} · odómetro inicial {viajeEnCurso.odometro_inicial.toLocaleString()} km
                  </div>
                  <div className="text-sm text-[#555555]">Salida: {fmtFecha(viajeEnCurso.fecha_hora_salida)}</div>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <button className={btnPrimary} onClick={() => setMode("finalizar")}>Finalizar viaje</button>
                  <button className={btnLink + " text-[#D32F2F]"} onClick={() => setMode({ tipo: "anular", viaje: viajeEnCurso })}>
                    Anular viaje
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className={card + " text-center py-10"}>
              <div className="text-[#555555] text-sm mb-4">No tenés ningún viaje en curso</div>
              <div className="flex flex-col sm:flex-row gap-3 justify-center items-center">
                <button className={btnPrimary} onClick={() => setMode("iniciar")}>Iniciar viaje</button>
                {inicialRepetir && (
                  <button className={btnGhost} onClick={() => setMode("repetir")}>
                    Repetir último viaje ({lugarNombre(catalogos, ultimoViaje.id_origen)} → {lugarNombre(catalogos, ultimoViaje.id_destino)})
                  </button>
                )}
              </div>
            </div>
          )}

          <div>
            <div className="text-sm font-medium text-[#555555] mb-2">Mis viajes</div>
            <div className="space-y-2">
              {misViajesHistorial.length === 0 && <div className="text-sm text-[#555555]/70">Todavía no registraste viajes.</div>}
              {misViajesHistorial.map((v) => (
                <ViajeRow key={v.id_viaje} catalogos={catalogos} cargamentos={cargamentos} v={v}
                  onAnular={(viaje) => setMode({ tipo: "anular", viaje })} />
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function CajaChicaChofer({ catalogos, movimientos, viajes, reload }) {
  const [formulario, setFormulario] = useState(false);
  const categoriasGasto = catalogos.categoriasCaja.filter((c) => c.tipo_movimiento === "EGRESO" && !c.id_categoria.startsWith("CJ_AJUSTE"));

  const saldo = useMemo(() => {
    return movimientos.reduce((s, m) => {
      const cat = catalogos.categoriasCaja.find((c) => c.id_categoria === m.id_categoria);
      const signo = cat?.tipo_movimiento === "INGRESO" ? 1 : -1;
      return s + signo * Number(m.monto);
    }, 0);
  }, [movimientos, catalogos]);

  return (
    <div className="space-y-5">
      <div className={card}>
        <div className="text-xs text-[#555555]">Tu saldo de caja chica</div>
        <div className={`text-3xl font-semibold mt-1 font-mono ${saldo < 0 ? "text-[#D32F2F]" : "text-[#1A1A1A]"}`}>
          ${saldo.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
        </div>
        {saldo < 0 && <div className="text-xs text-[#D32F2F] mt-1">Gastaste más de lo que tenías repuesto — avisale a administración.</div>}
      </div>

      {formulario ? (
        <RegistrarGasto categoriasGasto={categoriasGasto} viajes={viajes} catalogos={catalogos}
          onDone={() => { setFormulario(false); reload(); }} onCancel={() => setFormulario(false)} />
      ) : (
        <button className={btnPrimary} onClick={() => setFormulario(true)}>+ Registrar gasto</button>
      )}

      <div>
        <div className="text-sm font-medium text-[#555555] mb-2">Mis movimientos</div>
        <div className="space-y-2">
          {movimientos.length === 0 && <div className="text-sm text-[#555555]/70">Todavía no registraste ningún movimiento.</div>}
          {movimientos.map((m) => {
            const cat = catalogos.categoriasCaja.find((c) => c.id_categoria === m.id_categoria);
            const esIngreso = cat?.tipo_movimiento === "INGRESO";
            return (
              <div key={m.id_movimiento} className={card + " flex items-center justify-between"}>
                <div>
                  <div className="text-sm font-medium text-[#1A1A1A]">{cat?.nombre_categoria || m.id_categoria}</div>
                  <div className="text-xs text-[#555555]">{fmtFecha(m.fecha)}</div>
                  {m.observaciones && <div className="text-xs text-[#555555] italic">"{m.observaciones}"</div>}
                </div>
                <div className={`font-mono text-sm ${esIngreso ? "text-[#2E7D32]" : "text-[#D32F2F]"}`}>
                  {esIngreso ? "+" : "−"}${Number(m.monto).toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function RegistrarGasto({ categoriasGasto, viajes, onDone, onCancel }) {
  const [idCategoria, setIdCategoria] = useState(categoriasGasto[0]?.id_categoria || "");
  const [monto, setMonto] = useState("");
  const [idViaje, setIdViaje] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [comprobante, setComprobante] = useState(null);
  const [fotoOcupada, setFotoOcupada] = useState(false);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  const submit = async () => {
    setError("");
    if (fotoOcupada) return setError("Esperá un segundo: la foto se está guardando.");
    if (!idCategoria) return setError("Elegí una categoría.");
    if (!monto || Number(monto) <= 0) return setError("Ingresá un monto válido.");
    setEnviando(true);
    try {
      const r = await registrarGastoCaja({ id_categoria: idCategoria, monto: Number(monto), id_viaje: idViaje || null, comprobante, observaciones: observaciones.trim() });
      avisarResultado(r, "Gasto registrado");
      onDone();
    } catch (e) {
      setError(e.message || "No se pudo registrar el gasto.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className={card}>
      <div className="text-base font-medium text-[#1A1A1A] mb-4">Registrar gasto</div>
      <Field label="Categoría">
        <select className={inputCls} value={idCategoria} onChange={(e) => setIdCategoria(e.target.value)}>
          {categoriasGasto.map((c) => <option key={c.id_categoria} value={c.id_categoria}>{c.nombre_categoria}</option>)}
        </select>
      </Field>
      <Field label="Monto ($)">
        <input type="number" inputMode="decimal" className={inputCls} value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="0" />
      </Field>
      <Field label="Viaje relacionado (opcional)">
        <select className={inputCls} value={idViaje} onChange={(e) => setIdViaje(e.target.value)}>
          <option value="">Ninguno en particular</option>
          {viajes.map((v) => <option key={v.id_viaje} value={v.id_viaje}>#{v.numero_viaje ?? "nuevo"} · {fmtFecha(v.fecha_hora_salida)}</option>)}
        </select>
      </Field>
      <CapturarFoto subirFn={adjuntarComprobante} onChange={setComprobante} onEstado={(e) => setFotoOcupada(e === "subiendo")} etiqueta="Foto del ticket (opcional)" />
      <Field label="Observaciones (opcional)">
        <textarea className={inputCls} rows={2} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} />
      </Field>
      <ErrorBanner message={error} />
      <div className="flex gap-2">
        <button className={btnPrimary} disabled={enviando || fotoOcupada} onClick={submit}>{enviando ? "Guardando…" : fotoOcupada ? "Guardando foto…" : "Registrar"}</button>
        <button className={btnGhost} onClick={onCancel}>Cancelar</button>
      </div>
    </div>
  );
}

function ResumenChofer({ catalogos, misViajes, cargamentos }) {
  const stats = useMemo(() => {
    const idsViajes = new Set(misViajes.map((v) => v.id_viaje));
    const kmTotales = misViajes.reduce((s, v) => s + (v.odometro_final - v.odometro_inicial), 0);

    // Agrupar por carga (lo que en el resto de la app ya llamamos "tipo
    // de carga" — es el mismo desplegable que usa el chofer al iniciar
    // el viaje). No se suman cantidades entre cargas de distinta unidad
    // (kg vs lts): cada grupo muestra su propia unidad, para no mezclar.
    const porCarga = {};
    cargamentos.forEach((c) => {
      if (!idsViajes.has(c.id_viaje)) return;
      const carga = catalogos.cargas.find((x) => x.id_carga === c.id_carga);
      const nombre = carga?.nombre_carga || "Sin especificar";
      const unidad = catalogos.unidades.find((u) => u.id_unidad === carga?.id_unidad)?.nombre_unidad || "";
      if (!porCarga[c.id_carga]) porCarga[c.id_carga] = { nombre, unidad, viajes: new Set(), cantidad: 0 };
      porCarga[c.id_carga].viajes.add(c.id_viaje);
      porCarga[c.id_carga].cantidad += Number(c.cantidad_destino ?? c.cantidad_inicial ?? 0);
    });

    const grupos = Object.values(porCarga)
      .map((g) => ({ ...g, viajes: g.viajes.size }))
      .sort((a, b) => b.viajes - a.viajes);

    return { kmTotales, grupos, cantViajes: misViajes.length };
  }, [misViajes, cargamentos, catalogos]);

  if (stats.cantViajes === 0) {
    return <div className={card + " text-center py-10 text-sm text-[#555555]"}>Todavía no hay viajes finalizados para mostrar un resumen.</div>;
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-3">
        <KpiCard label="Viajes finalizados" value={stats.cantViajes} />
        <KpiCard label="Km recorridos" value={stats.kmTotales.toLocaleString()} />
        <KpiCard label="Tipos de carga" value={stats.grupos.length} />
      </div>

      <div>
        <div className="text-sm font-medium text-[#555555] mb-2">Por tipo de carga</div>
        <div className="space-y-2">
          {stats.grupos.map((g) => (
            <div key={g.nombre} className={card + " flex items-center justify-between"}>
              <div>
                <div className="text-sm font-medium text-[#1A1A1A]">{g.nombre}</div>
                <div className="text-xs text-[#555555]">{g.viajes} viaje{g.viajes !== 1 ? "s" : ""}</div>
              </div>
              <div className="font-mono text-sm text-[#1A1A1A]">
                {g.cantidad.toLocaleString()} {g.unidad}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function IniciarViaje({ catalogos, viajes, cargamentos, inicial, onDone, onCancel }) {
  const [idVehiculo, setIdVehiculo] = useState(inicial?.id_vehiculo || "");
  const [idOrigen, setIdOrigen] = useState(inicial?.id_origen || "");
  const [idDestino, setIdDestino] = useState(inicial?.id_destino || "");
  const [nuevoDestino, setNuevoDestino] = useState("");
  const [confirmaNuevo, setConfirmaNuevo] = useState(false); // "sí, es un lugar nuevo" pese a que hay parecidos
  const [odometroInicial, setOdometroInicial] = useState("");
  // Las cantidades siempre se tipean de nuevo (cambian en cada viaje);
  // lo único que se precarga al repetir un viaje es QUÉ carga se lleva.
  const [cargasSel, setCargasSel] = useState(
    inicial?.cargas?.length ? inicial.cargas.map((id_carga) => ({ id_carga, cantidad_inicial: "" })) : [{ id_carga: "", cantidad_inicial: "" }]
  );
  const [ultimoOdo, setUltimoOdo] = useState(null);
  const [odoConfirmado, setOdoConfirmado] = useState(false);
  const odoAutoRef = useRef(null); // último valor que puso la app sola (para no pisar lo que el chofer escribió)
  const [observaciones, setObservaciones] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  // Ordenar cada lista por lo que este chofer más usó, no alfabético —
  // así los 3-4 vehículos/lugares/cargas de siempre quedan arriba de
  // todo, incluso antes de escribir nada en el buscador.
  const vehiculosOrdenados = useMemo(() => {
    const conteo = {};
    viajes.forEach((v) => { conteo[v.id_vehiculo] = (conteo[v.id_vehiculo] || 0) + 1; });
    return [...catalogos.vehiculos.filter((v) => v.activo)].sort(
      (a, b) => (conteo[b.id_vehiculo] || 0) - (conteo[a.id_vehiculo] || 0) || a.nombre_vehiculo.localeCompare(b.nombre_vehiculo)
    );
  }, [catalogos.vehiculos, viajes]);

  const parecidos = useMemo(() => buscarParecidos(nuevoDestino, catalogos.lugares), [nuevoDestino, catalogos.lugares]);
  const lugaresOrdenados = useMemo(() => {
    const conteo = {};
    viajes.forEach((v) => {
      conteo[v.id_origen] = (conteo[v.id_origen] || 0) + 1;
      conteo[v.id_destino] = (conteo[v.id_destino] || 0) + 1;
    });
    return [...catalogos.lugares.filter((l) => l.activo)].sort(
      (a, b) => (conteo[b.id_lugar] || 0) - (conteo[a.id_lugar] || 0) || a.nombre_lugar.localeCompare(b.nombre_lugar)
    );
  }, [catalogos.lugares, viajes]);

  const cargasOrdenadas = useMemo(() => {
    const idsViajes = new Set(viajes.map((v) => v.id_viaje));
    const conteo = {};
    cargamentos.forEach((c) => {
      if (!idsViajes.has(c.id_viaje)) return;
      conteo[c.id_carga] = (conteo[c.id_carga] || 0) + 1;
    });
    return [...catalogos.cargas.filter((x) => x.activo)].sort(
      (a, b) => (conteo[b.id_carga] || 0) - (conteo[a.id_carga] || 0) || a.nombre_carga.localeCompare(b.nombre_carga)
    );
  }, [catalogos.cargas, cargamentos, viajes]);

  // Al elegir vehículo, se busca su último odómetro conocido y se precarga.
  useEffect(() => {
    if (!idVehiculo) { setUltimoOdo(null); return undefined; }
    let vigente = true;
    getUltimoOdometro(idVehiculo, viajes).then((valor) => {
      if (!vigente) return;
      setUltimoOdo(valor);
      if (valor != null) {
        setOdometroInicial((actual) => (actual === "" || actual === odoAutoRef.current ? String(valor) : actual));
        odoAutoRef.current = String(valor);
      }
    });
    return () => { vigente = false; };
  }, [idVehiculo]); // eslint-disable-line react-hooks/exhaustive-deps

  // Aviso (no bloquea): odómetro menor al último registrado, o un salto enorme.
  const SALTO_SOSPECHOSO_KM = 2000;
  const advertenciaOdo = (() => {
    if (ultimoOdo == null || odometroInicial === "" || Number(odometroInicial) === ultimoOdo) return "";
    const n = Number(odometroInicial);
    if (n < ultimoOdo) return `El odómetro que cargaste es MENOR al último registrado para este vehículo (${ultimoOdo.toLocaleString()} km).`;
    if (n - ultimoOdo > SALTO_SOSPECHOSO_KM) return `Es ${(n - ultimoOdo).toLocaleString()} km más que el último registrado (${ultimoOdo.toLocaleString()} km). ¿Está bien?`;
    return "";
  })();

  const addCarga = () => setCargasSel([...cargasSel, { id_carga: "", cantidad_inicial: "" }]);
  const updCarga = (i, field, val) => setCargasSel(cargasSel.map((c, idx) => (idx === i ? { ...c, [field]: val } : c)));
  const rmCarga = (i) => setCargasSel(cargasSel.filter((_, idx) => idx !== i));

  const submit = async () => {
    setError("");
    if (!idVehiculo) return setError("Elegí un vehículo.");
    if (!idOrigen) return setError("Elegí el lugar de origen.");
    if (!idDestino && !nuevoDestino.trim()) return setError("Elegí el destino o cargá uno nuevo.");
    if (!idDestino && !parecidos.exacto && parecidos.similares.length > 0 && !confirmaNuevo)
      return setError("Hay lugares parecidos al que escribiste: elegí uno de la lista, o tocá «No, es un lugar nuevo».");
    if (!odometroInicial || Number(odometroInicial) < 0) return setError("Ingresá el odómetro inicial.");
    if (advertenciaOdo && !odoConfirmado) return setError("Revisá el odómetro y marcá el casillero para confirmar que es correcto.");
    const cargasValidas = cargasSel.filter((c) => c.id_carga && Number(c.cantidad_inicial) > 0);
    if (cargasValidas.length === 0) return setError("Agregá al menos una carga con cantidad inicial.");

    setEnviando(true);
    try {
      let destinoId = idDestino;
      if (!destinoId && parecidos.exacto) {
        destinoId = parecidos.exacto.id_lugar;   // ya existe con ese nombre: se usa, no se duplica
      } else if (!destinoId && nuevoDestino.trim()) {
        const nuevo = await crearLugar({ nombre_lugar: nuevoDestino.trim() });
        destinoId = nuevo.id_lugar;
        if (nuevo.yaExistia) avisar(`«${nuevoDestino.trim()}» ya existía: se usó el lugar que ya estaba cargado`);
      }
      const r = await iniciarViaje({
        id_vehiculo: idVehiculo,
        id_origen: idOrigen,
        id_destino: destinoId,
        odometro_inicial: Number(odometroInicial),
        cargas: cargasValidas.map((c) => ({ id_carga: c.id_carga, cantidad_inicial: Number(c.cantidad_inicial) })),
        observaciones: observaciones.trim(),
      });
      avisarResultado(r, "Viaje iniciado");
      onDone();
    } catch (e) {
      setError(e.message || "Ocurrió un error al iniciar el viaje.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className={card + " max-w-xl"}>
      <div className="text-base font-medium text-[#1A1A1A] mb-4">Iniciar viaje</div>

      <Field label="Vehículo">
        <ComboBox
          opciones={vehiculosOrdenados}
          valor={idVehiculo}
          onChange={setIdVehiculo}
          getId={(v) => v.id_vehiculo}
          getLabel={(v) => `${v.nombre_vehiculo} (${v.patente})`}
          placeholder="Buscar vehículo…"
        />
      </Field>

      <Field label="Origen">
        <ComboBox
          opciones={lugaresOrdenados}
          valor={idOrigen}
          onChange={setIdOrigen}
          getId={(l) => l.id_lugar}
          getLabel={(l) => l.nombre_lugar}
          placeholder="Buscar lugar…"
        />
      </Field>

      <Field label="Destino">
        <ComboBox
          opciones={lugaresOrdenados}
          valor={idDestino}
          onChange={(id) => { setIdDestino(id); setNuevoDestino(""); setConfirmaNuevo(false); }}
          getId={(l) => l.id_lugar}
          getLabel={(l) => l.nombre_lugar}
          placeholder="Buscar lugar…"
        />
        <div className="text-xs text-[#555555]/70 mt-1 mb-1">¿No está en la lista?</div>
        <input className={inputCls} placeholder="Cargar un lugar nuevo" value={nuevoDestino}
          onChange={(e) => { setNuevoDestino(e.target.value); setIdDestino(""); setConfirmaNuevo(false); }} />
        {!idDestino && parecidos.exacto && (
          <div className="mt-2 p-3 rounded-lg text-sm bg-[#2E7D32]/10 border border-[#2E7D32]/40" role="status">
            Ese lugar ya existe: <b>{parecidos.exacto.nombre_lugar}</b>.
            <button type="button" className={btnLink + " text-[#2E7D32] ml-1"}
              onClick={() => { setIdDestino(parecidos.exacto.id_lugar); setNuevoDestino(""); setConfirmaNuevo(false); }}>
              Usar «{parecidos.exacto.nombre_lugar}»
            </button>
          </div>
        )}
        {!idDestino && !parecidos.exacto && parecidos.similares.length > 0 && (
          <div className="mt-2 p-3 rounded-lg text-sm" style={{ backgroundColor: "#FFF3CD", color: "#856404", border: "1px solid #856404" }} role="status">
            <div className="font-medium mb-1">Se parece a lugares que ya existen. ¿Es alguno de estos?</div>
            <div className="flex flex-col items-start">
              {parecidos.similares.map((l) => (
                <button key={l.id_lugar} type="button" className={btnLink + " text-[#2E7D32]"}
                  onClick={() => { setIdDestino(l.id_lugar); setNuevoDestino(""); setConfirmaNuevo(false); }}>
                  Usar «{l.nombre_lugar}»
                </button>
              ))}
              {confirmaNuevo
                ? <div className="mt-1">Listo: se va a cargar como lugar nuevo.</div>
                : <button type="button" className={btnLink + " text-[#555555]"} onClick={() => setConfirmaNuevo(true)}>No, es un lugar nuevo</button>}
            </div>
          </div>
        )}
      </Field>

      <Field label="Odómetro inicial (km)">
        <input type="number" inputMode="numeric" className={inputCls} value={odometroInicial}
          onChange={(e) => { setOdometroInicial(e.target.value); setOdoConfirmado(false); }} placeholder="Ej: 2425" />
      </Field>
      {ultimoOdo != null && (
        <div className="text-xs text-[#555555] -mt-1 mb-3">Último odómetro registrado de este vehículo: <span className="font-mono">{ultimoOdo.toLocaleString()} km</span></div>
      )}
      {advertenciaOdo && (
        <div className="mb-4 p-3 rounded-lg text-sm" style={{ backgroundColor: "#FFF3CD", color: "#856404", border: "1px solid #856404" }}>
          <div className="font-medium mb-2">{advertenciaOdo}</div>
          <label className="flex items-start gap-2 cursor-pointer">
            <input type="checkbox" checked={odoConfirmado} onChange={(e) => setOdoConfirmado(e.target.checked)} className="mt-1" />
            <span>Revisé el tablero y el número es correcto.</span>
          </label>
        </div>
      )}

      <div className="mb-2 text-sm font-medium text-[#555555]">Carga transportada</div>
      {cargasSel.map((c, i) => (
        <div key={i} className="flex gap-2 mb-2 items-start">
          <div className="flex-1">
            <ComboBox
              opciones={cargasOrdenadas}
              valor={c.id_carga}
              onChange={(id) => updCarga(i, "id_carga", id)}
              getId={(x) => x.id_carga}
              getLabel={(x) => x.nombre_carga}
              placeholder="Tipo de carga…"
            />
          </div>
          <input type="number" inputMode="decimal" className={inputCls}
            placeholder={c.id_carga ? `Cantidad (${unidadDeCarga(catalogos, c.id_carga) || "—"})` : "Cantidad"}
            value={c.cantidad_inicial} onChange={(e) => updCarga(i, "cantidad_inicial", e.target.value)} />
          {cargasSel.length > 1 && <button aria-label="Quitar esta carga" className="min-h-[56px] min-w-[48px] text-[#555555] hover:text-[#D32F2F] text-lg" onClick={() => rmCarga(i)}>✕</button>}
        </div>
      ))}
      <button className="inline-flex items-center min-h-[56px] text-[#2E7D32] text-sm font-semibold mb-2" onClick={addCarga}>+ Agregar otra carga</button>

      <Field label="Observaciones (opcional)">
        <textarea className={inputCls} rows={3} placeholder="Cualquier detalle que no esté en los campos de arriba…"
          value={observaciones} onChange={(e) => setObservaciones(e.target.value)} />
      </Field>

      <ErrorBanner message={error} />

      <div className="flex gap-2 mt-2">
        <button className={btnPrimary} disabled={enviando} onClick={submit}>{enviando ? "Guardando…" : "Iniciar viaje"}</button>
        <button className={btnGhost} onClick={onCancel}>Cancelar</button>
      </div>
    </div>
  );
}

export function AnularViaje({ viaje, onDone, onCancel }) {
  const [motivo, setMotivo] = useState("");
  const [confirmado, setConfirmado] = useState(false);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  const submit = async () => {
    setError("");
    if (motivo.trim().length < 5) return setError("Contá brevemente qué pasó (al menos unas palabras).");
    if (!confirmado) return setError("Marcá el casillero para confirmar que entendiste.");
    setEnviando(true);
    try {
      const r = await anularViaje({ id_viaje: viaje.id_viaje, motivo_anulacion: motivo.trim() });
      avisarResultado(r, "Viaje anulado");
      onDone();
    } catch (e) {
      setError(e.message || "No se pudo anular el viaje.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className={card + " max-w-lg"}>
      <div className="text-base font-medium text-[#1A1A1A] mb-1">
        Anular viaje {viaje.numero_viaje != null ? `#${viaje.numero_viaje}` : ""}
      </div>
      <div className="text-sm text-[#555555] mb-4">{fmtFecha(viaje.fecha_hora_salida)}</div>

      <div className="bg-[#FBEAEA] border border-[#D32F2F]/30 text-[#D32F2F] text-sm rounded-lg p-3 mb-4">
        Esta acción no se puede deshacer desde la app. El viaje no se borra —
        queda guardado como anulado, visible para vos y para administración,
        junto con el motivo que escribas abajo.
      </div>

      <Field label="¿Qué pasó?">
        <textarea className={inputCls} rows={3} placeholder="Ej: elegí el vehículo equivocado, viaje duplicado…"
          value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </Field>

      <label className="flex items-start gap-2 mb-4 cursor-pointer">
        <input type="checkbox" checked={confirmado} onChange={(e) => setConfirmado(e.target.checked)} className="mt-1" />
        <span className="text-sm text-[#555555]">Entiendo que esto anula el viaje y no se puede deshacer.</span>
      </label>

      <ErrorBanner message={error} />

      <div className="flex gap-2">
        <button
          disabled={enviando}
          onClick={submit}
          className="inline-flex items-center justify-center min-h-[56px] bg-[#D32F2F] hover:bg-[#b52828] text-white font-bold text-sm px-5 rounded-xl shadow-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {enviando ? "Anulando…" : "Confirmar anulación"}
        </button>
        <button className={btnGhost} onClick={onCancel}>Volver</button>
      </div>
    </div>
  );
}

function FinalizarViaje({ catalogos, cargamentos, viaje, viajes, onDone, onCancel }) {
  const misCargamentos = cargamentos.filter((c) => c.id_viaje === viaje.id_viaje);
  const [idDestino, setIdDestino] = useState(viaje.id_destino);
  const [odometroFinal, setOdometroFinal] = useState("");
  const [cantidades, setCantidades] = useState(Object.fromEntries(misCargamentos.map((c) => [c.id_cargamento, ""])));
  const [litrosCombustible, setLitrosCombustible] = useState("");
  const [montoPeaje, setMontoPeaje] = useState("");
  const [comprobanteCombustible, setComprobanteCombustible] = useState(null);
  const [comprobantePeaje, setComprobantePeaje] = useState(null);
  const [fotoCombOcupada, setFotoCombOcupada] = useState(false);
  const [fotoPeajeOcupada, setFotoPeajeOcupada] = useState(false);
  const fotoOcupada = fotoCombOcupada || fotoPeajeOcupada;
  const [observaciones, setObservaciones] = useState(viaje.observaciones || "");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  const lugaresOrdenados = useMemo(() => {
    const conteo = {};
    viajes.forEach((v) => {
      conteo[v.id_origen] = (conteo[v.id_origen] || 0) + 1;
      conteo[v.id_destino] = (conteo[v.id_destino] || 0) + 1;
    });
    return [...catalogos.lugares.filter((l) => l.activo)].sort(
      (a, b) => (conteo[b.id_lugar] || 0) - (conteo[a.id_lugar] || 0) || a.nombre_lugar.localeCompare(b.nombre_lugar)
    );
  }, [catalogos.lugares, viajes]);

  const submit = async () => {
    setError("");
    if (fotoOcupada) return setError("Esperá un segundo: la foto se está guardando.");
    if (!odometroFinal || Number(odometroFinal) < viaje.odometro_inicial) {
      return setError(`El odómetro final debe ser mayor o igual a ${viaje.odometro_inicial}.`);
    }
    const faltantes = misCargamentos.filter((c) => !cantidades[c.id_cargamento] || Number(cantidades[c.id_cargamento]) <= 0);
    if (faltantes.length > 0) return setError("Cargá la cantidad recibida en destino para cada carga.");

    setEnviando(true);
    try {
      const r = await finalizarViaje({
        id_viaje: viaje.id_viaje,
        id_vehiculo: viaje.id_vehiculo,
        id_destino: idDestino,
        odometro_final: odometroFinal,
        cantidadesPorCargamento: cantidades,
        litrosCombustible,
        montoPeaje,
        comprobanteCombustible,
        comprobantePeaje,
        observaciones: observaciones.trim(),
      });
      avisarResultado(r, "Viaje finalizado");
      onDone();
    } catch (e) {
      setError(e.message || "Ocurrió un error al finalizar el viaje.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className={card + " max-w-xl"}>
      <div className="text-base font-medium text-[#1A1A1A] mb-1">Finalizar viaje {viaje.numero_viaje != null ? `#${viaje.numero_viaje}` : "(nuevo)"}</div>
      <div className="text-sm text-[#555555] mb-4">odómetro inicial {viaje.odometro_inicial.toLocaleString()} km</div>

      <Field label="Destino">
        <ComboBox
          opciones={lugaresOrdenados}
          valor={idDestino}
          onChange={setIdDestino}
          getId={(l) => l.id_lugar}
          getLabel={(l) => l.nombre_lugar}
          placeholder="Buscar lugar…"
        />
      </Field>

      <Field label="Odómetro final (km)">
        <input type="number" inputMode="numeric" className={inputCls} value={odometroFinal} onChange={(e) => setOdometroFinal(e.target.value)} placeholder={`Mayor o igual a ${viaje.odometro_inicial}`} />
      </Field>

      {odometroFinal && Number(odometroFinal) >= viaje.odometro_inicial && (
        <div className="text-sm text-[#555555] mb-4">
          Kilómetros recorridos: <span className="font-mono font-medium text-[#1A1A1A]">{Number(odometroFinal) - viaje.odometro_inicial} km</span>
        </div>
      )}

      <div className="mb-2 text-sm font-medium text-[#555555]">Cantidad recibida en destino</div>
      {misCargamentos.map((c) => {
        const carga = catalogos.cargas.find((x) => x.id_carga === c.id_carga);
        return (
          <div key={c.id_cargamento} className="flex gap-2 mb-2 items-center">
            <div className="w-40 text-sm text-[#555555]">{carga?.nombre_carga} <span className="text-xs">({unidadDeCarga(catalogos, c.id_carga) || "—"})</span></div>
            <input type="number" inputMode="decimal" className={inputCls} placeholder={`Cargado: ${c.cantidad_inicial} ${unidadDeCarga(catalogos, c.id_carga)}`.trim()}
              value={cantidades[c.id_cargamento]} onChange={(e) => setCantidades({ ...cantidades, [c.id_cargamento]: e.target.value })} />
          </div>
        );
      })}

      <div className="grid grid-cols-2 gap-3 mt-4">
        <div>
          <Field label="Combustible cargado (lts, opcional)">
            <input type="number" inputMode="decimal" className={inputCls} value={litrosCombustible} onChange={(e) => setLitrosCombustible(e.target.value)} />
          </Field>
          {Number(litrosCombustible) > 0 && (
            <CapturarFoto subirFn={adjuntarComprobante} onChange={setComprobanteCombustible} onEstado={(e) => setFotoCombOcupada(e === "subiendo")} etiqueta="Foto del ticket de combustible" />
          )}
        </div>
        <div>
          <Field label="Peajes pagados ($, opcional)">
            <input type="number" inputMode="decimal" className={inputCls} value={montoPeaje} onChange={(e) => setMontoPeaje(e.target.value)} />
          </Field>
          {Number(montoPeaje) > 0 && (
            <CapturarFoto subirFn={adjuntarComprobante} onChange={setComprobantePeaje} onEstado={(e) => setFotoPeajeOcupada(e === "subiendo")} etiqueta="Foto del ticket de peaje" />
          )}
        </div>
      </div>

      <Field label="Observaciones (opcional)">
        <textarea className={inputCls} rows={3} placeholder="Cualquier detalle que no esté en los campos de arriba…"
          value={observaciones} onChange={(e) => setObservaciones(e.target.value)} />
      </Field>

      <ErrorBanner message={error} />

      <div className="flex gap-2 mt-2">
        <button className={btnPrimary} disabled={enviando || fotoOcupada} onClick={submit}>{enviando ? "Guardando…" : fotoOcupada ? "Guardando foto…" : "Finalizar viaje"}</button>
        <button className={btnGhost} onClick={onCancel}>Cancelar</button>
      </div>
    </div>
  );
}
