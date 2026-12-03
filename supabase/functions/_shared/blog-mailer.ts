// Envío de correos a suscriptores del blog por Amazon SES (SMTP), mismas variables que notify.ts.
import nodemailer from "npm:nodemailer@6";

const env = (k: string) => Deno.env.get(k) ?? "";

export interface CorreoBlog {
  para: string;
  asunto: string;
  html: string;
  texto: string;
  listUnsubscribe?: string; // URL de baja (RFC 8058)
}

export function crearEnvioBlog(pool = false, remitente = "Soy Proceso") {
  const host = env("AWS_SES_SMTP_ENDPOINT");
  const port = Number(env("AWS_SES_SMTP_PORT") || "587");
  const user = env("AWS_SMTP_USER_NAME");
  const pass = env("AWS_SMTP_PASSWORD");
  // Staging/local: LOCAL_SMTP="host:puerto" manda todo a un Mailpit sin autenticación (como notify.ts).
  const local = env("LOCAL_SMTP");
  const desde = env("AWS_SES_SENDER_EMAIL") || env("SECOP_EMAIL_FROM") || (local ? "hola@soyproceso.com" : "");
  if (!local && (!host || !user || !pass || !desde)) return null;
  const [lh, lp] = local.split(":");
  const transporte = local
    ? nodemailer.createTransport({ host: lh, port: Number(lp || 1025), secure: false, ignoreTLS: true })
    : nodemailer.createTransport({
      host, port, secure: port === 465, auth: { user, pass },
      ...(pool ? { pool: true, maxConnections: 3, maxMessages: 100 } : {}),
    });
  return {
    async enviar(c: CorreoBlog): Promise<string | null> {
      try {
        await transporte.sendMail({
          from: `${remitente} <${desde}>`,
          to: c.para,
          subject: c.asunto,
          html: c.html,
          text: c.texto,
          headers: c.listUnsubscribe
            ? { "List-Unsubscribe": `<${c.listUnsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }
            : undefined,
        });
        return null;
      } catch (e) {
        return e instanceof Error ? e.message : String(e);
      }
    },
    cerrar() { transporte.close?.(); },
  };
}
