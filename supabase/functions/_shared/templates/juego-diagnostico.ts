// Correo con el diagnóstico personalizado del juego /juego-bienestar ("Operación Tanque Lleno").
// HTML con tablas y estilos en línea (Gmail/Outlook), mismo marco que los correos del blog.
import { escapar } from "../notify.ts";
import { DORADO, MUTED, VERDE } from "./blog-newsletter.ts";
import { JUEGO } from "../juego-bienestar-casos.ts";
import type { Estado, Recomendacion, Respuesta } from "../juego-bienestar.ts";

export interface DatosDiagnostico {
  nombre: string | null;
  estado: Estado;
  billetera: number;
  salud: number;
  respuestas: Respuesta[];
  recomendaciones: Recomendacion[];
  compromiso: string;
  urlJuego: string;
  urlWhatsapp: string;
  urlBaja: string;
}

const COLOR_ESTADO: Record<Estado, { fondo: string; suave: string; texto: string }> = {
  best: { fondo: "#2e8b67", suave: "#e6f2ec", texto: "#1f6b4f" },
  ana: { fondo: "#d97706", suave: "#fef3c7", texto: "#92400e" },
  pablo: { fondo: "#be123c", suave: "#ffe4e6", texto: "#9f1239" },
};
const PILL: Record<Respuesta["calidad"], { fondo: string; texto: string; etiqueta: string }> = {
  healthy: { fondo: "#e6f2ec", texto: "#1f6b4f", etiqueta: "Recarga" },
  warning: { fondo: "#fef3c7", texto: "#92400e", etiqueta: "Alerta" },
  toxic: { fondo: "#ffe4e6", texto: "#9f1239", etiqueta: "Desgasta" },
};

const opcion = (r: Respuesta) => {
  const c = JUEGO.casos.find((x) => x.id === r.caso)!;
  return { caso: c, opcion: c.opciones.find((o) => o.letra === r.letra)! };
};

export function asuntoDiagnostico(estado: Estado): string {
  return { best: "Tu diagnóstico: estás en tu mejor versión 🔋", ana: "Tu diagnóstico: alerta de fatiga normal ⚠️", pablo: "Tu diagnóstico: tu tanque está en rojo 🔴" }[estado];
}

// Marco propio del diagnóstico: igual al de los correos del blog, pero pensado para puntuar mejor en
// los verificadores de compatibilidad (Mailpit HTML Check / caniemail): sin estilos en <body>, sin
// overflow, colores con bgcolor, separación con padding en vez de margin y negritas con <b>.
const FUENTE = "font-family:Arial,Helvetica,sans-serif;";
const txt = (estilo: string, contenido: string) => `<div style="${FUENTE}${estilo}">${contenido}</div>`;
const eyebrow = (texto: string, color: string, extra = "") =>
  txt(`font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:${color};${extra}`, `<b>${texto}</b>`);
const caja = (fondo: string, radio: number, padding: string, contenido: string, borde = "") =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${fondo}" style="background-color:${fondo};border-radius:${radio}px;${borde}"><tr><td style="padding:${padding};">${contenido}</td></tr></table>`;

