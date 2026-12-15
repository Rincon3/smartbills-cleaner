const MONTHS = {
  JAN: "ENE",
  FEB: "FEB",
  MAR: "MAR",
  APR: "ABR",
  MAY: "MAY",
  JUN: "JUN",
  JUL: "JUL",
  AUG: "AGO",
  SEP: "SEP",
  OCT: "OCT",
  NOV: "NOV",
  DEC: "DIC"
};

export function BarChartCard({ series }) {
  const rows = series.map((item) => ({
    ...item,
    month: MONTHS[item.month] || item.month
  }));
  const max = Math.max(...rows.map((item) => item.value), 1);

  return (
    <section className="panel chart-card">
      <div className="panel-heading">
        <div>
          <h2>Facturas por mes</h2>
          <p>Conteo real de las facturas cargadas. No es una proyección.</p>
        </div>
      </div>
      {rows.length === 0 ? (
        <p>Aún no hay facturas para armar la serie.</p>
      ) : (
        <div className="chart-bars">
          {rows.map((item, index) => (
            <div className="chart-column" key={`${item.month}-${index}`}>
              <div
                className="chart-bar"
                style={{ height: `${Math.max((item.value / max) * 100, 12)}%` }}
              />
              <span>{item.month}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

