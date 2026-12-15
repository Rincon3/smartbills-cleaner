import { Router } from "express";
import fs from "fs";
import multer from "multer";
import { prisma } from "../config/prisma.js";
import { requireRole } from "../middleware/auth.js";
import { canReadInvoice, invoiceWhereFor } from "../services/access.js";
import { createAuditLog } from "../services/auditService.js";
import { indexInvoiceChunks } from "../services/chunkIndexService.js";
import { isEmbeddingUnavailable } from "../utils/titanEmbeddings.js";
import { invoicesToCsv } from "../services/invoiceCsv.js";
import { searchInvoicesHybrid } from "../services/invoiceSearchService.js";
import { processInvoiceDocument } from "../services/ocr/processInvoiceDocument.js";
import { getClientIp } from "../utils/http.js";
import { resolveStoredFile, uploadsDir } from "../utils/paths.js";

function notFound(res) {
  return res.status(404).json({ message: "Factura no encontrada" });
}

function storedIssueDate(value) {
  // La columna es obligatoria. Sin fecha leída, el campo visible queda "No identificado".
  const parsed = value ? new Date(value) : null;
  if (!parsed || Number.isNaN(parsed.getTime())) {
    return new Date();
  }
  return parsed;
}

async function findReadableInvoice(req, include) {
  const invoice = await prisma.invoice.findUnique({
    where: { id: req.params.id },
    ...(include ? { include } : {})
  });

  if (!canReadInvoice(req.user, invoice)) {
    return null;
  }

  return invoice;
}

fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const uniquePrefix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${uniquePrefix}-${file.originalname.replace(/\s+/g, "-")}`);
  }
});

const allowedMimeTypes = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/tiff"
];

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!allowedMimeTypes.includes(file.mimetype)) {
      return cb(new Error("Formato no soportado"));
    }

    return cb(null, true);
  }
});

function buildInvoiceCode(seed) {
  const safe = String(seed || "")
    .replace(/[^A-Za-z0-9/-]/g, "")
    .slice(0, 24)
    .toUpperCase();

  if (safe.length >= 4) {
    return safe;
  }

  return `INV-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;
}

async function uniqueInvoiceCode(seed) {
  let code = buildInvoiceCode(seed);
  let suffix = 1;

  while (await prisma.invoice.findUnique({ where: { code } })) {
    code = `${buildInvoiceCode(seed)}-${suffix}`;
    suffix += 1;
  }

  return code;
}

function toInvoiceResponse(invoice) {
  return {
    id: invoice.id,
    code: invoice.code,
    supplier: invoice.supplier,
    taxId: invoice.taxId,
    issueDate: invoice.issueDate,
    subtotal: invoice.subtotal,
    vat: invoice.vat,
    total: invoice.total,
    status: invoice.status,
    fileName: invoice.fileName,
    filePath: invoice.filePath,
    mimeType: invoice.mimeType,
    storageProvider: invoice.storageProvider,
    uploadedAt: invoice.uploadedAt,
    ocrAverageConfidence: invoice.ocrAverageConfidence,
    ocrEngine: invoice.ocrEngine,
    ocrRawText: invoice.ocrRawText,
    pageCount: invoice.pageCount,
    ownerId: invoice.ownerId,
    fields: invoice.fields
  };
}

export const invoiceRouter = Router();

invoiceRouter.get("/search", async (req, res) => {
  const result = await searchInvoicesHybrid(req.query, req.user);
  return res.json({
    invoices: result.invoices.map((invoice) => ({
      ...toInvoiceResponse(invoice),
      score: invoice.score,
      matchPage: invoice.matchPage,
      matchSection: invoice.matchSection,
      matchText: invoice.matchText
    })),
    elapsedMs: result.elapsedMs,
    mode: result.mode,
    withinSla: result.elapsedMs < 4000
  });
});