function marcoJuego(contenido: string, pie: string, preheader: string): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tu diagnóstico · Soy Proceso</title></head>
<body>
<div style="display:none;">${preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f3f5f4" style="background-color:#f3f5f4;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:16px;">
<tr><td bgcolor="${VERDE}" style="background-color:${VERDE};padding:22px 32px;border-radius:16px 16px 0 0;">${txt("font-size:20px;color:#ffffff;letter-spacing:.3px;", "<b>Soy Proceso</b>")}</td></tr>
<tr><td bgcolor="${DORADO}" height="4" style="background-color:${DORADO};line-height:4px;font-size:0;">&nbsp;</td></tr>
${contenido}
<tr><td style="padding:20px 32px 28px;border-top:1px solid #e5e7eb;">${txt("font-size:12px;line-height:18px;color:#6b7280;", pie)}</td></tr>
</table></td></tr></table></body></html>`;
}

export function diagnosticoHtml(d: DatosDiagnostico): string {
  const e = JUEGO.estados[d.estado];
  const col = COLOR_ESTADO[d.estado];
  const saludo = d.nombre ? `Hola ${escapar(d.nombre.split(" ")[0])},` : "Hola,";

  const decisiones = d.respuestas.map((r) => {
    const { caso, opcion: o } = opcion(r);
    const p = PILL[r.calidad];
    return `<tr><td style="padding:0 32px 12px;">${caja("#ffffff", 14, "14px 16px",
      txt(`font-size:12px;color:${MUTED};padding-bottom:4px;`, `${escapar(caso.hora)} · ${escapar(caso.titulo)}`) +
      txt("font-size:14px;line-height:21px;color:#4b5563;padding-bottom:8px;", escapar(caso.escenario)) +
      txt("font-size:15px;line-height:22px;color:#111827;padding-bottom:8px;", `<b>Elegiste ${escapar(r.letra)}:</b> ${escapar(o.texto)}`) +
      `<span style="display:inline-block;background-color:${p.fondo};color:${p.texto};font-size:12px;padding:3px 10px;border-radius:999px;${FUENTE}"><b>${p.etiqueta} · ${r.delta > 0 ? "+" : ""}${r.delta} salud · −${r.costo} pts</b></span>` +
      txt("font-size:14px;line-height:21px;color:#374151;padding-top:10px;", escapar(o.nota)),
      "border:1px solid #e5e7eb;")}</td></tr>`;
  }).join("\n");

  const recs = d.recomendaciones.map((r) => `<tr><td style="padding:0 32px 14px;">
${txt(`font-size:16px;color:${VERDE};padding-bottom:6px;`, `<b>${escapar(r.titulo)}</b>`)}
<ul style="margin:0;padding-left:20px;${FUENTE}font-size:15px;line-height:23px;color:#374151;">${r.acciones.map((a) => `<li style="padding-bottom:4px;">${escapar(a)}</li>`).join("")}</ul>
</td></tr>`).join("\n");

  const cuerpo = `<tr><td style="padding:34px 32px 8px;">
${eyebrow("Operación Tanque Lleno · Tu diagnóstico", DORADO, "padding-bottom:6px;")}
${txt("font-size:16px;line-height:25px;color:#374151;padding-bottom:14px;", `${saludo} gracias por jugar. Este es el balance de tu jornada y lo que te recomendamos para esta semana.`)}
</td></tr>
<tr><td style="padding:0 32px 22px;">${caja(col.fondo, 16, "22px 24px",
    txt("font-size:22px;line-height:28px;color:#ffffff;padding-bottom:6px;", `<b>${escapar(e.titulo)}</b>`) +
    txt("font-size:15px;line-height:22px;color:#ffffff;", escapar(e.subtitulo)))}</td></tr>
<tr><td style="padding:0 32px 22px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td width="50%" valign="top" style="padding-right:6px;">${caja("#f9fafb", 14, "14px 16px",
    txt(`font-size:12px;color:${MUTED};text-transform:uppercase;letter-spacing:1px;`, "Billetera de energía") +
    txt("font-size:26px;color:#111827;padding-top:4px;", `<b>${d.billetera} pts</b>`), "border:1px solid #e5e7eb;")}</td>
<td width="50%" valign="top" style="padding-left:6px;">${caja(col.suave, 14, "15px 16px",
    txt(`font-size:12px;color:${col.texto};text-transform:uppercase;letter-spacing:1px;`, "Estado real") +
    txt(`font-size:20px;color:${col.texto};padding-top:4px;`, `<b>${escapar(e.nombre)}</b>`))}</td>
