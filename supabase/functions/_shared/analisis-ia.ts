// deno-lint-ignore-file
// Lógica de IA del análisis de licitaciones: prompts, cliente de DeepSeek y utilidades puras.
// El cliente recibe `fetch` inyectable para poder probarlo sin red.

export const DEEPSEEK_MODEL = "deepseek-flash";

export interface Uso {
  entrada: number;
  salida: number;
}

export type Fetch = typeof fetch;

const env = (k: string) => Deno.env.get(k) ?? "";

/** URL base de la API (en local se puede apuntar a un simulador con DEEPSEEK_BASE_URL). */
export const baseUrl = () => (env("DEEPSEEK_BASE_URL") || "https://api.deepseek.com").replace(/\/$/, "");

/** La clave puede llamarse distinto según el ambiente. */
export function claveDeepseek(): string {
  return (
    env("DEEPSEEK_API_KEY") || ""
  );
}

// ── Tipos de archivo ─────────────────────────────────────────────────────────────────────────
const PARSEADOS = ["pdf", "doc", "docx", "ppt", "pptx", "png", "jpg", "jpeg", "webp", "gif", "bmp", "tif", "tiff"];
const SIN_PARSEO = ["xlsx", "xls", "csv", "txt", "md", "json"];

export type Proposito = "text_recognition" | "user_data";

export const extensionDe = (nombre: string) => nombre.toLowerCase().match(/\.([a-z0-9]{2,5})$/)?.[1] ?? "";

/** Propósito de subida a DeepSeek para este archivo, o null si no se puede analizar. */
export function propositoPara(nombre: string): Proposito | null {
  const e = extensionDe(nombre);
  if (PARSEADOS.includes(e)) return "text_recognition";
  if (SIN_PARSEO.includes(e)) return "user_data";
  return null;
}

/** Archivos útiles dentro de un .zip: se descartan carpetas, basura de macOS (__MACOSX, ._x) y formatos no soportados. */
export function esArchivoUtil(ruta: string, soportado: (nombre: string) => boolean = (n) => propositoPara(n) !== null): boolean {
  if (ruta.endsWith("/") || ruta.includes("__MACOSX/")) return false;
  const base = ruta.split("/").pop() ?? ruta;
  if (base.startsWith("._") || base === ".DS_Store" || base.startsWith("~$")) return false;
  return soportado(base);
}

export const esZip = (nombre: string) => extensionDe(nombre) === "zip";

// ── Cliente DeepSeek ─────────────────────────────────────────────────────────────────────────
export class DeepseekError extends Error {
  constructor(mensaje: string, readonly status: number) {
    super(mensaje);
  }
}

async function cuerpoError(r: Response): Promise<string> {
  return (await r.text().catch(() => "")).slice(0, 300);
}

/** Sube un archivo. `purpose` va ANTES de `file` (si no, DeepSeek responde 400). Devuelve el file_id. */
export async function subirArchivo(
  nombre: string,
  bytes: Uint8Array,
  proposito: Proposito,
  f: Fetch = fetch,
): Promise<string> {
  const form = new FormData();
  form.append("purpose", proposito);
  form.append("expires_after[anchor]", "created_at");
  form.append("expires_after[seconds]", "3600"); // por si falla el borrado, se vence solo en 1 h
  form.append("file", new Blob([bytes as BlobPart]), nombre.slice(0, 200));
  const r = await f(`${baseUrl()}/files`, {
    method: "POST",
    headers: { Authorization: `Bearer ${claveDeepseek()}` },
    body: form,
    signal: AbortSignal.timeout(125_000), // subida + parseo: DeepSeek tiene tope de 120 s
  });
  if (!r.ok) throw new DeepseekError(`Subida a DeepSeek falló (${r.status}): ${await cuerpoError(r)}`, r.status);
  const data = await r.json();
  if (!data?.id) throw new DeepseekError("DeepSeek no devolvió file_id", 502);
  return data.id as string;
}

export async function borrarArchivo(fileId: string, f: Fetch = fetch): Promise<void> {
  await f(`${baseUrl()}/files/${encodeURIComponent(fileId)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${claveDeepseek()}` },
    signal: AbortSignal.timeout(15_000),
  }).catch(() => {});
}

type Contenido = string | Array<Record<string, unknown>>;

