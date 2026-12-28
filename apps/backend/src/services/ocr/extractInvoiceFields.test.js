import test from "node:test";
import assert from "node:assert/strict";
import {
  extractInvoiceFields,
  mergeExtractedFields,
  parseDate,
  parseMoney
} from "./extractInvoiceFields.js";

const sample = `
FACTURA ELECTRONICA DE VENTA
Editorial Andes S.A.S.
NIT: 900.123.456-7
Fecha de emision: 17/09/2026
Numero de factura: FV-88421
Subtotal: 1.000.000,00
IVA: 190.000,00
Total a pagar: 1.190.000,00
`;

test("extrae campos clave de una factura colombiana", () => {
  const result = extractInvoiceFields(sample);
  assert.equal(result.documentNumber, "FV-88421");
  assert.equal(result.taxId, "900.123.456-7");
  assert.equal(result.issueDate, "2026-09-17");
  assert.equal(result.total, 1190000);
  assert.equal(result.vat, 190000);
  assert.equal(result.subtotal, 1000000);
  assert.match(result.supplier, /Editorial Andes/i);
  assert.equal(result.missingCore, false);
});

test("identifica proveedor aunque el OCR entregue una sola linea", () => {
  const result = extractInvoiceFields(
    "FACTURA ELECTRONICA DE VENTA Editorial Andes SAS NIT: 900.123.456-7 Fecha de emision: 17/09/2026 Total a pagar: 1190000.00"
  );
  assert.match(result.supplier, /Editorial Andes/i);
  assert.equal(result.missingCore, false);
});

test("parsea montos colombianos y fechas latinas", () => {
  assert.equal(parseMoney("1.234.567,89"), 1234567.89);
  assert.equal(parseMoney("1190000.00"), 1190000);
  assert.equal(parseMoney("139.820"), 139820);
  assert.equal(parseMoney("$ 139.820"), 139820);
  assert.equal(parseMoney("1.190.000"), 1190000);
  assert.equal(parseMoney("1.190.000,00"), 1190000);
  assert.equal(parseMoney("1,190,000.50"), 1190000.5);
  assert.equal(parseMoney("139.82"), 139.82);
  assert.equal(parseDate("05/01/2026"), "2026-01-05");
  assert.equal(parseDate("2026-09-17"), "2026-09-17");
  assert.equal(parseMoney(""), null);
});

test("el total con punto de miles no se parte en centavos", () => {
  const result = extractInvoiceFields(`
    Enel Colombia S.A. E.S.P.
    NIT: 860.063.875-8
    Fecha de emision: 01/04/2026
    Fecha de vencimiento: 15/04/2026
    Total a pagar: 139.820
  `);
  assert.equal(result.total, 139820);
  assert.equal(result.issueDate, "2026-04-01");
  assert.equal(result.dueDate, "2026-04-15");
  assert.equal(result.fields.find((field) => field.label === "Fecha de vencimiento").value, "2026-04-15");
});

test("el vencimiento no reemplaza la fecha de emision cuando esta falta", () => {
  const result = extractInvoiceFields(`
    Papeleria Mundial SAS
    NIT: 900.445.110-1
    Fecha de vencimiento: 20/03/2026
    Total a pagar: 249.900
  `);
  assert.equal(result.total, 249900);
  assert.equal(result.dueDate, "2026-03-20");
  assert.equal(result.issueDate, null);
  assert.equal(result.fields.find((field) => field.label === "Fecha").value, "No identificado");
  assert.equal(result.fields.find((field) => field.label === "Fecha").confidence < 0.5, true);
});

test("si no hay vencimiento el campo existe y no usa la fecha de hoy", () => {
  const today = new Date().toISOString().slice(0, 10);
  const result = extractInvoiceFields("Documento sin estructura comercial");
  const due = result.fields.find((field) => field.label === "Fecha de vencimiento");
  const issued = result.fields.find((field) => field.label === "Fecha");
  assert.equal(due.value, "No identificado");
  assert.equal(issued.value, "No identificado");
  assert.equal(issued.value === today, false);
  assert.equal(result.issueDate, null);
});