invoiceRouter.get("/export", async (req, res) => {
  const format = String(req.query.format || "csv").trim().toLowerCase();

  if (format === "xlsx" || format === "xls") {
    return res.status(400).json({ message: "Solo se admite formato CSV" });
  }

  if (format && format !== "csv") {
    return res.status(400).json({ message: "Solo se admite formato CSV" });
  }

  const invoices = await prisma.invoice.findMany({
    where: invoiceWhereFor(req.user),
    orderBy: { issueDate: "desc" }
  });

  const csv = invoicesToCsv(invoices);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="facturas.csv"');
  return res.status(200).send(csv);
});

invoiceRouter.get("/", async (req, res) => {
  const { status, supplier, from, to } = req.query;

  const invoices = await prisma.invoice.findMany({
    where: {
      ...invoiceWhereFor(req.user),
      ...(status ? { status } : {}),
      ...(supplier
        ? {
            supplier: {
              contains: supplier,
              mode: "insensitive"
            }
          }
        : {}),
      ...(from || to
        ? {
            issueDate: {
              ...(from ? { gte: new Date(from) } : {}),
              ...(to ? { lte: new Date(to) } : {})
            }
          }
        : {})
    },
    include: { fields: true },
    orderBy: { uploadedAt: "desc" }
  });

  return res.json(invoices.map(toInvoiceResponse));
});

invoiceRouter.get("/:id", async (req, res) => {
  const invoice = await findReadableInvoice(req, { fields: true });

  if (!invoice) {
    return notFound(res);
  }

  return res.json(toInvoiceResponse(invoice));
});

invoiceRouter.get("/:id/file", async (req, res) => {
  const invoice = await findReadableInvoice(req);

  if (!invoice) {
    return notFound(res);
  }

  const diskPath = resolveStoredFile(invoice.filePath);

  if (!fs.existsSync(diskPath)) {
    return res.status(404).json({ message: "El archivo original no esta disponible" });
  }

  res.setHeader("Content-Type", invoice.mimeType || "application/octet-stream");
  res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(invoice.fileName)}"`);
  return fs.createReadStream(diskPath).pipe(res);
});

invoiceRouter.get("/:id/chunks", async (req, res) => {
  const invoice = await findReadableInvoice(req, {
    chunks: {
      orderBy: { page: "asc" }
    }
  });

  if (!invoice) {
    return notFound(res);
  }

  return res.json(
    invoice.chunks.map((chunk) => ({
      id: chunk.id,
      invoiceId: invoice.id,
      invoiceCode: invoice.code,
      page: chunk.page,
      section: chunk.section,
      text: chunk.text,
      chunkSource: chunk.chunkSource,
      citation: `[Factura ${invoice.code}, pág. ${chunk.page}]`
    }))
  );
});

