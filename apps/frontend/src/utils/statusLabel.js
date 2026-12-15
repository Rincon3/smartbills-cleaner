const STATUS_LABELS = {
  QUEUED: "En cola",
  PROCESSING: "Procesando",
  PROCESSED: "Procesada",
  ERROR: "Error"
};

export function statusLabel(status) {
  return STATUS_LABELS[status] || status;
}
