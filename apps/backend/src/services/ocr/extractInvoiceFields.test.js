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
