// Compara la capa de texto, Tesseract y RapidOCR sobre los mismos PNG.
// Desde apps/backend: node scripts/imageOcrCompare.mjs
// Requiere el contenedor smartbills-backend (pdftoppm y tesseract) y
// RAPIDOCR_PYTHON (por defecto /tmp/smartbills-rapidocr/bin/python).
// No guarda las imagenes.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractInvoiceFields } from "../src/services/ocr/extractInvoiceFields.js";

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(backendRoot, "../..");
const emcaliDir = path.join(repoRoot, "docs/presentacion/sprint-7/test emcali domicilio");
const samplePdf = path.join(backendRoot, "src/services/ocr/fixtures/sample-invoice.pdf");
const container = "smartbills-backend";
const rapidPython = process.env.RAPIDOCR_PYTHON || "/tmp/smartbills-rapidocr/bin/python";
const rapidScript = path.join(backendRoot, "scripts/rapidocr_read.py");
const dpi = 150;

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

const enelExpected = {
  supplier: "Enel Colombia S.A. E.S.P.",
  taxId: "860.063.875-8",
  issueDate: "2026-04-01",
  dueDate: "2026-04-15",
  total: 139820
};

function docker(args, options = {}) {
  return execFileSync("docker", args, { encoding: "utf8", maxBuffer: 20_000_000, ...options });
}

function textLayer(pdfPath) {
  return docker(["exec", "-i", container, "pdftotext", "-layout", "-", "-"], { input: readFileSync(pdfPath) });
}

function renderPages(pdfPath, hostDir) {
  docker(["exec", container, "sh", "-c", "rm -rf /tmp/sb-ocr && mkdir -p /tmp/sb-ocr"]);
  docker(["cp", pdfPath, `${container}:/tmp/sb-ocr/in.pdf`]);
  docker(["exec", container, "pdftoppm", "-png", "-r", String(dpi), "/tmp/sb-ocr/in.pdf", "/tmp/sb-ocr/page"]);
  const names = docker(["exec", container, "sh", "-c", "ls /tmp/sb-ocr/page-*.png"]).trim().split("\n").filter(Boolean);
  mkdirSync(hostDir, { recursive: true });
  const hostPages = [];
  for (const containerPath of names) {
    const base = path.basename(containerPath);
    const hostPath = path.join(hostDir, base);
    docker(["cp", `${container}:${containerPath}`, hostPath]);
    hostPages.push(hostPath);
  }
  return hostPages;
}

function tesseractPages(hostPages) {
  const started = Date.now();
  const pages = hostPages.map((hostPath) => {
    const containerPath = `/tmp/sb-ocr/${path.basename(hostPath)}`;
    return docker(["exec", container, "tesseract", containerPath, "stdout", "-l", "spa+eng", "--psm", "6"]);
  });
  return { text: pages.join("\n\n"), ms: Date.now() - started };
}

function rapidPages(hostPages) {
  const started = Date.now();
  const text = execFileSync(rapidPython, [rapidScript, ...hostPages], {
    encoding: "utf8",
    maxBuffer: 20_000_000
  });
  return { text, ms: Date.now() - started };
}

function fieldValue(result, label) {
  return result.fields.find((field) => field.label === label)?.value ?? null;
}

function same(actual, expected) {
  if (expected == null || expected === "") return actual == null || actual === "";
  const left = String(actual ?? "");
  const right = String(expected);
  if (left === right || left.slice(0, 10) === right.slice(0, 10) && /^\d{4}-\d{2}-\d{2}/.test(right)) return true;
  if (/[A-Za-zÁÉÍÓÚáéíóú]/.test(right)) return left.toLowerCase().includes(right.toLowerCase());
  const leftNumber = Number(left.replace(/[^\d.-]/g, ""));
  const rightNumber = Number(right.replace(/[^\d.-]/g, ""));
  return Number.isFinite(leftNumber) && Number.isFinite(rightNumber) && Math.abs(leftNumber - rightNumber) < 0.02;
}

function emcaliSlots(result, row) {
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

function countSlots(slots) {
  const misses = [];
  let hits = 0;
  for (const [name, actual, expected] of slots) {
    if (same(actual, expected)) hits += 1;
    else misses.push(name);
  }
  return { hits, total: slots.length, misses };
}

function coreSlots(result, expected) {
  return [
    ["proveedor", result.supplier, expected.supplier],
    ["nit", result.taxId, expected.taxId],
    ["numero", result.documentNumber, expected.documentNumber],
    ["expedicion", result.issueDate, expected.issueDate],
    ["vencimiento", result.dueDate, expected.dueDate],
    ["iva", result.vat, expected.vat],
    ["total", result.total, expected.total]
  ];
}

function enelPdf() {
  const lines = [
    "FACTURA DE SERVICIO",
    "Enel Colombia S.A. E.S.P.",
    "NIT: 860.063.875-8",
    "Fecha de emision: 01/04/2026",
    "Fecha de vencimiento: 15/04/2026",
    "Total a pagar: 139.820"
  ];
  const commands = ["BT", "/F1 16 Tf", "72 740 Td", "22 TL"];
  lines.forEach((line, index) => {
    const escaped = line.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
    commands.push(index === 0 ? `(${escaped}) Tj` : `T* (${escaped}) Tj`);
  });
  commands.push("ET");
  const stream = commands.join("\n");
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Count 1 /Kids [3 0 R] >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
    `4 0 obj << /Length ${Buffer.byteLength(stream)} >> stream\n${stream}\nendstream\nendobj\n`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n"
  ];
  let body = "%PDF-1.4\n";
  const offsets = [0];
  for (const object of objects) {
    offsets.push(Buffer.byteLength(body));
    body += object;
  }
  const xref = Buffer.byteLength(body);
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index <= objects.length; index += 1) {
    body += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return body;
}

