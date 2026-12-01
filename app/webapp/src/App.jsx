import React, { useEffect, useState, useCallback, useRef } from "react";
import { supabase } from "./supabaseClient";
import Login from "./Login";
import ResetPassword from "./ResetPassword";
import ChoferView from "./ChoferView";
import AdminView from "./AdminView";
import GerenteView from "./GerenteView";
import { getUsuarioActual, getCatalogos, getViajes, getCargamentos, getUsuarios, getPeajes, sincronizarCola, getMisMovimientosCaja, getSaldoCajaPorChofer, getTotalesCajaPorCategoria, getCombustible, getPlanesMantenimiento, getCierres, getRevisionesAlertas } from "./data";
import { estaOnline, esErrorDeRed, leerCola } from "./offline";
import PanelPendientes from "./PanelPendientes";
import { btnGhost, Spinner, ROLES, Avisos } from "./ui";

// Esto se evalúa apenas se carga el archivo, ANTES de que React pinte
// nada — a propósito. Supabase empieza a procesar el enlace de
// recuperación (que viene en el hash de la URL, ej: #access_token=...&type=recovery)
// en el mismo instante en que se crea el cliente, sin esperar a que
// nadie esté escuchando. Si dependiéramos únicamente del evento
// PASSWORD_RECOVERY dentro de un useEffect, existe una ventana real
// donde el aviso se dispara y se pierde antes de que React llegue a
// suscribirse. Revisando la URL acá, de forma síncrona, no dependemos
// de llegar a tiempo.
function esEnlaceDeRecuperacion() {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const query = new URLSearchParams(window.location.search);
  return hash.get("type") === "recovery" || query.get("type") === "recovery";
}

