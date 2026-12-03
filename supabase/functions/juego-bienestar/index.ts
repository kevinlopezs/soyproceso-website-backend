// Juego /juego-bienestar ("Operación Tanque Lleno"): registra cada partida (invitado o registrado, con UTM y respuestas)
// y envía el diagnóstico personalizado por correo a quien está registrado.
// Acciones (POST JSON, campo "action"):
//   iniciar   → { utm_*, referrer, lead_token?, empezar? }  crea la partida al abrir la página (visita);
//               con empezar=true (jugar de nuevo) queda empezada. Devuelve { partida_id, registrado }.
//   empezar   → { partida_id }                    clic en "Empezar a jugar".
//   evento    → { partida_id, tipo, metodo? }     pasos del registro del invitado: tipo "modal" (vio el modal)
//               o "registro_pedido" (pidió el código o abrió Google; metodo "email" | "google").
//   responder → { partida_id, caso, letra }       guarda la respuesta; el servidor recalcula puntos y salud.
//   finalizar → { partida_id, lead_token? }       cierra la partida; si hay lead válido, envía el diagnóstico.
//   vincular  → { partida_id, lead_token }        tras registrarse en el modal: enlaza la partida y envía el diagnóstico.
// lead_token es el que devuelve blog-lead-capture al registrarse (Google o correo); no se guarda el correo en el navegador.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.7";
import { escapar, notificar } from "../_shared/notify.ts";
import { crearEnvioBlog } from "../_shared/blog-mailer.ts";
import { texto } from "../_shared/blog-utils.ts";
import { calcular, compromiso, recomendaciones, respuestaDe, type Respuesta, TOTAL_CASOS } from "../_shared/juego-bienestar.ts";
import { asuntoDiagnostico, diagnosticoHtml, diagnosticoTexto } from "../_shared/templates/juego-diagnostico.ts";
import { JUEGO } from "../_shared/juego-bienestar-casos.ts";

const env = (k: string) => Deno.env.get(k) ?? "";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const responder = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Cada visita crea una partida: el límite deja jugar a una oficina entera detrás de la misma IP.
const MAX_PARTIDAS_HORA_IP = 120;
const SITIO = (env("SITIO_URL") || "https://www.soyproceso.com").replace(/\/$/, "");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// deno-lint-ignore no-explicit-any
type Sb = any;
interface Suscriptor {
  id: string;
  email: string;
  full_name: string | null;
  status: string;
  unsubscribe_token: string;
}

const uuid = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : null);

async function hashIp(req: Request): Promise<string | null> {
  const ip = req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (!ip) return null;
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`juego:${ip}`));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function suscriptorPorToken(sb: Sb, token: unknown): Promise<Suscriptor | null> {
  const t = uuid(token);
  if (!t) return null;
  const { data } = await sb.from("blog_subscribers").select("id,email,full_name,status,unsubscribe_token").eq("lead_token", t).maybeSingle();
  return data && data.status !== "pending_verification" ? (data as Suscriptor) : null;
}

const enmascarar = (email: string) => {
  const [u, d] = email.split("@");
  return `${u.slice(0, 1)}${"•".repeat(Math.max(2, Math.min(6, u.length - 1)))}@${d}`;
};