/** Una llamada de chat. Devuelve el texto y el uso de tokens. */
export async function chat(
  mensajes: Array<{ role: "system" | "user"; content: Contenido }>,
  opciones: { json?: boolean; maxTokens?: number } = {},
  f: Fetch = fetch,
): Promise<{ texto: string; uso: Uso }> {
  const cuerpo: Record<string, unknown> = {
    model: DEEPSEEK_MODEL,
    messages: mensajes,
    max_tokens: opciones.maxTokens ?? 4000,
    temperature: 0.1,
    stream: false,
    // deepseek-flash "piensa" por defecto y ese razonamiento gasta el mismo max_tokens: el JSON salía cortado.
    thinking: { type: "disabled" },
  };
  if (opciones.json) cuerpo.response_format = { type: "json_object" };
  const r = await f(`${baseUrl()}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${claveDeepseek()}`, "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(120_000),
  });
  if (!r.ok) throw new DeepseekError(`DeepSeek respondió ${r.status}: ${await cuerpoError(r)}`, r.status);
  const data = await r.json();
  return {
    texto: String(data?.choices?.[0]?.message?.content ?? ""),
    uso: { entrada: data?.usage?.prompt_tokens ?? 0, salida: data?.usage?.completion_tokens ?? 0 },
  };
}

