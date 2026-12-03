// Aviso de licitaciones (correo + Telegram). Funciones puras para poder probarlas.
//
// Compatibilidad con clientes de correo (Gmail, Outlook, Apple Mail), medida con el HTML Check de
// Mailpit: maquetación con tablas, estilos en línea, background-color (no el atajo "background"),
// sin degradados, sombras, márgenes, flex, border-radius ni inline-block.
import { ETIQUETAS_CAMPO } from "./secop-rules.ts";

export interface EventoAviso {
  id: number;
  id_proceso: string;
  tipo: string;
  campo: string | null;
  valor_antes: string | null;
  valor_ahora: string | null;
  secop_procesos: {
    entidad: string | null;
    referencia: string | null;
    nombre?: string | null;
    descripcion: string | null;
    precio_base: number | null;
    modalidad: string | null;
    ciudad: string | null;
    url: string | null;
    categoria: string | null;
    fecha_cierre: string | null;
    fecha_recepcion_ofertas?: string | null;
  };
}

export interface AvisoArmado {
  asunto: string;
  html: string;
  telegram: string;
  texto: string;
}

const CATEGORIAS: Record<string, string> = {
  bateria: "Batería",
  intervencion: "Intervención",
  vigilancia: "Vigilancia epidemiológica",
  convivencia: "Convivencia laboral",
  capacitacion: "Capacitación Res. 3461",
  pap: "Primeros auxilios psicológicos",
  clima: "Clima organizacional",
  bienestar: "Bienestar laboral",
  formacion: "Liderazgo y formación",
};

const VERDE = "#0f4c47";
const VERDE_CLARO = "#E7F0EF";
const DORADO = "#d4af37";
const FUENTE = "font-family:Arial,Helvetica,sans-serif;";

export const escaparHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Enlace directo al proceso en el panel de admin (abre la pestaña Licitaciones con el detalle). */
export const enlacePanel = (panelUrl: string, idProceso?: string) => {
  const u = new URL(panelUrl);
  u.searchParams.set("vista", "licitaciones");
  if (idProceso) u.searchParams.set("proceso", idProceso);
  return u.toString();
};

export const cop = (n: number | null | undefined) =>
  n === null || n === undefined || Number(n) === 0
    ? "No informado"
    : new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(Number(n));

const fechaCo = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "medium", timeStyle: "short" })
    : "Sin fecha de cierre";

const modalidadCorta = (m: string | null) =>
  !m ? "" : /m[ií]nima/i.test(m) ? "Mínima cuantía" : /especial/i.test(m) ? "Régimen especial" : /solicitud/i.test(m) ? "Cotización" : m;

function valorLegible(campo: string, v: string | null): string {
  if (v === null || v === "") return "—";
  if (["precio_base", "valor_adjudicado"].includes(campo)) return cop(Number(v));
  if (campo === "adjudicado") return v === "true" ? "Sí" : "No";
  if (campo.startsWith("fecha")) return v.slice(0, 10);
  return v;
}

interface Grupo {
  tipo: string;
  etiqueta: string;
  titulo: string;
  emoji: string;
  linea: (e: EventoAviso) => string;
}

export const GRUPOS: Grupo[] = [
  { tipo: "recordatorio_cierre", etiqueta: "Cierre", titulo: "Cierran pronto", emoji: "⏰", linea: (e) => `Cierra ${e.valor_ahora ?? ""}` },
  { tipo: "hito", etiqueta: "Hito", titulo: "Hitos en las próximas 48 horas", emoji: "📅", linea: (e) => `${e.campo}: ${e.valor_ahora ?? ""}` },
  { tipo: "cronograma", etiqueta: "Cronograma", titulo: "Cambios en el cronograma", emoji: "🗓️", linea: (e) => `${e.campo}: ${e.valor_antes ?? "—"} → ${e.valor_ahora ?? "—"}` },
  { tipo: "nuevo", etiqueta: "Nuevo", titulo: "Procesos nuevos para Soy Proceso", emoji: "🆕", linea: () => "" },
  {
    tipo: "cambio",
    etiqueta: "Cambio",
    titulo: "Cambios en procesos que sigues",
    emoji: "🔄",
    linea: (e) => {
      const campo = e.campo ?? "";
      return `${ETIQUETAS_CAMPO[campo] ?? campo}: ${valorLegible(campo, e.valor_antes)} → ${valorLegible(campo, e.valor_ahora)}`;
    },
  },
  { tipo: "documento", etiqueta: "Documento", titulo: "Documentos nuevos (adendas, respuestas, informes)", emoji: "📎", linea: (e) => e.valor_ahora ?? "" },
];

