/* -----------------------------------------------------------------------
   Cálculo del semáforo de mantenimiento. Funciones puras (sin base ni
   pantalla), para poder probarlas solas.
   Un plan dice "esta tarea se repite cada X km" y "se hizo por última vez
   a los Y km". El próximo service toca a los X + Y km. Se compara con el
   odómetro actual del vehículo (el mayor registrado en sus viajes).
----------------------------------------------------------------------- */
export const AVISO_MIN_KM = 500;   // se avisa "próximo" cuando faltan menos de esto...
export const AVISO_PORCENTAJE = 0.1; // ...o el 10% del intervalo, lo que sea mayor

// Odómetro más alto registrado para un vehículo (ignora viajes anulados)
export function kmActualVehiculo(idVehiculo, viajes) {
  let max = null;
  for (const v of viajes || []) {
    if (v.id_vehiculo !== idVehiculo || v.id_estado === "EST_ANULADO") continue;
    const o = v.odometro_final ?? v.odometro_inicial;
    if (o != null && (max == null || o > max)) max = o;
  }
  return max;
}

export function estadoMantenimiento(plan, kmActual) {
  const proximoKm = Number(plan.ultimo_km) + Number(plan.cada_km);
  if (kmActual == null) return { estado: "SIN_DATOS", proximoKm, restante: null };
  const restante = proximoKm - kmActual;
  const margen = Math.max(AVISO_MIN_KM, Number(plan.cada_km) * AVISO_PORCENTAJE);
  const estado = restante < 0 ? "VENCIDO" : restante <= margen ? "PROXIMO" : "OK";
  return { estado, proximoKm, restante };
}
