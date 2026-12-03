// Correr con: deno test --config supabase/functions/secop-sync/deno.json supabase/functions/_shared/licitaciones-email.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { armarAviso, enlacePanel, nombrePropio, oracion } from "./licitaciones-email.ts";

const proceso = {
  entidad: "EMPRESAS PÚBLICAS DE CAICEDONIA",
  referencia: "EPC-01",
  descripcion: "CAPACITACIÓN EMPLEADOS EPC TRABAJO EN EQUIPO, CLIMA LABORAL",
  precio_base: 5000000,
  modalidad: "Contratación régimen especial",
  ciudad: "Caicedonia",
  url: "https://community.secop.gov.co/x",
  categoria: "clima",
  fecha_cierre: null,
};

test("el enlace abre el proceso en el panel", () => {
  assert.equal(enlacePanel("https://www.soyproceso.com/admin/dashboard", "CO1.REQ.1"), "https://www.soyproceso.com/admin/dashboard?vista=licitaciones&proceso=CO1.REQ.1");
});

test("textos en mayúsculas se pasan a oración y nombre propio", () => {
  assert.equal(oracion("CAPACITACIÓN EMPLEADOS EPC"), "Capacitación empleados epc");
  assert.equal(nombrePropio("EMPRESAS PÚBLICAS DE CAICEDONIA"), "Empresas Públicas de Caicedonia");
  assert.equal(oracion("Texto normal"), "Texto normal");
});

test("agrupa por tipo, cuenta procesos y enlaza al panel", () => {
  const ev = (id: number, tipo: string, extra = {}) => ({ id, id_proceso: "CO1.REQ.1", tipo, campo: null, valor_antes: null, valor_ahora: null, secop_procesos: proceso, ...extra });
  const a = armarAviso([ev(1, "nuevo"), ev(2, "documento", { valor_ahora: "ADENDA 1.pdf" })], "https://x.test/admin/dashboard")!;
  assert.equal(a.asunto, "[SECOP] Nuevo (1) · Documento (1)");
  assert.match(a.html, /vista=licitaciones&amp;proceso=CO1\.REQ\.1/);
  assert.match(a.html, /ADENDA 1\.pdf/);
  assert.doesNotMatch(a.html, /CAPACITACIÓN EMPLEADOS/);
  assert.equal(armarAviso([], "https://x.test"), null);
});