</tr></table></td></tr>
<tr><td style="padding:0 32px 24px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td width="4" bgcolor="${DORADO}" style="background-color:${DORADO};"></td><td style="padding-left:14px;">${txt("font-size:15px;line-height:23px;color:#374151;", escapar(e.insight))}</td></tr></table></td></tr>
<tr><td style="padding:24px 32px 12px;border-top:1px solid #e5e7eb;">${eyebrow("Tus decisiones del día", DORADO)}</td></tr>
${decisiones}
<tr><td style="padding:30px 32px 12px;border-top:1px solid #e5e7eb;">${eyebrow("Tus recomendaciones", DORADO)}</td></tr>
${recs}
<tr><td style="padding:6px 32px 24px;">${caja("#f0f7f6", 16, "20px 22px",
    eyebrow("Tu compromiso de esta semana", VERDE, "padding-bottom:6px;") +
    txt("font-size:17px;line-height:25px;color:#111827;", `<b>«${escapar(d.compromiso)}»</b>`))}</td></tr>
<tr><td style="padding:0 32px 30px;">${caja("#ecfdf5", 16, "24px 24px 26px",
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">` +
    txt(`font-size:18px;line-height:24px;color:${VERDE};padding-bottom:6px;`, "<b>¿Quieres llevar este taller a tu equipo?</b>") +
    txt("font-size:15px;line-height:22px;color:#374151;padding-bottom:16px;", "Hacemos talleres de autocuidado, batería de riesgo psicosocial e intervención para empresas. Escríbenos y te orientamos.") +
    `<a href="${d.urlWhatsapp}" style="display:inline-block;background-color:#25d366;color:#ffffff;text-decoration:none;font-size:16px;padding:14px 28px;border-radius:999px;${FUENTE}"><b>Escribir por WhatsApp</b></a>` +
    txt("font-size:14px;padding-top:14px;", `<a href="${d.urlJuego}" style="color:${VERDE};"><b>Volver a jugar o compartir el juego</b></a>`) +
    `</td></tr></table>`)}</td></tr>
<tr><td style="padding:0 32px 28px;">${txt("font-size:15px;line-height:23px;color:#374151;", `Un abrazo,<br><b style="color:${VERDE};">Equipo Soy Proceso</b><br><span style="color:${MUTED};">Basado en «Sé tu mejor versión en el trabajo», de la Psi. Esp. Catalina Bernal</span>`)}</td></tr>`;
  const pie = `Recibes este correo porque jugaste Operación Tanque Lleno en soyproceso.com y te registraste para ver tus resultados. Tus datos se tratan conforme a la Ley 1581 de 2012. Este juego es una herramienta educativa y no reemplaza una evaluación profesional.<br>
<a href="${d.urlBaja}" style="color:${MUTED};">Darme de baja</a>`;
  return marcoJuego(cuerpo, pie, escapar(e.subtitulo));
}

export function diagnosticoTexto(d: DatosDiagnostico): string {
  const e = JUEGO.estados[d.estado];
  const partes = [
    `Operación Tanque Lleno - Tu diagnóstico`,
    `${d.nombre ? `Hola ${d.nombre.split(" ")[0]},` : "Hola,"} gracias por jugar.`,
    `${e.titulo}\n${e.subtitulo}\nBilletera: ${d.billetera} pts · Estado real: ${e.nombre}\n${e.insight}`,
    "Tus decisiones del día:\n" + d.respuestas.map((r) => {
      const { caso, opcion: o } = opcion(r);
      return `- ${caso.hora} ${caso.titulo}\n  ${caso.escenario}\n  Elegiste ${r.letra}: ${o.texto} (${PILL[r.calidad].etiqueta}). ${o.nota}`;
    }).join("\n"),
    "Tus recomendaciones:\n" + d.recomendaciones.map((r) => `${r.titulo}\n${r.acciones.map((a) => `  - ${a}`).join("\n")}`).join("\n"),
    `Tu compromiso de esta semana: «${d.compromiso}»`,
    `¿Quieres llevar este taller a tu equipo? Escríbenos por WhatsApp: ${d.urlWhatsapp}`,
    `Volver a jugar: ${d.urlJuego}`,
    `Darme de baja: ${d.urlBaja}`,
  ];
  return partes.join("\n\n");
}