function EstadoConexion({ online }) {
  if (online) return null; // con señal no mostramos nada: los pendientes los muestra PanelPendientes
  // Colores exactos de la guía de estilo para el aviso de "sin señal":
  // fondo #FFF3CD / texto #856404.
  return (
    <div className="text-sm px-4 py-2.5 rounded-lg mb-4 font-medium" style={{ backgroundColor: "#FFF3CD", color: "#856404" }}>
      Modo Sin Señal — Los datos se guardarán localmente y se subirán solos cuando vuelva la conexión.
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState(undefined); // undefined = todavía no se sabe
  const [usuario, setUsuario] = useState(null);
  const [catalogos, setCatalogos] = useState(null);
  const [viajes, setViajes] = useState([]);
  const [cargamentos, setCargamentos] = useState([]);
  const [usuarios, setUsuarios] = useState([]);
  const [misMovimientosCaja, setMisMovimientosCaja] = useState([]);
  const [todosMovimientosCaja, setTodosMovimientosCaja] = useState([]);
  const [saldosCaja, setSaldosCaja] = useState([]);
  const [totalesCaja, setTotalesCaja] = useState([]);
  const [combustible, setCombustible] = useState([]);
  const [peajes, setPeajes] = useState([]);
  const [planes, setPlanes] = useState([]);
  const [cierres, setCierres] = useState([]);
  const [revisiones, setRevisiones] = useState([]);
  const [error, setError] = useState("");
  const [online, setOnline] = useState(estaOnline());
  const [cola, setCola] = useState([]);
  const [confirmandoSalida, setConfirmandoSalida] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const sincronizandoRef = useRef(false);
  const [recuperandoPassword, setRecuperandoPassword] = useState(esEnlaceDeRecuperacion);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      // Supabase dispara este evento específico cuando alguien llega desde
      // el enlace de recuperación de contraseña del email.
      if (event === "PASSWORD_RECOVERY") setRecuperandoPassword(true);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  const cargarDatos = useCallback(async () => {
    setError("");
    try {
      const u = await getUsuarioActual();
      setUsuario(u);
      if (!u) return;

      const [cat, v, c] = await Promise.all([getCatalogos(), getViajes(), getCargamentos()]);
      setCatalogos(cat);
      setViajes(v);
      setCargamentos(c);

      // Admin y gerente trabajan con conexión (oficina): sin señal se
      // quedan con lo que ya tenían en pantalla, sin mostrar errores.
      const hayRed = estaOnline();
      if (hayRed && (u.id_rol === "ROL_ADM" || u.id_rol === "ROL_GEREN")) {
        const usrs = await getUsuarios();
        setUsuarios(usrs);
        const comb = await getCombustible();
        setCombustible(comb);
        try { setPlanes(await getPlanesMantenimiento()); } catch { /* si todavía no se corrió el SQL de la Etapa 4, la app sigue andando */ }
        try { setRevisiones(await getRevisionesAlertas()); } catch { /* idem (Etapa 4D) */ }
      }
      if (hayRed && u.id_rol === "ROL_ADM") {
        setPeajes(await getPeajes());
        try { setCierres(await getCierres()); } catch { /* idem */ }
      }
      if (hayRed && u.id_rol === "ROL_GEREN") {
        const ahora = new Date();
        const desdeMes = new Date(ahora.getFullYear(), ahora.getMonth(), 1).toISOString();
        const hastaMes = new Date(ahora.getFullYear(), ahora.getMonth() + 1, 1).toISOString();
        const totales = await getTotalesCajaPorCategoria(desdeMes, hastaMes);
        setTotalesCaja(totales);
      }
      if (u.id_rol === "ROL_OP") {
        const mov = await getMisMovimientosCaja();
        setMisMovimientosCaja(mov);
      }
      if (hayRed && (u.id_rol === "ROL_ADM" || u.id_rol === "ROL_GEREN")) {
        const saldos = await getSaldoCajaPorChofer();
        setSaldosCaja(saldos);
      }
      if (hayRed && u.id_rol === "ROL_ADM") {
        const mov = await getMisMovimientosCaja(); // el admin ve todo (RLS ya lo permite)
        setTodosMovimientosCaja(mov);
      }
    } catch (e) {
      // Un corte de señal no es un "error": para eso ya está el aviso amarillo.
      if (!esErrorDeRed(e)) setError(e.message || "No se pudieron cargar los datos.");
    }
    setCola(await leerCola());
  }, []);

  // Intenta sincronizar la cola (si hay algo pendiente) y vuelve a cargar
  // los datos. Se llama al abrir la app y cada vez que vuelve la señal.
  const intentarSincronizar = useCallback(async () => {
    if (sincronizandoRef.current) return;
    sincronizandoRef.current = true;
    setSincronizando(true);
    try {
      await sincronizarCola();
      await cargarDatos();
    } finally {
      setSincronizando(false);
      sincronizandoRef.current = false;
    }
  }, [cargarDatos]);

  // Un solo punto de arranque (antes había dos y la app cargaba todo dos
  // veces al abrir): con señal se sincroniza y luego se cargan datos;
  // sin señal se cargan directo desde la copia del celular.
  useEffect(() => {
    if (!session) return undefined;
    if (estaOnline()) intentarSincronizar();
    else cargarDatos();
    const handleOnline = () => { setOnline(true); intentarSincronizar(); };
    const handleOffline = () => setOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [session, intentarSincronizar, cargarDatos]);

  // Cerrar sesión: si quedan cambios sin enviar, se avisa antes.
  const pedirCerrarSesion = () => {
    if (cola.length > 0) setConfirmandoSalida(true);
    else supabase.auth.signOut();
  };

  if (session === undefined) return <Spinner label="Verificando sesión…" />;
  if (recuperandoPassword) return <ResetPassword onListo={() => setRecuperandoPassword(false)} />;
  if (!session) return <Login />;
  if (!usuario) {
    if (error) {
      return (
        <div className="max-w-md mx-auto mt-20 p-5 bg-white border border-red-200 rounded-lg">
          <div className="text-red-600 text-sm font-medium mb-1">No se pudo cargar tu perfil</div>
          <div className="text-red-600 text-sm mb-3">{error}</div>
          <button className={btnGhost} onClick={() => supabase.auth.signOut()}>Cerrar sesión y volver a intentar</button>
        </div>
      );
    }
    return <Spinner label="Cargando tu perfil…" />;
  }
  if (usuario.activo === false) {
    return (
      <div className="max-w-md mx-auto mt-20 p-5 bg-white border border-[#CCCCCC] rounded-xl text-center">
        <div className="text-[#1A1A1A] font-semibold mb-2">Tu usuario está desactivado</div>
        <div className="text-sm text-[#555555] mb-4">
          No podés usar la app con esta cuenta. Si creés que es un error, consultá con administración.
        </div>
        <button className={btnGhost} onClick={() => supabase.auth.signOut()}>Cerrar sesión</button>
      </div>
    );
  }
  if (!catalogos) return <Spinner label="Cargando datos…" />;

  return (
    <div className="min-h-screen" style={{ backgroundColor: "#F8F9FA" }}>
      <Avisos />
      <div className={(usuario.id_rol === "ROL_OP" ? "max-w-3xl" : "max-w-5xl") + " mx-auto p-4 sm:p-6"}>
        <div className="flex items-center justify-between mb-4 pb-4 border-b border-[#CCCCCC]/50">
          <div>
            <div className="text-[#1A1A1A] font-medium">{usuario.nombre} {usuario.apellido}</div>
            <div className="text-xs text-[#555555]">{ROLES[usuario.id_rol]}</div>
          </div>
          <button className={btnGhost} onClick={pedirCerrarSesion}>Cerrar sesión</button>
        </div>

        {confirmandoSalida && (
          <div className="mb-4 p-4 rounded-lg border text-sm" style={{ backgroundColor: "#FFF3CD", color: "#856404", borderColor: "#856404" }}>
            <div className="font-medium mb-2">
              Tenés {cola.length} cambio(s) guardados en este celular que todavía no se enviaron. Si cerrás sesión ahora, se quedan acá hasta que vuelvas a entrar con señal.
            </div>
            <div className="flex gap-2">
              <button className={btnGhost} onClick={() => setConfirmandoSalida(false)}>Volver</button>
              <button className={btnGhost} onClick={() => supabase.auth.signOut()}>Cerrar igual</button>
            </div>
          </div>
        )}

        <EstadoConexion online={online} />
        <PanelPendientes cola={cola} online={online} sincronizando={sincronizando} onReintentar={intentarSincronizar} onCambio={cargarDatos} />

        {error && <div className="text-red-600 text-sm mb-4">{error}</div>}

        {usuario.id_rol === "ROL_OP" && (
          <ChoferView catalogos={catalogos} viajes={viajes} cargamentos={cargamentos} usuario={usuario} reload={cargarDatos}
            misMovimientosCaja={misMovimientosCaja} />
        )}
        {usuario.id_rol === "ROL_ADM" && (
          <AdminView catalogos={catalogos} viajes={viajes} cargamentos={cargamentos} usuarios={usuarios} reload={cargarDatos}
            todosMovimientosCaja={todosMovimientosCaja} saldosCaja={saldosCaja}
            combustible={combustible} peajes={peajes} usuarioId={usuario.id_usuario} planes={planes} cierres={cierres} revisiones={revisiones} />
        )}
        {usuario.id_rol === "ROL_GEREN" && (
          <GerenteView catalogos={catalogos} viajes={viajes} cargamentos={cargamentos} usuarios={usuarios}
            saldosCaja={saldosCaja} totalesCaja={totalesCaja} combustible={combustible} planes={planes} revisiones={revisiones} />
        )}
      </div>
    </div>
  );
}
