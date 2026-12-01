/* -----------------------------------------------------------------------
   Achica la foto de un ticket antes de guardarla/subirla.
   Una foto de celular pesa 3 a 8 MB; con señal débil eso se traduce en
   subidas que no terminan y en espacio gastado en el celular. Reducida a
   un máximo de 1600 px de lado y calidad 75%, un ticket sigue leyéndose
   perfecto y pesa unos 200-400 KB.
   Si algo falla (navegador viejo, archivo raro), se usa la foto original:
   nunca se pierde un comprobante por querer achicarlo.
----------------------------------------------------------------------- */
export async function comprimirImagen(archivo, { maxLado = 1600, calidad = 0.75 } = {}) {
  try {
    if (!archivo?.type?.startsWith("image/")) return archivo;
    if (archivo.size < 200 * 1024) return archivo; // ya es chica

    // imageOrientation: respeta la rotación con la que el celular sacó la foto
    const bmp = await createImageBitmap(archivo, { imageOrientation: "from-image" });
    const escala = Math.min(1, maxLado / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * escala));
    const h = Math.max(1, Math.round(bmp.height * escala));

    const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#FFFFFF"; // fondo blanco por si la imagen trae transparencia
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();

    const blob = canvas.convertToBlob
      ? await canvas.convertToBlob({ type: "image/jpeg", quality: calidad })
      : await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", calidad));
    if (!blob || blob.size >= archivo.size) return archivo;

    const base = (archivo.name || "foto").replace(/\.[^.]+$/, "") || "foto";
    return new File([blob], `${base}.jpg`, { type: "image/jpeg" });
  } catch {
    return archivo;
  }
}
