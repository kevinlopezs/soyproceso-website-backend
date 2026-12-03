// deno-lint-ignore-file
// Analiza con IA (Gemini por defecto, DeepSeek opcional) todos los documentos de una licitación.
//
// Cada llamada hace UN paso (las edge functions tienen tope de ~150 s), y la app va llamando hasta
// que el análisis queda `listo` o con `error`, mostrando el progreso:
//   { "id_proceso": "CO1.REQ.x" }   → crea el análisis (o retoma el que está en curso) y lista los documentos.
//   { "analisis_id": "<uuid>" }     → procesa el siguiente documento; si ya no hay, hace la síntesis final.
// Solo la puede llamar el admin de Soy Proceso (profiles.role = 'admin').
//
// Por documento: se baja de SECOP (con User-Agent de navegador) y se pide a la IA un resumen en JSON
// (PDF directo; Word/Excel/PowerPoint se convierten a texto). Los .zip se abren y se analiza cada archivo
// de adentro. Si secop-sync ya bajó el archivo al bucket privado, se lee de ahí (no depende de SECOP).
// La síntesis final cruza todo con el perfil de Soy Proceso y con la competencia (ofertas publicadas en
// datos abiertos e informes de evaluación).

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { unzipSync } from "npm:fflate@0.8.2";
import { esAdmin } from "../_shared/admin.ts";
import { PERFIL_SOY_PROCESO } from "../_shared/soyproceso-perfil.ts";
import {
  esArchivoUtil,
  esZip,
  mensajeSintesis,
  mensajeSintesisCompetencia,
  type ModoAnalisis,
  normalizarResultado,
  normalizarResultadoCompetencia,
  PROMPT_DOCUMENTO,
  PROMPT_DOCUMENTO_COMPETENCIA,
  PROMPT_SINTESIS,
  PROMPT_SINTESIS_COMPETENCIA,
} from "../_shared/analisis-ia.ts";
import {
  type Acumulado,
  costoIa,
  esErrorFatalIa,
  formatoAnalizable,
  iaConfigurada,
  modeloIa,
  proveedorIa,
  resumirArchivo as resumirConIa,
  sintetizar as sintetizarConIa,
} from "../_shared/ia.ts";

const env = (k: string) => Deno.env.get(k) ?? "";
const UA_NAVEGADOR =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129 Safari/537.36";
// DeepSeek acepta PDF de hasta 100 MB; 60 MB cubre los escaneos grandes de SECOP sin pasarse de la memoria de la función.
const MAX_DESCARGA = 60 * 1024 * 1024;
const MAX_ENTRADA_ZIP = 12 * 1024 * 1024;
const MAX_ARCHIVOS_ZIP = 6;
const PRESUPUESTO_PASO_MS = 100_000; // lo que falta de los ~150 s se deja para guardar y responder
const BLOQUEO_MS = 150_000;
const RETOMAR_TRAS_MS = 10 * 60_000;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

async function usuarioAutorizado(req: Request, db: SupabaseClient): Promise<string | null> {
  const auth = req.headers.get("Authorization");
  if (!(await esAdmin(db, auth))) return null;
  const { data } = await db.auth.getUser((auth ?? "").replace(/^Bearer\s+/i, ""));
  return data.user?.id ?? "";
}

const estado = (a: Record<string, any>) => ({
  analisis_id: a.id,
  estado: a.estado,
  total: a.total_documentos,
  hechos: a.documentos_hechos,
  actual: a.documento_actual,
  error: a.error,
  modo: a.modo ?? "oportunidad",
});

// ── Iniciar ──────────────────────────────────────────────────────────────────────────────────
/** Si no se pide un modo: proceso cerrado y con oferentes publicados → competencia; el resto → oportunidad. */
function elegirModo(pedido: unknown, p: Record<string, any>): ModoAnalisis {
  if (pedido === "competencia" || pedido === "oportunidad") return pedido;
  const cierre = p.fecha_cierre ?? p.fecha_recepcion_ofertas;
  const cerrado = p.es_competencia || (cierre && Date.parse(cierre) <= Date.now());
  return cerrado && (p.total_oferentes > 0 || p.adjudicado) ? "competencia" : "oportunidad";
}