const pildora = (t: string, fondo = "#EEF2F6", color = "#455A64") =>
  `<span style="background-color:${fondo};color:${color};font-size:12px;font-weight:bold;padding:3px 8px">${escaparHtml(t)}</span>&nbsp; `;

function insignia(iso: string | null | undefined, ahora: Date) {
  if (!iso) return null;
  const horas = (Date.parse(iso) - ahora.getTime()) / 36e5;
  if (horas < 0) return null;
  if (horas < 24) return { texto: `Cierra en ${Math.max(1, Math.round(horas))} h`, fondo: "#FDECEA", color: "#B42318" };
  if (horas < 72) return { texto: `Cierra en ${Math.round(horas / 24)} días`, fondo: "#FFF4E5", color: "#B54708" };
  return { texto: `Cierra en ${Math.round(horas / 24)} días`, fondo: VERDE_CLARO, color: VERDE };
}

const recortar = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

/** SECOP publica muchos textos en MAYÚSCULAS: se pasan a tipo oración para leerlos mejor (y no parecer spam). */
export function oracion(t: string): string {
  const letras = t.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, "");
  const mayus = letras.replace(/[^A-ZÁÉÍÓÚÑ]/g, "").length;
  if (letras.length < 8 || mayus / letras.length < 0.6) return t;
  const bajo = t.toLowerCase();
  return bajo.charAt(0).toUpperCase() + bajo.slice(1);
}

/** Nombres de entidad en mayúsculas → "Empresas Públicas de Caicedonia". */
export function nombrePropio(t: string): string {
  const letras = t.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, "");
  if (letras.length < 4 || letras.replace(/[^A-ZÁÉÍÓÚÑ]/g, "").length / letras.length < 0.6) return t;
  const menores = new Set(["de", "del", "la", "las", "los", "el", "y", "e", "en", "para", "por", "a"]);
  return t
    .toLowerCase()
    .split(/(\s+)/)
    .map((w, i) => (i > 0 && menores.has(w)) || /^\s+$/.test(w) ? w : /^(e\.?s\.?e\.?|s\.?a\.?s\.?|ips|sena|ese)$/.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1))
    .join("");
}

