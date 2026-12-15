import { prisma } from "../config/prisma.js";
import { invoiceWhereFor } from "./access.js";

const MONTHS = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function utcDay(value) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return date;
}

function roundMoney(value) {
  return Number((Number(value) || 0).toFixed(2));
}

function roundPercent(value) {
  return Number(Number(value).toFixed(1));
}

function fillMonths(byMonth) {
  const keys = [...byMonth.keys()].sort();
  if (!keys.length) {
    return [];
  }

  const [startYear, startMonth] = keys[0].split("-").map(Number);
  const [endYear, endMonth] = keys[keys.length - 1].split("-").map(Number);
  const series = [];
  let year = startYear;
  let monthIndex = startMonth;

  while (year < endYear || (year === endYear && monthIndex <= endMonth)) {
    const key = `${year}-${String(monthIndex).padStart(2, "0")}`;
    const row = byMonth.get(key) || { month: MONTHS[monthIndex], year, value: 0 };
    series.push({
      month: row.month,
      year: row.year,
      label: `${row.month} ${row.year}`,
      value: roundMoney(row.value)
    });
    monthIndex += 1;
    if (monthIndex > 11) {
      monthIndex = 0;
      year += 1;
    }
  }

  return series;
}

function monthChange(series) {
  if (series.length < 2) {
    return null;
  }

  const current = series[series.length - 1];
  const previous = series[series.length - 2];
  const delta = roundMoney(current.value - previous.value);

  return {
    label: current.label,
    previousLabel: previous.label,
    current: current.value,
    previous: previous.value,
    delta,
    percent: previous.value ? roundPercent((delta / previous.value) * 100) : null
  };
}

export function parseDashboardQuery(query = {}) {
  const fromRaw = String(query.from || "").trim();
  const toRaw = String(query.to || "").trim();

  if ((fromRaw && !DATE_RE.test(fromRaw)) || (toRaw && !DATE_RE.test(toRaw))) {
    return { ok: false, status: 400, message: "Usa fechas con formato AAAA-MM-DD." };
  }

  const from = fromRaw ? utcDay(fromRaw) : null;
  const toDay = toRaw ? utcDay(toRaw) : null;

  if ((fromRaw && !from) || (toRaw && !toDay)) {
    return { ok: false, status: 400, message: "La fecha no es válida." };
  }

  const to = toDay
    ? new Date(Date.UTC(toDay.getUTCFullYear(), toDay.getUTCMonth(), toDay.getUTCDate(), 23, 59, 59, 999))
    : null;

  if (from && to && from.getTime() > to.getTime()) {
    return { ok: false, status: 400, message: "La fecha inicial no puede ser posterior a la final." };
  }

  return { ok: true, from, to, fromRaw: fromRaw || null, toRaw: toRaw || null };
}

export function summarizeDashboard(invoices, range = {}) {
  const processedRows = invoices.filter((invoice) => invoice.status === "PROCESSED");
  const total = invoices.length;
  const processed = processedRows.length;
  const queued = invoices.filter((invoice) => invoice.status === "QUEUED" || invoice.status === "PROCESSING").length;
  const error = invoices.filter((invoice) => invoice.status === "ERROR").length;
  const avgConfidence = total
    ? Number(((invoices.reduce((sum, invoice) => sum + (invoice.ocrAverageConfidence || 0), 0) / total) * 100).toFixed(1))
    : 0;

  const bySupplier = new Map();
  for (const invoice of processedRows) {
    const supplier = String(invoice.supplier || "").trim() || "Sin proveedor";
    const key = supplier.toLocaleLowerCase("es");
    const row = bySupplier.get(key) || { supplier, total: 0, count: 0 };
    row.total += Number(invoice.total) || 0;
    row.count += 1;
    bySupplier.set(key, row);
  }

  const totalSpentRaw = processedRows.reduce((sum, invoice) => sum + (Number(invoice.total) || 0), 0);
  const totalVatRaw = processedRows.reduce((sum, invoice) => {
    const vat = Number(invoice.vat) || 0;
    const amount = Number(invoice.total) || 0;
    if (vat < 0 || vat > amount) {
      return sum;
    }
    return sum + vat;
  }, 0);
  const largestRow = processedRows.reduce((best, invoice) => {
    const amount = Number(invoice.total) || 0;
    if (!best || amount > best.total) {
      return { code: invoice.code, supplier: invoice.supplier, total: amount };
    }
    return best;
  }, null);

  const topSuppliers = [...bySupplier.values()]
    .sort((left, right) => right.total - left.total || left.supplier.localeCompare(right.supplier, "es"))
    .slice(0, 5)
    .map((row) => ({
      supplier: row.supplier,
      count: row.count,
      total: roundMoney(row.total),
      share: totalSpentRaw ? roundPercent((row.total / totalSpentRaw) * 100) : 0
    }));

  const byMonth = new Map();
  for (const invoice of processedRows) {
    const date = invoice.issueDate instanceof Date ? invoice.issueDate : new Date(invoice.issueDate);
    if (Number.isNaN(date.getTime())) {
      continue;
    }
    const year = date.getUTCFullYear();
    const monthIndex = date.getUTCMonth();
    const key = `${year}-${String(monthIndex).padStart(2, "0")}`;
    const row = byMonth.get(key) || { month: MONTHS[monthIndex], year, value: 0 };
    row.value += Number(invoice.total) || 0;
    byMonth.set(key, row);
  }

  const monthlySeries = fillMonths(byMonth);

  return {
    kpis: {
      total,
      processed,
      queued,
      error,
      avgConfidence,
      totalSpent: roundMoney(totalSpentRaw),
      totalVat: roundMoney(totalVatRaw),
      averageTicket: processed ? roundMoney(totalSpentRaw / processed) : 0,
      largest: largestRow ? { ...largestRow, total: roundMoney(largestRow.total) } : null,
      monthChange: monthChange(monthlySeries)
    },
    monthlySeries,
    topSuppliers,
    recentInvoices: invoices.slice(0, 5).map((invoice) => ({
      id: invoice.id,
      code: invoice.code,
      supplier: invoice.supplier,
      uploadedAt: invoice.uploadedAt,
      issueDate: invoice.issueDate,
      total: invoice.total,
      status: invoice.status
    })),
    range: {
      from: range.fromRaw || null,
      to: range.toRaw || null
    }
  };
}

export async function loadDashboard(user, query = {}, db = prisma) {
  const parsed = parseDashboardQuery(query);
  if (!parsed.ok) {
    return parsed;
  }

  const invoices = await db.invoice.findMany({
    where: {
      ...invoiceWhereFor(user),
      ...(parsed.from || parsed.to
        ? {
            issueDate: {
              ...(parsed.from ? { gte: parsed.from } : {}),
              ...(parsed.to ? { lte: parsed.to } : {})
            }
          }
        : {})
    },
    orderBy: { uploadedAt: "desc" },
    select: {
      id: true,
      code: true,
      supplier: true,
      uploadedAt: true,
      issueDate: true,
      total: true,
      vat: true,
      status: true,
      ocrAverageConfidence: true,
      ownerId: true
    }
  });

  return { ok: true, status: 200, body: summarizeDashboard(invoices, parsed) };
}
