import { useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { navigationFor } from "../data/navigation";
import { Icon } from "../components/Icon";
import { useAuth } from "../context/AuthContext";
import { canMutateInvoices } from "../utils/access";

const HELP = [
  ["/app/invoices", "Filtra por proveedor, fechas o un concepto. Si escribes texto, el orden de los resultados pasa a ser semántico."],
  ["/app/consult", "Un total o el mayor gasto se resuelve en la base. Una pregunta por el texto de la factura cita la página. Si no hay evidencia, la respuesta no inventa un dato."],
  ["/app/upload", "Arrastra un PDF o una imagen. Después puedes corregir proveedor, NIT, fecha y montos."],
  ["/app/users", "Solo el administrador crea usuarios y les asigna rol."],
  ["/app/audit", "Aquí quedan los ingresos, las cargas y los cambios sobre facturas y usuarios."],
  ["/app/settings", "Esta pantalla describe cómo está configurado el ambiente. No cambia secretos desde el navegador."],
  ["/app", "El tablero resume tus facturas. Cargar abre el alta y el reporte descarga el CSV de las tuyas."]
];

function helpFor(pathname) {
  const match = HELP.find(([path]) => pathname === path || (path !== "/app" && pathname.startsWith(path)));
  return match ? match[1] : HELP.at(-1)[1];
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const items = navigationFor(user);
  const [query, setQuery] = useState("");
  const [panel, setPanel] = useState(null);

  const submitSearch = (event) => {
    event.preventDefault();
    const text = query.trim();
    setPanel(null);
    navigate(text ? `/app/invoices?q=${encodeURIComponent(text)}` : "/app/invoices");
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">S</div>
          <div>
            <strong>Smart Bills</strong>
            <span>Gestión de facturas</span>
          </div>
        </div>

        <nav className="sidebar-nav">
          {items.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === "/app"} className="nav-item">
              <Icon name={item.icon} className="nav-icon" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        {canMutateInvoices(user) ? (
          <button className="primary-button sidebar-cta" type="button" onClick={() => navigate("/app/upload")}>
            Cargar factura
          </button>
        ) : null}

        <div className="sidebar-user">
          <div className="avatar">{user?.name?.slice(0, 1) || "S"}</div>
          <div>
            <strong>{user?.name}</strong>
            <span>{user?.role}</span>
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <p className="eyebrow">SMART BILLS CLEANER</p>
          </div>
          <div className="topbar-actions">
            <form className="searchbox" onSubmit={submitSearch}>
              <button className="searchbox-submit" type="submit" aria-label="Buscar">
                <Icon name="search" className="topbar-icon" />
              </button>
              <input
                aria-label="Buscar facturas"
                placeholder="Buscar facturas..."
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </form>
            <button
              className="icon-button"
              type="button"
              aria-label="Avisos"
              aria-expanded={panel === "avisos"}
              onClick={() => setPanel((current) => (current === "avisos" ? null : "avisos"))}
            >
              <Icon name="bell" className="topbar-icon" />
            </button>
            <button
              className="icon-button"
              type="button"
              aria-label="Ayuda"
              aria-expanded={panel === "ayuda"}
              onClick={() => setPanel((current) => (current === "ayuda" ? null : "ayuda"))}
            >
              <Icon name="help" className="topbar-icon" />
            </button>
            {panel ? (
              <div className="topbar-popover" role="status">
                {panel === "avisos" ? (
                  <>
                    <p>No hay avisos nuevos.</p>
                    {user?.role === "ADMIN" ? (
                      <button className="ghost-button" type="button" onClick={() => { setPanel(null); navigate("/app/audit"); }}>
                        Ver auditoría
                      </button>
                    ) : null}
                  </>
                ) : (
                  <p>{helpFor(pathname)}</p>
                )}
              </div>
            ) : null}
            <button
              className="primary-button"
              type="button"
              onClick={() => {
                logout();
                navigate("/login");
              }}
            >
              <Icon name="logout" className="button-icon" />
              Salir
            </button>
          </div>
        </header>
        <Outlet />
      </main>
    </div>
  );
}
