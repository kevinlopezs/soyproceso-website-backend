// Pruebas de las reglas del monitor. Correr con:
//   node --experimental-strip-types --test supabase/functions/_shared/secop-rules.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { aFila, diferencias, evaluar, filaCambio, noticeUid, type ProcesoSocrata } from "./secop-rules.ts";

const base: ProcesoSocrata = {
  id_del_proceso: "CO1.REQ.1",
  modalidad_de_contratacion: "Mínima cuantía",
  fase: "Presentación de oferta",
  precio_base: "9300000",
  fecha_de_ultima_publicaci: "2026-09-30T00:00:00.000",
  respuestas_al_procedimiento: "0",
  adjudicado: "No",
};
const con = (descripcion: string, extra: Partial<ProcesoSocrata> = {}): ProcesoSocrata => ({
  ...base,
  descripci_n_del_procedimiento: descripcion,
  ...extra,
});

test("batería para servidores públicos es apta", () => {
  const p = con("Aplicar, evaluar y diagnosticar la Batería de Instrumentos para la evaluación de los Factores de Riesgo Psicosocial a los servidores públicos del Instituto Nacional de Salud.");
  assert.deepEqual(evaluar(p), { apto: true, motivo: null });
  assert.equal(aFila(p).categoria, "bateria");
});

test("batería con exámenes médicos no es apta", () => {
  const p = con("Exámenes médicos ocupacionales de ingreso, periódicos y aplicación de la batería de riesgo psicosocial para los funcionarios");
  assert.equal(evaluar(p).apto, false);
});

test("atención psicosocial a víctimas no es apta", () => {
  const p = con("Atención psicosocial individual y familiar a la población víctima del conflicto armado", {
    modalidad_de_contratacion: "Contratación régimen especial",
  });
  assert.equal(evaluar(p).apto, false);
});

test("apoyo psicosocial escolar no es apto", () => {
  const p = con("Profesional de apoyo psicosocial para el fortalecimiento del sistema de convivencia escolar de la institución educativa");
  assert.equal(evaluar(p).apto, false);
});

test("contratación directa no es apta", () => {
  const p = con("Aplicación de la batería de riesgo psicosocial a los funcionarios", { modalidad_de_contratacion: "Contratación directa" });
  assert.equal(evaluar(p).apto, false);
});

test("clima laboral con talleres es apto; logística no", () => {
  assert.equal(evaluar(con("Diez talleres de formación lúdica dirigidos a los colaboradores para mejorar el clima laboral")).apto, true);
  assert.equal(evaluar(con("Apoyo logístico para jornadas de intervención al clima laboral de los funcionarios")).apto, false);
});

test("las fechas en otro formato no cuentan como cambio", () => {
  const ahora = aFila(con("Batería de riesgo psicosocial para servidores"));
  const guardado = { ...ahora, fecha_ultima_publicacion: "2026-09-30T00:00:00+00:00", precio_base: "9300000" as unknown as number };
  assert.deepEqual(diferencias(guardado, ahora), []);
});

test("detecta cambio de fase y de ofertas", () => {
  const antes = aFila(con("Batería de riesgo psicosocial para servidores"));
  const ahora = aFila(con("Batería de riesgo psicosocial para servidores", { fase: "Evaluación", respuestas_al_procedimiento: "4" }));
  assert.deepEqual(
    diferencias(antes, ahora).map((c) => c.campo),
    ["fase", "respuestas"],
  );
});

test("la URL de login no se guarda como enlace", () => {
  const p = con("Batería de riesgo psicosocial para servidores", {
    urlproceso: { url: "https://community.secop.gov.co/STS/Users/Login/Index" },
  });
  assert.equal(aFila(p).url, null);
});

test("capacitación de comité de convivencia (Res. 3461) es apta", () => {
  const p = con("Capacitación al comité de convivencia laboral y a los servidores en prevención del acoso laboral y comunicación asertiva");
  assert.equal(evaluar(p).apto, true);
  assert.equal(aFila(p).categoria, "convivencia");
  const q = con("Taller de comunicación asertiva y prevención del acoso laboral para los funcionarios");
  assert.equal(evaluar(q).apto, true);
  assert.equal(aFila(q).categoria, "capacitacion");
});

