import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { BarChartCard } from "../components/BarChartCard";
import { statusLabel } from "../utils/statusLabel";

function formatCurrency(value) {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0
  }).format(value || 0);
}

function formatSignedCurrency(value) {
  const amount = Number(value) || 0;
  const prefix = amount > 0 ? "+" : "";
  return `${prefix}${formatCurrency(amount)}`;
}

function formatSignedPercent(value) {
  if (value == null) {
    return "—";
  }
  const prefix = value > 0 ? "+" : "";
  return `${prefix}${Number(value).toLocaleString("es-CO", { maximumFractionDigits: 1 })}%`;
}

function formatCompactCop(value) {
  const amount = Number(value) || 0;
  if (amount === 0) {
    return "0";
  }
  if (Math.abs(amount) >= 1000000) {
    return `${(amount / 1000000).toLocaleString("es-CO", { maximumFractionDigits: 1 })} M`;
  }
  if (Math.abs(amount) >= 1000) {
    return `${(amount / 1000).toLocaleString("es-CO", { maximumFractionDigits: 0 })} mil`;
  }
  return formatCurrency(amount);
}

function formatIssueDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return date.toLocaleDateString("es-CO", { timeZone: "UTC" });
}

export function DashboardPage() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  const load = (range) => {
    setError("");
    return api.getDashboard(range).then(setData).catch((loadError) => setError(loadError.message));
  };

  useEffect(() => {
    load({});
  }, []);

  const applyRange = (event) => {
    event.preventDefault();
    if (from && to && from > to) {
      setError("La fecha inicial no puede ser posterior a la final.");
      return;
    }
    load({ from, to });
  };

  const clearRange = () => {
    setFrom("");
    setTo("");
    load({});
  };

  const downloadCsv = async () => {
    setExporting(true);
    setError("");
    try {
      const blob = await api.exportInvoicesCsv();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "facturas.csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (exportError) {
      setError(exportError.message);
    } finally {
      setExporting(false);
    }
  };

  if (!data) {
    return <div className="screen-loader">{error || "Cargando dashboard..."}</div>;
  }

  const change = data.kpis.monthChange;
  const changeTone = !change || !change.delta ? "" : change.delta > 0 ? "quote-cell--up" : "quote-cell--down";
  const scope = data.range?.from || data.range?.to ? "en el rango" : "en total";

  return (
    <section className="page dashboard-page">
      <div className="page-header compact">
        <div>
          <p className="eyebrow">Tablero</p>
          <h1>Visión general</h1>
          <p>Gastos de tus facturas procesadas, en pesos. El ranking es por proveedor.</p>
        </div>
        <div className="page-actions">
          <button className="secondary-button" type="button" onClick={downloadCsv} disabled={exporting}>
            {exporting ? "Descargando..." : "Descargar reporte"}
          </button>
          <button className="primary-button" type="button" onClick={() => navigate("/app/upload")}>
            Cargar nueva factura
          </button>
        </div>
      </div>

      <form className="panel dashboard-range" onSubmit={applyRange}>
        <label>
          Desde
          <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </label>
        <label>
          Hasta
          <input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </label>
        <div className="dashboard-range-actions">
          <button className="secondary-button" type="submit">
            Aplicar
          </button>
          <button className="ghost-button" type="button" onClick={clearRange}>
            Limpiar
          </button>
        </div>
        <p className="dashboard-note">
          La suma usa el total ya guardado. Un monto con punto de miles (139.820) puede haberse leído como 139,82.
        </p>
      </form>

      {error ? <div className="error-banner">{error}</div> : null}

      <div className="quote-strip">
        <article className="quote-cell quote-cell--lead">
          <p>Total gastado</p>
          <strong>{formatCurrency(data.kpis.totalSpent)}</strong>
          <small>{data.kpis.processed} facturas procesadas</small>
        </article>
        <article className={`quote-cell ${changeTone}`}>
          <p>Vs mes anterior</p>
          <strong>{change ? formatSignedPercent(change.percent) : "—"}</strong>
          <small>
            {change
              ? `${change.label} vs ${change.previousLabel} · ${formatSignedCurrency(change.delta)}`
              : "Hace falta otro mes en el rango"}
          </small>
        </article>
        <article className="quote-cell">
          <p>Ticket promedio</p>
          <strong>{formatCurrency(data.kpis.averageTicket)}</strong>
          <small>Total dividido entre procesadas</small>
        </article>
        <article className="quote-cell">
          <p>IVA acumulado</p>
          <strong>{formatCurrency(data.kpis.totalVat)}</strong>
          <small>Solo si el IVA no supera el total</small>
        </article>
        <article className="quote-cell">
          <p>Mayor factura</p>
          <strong>{formatCurrency(data.kpis.largest?.total)}</strong>
          <small>{data.kpis.largest ? `${data.kpis.largest.supplier}` : "Sin facturas procesadas"}</small>
        </article>
        <article className="quote-cell">
          <p>Cola y error</p>
          <strong>
            {data.kpis.queued}
            <span> / {data.kpis.error}</span>
          </strong>
          <small>
            {data.kpis.total} {scope} · confianza {data.kpis.avgConfidence}%
          </small>
        </article>
      </div>

      <div className="dashboard-grid">
        <BarChartCard
          series={data.monthlySeries}
          formatValue={formatCompactCop}
          formatTitle={formatCurrency}
          subtitle="Cada barra es un mes de emisión. La última va resaltada. Un mes sin facturas queda en cero."
        />

        <aside className="panel insight-card">
          <h2>Top 5 proveedores</h2>
          <p>Parte del gasto procesado. No hay categorías.</p>
          {data.topSuppliers.length ? (
            <ol className="supplier-rank">
              {data.topSuppliers.map((row) => (
                <li key={row.supplier}>
                  <div className="supplier-rank-main">
                    <span className="supplier-rank-name">{row.supplier}</span>
                    <small>
                      {row.count} {row.count === 1 ? "factura" : "facturas"} · {row.share}%
                    </small>
                    <div className="share-track">
                      <span style={{ width: `${Math.min(row.share || 0, 100)}%` }} />
                    </div>
                  </div>
                  <strong>{formatCurrency(row.total)}</strong>
                </li>
              ))}
            </ol>
          ) : (
            <p>No hay facturas procesadas en este rango.</p>
          )}
        </aside>
      </div>

      <section className="panel table-panel dashboard-table">
        <div className="panel-heading">
          <div>
            <h2>Últimas 5 facturas cargadas</h2>
            <p>Dentro del rango de fechas, si hay uno aplicado</p>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Factura ID</th>
                <th>Proveedor</th>
                <th>Emisión</th>
                <th>Fecha carga</th>
                <th>Monto</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {data.recentInvoices.length === 0 ? (
                <tr>
                  <td colSpan={6}>No hay facturas en este rango.</td>
                </tr>
              ) : (
                data.recentInvoices.map((invoice) => (
                  <tr key={invoice.id}>
                    <td>{invoice.code}</td>
                    <td>{invoice.supplier}</td>
                    <td>{formatIssueDate(invoice.issueDate)}</td>
                    <td>{new Date(invoice.uploadedAt).toLocaleDateString("es-CO")}</td>
                    <td>{formatCurrency(invoice.total)}</td>
                    <td>
                      <span className={`status-pill status-pill--${invoice.status.toLowerCase()}`}>
                        {statusLabel(invoice.status)}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  );
}
