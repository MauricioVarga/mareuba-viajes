import React, { useState, useMemo } from "react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line } from "recharts";
import * as XLSX from "xlsx";
import { card, inputCls, btnGhost, KpiCard } from "./ui";
import { AlertasLista } from "./AdminExtras";
import { calcularAlertas } from "./alertas";
import AdminMantenimiento from "./AdminMantenimiento";

const COLORES_DONA = ["#2E7D32", "#4CAF50", "#81C784", "#1B5E20", "#66BB6A", "#A5D6A7", "#388E3C", "#C8E6C9"];

/* ------------------------------- helpers --------------------------- */

function rangoDelPeriodo(periodo, desdePersonalizado, hastaPersonalizado) {
  const ahora = new Date();
  if (periodo === "MES_ANTERIOR") {
    const desde = new Date(ahora.getFullYear(), ahora.getMonth() - 1, 1);
    const hasta = new Date(ahora.getFullYear(), ahora.getMonth(), 1);
    return { desde, hasta };
  }
  if (periodo === "PERSONALIZADO" && desdePersonalizado && hastaPersonalizado) {
    return { desde: new Date(desdePersonalizado), hasta: new Date(new Date(hastaPersonalizado).getTime() + 24 * 60 * 60 * 1000) };
  }
  // ESTE_MES (default)
  const desde = new Date(ahora.getFullYear(), ahora.getMonth(), 1);
  const hasta = new Date(ahora.getFullYear(), ahora.getMonth() + 1, 1);
  return { desde, hasta };
}

function odometroActual(idVehiculo, todosLosViajes) {
  const delVehiculo = todosLosViajes.filter((v) => v.id_vehiculo === idVehiculo && v.id_estado !== "EST_ANULADO");
  if (delVehiculo.length === 0) return null;
  const ultimo = [...delVehiculo].sort((a, b) => new Date(b.fecha_hora_salida) - new Date(a.fecha_hora_salida))[0];
  return ultimo.odometro_final ?? ultimo.odometro_inicial;
}

function inicioDeSemana(fechaIso) {
  const d = new Date(fechaIso);
  const dia = d.getDay();
  const diff = (dia === 0 ? -6 : 1) - dia; // lunes como inicio de semana
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function fmtSemana(d) {
  return d.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit" });
}

function moneda(n) {
  return `$${Number(n).toLocaleString("es-AR", { minimumFractionDigits: 2 })}`;
}

function descargarExcel(nombre, filas) {
  const hoja = XLSX.utils.aoa_to_sheet(filas);
  hoja["!cols"] = filas[0].map((_, i) => ({ wch: Math.max(10, ...filas.map((f) => String(f[i] ?? "").length)) + 2 }));
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, "Viajes");
  XLSX.writeFile(libro, nombre);
}

/* ------------------------------ componente principal ------------------- */

