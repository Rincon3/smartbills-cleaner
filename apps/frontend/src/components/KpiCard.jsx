export function KpiCard({ title, value, helper, tone = "primary", progress, valueSize = "normal" }) {
  return (
    <article className={`kpi-card kpi-card--${tone}`}>
      <div className="kpi-icon" />
      <p>{title}</p>
      <strong className={valueSize === "long" ? "kpi-value--long" : undefined}>{value}</strong>
      {progress ? (
        <div className="kpi-progress">
          <span style={{ width: `${progress}%` }} />
        </div>
      ) : null}
      <small>{helper}</small>
    </article>
  );
}

