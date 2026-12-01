/* -----------------------------------------------------------------------
   Comparación de nombres de lugares. Funciones puras.
   OJO: `normalizar` tiene que dar lo mismo que fn_normalizar_nombre en la
   base de datos (mareuba_etapa4e.sql): minúsculas, sin tildes, sin signos,
   sin espacios de más.
----------------------------------------------------------------------- */
export function normalizar(t) {
  return String(t ?? "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")   // quita tildes y diéresis
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function distancia(a, b) {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

const esNumero = (t) => /^\d+$/.test(t);

// ¿Se parecen lo suficiente como para sospechar que son el mismo lugar?
// "Tambo 1" y "Tambo 2" NO se consideran parecidos: el número los distingue.
export function sonParecidos(a, b) {
  const na = normalizar(a), nb = normalizar(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const ta = na.split(" "), tb = nb.split(" ");
  const numsA = ta.filter(esNumero).sort().join(","), numsB = tb.filter(esNumero).sort().join(",");
  if (numsA !== numsB) return false;
  const [corto, largo] = na.length <= nb.length ? [na, nb] : [nb, na];
  if (corto.length >= 4 && largo.includes(corto)) return true;                       // "Lote 14" dentro de "Lote 14 norte"
  const [tc, tl] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  if (tc.length >= 2 && tc.every((x) => tl.includes(x))) return true;                // "Lote Diego" ⊂ "Lote al lado del Diego"
  const limite = Math.max(1, Math.floor(Math.min(na.length, nb.length) / 5));        // errores de tipeo
  return Math.min(na.length, nb.length) >= 5 && distancia(na, nb) <= limite;
}

// Lugares activos que ya existen y se parecen al nombre que se está escribiendo.
// Devuelve { exacto, similares }: `exacto` si coincide al normalizar.
export function buscarParecidos(nombre, lugares, { max = 5 } = {}) {
  const n = normalizar(nombre);
  if (n.length < 3) return { exacto: null, similares: [] };
  const activos = (lugares || []).filter((l) => l.activo !== false);
  const exacto = activos.find((l) => normalizar(l.nombre_lugar) === n) || null;
  const similares = activos.filter((l) => l !== exacto && sonParecidos(nombre, l.nombre_lugar)).slice(0, max);
  return { exacto, similares };
}

// Pares de lugares activos sospechosos de ser el mismo (para que administración los una).
export function detectarPosiblesDuplicados(lugares) {
  const activos = (lugares || []).filter((l) => l.activo !== false);
  const pares = [];
  for (let i = 0; i < activos.length; i++) {
    for (let j = i + 1; j < activos.length; j++) {
      if (sonParecidos(activos[i].nombre_lugar, activos[j].nombre_lugar)) pares.push([activos[i], activos[j]]);
    }
  }
  return pares;
}
