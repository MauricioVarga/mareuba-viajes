/* -----------------------------------------------------------------------
   Detección de situaciones que conviene revisar. Es una función pura:
   recibe los datos que la app ya tiene cargados y devuelve una lista de
   avisos, sin tocar la base. Los umbrales están todos acá arriba para
   poder cambiarlos fácil.
   Mira los últimos 30 días, salvo "viaje abierto" y "saldo negativo", que
   son situaciones de hoy sin importar la fecha.
----------------------------------------------------------------------- */
export const UMBRALES = {
  horasViajeAbierto: 24,        // un viaje "En curso" por más de esto se considera abandonado
  kmViajeAlto: 1500,            // km de un solo viaje
  kmPorLitroMin: 1,             // rendimiento (aprox.) por debajo de esto es raro
  kmPorLitroMax: 6,             // ...y por encima también
  litrosMinimosRendimiento: 50, // con menos datos que esto no se evalúa el rendimiento
  kmMinimosRendimiento: 100,
  mermaPct: 2,                  // diferencia entre lo cargado y lo recibido
  diasAnalisis: 30,
};

import { kmActualVehiculo, estadoMantenimiento } from "./mantenimiento";

const HORA = 3600e3;

export function calcularAlertas({ viajes = [], cargamentos = [], combustible = [], catalogos, usuarios = [], saldosCaja = [], planes = [], movimientosCaja = [], revisadas = [], ahora = new Date(), umbrales = UMBRALES }) {
  const u = { ...UMBRALES, ...umbrales };
  const desde = new Date(ahora.getTime() - u.diasAnalisis * 24 * HORA);
  const alertas = [];

  const nombreChofer = (id) => {
    const x = usuarios.find((y) => y.id_usuario === id);
    return x ? `${x.nombre} ${x.apellido}`.trim() : "Chofer";
  };
  const nombreVehiculo = (id) => catalogos?.vehiculos?.find((v) => v.id_vehiculo === id)?.nombre_vehiculo || "Vehículo";
  const nombreCarga = (id) => catalogos?.cargas?.find((c) => c.id_carga === id)?.nombre_carga || "carga";
  const unidadCarga = (id) => {
    const c = catalogos?.cargas?.find((x) => x.id_carga === id);
    return catalogos?.unidades?.find((x) => x.id_unidad === c?.id_unidad)?.nombre_unidad || "";
  };
  const etiquetaViaje = (v) => (v.numero_viaje != null ? `Viaje #${v.numero_viaje}` : "Viaje");
  const fmtN = (n) => Number(n).toLocaleString("es-AR", { maximumFractionDigits: 1 });

  // 1) Viajes abiertos hace demasiado
  for (const v of viajes) {
    if (v.id_estado !== "EST_CURSO") continue;
    const horas = (ahora - new Date(v.fecha_hora_salida)) / HORA;
    if (horas <= u.horasViajeAbierto) continue;
    const hace = horas >= 48 ? `${Math.floor(horas / 24)} días` : `${Math.floor(horas)} horas`;
    alertas.push({
      id: "abierto-" + v.id_viaje, clave: "abierto-" + v.id_viaje, destino: { tab: "viajes", id_viaje: v.id_viaje }, tipo: "VIAJE_ABIERTO", severidad: "alta", fecha: v.fecha_hora_salida, viaje: v,
      titulo: `${etiquetaViaje(v)} sigue en curso`,
      detalle: `${nombreChofer(v.id_chofer)} · ${nombreVehiculo(v.id_vehiculo)} · salió hace ${hace}. Puede que se haya olvidado de finalizarlo.`,
    });
  }

  // Viajes recientes no anulados
  const recientes = viajes.filter((v) => v.id_estado !== "EST_ANULADO" && new Date(v.fecha_hora_salida) >= desde);

  // 2) Kilómetros muy altos en un viaje
  for (const v of recientes) {
    if (v.id_estado !== "EST_FIN" || v.odometro_final == null) continue;
    const km = v.odometro_final - v.odometro_inicial;
    if (km > u.kmViajeAlto) {
      alertas.push({
        id: "km-" + v.id_viaje, clave: `km-${v.id_viaje}|${v.odometro_final}`, destino: { tab: "viajes", id_viaje: v.id_viaje, etiqueta: "Ver y corregir" }, tipo: "KM_ALTO", severidad: "media", fecha: v.fecha_hora_salida, viaje: v,
        titulo: `${etiquetaViaje(v)}: ${fmtN(km)} km`,
        detalle: `${nombreChofer(v.id_chofer)} · ${nombreVehiculo(v.id_vehiculo)}. Supera los ${fmtN(u.kmViajeAlto)} km: revisá que el odómetro esté bien cargado.`,
      });
    }
  }

  // 3) Odómetro que retrocede respecto del viaje anterior del mismo vehículo
  const porVehiculo = {};
  for (const v of viajes) {
    if (v.id_estado === "EST_ANULADO") continue;
    (porVehiculo[v.id_vehiculo] ||= []).push(v);
  }
  for (const lista of Object.values(porVehiculo)) {
    lista.sort((a, b) => new Date(a.fecha_hora_salida) - new Date(b.fecha_hora_salida));
    for (let i = 1; i < lista.length; i++) {
      const prev = lista[i - 1], v = lista[i];
      if (prev.odometro_final == null) continue; // el anterior sigue en curso
      if (v.odometro_inicial < prev.odometro_final && new Date(v.fecha_hora_salida) >= desde) {
        alertas.push({
          id: "retro-" + v.id_viaje, clave: `retro-${v.id_viaje}|${v.odometro_inicial}|${v.odometro_final}`, destino: { tab: "viajes", id_viaje: v.id_viaje, etiqueta: "Ver y corregir" }, tipo: "ODO_RETROCEDE", severidad: "media", fecha: v.fecha_hora_salida, viaje: v,
          titulo: `${etiquetaViaje(v)}: el odómetro retrocede`,
          detalle: `${nombreVehiculo(v.id_vehiculo)} arrancó en ${fmtN(v.odometro_inicial)} km, pero el viaje anterior terminó en ${fmtN(prev.odometro_final)} km.`,
        });
      }
    }
  }

  // 4) Merma (o exceso) de carga
  const viajesPorId = new Map(recientes.map((v) => [v.id_viaje, v]));
  for (const c of cargamentos) {
    const v = viajesPorId.get(c.id_viaje);
    if (!v || v.id_estado !== "EST_FIN" || c.cantidad_destino == null || !(Number(c.cantidad_inicial) > 0)) continue;
    const dif = Number(c.cantidad_inicial) - Number(c.cantidad_destino);
    const pct = (dif / Number(c.cantidad_inicial)) * 100;
    if (Math.abs(pct) <= u.mermaPct) continue;
    const un = unidadCarga(c.id_carga);
    alertas.push({
      id: "merma-" + c.id_cargamento, clave: `merma-${c.id_cargamento}|${Number(c.cantidad_inicial)}|${Number(c.cantidad_destino)}`, destino: { tab: "viajes", id_viaje: v.id_viaje, etiqueta: "Ver y corregir" }, tipo: "MERMA", severidad: "media", fecha: v.fecha_hora_salida, viaje: v,
      titulo: dif > 0 ? `${etiquetaViaje(v)}: merma de ${fmtN(pct)}% en ${nombreCarga(c.id_carga)}` : `${etiquetaViaje(v)}: llegó MÁS de lo cargado en ${nombreCarga(c.id_carga)}`,
      detalle: `${nombreChofer(v.id_chofer)} · cargó ${fmtN(c.cantidad_inicial)} ${un} y se recibieron ${fmtN(c.cantidad_destino)} ${un}.`,
    });
  }

  // 5) Rendimiento (km por litro) por vehículo — aproximado
  for (const [idVeh, lista] of Object.entries(porVehiculo)) {
    const km = lista
      .filter((v) => v.id_estado === "EST_FIN" && v.odometro_final != null && new Date(v.fecha_hora_salida) >= desde)
      .reduce((s, v) => s + (v.odometro_final - v.odometro_inicial), 0);
    const litros = combustible
      .filter((c) => c.id_vehiculo === idVeh && new Date(c.fecha) >= desde)
      .reduce((s, c) => s + Number(c.litros), 0);
    if (litros < u.litrosMinimosRendimiento || km < u.kmMinimosRendimiento) continue;
    const kmL = km / litros;
    if (kmL < u.kmPorLitroMin || kmL > u.kmPorLitroMax) {
      alertas.push({
        id: "rend-" + idVeh, clave: `rend-${idVeh}|${ahora.toISOString().slice(0, 7)}`, destino: { tab: "gastos", etiqueta: "Ver combustible" }, tipo: "RENDIMIENTO", severidad: "media", fecha: ahora.toISOString(),
        titulo: `${nombreVehiculo(idVeh)}: rendimiento de ${fmtN(kmL)} km/L`,
        detalle: `En los últimos ${u.diasAnalisis} días: ${fmtN(km)} km y ${fmtN(litros)} litros cargados (aproximado). Lo normal está entre ${u.kmPorLitroMin} y ${u.kmPorLitroMax} km/L.`,
      });
    }
  }

  // 6) Caja chica en negativo
  for (const s of saldosCaja) {
    if (Number(s.saldo) < 0) {
      alertas.push({
        id: "saldo-" + s.id_chofer, clave: `saldo-${s.id_chofer}|${Math.round(Number(s.saldo))}`, destino: { tab: "caja", id_chofer: s.id_chofer, etiqueta: "Ir a caja chica" }, tipo: "SALDO_NEGATIVO", severidad: "media", fecha: ahora.toISOString(),
        titulo: `${s.chofer}: caja chica en negativo`,
        detalle: `Saldo de $${Number(s.saldo).toLocaleString("es-AR", { minimumFractionDigits: 2 })}. Gastó más de lo que se le repuso.`,
      });
    }
  }

  // 6b) Ajustes manuales de saldo de caja (últimos 30 días): conviene que se vean
  for (const m of movimientosCaja) {
    if (m.id_categoria !== "CJ_AJUSTE_MAS" && m.id_categoria !== "CJ_AJUSTE_MENOS") continue;
    if (new Date(m.fecha) < desde) continue;
    alertas.push({
      id: "ajuste-" + m.id_movimiento, clave: "ajuste-" + m.id_movimiento, destino: { tab: "caja", id_chofer: m.id_chofer, etiqueta: "Ir a caja chica" }, tipo: "AJUSTE_CAJA", severidad: "media", fecha: m.fecha,
      titulo: `${nombreChofer(m.id_chofer)}: ajuste de caja ${m.id_categoria === "CJ_AJUSTE_MAS" ? "a favor" : "en contra"} de $${Number(m.monto).toLocaleString("es-AR", { minimumFractionDigits: 2 })}`,
      detalle: `Motivo: ${m.observaciones || "—"}`,
    });
  }

  // 6c) Lugares cargados por choferes que todavía no se confirmaron
  for (const lg of catalogos?.lugares || []) {
    if (!lg.a_revisar || lg.activo === false) continue;
    alertas.push({
      id: "lugar-" + lg.id_lugar, clave: "lugar-" + lg.id_lugar, tipo: "LUGAR_NUEVO", severidad: "media", fecha: lg.creado_en || ahora.toISOString(),
      destino: { tab: "lugares", etiqueta: "Revisar lugares" }, sinRevision: true,
      titulo: `Lugar nuevo: «${lg.nombre_lugar}»`,
      detalle: `Lo cargó ${nombreChofer(lg.creado_por)}. Confirmalo si está bien, o unilo con uno existente si es un duplicado.`,
    });
  }

  // 7) Mantenimiento por kilómetros (planes activos)
  for (const p of planes) {
    if (p.activo === false) continue;
    const km = kmActualVehiculo(p.id_vehiculo, viajes);
    const { estado, proximoKm, restante } = estadoMantenimiento(p, km);
    if (estado !== "VENCIDO" && estado !== "PROXIMO") continue;
    alertas.push({
      id: "mant-" + p.id_plan, clave: `mant-${p.id_plan}|${p.ultimo_km}|${estado}`, destino: { tab: "mantenimiento", etiqueta: "Ir a mantenimiento" }, tipo: "MANTENIMIENTO", severidad: estado === "VENCIDO" ? "alta" : "media", fecha: ahora.toISOString(),
      titulo: estado === "VENCIDO"
        ? `${nombreVehiculo(p.id_vehiculo)}: ${p.tarea} vencido`
        : `${nombreVehiculo(p.id_vehiculo)}: ${p.tarea} próximo`,
      detalle: estado === "VENCIDO"
        ? `Tocaba a los ${fmtN(proximoKm)} km y el vehículo va por ${fmtN(km)} km (pasó por ${fmtN(-restante)} km).`
        : `Toca a los ${fmtN(proximoKm)} km y el vehículo va por ${fmtN(km)} km: faltan ${fmtN(restante)} km.`,
    });
  }

  // Alertas que administración ya marcó como revisadas (la clave incluye los datos clave: si cambian, vuelve a aparecer)
  const ocultas = new Set(revisadas);
  const peso = { alta: 0, media: 1 };
  return alertas.filter((a) => !ocultas.has(a.clave)).sort((a, b) => peso[a.severidad] - peso[b.severidad] || new Date(b.fecha) - new Date(a.fecha));
}
