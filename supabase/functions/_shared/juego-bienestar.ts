// Lógica del juego /juego-bienestar ("Operación Tanque Lleno") del lado del servidor.
// El servidor recalcula puntos y estado con su propia copia de los casos: nunca confía en lo que mande el navegador.
import { JUEGO } from "./juego-bienestar-casos.ts";

export type Calidad = "healthy" | "warning" | "toxic";
export type Estado = "best" | "ana" | "pablo";
export type Pilar = keyof typeof JUEGO.recomendaciones;

export interface Respuesta {
  caso: number;
  letra: string;
  costo: number;
  delta: number;
  calidad: Calidad;
  pilar: Pilar;
}

export interface Marcador {
  billetera: number;
  salud: number;
}

export const TOTAL_CASOS = JUEGO.casos.length;
export const INICIAL: Marcador = { billetera: JUEGO.billeteraInicial, salud: JUEGO.saludInicial };

export function estadoDe(salud: number): Estado {
  if (salud >= JUEGO.umbrales.best) return "best";
  if (salud >= JUEGO.umbrales.ana) return "ana";
  return "pablo";
}

export function casoPorId(id: number) {
  return JUEGO.casos.find((c) => c.id === id) ?? null;
}

/** Valida una respuesta y la convierte en el registro que se guarda (o null si el caso o la letra no existen). */
export function respuestaDe(caso: number, letra: string): Respuesta | null {
  const c = casoPorId(caso);
  const o = c?.opciones.find((x) => x.letra === String(letra).toUpperCase());
  if (!c || !o) return null;
  return { caso: c.id, letra: o.letra, costo: o.costo, delta: o.delta, calidad: o.calidad as Calidad, pilar: o.pilar as Pilar };
}

/** Aplica las respuestas en orden, igual que el juego: la billetera no baja de 0 y la salud queda entre 0 y 100. */
export function calcular(respuestas: Respuesta[]): Marcador & { estado: Estado } {
  let { billetera, salud } = INICIAL;
  for (const r of respuestas) {
    billetera = Math.max(0, billetera - r.costo);
    salud = Math.max(0, Math.min(100, salud + r.delta));
  }
  return { billetera, salud, estado: estadoDe(salud) };
}

/** Pilares a reforzar: los de las decisiones tóxicas primero, luego las de alerta, sin repetir. */
export function pilaresAReforzar(respuestas: Respuesta[]): Pilar[] {
  const orden: Calidad[] = ["toxic", "warning"];
  const vistos: Pilar[] = [];
  for (const cal of orden) {
    for (const r of respuestas) if (r.calidad === cal && !vistos.includes(r.pilar)) vistos.push(r.pilar);
  }
  return vistos;
}

export interface Recomendacion {
  pilar: Pilar;
  titulo: string;
  acciones: string[];
}

/** Recomendaciones del correo: las de los pilares débiles; si todo fue sano, dos de mantenimiento. */
export function recomendaciones(respuestas: Respuesta[]): Recomendacion[] {
  const debiles = pilaresAReforzar(respuestas);
  const pilares: Pilar[] = debiles.length ? debiles.slice(0, 3) : ["sueno", "pausas"];
  return pilares.map((p) => ({ pilar: p, titulo: JUEGO.recomendaciones[p].titulo, acciones: [...JUEGO.recomendaciones[p].acciones] }));
}

/** El compromiso semanal sugerido: la primera acción del pilar más débil. */
export function compromiso(respuestas: Respuesta[]): string {
  const [p] = pilaresAReforzar(respuestas);
  return JUEGO.recomendaciones[p ?? "sueno"].acciones[0];
}
