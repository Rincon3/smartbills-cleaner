const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000/api";

async function request(path, options = {}) {
  const token = localStorage.getItem("smartbills_token");
  const headers = new Headers(options.headers || {});

  if (!(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let response;

  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers
    });
  } catch (error) {
    const raw = String(error?.message || "");
    if (/failed to fetch|networkerror|load failed/i.test(raw)) {
      throw new Error("No se pudo conectar con el servidor.");
    }
    throw new Error(raw || "No se pudo conectar con el servidor.");
  }

  if (response.status === 204) {
    return null;
  }

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Ocurrio un error");
  }

  return data;
}

export const api = {
  register: (payload) =>
    request("/auth/register", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  login: (payload) =>
    request("/auth/login", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  me: () => request("/auth/me"),
  getDashboard: (params = {}) => {
    const search = new URLSearchParams(
      Object.entries(params).filter(([, value]) => value !== undefined && value !== "")
    );
    return request(`/dashboard/summary${search.toString() ? `?${search.toString()}` : ""}`);
  },
  getUsers: () => request("/users"),
  createUser: (payload) =>
    request("/users", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  updateUser: (id, payload) =>
    request(`/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload)
    }),
  getAuditLogs: () => request("/audit"),
  getInvoices: (params = {}) => {
    const search = new URLSearchParams(
      Object.entries(params).filter(([, value]) => value !== undefined && value !== "")
    );
    return request(`/invoices${search.toString() ? `?${search.toString()}` : ""}`);
  },
  searchInvoices: (params = {}) => {
    const search = new URLSearchParams(
      Object.entries(params).filter(([, value]) => value !== undefined && value !== "")
    );
    return request(`/invoices/search${search.toString() ? `?${search.toString()}` : ""}`);
  },
  getInvoice: (id) => request(`/invoices/${id}`),
  uploadInvoice: (file) => {
    const formData = new FormData();
    formData.append("file", file);
    return request("/invoices/upload", {
      method: "POST",
      body: formData
    });
  },
  updateInvoice: (id, payload) =>
    request(`/invoices/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  deleteInvoice: (id) =>
    request(`/invoices/${id}`, {
      method: "DELETE"
    }),
  getInvoiceFile: async (id) => {
    const token = localStorage.getItem("smartbills_token");
    const response = await fetch(`${API_URL}/invoices/${id}/file`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.message || "No se pudo abrir el documento");
    }

    const blob = await response.blob();
    return {
      url: URL.createObjectURL(blob),
      mimeType: response.headers.get("content-type") || blob.type
    };
  },
  queryInvoices: (payload) =>
    request("/query", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  getQuerySource: (params = {}) => {
    const search = new URLSearchParams(
      Object.entries(params).filter(([, value]) => value !== undefined && value !== "")
    );
    return request(`/query/source?${search.toString()}`);
  },
  exportInvoicesCsv: async () => {
    const token = localStorage.getItem("smartbills_token");
    const response = await fetch(`${API_URL}/invoices/export?format=csv`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.message || "No se pudo exportar el CSV");
    }

    return response.blob();
  }
};