/** Una tarjeta por proceso con sus novedades (un proceso puede tener varias en el mismo aviso). */
function tarjeta(eventos: EventoAviso[], grupo: Grupo, panelUrl: string, ahora: Date): string {
  const e0 = eventos[0];
  const p = e0.secop_procesos;
  const titulo = recortar(oracion((p.descripcion || p.nombre || p.referencia || e0.id_proceso).replace(/\s+/g, " ").trim()), 200);
  const cierre = p.fecha_cierre ?? p.fecha_recepcion_ofertas ?? null;
  const urg = insignia(cierre, ahora);
  const lineas = grupo.tipo === "nuevo" ? [] : eventos.map((e) => grupo.linea(e)).filter(Boolean);
  const enlaceSecop = p.url
    ? `<a href="${escaparHtml(p.url)}" style="${FUENTE}color:${VERDE};font-size:13px">Ver en SECOP II</a>`
    : "";
  return `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFFFF" style="background-color:#FFFFFF;border:1px solid #E3E8EE">
  <tr><td style="padding:16px 18px;${FUENTE}">
    <p style="${FUENTE}font-size:12px;line-height:16px;color:#667085;padding:0">${escaparHtml(nombrePropio(p.entidad ?? "Entidad"))}${p.ciudad ? ` &middot; ${escaparHtml(nombrePropio(p.ciudad))}` : ""}${p.referencia ? ` &middot; ${escaparHtml(p.referencia)}` : ""}</p>
    <p style="${FUENTE}font-size:15px;line-height:21px;font-weight:bold;color:#101828;padding:6px 0 0">${escaparHtml(titulo)}</p>
    ${lineas.map((l) => `<p style="${FUENTE}font-size:13px;line-height:19px;color:#344054;padding:6px 0 0">&bull; ${escaparHtml(l)}</p>`).join("")}
    <p style="${FUENTE}padding:10px 0 0;line-height:26px">${p.modalidad ? pildora(modalidadCorta(p.modalidad), VERDE_CLARO, VERDE) : ""}${p.categoria && CATEGORIAS[p.categoria] ? pildora(CATEGORIAS[p.categoria]) : ""}</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
      <td valign="bottom" style="padding:10px 0 0;${FUENTE}">
        <span style="font-size:11px;color:#667085">PRESUPUESTO</span><br>
        <span style="font-size:20px;font-weight:bold;color:#101828">${cop(p.precio_base)}</span>
      </td>
      <td valign="bottom" align="right" style="padding:10px 0 0;${FUENTE}">
        ${urg ? `<span style="background-color:${urg.fondo};color:${urg.color};font-size:12px;font-weight:bold;padding:3px 8px">${escaparHtml(urg.texto)}</span><br>` : ""}
        <span style="font-size:12px;color:#667085">${escaparHtml(fechaCo(cierre))}</span>
      </td>
    </tr></table>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
      <td style="padding:14px 14px 0 0">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
          <td bgcolor="${VERDE}" style="background-color:${VERDE};padding:10px 18px">
            <a href="${escaparHtml(enlacePanel(panelUrl, e0.id_proceso))}" style="${FUENTE}color:#FFFFFF;font-size:14px;font-weight:bold;text-decoration:none">Abrir en el panel</a>
          </td>
        </tr></table>
      </td>
      <td valign="bottom" style="padding:14px 0 0">${enlaceSecop}</td>
    </tr></table>
  </td></tr>
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="12" style="font-size:12px;line-height:12px">&nbsp;</td></tr></table>`;
}

/** Máximo de tarjetas por correo; el resto queda en "y N más" con enlace al panel. */
export const MAX_TARJETAS = 15;

export function armarAviso(eventos: EventoAviso[], panelUrl: string, ahora = new Date()): AvisoArmado | null {
  if (eventos.length === 0) return null;
  const tg: string[] = ["<b>SECOP · Soy Proceso</b>"];
  const txt: string[] = ["SECOP · Soy Proceso"];
  const bloques: string[] = [];
  let usadas = 0;

  for (const g of GRUPOS) {
    const del = eventos.filter((e) => e.tipo === g.tipo);
    if (!del.length) continue;
    // Agrupa por proceso, en el orden en que llegaron.
    const porProceso = new Map<string, EventoAviso[]>();
    for (const e of del) porProceso.set(e.id_proceso, [...(porProceso.get(e.id_proceso) ?? []), e]);
    const procesos = [...porProceso.values()];

    bloques.push(
      `<p style="${FUENTE}font-size:16px;line-height:22px;font-weight:bold;color:#101828;padding:20px 0 10px">${g.emoji} ${escaparHtml(g.titulo)} <span style="color:#667085;font-weight:normal">(${procesos.length})</span></p>`,
    );
    tg.push("", `${g.emoji} <b>${escaparHtml(g.titulo)} (${procesos.length})</b>`);
    txt.push("", `${g.titulo.toUpperCase()} (${procesos.length})`);

    const visibles = procesos.slice(0, Math.max(0, MAX_TARJETAS - usadas));
    usadas += visibles.length;
    for (const evs of visibles) bloques.push(tarjeta(evs, g, panelUrl, ahora));
    if (procesos.length > visibles.length) {
      bloques.push(`<p style="${FUENTE}font-size:13px;color:#475467;padding:0 0 8px">y ${procesos.length - visibles.length} más en el panel.</p>`);
    }
    for (const evs of procesos) {
      const p = evs[0].secop_procesos;
      const nombre = `${nombrePropio(p.entidad ?? "Entidad")}${p.referencia ? ` (${p.referencia})` : ""}`;
      const detalle = g.tipo === "nuevo"
        ? `${recortar(oracion(p.descripcion ?? ""), 140)} · ${cop(p.precio_base)} · ${modalidadCorta(p.modalidad)}`
        : evs.map((e) => g.linea(e)).join("; ");
      const enlace = enlacePanel(panelUrl, evs[0].id_proceso);
      tg.push(`• <a href="${escaparHtml(enlace)}">${escaparHtml(nombre)}</a>: ${escaparHtml(detalle)}`);
      txt.push(`- ${nombre}: ${detalle}\n  ${enlace}`);
    }
  }

  const partesAsunto = GRUPOS.map((g) => [g, new Set(eventos.filter((e) => e.tipo === g.tipo).map((e) => e.id_proceso)).size] as const)
    .filter(([, n]) => n > 0)
    .map(([g, n]) => `${g.etiqueta} (${n})`);
  const asunto = `[SECOP] ${partesAsunto.join(" · ")}`;
  const resumen = partesAsunto.join(" · ");
  const panel = enlacePanel(panelUrl);
  tg.push("", `<a href="${escaparHtml(panel)}">Abrir el panel de licitaciones</a>`);
  txt.push("", `Panel: ${panel}`);

  const html = envolver(asunto, resumen, bloques.join("\n"), panel);
  return { asunto, html, telegram: tg.join("\n"), texto: txt.join("\n") };
}

