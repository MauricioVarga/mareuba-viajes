import React, { useState, useRef, useEffect } from "react";
import { Eye, EyeOff, Search, Camera, X } from "lucide-react";

/* -----------------------------------------------------------------------
   Paleta de "Guía de Estilo Visual y UI para Desarrollo de App Agrícola"
   (ver database no aplica acá, es un documento de diseño). Los valores
   son los códigos HEX exactos de la guía — se usan como clases arbitrarias
   de Tailwind (bg-[#2E7D32]) en vez de aproximar con los verdes por
   defecto, para no perder precisión de marca.
----------------------------------------------------------------------- */
export const COLORES = {
  primario: "#2E7D32", // Agro Green Deep — acciones principales
  primarioHover: "#256829",
  primarioActivo: "#1b4d1e",
  exito: "#4CAF50", // Vibrant Green — estados "Completado"
  fondo: "#F8F9FA",
  superficie: "#FFFFFF",
  texto: "#1A1A1A",
  textoSecundario: "#555555",
  borde: "#CCCCCC",
  error: "#D32F2F",
  errorFondo: "#FBEAEA", // fondo SÓLIDO (no con opacidad — ver nota en ErrorBanner)
};

export const ROLES = { ROL_ADM: "Administrativo", ROL_OP: "Chofer", ROL_GEREN: "Gerencial" };

// Altura mínima de 56px en botones y campos: así lo pide la guía, para
// poder tocar sin error con guantes o el camión en movimiento.
export const inputCls =
  "w-full min-h-[56px] rounded-xl border-[1.5px] border-[#CCCCCC] bg-white px-3.5 py-3 text-sm text-[#1A1A1A] placeholder-[#555555]/60 focus:outline-none focus:ring-2 focus:ring-[#2E7D32] focus:border-[#2E7D32] transition-colors";
export const btnPrimary =
  "inline-flex items-center justify-center min-h-[56px] bg-[#2E7D32] hover:bg-[#256829] active:bg-[#1b4d1e] text-white font-bold text-sm px-5 rounded-xl shadow-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed";
export const btnGhost =
  "inline-flex items-center justify-center min-h-[56px] bg-white hover:bg-[#F8F9FA] text-[#1A1A1A] border-[1.5px] border-[#CCCCCC] font-semibold text-sm px-5 rounded-xl transition-colors";
export const card = "bg-white border border-[#CCCCCC]/50 rounded-xl shadow-sm p-5";

export function Field({ label, children }) {
  return (
    <label className="block mb-3">
      <span className="block text-sm font-semibold text-[#1A1A1A] mb-1.5">{label}</span>
      {children}
    </label>
  );
}

