import { assertEquals } from "jsr:@std/assert@1";
import { calcular, compromiso, estadoDe, pilaresAReforzar, recomendaciones, respuestaDe, type Respuesta } from "./juego-bienestar.ts";

const jugar = (letras: string) => letras.split("").map((l, i) => respuestaDe(i + 1, l)!) as Respuesta[];

Deno.test("todo sano: mejor versión y billetera gastada", () => {
  const r = calcular(jugar("BBCA")); // 30+35+30+20 = 115 → 0; salud 80+20+25+25+25 → 100
  assertEquals(r, { billetera: 0, salud: 100, estado: "best" });
});

Deno.test("todo barato: fatiga crónica aunque sobran puntos", () => {
  const r = calcular(jugar("ACAB")); // costo 10+25+10+5 = 50; salud 80-25-30-25-30 → 0
  assertEquals(r, { billetera: 50, salud: 0, estado: "pablo" });
});

Deno.test("mezclas: mejor versión y fatiga normal", () => {
  assertEquals(calcular(jugar("BABC")).estado, "best"); // 80+20-20+20-15 = 85
  assertEquals(calcular(jugar("CABC")).estado, "ana"); // 80-20-20+20-15 = 45
});

Deno.test("umbrales del HTML original", () => {
  assertEquals([estadoDe(65), estadoDe(64), estadoDe(35), estadoDe(34)], ["best", "ana", "ana", "pablo"]);
});

Deno.test("respuestas inválidas", () => {
  assertEquals(respuestaDe(9, "A"), null);
  assertEquals(respuestaDe(1, "D"), null);
  assertEquals(respuestaDe(1, "b")?.letra, "B");
});

Deno.test("recomendaciones: tóxicas primero, sin repetir, máximo 3", () => {
  const rs = jugar("ACAB"); // sueno(t), convivencia(t), pausas(t), desconexion(t)
  assertEquals(pilaresAReforzar(rs), ["sueno", "convivencia", "pausas", "desconexion"]);
  assertEquals(recomendaciones(rs).map((r) => r.pilar), ["sueno", "convivencia", "pausas"]);
  assertEquals(recomendaciones(jugar("BBCA")).map((r) => r.pilar), ["sueno", "pausas"]);
  assertEquals(typeof compromiso(rs), "string");
});
