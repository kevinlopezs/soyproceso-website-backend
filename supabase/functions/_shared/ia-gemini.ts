// Cliente de Gemini (Google AI) para el análisis de licitaciones. El modelo por defecto es el más económico
// (gemini-2.5-flash-lite). `fetch` es inyectable para probarlo sin red.
import { extensionDe } from "./analisis-ia.ts";
import { textoDeDocx, textoDePptx, textoDeXlsx, textoPlano } from "./extraer-texto.ts";

const env = (k: string) => Deno.env.get(k) ?? "";

export const modeloGemini = () => env("GEMINI_ANALISIS_MODEL") || "gemini-2.5-flash-lite";
const baseUrl = () => (env("GEMINI_BASE_URL") || "https://generativelanguage.googleapis.com/v1beta").replace(/\/$/, "");

/** La clave tiene nombres distintos según el ambiente. */
export const claveGemini = () =>
  env("GEMINI_API_KEY") || env("GOOGLE_CLOUD_PLATFORM_API_KEY");

export class IaError extends Error {
  constructor(mensaje: string, readonly status: number, readonly fatal = false) {
    super(mensaje);
  }
}

export interface Uso {
  entrada: number;
  salida: number;
}

export type Parte = { text: string } | { inlineData: { mimeType: string; data: string } };

// Precio por millón de tokens (entrada, salida) de los modelos baratos.
const PRECIOS: Array<[RegExp, number, number]> = [
  [/2\.5-flash-lite/, 0.10, 0.40],
  [/3\.1-flash-lite/, 0.25, 1.50],
  [/flash-lite/, 0.30, 2.50],
];

export function costoGemini(modelo: string, uso: Uso): number {
  const [, pin, pout] = PRECIOS.find(([re]) => re.test(modelo)) ?? [null, 0.30, 2.50];
  return (uso.entrada * pin + uso.salida * pout) / 1e6;
}

/** Los modelos 3.x piensan por defecto (se cobra como salida): se baja al mínimo. 2.5-flash-lite no piensa. */
function configPensamiento(modelo: string): Record<string, unknown> | undefined {
  if (/gemini-3/.test(modelo)) return { thinkingLevel: "minimal" };
  if (/2\.5-flash$/.test(modelo)) return { thinkingBudget: 0 };
  return undefined;
}

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Página web que Gemini consultó al buscar en Google (grounding). */
export interface FuenteWeb {
  url: string;
  titulo: string;
}

/**
 * `buscar: true` activa la herramienta oficial de Búsqueda de Google (grounding): Gemini busca en la web
 * antes de responder y devuelve las páginas que usó en `fuentes`. Con herramientas, la API no admite
 * `responseMimeType` JSON, así que el JSON se pide en el prompt y se parsea aparte.
 */
export async function generar(
  p: { sistema: string; partes: Parte[]; json?: boolean; maxTokens?: number; buscar?: boolean },
  f: typeof fetch = fetch,
): Promise<{ texto: string; uso: Uso; motivoFin?: string; fuentes: FuenteWeb[] }> {
  const modelo = modeloGemini();
  const generationConfig: Record<string, unknown> = { maxOutputTokens: p.maxTokens ?? 4000, temperature: 0.1 };
  if (p.json && !p.buscar) generationConfig.responseMimeType = "application/json";
  const pensamiento = configPensamiento(modelo);
  if (pensamiento) generationConfig.thinkingConfig = pensamiento;
  const cuerpo = JSON.stringify({
    systemInstruction: { parts: [{ text: p.sistema }] },
    contents: [{ role: "user", parts: p.partes }],
    generationConfig,
    ...(p.buscar ? { tools: [{ google_search: {} }] } : {}),
  });

  for (let intento = 0;; intento++) {
    const r = await f(`${baseUrl()}/models/${modelo}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": claveGemini(), "Content-Type": "application/json" },
      body: cuerpo,
      signal: AbortSignal.timeout(110_000),
    });
    if (r.ok) {
      const d = await r.json();
      const texto = (d?.candidates?.[0]?.content?.parts ?? []).map((x: { text?: string }) => x.text ?? "").join("");
      if (!texto.trim()) {
        throw new IaError(`Gemini no devolvió texto (${d?.candidates?.[0]?.finishReason ?? d?.promptFeedback?.blockReason ?? "sin motivo"})`, 502);
      }
      const chunks = d?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const fuentes: FuenteWeb[] = (chunks as Array<{ web?: { uri?: string; title?: string } }>)
        .filter((c) => c.web?.uri)
        .map((c) => ({ url: c.web!.uri!, titulo: c.web!.title ?? "" }));
      return {
        texto,
        uso: { entrada: d?.usageMetadata?.promptTokenCount ?? 0, salida: d?.usageMetadata?.candidatesTokenCount ?? 0 },
        motivoFin: d?.candidates?.[0]?.finishReason,
        fuentes,
      };
    }
    const detalle = (await r.text().catch(() => "")).slice(0, 300);
    // Reintenta lo pasajero (el 500 INTERNAL de Gemini suele ser transitorio).
    if ([429, 500, 503].includes(r.status) && intento < 2) {
      await dormir(1500 * 2 ** intento);
      continue;
    }
    // Clave inválida, sin permiso, modelo sin acceso o cuota agotada: no tiene sentido seguir con otros documentos.
    throw new IaError(`Gemini respondió ${r.status}: ${detalle}`, r.status, [400, 401, 403, 404, 429].includes(r.status));
  }
}

// ── Qué se manda por tipo de archivo ─────────────────────────────────────────────────────────
export const MAX_INLINE_BYTES = 14 * 1024 * 1024; // el pedido completo admite ~20 MB y base64 pesa 4/3

export function aBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

const MIME_DIRECTO: Record<string, string> = {
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif",
};
const OFFICE = ["docx", "xlsx", "pptx"];
const TEXTO = ["txt", "csv", "md", "json"];

/** ¿Se puede analizar este nombre de archivo? Los formatos antiguos de Office (doc, xls, ppt) no. */
export const analizableGemini = (nombre: string) => {
  const e = extensionDe(nombre);
  return e in MIME_DIRECTO || OFFICE.includes(e) || TEXTO.includes(e);
};

/** Parte del pedido para este archivo. Lanza IaError (no fatal) si no se puede o es muy grande. */
export function parteDeArchivo(nombre: string, bytes: Uint8Array): Parte {
  const e = extensionDe(nombre);
  if (e in MIME_DIRECTO) {
    if (bytes.length > MAX_INLINE_BYTES) throw new IaError(`Archivo muy grande para analizar (${Math.round(bytes.length / 1048576)} MB)`, 413);
    return { inlineData: { mimeType: MIME_DIRECTO[e], data: aBase64(bytes) } };
  }
  const texto = e === "docx" ? textoDeDocx(bytes) : e === "xlsx" ? textoDeXlsx(bytes) : e === "pptx" ? textoDePptx(bytes) : TEXTO.includes(e) ? textoPlano(bytes) : null;
  if (texto === null) throw new IaError(`Formato no soportado (.${e})`, 415);
  if (!texto.trim()) throw new IaError("El archivo no tiene texto legible", 422);
  return { text: `Contenido del archivo ${nombre}:\n${texto}` };
}
