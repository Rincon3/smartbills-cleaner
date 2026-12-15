import test from "node:test";
import assert from "node:assert/strict";
import { loadDashboard, parseDashboardQuery } from "./dashboardSummary.js";

const analystA = { id: "user-a", role: "ANALYST" };

function invoice(overrides) {
  return {
    id: overrides.code,
    code: overrides.code,
    supplier: "Proveedor",
    ownerId: "user-a",
    total: 1000,
    status: "PROCESSED",
    issueDate: new Date("2026-03-10T00:00:00.000Z"),
    uploadedAt: new Date("2026-03-11T00:00:00.000Z"),
    ocrAverageConfidence: 0.8,
    ...overrides
  };
}

function fakeDb(invoices) {
  const state = { calls: 0 };
  return {
    state,
    invoice: {
      findMany: async ({ where, orderBy }) => {
        state.calls += 1;
        const rows = invoices.filter((row) => matchWhere(row, where));
        if (orderBy?.uploadedAt === "desc") {
          rows.sort((left, right) => new Date(right.uploadedAt) - new Date(left.uploadedAt));
        }
        return rows;
      }
    }
  };
}

function matchWhere(row, where = {}) {
  if (where.ownerId && row.ownerId !== where.ownerId) {
    return false;
  }
  const issueDate = new Date(row.issueDate);
  if (where.issueDate?.gte && issueDate < new Date(where.issueDate.gte)) {
    return false;
  }
  if (where.issueDate?.lte && issueDate > new Date(where.issueDate.lte)) {
    return false;
  }
  return true;
}

const corpus = [
  invoice({ code: "A-ENEL-MAR", supplier: "Enel Colombia", total: 380800, vat: 60800, issueDate: new Date("2026-03-10T00:00:00.000Z") }),
  invoice({ code: "A-ENEL-ABR", supplier: "enel colombia", total: 100000, issueDate: new Date("2026-04-02T00:00:00.000Z") }),
  invoice({ code: "A-CLARO", supplier: "Claro", total: 50000, vat: 9500, issueDate: new Date("2026-04-08T00:00:00.000Z") }),
  invoice({ code: "A-COLA", supplier: "No entra", total: 999999, vat: 50000, status: "QUEUED", issueDate: new Date("2026-04-09T00:00:00.000Z") }),
  invoice({ code: "B-TERPEL", supplier: "Terpel", ownerId: "user-b", total: 900000, issueDate: new Date("2026-04-03T00:00:00.000Z") }),
  invoice({ code: "A-UNO", supplier: "Uno", total: 10, vat: 999999, issueDate: new Date("2026-01-05T00:00:00.000Z") }),
  invoice({ code: "A-DOS", supplier: "Dos", total: 20, issueDate: new Date("2026-01-06T00:00:00.000Z") }),
  invoice({ code: "A-TRES", supplier: "Tres", total: 30, issueDate: new Date("2026-01-07T00:00:00.000Z") }),
  invoice({ code: "A-CUATRO", supplier: "Cuatro", total: 40, issueDate: new Date("2026-01-08T00:00:00.000Z") })
];

test("el analista suma solo sus facturas procesadas y agrupa al mismo proveedor", async () => {
  const result = await loadDashboard(analystA, {}, fakeDb(corpus));
  assert.equal(result.ok, true);
  assert.equal(result.body.kpis.totalSpent, 530900);
  assert.equal(result.body.topSuppliers[0].supplier, "Enel Colombia");
  assert.equal(result.body.topSuppliers[0].total, 480800);
  assert.equal(result.body.topSuppliers[0].count, 2);
  assert.equal(result.body.topSuppliers[0].share, 90.6);
  assert.equal(result.body.kpis.averageTicket, 75842.86);
  assert.equal(result.body.kpis.totalVat, 70300);
  assert.equal(result.body.kpis.largest.code, "A-ENEL-MAR");
  assert.equal(result.body.kpis.monthChange.previousLabel, "MAR 2026");
  assert.equal(result.body.kpis.monthChange.delta, -230800);
  assert.equal(result.body.kpis.monthChange.percent, -60.6);
  assert.equal(result.body.topSuppliers.some((row) => row.supplier === "Terpel"), false);
  assert.equal(result.body.topSuppliers.some((row) => row.supplier === "No entra"), false);
  assert.equal(result.body.topSuppliers.length, 5);
  assert.deepEqual(
    result.body.monthlySeries.map((row) => row.label),
    ["ENE 2026", "FEB 2026", "MAR 2026", "ABR 2026"]
  );
  assert.equal(result.body.monthlySeries.find((row) => row.label === "ABR 2026").value, 150000);
  assert.equal(result.body.monthlySeries.find((row) => row.label === "FEB 2026").value, 0);
});

test("el filtro de fechas recorta total, ranking y serie", async () => {
  const result = await loadDashboard(analystA, { from: "2026-04-01", to: "2026-04-30" }, fakeDb(corpus));
  assert.equal(result.body.kpis.totalSpent, 150000);
  assert.equal(result.body.kpis.queued, 1);
  assert.deepEqual(
    result.body.topSuppliers.map((row) => row.supplier),
    ["enel colombia", "Claro"]
  );
  assert.deepEqual(result.body.monthlySeries.map((row) => row.label), ["ABR 2026"]);
  assert.equal(result.body.kpis.monthChange, null);
  assert.equal(result.body.range.from, "2026-04-01");
  assert.equal(result.body.range.to, "2026-04-30");
});

test("un administrador ve facturas de todos los dueños", async () => {
  const result = await loadDashboard({ id: "admin", role: "ADMIN" }, {}, fakeDb(corpus));
  assert.equal(result.body.kpis.totalSpent, 1430900);
  assert.equal(result.body.topSuppliers[0].supplier, "Terpel");
});

test("fechas invertidas o inválidas responden 400 y no consultan", async () => {
  const db = fakeDb(corpus);
  const inverted = await loadDashboard(analystA, { from: "2026-05-01", to: "2026-01-01" }, db);
  assert.equal(inverted.ok, false);
  assert.equal(inverted.status, 400);
  assert.match(inverted.message, /posterior/);

  const invalid = await loadDashboard(analystA, { from: "2026-02-31" }, db);
  assert.equal(invalid.status, 400);
  assert.match(invalid.message, /válida/);

  const malformed = parseDashboardQuery({ to: "abril" });
  assert.equal(malformed.status, 400);
  assert.equal(db.state.calls, 0);
});