function scoreDocument({ label, pdfPath, row, reference }) {
  const hostDir = mkdtempSync(path.join(tmpdir(), "sb-ocr-pages-"));
  try {
    const layerStarted = Date.now();
    const layerText = textLayer(pdfPath);
    const layerMs = Date.now() - layerStarted;
    const pages = renderPages(pdfPath, hostDir);
    const tess = tesseractPages(pages);
    const rapid = rapidPages(pages);
    const engines = {
      "capa de texto": { result: extractInvoiceFields(layerText), ms: layerMs },
      tesseract: { result: extractInvoiceFields(tess.text), ms: tess.ms },
      rapidocr: { result: extractInvoiceFields(rapid.text), ms: rapid.ms }
    };
    const scores = {};
    for (const [engine, payload] of Object.entries(engines)) {
      const slots = row
        ? emcaliSlots(payload.result, row)
        : coreSlots(payload.result, reference || engines["capa de texto"].result);
      scores[engine] = { ...countSlots(slots), ms: payload.ms, pages: pages.length };
    }
    if (!row) {
      scores["capa de texto"].hits = scores["capa de texto"].total;
      scores["capa de texto"].misses = [];
    }
    return { label, scores };
  } finally {
    rmSync(hostDir, { recursive: true, force: true });
  }
}

function add(totals, scores) {
  for (const [engine, score] of Object.entries(scores)) {
    totals[engine] ??= { hits: 0, total: 0, ms: 0 };
    totals[engine].hits += score.hits;
    totals[engine].total += score.total;
    totals[engine].ms += score.ms;
  }
}

const work = mkdtempSync(path.join(tmpdir(), "sb-ocr-src-"));
const enelPath = path.join(work, "enel-sintetica.pdf");
writeFileSync(enelPath, enelPdf());

const emcaliPdfs = execFileSync("find", [emcaliDir, "-name", "*.pdf"], { encoding: "utf8" })
  .trim()
  .split("\n")
  .filter(Boolean);

const reports = [];
const emcaliTotals = {};
for (const pdfPath of emcaliPdfs) {
  const layer = extractInvoiceFields(textLayer(pdfPath));
  const row = gold.find((item) => item.id === layer.documentNumber);
  const report = scoreDocument({ label: row?.id || path.basename(pdfPath), pdfPath, row });
  reports.push(report);
  add(emcaliTotals, report.scores);
  const line = Object.entries(report.scores)
    .map(([engine, score]) => `${engine} ${score.hits}/${score.total}`)
    .join(" | ");
  console.log(`${report.label} ${line}`);
}

const enelReport = scoreDocument({
  label: "enel-imagen",
  pdfPath: enelPath,
  reference: enelExpected
});
console.log(
  `${enelReport.label} ${Object.entries(enelReport.scores)
    .map(([engine, score]) => `${engine} ${score.hits}/${score.total} ${score.misses.join(",") || "ok"}`)
    .join(" | ")}`
);

const sampleReport = scoreDocument({ label: "factura-comercial", pdfPath: samplePdf });
console.log(
  `${sampleReport.label} ${Object.entries(sampleReport.scores)
    .map(([engine, score]) => `${engine} ${score.hits}/${score.total} ${score.misses.join(",") || "ok"}`)
    .join(" | ")}`
);

console.log("--- EMCALI imagen, suma ---");
for (const [engine, score] of Object.entries(emcaliTotals)) {
  const rate = ((100 * score.hits) / score.total).toFixed(1);
  console.log(`${engine}: ${score.hits}/${score.total} (${rate}%) en ${score.ms} ms`);
}

const outPath = path.join(repoRoot, "docs/sprint-7/prueba-ocr-imagen.json");
writeFileSync(
  outPath,
  JSON.stringify(
    {
      dpi,
      tesseract: "spa+eng --psm 6, el mismo llamado que ocrEngine.js",
      rapidocr: "rapidocr-onnxruntime, modelos chicos PP-OCR en CPU",
      nota: "Los PNG se borran al terminar. Enel es el texto de la prueba unitaria pintado a una imagen, no un PDF real de Enel. La factura comercial se compara contra su propia capa de texto.",
      emcali: reports,
      emcaliTotales: emcaliTotals,
      enel: enelReport,
      comercial: sampleReport
    },
    null,
    2
  )
);
console.log(`escrito ${outPath}`);
rmSync(work, { recursive: true, force: true });
docker(["exec", container, "rm", "-rf", "/tmp/sb-ocr"]);
