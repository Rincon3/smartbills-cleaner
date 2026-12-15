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

function formatBarValue(value, asMoney) {
  const amount = Number(value) || 0;
  if (!amount) {
    return "";
  }
  if (!asMoney) {
    return String(amount);
  }
  if (amount >= 1000000) {
    return `${(amount / 1000000).toLocaleString("es-CO", { maximumFractionDigits: 1 })} M`;
  }
  if (amount >= 1000) {
    return `${(amount / 1000).toLocaleString("es-CO", { maximumFractionDigits: 0 })} mil`;
  }
  return amount.toLocaleString("es-CO", { maximumFractionDigits: 0 });
}

export function BarChartCard({ series }) {
  const rows = series.map((item) => ({
    ...item,
    label: item.label || MONTHS[item.month] || item.month
  }));
  const max = Math.max(...rows.map((item) => item.value), 1);
  const asMoney = rows.some((item) => item.value >= 1000);

  return (
    <section className="panel chart-card">
      <div className="panel-heading">
        <div>
          <h2>Facturas por mes</h2>
          <p>{asMoney ? "Gasto de las facturas procesadas, por mes de emisión." : "Conteo real de las facturas cargadas. No es una proyección."}</p>
        </div>
      </div>
      {rows.length === 0 ? (
        <p>Aún no hay facturas para armar la serie.</p>
      ) : (
        <div className="chart-bars">
          {rows.map((item, index) => {
            const height = item.value > 0 ? Math.max((item.value / max) * 100, 6) : 0;
            const previous = rows[index - 1];
            const tick = item.label.includes(" ") ? item.month || item.label : item.label;
            const year = item.year && (!previous || previous.year !== item.year) ? item.year : "";
            return (
              <div className="chart-column" key={`${item.label}-${index}`} title={`${item.label}: ${item.value}`}>
                <span className="chart-amount">{formatBarValue(item.value, asMoney)}</span>
                <div className="chart-bar" style={{ height: `${height}%` }} />
                <span className="chart-tick">{tick}</span>
                {item.year ? <span className="chart-year">{year}</span> : null}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

