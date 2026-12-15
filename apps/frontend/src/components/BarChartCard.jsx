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

export function BarChartCard({
  series,
  title = "Gasto por mes",
  subtitle = "Suma del total de las facturas procesadas, según la fecha de emisión. Los meses vacíos quedan en cero.",
  formatValue,
  formatTitle
}) {
  const rows = series.map((item) => ({
    ...item,
    label: item.label || MONTHS[item.month] || item.month
  }));
  const max = Math.max(...rows.map((item) => item.value), 1);
  const crowded = rows.length > 8;

  return (
    <section className="panel chart-card">
      <div className="panel-heading">
        <div>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
      </div>
      {rows.length === 0 ? (
        <p>No hay facturas procesadas en este rango.</p>
      ) : (
        <div className="chart-bars">
          {rows.map((item, index) => {
            const previous = rows[index - 1];
            const showYear = !previous || previous.year !== item.year;
            const amount = item.value > 0 ? (formatValue ? formatValue(item.value) : item.value) : "";
            return (
              <div
                className="chart-column"
                key={`${item.label}-${index}`}
                title={formatTitle ? `${item.label}: ${formatTitle(item.value)}` : `${item.label}: ${item.value}`}
              >
                <span className="chart-amount">{amount}</span>
                <div
                  className={`chart-bar${index === rows.length - 1 ? " chart-bar--last" : ""}`}
                  style={{ height: `${item.value > 0 ? Math.max((item.value / max) * 100, 6) : 0}%` }}
                />
                <span className="chart-tick">{crowded ? item.month || item.label : item.label}</span>
                {item.year ? <span className="chart-year">{showYear ? item.year : ""}</span> : null}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