async function iniciar(db: SupabaseClient, idProceso: string, userId: string, modoPedido?: unknown) {
  const { data: proceso } = await db.from("secop_procesos").select("id_proceso, fecha_cierre, fecha_recepcion_ofertas, total_oferentes, adjudicado, es_competencia").eq("id_proceso", idProceso).maybeSingle();
  if (!proceso) return json({ error: "proceso_no_encontrado" }, 404);
  const modo = elegirModo(modoPedido, proceso);

  // Si ya hay uno en curso y reciente, se retoma en vez de duplicar (y de gastar de más).
  const { data: enCurso } = await db
    .from("secop_analisis")
    .select("*")
    .eq("id_proceso", idProceso)
    .eq("modo", modo)
    .in("estado", ["pendiente", "procesando"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (enCurso && Date.now() - Date.parse(enCurso.updated_at) < RETOMAR_TRAS_MS) return json(estado(enCurso));

  // Si el último análisis falló en la síntesis final (los documentos ya estaban leídos), se reintenta solo eso:
  // no se vuelven a leer ni a pagar los documentos.
  const { data: fallido } = await db
    .from("secop_analisis")
    .select("*")
    .eq("id_proceso", idProceso)
    .eq("modo", modo)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (fallido?.estado === "error") {
    const { count: pendientes } = await db.from("secop_analisis_docs").select("id", { count: "exact", head: true }).eq("analisis_id", fallido.id).eq("estado", "pendiente");
    const { count: leidos } = await db.from("secop_analisis_docs").select("id", { count: "exact", head: true }).eq("analisis_id", fallido.id).eq("estado", "ok");
    if (!pendientes && leidos) {
      const { data: retomado } = await db
        .from("secop_analisis")
        .update({ estado: "procesando", error: null, bloqueado_hasta: null, updated_at: new Date().toISOString() })
        .eq("id", fallido.id)
        .select()
        .single();
      return json(estado(retomado));
    }
  }

  const { data: docs } = await db.from("secop_documentos").select("*").eq("id_proceso", idProceso).order("nombre");
  if (!docs?.length) return json({ error: "sin_documentos" }, 400);

  const { data: a, error } = await db
    .from("secop_analisis")
    .insert({ id_proceso: idProceso, modo, estado: "pendiente", total_documentos: docs.length, modelo: modeloIa(), created_by: userId || null })
    .select()
    .single();
  if (error) throw error;
  await db.from("secop_analisis_docs").insert(
    docs.map((d) => ({ analisis_id: a.id, id_documento: d.id_documento, nombre: d.nombre, url_origen: d.url_origen, storage_path: d.storage_path })),
  );
  return json(estado(a));
}

// ── Procesar un documento ────────────────────────────────────────────────────────────────────
/** Resume un archivo con la IA configurada. */
const resumirArchivo = (nombre: string, bytes: Uint8Array, acc: Acumulado, modo: ModoAnalisis) =>
  resumirConIa(nombre, bytes, acc, modo === "competencia" ? PROMPT_DOCUMENTO_COMPETENCIA : PROMPT_DOCUMENTO);

async function bajarDocumento(db: SupabaseClient, doc: Record<string, any>): Promise<Uint8Array> {
  if (doc.storage_path) {
    const { data } = await db.storage.from("secop-documentos").download(doc.storage_path);
    if (data) return new Uint8Array(await data.arrayBuffer());
  }
  if (!doc.url_origen) throw new Error("Sin enlace de descarga");
  return await descargar(doc.url_origen);
}

async function descargar(url: string): Promise<Uint8Array> {
  const r = await fetch(url, { headers: { "User-Agent": UA_NAVEGADOR, Accept: "*/*" }, signal: AbortSignal.timeout(40_000) });
  if (!r.ok) throw new Error(`SECOP respondió ${r.status}`);
  if ((r.headers.get("content-type") ?? "").includes("text/html")) throw new Error("SECOP pidió captcha; intenta de nuevo más tarde");
  const largo = Number(r.headers.get("content-length") ?? 0);
  if (largo > MAX_DESCARGA) throw new Error(`Archivo muy grande (${Math.round(largo / 1048576)} MB)`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.length > MAX_DESCARGA) throw new Error("Archivo muy grande");
  return bytes;
}

async function procesarDocumento(db: SupabaseClient, doc: Record<string, any>, acc: Acumulado, inicio: number, modo: ModoAnalisis) {
  const marcar = (patch: Record<string, unknown>) => db.from("secop_analisis_docs").update(patch).eq("id", doc.id);
  try {
    if (!doc.url_origen && !doc.storage_path) throw new Error("Sin enlace de descarga");
    if (!esZip(doc.nombre) && !formatoAnalizable(doc.nombre)) {
      await marcar({ estado: "omitido", detalle: "Formato no soportado" });
      return;
    }
    const bytes = await bajarDocumento(db, doc);

    if (!esZip(doc.nombre)) {
      await marcar({ estado: "ok", resumen: await resumirArchivo(doc.nombre, bytes, acc, modo) });
      return;
    }

    // .zip: se analiza cada archivo útil de adentro, dentro del presupuesto de tiempo del paso.
    const entradas = unzipSync(bytes, {
      filter: (f) => f.originalSize <= MAX_ENTRADA_ZIP && esArchivoUtil(f.name, formatoAnalizable),
    });
    const nombres = Object.keys(entradas).slice(0, MAX_ARCHIVOS_ZIP);
    for (const n of nombres) {
      const nombre = `${doc.nombre} › ${n.split("/").pop()}`;
      if (Date.now() - inicio > PRESUPUESTO_PASO_MS) {
        await db.from("secop_analisis_docs").insert({ analisis_id: doc.analisis_id, id_documento: doc.id_documento, nombre, estado: "omitido", detalle: "Omitido por tiempo" });
        continue;
      }
      try {
        const resumen = await resumirArchivo(n, entradas[n], acc, modo);
        await db.from("secop_analisis_docs").insert({ analisis_id: doc.analisis_id, id_documento: doc.id_documento, nombre, estado: "ok", resumen });
      } catch (e) {
        if (esErrorFatalIa(e)) throw e;
        await db.from("secop_analisis_docs").insert({ analisis_id: doc.analisis_id, id_documento: doc.id_documento, nombre, estado: "error", detalle: (e as Error).message.slice(0, 300) });
      }
    }
    await marcar({
      estado: nombres.length ? "ok" : "omitido",
      detalle: nombres.length ? `ZIP con ${nombres.length} archivo(s) analizado(s)` : "El ZIP no trae archivos analizables",
    });
  } catch (e) {
    // Sin crédito, clave inválida o cuota agotada: no tiene sentido seguir con los demás documentos.
    if (esErrorFatalIa(e)) throw e;
    await marcar({ estado: "error", detalle: (e as Error).message.slice(0, 300) });
  }
}

// ── Síntesis final ───────────────────────────────────────────────────────────────────────────
/** Ofertas publicadas (deduplicadas por NIT, con la menor oferta con precio) + adjudicación. */
async function competenciaAbierta(db: SupabaseClient, p: Record<string, any>) {
  const { data: ofertas } = await db.from("secop_ofertas").select("proveedor, nit_proveedor, valor, fecha_registro").eq("id_proceso", p.id_proceso);
  const porNit = new Map<string, { proveedor: string; nit: string | null; valor: number; oferta_creada: string | null }>();
  for (const o of ofertas ?? []) {
    const valor = Number(o.valor) || 0;
    const clave = o.nit_proveedor ?? o.proveedor;
    const previo = porNit.get(clave);
    if (!previo || (valor > 0 && (previo.valor === 0 || valor < previo.valor))) {
      porNit.set(clave, { proveedor: o.proveedor, nit: o.nit_proveedor ?? null, valor, oferta_creada: o.fecha_registro ?? null });
    }
  }
  const lista = [...porNit.values()].sort((a, b) => (a.valor || Infinity) - (b.valor || Infinity));
  if (!lista.length && !p.adjudicado) return null;
  return {
    oferentes: lista,
    total_oferentes: lista.length,
    adjudicado: p.adjudicado,
    ganador: p.proveedor_adjudicado,
    valor_adjudicado: p.valor_adjudicado,
    presupuesto_oficial: p.precio_base,
  };
}

/** Síntesis de COMPETENCIA: ofertas de datos abiertos + cronología de documentos + resúmenes. */
async function noLeidos(db: SupabaseClient, analisisId: string) {
  const { data } = await db.from("secop_analisis_docs").select("nombre, detalle").eq("analisis_id", analisisId).eq("estado", "error");
  return (data ?? []) as Array<{ nombre: string; detalle: string | null }>;
}

async function sintetizarCompetencia(db: SupabaseClient, a: Record<string, any>, acc: Acumulado) {
  const { data: docs } = await db.from("secop_analisis_docs").select("nombre, resumen").eq("analisis_id", a.id).eq("estado", "ok");
  const resumenes = (docs ?? []).filter((d) => d.resumen);
  if (!resumenes.length) throw new Error("No se pudo analizar ningún documento");
  const { data: p } = await db.from("secop_procesos").select("*").eq("id_proceso", a.id_proceso).single();
  const { data: todos } = await db.from("secop_documentos").select("nombre, fecha_carga").eq("id_proceso", a.id_proceso).order("fecha_carga");
  const datosProceso = {
    entidad: p.entidad, referencia: p.referencia, nombre: p.nombre, modalidad: p.modalidad, estado: p.estado,
    precio_base: p.precio_base, fecha_publicacion: p.fecha_publicacion, fecha_cierre: p.fecha_cierre ?? p.fecha_recepcion_ofertas,
    fecha_apertura: p.fecha_apertura_ofertas, duracion_contrato: p.duracion,
  };
  const abiertos = await competenciaAbierta(db, p);
  const bruto = await sintetizarConIa(
    PROMPT_SINTESIS_COMPETENCIA,
    mensajeSintesisCompetencia(datosProceso, abiertos, (todos ?? []).slice(0, 80) as any, resumenes as any, await noLeidos(db, a.id)),
    acc,
  );
  return normalizarResultadoCompetencia(bruto);
}

// ── Síntesis final ───────────────────────────────────────────────────────────────────────────
async function sintetizar(db: SupabaseClient, a: Record<string, any>, acc: Acumulado) {
  const { data: docs } = await db.from("secop_analisis_docs").select("nombre, resumen").eq("analisis_id", a.id).eq("estado", "ok");
  const resumenes = (docs ?? []).filter((d) => d.resumen);
  if (!resumenes.length) throw new Error("No se pudo analizar ningún documento");
  const { data: p } = await db.from("secop_procesos").select("*").eq("id_proceso", a.id_proceso).single();
  const datosProceso = {
    entidad: p.entidad, referencia: p.referencia, nombre: p.nombre, descripcion: p.descripcion, modalidad: p.modalidad,
    estado: p.estado, precio_base: p.precio_base, fecha_publicacion: p.fecha_publicacion, fecha_cierre: p.fecha_cierre ?? p.fecha_recepcion_ofertas,
    ciudad: p.ciudad, departamento: p.departamento, duracion: p.duracion, codigo_unspsc: p.codigo_unspsc, tipo_contrato: p.tipo_contrato,
  };
  const competencia = await competenciaAbierta(db, p);
  const bruto = await sintetizarConIa(PROMPT_SINTESIS, mensajeSintesis(datosProceso, resumenes as any, PERFIL_SOY_PROCESO, competencia, await noLeidos(db, a.id)), acc);
  const resultado = normalizarResultado(bruto);

  return resultado;
}

// ── Un paso ──────────────────────────────────────────────────────────────────────────────────
async function avanzar(db: SupabaseClient, analisisId: string) {
  const inicio = Date.now();
  // Reclama el análisis: si otra llamada lo está procesando, solo se devuelve el estado.
  const { data: reclamado } = await db
    .from("secop_analisis")
    .update({ estado: "procesando", bloqueado_hasta: new Date(inicio + BLOQUEO_MS).toISOString(), updated_at: new Date().toISOString() })
    .eq("id", analisisId)
    .in("estado", ["pendiente", "procesando"])
    .or(`bloqueado_hasta.is.null,bloqueado_hasta.lt.${new Date(inicio).toISOString()}`)
    .select()
    .maybeSingle();
  if (!reclamado) {
    const { data: a } = await db.from("secop_analisis").select("*").eq("id", analisisId).maybeSingle();
    return a ? json(estado(a)) : json({ error: "analisis_no_encontrado" }, 404);
  }

  const acc: Acumulado = { uso: { entrada: 0, salida: 0 }, paginas: 0 };
  let patch: Record<string, unknown> = {};
  try {
    const { data: sig } = await db.from("secop_analisis_docs").select("*").eq("analisis_id", analisisId).eq("estado", "pendiente").order("id").limit(1).maybeSingle();
    if (sig) {
      await db.from("secop_analisis").update({ documento_actual: sig.nombre }).eq("id", analisisId);
      await procesarDocumento(db, sig, acc, inicio, reclamado.modo ?? "oportunidad");
    } else {
      patch = {
        estado: "listo",
        resultado: reclamado.modo === "competencia" ? await sintetizarCompetencia(db, reclamado, acc) : await sintetizar(db, reclamado, acc),
        documento_actual: null,
      };
    }
  } catch (e) {
    console.error("secop-analizar", (e as Error).message);
    patch = { estado: "error", error: (e as Error).message.slice(0, 400), documento_actual: null };
  }

  const { count: total } = await db.from("secop_analisis_docs").select("id", { count: "exact", head: true }).eq("analisis_id", analisisId);
  const { count: pendientes } = await db.from("secop_analisis_docs").select("id", { count: "exact", head: true }).eq("analisis_id", analisisId).eq("estado", "pendiente");
  const { data: actual } = await db.from("secop_analisis").select("*").eq("id", analisisId).single();
  const uso = { entrada: actual.tokens_entrada + acc.uso.entrada, salida: actual.tokens_salida + acc.uso.salida };
  const paginas = acc.paginas;
  const { data: final } = await db
    .from("secop_analisis")
    .update({
      ...patch,
      total_documentos: total ?? actual.total_documentos,
      documentos_hechos: (total ?? 0) - (pendientes ?? 0),
      tokens_entrada: uso.entrada,
      tokens_salida: uso.salida,
      costo_usd: Number((Number(actual.costo_usd) + costoIa(acc.uso, paginas)).toFixed(4)),
      bloqueado_hasta: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", analisisId)
    .select()
    .single();
  return json(estado(final));
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const userId = await usuarioAutorizado(req, db);
  if (userId === null) return json({ error: "No autorizado" }, 401);
  if (!iaConfigurada()) {
    return json({ error: "ia_no_configurada", mensaje: `Falta la clave de ${proveedorIa() === "gemini" ? "Gemini" : "DeepSeek"} en los secretos de Supabase` }, 503);
  }

  try {
    const cuerpo = await req.json().catch(() => ({}));
    if (typeof cuerpo.analisis_id === "string") return await avanzar(db, cuerpo.analisis_id);
    if (typeof cuerpo.id_proceso === "string") return await iniciar(db, cuerpo.id_proceso, userId, cuerpo.modo);
    return json({ error: "Falta id_proceso o analisis_id" }, 400);
  } catch (e) {
    console.error("secop-analizar", e);
    return json({ error: (e as Error).message }, 500);
  }
});
