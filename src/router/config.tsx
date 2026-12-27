import React, { Suspense } from "react";
import type { RouteObject } from "react-router-dom";
import { Navigate } from "react-router-dom";
import NotFound from "../views/NotFound";
import SplashLoader from "../components/SplashLoader";

const Home = React.lazy(() => import("../views/home/page"));
const DemoPage = React.lazy(() => import("../views/demo/page"));
const PruebaWhatsApp = React.lazy(() => import("../views/prueba-whatsapp/page"));
const PrivacyPolicy = React.lazy(() => import("../views/privacy-policy/page"));
const LegalNotice = React.lazy(() => import("../views/legal-notice/page"));
const CookiePolicy = React.lazy(() => import("../views/cookie-policy/page"));
const TerminosDeUso = React.lazy(() => import("../views/terminos-de-uso/page"));
const ContratoEncargado = React.lazy(() => import("../views/legal/contrato-encargado/page"));
const Subencargados = React.lazy(() => import("../views/legal/subencargados/page"));
const PrivacidadPacientes = React.lazy(() => import("../views/legal/privacidad-pacientes/page"));
const BlogPage = React.lazy(() => import("../views/blog/page"));
const BlogDetailPage = React.lazy(() => import("../views/blog/detail/page"));
const ClinicasDentalesPage = React.lazy(() => import("../views/clinicas-dentales/page"));
const ClinicasEsteticasPage = React.lazy(() => import("../views/clinicas-esteticas/page"));
const ClinicasMedicasPage = React.lazy(() => import("../views/clinicas-medicas/page"));

const DashboardLayout = React.lazy(() => import("../layouts/DashboardLayout"));
const ProtectedRoute = React.lazy(() => import("../components/ProtectedRoute"));
const Dashboard = React.lazy(() => import("../views/admin/dashboard/page"));
const Pacientes = React.lazy(() => import("../views/admin/pacientes/page"));
const Citas = React.lazy(() => import("../views/admin/citas/page"));
const HistorialMedico = React.lazy(() => import("../views/admin/historial-medico/page"));
const Facturas = React.lazy(() => import("../views/admin/facturas/page"));
const InformesFiscales = React.lazy(() => import("../views/admin/informes-fiscales/page"));
const Configuracion = React.lazy(() => import("../views/admin/configuracion/page"));
const Equipo = React.lazy(() => import("../views/admin/equipo/page"));
const AdminLogin = React.lazy(() => import("../views/admin/login/page"));
const ProcesarFactura = React.lazy(() => import("../views/admin/procesar-factura/page"));
const NuevaContrasena = React.lazy(() => import("../views/admin/nueva-contrasena/page"));
const Solicitudes = React.lazy(() => import("../views/admin/solicitudes/page"));
const Clinicas = React.lazy(() => import("../views/admin/clinicas/page"));
const NuevaClinica = React.lazy(() => import("../views/admin/clinicas/nueva/page"));
const Perfil = React.lazy(() => import("../views/admin/perfil/page"));
const PerfilesSelector = React.lazy(() => import("../views/admin/perfiles/page"));
const Presupuestos = React.lazy(() => import("../views/admin/presupuestos/page"));
const Auditoria = React.lazy(() => import("../views/admin/auditoria/page"));
const PresupuestoPublico = React.lazy(() => import("../views/presupuesto-publico/page"));

const LazyFallback = () => <SplashLoader />;

const AdminViewFallback = () => (
  <div className="space-y-3 animate-pulse" aria-busy="true">
    <div className="h-8 w-44 bg-slate-200/80 rounded-xl" />
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
      <div className="h-24 bg-white rounded-2xl border border-slate-200/70" />
      <div className="h-24 bg-white rounded-2xl border border-slate-200/70" />
      <div className="h-24 bg-white rounded-2xl border border-slate-200/70" />
      <div className="h-24 bg-white rounded-2xl border border-slate-200/70" />
    </div>
    <div className="h-64 bg-white rounded-2xl border border-slate-200/70" />
  </div>
);

const AdminRoutes = () => (
  <Suspense fallback={<LazyFallback />}>
    <ProtectedRoute>
      <DashboardLayout />
    </ProtectedRoute>
  </Suspense>
);

