// deno-lint-ignore-file
// Extrae texto de archivos de Office (DOCX, XLSX, PPTX) sin librerías pesadas: son .zip con XML.
// Gemini no recibe Office directo en los modelos baratos, así que se manda como texto.
import { strFromU8, unzipSync } from "npm:fflate@0.8.2";

export const MAX_CARACTERES = 120_000;

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export function decodificarEntidades(s: string): string {
  return s.replace(/&(#x?[0-9a-fA-F]+|[a-z]+);/g, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTIDADES[e] ?? m;
  });
}

const sinEtiquetas = (xml: string) => decodificarEntidades(xml.replace(/<[^>]+>/g, ""));
const limpiar = (t: string) => t.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_CARACTERES);

function archivos(bytes: Uint8Array, filtro: (nombre: string) => boolean): Record<string, Uint8Array> {
  return unzipSync(bytes, { filter: (f) => filtro(f.name) });
}

/** Texto de un .docx: párrafos separados por salto de línea, tablas como filas con " | ". */
export function textoDeDocx(bytes: Uint8Array): string {
  const f = archivos(bytes, (n) => n === "word/document.xml");
  const xml = f["word/document.xml"];
  if (!xml) return "";
  const t = strFromU8(xml)
    .replace(/<\/w:tc>/g, " | ")
    .replace(/<w:tab\/>/g, "\t")
    .replace(/<w:br\/>/g, "\n")
    .replace(/<\/w:p>/g, "\n");
  return limpiar(sinEtiquetas(t));
}

/** Texto de un .pptx: el de cada diapositiva. */
export function textoDePptx(bytes: Uint8Array): string {
  const f = archivos(bytes, (n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
  const nombres = Object.keys(f).sort((a, b) => parseInt(a.match(/(\d+)\.xml/)![1]) - parseInt(b.match(/(\d+)\.xml/)![1]));
  return limpiar(
    nombres.map((n, i) => `--- Diapositiva ${i + 1} ---\n` + sinEtiquetas(strFromU8(f[n]).replace(/<\/a:p>/g, "\n"))).join("\n"),
  );
}

/** Texto de un .xlsx: por hoja, una línea por fila con "A1: valor | B1: valor". */
export function textoDeXlsx(bytes: Uint8Array): string {
  const f = archivos(bytes, (n) => n === "xl/sharedStrings.xml" || n === "xl/workbook.xml" || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const compartidas: string[] = [];
  if (f["xl/sharedStrings.xml"]) {
    for (const m of strFromU8(f["xl/sharedStrings.xml"]).matchAll(/<si>([\s\S]*?)<\/si>/g)) {
      compartidas.push(sinEtiquetas([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join("")));
    }
  }
  const nombresHojas = f["xl/workbook.xml"] ? [...strFromU8(f["xl/workbook.xml"]).matchAll(/<sheet [^>]*name="([^"]*)"/g)].map((m) => decodificarEntidades(m[1])) : [];
  const hojas = Object.keys(f)
    .filter((n) => n.startsWith("xl/worksheets/"))
    .sort((a, b) => parseInt(a.match(/(\d+)\.xml/)![1]) - parseInt(b.match(/(\d+)\.xml/)![1]));
  const salida: string[] = [];
  hojas.forEach((n, i) => {
    salida.push(`--- Hoja: ${nombresHojas[i] ?? i + 1} ---`);
    for (const fila of strFromU8(f[n]).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
      const celdas: string[] = [];
      for (const c of fila[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = c[1].match(/r="([A-Z]+\d+)"/)?.[1] ?? "";
        const tipo = c[1].match(/t="([^"]*)"/)?.[1];
        const cuerpo = c[2] ?? "";
        let valor = "";
        if (tipo === "s") valor = compartidas[parseInt(cuerpo.match(/<v>(\d+)<\/v>/)?.[1] ?? "-1")] ?? "";
        else if (tipo === "inlineStr") valor = sinEtiquetas(cuerpo);
        else valor = decodificarEntidades(cuerpo.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? "");
        if (valor.trim()) celdas.push(`${ref}: ${valor.trim()}`);
      }
      if (celdas.length) salida.push(celdas.join(" | "));
    }
  });
  return limpiar(salida.join("\n"));
}

/** Texto de cualquier archivo de texto plano (txt, csv, md, json). */
export const textoPlano = (bytes: Uint8Array) => limpiar(new TextDecoder("utf-8", { fatal: false }).decode(bytes));
