import { supabase } from "./supabaseClient";
import { comprimirImagen } from "./imagen";
import { guardarCache, leerCache, agregarACola, leerCola, reescribirCola, quitarDeCola, quitarVariasDeCola, marcarErrorEnCola, estaOnline, esErrorDeRed, guardarFotoPendiente, leerFotoPendiente, borrarFotoPendiente } from "./offline";

/* -----------------------------------------------------------------------
   CÓMO FUNCIONA EL MODO OFFLINE
   ---------------------------------------------------------------------
   Cada acción de escritura del chofer (iniciar viaje, finalizar viaje,
   crear un lugar) sigue el mismo patrón:

   1. Se generan en el propio celular los IDs (UUID) que va a tener el
      registro nuevo — no se le piden a Supabase. Esto es clave: permite
      que el viaje "exista" del lado del chofer aunque el INSERT real
      todavía no haya viajado a la base.
   2. Si hay conexión, se intenta mandar a Supabase de una. Si funciona,
      listo.
   3. Si NO hay conexión (o el intento falla por un error de red), la
      acción se guarda en una cola local y se aplica "en optimista"
      sobre los datos en caché, para que la pantalla del chofer se
      actualice como si ya hubiera funcionado.
   4. Cuando vuelve la señal, se recorre la cola y se reintenta cada
      acción contra Supabase, en el mismo orden en que se crearon.

   Nota importante: NO filtramos manualmente "dónde id_chofer = usuario
   actual" en las lecturas — eso lo hace RLS en el backend. El frontend
   confía en la base, no reimplementa la regla de seguridad.
----------------------------------------------------------------------- */

const uid = () => crypto.randomUUID();

/* -----------------------------------------------------------------------
   REINTENTOS SEGUROS
   Cada registro nuevo trae su ID generado en el celular. Si un envío se
   corta a la mitad (llegó el viaje pero no sus cargas, por ejemplo), el
   reintento vuelve a mandar todo: lo que ya estaba guardado responde
   "clave duplicada" (código 23505). Eso NO es un error: significa "esto
   ya está hecho". Por eso lo tratamos como éxito y seguimos con lo que
   falte. Así un reintento nunca se traba contra sí mismo.
----------------------------------------------------------------------- */
function yaExistia(error) {
  return error?.code === "23505";
}
function fallarSiError(error) {
  if (error && !yaExistia(error)) throw error;
}

// Supabase devuelve como máximo 1000 filas por consulta, sin avisar. Para
// no perder registros viejos en silencio, se pide de a páginas hasta
// traer todo. `armarConsulta(desde, hasta)` tiene que devolver la consulta
// con .range(desde, hasta) aplicado y un orden estable.
const TAMANO_PAGINA = 1000;
async function traerTodo(armarConsulta) {
  const filas = [];
  for (let desde = 0; ; desde += TAMANO_PAGINA) {
    const { data, error } = await armarConsulta(desde, desde + TAMANO_PAGINA - 1);
    if (error) throw error;
    filas.push(...data);
    if (data.length < TAMANO_PAGINA) break;
  }
  return filas;
}

async function usuarioIdActual() {
  // getSession() lee la sesión guardada en el dispositivo, sin red.
  // (auth.getUser() sí golpea la red para revalidar el token, y eso
  // rompería todo el modo offline si lo usáramos acá.)
  const { data } = await supabase.auth.getSession();
  return data.session?.user?.id ?? null;
}

/* ------------------------------- LECTURAS ------------------------------ */

export async function getUsuarioActual() {
  const userId = await usuarioIdActual();
  if (!userId) return null;

  if (!estaOnline()) {
    const cache = await leerCache("usuario_actual");
    if (cache) return cache;
  }
  try {
    const { data, error } = await supabase.from("usuarios").select("*").eq("id_usuario", userId).single();
    if (error) throw error;
    await guardarCache("usuario_actual", data);
    return data;
  } catch (e) {
    if (esErrorDeRed(e)) {
      const cache = await leerCache("usuario_actual");
      if (cache) return cache;
    }
    throw e;
  }
}

export async function getCatalogos() {
  if (!estaOnline()) {
    const cache = await leerCache("catalogos");
    if (cache) return cache;
    throw new Error("Sin conexión y todavía no hay datos guardados en este dispositivo. Conectate una vez para descargarlos.");
  }
  try {
    const [vehiculos, cargas, lugares, tiposVehiculo, tiposCarga, unidades, metodosMedicion, tiposLugar, categoriasCaja] = await Promise.all([
      supabase.from("vehiculos").select("*").order("nombre_vehiculo"),
      supabase.from("cargas").select("*").order("nombre_carga"),
      supabase.from("lugares").select("*").order("nombre_lugar"),
      supabase.from("tipos_vehiculo").select("*"),
      supabase.from("tipos_carga").select("*"),
      supabase.from("unidades").select("*"),
      supabase.from("metodos_medicion").select("*"),
      supabase.from("tipos_lugar").select("*"),
      supabase.from("categorias_movimiento_caja").select("*"),
    ]);
    for (const r of [vehiculos, cargas, lugares, tiposVehiculo, tiposCarga, unidades, metodosMedicion, tiposLugar, categoriasCaja]) {
      if (r.error) throw r.error;
    }
    const resultado = {
      vehiculos: vehiculos.data,
      cargas: cargas.data,
      lugares: lugares.data,
      tiposVehiculo: tiposVehiculo.data,
      tiposCarga: tiposCarga.data,
      unidades: unidades.data,
      metodosMedicion: metodosMedicion.data,
      tiposLugar: tiposLugar.data,
      categoriasCaja: categoriasCaja.data,
    };
    await guardarCache("catalogos", resultado);
    return resultado;
  } catch (e) {
    if (esErrorDeRed(e)) {
      const cache = await leerCache("catalogos");
      if (cache) return cache;
    }
    throw e;
  }
}