// ── JSON tolerante ───────────────────────────────────────────────────────────────────────────
/** Extrae un objeto JSON de una respuesta que puede traer ```json … ``` o texto alrededor. */
export function parsearJson(texto: string): Record<string, unknown> | null {
  const limpio = texto.replace(/```(?:json)?/gi, "").trim();
  const intentos = [limpio];
  const i = limpio.indexOf("{");
  const j = limpio.lastIndexOf("}");
  if (i >= 0 && j > i) intentos.push(limpio.slice(i, j + 1));
  for (const t of intentos) {
    try {
      const v = JSON.parse(t);
      if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
    } catch { /* se prueba el siguiente */ }
  }
  return null;
}

// ── Prompts ──────────────────────────────────────────────────────────────────────────────────
export const PROMPT_DOCUMENTO = `Eres un analista experto en contratación pública colombiana (SECOP II).
Te entregan UN documento de un proceso de contratación (estudio previo, invitación pública, anexo técnico, minuta, matriz de riesgos, formato, cotización, etc.).
Responde SOLO con un objeto JSON, en español, con estas claves (usa null o [] si el documento no lo dice; NO inventes cifras, fechas ni requisitos):
{
  "tipo_documento": "qué documento es",
  "resumen": "2 a 4 frases",
  "objeto": "objeto del contrato si aparece",
  "alcance": ["actividades u obligaciones del contratista"],
  "entregables": ["productos o entregables"],
  "fechas": [{"evento": "...", "fecha": "texto tal como aparece"}],
  "plazo_ejecucion": "texto o null",
  "presupuesto": "valor y forma de pago tal como aparecen, o null",
  "requisitos": {"juridicos": [], "financieros": [], "tecnicos": [], "experiencia": []},
  "rup": "lo que diga sobre RUP (Registro Único de Proponentes) o null",
  "garantias": [],
  "criterios_evaluacion": [],
  "documentos_a_presentar": [],
  "riesgos": ["condiciones exigentes, plazos cortos, multas o cláusulas a tener en cuenta"],
  "evaluacion": null
}
Si el documento es un INFORME DE EVALUACIÓN de propuestas, un acta de cierre/adjudicación, una ACEPTACIÓN DE OFERTA o la propuesta de un oferente, llena "evaluacion" (en los demás casos déjalo en null):
{"oferentes": [{"nombre": "...", "valor": "valor ofertado tal como aparece o null", "habilitado": true | false | null, "puntaje": numero o null, "observacion": "motivo de rechazo o inhabilitación, o aspectos destacados"}], "ganador": "nombre o null", "motivo_ganador": "por qué ganó (menor precio, mayor puntaje...) o null"}`;

export const PROMPT_SINTESIS = `Eres un analista experto en contratación pública colombiana. Te entrego los datos de un proceso de SECOP II y el resumen de cada uno de sus documentos.
Tu trabajo: consolidar todo en un único análisis para decidir si SOY PROCESO SAS (consultora de psicología organizacional y salud mental laboral) debe presentar oferta. Responde SOLO con un objeto JSON, en español, con estas claves (null o [] si no hay dato; NO inventes; si dos documentos se contradicen, dilo en "riesgos"):
{
  "resumen": "de qué trata el proceso, 3 a 5 frases",
  "objeto": "objeto contractual",
  "alcance": ["qué hay que hacer"],
  "entregables": ["qué hay que entregar"],
  "fechas": [{"evento": "...", "fecha": "..."}],
  "plazo_ejecucion": "texto o null",
  "presupuesto": {"valor": "texto o null", "forma_pago": "texto o null", "observaciones": "número de trabajadores o beneficiarios y precio por persona si se puede calcular, o null"},
  "perfiles_equipo": ["perfiles profesionales exigidos (p. ej. psicólogo especialista en SST con licencia y 2 años de experiencia)"],
  "requisitos": {"juridicos": [], "financieros": [], "tecnicos": [], "experiencia": []},
  "requiere_rup": true | false | null,
  "garantias": [],
  "criterios_evaluacion": [],
  "documentos_a_presentar": ["checklist de lo que hay que radicar con la oferta"],
  "riesgos": [],
  "preguntas_para_entidad": ["dudas para plantear en observaciones"],
  "encaje": {"puntaje": 0-100, "cumple_experiencia": true | false | null, "razones": ["por qué sí o por qué no encaja con Soy Proceso"]},
  "recomendacion": "ofertar" | "revisar" | "descartar",
  "competencia": null
}
"requiere_rup" es true solo si algún documento exige RUP expresamente.
Los DATOS DEL PROCESO (SECOP II) son más recientes que los documentos: si la fecha de cierre o el presupuesto difieren (p. ej. por una adenda), usa los del proceso y menciónalo en "riesgos".
"competencia": llénalo SOLO si hay información de oferentes (en "COMPETENCIA" o en la "evaluacion" de algún documento); si no hay, null. Estructura:
{"resumen": "cuántos oferentes hubo, rango de precios y quién ganó, 2 a 4 frases", "ganador": "nombre o null", "motivo_ganador": "por qué ganó o null", "oferentes": [{"nombre": "...", "valor": "texto o null", "habilitado": true | false | null, "puntaje": numero o null, "observacion": "texto o null"}], "descuento_ganador_pct": numero o null, "lecciones": ["qué aprender de este proceso para ofertar mejor la próxima vez (precio, requisitos que dejaron a otros fuera, etc.)"]}
Cruza los datos de COMPETENCIA (datos abiertos) con los informes de evaluación; si difieren, usa el informe de evaluación y dilo.`;

export function mensajeSintesis(
  proceso: Record<string, unknown>,
  resumenes: Array<{ nombre: string; resumen: unknown }>,
  perfil: string,
  competencia: unknown = null,
  noLeidos: Array<{ nombre: string; detalle: string | null }> = [],
): string {
  // Se recorta para no pasar el contexto: cada resumen ya es corto.
  const docs = resumenes.map((d) => `### ${d.nombre}\n${JSON.stringify(d.resumen).slice(0, 6000)}`).join("\n\n");
  return `PERFIL DE SOY PROCESO SAS:\n${perfil}\n\nDATOS DEL PROCESO (SECOP II):\n${JSON.stringify(proceso)}\n\nCOMPETENCIA (datos abiertos, ofertas publicadas tras el cierre):\n${competencia ? JSON.stringify(competencia) : "sin datos"}\n\nRESUMEN POR DOCUMENTO:\n${docs}${avisoNoLeidos(noLeidos)}\n\nDevuelve el JSON.`;
}

// ── Costos ───────────────────────────────────────────────────────────────────────────────────
// Tarifa pico de deepseek-flash (cota superior): $0,30 / 1M entrada, $1,20 / 1M salida; parseo $0,225 / 1000 páginas.
export function costoAprox(uso: Uso, paginas: number): number {
  return (uso.entrada * 0.3 + uso.salida * 1.2) / 1e6 + (paginas / 1000) * 0.225;
}

/** Páginas estimadas a partir del tamaño (sin leer el PDF): ~50 KB por página, mínimo 1. */
export const paginasEstimadas = (bytes: number) => Math.max(1, Math.round(bytes / 50_000));

/** Normaliza lo que devuelve el modelo para que el resto del sistema pueda confiar en el formato. */
export function normalizarResultado(r: Record<string, unknown>): Record<string, unknown> {
  const lista = (v: unknown) => (Array.isArray(v) ? v.map((x) => (typeof x === "string" ? x : JSON.stringify(x))) : []);
  const req = (r.requisitos ?? {}) as Record<string, unknown>;
  const enc = (r.encaje ?? {}) as Record<string, unknown>;
  const pres = (r.presupuesto ?? {}) as Record<string, unknown>;
  const puntaje = Number(enc.puntaje);
  return {
    resumen: typeof r.resumen === "string" ? r.resumen : null,
    objeto: typeof r.objeto === "string" ? r.objeto : null,
    alcance: lista(r.alcance),
    entregables: lista(r.entregables),
    fechas: Array.isArray(r.fechas)
      ? r.fechas
        .filter((x) => x && typeof x === "object")
        .map((x) => ({ evento: String((x as any).evento ?? ""), fecha: String((x as any).fecha ?? "") }))
      : [],
    plazo_ejecucion: typeof r.plazo_ejecucion === "string" ? r.plazo_ejecucion : null,
    presupuesto: {
      valor: typeof pres.valor === "string" ? pres.valor : null,
      forma_pago: typeof pres.forma_pago === "string" ? pres.forma_pago : null,
      observaciones: typeof pres.observaciones === "string" ? pres.observaciones : null,
    },
    requisitos: {
      juridicos: lista(req.juridicos),
      financieros: lista(req.financieros),
      tecnicos: lista(req.tecnicos),
      experiencia: lista(req.experiencia),
    },
    perfiles_equipo: lista(r.perfiles_equipo),
    requiere_rup: typeof r.requiere_rup === "boolean" ? r.requiere_rup : null,
    garantias: lista(r.garantias),
    criterios_evaluacion: lista(r.criterios_evaluacion),
    documentos_a_presentar: lista(r.documentos_a_presentar),
    riesgos: lista(r.riesgos),
    preguntas_para_entidad: lista(r.preguntas_para_entidad),
    encaje: {
      puntaje: Number.isFinite(puntaje) ? Math.max(0, Math.min(100, Math.round(puntaje))) : null,
      cumple_experiencia: typeof enc.cumple_experiencia === "boolean" ? enc.cumple_experiencia : null,
      razones: lista(enc.razones),
    },
    recomendacion: ["ofertar", "revisar", "descartar"].includes(String(r.recomendacion)) ? r.recomendacion : null,
    competencia: normalizarCompetencia(r.competencia),
  };
}

const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Competencia según la IA (informes de evaluación); null si no hay datos. */
export function normalizarCompetencia(c: unknown): Record<string, unknown> | null {
  if (!c || typeof c !== "object" || Array.isArray(c)) return null;
  const x = c as Record<string, unknown>;
  const oferentes = Array.isArray(x.oferentes)
    ? x.oferentes
      .filter((o) => o && typeof o === "object")
      .map((o) => {
        const q = o as Record<string, unknown>;
        const puntaje = Number(q.puntaje);
        return {
          nombre: texto(q.nombre) ?? "",
          valor: q.valor === null || q.valor === undefined ? null : String(q.valor),
          habilitado: typeof q.habilitado === "boolean" ? q.habilitado : null,
          puntaje: q.puntaje === null || q.puntaje === undefined || !Number.isFinite(puntaje) ? null : puntaje,
          observacion: texto(q.observacion),
        };
      })
      .filter((o) => o.nombre)
    : [];
  const descuento = Number(x.descuento_ganador_pct);
  const lecciones = Array.isArray(x.lecciones) ? x.lecciones.map((l) => String(l)).filter(Boolean) : [];
  const resultado = {
    resumen: texto(x.resumen),
    ganador: texto(x.ganador),
    motivo_ganador: texto(x.motivo_ganador),
    oferentes,
    descuento_ganador_pct: x.descuento_ganador_pct === null || x.descuento_ganador_pct === undefined || !Number.isFinite(descuento) ? null : descuento,
    lecciones,
  };
  return resultado.resumen || resultado.ganador || oferentes.length || lecciones.length ? resultado : null;
}

// ── Análisis de COMPETENCIA (procesos ya cerrados) ──────────────────────────────────────────────
export type ModoAnalisis = "oportunidad" | "competencia";

export const PROMPT_DOCUMENTO_COMPETENCIA = `Eres un analista experto en contratación pública colombiana (SECOP II) que estudia a la COMPETENCIA en un proceso YA CERRADO.
Te entregan UN documento publicado del proceso (invitación pública, estudio previo, informe de evaluación, acta, aceptación de oferta, contrato, póliza, propuesta de un oferente, formatos, etc.).
Responde SOLO con un objeto JSON, en español. Usa null o [] si el documento no lo dice; NO inventes cifras, nombres ni fechas:
{
  "tipo_documento": "qué documento es",
  "resumen": "1 a 3 frases",
  "oferente": "nombre del oferente si el documento es suyo (propuesta, póliza, certificaciones...), si no null",
  "oferta": {
    "valor": "valor ofertado tal como aparece o null",
    "que_ofrece": "qué ofrece concretamente: servicio, metodología, perfiles del equipo (psicólogos, especialistas en SST), número de horas/sesiones, cobertura, plazo",
    "experiencia": ["contratos o certificaciones de experiencia que aporta"]
  },
  "polizas": [{"tipo": "cumplimiento, calidad, responsabilidad civil, seriedad de la oferta...", "aseguradora": "o null", "numero": "o null", "valor_asegurado": "valor o porcentaje", "vigencia": "desde - hasta, o null", "amparos": "lo que cubre, o null"}],
  "polizas_exigidas": [{"tipo": "garantía que EXIGE la entidad", "detalle": "porcentaje o valor, vigencia, cuándo se constituye"}],
  "fechas": [{"evento": "publicación, cierre, evaluación, aceptación de oferta, firma del contrato, aprobación de pólizas, acta de inicio...", "fecha": "tal como aparece"}],
  "evaluacion": null
}
Si es un INFORME DE EVALUACIÓN, acta de cierre/adjudicación o aceptación de oferta, llena "evaluacion":
{"oferentes": [{"nombre": "...", "valor": "o null", "habilitado": true | false | null, "puntaje": numero o null, "observacion": "causas de rechazo o subsanación, observaciones"}], "ganador": "nombre o null", "motivo_ganador": "por qué ganó o null"}`;

export const PROMPT_SINTESIS_COMPETENCIA = `Eres un analista experto en contratación pública colombiana. Te entrego un proceso de SECOP II YA CERRADO: sus datos, las ofertas publicadas en datos abiertos, la fecha de publicación de cada documento y el resumen de cada documento.
Tu trabajo: explicar a una consultora de psicología organizacional (SOY PROCESO SAS) cómo fue la COMPETENCIA, para ofertar mejor la próxima vez. Responde SOLO con un objeto JSON, en español (null o [] si no hay dato; NO inventes; si algo no está publicado, dilo en "observacion"):
{
  "resumen": "cómo fue el proceso y quién ganó, 3 a 5 frases",
  "objeto": "objeto contractual",
  "presupuesto_oficial": "texto o null",
  "oferentes": [{
    "nombre": "...", "nit": "o null", "valor": "valor ofertado (datos abiertos o informe)", "descuento_pct": numero o null,
    "habilitado": true | false | null, "puntaje": numero o null,
    "que_ofrecio": "qué ofreció esta empresa (servicio, metodología, equipo, horas o sesiones, plazos) SOLO si aparece en un documento publicado; si no, null",
    "polizas": [{"tipo": "...", "aseguradora": "o null", "valor_asegurado": "o null", "vigencia": "o null"}],
    "observacion": "causas de inhabilitación, subsanaciones o 'sin documentos publicados'",
    "fuente": "informe de evaluación" | "propuesta publicada" | "datos abiertos"
  }],
  "ganador": {"nombre": "...", "valor": "...", "motivo": "por qué ganó"},
  "polizas_exigidas": [{"tipo": "garantía que exigió la entidad", "detalle": "porcentaje o valor y vigencia"}],
  "cronologia": {
    "dias_total": numero o null,
    "resumen": "cuánto demoró desde la publicación hasta la adjudicación/aceptación de la oferta y, si se sabe, hasta el contrato y el acta de inicio",
    "hitos": [{"evento": "publicación, cierre de ofertas, informe de evaluación, aceptación de oferta, contrato, pólizas aprobadas, acta de inicio...", "fecha": "AAAA-MM-DD o texto", "dias_desde_publicacion": numero o null}]
  },
  "lecciones": ["qué aprender para ofertar mejor: rango de precio que ganó respecto del presupuesto, requisitos que dejaron a otros fuera, pólizas, tiempos"]
}
Reglas: calcula "descuento_pct" como (1 − valor/presupuesto_oficial) × 100 si ambos son numéricos. Los DATOS ABIERTOS (ofertas) son la lista oficial de oferentes: inclúyelos a todos aunque no haya más información. Usa las fechas de publicación de los documentos para estimar la cronología (marca cuáles son estimadas). No inventes pólizas ni ofertas de quien no publicó documentos.`;

export function mensajeSintesisCompetencia(
  proceso: Record<string, unknown>,
  datosAbiertos: unknown,
  cronologiaDocs: Array<{ nombre: string; fecha_carga: string | null }>,
  resumenes: Array<{ nombre: string; resumen: unknown }>,
  noLeidos: Array<{ nombre: string; detalle: string | null }> = [],
): string {
  const docs = resumenes.map((d) => `### ${d.nombre}\n${JSON.stringify(d.resumen).slice(0, 6000)}`).join("\n\n");
  return `DATOS DEL PROCESO (SECOP II):\n${JSON.stringify(proceso)}\n\nDATOS ABIERTOS (ofertas publicadas y adjudicación):\n${JSON.stringify(datosAbiertos)}\n\nFECHA DE PUBLICACIÓN DE CADA DOCUMENTO:\n${JSON.stringify(cronologiaDocs)}\n\nRESUMEN POR DOCUMENTO:\n${docs}${avisoNoLeidos(noLeidos)}\n\nDevuelve el JSON.`;
}

/** Documentos que no se pudieron leer: la IA no debe concluir que "el proceso no dice X" si X pudo estar en ellos. */
export function avisoNoLeidos(noLeidos: Array<{ nombre: string; detalle: string | null }>): string {
  if (!noLeidos.length) return "";
  const lista = noLeidos.map((d) => `- ${d.nombre}${d.detalle ? ` (${d.detalle})` : ""}`).join("\n");
  return `\n\nDOCUMENTOS QUE NO SE PUDIERON LEER (su contenido NO está en los resúmenes):\n${lista}\nNo afirmes que el proceso no exige o no menciona algo solo porque no aparece arriba: pudo estar en estos documentos. Si falta información clave, dilo en "riesgos" indicando que hay que revisar esos documentos a mano.`;
}

const numero = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Normaliza lo que devuelve la IA en modo competencia para que la app pueda confiar en el formato. */
export function normalizarResultadoCompetencia(r: Record<string, unknown>): Record<string, unknown> {
  const lista = (v: unknown) => (Array.isArray(v) ? v.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).filter(Boolean) : []);
  const objs = (v: unknown) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") as Record<string, unknown>[] : []);
  const txt = (v: unknown) => (v === null || v === undefined ? null : (String(v).trim() || null));
  const g = (r.ganador ?? {}) as Record<string, unknown>;
  const c = (r.cronologia ?? {}) as Record<string, unknown>;
  const ganadorNombre = txt(g.nombre);
  return {
    modo: "competencia",
    resumen: txt(r.resumen),
    objeto: txt(r.objeto),
    presupuesto_oficial: txt(r.presupuesto_oficial),
    oferentes: objs(r.oferentes)
      .map((o) => ({
        nombre: txt(o.nombre) ?? "",
        nit: txt(o.nit),
        valor: txt(o.valor),
        descuento_pct: numero(o.descuento_pct),
        habilitado: typeof o.habilitado === "boolean" ? o.habilitado : null,
        puntaje: numero(o.puntaje),
        que_ofrecio: txt(o.que_ofrecio),
        polizas: objs(o.polizas).map((p) => ({
          tipo: txt(p.tipo) ?? "Póliza",
          aseguradora: txt(p.aseguradora),
          valor_asegurado: txt(p.valor_asegurado),
          vigencia: txt(p.vigencia),
        })),
        observacion: txt(o.observacion),
        fuente: txt(o.fuente),
      }))
      .filter((o) => o.nombre),
    ganador: ganadorNombre ? { nombre: ganadorNombre, valor: txt(g.valor), motivo: txt(g.motivo) } : null,
    polizas_exigidas: objs(r.polizas_exigidas).map((p) => ({ tipo: txt(p.tipo) ?? "Garantía", detalle: txt(p.detalle) })),
    cronologia: {
      dias_total: numero(c.dias_total),
      resumen: txt(c.resumen),
      hitos: objs(c.hitos).map((h) => ({ evento: txt(h.evento) ?? "", fecha: txt(h.fecha) ?? "", dias_desde_publicacion: numero(h.dias_desde_publicacion) })).filter((h) => h.evento || h.fecha),
    },
    lecciones: lista(r.lecciones),
  };
}
