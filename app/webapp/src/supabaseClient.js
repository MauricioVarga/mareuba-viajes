import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  // eslint-disable-next-line no-console
  console.error(
    "Faltan VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY. Copiá .env.example a .env y completá los valores."
  );
}

/* -----------------------------------------------------------------------
   Tiempo máximo por pedido. Sin esto, con señal muy mala ("1 barra") un
   pedido puede quedar colgado minutos y el botón se queda en "Guardando…".
   Si se cumple el tiempo, el pedido se corta con un AbortError, que la
   app trata igual que "no hay señal": la acción se guarda en el celular
   y se reintenta sola más tarde.
   Las fotos (Storage) son más pesadas, por eso tienen más margen.
----------------------------------------------------------------------- */
const TIMEOUT_MS = 20000;
const TIMEOUT_FOTOS_MS = 90000;

function fetchConTimeout(input, init = {}) {
  const url = typeof input === "string" ? input : input?.url || "";
  const limite = url.includes("/storage/v1/") ? TIMEOUT_FOTOS_MS : TIMEOUT_MS;
  const controlador = new AbortController();
  const timer = setTimeout(() => controlador.abort(), limite);
  // Si quien llama ya traía su propia señal de cancelación, la respetamos.
  if (init.signal) {
    if (init.signal.aborted) controlador.abort();
    else init.signal.addEventListener("abort", () => controlador.abort(), { once: true });
  }
  return fetch(input, { ...init, signal: controlador.signal }).finally(() => clearTimeout(timer));
}

// db.schema: "mareuba" porque todas las tablas viven en ese schema
// (no en "public"). Recordá haber agregado "mareuba" en Supabase ->
// Project Settings -> Data API -> Exposed schemas.
export const supabase = createClient(supabaseUrl, supabaseKey, {
  db: { schema: "mareuba" },
  global: { fetch: fetchConTimeout },
});
