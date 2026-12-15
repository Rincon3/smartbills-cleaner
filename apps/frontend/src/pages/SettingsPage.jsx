export function SettingsPage() {
  return (
    <section className="page">
      <section className="panel empty-state">
        <h2>Ajustes del ambiente</h2>
        <p>
          El OCR por defecto es local. Los embeddings usan Titan cuando la cuenta de Bedrock responde,
          y las consultas siguen con el generador extractivo si no responde. Los secretos de producción
          no se editan desde esta pantalla.
        </p>
      </section>
    </section>
  );
}