/** Estructura común del correo: cabecera verde, cuerpo y botón al panel. */
export function envolver(asunto: string, resumen: string, cuerpo: string, panel: string): string {
  return `<!DOCTYPE html>
<html lang="es" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<title>${escaparHtml(asunto)}</title>
</head>
<body>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F2F4F7" style="background-color:#F2F4F7">
<tr><td align="center" style="padding:24px 12px">
  <table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:640px">
    <tr><td bgcolor="${VERDE}" style="background-color:${VERDE};padding:24px;${FUENTE}">
      <p style="${FUENTE}font-size:12px;letter-spacing:1px;color:${DORADO};font-weight:bold;padding:0">SOY PROCESO &middot; LICITACIONES</p>
      <p style="${FUENTE}font-size:22px;line-height:28px;font-weight:bold;color:#FFFFFF;padding:6px 0 4px">${escaparHtml(resumen)}</p>
      <p style="${FUENTE}font-size:14px;line-height:20px;color:#D5E5E3;padding:0">SECOP II &middot; M&iacute;nima cuant&iacute;a, r&eacute;gimen especial y cotizaciones de riesgo psicosocial, bienestar y talento humano</p>
    </td></tr>
    <tr><td bgcolor="#F9FAFB" style="background-color:#F9FAFB;padding:4px 18px 22px;border:1px solid #E3E8EE">
      ${cuerpo}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="padding:14px 0 0">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
          <td style="border:2px solid ${VERDE};padding:10px 22px">
            <a href="${escaparHtml(panel)}" style="${FUENTE}color:${VERDE};font-size:14px;font-weight:bold;text-decoration:none">Ver todas en el panel</a>
          </td>
        </tr></table>
      </td></tr></table>
      <p align="center" style="${FUENTE}font-size:12px;line-height:18px;color:#667085;padding:20px 0 0">Fuente: datos abiertos de SECOP II (datos.gov.co), con 1 a 3 d&iacute;as de retraso. Aviso autom&aacute;tico de Soy Proceso: solo se env&iacute;a cuando hay novedades.</p>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}

/** Aviso de una sola línea (p. ej. "monitor activado") con el mismo diseño. */
export function avisoSimple(asunto: string, mensaje: string, panelUrl: string): AvisoArmado {
  const panel = enlacePanel(panelUrl);
  const cuerpo = `<p style="${FUENTE}font-size:15px;line-height:22px;color:#101828;padding:20px 0 6px">${escaparHtml(mensaje)}</p>`;
  return {
    asunto,
    html: envolver(asunto, mensaje, cuerpo, panel),
    telegram: `<b>SECOP · Soy Proceso</b>\n${escaparHtml(mensaje)}\n<a href="${escaparHtml(panel)}">Ver en el panel</a>`,
    texto: `${mensaje}\n${panel}`,
  };
}
