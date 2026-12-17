import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { extractInvoiceFields } from "./extractInvoiceFields.js";
import { extractDocumentPages, serializeOcrText } from "./ocrEngine.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../../");
const pdfDir = path.join(repoRoot, "docs/presentacion/sprint-7/test emcali domicilio");
const baselineCommit = "c66a525";

const gold = [
  { id: "539480379", equivalent: "20633499", vat: 0, total: 439583, kwh: "215", unit: "955.13", energy: "246423.33", acueducto: "46984.00", alcantarillado: "44414.00", aseo: "63006.00", alumbrado: "34648.62" },
  { id: "539480615", equivalent: "20633553", vat: 0, total: 608987, kwh: "236", unit: "924.30", energy: "262418.65", acueducto: "115600.00", alcantarillado: "121193.00", aseo: "70840.00", alumbrado: "34767.88" },
  { id: "539480465", equivalent: "20632608", vat: 0, total: 632344, kwh: "189", unit: "955.13", energy: "216623.00", acueducto: "152323.00", alcantarillado: "162133.00", aseo: "63006.00", alumbrado: "34648.62" },
  { id: "539480690", equivalent: "20634035", vat: 0, total: 100242, kwh: null, unit: null, energy: null, acueducto: null, alcantarillado: null, aseo: "100242.00", alumbrado: null },
  { id: "539480953", equivalent: "20633556", vat: 0, total: 607042, kwh: "196", unit: "955.13", energy: "224646.28", acueducto: "136522.00", alcantarillado: "144475.00", aseo: "63006.00", alumbrado: "34648.62" },
  { id: "539480987", equivalent: "20633501", vat: 0, total: 202207, kwh: "3", unit: "924.30", energy: "71704.46", acueducto: "18973.00", alcantarillado: "9158.00", aseo: "46846.00", alumbrado: "52906.84" },
  { id: "539480824", equivalent: "20632609", vat: 0, total: 1293787, kwh: "50", unit: "955.13", energy: "248262.83", acueducto: "63068.00", alcantarillado: "62364.00", aseo: "63006.00", alumbrado: "34746.79" },
  { id: "539480569", equivalent: "20634036", vat: 532.19, total: 1134151, kwh: "653", unit: "924.30", energy: "727611.08", acueducto: "110917.00", alcantarillado: "115807.00", aseo: "100242.00", alumbrado: "69313.32" },
  { id: "539480450", equivalent: "20633558", vat: 0, total: 1246927, kwh: "756", unit: "955.13", energy: "868238.84", acueducto: "99874.00", alcantarillado: "103500.00", aseo: "126011.00", alumbrado: "34729.47" },
  { id: "539480563", equivalent: "20633503", vat: 0, total: 1269006, kwh: "771", unit: "924.30", energy: "859412.54", acueducto: "80845.13", alcantarillado: "80596.00", aseo: "100242.00", alumbrado: "69656.19" },
  { id: "539480206", equivalent: "20632610", vat: 0, total: 283614, kwh: "11", unit: "955.13", energy: "12689.94", acueducto: "84162.00", alcantarillado: "85900.00", aseo: "63219.00", alumbrado: "34935.19" }
];

