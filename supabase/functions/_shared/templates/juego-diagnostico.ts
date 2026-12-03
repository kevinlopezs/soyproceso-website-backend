// Correo con el diagnóstico personalizado del juego /juego-bienestar ("Operación Tanque Lleno").
// HTML con tablas y estilos en línea (Gmail/Outlook), mismo marco que los correos del blog.
import { escapar } from "../notify.ts";
import { DORADO, marco, MUTED, VERDE } from "./blog-newsletter.ts";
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

export function diagnosticoHtml(d: DatosDiagnostico): string {
  const e = JUEGO.estados[d.estado];
  const col = COLOR_ESTADO[d.estado];
  const saludo = d.nombre ? `Hola ${escapar(d.nombre.split(" ")[0])},` : "Hola,";

  const decisiones = d.respuestas.map((r) => {
    const { caso, opcion: o } = opcion(r);
    const p = PILL[r.calidad];
    return `<tr><td style="padding:0 32px 12px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e5e7eb;border-radius:14px;"><tr><td style="padding:14px 16px;">
<p style="margin:0 0 4px;font-size:12px;color:${MUTED};">${escapar(caso.hora)} · ${escapar(caso.titulo)}</p>
<p style="margin:0 0 8px;font-size:14px;line-height:21px;color:#4b5563;">${escapar(caso.escenario)}</p>
<p style="margin:0 0 8px;font-size:15px;line-height:22px;color:#111827;"><b>Elegiste ${escapar(r.letra)}:</b> ${escapar(o.texto)}</p>
<span style="display:inline-block;background:${p.fondo};color:${p.texto};font-size:12px;font-weight:bold;padding:3px 10px;border-radius:999px;">${p.etiqueta} · ${r.delta > 0 ? "+" : ""}${r.delta} salud · −${r.costo} pts</span>
<p style="margin:10px 0 0;font-size:14px;line-height:21px;color:#374151;">${escapar(o.nota)}</p>
</td></tr></table></td></tr>`;
  }).join("\n");

  const recs = d.recomendaciones.map((r) => `<tr><td style="padding:0 32px 14px;">
<p style="margin:0 0 6px;font-size:16px;font-weight:bold;color:${VERDE};">${escapar(r.titulo)}</p>
<ul style="margin:0;padding-left:20px;font-size:15px;line-height:23px;color:#374151;">${r.acciones.map((a) => `<li style="margin:0 0 4px;">${escapar(a)}</li>`).join("")}</ul>
</td></tr>`).join("\n");

  const cuerpo = `<tr><td style="padding:34px 32px 8px;">
<span style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapar(e.subtitulo)}</span>
<p style="margin:0 0 6px;font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:${DORADO};font-weight:bold;">Operación Tanque Lleno · Tu diagnóstico</p>
<p style="margin:0 0 14px;font-size:16px;line-height:25px;color:#374151;">${saludo} gracias por jugar. Este es el balance de tu jornada y lo que te recomendamos para esta semana.</p>
</td></tr>
<tr><td style="padding:0 32px 22px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${col.fondo};border-radius:16px;"><tr><td style="padding:22px 24px;">
<p style="margin:0 0 6px;font-size:22px;line-height:28px;font-weight:bold;color:#ffffff;">${escapar(e.titulo)}</p>
<p style="margin:0;font-size:15px;line-height:22px;color:#ffffff;">${escapar(e.subtitulo)}</p>
</td></tr></table></td></tr>
<tr><td style="padding:0 32px 22px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td width="50%" style="padding-right:6px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:14px;"><tr><td style="padding:14px 16px;">
<p style="margin:0;font-size:12px;color:${MUTED};text-transform:uppercase;letter-spacing:1px;">Billetera de energía</p>
<p style="margin:4px 0 0;font-size:26px;font-weight:bold;color:#111827;">${d.billetera} pts</p></td></tr></table></td>
<td width="50%" style="padding-left:6px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${col.suave};border-radius:14px;"><tr><td style="padding:14px 16px;">
<p style="margin:0;font-size:12px;color:${col.texto};text-transform:uppercase;letter-spacing:1px;">Estado real</p>
<p style="margin:4px 0 0;font-size:20px;font-weight:bold;color:${col.texto};">${escapar(e.nombre)}</p></td></tr></table></td>
</tr></table></td></tr>
<tr><td style="padding:0 32px 24px;"><p style="margin:0;font-size:15px;line-height:23px;color:#374151;border-left:4px solid ${DORADO};padding-left:14px;">${escapar(e.insight)}</p></td></tr>
<tr><td style="padding:4px 32px 12px;border-top:1px solid #e5e7eb;"><p style="margin:20px 0 0;font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:${DORADO};font-weight:bold;">Tus decisiones del día</p></td></tr>
${decisiones}
<tr><td style="padding:10px 32px 12px;border-top:1px solid #e5e7eb;"><p style="margin:20px 0 0;font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:${DORADO};font-weight:bold;">Tus recomendaciones</p></td></tr>
${recs}
<tr><td style="padding:6px 32px 24px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f0f7f6;border-radius:16px;"><tr><td style="padding:20px 22px;">
<p style="margin:0 0 6px;font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:${VERDE};font-weight:bold;">Tu compromiso de esta semana</p>
<p style="margin:0;font-size:17px;line-height:25px;color:#111827;font-weight:bold;">«${escapar(d.compromiso)}»</p>
</td></tr></table></td></tr>
<tr><td style="padding:0 32px 30px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ecfdf5;border-radius:16px;"><tr><td style="padding:24px 24px 26px;text-align:center;">
<p style="margin:0 0 6px;font-size:18px;line-height:24px;font-weight:bold;color:${VERDE};">¿Quieres llevar este taller a tu equipo?</p>
<p style="margin:0 0 16px;font-size:15px;line-height:22px;color:#374151;">Hacemos talleres de autocuidado, batería de riesgo psicosocial e intervención para empresas. Escríbenos y te orientamos.</p>
<a href="${d.urlWhatsapp}" style="display:inline-block;background:#25d366;color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;padding:14px 28px;border-radius:999px;">Escribir por WhatsApp</a>
<p style="margin:14px 0 0;font-size:14px;"><a href="${d.urlJuego}" style="color:${VERDE};font-weight:bold;">Volver a jugar o compartir el juego</a></p>
</td></tr></table></td></tr>
<tr><td style="padding:0 32px 28px;font-size:15px;line-height:23px;color:#374151;">Un abrazo,<br><b style="color:${VERDE};">Equipo Soy Proceso</b><br><span style="color:${MUTED};">Basado en «Sé tu mejor versión en el trabajo», de la Psi. Esp. Catalina Bernal</span></td></tr>`;
  const pie = `Recibes este correo porque jugaste Operación Tanque Lleno en soyproceso.com y te registraste para ver tus resultados. Tus datos se tratan conforme a la Ley 1581 de 2012. Este juego es una herramienta educativa y no reemplaza una evaluación profesional.<br>
<a href="${d.urlBaja}" style="color:${MUTED};text-decoration:underline;">Darme de baja</a>`;
  return marco(cuerpo, pie);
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
