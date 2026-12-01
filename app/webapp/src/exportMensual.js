import * as XLSX from "xlsx";

/* -----------------------------------------------------------------------
   Excel contable de un mes. Arma varias hojas (resumen, viajes,
   combustible, peajes, caja chica). Los meses se cuentan con hora de
   Argentina, igual que el cierre mensual en la base.
----------------------------------------------------------------------- */
const TZ = "America/Argentina/Buenos_Aires";

// "2026-11" para un instante, en hora argentina
export function periodoDe(iso) {
  const partes = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" }).formatToParts(new Date(iso));
  return `${partes.find((p) => p.type === "year").value}-${partes.find((p) => p.type === "month").value}`;
}

export function nombreMes(periodo) {
  const [y, m] = periodo.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("es-AR", { month: "long", year: "numeric", timeZone: "UTC" });
}

const fmt = (iso) => (iso ? new Date(iso).toLocaleString("es-AR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
const num = (n) => Number(n || 0);

export function armarHojasMes({ periodo, viajes = [], cargamentos = [], combustible = [], peajes = [], movimientos = [], catalogos, usuarios = [] }) {
  const chofer = (id) => { const u = usuarios.find((x) => x.id_usuario === id); return u ? `${u.nombre} ${u.apellido}`.trim() : ""; };
  const vehiculo = (id) => catalogos.vehiculos.find((v) => v.id_vehiculo === id)?.nombre_vehiculo || "";
  const lugar = (id) => catalogos.lugares.find((l) => l.id_lugar === id)?.nombre_lugar || "";
  const carga = (id) => catalogos.cargas.find((c) => c.id_carga === id);
  const unidad = (idCarga) => catalogos.unidades.find((u) => u.id_unidad === carga(idCarga)?.id_unidad)?.nombre_unidad || "";
  const categoria = (id) => catalogos.categoriasCaja.find((c) => c.id_categoria === id);
  const estado = { EST_FIN: "Finalizado", EST_CURSO: "En curso", EST_ANULADO: "Anulado" };

  const vMes = viajes.filter((v) => periodoDe(v.fecha_hora_salida) === periodo).sort((a, b) => new Date(a.fecha_hora_salida) - new Date(b.fecha_hora_salida));
  const idsMes = new Set(vMes.map((v) => v.id_viaje));
  const cMes = combustible.filter((c) => periodoDe(c.fecha) === periodo).sort((a, b) => new Date(a.fecha) - new Date(b.fecha));
  const pMes = peajes.filter((p) => periodoDe(p.fecha) === periodo).sort((a, b) => new Date(a.fecha) - new Date(b.fecha));
  const mMes = movimientos.filter((m) => periodoDe(m.fecha) === periodo).sort((a, b) => new Date(a.fecha) - new Date(b.fecha));
  const numeroDe = (idViaje) => viajes.find((v) => v.id_viaje === idViaje)?.numero_viaje ?? "";

  const fin = vMes.filter((v) => v.id_estado === "EST_FIN");
  const anul = vMes.filter((v) => v.id_estado === "EST_ANULADO");
  const kmDe = (v) => num(v.odometro_final) - num(v.odometro_inicial);
  const esIngreso = (m) => categoria(m.id_categoria)?.tipo_movimiento === "INGRESO";
  const esAjuste = (m) => String(m.id_categoria).startsWith("CJ_AJUSTE");
  const gastos = mMes.filter((m) => !esIngreso(m) && !esAjuste(m));
  const reposiciones = mMes.filter((m) => esIngreso(m) && !esAjuste(m));
  const ajustesMas = mMes.filter((m) => m.id_categoria === "CJ_AJUSTE_MAS");
  const ajustesMenos = mMes.filter((m) => m.id_categoria === "CJ_AJUSTE_MENOS");

  const porConcepto = {};
  gastos.forEach((m) => {
    const n = categoria(m.id_categoria)?.nombre_categoria || m.id_categoria;
    porConcepto[n] = (porConcepto[n] || 0) + num(m.monto);
  });
  const porChofer = {};
  vMes.forEach((v) => {
    const n = chofer(v.id_chofer) || "—";
    porChofer[n] ||= { fin: 0, km: 0, anul: 0 };
    if (v.id_estado === "EST_FIN") { porChofer[n].fin += 1; porChofer[n].km += kmDe(v); }
    if (v.id_estado === "EST_ANULADO") porChofer[n].anul += 1;
  });

  const resumen = [
    [`Resumen de ${nombreMes(periodo)}`],
    [],
    ["Viajes finalizados", fin.length],
    ["Viajes anulados", anul.length],
    ["Viajes todavía en curso", vMes.filter((v) => v.id_estado === "EST_CURSO").length],
    ["Km recorridos (viajes finalizados)", fin.reduce((s, v) => s + kmDe(v), 0)],
    ["Combustible cargado (litros)", cMes.reduce((s, c) => s + num(c.litros), 0)],
    ["Peajes pagados ($)", pMes.reduce((s, p) => s + num(p.monto), 0)],
    ["Gastos de caja chica ($)", gastos.reduce((s, m) => s + num(m.monto), 0)],
    ["Reposiciones de caja chica ($)", reposiciones.reduce((s, m) => s + num(m.monto), 0)],
    ["Ajustes de saldo a favor ($)", ajustesMas.reduce((s, m) => s + num(m.monto), 0)],
    ["Ajustes de saldo en contra ($)", ajustesMenos.reduce((s, m) => s + num(m.monto), 0)],
    [],
    ["Gastos de caja chica por concepto", "Monto ($)"],
    ...Object.entries(porConcepto).sort((a, b) => b[1] - a[1]),
    [],
    ["Por chofer", "Viajes finalizados", "Km", "Viajes anulados"],
    ...Object.entries(porChofer).sort((a, b) => a[0].localeCompare(b[0])).map(([n, d]) => [n, d.fin, d.km, d.anul]),
  ];

  const hojaViajes = [["Nro", "Chofer", "Vehículo", "Origen", "Destino", "Salida", "Llegada", "Odómetro inicial", "Odómetro final", "Km", "Estado", "Cargas", "Observaciones", "Motivo de anulación"]];
  vMes.forEach((v) => {
    const cargas = cargamentos.filter((c) => c.id_viaje === v.id_viaje)
      .map((c) => `${carga(c.id_carga)?.nombre_carga || ""} ${c.cantidad_inicial}${c.cantidad_destino != null ? "→" + c.cantidad_destino : ""} ${unidad(c.id_carga)}`.trim()).join("; ");
    hojaViajes.push([
      v.numero_viaje ?? "", chofer(v.id_chofer), vehiculo(v.id_vehiculo), lugar(v.id_origen), lugar(v.id_destino),
      fmt(v.fecha_hora_salida), fmt(v.fecha_hora_llegada), v.odometro_inicial ?? "", v.odometro_final ?? "",
      v.odometro_final != null ? kmDe(v) : "", estado[v.id_estado] || v.id_estado, cargas, v.observaciones || "", v.motivo_anulacion || "",
    ]);
  });

  const hojaComb = [["Fecha", "Chofer", "Vehículo", "Viaje", "Litros", "Comprobante"]];
  cMes.forEach((c) => hojaComb.push([fmt(c.fecha), chofer(c.usuario_registro_id), vehiculo(c.id_vehiculo), numeroDe(c.id_viaje), num(c.litros), c.comprobante ? "Sí" : "No"]));

  const hojaPeajes = [["Fecha", "Chofer", "Viaje", "Monto ($)", "Comprobante"]];
  pMes.forEach((p) => hojaPeajes.push([fmt(p.fecha), chofer(p.usuario_registro_id), numeroDe(p.id_viaje), num(p.monto), p.comprobante ? "Sí" : "No"]));

  const hojaCaja = [["Fecha", "Chofer", "Concepto", "Tipo", "Monto ($)", "Viaje", "Observaciones", "Comprobante"]];
  mMes.forEach((m) => hojaCaja.push([
    fmt(m.fecha), chofer(m.id_chofer), categoria(m.id_categoria)?.nombre_categoria || m.id_categoria, esAjuste(m) ? "Ajuste" : esIngreso(m) ? "Ingreso" : "Egreso",
    num(m.monto), numeroDe(m.id_viaje), (m.observaciones || "").replace(/\n/g, " "), m.comprobante ? "Sí" : "No",
  ]));

  return { Resumen: resumen, Viajes: hojaViajes, Combustible: hojaComb, Peajes: hojaPeajes, "Caja chica": hojaCaja, _idsMes: idsMes };
}

export function descargarExcelMes(periodo, datos) {
  const { _idsMes, ...hojas } = armarHojasMes({ periodo, ...datos });
  const libro = XLSX.utils.book_new();
  for (const [nombre, filas] of Object.entries(hojas)) {
    const hoja = XLSX.utils.aoa_to_sheet(filas);
    hoja["!cols"] = (filas.find((f) => f.length > 2) || filas[0] || []).map((_, i) => ({ wch: Math.min(60, Math.max(10, ...filas.map((f) => String(f[i] ?? "").length)) + 2) }));
    XLSX.utils.book_append_sheet(libro, hoja, nombre);
  }
  XLSX.writeFile(libro, `mareuba_${periodo}.xlsx`);
}