function money(value) {
  if (value == null) return null;
  return Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function billText(row) {
  const services = [
    row.acueducto == null ? "" : `ACUEDUCTO Uso Residencial TOTAL $${money(row.acueducto)} `,
    row.alcantarillado == null ? "" : `ALCANTARILLADO Uso Residencial TOTAL $${money(row.alcantarillado)} `,
    row.kwh == null ? "" : `ENERGIA Valor Consumo Energia ${row.kwh}.00 ${row.unit} TOTAL $${money(row.energy)} `,
    `ASEO Uso Residencial TOTAL $${money(row.aseo)} `,
    row.alumbrado == null ? "" : `ALUMBRADO PUBLICO TOTAL $${money(row.alumbrado)} `
  ].join("");
  const vat = row.vat === 0 ? ".00" : money(row.vat);
  return [
    "EMPRESAS MUNICIPALES DE CALI E.I.C.E. E.S.P. Nit: 890.399.003-4",
    `No. Pago Electronico ${row.id} DOCUMENTO EQUIVALENTE ELECTRONICO ${row.equivalent}`,
    `TOTAL A PAGAR $ ${money(row.total)} FECHA DE VENCIMIENTO Diciembre 02-2026 FECHA DE EXPEDICION Noviembre 23-2026`,
    "Periodo Facturacion OCT 03 a NOV 03",
    "Proveedor Tecnologico: Carvajal Tecnologia y Servicios S.A.S",
    services,
    `+ IVA ${vat}`
  ].join("\n");
}

function fieldValue(result, label) {
  return result.fields.find((field) => field.label === label)?.value ?? null;
}

function same(actual, expected) {
  if (expected == null) return actual == null || actual === "";
  const left = Number(String(actual).replace(/[^\d.-]/g, ""));
  const right = Number(expected);
  if (Number.isFinite(left) && Number.isFinite(right)) return Math.abs(left - right) < 0.02;
  return String(actual) === String(expected);
}

function slots(result, row) {
  return [
    ["proveedor", result.supplier, "Empresas Municipales de Cali E.I.C.E. E.S.P."],
    ["numero", result.documentNumber, row.id],
    ["expedicion", result.issueDate, "2026-11-23"],
    ["vencimiento", result.dueDate, "2026-12-02"],
    ["iva", result.vat, row.vat],
    ["total", result.total, row.total],
    ["equivalente", fieldValue(result, "Documento equivalente"), row.equivalent],
    ["kwh", fieldValue(result, "Consumo actual (kWh)"), row.kwh],
    ["unitario", fieldValue(result, "Valor unitario (kWh)"), row.unit],
    ["energia", fieldValue(result, "Energia"), row.energy],
    ["acueducto", fieldValue(result, "Acueducto"), row.acueducto],
    ["alcantarillado", fieldValue(result, "Alcantarillado"), row.alcantarillado],
    ["aseo", fieldValue(result, "Aseo"), row.aseo],
    ["alumbrado", fieldValue(result, "Alumbrado publico"), row.alumbrado]
  ];
}

function score(extract, texts) {
  const perField = {};
  let hits = 0;
  let total = 0;
  for (const row of gold) {
    const result = extract(texts.get(row.id));
    for (const [name, actual, expected] of slots(result, row)) {
      total += 1;
      perField[name] ??= { hits: 0, total: 0 };
      perField[name].total += 1;
      if (same(actual, expected)) {
        hits += 1;
        perField[name].hits += 1;
      }
    }
  }
  return { hits, total, perField };
}

function report(label, before, after) {
  const line = (scorecard) => `${scorecard.hits}/${scorecard.total} (${((100 * scorecard.hits) / scorecard.total).toFixed(1)}%)`;
  console.log(`EMCALI ${label} antes ${line(before)} despues ${line(after)}`);
  for (const name of Object.keys(after.perField)) {
    console.log(`  ${name}: ${before.perField[name].hits}/${before.perField[name].total} -> ${after.perField[name].hits}/${after.perField[name].total}`);
  }
}

async function baselineExtractor() {
  const source = execFileSync("git", ["show", `${baselineCommit}:apps/backend/src/services/ocr/extractInvoiceFields.js`], {
    cwd: repoRoot,
    encoding: "utf8",
    env: { ...process.env, PATH: `/opt/homebrew/bin:/usr/bin:${process.env.PATH || ""}` }
  });
  const file = path.join(mkdtempSync(path.join(tmpdir(), "emcali-baseline-")), "baseline.mjs");
  writeFileSync(file, source);
  const module = await import(pathToFileURL(file).href);
  return module.extractInvoiceFields;
}

test("la precision EMCALI sube frente al lector comercial de main", async () => {
  const beforeExtract = await baselineExtractor();
  const texts = new Map(gold.map((row) => [row.id, billText(row)]));
  const before = score(beforeExtract, texts);
  const after = score(extractInvoiceFields, texts);
  report("plantilla", before, after);
  assert.equal(after.hits, after.total);
  assert.ok(after.hits > before.hits);
});

test("la precision sobre los 11 PDF de domicilio sube frente a main", { skip: !existsSync(pdfDir) && "sin la carpeta local de PDF" }, async () => {
  const beforeExtract = await baselineExtractor();
  const texts = new Map();
  for (const name of readdirSync(pdfDir).filter((file) => file.toLowerCase().endsWith(".pdf"))) {
    const extracted = await extractDocumentPages({
      filePath: path.join(pdfDir, name),
      mimeType: "application/pdf"
    });
    const text = serializeOcrText(extracted.pages);
    const result = extractInvoiceFields(text);
    texts.set(result.documentNumber, text);
  }
  assert.equal(texts.size, gold.length);
  const before = score(beforeExtract, texts);
  const after = score(extractInvoiceFields, texts);
  report("PDF", before, after);
  assert.equal(after.hits, after.total);
  assert.ok(after.hits > before.hits);
});
