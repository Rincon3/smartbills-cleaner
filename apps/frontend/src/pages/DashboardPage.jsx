import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { KpiCard } from "../components/KpiCard";
import { BarChartCard } from "../components/BarChartCard";
import { statusLabel } from "../utils/statusLabel";

function formatCurrency(value) {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0
  }).format(value || 0);
}

export function DashboardPage() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.getDashboard().then(setData).catch((loadError) => setError(loadError.message));
  }, []);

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

  return (
    <section className="page">
      <div className="page-header">
        <div>
          <p className="eyebrow">Tablero</p>
          <h1>Visión general</h1>
          <p>Resumen de las facturas de tu usuario. Los montos están en pesos.</p>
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

      {error ? <div className="error-banner">{error}</div> : null}

      <div className="kpi-grid">
        <KpiCard title="Facturas procesadas" value={data.kpis.processed} helper={`${data.kpis.total} en total`} />
        <KpiCard
          title="En procesamiento"
          value={data.kpis.queued}
          helper="En cola o en lectura"
          progress={data.kpis.total ? Math.min((data.kpis.queued / data.kpis.total) * 100, 100) : 0}
        />
        <KpiCard title="Facturas con error" value={data.kpis.error} helper="Requieren una nueva carga" tone="danger" />
        <KpiCard
          title="Confianza media de campos"
          value={`${data.kpis.avgConfidence}%`}
          helper="Indica si el campo se encontró, no si el valor es correcto"
          tone="success"
        />
      </div>

      <div className="dashboard-grid">
        <BarChartCard series={data.monthlySeries} />

        <aside className="panel insight-card">
          <h2>Última carga</h2>
          {data.recentInvoices[0] ? (
            <>
              <p>
                {data.recentInvoices[0].supplier} · {data.recentInvoices[0].code} ·{" "}
                {formatCurrency(data.recentInvoices[0].total)}
              </p>
              <button className="primary-button" type="button" onClick={() => navigate("/app/invoices")}>
                Ver facturas
              </button>
            </>
          ) : (
            <>
              <p>Todavía no hay facturas cargadas con este usuario.</p>
              <button className="primary-button" type="button" onClick={() => navigate("/app/upload")}>
                Cargar una factura
              </button>
            </>
          )}
        </aside>
      </div>

      <section className="panel table-panel">
        <div className="panel-heading">
          <div>
            <h2>Últimas 5 facturas cargadas</h2>
            <p>Vista rapida del estado operacional</p>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Factura ID</th>
                <th>Proveedor</th>
                <th>Fecha carga</th>
                <th>Monto</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {data.recentInvoices.map((invoice) => (
                <tr key={invoice.id}>
                  <td>{invoice.code}</td>
                  <td>{invoice.supplier}</td>
                  <td>{new Date(invoice.uploadedAt).toLocaleString("es-CO")}</td>
                  <td>{formatCurrency(invoice.total)}</td>
                  <td>
                    <span className={`status-pill status-pill--${invoice.status.toLowerCase()}`}>
                      {statusLabel(invoice.status)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  );
}