const routes: RouteObject[] = [
  { path: "/", element: (<Suspense fallback={<LazyFallback />}><Home /></Suspense>) },
  { path: "/demo", element: (<Suspense fallback={<LazyFallback />}><DemoPage /></Suspense>) },
  { path: "/prueba-whatsapp", element: (<Suspense fallback={<LazyFallback />}><PruebaWhatsApp /></Suspense>) },
  { path: "/politica-de-privacidad", element: (<Suspense fallback={<LazyFallback />}><PrivacyPolicy /></Suspense>) },
  { path: "/aviso-legal", element: (<Suspense fallback={<LazyFallback />}><LegalNotice /></Suspense>) },
  { path: "/politica-de-cookies", element: (<Suspense fallback={<LazyFallback />}><CookiePolicy /></Suspense>) },
  { path: "/terminos-de-uso", element: (<Suspense fallback={<LazyFallback />}><TerminosDeUso /></Suspense>) },
  { path: "/condiciones-de-contratacion", element: <Navigate to="/terminos-de-uso" replace /> },
  { path: "/contrato-encargado-tratamiento", element: (<Suspense fallback={<LazyFallback />}><ContratoEncargado /></Suspense>) },
  { path: "/subencargados", element: (<Suspense fallback={<LazyFallback />}><Subencargados /></Suspense>) },
  { path: "/privacidad-pacientes", element: (<Suspense fallback={<LazyFallback />}><PrivacidadPacientes /></Suspense>) },
  { path: "/privacidad", element: <Navigate to="/politica-de-privacidad" replace /> },
  { path: "/cookies", element: <Navigate to="/politica-de-cookies" replace /> },
  { path: "/blog", element: (<Suspense fallback={<LazyFallback />}><BlogPage /></Suspense>) },
  { path: "/blog/:slug", element: (<Suspense fallback={<LazyFallback />}><BlogDetailPage /></Suspense>) },
  { path: "/clinicas-dentales", element: (<Suspense fallback={<LazyFallback />}><ClinicasDentalesPage /></Suspense>) },
  { path: "/clinicas-esteticas", element: (<Suspense fallback={<LazyFallback />}><ClinicasEsteticasPage /></Suspense>) },
  { path: "/clinicas-medicas", element: (<Suspense fallback={<LazyFallback />}><ClinicasMedicasPage /></Suspense>) },

  // Doctor & Terminal Kiosk aliases
  { path: "/doctor", element: <Navigate to="/admin/perfiles" replace /> },
  { path: "/doctor/login", element: <Navigate to="/admin/perfiles" replace /> },

  // Presupuesto público del paciente (enlace enviado por WhatsApp)
  { path: "/presupuesto/:token", element: (<Suspense fallback={<LazyFallback />}><PresupuestoPublico /></Suspense>) },

  // Admin routes
  { path: "/admin/login", element: (<Suspense fallback={<LazyFallback />}><AdminLogin /></Suspense>) },
  { path: "/admin/perfiles", element: (<Suspense fallback={<LazyFallback />}><ProtectedRoute><PerfilesSelector /></ProtectedRoute></Suspense>) },
  { path: "/admin/nueva-contrasena", element: (<Suspense fallback={<LazyFallback />}><NuevaContrasena /></Suspense>) },
  { path: "/admin", element: <Navigate to="/admin/perfiles" replace /> },
  { path: "/admin", element: <AdminRoutes />, children: [
    { path: "dashboard", element: (<Suspense fallback={<AdminViewFallback />}><Dashboard /></Suspense>) },
    { path: "equipo", element: (<Suspense fallback={<AdminViewFallback />}><Equipo /></Suspense>) },
    { path: "solicitudes", element: (<Suspense fallback={<AdminViewFallback />}><Solicitudes /></Suspense>) },
    { path: "clinicas", element: (<Suspense fallback={<AdminViewFallback />}><Clinicas /></Suspense>) },
    { path: "clinicas/nueva", element: (<Suspense fallback={<AdminViewFallback />}><NuevaClinica /></Suspense>) },
    { path: "pacientes", element: (<Suspense fallback={<AdminViewFallback />}><Pacientes /></Suspense>) },
    { path: "citas", element: (<Suspense fallback={<AdminViewFallback />}><Citas /></Suspense>) },
    { path: "chat", element: <Navigate to="/admin/dashboard" replace /> },
    { path: "historial-medico", element: (<Suspense fallback={<AdminViewFallback />}><HistorialMedico /></Suspense>) },
    { path: "presupuestos", element: (<Suspense fallback={<AdminViewFallback />}><Presupuestos /></Suspense>) },
    { path: "facturas", element: (<Suspense fallback={<AdminViewFallback />}><Facturas /></Suspense>) },
    { path: "auditoria", element: (<Suspense fallback={<AdminViewFallback />}><Auditoria /></Suspense>) },
    { path: "procesar-factura", element: (<Suspense fallback={<AdminViewFallback />}><ProcesarFactura /></Suspense>) },
    { path: "informes-fiscales", element: (<Suspense fallback={<AdminViewFallback />}><InformesFiscales /></Suspense>) },
    { path: "configuracion", element: (<Suspense fallback={<AdminViewFallback />}><Configuracion /></Suspense>) },
    { path: "perfil", element: (<Suspense fallback={<AdminViewFallback />}><Perfil /></Suspense>) },
  ]},
  { path: "*", element: <NotFound /> },
];

export default routes;