export async function getUsuarios() {
  return traerTodo((d, h) => supabase.from("usuarios").select("*").order("nombre").order("id_usuario").range(d, h));
}

export async function getViajes() {
  if (!estaOnline()) {
    const cache = await leerCache("viajes");
    if (cache) return cache;
    return [];
  }
  try {
    const data = await traerTodo((d, h) =>
      supabase.from("viajes").select("*").order("fecha_hora_salida", { ascending: false }).order("id_viaje").range(d, h)
    );
    await guardarCache("viajes", data);
    return data;
  } catch (e) {
    if (esErrorDeRed(e)) {
      const cache = await leerCache("viajes");
      if (cache) return cache;
    }
    throw e;
  }
}

export async function getCargamentos() {
  if (!estaOnline()) {
    const cache = await leerCache("cargamentos");
    if (cache) return cache;
    return [];
  }
  try {
    const data = await traerTodo((d, h) => supabase.from("cargamento_viaje").select("*").order("id_cargamento").range(d, h));
    await guardarCache("cargamentos", data);
    return data;
  } catch (e) {
    if (esErrorDeRed(e)) {
      const cache = await leerCache("cargamentos");
      if (cache) return cache;
    }
    throw e;
  }
}

export async function getPeajes() {
  return traerTodo((d, h) => supabase.from("peajes").select("*").order("id_peaje").range(d, h));
}

export async function getCombustible() {
  return traerTodo((d, h) => supabase.from("combustible").select("*").order("id_combustible").range(d, h));
}

/* ------------------------- FOTOS DE COMPROBANTES ------------------------
   Mismo patrón que el resto de la app offline: se decide un nombre de
   archivo en el propio celular (no hace falta esperar a Supabase para
   eso), y si no hay señal, la foto se guarda local y se encola para
   subirse sola después. El campo `comprobante` de combustible/peajes/
   caja chica pasa a guardar esta ruta, no texto libre.
------------------------------------------------------------------------- */

async function subirComprobanteAlStorage(path, archivo) {
  const { error } = await supabase.storage.from("comprobantes").upload(path, archivo, { contentType: archivo.type, upsert: true });
  if (error) throw error;
}