test("marca error de identificacion si falta NIT y total", () => {
  const result = extractInvoiceFields("Documento sin estructura comercial");
  assert.equal(result.missingCore, true);
  assert.equal(result.taxId, "No detectado");
});

test("deriva subtotal cuando solo hay total e IVA", () => {
  const result = extractInvoiceFields(`
    Editorial Norte
    NIT: 800123456-1
    IVA: 19000
    Total a pagar: 119000
  `);
  assert.equal(result.total, 119000);
  assert.equal(result.vat, 19000);
  assert.equal(result.subtotal, 100000);
});

const emcaliBill = `
EMPRESAS MUNICIPALES DE CALI E.I.C.E. E.S.P. Nit: 890.399.003-4
No. Pago Electronico 539480615 DOCUMENTO EQUIVALENTE ELECTRONICO 20633553
TOTAL A PAGAR $ 608,987.00 FECHA DE VENCIMIENTO Diciembre 02-2026 FECHA DE EXPEDICION Noviembre 23-2026
Periodo Facturacion OCT 03 a NOV 03
Proveedor Tecnologico: Carvajal Tecnologia y Servicios S.A.S Nit: 890.321.151-0
ACUEDUCTO Uso Residencial TOTAL $115,600.00 ALCANTARILLADO Uso Residencial TOTAL $121,193.00
ENERGIA Uso Residencial Consumo Actual 236 KWH Valor Consumo Energia 236.00 924.30 TOTAL $262,418.65
ASEO uso residencial TOTAL $70,840.00 ALUMBRADO PUBLICO TOTAL $34,767.88
SubTotal Servicios EMCALI 499,211.65 SubTotal Otros Servicios + AP + TS 110,020.35 + IVA .00
`;

test("un documento equivalente de EMCALI no usa al proveedor tecnologico ni el resto de Facturacion", () => {
  const result = extractInvoiceFields(emcaliBill);
  const value = (label) => result.fields.find((field) => field.label === label)?.value;

  assert.equal(result.profile, "emcali");
  assert.equal(result.supplier, "Empresas Municipales de Cali E.I.C.E. E.S.P.");
  assert.equal(result.taxId, "890.399.003-4");
  assert.equal(result.documentNumber, "539480615");
  assert.equal(value("Documento equivalente"), "20633553");
  assert.equal(result.issueDate, "2026-11-23");
  assert.equal(result.dueDate, "2026-12-02");
  assert.equal(result.total, 608987);
  assert.equal(result.vat, 0);
  assert.equal(result.subtotal, 608987);
  assert.equal(value("Consumo actual (kWh)"), "236");
  assert.equal(value("Valor unitario (kWh)"), "924.30");
  assert.equal(value("Energia"), "262418.65");
  assert.equal(value("Acueducto"), "115600.00");
  assert.equal(value("Alcantarillado"), "121193.00");
  assert.equal(value("Aseo"), "70840.00");
  assert.equal(value("Alumbrado publico"), "34767.88");
  assert.equal(value("Servicios EMCALI"), "499211.65");
  assert.equal(result.documentNumber === "cion", false);
});

test("EMCALI conserva la operación mensual aunque un abono reduzca el pago", () => {
  const result = extractInvoiceFields(`
    EMPRESAS MUNICIPALES DE CALI DOCUMENTO EQUIVALENTE ELECTRONICO 123456
    TOTAL A PAGAR $ 90,000.00 + IVA .00
    TOTAL OPERACIÓN MES 110,000.00 VALOR TOTAL 110,000.00 - Aplicación 20,000.00
  `);
  assert.equal(result.subtotal, 110000);
  assert.equal(result.fields.find(field => field.label === "Subtotal").value, "110000.00");
  assert.equal(result.total, 90000);
});

test("EMCALI separa cuentas vencidas del subtotal sin descontar el IVA dos veces", () => {
  const result = extractInvoiceFields(`
    EMPRESAS MUNICIPALES DE CALI DOCUMENTO EQUIVALENTE ELECTRONICO 123456
    TOTAL A PAGAR $ 150,000.00 + IVA 500.00
    TOTAL OPERACION MES $ 120.000,50 + Cuentas Vencidas 29,999.50
  `);
  assert.equal(result.subtotal, 120000.5);
  assert.equal(result.total, 150000);
  assert.equal(result.vat, 500);
});

