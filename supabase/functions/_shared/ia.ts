// Punto único de IA del análisis: elige proveedor (Gemini por defecto, DeepSeek como alternativa)
// con IA_PROVIDER=gemini|deepseek. Si no se define, usa Gemini cuando hay clave de Gemini.
import {
  borrarArchivo,
  chat,
  claveDeepseek,
  costoAprox as costoDeepseek,
  DEEPSEEK_MODEL,
  DeepseekError,
  paginasEstimadas,
  parsearJson,
  propositoPara,
  subirArchivo,
} from "./analisis-ia.ts";
import { analizableGemini, claveGemini, costoGemini, generar, IaError, modeloGemini, parteDeArchivo, type Uso } from "./ia-gemini.ts";

export type Proveedor = "gemini" | "deepseek";
export interface Acumulado {
  uso: Uso;
  paginas: number;
}

const env = (k: string) => Deno.env.get(k) ?? "";

export function proveedorIa(): Proveedor {
  const p = env("IA_PROVIDER").toLowerCase();
  if (p === "gemini" || p === "deepseek") return p;
  return claveGemini() ? "gemini" : "deepseek";
}

export const iaConfigurada = () => (proveedorIa() === "gemini" ? Boolean(claveGemini()) : Boolean(claveDeepseek()));
export const modeloIa = () => (proveedorIa() === "gemini" ? modeloGemini() : DEEPSEEK_MODEL);
export const formatoAnalizable = (nombre: string) => (proveedorIa() === "gemini" ? analizableGemini(nombre) : propositoPara(nombre) !== null);

/** Errores que no tiene sentido reintentar con otro documento (clave, cuota, saldo, modelo sin acceso). */
export const esErrorFatalIa = (e: unknown) =>
  (e instanceof IaError && e.fatal) || (e instanceof DeepseekError && [401, 402, 403].includes(e.status));

export const costoIa = (uso: Uso, paginas: number) =>
  proveedorIa() === "gemini" ? costoGemini(modeloGemini(), uso) : costoDeepseek(uso, paginas);

function sumar(acc: Acumulado, uso: Uso) {
  acc.uso.entrada += uso.entrada;
  acc.uso.salida += uso.salida;
}

/** Resume un archivo en un JSON usando el prompt de documento. */
export async function resumirArchivo(nombre: string, bytes: Uint8Array, acc: Acumulado, promptDocumento: string): Promise<Record<string, unknown>> {
  let texto: string;
  if (proveedorIa() === "gemini") {
    const r = await generar({
      sistema: promptDocumento,
      partes: [parteDeArchivo(nombre, bytes), { text: `Documento: ${nombre}. Devuelve el JSON.` }],
      json: true,
      maxTokens: 3500,
    });
    sumar(acc, r.uso);
    texto = r.texto;
  } else {
    const proposito = propositoPara(nombre);
    if (!proposito) throw new Error("Formato no soportado");
    const fileId = await subirArchivo(nombre, bytes, proposito);
    try {
      const r = await chat(
        [
          { role: "system", content: promptDocumento },
          { role: "user", content: [{ type: "file", file_id: fileId }, { type: "text", text: `Documento: ${nombre}. Devuelve el JSON.` }] },
        ],
        { json: true, maxTokens: 8000 },
      );
      sumar(acc, r.uso);
      if (proposito === "text_recognition") acc.paginas += paginasEstimadas(bytes.length);
      texto = r.texto;
    } finally {
      await borrarArchivo(fileId);
    }
  }
  const resumen = parsearJson(texto);
  if (!resumen) throw new Error("La IA no devolvió un JSON válido");
  return resumen;
}

/** Síntesis final: recibe todo en texto y devuelve el JSON consolidado. */
export async function sintetizar(sistema: string, usuario: string, acc: Acumulado): Promise<Record<string, unknown>> {
  let texto: string;
  if (proveedorIa() === "gemini") {
    const r = await generar({ sistema, partes: [{ text: usuario }], json: true, maxTokens: 12000 });
    sumar(acc, r.uso);
    texto = r.texto;
    if (!parsearJson(texto)) {
      console.error(`Síntesis no válida (fin=${r.motivoFin}, salida=${r.uso.salida} tokens). Inicio: ${texto.slice(0, 200)} … Final: ${texto.slice(-200)}`);
      throw new Error(`La IA no devolvió un análisis válido (${r.motivoFin ?? "sin motivo"}, ${r.uso.salida} tokens de salida)`);
    }
  } else {
    // DeepSeek a veces corta o ensucia el JSON largo: un reintento con más margen lo suele resolver.
    let r = await chat([{ role: "system", content: sistema }, { role: "user", content: usuario }], { json: true, maxTokens: 12000 });
    sumar(acc, r.uso);
    if (!parsearJson(r.texto)) {
      console.error(`Síntesis DeepSeek no válida (${r.uso.salida} tokens). Final: ${r.texto.slice(-200)}`);
      r = await chat([{ role: "system", content: sistema }, { role: "user", content: `${usuario}\n\nResponde SOLO el objeto JSON, completo y válido.` }], { json: true, maxTokens: 12000 });
      sumar(acc, r.uso);
    }
    texto = r.texto;
  }
  const bruto = parsearJson(texto);
  if (!bruto) throw new Error("La IA no devolvió un análisis válido");
  return bruto;
}