export function Badge({ children, tone = "slate" }) {
  const tones = {
    slate: "bg-slate-100 text-slate-700",
    // "amber" queda reservado para estados de progreso/pendiente (en
    // curso, sin sincronizar) — justamente porque el verde ahora
    // significa "completado" y el rojo "error", conviene un tercer
    // color para "todavía no terminó" y no perder esa distinción.
    amber: "bg-amber-100 text-amber-800",
    green: "bg-[#4CAF50]/15 text-[#2E7D32]",
    red: "bg-[#D32F2F]/10 text-[#D32F2F]",
  };
  return <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

export function fmtFecha(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function ErrorBanner({ message }) {
  if (!message) return null;
  // Fondo SÓLIDO (no bg-[#D32F2F]/10 con opacidad): con opacidad al 10%
  // el contraste medía 4.28:1, por debajo del mínimo de accesibilidad
  // (4.5:1). Con el fondo sólido ya calculado, da bien.
  return (
    <div className="flex items-center gap-2 p-3 bg-[#FBEAEA] border border-[#D32F2F]/40 text-[#D32F2F] rounded-lg text-sm font-medium mb-3">
      {message}
    </div>
  );
}

export function Spinner({ label = "Cargando…" }) {
  return <div className="p-10 text-center text-[#555555] text-sm">{label}</div>;
}

export function KpiCard({ label, value }) {
  return (
    <div className={card}>
      <div className="text-xs text-[#555555]">{label}</div>
      <div className="text-2xl font-semibold text-[#1A1A1A] mt-1 font-mono">{value}</div>
    </div>
  );
}

/* -----------------------------------------------------------------------
   Campos de auth (Login / ResetPassword): con ícono a la izquierda, en
   línea con el mockup del diseñador. `oscuro` es por si en algún
   momento se vuelve a usar un fondo oscuro; hoy el login es claro.
----------------------------------------------------------------------- */

function claseCampoIcono(oscuro) {
  return oscuro
    ? "w-full min-h-[56px] rounded-xl bg-slate-700 border border-slate-600 text-white pl-11 pr-4 py-3 text-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2E7D32] transition-colors"
    : "w-full min-h-[56px] rounded-xl border-[1.5px] border-[#CCCCCC] bg-white pl-11 pr-4 py-3 text-sm text-[#1A1A1A] placeholder-[#555555]/60 focus:outline-none focus:ring-2 focus:ring-[#2E7D32] focus:border-[#2E7D32] transition-colors";
}

export function CampoTexto({ icono: Icono, value, onChange, placeholder, type = "text", oscuro = false, required = false }) {
  const colorIcono = oscuro ? "text-slate-400" : "text-[#555555]";
  return (
    <div className="relative">
      <div className={`absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none ${colorIcono}`}>
        <Icono className="w-5 h-5" />
      </div>
      <input type={type} required={required} placeholder={placeholder} value={value} onChange={onChange} className={claseCampoIcono(oscuro)} />
    </div>
  );
}

// Botón de "Sacar foto" con vista previa. No sabe nada de Supabase ni
// de la cola offline — recibe `subirFn` (normalmente adjuntarComprobante
// de data.js) y solo se encarga de mostrar el resultado. `onChange`
// recibe la ruta final (o null si se quita la foto).
export function CapturarFoto({ onChange, subirFn, onEstado, etiqueta = "Foto del comprobante (opcional)" }) {
  const [preview, setPreview] = useState(null);
  const [estado, setEstado] = useState("vacio"); // vacio | subiendo | listo | pendiente | error
  const [error, setError] = useState("");

  // Avisa al formulario de arriba cuando la foto todavía se está
  // procesando, para que no deje enviar el gasto sin ella.
  useEffect(() => { onEstado?.(estado); }, [estado]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onEstado?.("vacio"), []); // eslint-disable-line react-hooks/exhaustive-deps

  const onSeleccionar = async (e) => {
    const archivo = e.target.files?.[0];
    if (!archivo) return;
    setPreview(URL.createObjectURL(archivo));
    setEstado("subiendo");
    setError("");
    try {
      const { path, pendienteDeSync } = await subirFn(archivo);
      onChange(path);
      setEstado(pendienteDeSync ? "pendiente" : "listo");
    } catch (err) {
      setError(err.message || "No se pudo procesar la foto.");
      setEstado("error");
    }
  };

  const quitar = () => {
    setPreview(null);
    setEstado("vacio");
    setError("");
    onChange(null);
  };

  return (
    <div className="mb-3">
      <span className="block text-sm font-semibold text-[#1A1A1A] mb-1.5">{etiqueta}</span>
      {!preview ? (
        <label className={btnGhost + " cursor-pointer inline-flex items-center gap-2 !min-h-0 py-2.5"}>
          <Camera size={18} /> Sacar foto
          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={onSeleccionar} />
        </label>
      ) : (
        <div className="inline-block">
          <div className="relative inline-block">
            <img src={preview} alt="Comprobante" className="w-28 h-28 object-cover rounded-xl border border-[#CCCCCC]" />
            <button type="button" onClick={quitar} aria-label="Quitar foto"
              className="absolute -top-2 -right-2 bg-white rounded-full shadow border border-[#CCCCCC] p-1 text-[#555555] hover:text-[#D32F2F]">
              <X size={14} />
            </button>
          </div>
          <div className="mt-1 text-xs">
            {estado === "subiendo" && <span className="text-[#555555]">Guardando…</span>}
            {estado === "listo" && <span className="text-[#2E7D32]">✓ Subida</span>}
            {estado === "pendiente" && <span className="text-amber-700">Sin señal — se subirá sola cuando vuelva</span>}
          </div>
        </div>
      )}
      {error && <div className="text-xs text-[#D32F2F] mt-1">{error}</div>}
    </div>
  );
}
// el usuario escribe unas letras y la lista se achica sola. Pensado
// para vehículos, lugares y cargas — listas que van a ir creciendo con
// el tiempo y donde un <select> común se vuelve incómodo.
//
// `opciones`: array de objetos cualquiera. `valor`: el id seleccionado
// actualmente (o ""). `onChange(id)`: se llama con el id elegido.
// `getId`/`getLabel`: cómo sacar el id y el texto visible de cada opción.
export function ComboBox({ opciones, valor, onChange, getId = (o) => o.id, getLabel = (o) => o.label, placeholder = "Buscar…" }) {
  const [abierto, setAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const contenedorRef = useRef(null);

  useEffect(() => {
    function alHacerClickAfuera(e) {
      if (contenedorRef.current && !contenedorRef.current.contains(e.target)) {
        setAbierto(false);
        setBusqueda("");
      }
    }
    document.addEventListener("mousedown", alHacerClickAfuera);
    return () => document.removeEventListener("mousedown", alHacerClickAfuera);
  }, []);

  const seleccionada = opciones.find((o) => getId(o) === valor);
  const opcionesFiltradas = busqueda.trim()
    ? opciones.filter((o) => getLabel(o).toLowerCase().includes(busqueda.trim().toLowerCase()))
    : opciones;

  return (
    <div className="relative" ref={contenedorRef}>
      <div className="relative">
        <input
          className={inputCls + " pr-9"}
          placeholder={placeholder}
          value={abierto ? busqueda : (seleccionada ? getLabel(seleccionada) : "")}
          onFocus={() => { setAbierto(true); setBusqueda(""); }}
          onChange={(e) => setBusqueda(e.target.value)}
        />
        <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#555555] pointer-events-none" size={18} />
      </div>
      {abierto && (
        <div className="absolute z-20 mt-1 w-full max-h-60 overflow-auto bg-white border border-[#CCCCCC] rounded-xl shadow-lg">
          {opcionesFiltradas.length === 0 && <div className="px-3.5 py-3 text-sm text-[#555555]">Sin resultados</div>}
          {opcionesFiltradas.map((o) => (
            <div
              key={getId(o)}
              onClick={() => { onChange(getId(o)); setAbierto(false); setBusqueda(""); }}
              className={`px-3.5 py-3 text-sm cursor-pointer hover:bg-[#F8F9FA] ${getId(o) === valor ? "bg-[#2E7D32]/10 text-[#2E7D32] font-medium" : "text-[#1A1A1A]"}`}
            >
              {getLabel(o)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
export function CampoPassword({ icono: Icono, value, onChange, placeholder, oscuro = false, required = false }) {
  const [visible, setVisible] = useState(false);
  const colorIcono = oscuro ? "text-slate-400" : "text-[#555555]";
  const colorOjito = oscuro ? "text-slate-400 hover:text-slate-200" : "text-[#555555] hover:text-[#1A1A1A]";
  const clase = claseCampoIcono(oscuro).replace("pr-4", Icono ? "pr-12" : "pr-12");
  return (
    <div className="relative">
      {Icono && (
        <div className={`absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none ${colorIcono}`}>
          <Icono className="w-5 h-5" />
        </div>
      )}
      <input
        type={visible ? "text" : "password"}
        required={required}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        className={Icono ? clase : clase.replace("pl-11", "pl-3.5")}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        tabIndex={-1}
        className={`absolute right-3.5 top-1/2 -translate-y-1/2 ${colorOjito}`}
        aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
      >
        {visible ? <EyeOff size={19} /> : <Eye size={19} />}
      </button>
    </div>
  );
}


/* -----------------------------------------------------------------------
   Avisos breves ("Viaje guardado ✓"). Se llaman desde cualquier lado con
   avisar("texto") y se muestran abajo de la pantalla unos segundos, con
   una vibración corta en los celulares que la soportan. Así el chofer
   sabe SIEMPRE si lo que hizo quedó registrado, y si quedó guardado en
   el celular esperando señal, o ya en el sistema.
----------------------------------------------------------------------- */
export function avisar(texto, tipo = "ok") {
  try {
    window.dispatchEvent(new CustomEvent("mareuba:aviso", { detail: { texto, tipo, id: Date.now() + Math.random() } }));
    navigator.vibrate?.(tipo === "ok" ? [120] : [80, 60, 80]);
  } catch { /* si el navegador no lo soporta, no pasa nada */ }
}

export function avisarResultado(resultado, textoOk) {
  if (resultado?.pendienteDeSync) avisar("Guardado en el celular. Se enviará solo cuando vuelva la señal.", "offline");
  else avisar(textoOk, "ok");
}

export function Avisos() {
  const [lista, setLista] = useState([]);
  useEffect(() => {
    const alAviso = (e) => {
      const a = e.detail;
      setLista((l) => [...l, a]);
      setTimeout(() => setLista((l) => l.filter((x) => x.id !== a.id)), 5000);
    };
    window.addEventListener("mareuba:aviso", alAviso);
    return () => window.removeEventListener("mareuba:aviso", alAviso);
  }, []);
  if (lista.length === 0) return null;
  return (
    <div className="fixed bottom-4 inset-x-4 z-50 flex flex-col items-center gap-2 pointer-events-none" role="status" aria-live="polite">
      {lista.map((a) => (
        <div key={a.id} className="pointer-events-auto max-w-md w-full text-sm font-semibold px-4 py-3.5 rounded-xl shadow-lg"
          style={a.tipo === "ok" ? { backgroundColor: "#2E7D32", color: "#FFFFFF" } : { backgroundColor: "#FFF3CD", color: "#856404", border: "1px solid #856404" }}>
          {a.tipo === "ok" ? "✓ " : ""}{a.texto}
        </div>
      ))}
    </div>
  );
}

// Acción de texto (link) con zona táctil de 56 px, como pide la guía.
export const btnLink = "inline-flex items-center min-h-[56px] px-2 text-sm font-medium hover:underline";
