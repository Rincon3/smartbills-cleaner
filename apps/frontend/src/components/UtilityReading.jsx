const UTILITY_FIELDS = [
  ["Documento equivalente", "Documento"],
  ["Consumo actual (kWh)", "Consumo"],
  ["Valor unitario (kWh)", "Valor kWh"],
  ["Energia", "Energía"],
  ["Acueducto", "Acueducto"],
  ["Alcantarillado", "Alcantarillado"],
  ["Aseo", "Aseo"],
  ["Alumbrado publico", "Alumbrado"],
  ["Servicios EMCALI", "Servicios EMCALI"],
  ["Otros servicios", "Otros servicios"]
];

export function utilityEntries(fields = []) {
  return UTILITY_FIELDS.flatMap(([label, title]) => {
    const field = fields.find((item) => item.label === label && item.value);
    return field ? [{ ...field, title }] : [];
  });
}

export function dueDateValue(fields = []) {
  return fields.find((field) => field.label === "Fecha de vencimiento")?.value || "";
}

export default function UtilityReading({ fields }) {
  const entries = utilityEntries(fields);
  if (!entries.length) return null;

  return (
    <section className="utility-reading">
      <div>
        <p className="eyebrow">Servicios públicos</p>
        <h3>Lectura del documento equivalente</h3>
      </div>
      <div className="upload-preview-grid utility-grid">
        {entries.map((field) => (
          <div key={field.label}>
            <span>{field.title}</span>
            <strong>{field.value}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}