// Llamar ANTES de crear el gasto/combustible/peaje: devuelve la ruta
// (string) que hay que guardar en el campo `comprobante` de ese
// registro. Si no hay señal, la foto queda guardada en el celular y
// una acción en la cola se encarga de subirla cuando vuelva.
export async function adjuntarComprobante(archivoOriginal) {
  const archivo = await comprimirImagen(archivoOriginal); // ver imagen.js
  const chofer = await usuarioIdActual();
  const ext = (archivo.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const path = `${chofer}/${uid()}.${ext}`;

  if (estaOnline()) {
    try {
      await subirComprobanteAlStorage(path, archivo);
      return { path, pendienteDeSync: false };
    } catch (e) {
      if (!esErrorDeRed(e)) throw e;
    }
  }
  await guardarFotoPendiente(path, archivo);
  await agregarACola({ tipo: "SUBIR_COMPROBANTE", payload: { path } });
  return { path, pendienteDeSync: true };
}

async function ejecutarSubirComprobantePendiente({ path }) {
  const foto = await leerFotoPendiente(path);
  if (!foto) return; // ya se subió en un intento anterior
  await subirComprobanteAlStorage(path, foto);
  await borrarFotoPendiente(path);
}

// Para verla (admin): un link temporal, no público — coherente con que
// el bucket es privado y protegido por las mismas reglas de siempre.
export async function getUrlComprobante(path) {
  if (!path) return null;
  const { data, error } = await supabase.storage.from("comprobantes").createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}

export async function getKpiChoferMensual() {
  const { data, error } = await supabase.from("vw_kpi_chofer_mensual").select("*");
  if (error) throw error;
  return data;
}

/* ------------------------- ÚLTIMO ODÓMETRO DE UN VEHÍCULO --------------
   Sirve para precargar el odómetro inicial y avisar si lo tipeado no
   tiene sentido (menor al último, o un salto enorme). Un chofer solo ve
   sus propios viajes, así que lo ideal es preguntarle a la base por el
   mayor valor entre TODOS los choferes (función fn_ultimo_odometro_vehiculo,
   ver mareuba_etapa2.sql). Si esa función todavía no existe, o no hay
   señal, se usa lo mejor que haya: la copia guardada o, en último caso,
   los viajes propios. Nunca bloquea nada.
------------------------------------------------------------------------- */
function odometroLocal(id_vehiculo, viajes) {
  let max = null;
  for (const v of viajes || []) {
    if (v.id_vehiculo !== id_vehiculo || v.id_estado === "EST_ANULADO") continue;
    const o = v.odometro_final ?? v.odometro_inicial;
    if (o != null && (max == null || o > max)) max = o;
  }
  return max;
}

export async function getUltimoOdometro(id_vehiculo, viajesLocales = []) {
  const local = odometroLocal(id_vehiculo, viajesLocales);
  const cache = (await leerCache("odometros")) || {};
  if (estaOnline()) {
    try {
      const { data, error } = await supabase.rpc("fn_ultimo_odometro_vehiculo", { p_id_vehiculo: id_vehiculo });
      if (!error && data != null) {
        cache[id_vehiculo] = Number(data);
        await guardarCache("odometros", cache);
      }
    } catch { /* sin señal o función inexistente: se sigue con lo que haya */ }
  }
  const candidatos = [cache[id_vehiculo], local].filter((x) => x != null).map(Number);
  return candidatos.length ? Math.max(...candidatos) : null;
}

/* ------------------------- ESCRITURAS (con cola offline) --------------- */

// --- crear lugar ---------------------------------------------------------

// Dos lugares activos no pueden llamarse igual (ignorando mayúsculas, tildes
// y signos): lo exige la base con el índice ux_lugares_nombre_activo.
function esConflictoDeNombreLugar(error) {
  return error?.code === "23505" && /ux_lugares_nombre_activo/.test(`${error.message || ""} ${error.details || ""}`);
}

// Devuelve el id del lugar que quedó "en pie": el propio, o el que ya existía
// si alguien (otro chofer, por ejemplo) ya había cargado uno con ese nombre.
async function ejecutarCrearLugar({ id_lugar, nombre_lugar, id_tipo_lugar, ubicacion }) {
  const { error } = await supabase.from("lugares").insert({ id_lugar, nombre_lugar, id_tipo_lugar, ubicacion });
  if (esConflictoDeNombreLugar(error)) {
    const { data, error: errBusqueda } = await supabase.rpc("fn_lugar_por_nombre", { p_nombre: nombre_lugar });
    if (errBusqueda) throw errBusqueda;
    if (!data) throw error;
    return data;
  }
  fallarSiError(error);
  return id_lugar;
}

// El lugar que este celular había creado resultó ser uno que ya existía:
// los viajes pendientes y lo guardado en el celular pasan a usar el existente.
async function reemplazarLugarLocal(idTemporal, idReal) {
  const cambiar = (id) => (id === idTemporal ? idReal : id);
  await reescribirCola((a) => {
    const p = a.payload;
    if (!p) return a;
    if (a.tipo === "INICIAR_VIAJE") return { ...a, payload: { ...p, id_origen: cambiar(p.id_origen), id_destino: cambiar(p.id_destino) } };
    if (a.tipo === "FINALIZAR_VIAJE") return { ...a, payload: { ...p, id_destino: cambiar(p.id_destino) } };
    return a;
  });
  const catalogos = await leerCache("catalogos");
  if (catalogos) await guardarCache("catalogos", { ...catalogos, lugares: catalogos.lugares.filter((l) => l.id_lugar !== idTemporal) });
  const viajes = await leerCache("viajes");
  if (viajes) await guardarCache("viajes", viajes.map((v) => ({ ...v, id_origen: cambiar(v.id_origen), id_destino: cambiar(v.id_destino) })));
}

export async function crearLugar({ nombre_lugar, id_tipo_lugar = null, ubicacion = "" }) {
  const payload = { id_lugar: uid(), nombre_lugar, id_tipo_lugar, ubicacion };

  if (estaOnline()) {
    try {
      const idFinal = await ejecutarCrearLugar(payload);
      return { id_lugar: idFinal, yaExistia: idFinal !== payload.id_lugar };
    } catch (e) {
      if (!esErrorDeRed(e)) throw e;
    }
  }
  await agregarACola({ tipo: "CREAR_LUGAR", payload });
  await aplicarLugarEnCache(payload);
  return { id_lugar: payload.id_lugar, pendienteDeSync: true };
}

async function aplicarLugarEnCache(payload) {
  const catalogos = await leerCache("catalogos");
  if (!catalogos) return;
  const nuevo = { id_lugar: payload.id_lugar, nombre_lugar: payload.nombre_lugar, id_tipo_lugar: payload.id_tipo_lugar, ubicacion: payload.ubicacion, activo: true };
  await guardarCache("catalogos", { ...catalogos, lugares: [...catalogos.lugares, nuevo] });
}

// --- iniciar viaje ---------------------------------------------------------

async function ejecutarIniciarViaje({ id_viaje, id_chofer, id_vehiculo, id_origen, id_destino, odometro_inicial, fecha_hora_salida, cargas, observaciones }) {
  const { error: errViaje } = await supabase
    .from("viajes")
    .insert({ id_viaje, id_chofer, id_vehiculo, id_origen, id_destino, odometro_inicial, fecha_hora_salida, observaciones });
  fallarSiError(errViaje);

  // Una por una: si en un intento anterior alguna ya llegó, se la saltea
  // y se completan solo las que faltan.
  for (const c of cargas) {
    const { error } = await supabase
      .from("cargamento_viaje")
      .insert({ id_cargamento: c.id_cargamento, id_viaje, id_carga: c.id_carga, cantidad_inicial: c.cantidad_inicial });
    fallarSiError(error);
  }
}

export async function iniciarViaje({ id_vehiculo, id_origen, id_destino, odometro_inicial, cargas, observaciones = "" }) {
  const id_chofer = await usuarioIdActual();
  const payload = {
    id_viaje: uid(),
    id_chofer,
    id_vehiculo,
    id_origen,
    id_destino,
    odometro_inicial,
    fecha_hora_salida: new Date().toISOString(),
    observaciones,
    cargas: cargas.map((c) => ({ id_cargamento: uid(), id_carga: c.id_carga, cantidad_inicial: c.cantidad_inicial })),
  };

  if (estaOnline()) {
    try {
      await ejecutarIniciarViaje(payload);
      return { id_viaje: payload.id_viaje };
    } catch (e) {
      if (!esErrorDeRed(e)) throw e;
    }
  }
  await agregarACola({ tipo: "INICIAR_VIAJE", payload });
  await aplicarViajeEnCache(payload);
  return { id_viaje: payload.id_viaje, pendienteDeSync: true };
}

async function aplicarViajeEnCache({ id_viaje, id_chofer, id_vehiculo, id_origen, id_destino, odometro_inicial, fecha_hora_salida, cargas, observaciones }) {
  const viajes = (await leerCache("viajes")) || [];
  const nuevoViaje = {
    id_viaje, numero_viaje: null, id_chofer, id_vehiculo, id_origen, id_destino,
    fecha_hora_salida, fecha_hora_llegada: null, odometro_inicial, odometro_final: null,
    id_estado: "EST_CURSO", observaciones,
  };
  await guardarCache("viajes", [nuevoViaje, ...viajes]);

  const cargamentos = (await leerCache("cargamentos")) || [];
  const nuevosCargamentos = cargas.map((c) => ({
    id_cargamento: c.id_cargamento, id_viaje, id_carga: c.id_carga, cantidad_inicial: c.cantidad_inicial, cantidad_destino: null,
  }));
  await guardarCache("cargamentos", [...cargamentos, ...nuevosCargamentos]);
}

// --- finalizar viaje ---------------------------------------------------------

async function ejecutarFinalizarViaje({ id_viaje, id_destino, odometro_final, cantidadesPorCargamento, litrosCombustible, montoPeaje, id_vehiculo, usuario_cierre_id, id_combustible, id_peaje, observaciones, comprobanteCombustible, comprobantePeaje, fecha_hora_llegada }) {
  // La hora de llegada se fija cuando el chofer toca "Finalizar", no
  // cuando la acción logra viajar a la base (si estaba sin señal, puede
  // pasar mucho tiempo). Las acciones viejas de la cola no la traen:
  // para esas se usa la hora actual, como antes.
  const llegada = fecha_hora_llegada || new Date().toISOString();

  // ORDEN A PROPÓSITO: primero los gastos (combustible/peaje) y recién al
  // final se cierra el viaje. Si algo falla en el medio, el viaje sigue
  // "En curso" y el chofer puede reintentar sin que quede nada a medias.
  if (litrosCombustible && Number(litrosCombustible) > 0) {
    const { error } = await supabase
      .from("combustible")
      .insert({ id_combustible, id_vehiculo, id_viaje, litros: Number(litrosCombustible), fecha: llegada, usuario_registro_id: usuario_cierre_id, comprobante: comprobanteCombustible || null });
    fallarSiError(error);
  }
  if (montoPeaje && Number(montoPeaje) > 0) {
    const { error } = await supabase
      .from("peajes")
      .insert({ id_peaje, id_viaje, monto: Number(montoPeaje), fecha: llegada, usuario_registro_id: usuario_cierre_id, comprobante: comprobantePeaje || null });
    fallarSiError(error);
  }

  for (const [id_cargamento, cantidad_destino] of Object.entries(cantidadesPorCargamento)) {
    const { error } = await supabase.from("cargamento_viaje").update({ cantidad_destino: Number(cantidad_destino) }).eq("id_cargamento", id_cargamento);
    if (error) throw error;
  }

  // Si el viaje ya estaba cerrado por un intento anterior, esta
  // actualización no encuentra filas y simplemente no hace nada.
  const { error: errViaje } = await supabase
    .from("viajes")
    .update({
      id_destino,
      odometro_final: Number(odometro_final),
      fecha_hora_llegada: llegada,
      id_estado: "EST_FIN",
      usuario_cierre_id,
      observaciones,
    })
    .eq("id_viaje", id_viaje);
  if (errViaje) throw errViaje;
}

export async function finalizarViaje({ id_viaje, id_destino, odometro_final, cantidadesPorCargamento, litrosCombustible, montoPeaje, id_vehiculo, observaciones = "", comprobanteCombustible = null, comprobantePeaje = null }) {
  const usuario_cierre_id = await usuarioIdActual();
  const payload = {
    id_viaje, id_destino, odometro_final, cantidadesPorCargamento, litrosCombustible, montoPeaje, id_vehiculo, observaciones,
    usuario_cierre_id, id_combustible: uid(), id_peaje: uid(), comprobanteCombustible, comprobantePeaje,
    fecha_hora_llegada: new Date().toISOString(),
  };

  if (estaOnline()) {
    try {
      await ejecutarFinalizarViaje(payload);
      return {};
    } catch (e) {
      if (!esErrorDeRed(e)) throw e;
    }
  }
  await agregarACola({ tipo: "FINALIZAR_VIAJE", payload });
  await aplicarFinalizacionEnCache(payload);
  return { pendienteDeSync: true };
}

async function aplicarFinalizacionEnCache({ id_viaje, id_destino, odometro_final, cantidadesPorCargamento, usuario_cierre_id, observaciones, fecha_hora_llegada }) {
  const viajes = (await leerCache("viajes")) || [];
  const nuevos = viajes.map((v) =>
    v.id_viaje === id_viaje
      ? { ...v, id_destino, odometro_final: Number(odometro_final), fecha_hora_llegada, id_estado: "EST_FIN", usuario_cierre_id, observaciones }
      : v
  );
  await guardarCache("viajes", nuevos);

  const cargamentos = (await leerCache("cargamentos")) || [];
  const nuevosCargamentos = cargamentos.map((c) =>
    c.id_viaje === id_viaje && cantidadesPorCargamento[c.id_cargamento] != null
      ? { ...c, cantidad_destino: Number(cantidadesPorCargamento[c.id_cargamento]) }
      : c
  );
  await guardarCache("cargamentos", nuevosCargamentos);
}

// --- anular viaje ---------------------------------------------------------
// El chofer anula sus propios viajes (En Curso o Finalizados); el admin
// puede anular cualquiera. Nunca se borra la fila: solo cambia de
// estado, con motivo obligatorio, y queda afuera de los totales de
// km/carga (ver vw_kpi_chofer_mensual en la base).

async function ejecutarAnularViaje({ id_viaje, motivo_anulacion, anulado_por, anulado_en }) {
  const { error } = await supabase
    .from("viajes")
    .update({ id_estado: "EST_ANULADO", motivo_anulacion, anulado_por, anulado_en: anulado_en || new Date().toISOString() })
    .eq("id_viaje", id_viaje);
  if (error) throw error;
}

export async function anularViaje({ id_viaje, motivo_anulacion }) {
  const anulado_por = await usuarioIdActual();
  const payload = { id_viaje, motivo_anulacion, anulado_por, anulado_en: new Date().toISOString() };

  if (estaOnline()) {
    try {
      await ejecutarAnularViaje(payload);
      return {};
    } catch (e) {
      if (!esErrorDeRed(e)) throw e;
    }
  }
  await agregarACola({ tipo: "ANULAR_VIAJE", payload });
  await aplicarAnulacionEnCache(payload);
  return { pendienteDeSync: true };
}

async function aplicarAnulacionEnCache({ id_viaje, motivo_anulacion, anulado_por, anulado_en }) {
  const viajes = (await leerCache("viajes")) || [];
  const nuevos = viajes.map((v) =>
    v.id_viaje === id_viaje
      ? { ...v, id_estado: "EST_ANULADO", motivo_anulacion, anulado_por, anulado_en }
      : v
  );
  await guardarCache("viajes", nuevos);
}

/* ------------------------- ESCRITURAS de administración -----------------
   Estas asumen que el administrativo trabaja con conexión (oficina), así
   que no pasan por la cola offline — si falla la red, se les avisa y
   listo, no queda un cambio "fantasma" en un panel que nadie chequea
   seguido.
--------------------------------------------------------------------------- */

export async function corregirViaje({ id_viaje, id_destino, odometro_final, observaciones }) {
  const userId = await usuarioIdActual();
  const { error } = await supabase
    .from("viajes")
    .update({ id_destino, odometro_final: Number(odometro_final), actualizado_por: userId, observaciones })
    .eq("id_viaje", id_viaje);
  if (error) throw error;
}

// El administrativo cierra un viaje que el chofer dejó abierto. Pide el
// odómetro final y la cantidad recibida de cada carga (la base no deja
// finalizar un viaje con cargas sin cantidad en destino) y deja anotado
// quién lo cerró y por qué. Solo cierra viajes que sigan "En curso".
export async function cerrarViajeAdmin({ id_viaje, odometro_final, cantidadesPorCargamento, motivo, observacionesPrevias = "" }) {
  const userId = await usuarioIdActual();
  for (const [id_cargamento, cantidad] of Object.entries(cantidadesPorCargamento)) {
    const { error } = await supabase.from("cargamento_viaje").update({ cantidad_destino: Number(cantidad) }).eq("id_cargamento", id_cargamento);
    if (error) throw error;
  }
  const nota = `[Cerrado por administración: ${motivo.trim()}]`;
  const { data, error } = await supabase
    .from("viajes")
    .update({
      id_estado: "EST_FIN",
      odometro_final: Number(odometro_final),
      fecha_hora_llegada: new Date().toISOString(),
      usuario_cierre_id: userId,
      actualizado_por: userId,
      observaciones: observacionesPrevias ? `${nota} ${observacionesPrevias}` : nota,
    })
    .eq("id_viaje", id_viaje)
    .eq("id_estado", "EST_CURSO")
    .select("id_viaje");
  if (error) throw error;
  if (!data || data.length === 0) throw new Error("Este viaje ya no está en curso (puede que el chofer lo haya finalizado o anulado). Actualizá la pantalla.");
}

/* ----------------------- Cierre mensual y mantenimiento ------------------- */

export async function getCierres() {
  const { data, error } = await supabase.from("cierres_mensuales").select("*").order("periodo", { ascending: false }).order("cerrado_en", { ascending: false });
  if (error) throw error;
  return data;
}

export async function cerrarMes(periodo, nota = "") {
  const { error } = await supabase.rpc("fn_cerrar_mes", { p_periodo: periodo, p_nota: nota || null });
  if (error) throw error;
}

export async function reabrirMes(periodo, motivo) {
  const { error } = await supabase.rpc("fn_reabrir_mes", { p_periodo: periodo, p_motivo: motivo });
  if (error) throw error;
}

export async function getPlanesMantenimiento() {
  const { data, error } = await supabase.from("planes_mantenimiento").select("*").order("creado_en");
  if (error) throw error;
  return data;
}

export async function crearPlanMantenimiento({ id_vehiculo, tarea, cada_km, ultimo_km }) {
  const userId = await usuarioIdActual();
  const { error } = await supabase.from("planes_mantenimiento").insert({ id_vehiculo, tarea: tarea.trim(), cada_km: Number(cada_km), ultimo_km: Number(ultimo_km), creado_por: userId });
  if (error) throw error;
}

export async function actualizarPlanMantenimiento(id_plan, valores) {
  const { error } = await supabase.from("planes_mantenimiento").update(valores).eq("id_plan", id_plan);
  if (error) throw error;
}

export async function registrarMantenimiento(id_plan, km, observaciones = "") {
  const { error } = await supabase.rpc("fn_registrar_mantenimiento", { p_id_plan: id_plan, p_km: Number(km), p_obs: observaciones || null });
  if (error) throw error;
}

/* ----------------- Revisión de alertas y corrección de cantidades ---------- */

export async function getRevisionesAlertas() {
  const { data, error } = await supabase.from("revisiones_alertas").select("*").is("deshecho_en", null).order("revisado_en", { ascending: false });
  if (error) throw error;
  return data;
}

export async function revisarAlerta({ clave, tipo, titulo, nota }) {
  const { error } = await supabase.rpc("fn_revisar_alerta", { p_clave: clave, p_tipo: tipo, p_titulo: titulo, p_nota: nota });
  if (error) throw error;
}

export async function deshacerRevisionAlerta(clave) {
  const { error } = await supabase.rpc("fn_deshacer_revision", { p_clave: clave });
  if (error) throw error;
}

// campo: "INICIAL" (cantidad cargada en origen) o "DESTINO" (cantidad recibida). Siempre con motivo.
export async function corregirCantidad({ id_cargamento, campo, valor, motivo }) {
  const { error } = await supabase.rpc("fn_corregir_cantidad", { p_id_cargamento: id_cargamento, p_campo: campo, p_valor: Number(valor), p_motivo: motivo });
  if (error) throw error;
}

export async function getCorreccionesViaje(id_viaje) {
  const { data, error } = await supabase.from("correcciones_cantidades").select("*").eq("id_viaje", id_viaje).order("corregido_en", { ascending: false });
  if (error) throw error;
  return data;
}

// Une dos lugares (solo administración, con motivo): los viajes, combustibles y
// peajes del descartado pasan al que se conserva; el descartado queda desactivado.
export async function unirLugares({ id_conservar, id_descartar, motivo }) {
  const { data, error } = await supabase.rpc("fn_unir_lugares", { p_conservar: id_conservar, p_descartar: id_descartar, p_motivo: motivo });
  if (error) throw error;
  return data;
}

export async function crearCatalogo(tabla, valores) {
  const { data, error } = await supabase.from(tabla).insert(valores).select().single();
  if (error) throw error;
  return data;
}

export async function actualizarCatalogo(tabla, pk, id, valores) {
  const { error } = await supabase.from(tabla).update(valores).eq(pk, id);
  if (error) throw error;
}

export async function eliminarCatalogo(tabla, pk, id) {
  const { error } = await supabase.from(tabla).delete().eq(pk, id);
  if (error) throw error;
}

export async function actualizarRolUsuario(id_usuario, id_rol) {
  const { error } = await supabase.from("usuarios").update({ id_rol }).eq("id_usuario", id_usuario);
  if (error) throw error;
}

/* ------------------------------ SINCRONIZACIÓN --------------------------- */

// --- caja chica ---------------------------------------------------------

// Movimientos de caja visibles para el usuario (RLS decide cuáles).
// Funciona sin señal: guarda copia en el celular y, además, suma los
// gastos que todavía están esperando para subirse, así el chofer ve su
// saldo real aunque no haya conexión.
export async function getMisMovimientosCaja() {
  let lista = null;
  if (estaOnline()) {
    try {
      lista = await traerTodo((d, h) =>
        supabase.from("movimientos_caja").select("*").order("fecha", { ascending: false }).order("id_movimiento").range(d, h)
      );
      await guardarCache("movimientos_caja", lista);
    } catch (e) {
      if (!esErrorDeRed(e)) throw e;
    }
  }
  if (!lista) lista = (await leerCache("movimientos_caja")) || [];

  const ids = new Set(lista.map((m) => m.id_movimiento));
  const cola = await leerCola();
  const pendientes = cola
    .filter((a) => a.tipo === "CARGAR_MOVIMIENTO_CAJA" && !ids.has(a.payload.id_movimiento))
    .map((a) => ({ ...a.payload, fecha: a.payload.fecha || a.creado_en }));
  return [...pendientes, ...lista].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
}

// Solo para admin/gerente: agregados calculados en la base (el gerente
// no tiene permiso para leer la tabla fila por fila, ver RLS).
export async function getSaldoCajaPorChofer() {
  const { data, error } = await supabase.rpc("fn_saldo_caja_por_chofer");
  if (error) throw error;
  return data;
}

export async function getTotalesCajaPorCategoria(desde, hasta) {
  const { data, error } = await supabase.rpc("fn_totales_caja_por_categoria", { desde, hasta });
  if (error) throw error;
  return data;
}

async function ejecutarCargarMovimientoCaja({ id_movimiento, id_chofer, id_viaje, id_categoria, monto, comprobante, observaciones, usuario_registro_id, fecha }) {
  // `fecha` es el momento en que el chofer cargó el gasto (no cuando
  // sincronizó): importa para que cada gasto caiga en el mes correcto.
  const { error } = await supabase
    .from("movimientos_caja")
    .insert({ id_movimiento, id_chofer, id_viaje, id_categoria, monto, comprobante, observaciones, usuario_registro_id, ...(fecha ? { fecha } : {}) });
  fallarSiError(error);
}

// El chofer registra sus propios gastos (nunca ingresos — eso lo
// bloquea la base, no solo esta función). Funciona offline igual que
// el resto: se genera el id acá mismo y se encola si hace falta.
export async function registrarGastoCaja({ id_categoria, monto, id_viaje = null, comprobante = "", observaciones = "" }) {
  const usuario_registro_id = await usuarioIdActual();
  const payload = {
    id_movimiento: uid(),
    id_chofer: usuario_registro_id,
    id_viaje,
    id_categoria,
    monto: Number(monto),
    comprobante,
    observaciones,
    usuario_registro_id,
    fecha: new Date().toISOString(),
  };

  if (estaOnline()) {
    try {
      await ejecutarCargarMovimientoCaja(payload);
      return { id_movimiento: payload.id_movimiento };
    } catch (e) {
      if (!esErrorDeRed(e)) throw e;
    }
  }
  await agregarACola({ tipo: "CARGAR_MOVIMIENTO_CAJA", payload });
  // (getMisMovimientosCaja suma solo los gastos pendientes de la cola)
  return { id_movimiento: payload.id_movimiento, pendienteDeSync: true };
}

// Solo el admin puede cargar un ingreso (reposición de caja) para un
// chofer. No pasa por la cola offline: el admin trabaja con conexión.
export async function registrarReposicionCaja({ id_chofer, monto, observaciones = "" }) {
  const usuario_registro_id = await usuarioIdActual();
  const { error } = await supabase.from("movimientos_caja").insert({
    id_movimiento: uid(),
    id_chofer,
    id_categoria: "CJ_REPOSICION",
    monto: Number(monto),
    observaciones,
    usuario_registro_id,
  });
  if (error) throw error;
}

// Ajuste de saldo: solo administración (lo exige la base). Siempre con motivo.
// signo: "MAS" suma al saldo del chofer, "MENOS" lo resta. No toca movimientos anteriores.
export async function ajustarSaldoCaja({ id_chofer, signo, monto, motivo }) {
  const usuario_registro_id = await usuarioIdActual();
  const { error } = await supabase.from("movimientos_caja").insert({
    id_movimiento: uid(),
    id_chofer,
    id_categoria: signo === "MAS" ? "CJ_AJUSTE_MAS" : "CJ_AJUSTE_MENOS",
    monto: Number(monto),
    observaciones: motivo.trim(),
    usuario_registro_id,
  });
  if (error) throw error;
}

async function ejecutarAccion(accion) {
  switch (accion.tipo) {
    case "CREAR_LUGAR": {
      const idFinal = await ejecutarCrearLugar(accion.payload);
      if (idFinal !== accion.payload.id_lugar) await reemplazarLugarLocal(accion.payload.id_lugar, idFinal);
      return;
    }
    case "INICIAR_VIAJE": return ejecutarIniciarViaje(accion.payload);
    case "FINALIZAR_VIAJE": return ejecutarFinalizarViaje(accion.payload);
    case "ANULAR_VIAJE": return ejecutarAnularViaje(accion.payload);
    case "CARGAR_MOVIMIENTO_CAJA": return ejecutarCargarMovimientoCaja(accion.payload);
    case "SUBIR_COMPROBANTE": return ejecutarSubirComprobantePendiente(accion.payload);
    default: throw new Error("Acción de sincronización desconocida: " + accion.tipo);
  }
}

export async function cantidadPendienteDeSync() {
  const cola = await leerCola();
  return cola.length;
}

/* -------------------- COLA: errores, dependencias, descarte ------------- */

// Qué "cosas nuevas" crea cada acción y a cuáles hace referencia. Sirve
// para saber qué acciones dependen de otra: si "iniciar viaje" falla,
// no tiene sentido intentar "finalizar" ese mismo viaje, pero un gasto
// de caja o un viaje de otro tipo no tiene por qué esperar.
function provee(a) {
  const p = a.payload || {};
  if (a.tipo === "INICIAR_VIAJE") return [p.id_viaje];
  if (a.tipo === "CREAR_LUGAR") return [p.id_lugar];
  return [];
}
function referencia(a) {
  const p = a.payload || {};
  switch (a.tipo) {
    case "INICIAR_VIAJE": return [p.id_origen, p.id_destino];
    case "FINALIZAR_VIAJE": return [p.id_viaje, p.id_destino];
    case "ANULAR_VIAJE": return [p.id_viaje];
    case "CARGAR_MOVIMIENTO_CAJA": return p.id_viaje ? [p.id_viaje] : [];
    default: return [];
  }
}

// Traduce el error técnico a algo que se entienda.
export function mensajeAmigable(e) {
  const msg = (e?.message || String(e) || "").toLowerCase();
  const code = e?.code || "";
  if (msg.includes("ux_lugares_nombre_activo")) return "Ya existe un lugar activo con ese nombre (o uno casi igual). Usá el que ya está, o cambiá el nombre.";
  if (msg.includes("elegí dos lugares") || msg.includes("no es válido") || msg.includes("unir lugares") || msg.includes("no se encontró")) return e.message;
  if (code === "42501" || msg.includes("row-level security") || msg.includes("permission denied")) {
    return "La base rechazó la acción por permisos (puede que el registro ya no corresponda o que la sesión sea de otra persona).";
  }
  if (code === "23503") return "La acción apunta a algo que no existe (por ejemplo un viaje o lugar que no llegó a guardarse).";
  if (code === "42703" || code === "PGRST204" || msg.includes("column") && msg.includes("does not exist") || msg.includes("could not find the") && msg.includes("column")) {
    return "Falta una columna en la base de datos. Avisá a quien administra el sistema (probablemente falta correr un script SQL).";
  }
  if (code === "23514" || msg.includes("violates check constraint")) return "Algún dato no pasó las reglas de la base (por ejemplo, hora de llegada anterior a la de salida).";
  if (msg.includes("solo se corrige") || msg.includes("es igual a la actual") || msg.includes("necesita un motivo") || msg.includes("necesita una nota") || msg.includes("no se corrige") || msg.includes("solo las corrige")) return e.message;
  if (msg.includes("solo administración") || msg.includes("necesita un motivo")) return e.message; // reglas de ajuste de caja
  if (msg.includes("está cerrado")) return e.message; // mes cerrado por administración (ya viene en castellano)
  if (msg.includes("jwt") || msg.includes("not authenticated") || code === "PGRST301") return "La sesión venció. Cerrá sesión, volvé a entrar con señal y se reintentará.";
  return "No se pudo enviar: " + (e?.message || "error desconocido");
}

export async function descartarAccion(idAccion) {
  const cola = await leerCola();
  const objetivo = cola.find((a) => a.id === idAccion);
  if (!objetivo) return { descartadas: 0 };
  // Se descartan también las acciones que dependen de ésta.
  const idsProvistos = new Set(provee(objetivo));
  const aQuitar = [objetivo.id];
  if (idsProvistos.size) {
    for (const a of cola) {
      if (a.id !== objetivo.id && referencia(a).some((r) => idsProvistos.has(r))) aQuitar.push(a.id);
    }
  }
  for (const a of cola) {
    if (aQuitar.includes(a.id) && a.tipo === "SUBIR_COMPROBANTE") await borrarFotoPendiente(a.payload.path);
  }
  await quitarVariasDeCola(aQuitar);
  return { descartadas: aQuitar.length };
}

// Cuántas acciones se llevarían puestas si se descarta ésta (para avisar).
export function dependientesDe(cola, accion) {
  const idsProvistos = new Set(provee(accion));
  if (!idsProvistos.size) return [];
  return cola.filter((a) => a.id !== accion.id && referencia(a).some((r) => idsProvistos.has(r)));
}

export const ETIQUETAS_ACCION = {
  CREAR_LUGAR: "Lugar nuevo",
  INICIAR_VIAJE: "Inicio de viaje",
  FINALIZAR_VIAJE: "Fin de viaje",
  ANULAR_VIAJE: "Anulación de viaje",
  CARGAR_MOVIMIENTO_CAJA: "Gasto de caja chica",
  SUBIR_COMPROBANTE: "Foto de comprobante",
};

// Recorre la cola en orden y reintenta cada acción.
//  - Sin señal: se corta ahí (reintentar más tarde, no tiene sentido seguir).
//  - Error real (la base rechaza la acción): esa acción queda marcada con
//    su error y visible para la persona, pero NO frena a las demás, salvo
//    las que dependen de ella (ej: finalizar un viaje que nunca se inició).
export async function sincronizarCola() {
  const cola = await leerCola();
  let sincronizados = 0;
  const bloqueados = new Set(); // ids creados por acciones que fallaron
  for (const original of cola) {
    // se vuelve a leer: una acción anterior pudo haber cambiado esta (ej: lugar duplicado reemplazado)
    const accion = (await leerCola()).find((a) => a.id === original.id);
    if (!accion) continue;
    if (referencia(accion).some((r) => bloqueados.has(r))) continue;
    try {
      await ejecutarAccion(accion);
      await quitarDeCola(accion.id);
      sincronizados++;
    } catch (e) {
      if (esErrorDeRed(e)) break;
      await marcarErrorEnCola(accion.id, { mensaje: mensajeAmigable(e), detalle: e?.message || String(e) });
      provee(accion).forEach((id) => bloqueados.add(id));
    }
  }
  const restantes = await leerCola();
  return { sincronizados, pendientes: restantes.length, conError: restantes.filter((a) => a.error).length };
}