// Envía el diagnóstico una sola vez por partida. Un fallo del correo no rompe el juego: queda en email_error.
async function enviarDiagnostico(sb: Sb, partida: Record<string, any>, sub: Suscriptor): Promise<boolean> {
  if (partida.email_enviado_at) return true;
  if (!partida.completed_at || !partida.estado_final) return false;
  if (sub.status === "unsubscribed") {
    await sb.from("juego_partidas").update({ email_error: "Suscriptor dado de baja" }).eq("id", partida.id);
    return false;
  }
  const respuestas = partida.respuestas as Respuesta[];
  const datos = {
    nombre: sub.full_name,
    estado: partida.estado_final,
    billetera: partida.billetera,
    salud: partida.salud,
    respuestas,
    recomendaciones: recomendaciones(respuestas),
    compromiso: compromiso(respuestas),
    urlJuego: `${SITIO}/juego-bienestar?utm_source=diagnostico&utm_medium=email&utm_campaign=juego-bienestar`,
    urlWhatsapp: "https://wa.me/573186392462?text=" + encodeURIComponent("Hola, jugué Operación Tanque Lleno y quiero llevar el taller a mi equipo"),
    urlBaja: `${env("SUPABASE_URL")}/functions/v1/blog-email-track?e=unsub&t=${sub.unsubscribe_token}`,
  };
  const envio = crearEnvioBlog();
  const err = envio
    ? await envio.enviar({ para: sub.email, asunto: asuntoDiagnostico(datos.estado), html: diagnosticoHtml(datos), texto: diagnosticoTexto(datos), listUnsubscribe: datos.urlBaja })
    : "Correo sin configurar";
  if (err) {
    console.error("Diagnóstico no enviado:", err);
    await sb.from("juego_partidas").update({ email_error: err.slice(0, 300), updated_at: new Date().toISOString() }).eq("id", partida.id);
    return false;
  }
  await sb.from("juego_partidas").update({ email_enviado_at: new Date().toISOString(), email_error: null, updated_at: new Date().toISOString() }).eq("id", partida.id);
  await sb.from("blog_subscriber_events").insert({
    subscriber_id: sub.id, type: "game_result", post_id: null,
    meta: { slug: "juego-bienestar", partida_id: partida.id, estado: partida.estado_final, respuestas: respuestas.map((r) => r.letra).join("") },
  });
  await avisarEquipo(partida, sub);
  return true;
}

async function avisarEquipo(partida: Record<string, any>, sub: Suscriptor) {
  try {
    const estado = JUEGO.estados[partida.estado_final as keyof typeof JUEGO.estados].nombre;
    const utm = [partida.utm_source, partida.utm_medium, partida.utm_campaign].filter(Boolean).join(" / ") || "directo";
    const letras = (partida.respuestas as Respuesta[]).map((r) => `${r.caso}${r.letra}`).join(" ");
    const quien = `${sub.full_name ? sub.full_name + " · " : ""}${sub.email}`;
    const tipo = partida.registrado_en_juego ? "Nuevo lead desde el juego" : "Suscriptor jugó el juego";
    await notificar({
      asunto: `${tipo}: ${estado}`,
      remitente: "Juego Soy Proceso",
      html: `<p><b>${tipo}</b></p><p>${escapar(quien)}</p><p>Estado: <b>${escapar(estado)}</b> · Respuestas: ${escapar(letras)}</p><p>Origen: ${escapar(utm)}</p>`,
      telegram: `🎮 <b>${tipo}</b>\n${escapar(quien)}\nEstado: ${escapar(estado)} · ${escapar(letras)}\nOrigen: ${escapar(utm)}`,
      texto: `${tipo}: ${quien} · ${estado} · ${letras} · ${utm}`,
    });
  } catch (e) {
    console.error("avisarEquipo:", e);
  }
}