test("extrae noticeUID y fecha de cierre en hora de Colombia", () => {
  const p = con("Batería de riesgo psicosocial para servidores", {
    urlproceso: { url: "https://community.secop.gov.co/Public/Tendering/OpportunityDetail/Index?noticeUID=CO1.NTC.10960624" },
    fecha_de_recepcion_de: "2026-10-07T00:00:00.000",
  });
  const f = aFila(p);
  assert.equal(f.notice_uid, "CO1.NTC.10960624");
  assert.equal(f.fecha_recepcion_ofertas, "2026-10-07T00:00:00-05:00");
  assert.equal(noticeUid(null), null);
});

test("filaCambio ignora formatos y detecta cambios reales", () => {
  const ahora = aFila(con("Batería de riesgo psicosocial para servidores", { fecha_de_recepcion_de: "2026-10-07T00:00:00.000" }));
  const guardado = { ...ahora, fecha_recepcion_ofertas: "2026-10-07T05:00:00+00:00", precio_base: "9300000" as unknown as number };
  assert.equal(filaCambio(guardado, ahora), false);
  assert.equal(filaCambio({ ...guardado, estado: "Cerrado" }, ahora), true);
});

test("proceso por código UNSPSC entra si es riesgo laboral para trabajadores", () => {
  const p = con("Evaluación de factores de riesgo intralaboral y extralaboral para los funcionarios de la entidad", {
    codigo_principal_de_categoria: "V1.85122201",
  });
  assert.equal(evaluar(p).apto, true);
  const q = con("Servicios médicos de especialistas para la población del municipio", { codigo_principal_de_categoria: "V1.85121608" });
  assert.equal(evaluar(q).apto, false);
});

test("contrato de persona para un cargo no es apto", () => {
  const p = con("El CONTRATISTA en su calidad de trabajador independiente, se obliga a ejecutar actividades de PROFESIONAL DE APOYO PSICOSOCIAL para los trabajadores", {
    modalidad_de_contratacion: "Contratación régimen especial",
  });
  assert.equal(evaluar(p).apto, false);
  const q = con("Prestación de servicios para capacitar en la promoción de la salud mental, el bienestar laboral y la prevención de factores de riesgo psicosocial del talento humano", {
    modalidad_de_contratacion: "Contratación régimen especial",
  });
  assert.equal(evaluar(q).apto, true);
  assert.equal(aFila(q).categoria, "capacitacion");
});

test("talento humano: bienestar laboral para funcionarios es apto; bonos y eventos no", () => {
  const p = con("Prestar servicios para la ejecución de las actividades del plan de bienestar laboral dirigido a los servidores públicos");
  assert.equal(evaluar(p).apto, true);
  assert.equal(aFila(p).categoria, "bienestar");
  assert.equal(evaluar(con("Adquisición de bonos de bienestar social para los servidores públicos")).apto, false);
  assert.equal(evaluar(con("Apoyar la realización del evento denominado noche de los mejores para los funcionarios en bienestar laboral")).apto, false);
});

test("liderazgo e inteligencia emocional para empleados es apto (formación)", () => {
  const p = con("Capacitación a los empleados en liderazgo, trabajo en equipo e inteligencia emocional");
  assert.equal(evaluar(p).apto, true);
  assert.equal(aFila(p).categoria, "formacion");
});

test("entra por clase UNSPSC en categorías adicionales", () => {
  const p = con("Ejecución del plan de bienestar de los funcionarios de la entidad", {
    codigo_principal_de_categoria: "V1.72101500",
    categorias_adicionales: "V1.80111504, V1.93141506",
  });
  assert.equal(evaluar(p).apto, true);
});

test("ofertasUnicas traduce el portafolio y quita repetidas", async () => {
  const { ofertasUnicas } = await import("./secop-rules.ts");
  const filas = ofertasUnicas(
    [
      { identificador_de_la_oferta: "CO1.RPL.1", id_del_proceso_de_compra: "CO1.BDOS.9", nombre_proveedor: "A SAS", valor_de_la_oferta: "100" },
      { identificador_de_la_oferta: "CO1.RPL.1", id_del_proceso_de_compra: "CO1.BDOS.9", nombre_proveedor: "A SAS", valor_de_la_oferta: "100" },
      { identificador_de_la_oferta: "CO1.RPL.2", id_del_proceso_de_compra: "CO1.BDOS.8", nombre_proveedor: "B" },
    ],
    new Map([["CO1.BDOS.9", "CO1.REQ.9"]]),
  );
  assert.equal(filas.length, 1);
  assert.equal(filas[0].id_proceso, "CO1.REQ.9");
  assert.equal(filas[0].valor, 100);
});

test("sin la clase UNSPSC, el mismo objeto no entra", () => {
  assert.equal(evaluar(con("Ejecución del plan de bienestar de los funcionarios de la entidad")).apto, false);
});