export default function GerenteView({ catalogos, viajes, cargamentos, usuarios, saldosCaja, totalesCaja, combustible, planes = [], revisiones = [] }) {
  const [tab, setTab] = useState("flota");
  const [periodo, setPeriodo] = useState("ESTE_MES");
  const [desdePersonalizado, setDesdePersonalizado] = useState("");
  const [hastaPersonalizado, setHastaPersonalizado] = useState("");
  const [filtroChofer, setFiltroChofer] = useState("TODOS");
  const [filtroVehiculo, setFiltroVehiculo] = useState("TODOS");
  const [filtroCarga, setFiltroCarga] = useState("TODOS");

  const choferes = usuarios.filter((u) => u.id_rol === "ROL_OP");
  const alertas = useMemo(
    () => calcularAlertas({ viajes, cargamentos, combustible, catalogos, usuarios, saldosCaja, planes, revisadas: revisiones.map((r) => r.clave) }),
    [viajes, cargamentos, combustible, catalogos, usuarios, saldosCaja, planes, revisiones]
  );
  const { desde, hasta } = rangoDelPeriodo(periodo, desdePersonalizado, hastaPersonalizado);

  const nombreChofer = (id) => {
    const u = usuarios.find((x) => x.id_usuario === id);
    return u ? `${u.nombre} ${u.apellido}` : "—";
  };
  const nombreVehiculo = (id) => catalogos.vehiculos.find((v) => v.id_vehiculo === id)?.nombre_vehiculo || "—";
  const nombreLugar = (id) => catalogos.lugares.find((l) => l.id_lugar === id)?.nombre_lugar || "—";

  // Viajes que matchean los 3 filtros combinados (chofer/vehículo/carga),
  // SIN el filtro de período — esta base se usa para la tendencia, que
  // a propósito mira todo el histórico.
  const idsViajeConCarga = filtroCarga === "TODOS" ? null : new Set(cargamentos.filter((c) => c.id_carga === filtroCarga).map((c) => c.id_viaje));
  const baseSinPeriodo = useMemo(() => {
    return viajes.filter((v) => {
      if (filtroChofer !== "TODOS" && v.id_chofer !== filtroChofer) return false;
      if (filtroVehiculo !== "TODOS" && v.id_vehiculo !== filtroVehiculo) return false;
      if (idsViajeConCarga && !idsViajeConCarga.has(v.id_viaje)) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viajes, filtroChofer, filtroVehiculo, filtroCarga, cargamentos]);

  // La misma base, ahora sí acotada al período elegido — esto alimenta
  // Flota, Resumen Mensual y los gráficos de barras/dona.
  const viajesFiltrados = useMemo(() => {
    return baseSinPeriodo.filter((v) => {
      const f = new Date(v.fecha_hora_salida);
      return f >= desde && f < hasta;
    });
  }, [baseSinPeriodo, desde, hasta]);

  const finalizados = viajesFiltrados.filter((v) => v.id_estado === "EST_FIN");
  const anulados = viajesFiltrados.filter((v) => v.id_estado === "EST_ANULADO");
  const enCurso = viajesFiltrados.filter((v) => v.id_estado === "EST_CURSO");
  const kmTotales = finalizados.reduce((s, v) => s + (v.odometro_final - v.odometro_inicial), 0);

  const exportarCsv = () => {
    const filas = [["Nro", "Chofer", "Vehículo", "Origen", "Destino", "Salida", "Llegada", "Km", "Estado", "Observaciones"]];
    viajesFiltrados.forEach((v) => {
      filas.push([
        v.numero_viaje ?? "", nombreChofer(v.id_chofer), nombreVehiculo(v.id_vehiculo),
        nombreLugar(v.id_origen), nombreLugar(v.id_destino),
        v.fecha_hora_salida, v.fecha_hora_llegada || "",
        v.odometro_final != null ? v.odometro_final - v.odometro_inicial : "",
        v.id_estado, v.observaciones || "",
      ]);
    });
    descargarExcel(`viajes_${new Date().toISOString().slice(0, 10)}.xlsx`, filas);
  };

  return (
    <div className="space-y-6">
      {/* --- KPIs rápidos --- */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KpiCard label="Viajes finalizados" value={finalizados.length} />
        <KpiCard label="Viajes en curso" value={enCurso.length} />
        <KpiCard label="Km totales" value={kmTotales.toLocaleString()} />
        <KpiCard label="Viajes anulados" value={anulados.length} />
      </div>

      {/* --- Avisos --- */}
      {alertas.length > 0 && (
        <div>
          <div className="text-sm font-medium text-[#D32F2F] mb-2">Para revisar ({alertas.length})</div>
          <AlertasLista alertas={alertas} maximo={3} />
        </div>
      )}

      {/* --- Filtros globales --- */}
      <div className={card}>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <select className={inputCls} value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
            <option value="ESTE_MES">Este mes</option>
            <option value="MES_ANTERIOR">Mes anterior</option>
            <option value="PERSONALIZADO">Rango personalizado</option>
          </select>
          {periodo === "PERSONALIZADO" && (
            <>
              <input type="date" className={inputCls} value={desdePersonalizado} onChange={(e) => setDesdePersonalizado(e.target.value)} />
              <input type="date" className={inputCls} value={hastaPersonalizado} onChange={(e) => setHastaPersonalizado(e.target.value)} />
            </>
          )}
          <select className={inputCls} value={filtroChofer} onChange={(e) => setFiltroChofer(e.target.value)}>
            <option value="TODOS">Todos los choferes</option>
            {choferes.map((u) => <option key={u.id_usuario} value={u.id_usuario}>{u.nombre} {u.apellido}</option>)}
          </select>
          <select className={inputCls} value={filtroVehiculo} onChange={(e) => setFiltroVehiculo(e.target.value)}>
            <option value="TODOS">Todos los vehículos</option>
            {catalogos.vehiculos.map((v) => <option key={v.id_vehiculo} value={v.id_vehiculo}>{v.nombre_vehiculo}</option>)}
          </select>
          <select className={inputCls} value={filtroCarga} onChange={(e) => setFiltroCarga(e.target.value)}>
            <option value="TODOS">Todos los tipos de carga</option>
            {catalogos.cargas.map((c) => <option key={c.id_carga} value={c.id_carga}>{c.nombre_carga}</option>)}
          </select>
        </div>
        <div className="mt-3">
          <button className={btnGhost} onClick={exportarCsv}>Exportar Excel ({viajesFiltrados.length} viajes)</button>
        </div>
      </div>

      {/* --- Caja chica (siempre mes actual, independiente del filtro de arriba) --- */}
      <div>
        <div className="text-sm font-medium text-[#555555] mb-2">Caja chica · saldo por chofer</div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {saldosCaja.map((s) => (
            <div key={s.id_chofer} className={card}>
              <div className="text-xs text-[#555555]">{s.chofer}</div>
              <div className={`text-xl font-semibold mt-1 font-mono ${Number(s.saldo) < 0 ? "text-[#D32F2F]" : "text-[#1A1A1A]"}`}>
                {moneda(s.saldo)}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* --- Caja chica: totales del mes por concepto --- */}
      <TotalesCaja totalesCaja={totalesCaja} />

      {/* --- Pestañas --- */}
      <div>
        <div className="flex gap-1 mb-5 border-b border-[#CCCCCC]/50 overflow-x-auto">
          {[["flota", "Control de Flota"], ["resumen", "Resumen Mensual"], ["graficos", "Gráficos e Indicadores"], ["mantenimiento", "Mantenimiento"]].map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors whitespace-nowrap ${tab === k ? "border-[#2E7D32] text-[#1A1A1A]" : "border-transparent text-[#555555] hover:text-[#1A1A1A]"}`}>
              {l}
            </button>
          ))}
        </div>

        {tab === "flota" && (
          <TabFlota catalogos={catalogos} viajesTodos={viajes} viajesFiltrados={viajesFiltrados} combustible={combustible} desde={desde} hasta={hasta} filtroVehiculo={filtroVehiculo} />
        )}
        {tab === "resumen" && (
          <TabResumenMensual catalogos={catalogos} viajesFiltrados={viajesFiltrados} cargamentos={cargamentos} usuarios={choferes} nombreChofer={nombreChofer} />
        )}
        {tab === "mantenimiento" && (
          <AdminMantenimiento planes={planes} viajes={viajes} catalogos={catalogos} puedeEditar={false} reload={async () => {}} />
        )}
        {tab === "graficos" && (
          <TabGraficos catalogos={catalogos} viajesFiltrados={viajesFiltrados} baseSinPeriodo={baseSinPeriodo} cargamentos={cargamentos} nombreChofer={nombreChofer} nombreLugar={nombreLugar} />
        )}
      </div>
    </div>
  );
}

/* ------------------------------ Pestaña 1: Flota ------------------------ */

function TabFlota({ catalogos, viajesTodos, viajesFiltrados, combustible, desde, hasta, filtroVehiculo }) {
  const vehiculos = filtroVehiculo === "TODOS" ? catalogos.vehiculos : catalogos.vehiculos.filter((v) => v.id_vehiculo === filtroVehiculo);

  const filas = vehiculos.map((v) => {
    const viajesDelVehiculo = viajesFiltrados.filter((x) => x.id_vehiculo === v.id_vehiculo && x.id_estado === "EST_FIN");
    const km = viajesDelVehiculo.reduce((s, x) => s + (x.odometro_final - x.odometro_inicial), 0);
    const litros = combustible
      .filter((c) => c.id_vehiculo === v.id_vehiculo && new Date(c.fecha) >= desde && new Date(c.fecha) < hasta)
      .reduce((s, c) => s + Number(c.litros), 0);
    return {
      id: v.id_vehiculo, nombre: v.nombre_vehiculo, patente: v.patente,
      odometroActual: odometroActual(v.id_vehiculo, viajesTodos),
      km, viajes: viajesDelVehiculo.length, litros,
      // Aproximado: los litros cargados en el período no son exactamente los
      // consumidos (el tanque no arranca ni termina vacío). Con períodos
      // largos se acerca bastante a la realidad.
      kmPorLitro: litros > 0 && km > 0 ? km / litros : null,
    };
  });

  const celda = (etiqueta, valor) => (
    <div>
      <div className="text-[10px] uppercase tracking-wide text-[#555555] md:hidden">{etiqueta}</div>
      <div className="font-mono text-sm text-[#1A1A1A]">{valor}</div>
    </div>
  );

  return (
    <div className="space-y-2">
      <div className="hidden md:grid grid-cols-7 gap-2 px-4 text-xs font-semibold text-[#555555] uppercase tracking-wide">
        <div className="col-span-2">Vehículo</div>
        <div>Odómetro actual</div>
        <div>Km del período</div>
        <div>Viajes</div>
        <div>Combustible (lts)</div>
        <div title="Aproximado: km del período / litros cargados en el período">Km por litro (aprox.)</div>
      </div>
      {filas.map((f) => (
        <div key={f.id} className={card + " grid grid-cols-2 md:grid-cols-7 gap-3 md:gap-2 items-center py-3"}>
          <div className="col-span-2">
            <div className="text-sm font-medium text-[#1A1A1A]">{f.nombre}</div>
            <div className="text-xs text-[#555555] font-mono">{f.patente}</div>
          </div>
          {celda("Odómetro actual", f.odometroActual != null ? `${f.odometroActual.toLocaleString()} km` : "—")}
          {celda("Km del período", `${f.km.toLocaleString()} km`)}
          {celda("Viajes", f.viajes)}
          {celda("Combustible", `${f.litros.toLocaleString()} L`)}
          {celda("Km por litro (aprox.)", f.kmPorLitro != null ? f.kmPorLitro.toLocaleString("es-AR", { maximumFractionDigits: 2 }) : "—")}
        </div>
      ))}
      {filas.length === 0 && <div className="text-sm text-[#555555]/70 px-4">No hay vehículos para mostrar.</div>}
    </div>
  );
}

/* ------------------------- Pestaña 2: Resumen Mensual ------------------- */

function TabResumenMensual({ catalogos, viajesFiltrados, cargamentos, usuarios, nombreChofer }) {
  const porChofer = usuarios.map((u) => {
    const delChofer = viajesFiltrados.filter((v) => v.id_chofer === u.id_usuario);
    const finalizados = delChofer.filter((v) => v.id_estado === "EST_FIN");
    const anulados = delChofer.filter((v) => v.id_estado === "EST_ANULADO");
    const km = finalizados.reduce((s, v) => s + (v.odometro_final - v.odometro_inicial), 0);
    const totalCerrados = finalizados.length + anulados.length;
    const efectividad = totalCerrados === 0 ? null : (finalizados.length / totalCerrados) * 100;
    return { nombre: `${u.nombre} ${u.apellido}`, viajes: finalizados.length, km, anulados: anulados.length, efectividad };
  }).filter((f) => f.viajes > 0 || f.anulados > 0);

  const idsFinalizados = new Set(viajesFiltrados.filter((v) => v.id_estado === "EST_FIN").map((v) => v.id_viaje));
  const porCarga = {};
  cargamentos.forEach((c) => {
    if (!idsFinalizados.has(c.id_viaje)) return;
    const carga = catalogos.cargas.find((x) => x.id_carga === c.id_carga);
    const nombre = carga?.nombre_carga || "Sin especificar";
    const unidad = catalogos.unidades.find((u) => u.id_unidad === carga?.id_unidad)?.nombre_unidad || "";
    if (!porCarga[c.id_carga]) porCarga[c.id_carga] = { nombre, unidad, viajes: 0, cargado: 0, recibido: 0 };
    porCarga[c.id_carga].viajes += 1;
    porCarga[c.id_carga].cargado += Number(c.cantidad_inicial || 0);
    porCarga[c.id_carga].recibido += Number(c.cantidad_destino ?? c.cantidad_inicial ?? 0);
  });
  const filasCarga = Object.values(porCarga).map((g) => ({
    ...g, merma: g.cargado - g.recibido, mermaPct: g.cargado > 0 ? ((g.cargado - g.recibido) / g.cargado) * 100 : 0,
  }));

  return (
    <div className="space-y-8">
      <div>
        <div className="text-sm font-medium text-[#1A1A1A] mb-3">Por chofer</div>
        <div className="space-y-2">
          {porChofer.map((f) => (
            <div key={f.nombre} className={card + " flex flex-col sm:flex-row sm:items-center justify-between gap-2"}>
              <div className="text-sm font-medium text-[#1A1A1A]">{f.nombre}</div>
              <div className="flex items-center gap-x-5 gap-y-1 text-sm flex-wrap">
                <span className="text-[#555555]">{f.viajes} viajes</span>
                <span className="font-mono text-[#1A1A1A]">{f.km.toLocaleString()} km</span>
                <span className={f.anulados > 0 ? "text-[#D32F2F]" : "text-[#555555]"}>{f.anulados} anulados</span>
                <span className="font-mono text-[#2E7D32]">{f.efectividad != null ? `${f.efectividad.toFixed(0)}%` : "—"}</span>
              </div>
            </div>
          ))}
          {porChofer.length === 0 && <div className="text-sm text-[#555555]/70">Sin datos en este período.</div>}
        </div>
      </div>

      <div>
        <div className="text-sm font-medium text-[#1A1A1A] mb-3">Por tipo de carga</div>
        <div className="space-y-2">
          {filasCarga.map((f) => (
            <div key={f.nombre} className={card + " flex flex-col sm:flex-row sm:items-center justify-between gap-2"}>
              <div className="text-sm font-medium text-[#1A1A1A]">{f.nombre}</div>
              <div className="flex items-center gap-x-5 gap-y-1 text-sm flex-wrap">
                <span className="text-[#555555]">{f.viajes} viajes</span>
                <span className="font-mono text-[#1A1A1A]">{f.cargado.toLocaleString()} {f.unidad}</span>
                <span className={f.merma > 0 ? "text-[#D32F2F]" : "text-[#555555]"}>
                  merma: {f.merma.toLocaleString()} {f.unidad} ({f.mermaPct.toFixed(1)}%)
                </span>
              </div>
            </div>
          ))}
          {filasCarga.length === 0 && <div className="text-sm text-[#555555]/70">Sin datos en este período.</div>}
        </div>
      </div>
    </div>
  );
}

/* ------------------------ Pestaña 3: Gráficos --------------------------- */

function TabGraficos({ catalogos, viajesFiltrados, baseSinPeriodo, cargamentos, nombreChofer, nombreLugar }) {
  // Barras dobles: km + viajes por chofer
  const porChofer = {};
  viajesFiltrados.filter((v) => v.id_estado === "EST_FIN").forEach((v) => {
    const nombre = nombreChofer(v.id_chofer);
    if (!porChofer[nombre]) porChofer[nombre] = { chofer: nombre, km: 0, viajes: 0 };
    porChofer[nombre].km += v.odometro_final - v.odometro_inicial;
    porChofer[nombre].viajes += 1;
  });
  const datosChofer = Object.values(porChofer);

  // Dona por tipo de carga
  const idsFinalizados = new Set(viajesFiltrados.filter((v) => v.id_estado === "EST_FIN").map((v) => v.id_viaje));
  const porCarga = {};
  cargamentos.forEach((c) => {
    if (!idsFinalizados.has(c.id_viaje)) return;
    const carga = catalogos.cargas.find((x) => x.id_carga === c.id_carga);
    const nombre = carga?.nombre_carga || "Sin especificar";
    porCarga[nombre] = (porCarga[nombre] || 0) + Number(c.cantidad_destino ?? c.cantidad_inicial ?? 0);
  });
  const datosDona = Object.entries(porCarga).map(([nombre, valor]) => ({ nombre, valor }));

  // Top rutas (no anulados, respeta filtros combinados salvo el de período)
  const porRuta = {};
  viajesFiltrados.filter((v) => v.id_estado !== "EST_ANULADO").forEach((v) => {
    const key = `${v.id_origen}|${v.id_destino}`;
    porRuta[key] = (porRuta[key] || 0) + 1;
  });
  const topRutas = Object.entries(porRuta)
    .map(([key, cantidad]) => { const [origen, destino] = key.split("|"); return { origen: nombreLugar(origen), destino: nombreLugar(destino), cantidad }; })
    .sort((a, b) => b.cantidad - a.cantidad)
    .slice(0, 8);

  // Tendencia semanal (histórico completo dentro de los filtros de chofer/vehículo/carga, SIN el filtro de período)
  const porSemana = {};
  baseSinPeriodo.filter((v) => v.id_estado === "EST_FIN").forEach((v) => {
    const inicio = inicioDeSemana(v.fecha_hora_salida);
    const key = inicio.getTime();
    if (!porSemana[key]) porSemana[key] = { fecha: inicio, viajes: 0 };
    porSemana[key].viajes += 1;
  });
  const tendencia = Object.values(porSemana)
    .sort((a, b) => a.fecha - b.fecha)
    .slice(-12)
    .map((s) => ({ semana: fmtSemana(s.fecha), viajes: s.viajes }));

  return (
    <div className="space-y-8">
      <div className={card}>
        <div className="text-sm font-medium text-[#1A1A1A] mb-4">Km y viajes por chofer</div>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={datosChofer}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="chofer" tick={{ fontSize: 12 }} />
            <YAxis yAxisId="km" tick={{ fontSize: 12 }} />
            <YAxis yAxisId="viajes" orientation="right" tick={{ fontSize: 12 }} />
            <Tooltip />
            <Legend />
            <Bar yAxisId="km" dataKey="km" fill="#2E7D32" name="Km" radius={[4, 4, 0, 0]} />
            <Bar yAxisId="viajes" dataKey="viajes" fill="#81C784" name="Viajes" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className={card}>
        <div className="text-sm font-medium text-[#1A1A1A] mb-4">Distribución por tipo de carga</div>
        <ResponsiveContainer width="100%" height={260}>
          <PieChart>
            <Pie data={datosDona} dataKey="valor" nameKey="nombre" innerRadius={55} outerRadius={90} paddingAngle={2}>
              {datosDona.map((_, i) => <Cell key={i} fill={COLORES_DONA[i % COLORES_DONA.length]} />)}
            </Pie>
            <Tooltip />
            <Legend />
          </PieChart>
        </ResponsiveContainer>
      </div>

      <div>
        <div className="text-sm font-medium text-[#1A1A1A] mb-3">Top rutas</div>
        <div className="space-y-2">
          {topRutas.map((r, i) => (
            <div key={i} className={card + " flex items-center justify-between"}>
              <div className="text-sm text-[#1A1A1A]">{r.origen} → {r.destino}</div>
              <div className="font-mono text-sm text-[#555555]">{r.cantidad} viajes</div>
            </div>
          ))}
          {topRutas.length === 0 && <div className="text-sm text-[#555555]/70">Sin datos.</div>}
        </div>
      </div>

      <div className={card}>
        <div className="text-sm font-medium text-[#1A1A1A] mb-4">Tendencia · viajes por semana (últimas 12 semanas, no depende del período elegido arriba)</div>
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={tendencia}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="semana" tick={{ fontSize: 12 }} />
            <YAxis tick={{ fontSize: 12 }} />
            <Tooltip />
            <Line type="monotone" dataKey="viajes" stroke="#2E7D32" strokeWidth={2} dot={{ r: 3 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/* ------------------ Totales de caja chica del mes por concepto -------------- */

function TotalesCaja({ totalesCaja }) {
  const mes = new Date().toLocaleDateString("es-AR", { month: "long", year: "numeric" });
  const conMovimientos = (totalesCaja || []).filter((t) => Number(t.cantidad) > 0);
  const egresos = conMovimientos.filter((t) => t.tipo_movimiento === "EGRESO");
  const ingresos = conMovimientos.filter((t) => t.tipo_movimiento === "INGRESO");
  const suma = (arr) => arr.reduce((s, t) => s + Number(t.total), 0);

  return (
    <div>
      <div className="text-sm font-medium text-[#555555] mb-2">Caja chica · gastos de {mes} por concepto</div>
      {conMovimientos.length === 0 ? (
        <div className={card + " text-sm text-[#555555]"}>Todavía no hay movimientos de caja chica este mes.</div>
      ) : (
        <div className={card + " space-y-1"}>
          {egresos.map((t) => (
            <div key={t.id_categoria} className="flex justify-between text-sm py-1.5 border-b border-[#CCCCCC]/30">
              <span className="text-[#1A1A1A]">{t.categoria} <span className="text-xs text-[#555555]">({t.cantidad})</span></span>
              <span className="font-mono text-[#1A1A1A]">{moneda(t.total)}</span>
            </div>
          ))}
          <div className="flex justify-between text-sm pt-2 font-semibold">
            <span className="text-[#1A1A1A]">Total gastado</span>
            <span className="font-mono text-[#D32F2F]">{moneda(suma(egresos))}</span>
          </div>
          {ingresos.length > 0 && (
            <div className="flex justify-between text-sm pt-1">
              <span className="text-[#555555]">Repuesto a choferes este mes</span>
              <span className="font-mono text-[#2E7D32]">{moneda(suma(ingresos))}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