async function cargar(sb: Sb, id: unknown) {
  const pid = uuid(id);
  if (!pid) return null;
  const { data } = await sb.from("juego_partidas").select("*").eq("id", pid).maybeSingle();
  return data as Record<string, any> | null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return responder({ error: "Método no permitido" }, 405);

  let d: Record<string, unknown>;
  try {
    d = await req.json();
  } catch {
    return responder({ error: "JSON inválido" }, 400);
  }
  const sb = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));

  try {
    // ------------------------------------------------------------- iniciar
    if (d.action === "iniciar") {
      const ipHash = await hashIp(req);
      if (ipHash) {
        const hace1h = new Date(Date.now() - 3600_000).toISOString();
        const { count } = await sb.from("juego_partidas").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", hace1h);
        if ((count ?? 0) >= MAX_PARTIDAS_HORA_IP) return responder({ error: "Demasiadas partidas. Intenta más tarde." }, 429);
      }
      const sub = await suscriptorPorToken(sb, d.lead_token);
      const { data, error } = await sb.from("juego_partidas").insert({
        utm_source: texto(d.utm_source, 120), utm_medium: texto(d.utm_medium, 120), utm_campaign: texto(d.utm_campaign, 160),
        utm_term: texto(d.utm_term, 160), utm_content: texto(d.utm_content, 160), referrer: texto(d.referrer, 500),
        user_agent: texto(req.headers.get("user-agent"), 300), ip_hash: ipHash,
        subscriber_id: sub?.id ?? null, registrado_al_iniciar: Boolean(sub),
        empezo_at: d.empezar === true ? new Date().toISOString() : null,
      }).select("id").single();
      if (error) throw new Error(`insert partida: ${error.message}`);
      return responder({ partida_id: data.id, registrado: Boolean(sub), nombre: sub?.full_name ?? null });
    }

    const partida = await cargar(sb, d.partida_id);
    if (!partida) return responder({ error: "Partida no encontrada" }, 404);

    // -------------------------------------------------------------- empezar
    if (d.action === "empezar") {
      if (!partida.empezo_at) {
        await sb.from("juego_partidas").update({ empezo_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", partida.id);
      }
      return responder({ ok: true });
    }

    // --------------------------------------------------------------- evento
    if (d.action === "evento") {
      const ahora = new Date().toISOString();
      if (d.tipo === "modal" && !partida.modal_visto_at) {
        await sb.from("juego_partidas").update({ modal_visto_at: ahora, updated_at: ahora }).eq("id", partida.id);
      } else if (d.tipo === "registro_pedido" && !partida.registro_pedido_at) {
        const metodo = d.metodo === "google" || d.metodo === "email" ? d.metodo : null;
        await sb.from("juego_partidas").update({ registro_pedido_at: ahora, registro_metodo: metodo, updated_at: ahora }).eq("id", partida.id);
      } else if (d.tipo !== "modal" && d.tipo !== "registro_pedido") {
        return responder({ error: "Evento desconocido" }, 422);
      }
      return responder({ ok: true });
    }

    // ------------------------------------------------------------ responder
    if (d.action === "responder") {
      if (partida.completed_at) return responder({ error: "La partida ya terminó" }, 409);
      const respuestas = partida.respuestas as Respuesta[];
      const caso = Number(d.caso);
      // Idempotente: si ya respondió este caso (reintento de red), se devuelve el marcador actual.
      if (respuestas.some((r) => r.caso === caso)) return responder({ ok: true, ...calcular(respuestas) });
      if (caso !== respuestas.length + 1) return responder({ error: "Caso fuera de orden" }, 409);
      const r = respuestaDe(caso, String(d.letra ?? ""));
      if (!r) return responder({ error: "Respuesta inválida" }, 422);
      const nuevas = [...respuestas, r];
      const m = calcular(nuevas);
      const ahora = new Date().toISOString();
      await sb.from("juego_partidas").update({
        respuestas: nuevas, billetera: m.billetera, salud: m.salud, updated_at: ahora, empezo_at: partida.empezo_at ?? ahora,
      }).eq("id", partida.id);
      return responder({ ok: true, ...m });
    }

    // ------------------------------------------------- finalizar / vincular
    if (d.action === "finalizar" || d.action === "vincular") {
      const respuestas = partida.respuestas as Respuesta[];
      if (respuestas.length < TOTAL_CASOS) return responder({ error: "Faltan respuestas" }, 409);
      if (!partida.completed_at) {
        const m = calcular(respuestas);
        const ahora = new Date().toISOString();
        await sb.from("juego_partidas").update({ estado_final: m.estado, billetera: m.billetera, salud: m.salud, completed_at: ahora, updated_at: ahora }).eq("id", partida.id);
        Object.assign(partida, { estado_final: m.estado, billetera: m.billetera, salud: m.salud, completed_at: ahora });
      }

      let sub = await suscriptorPorToken(sb, d.lead_token);
      if (d.action === "vincular" && !sub) return responder({ error: "Registro no válido" }, 422);
      if (sub && partida.subscriber_id !== sub.id) {
        const cambios: Record<string, unknown> = { subscriber_id: sub.id, updated_at: new Date().toISOString() };
        if (d.action === "vincular" && !partida.registrado_al_iniciar) cambios.registrado_en_juego = true;
        await sb.from("juego_partidas").update(cambios).eq("id", partida.id);
        Object.assign(partida, cambios);
      }
      if (!sub && partida.subscriber_id) {
        const { data } = await sb.from("blog_subscribers").select("id,email,full_name,status,unsubscribe_token").eq("id", partida.subscriber_id).maybeSingle();
        sub = data as Suscriptor | null;
      }

      const enviado = sub ? await enviarDiagnostico(sb, partida, sub) : false;
      return responder({
        ok: true,
        estado: partida.estado_final,
        billetera: partida.billetera,
        salud: partida.salud,
        registrado: Boolean(sub),
        enviado,
        correo: sub && enviado ? enmascarar(sub.email) : null,
      });
    }

    return responder({ error: "Acción desconocida" }, 400);
  } catch (e) {
    console.error("juego-bienestar:", e);
    return responder({ error: "Error interno" }, 500);
  }
});
