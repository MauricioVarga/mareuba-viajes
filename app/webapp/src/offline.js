import { get, set, del } from "idb-keyval";

/* -----------------------------------------------------------------------
   Todo lo que necesita la app para funcionar SIN conexión vive acá:
   - una "caché" con la última foto conocida de los datos (catálogos,
     viajes, cargamentos), para poder mostrar algo aunque no haya red.
   - una "cola" de acciones que el chofer hizo sin conexión y todavía no
     llegaron a Supabase.
   - fotos de comprobantes pendientes de subir (guardadas como Blob:
     IndexedDB los soporta de forma nativa, sin convertir a texto).
   Se guarda con IndexedDB (a través de idb-keyval), que a diferencia de
   la memoria de React sobrevive a que se cierre la app o el navegador.
----------------------------------------------------------------------- */

const CACHE_PREFIX = "mareuba:cache:";
const QUEUE_KEY = "mareuba:cola-pendientes";
const BLOB_PREFIX = "mareuba:foto-pendiente:";

export async function guardarCache(clave, valor) {
  await set(CACHE_PREFIX + clave, valor);
}

export async function leerCache(clave) {
  const v = await get(CACHE_PREFIX + clave);
  return v ?? null;
}

export async function leerCola() {
  const v = await get(QUEUE_KEY);
  return v ?? [];
}

export async function agregarACola(accion) {
  const cola = await leerCola();
  const nueva = [...cola, { ...accion, id: accion.id || crypto.randomUUID(), creado_en: new Date().toISOString() }];
  await set(QUEUE_KEY, nueva);
  return nueva;
}

export async function quitarDeCola(idAccion) {
  const cola = await leerCola();
  const nueva = cola.filter((a) => a.id !== idAccion);
  await set(QUEUE_KEY, nueva);
  return nueva;
}

export function estaOnline() {
  return typeof navigator === "undefined" ? true : navigator.onLine;
}

// Fotos de comprobantes que todavía no se subieron a Supabase Storage.
// Se guardan como Blob directo — IndexedDB los soporta nativamente, no
// hace falta pasarlos a base64 ni nada raro.
export async function guardarFotoPendiente(path, blob) {
  await set(BLOB_PREFIX + path, blob);
}

export async function leerFotoPendiente(path) {
  const v = await get(BLOB_PREFIX + path);
  return v ?? null;
}

export async function borrarFotoPendiente(path) {
  await del(BLOB_PREFIX + path);
}

// Marca en la cola que una acción falló por un error "real" (no de red),
// con el mensaje para mostrarle a la persona. No se borra: queda ahí hasta
// que se reintente con éxito o alguien decida descartarla.
export async function marcarErrorEnCola(idAccion, { mensaje, detalle }) {
  const cola = await leerCola();
  const nueva = cola.map((a) =>
    a.id === idAccion
      ? { ...a, error: mensaje, detalle: detalle || "", intentos: (a.intentos || 0) + 1, ultimo_intento: new Date().toISOString() }
      : a
  );
  await set(QUEUE_KEY, nueva);
}

export async function limpiarErrorEnCola(idAccion) {
  const cola = await leerCola();
  if (!cola.some((a) => a.id === idAccion && a.error)) return;
  await set(QUEUE_KEY, cola.map((a) => (a.id === idAccion ? { ...a, error: null, detalle: "" } : a)));
}

// Reescribe las acciones pendientes con una función (devuelve la acción nueva).
export async function reescribirCola(fn) {
  const cola = await leerCola();
  await set(QUEUE_KEY, cola.map(fn));
}

export async function quitarVariasDeCola(ids) {
  const set_ = new Set(ids);
  const cola = await leerCola();
  const nueva = cola.filter((a) => !set_.has(a.id));
  await set(QUEUE_KEY, nueva);
  return nueva;
}

// Heurística para distinguir "no hay internet" de un error real (por
// ejemplo, una validación que rechaza la base).
//  - fetch() tira TypeError con mensaje "Failed to fetch" (Chrome),
//    "NetworkError…" (Firefox) o "Load failed" (Safari/iPhone).
//  - Un pedido cortado por tiempo (ver supabaseClient.js) llega como
//    AbortError.
// OJO: antes cualquier TypeError se consideraba "sin red", y eso podía
// esconder un error de programación (la acción se guardaba en silencio
// en vez de mostrarse). Ahora solo cuentan los mensajes de red conocidos.
export function esErrorDeRed(error) {
  if (!error) return false;
  if (error.name === "AbortError") return true;
  const msg = (error.message || "").toLowerCase();
  return (
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("network request failed") ||
    msg.includes("load failed") ||
    msg.includes("aborterror") ||
    msg.includes("the operation was aborted") ||
    msg.includes("signal is aborted") ||
    msg.includes("timeout")
  );
}