invoiceRouter.post("/upload", requireRole("ADMIN", "ANALYST"), upload.single("file"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: "Archivo requerido" });
  }

  let ocr;

  try {
    ocr = await processInvoiceDocument({
      filePath: req.file.path,
      mimeType: req.file.mimetype
    });
  } catch (error) {
    console.error("OCR failed", error);
    ocr = {
      supplier: "No identificado",
      taxId: "No detectado",
      issueDate: null,
      dueDate: null,
      subtotal: 0,
      vat: 0,
      total: 0,
      documentNumber: null,
      fields: [
        { label: "Proveedor", value: "No identificado", confidence: 0.2 },
        { label: "NIT", value: "No detectado", confidence: 0.2 },
        { label: "Fecha", value: "No identificado", confidence: 0.2 },
        { label: "Fecha de vencimiento", value: "No identificado", confidence: 0.2 },
        { label: "Subtotal", value: "0.00", confidence: 0.2 },
        { label: "IVA", value: "0.00", confidence: 0.2 },
        { label: "Total", value: "0.00", confidence: 0.2 }
      ],
      averageConfidence: 0.15,
      status: "ERROR",
      ocrEngine: "error",
      ocrRawText: "",
      pageCount: 1,
      pages: []
    };
  }

  const created = await prisma.invoice.create({
    data: {
      code: await uniqueInvoiceCode(ocr.documentNumber || `${Date.now()}`),
      supplier: ocr.supplier,
      taxId: ocr.taxId,
      issueDate: storedIssueDate(ocr.issueDate),
      subtotal: ocr.subtotal,
      vat: ocr.vat,
      total: ocr.total,
      status: ocr.status,
      fileName: req.file.originalname,
      filePath: `/uploads/${req.file.filename}`,
      mimeType: req.file.mimetype,
      storageProvider: "LOCAL",
      ownerId: req.user.id,
      ocrAverageConfidence: ocr.averageConfidence,
      ocrEngine: ocr.ocrEngine,
      ocrRawText: ocr.ocrRawText,
      pageCount: ocr.pageCount,
      fields: {
        create: ocr.fields
      }
    },
    include: { fields: true }
  });

  try {
    await indexInvoiceChunks(created.id, ocr.pages);
  } catch (error) {
    if (!isEmbeddingUnavailable(error)) {
      throw error;
    }
    console.error("Factura guardada sin vectores Titan; no se mezcla hash en vector(1024).", error.message);
  }

  await createAuditLog({
    action: "UPLOAD",
    entity: "invoice",
    entityId: created.id,
    userId: req.user.id,
    ipAddress: getClientIp(req),
    metadata: {
      fileName: req.file.originalname,
      storageProvider: "LOCAL",
      ocrEngine: created.ocrEngine,
      pageCount: created.pageCount
    }
  });

  return res.status(201).json(toInvoiceResponse(created));
});

invoiceRouter.put("/:id", requireRole("ADMIN", "ANALYST"), async (req, res) => {
  const { supplier, taxId, issueDate, subtotal, vat, total, status, fields } = req.body;
  const existing = await findReadableInvoice(req, { fields: true });

  if (!existing) {
    return notFound(res);
  }

  await prisma.invoiceField.deleteMany({ where: { invoiceId: existing.id } });

  const updated = await prisma.invoice.update({
    where: { id: existing.id },
    data: {
      supplier,
      taxId,
      issueDate: new Date(issueDate),
      subtotal: Number(subtotal),
      vat: Number(vat),
      total: Number(total),
      status,
      ocrAverageConfidence: Number(
        (
          (fields || []).reduce((sum, field) => sum + Number(field.confidence || 0), 0) /
          Math.max((fields || []).length, 1)
        ).toFixed(2)
      ),
      ocrEngine: existing.ocrEngine,
      ocrRawText: existing.ocrRawText,
      pageCount: existing.pageCount,
      fields: {
        create: (fields || []).map((field) => ({
          label: field.label,
          value: field.value,
          confidence: Number(field.confidence)
        }))
      }
    },
    include: { fields: true }
  });

  try {
    await indexInvoiceChunks(updated.id);
  } catch (error) {
    if (!isEmbeddingUnavailable(error)) {
      throw error;
    }
    console.error("Edición guardada sin vectores Titan; no se mezcla hash en vector(1024).", error.message);
  }

  await createAuditLog({
    action: "EDIT",
    entity: "invoice",
    entityId: updated.id,
    userId: req.user.id,
    ipAddress: getClientIp(req),
    metadata: { status: updated.status }
  });

  return res.json(toInvoiceResponse(updated));
});

invoiceRouter.delete("/:id", requireRole("ADMIN", "ANALYST"), async (req, res) => {
  const invoice = await findReadableInvoice(req);

  if (!invoice) {
    return notFound(res);
  }

  const diskPath = resolveStoredFile(invoice.filePath);

  if (fs.existsSync(diskPath)) {
    fs.unlinkSync(diskPath);
  }

  await prisma.invoice.delete({ where: { id: invoice.id } });

  await createAuditLog({
    action: "DELETE",
    entity: "invoice",
    entityId: invoice.id,
    userId: req.user.id,
    ipAddress: getClientIp(req),
    metadata: { fileName: invoice.fileName }
  });

  return res.status(204).send();
});