test("el IVA de EMCALI sale de la linea + IVA y no del numero del documento", () => {
  const result = extractInvoiceFields(`
    EMPRESAS MUNICIPALES DE CALI E.I.C.E. E.S.P. Nit: 890.399.003-4
    Pago Electronico 539480569 DOCUMENTO EQUIVALENTE ELECTRONICO 20634036
    TOTAL A PAGAR $ 1,134,151.00 FECHA DE VENCIMIENTO Diciembre 02-2026 FECHA DE EXPEDICION Noviembre 23-2026
    Valor Consumo Energia 653.00 924.30 TOTAL $727,611.08
    + IVA 532.19
  `);
  assert.equal(result.vat, 532.19);
  assert.equal(result.total, 1134151);
  assert.equal(result.subtotal, 1133618.81);
  assert.equal(result.fields.find((field) => field.label === "Consumo actual (kWh)").value, "653");
});

test("una cuenta EMCALI sin bloque de energia deja el kWh vacio", () => {
  const result = extractInvoiceFields(`
    EMPRESAS MUNICIPALES DE CALI E.I.C.E. E.S.P. Nit: 890.399.003-4
    Pago Electronico 539480690 DOCUMENTO EQUIVALENTE ELECTRONICO 20634035
    TOTAL A PAGAR $ 100,242.00 FECHA DE VENCIMIENTO Diciembre 02-2026 FECHA DE EXPEDICION Noviembre 23-2026
    ASEO uso comercial TOTAL $100,242.00
    SubTotal Servicios EMCALI .00 SubTotal Otros Servicios 100,242.00 + IVA .00
  `);
  assert.equal(result.documentNumber, "539480690");
  assert.equal(result.total, 100242);
  assert.equal(result.vat, 0);
  assert.equal(result.fields.some((field) => field.label === "Consumo actual (kWh)"), false);
  assert.equal(result.fields.find((field) => field.label === "Aseo").value, "100242.00");
  assert.equal(result.fields.find((field) => field.label === "Servicios EMCALI").value, "0.00");
});

test("pdftotext deja el numero equivalente antes de la palabra ELECTRONICO y el total de aseo despues del alumbrado", () => {
  const result = extractInvoiceFields(`
    EMPRESAS MUNICIPALES DE CALI E.I.C.E. E.S.P.
    DOCUMENTO EQUIVALENTE                       20633553
    Nit: 890.399.003-4 ELECTRONICO
    No. Pago Electronico 539480615
    TOTAL A PAGAR $ 608,987.00
    FECHA DE VENCIMIENTO Diciembre 02-2026 FECHA DE EXPEDICION Noviembre 23-2026
    ASEO uso residencial ALUMBRADO PUBLICO CALI 34,648.62 TOTAL $34,767.88 detalle TOTAL $70,840.00 TASA SEGURIDAD TOTAL $4,412.47
    + IVA .00
  `);
  assert.equal(result.fields.find((field) => field.label === "Documento equivalente").value, "20633553");
  assert.equal(result.fields.find((field) => field.label === "Aseo").value, "70840.00");
  assert.equal(result.fields.find((field) => field.label === "Alumbrado publico").value, "34767.88");
});

test("el perfil EMCALI no deja que el modelo reemplace al proveedor del servicio", () => {
  const rules = extractInvoiceFields(emcaliBill);
  const merged = mergeExtractedFields(rules, { supplier: "Carvajal Tecnologia y Servicios S.A.S", vat: "20633553" });
  assert.equal(merged.supplier, "Empresas Municipales de Cali E.I.C.E. E.S.P.");
  assert.equal(merged.vat, 0);
});

test("fusiona extraccion por reglas con resultado de modelo", () => {
  const rules = extractInvoiceFields(sample);
  const merged = mergeExtractedFields(rules, {
    supplier: "Editorial Andes S.A.S.",
    taxId: "900.123.456-7",
    total: "1190000"
  });
  assert.equal(merged.supplier, "Editorial Andes S.A.S.");
  assert.equal(merged.total, 1190000);
  assert.equal(merged.missingCore, false);
});
