import { lazy as lazyReact, Suspense, type ComponentType } from 'react';

/**
 * Como `lazy`, pero si el archivo de la pantalla ya no existe (se desplegó una
 * versión nueva y esta página es de la anterior), recarga una vez para traer
 * la nueva en vez de mostrar «Algo salió mal».
 */
const CLAVE_RECARGA = 'bel-recarga-version';
function lazy<T extends ComponentType<any>>(cargar: () => Promise<{ default: T }>) {
  return lazyReact(() =>
    cargar().then(
      (m) => {
        sessionStorage.removeItem(CLAVE_RECARGA);
        return m;
      },
      (e: unknown) => {
        const yaRecargo = Number(sessionStorage.getItem(CLAVE_RECARGA) ?? 0) > Date.now() - 30_000;
        if (!yaRecargo) {
          sessionStorage.setItem(CLAVE_RECARGA, String(Date.now()));
          window.location.reload();
          return new Promise<never>(() => {});
        }
        throw e;
      }
    )
  );
}
import { createBrowserRouter, Navigate, Outlet, useLocation } from 'react-router';
import { AppChrome } from './AppChrome';
import { GuiaActiva } from '../features/guia/GuiaActiva';
import { PantallaCarga } from '../components/ui/PantallaCarga';
import { CargaEmpresa, esRutaDeEmpresa } from '../features/empresa/CargaEmpresa';
import { ErrorPantalla } from '../features/public/NoEncontrada';
import { RequireAuth } from './RequireAuth';
import { useAuth } from '../stores/auth';

const MarketplaceHome = lazy(() => import('../features/public/MarketplaceHome'));
const Salidas = lazy(() => import('../features/public/Salidas'));
const Asientos = lazy(() => import('../features/public/Asientos'));
const Checkout = lazy(() => import('../features/public/Checkout'));
const Boleto = lazy(() => import('../features/public/Boleto'));
const SeguimientoNacional = lazy(() => import('../features/public/SeguimientoNacional'));
const Acceso = lazy(() => import('../features/public/Acceso'));
const NoEncontrada = lazy(() => import('../features/public/NoEncontrada'));
const Perfil = lazy(() => import('../features/cuenta/Perfil'));
const MisPasajes = lazy(() => import('../features/cuenta/MisPasajes'));
const CuentaViajar = lazy(() => import('../features/cuenta/CuentaViajar'));
const Ayuda = lazy(() => import('../features/public/Ayuda'));
const RecuperarBoletos = lazy(() => import('../features/public/RecuperarBoletos'));
const Pasajes = lazy(() => import('../features/public/Pasajes'));
const PasajesLinea = lazy(() => import('../features/public/PasajesLinea'));
const PreciosHoy = lazy(() => import('../features/public/PreciosHoy'));
const PasajesTemporada = lazy(() => import('../features/public/PasajesTemporada'));
const PaginaTerminal = lazy(() => import('../features/public/PaginaTerminal'));
const MiWallet = lazy(() => import('../features/cuenta/MiWallet'));
const Pos = lazy(() => import('../features/pos/Pos'));
const CierreTurno = lazy(() => import('../features/pos/CierreTurno'));
const VerificacionPagos = lazy(() => import('../features/pos/VerificacionPagos'));
const MisVentas = lazy(() => import('../features/pos/MisVentas'));
const ReportesTurnos = lazy(() => import('../features/pos/ReportesTurnos'));
const TasasPos = lazy(() => import('../features/pos/TasasPos'));
const EmpresaLayout = lazy(() => import('../features/empresa/EmpresaLayout'));
const EmpresaDashboard = lazy(() => import('../features/empresa/EmpresaDashboard'));
const Despacho = lazy(() => import('../features/empresa/Despacho'));
const CatalogoRutas = lazy(() => import('../features/empresa/CatalogoRutas'));
const EmpresaPersonal = lazy(() => import('../features/empresa/EmpresaPersonal'));
const EmpresaBoletos = lazy(() => import('../features/empresa/EmpresaBoletos'));
const EmpresaReportes = lazy(() => import('../features/empresa/EmpresaReportes'));
const EmpresaWallet = lazy(() => import('../features/empresa/EmpresaWallet'));
const EmpresaConfiguracion = lazy(() => import('../features/empresa/EmpresaConfiguracion'));
const SoloApp = lazy(() => import('../features/chofer/SoloApp'));
const AccesoPlataforma = lazy(() => import('../features/admin/AccesoPlataforma'));
const AdminDashboard = lazy(() => import('../features/admin/AdminDashboard'));
const AdminEmpresas = lazy(() => import('../features/admin/AdminEmpresas'));
const AdminLiquidaciones = lazy(() => import('../features/admin/AdminLiquidaciones'));
const AdminTasas = lazy(() => import('../features/admin/AdminTasas'));
const AdminAuditoria = lazy(() => import('../features/admin/AdminAuditoria'));
const AdminSeguridad = lazy(() => import('../features/admin/AdminSeguridad'));
const AdminWallet = lazy(() => import('../features/admin/AdminWallet'));
const AdminTarjetasNfc = lazy(() => import('../features/admin/AdminTarjetasNfc'));
const AdminPagos = lazy(() => import('../features/admin/AdminPagos'));
const EmpresaFlota = lazy(() => import('../features/empresa/EmpresaFlota'));
const EmpresaTurnos = lazy(() => import('../features/empresa/EmpresaTurnos'));
const AdminPasajeros = lazy(() => import('../features/admin/AdminPasajeros'));
const AdminDemanda = lazy(() => import('../features/admin/AdminDemanda'));
const AdminCiudades = lazy(() => import('../features/admin/AdminCiudades'));
const AdminIntegraciones = lazy(() => import('../features/admin/AdminIntegraciones'));
const AdminConectores = lazy(() => import('../features/admin/AdminConectores'));
const AdminContratos = lazy(() => import('../features/admin/AdminContratos'));
const AdminCentrales = lazy(() => import('../features/admin/AdminCentrales'));
const AdminBiblioteca = lazy(() => import('../features/admin/AdminBiblioteca'));
const AdminDispersion = lazy(() => import('../features/admin/AdminDispersion'));
const Central = lazy(() => import('../features/organizacion/Central'));
const Propietario = lazy(() => import('../features/organizacion/Propietario'));
const Dispersion = lazy(() => import('../features/organizacion/Dispersion'));
const AdminFacturas = lazy(() => import('../features/admin/AdminFacturas'));
const EmpresaFacturas = lazy(() => import('../features/empresa/EmpresaFacturas'));
const FichaUnidad = lazy(() => import('../features/flota/FichaUnidad'));
const PagoUrbano = lazy(() => import('../features/urbano/PagoUrbano'));
const EscanerPago = lazy(() => import('../features/urbano/EscanerPago'));
const MapaRuta = lazy(() => import('../features/urbano/MapaRuta'));
const MapaConductorWeb = lazy(() => import('../features/urbano/MapaConductorWeb'));
const PagoTaquilla = lazy(() => import('../features/caja/PagoTaquilla'));
const PagoEquipaje = lazy(() => import('../features/equipaje/PagoEquipaje'));
const Colector = lazy(() => import('../features/urbano/Colector'));

function AppLayout() {
  const { pathname } = useLocation();
  return (
    <>
      <AppChrome />
      <Suspense fallback={esRutaDeEmpresa(pathname) ? <CargaEmpresa pathname={pathname} /> : <PantallaCarga />}>
        <Outlet />
      </Suspense>
      {/* La guía paso a paso, encima de la web real */}
      <GuiaActiva />
    </>
  );
}

function EnlaceAnteriorDeSaldo({ a, ancla }: { a: string; ancla?: string }) {
  const { search, hash, state } = useLocation();
  return <Navigate to={{ pathname: a, search, hash: ancla ?? hash }} state={state} replace />;
}

function EnlaceAnteriorDeBusetas() {
  const esPasajero = useAuth(s => Boolean(s.jwt) && s.usuario?.role?.type === 'cliente');
  return <Navigate to={esPasajero ? '/cuenta?tipo=urbano' : '/#buscar-pasajes'} replace />;
}

function EnlaceAnteriorDeSalidas() {
  const { search, hash, state } = useLocation();
  const params = new URLSearchParams(search);
  const tab = params.get('tab');
  const pathname = tab === 'rutas' || tab === 'lugares' ? '/empresa/rutas' : '/despacho';
  if (tab !== 'lugares') params.delete('tab');
  return <Navigate to={{ pathname, search: params.toString(), hash }} state={state} replace />;
}

export const router = createBrowserRouter([
  {
    element: <Suspense fallback={<PantallaCarga />}><Outlet /></Suspense>,
    errorElement: <ErrorPantalla />,
    children: [
      { path: '/mapa-conductor', element: <MapaConductorWeb /> },
      { path: '/pagar/:unidadId', element: <PagoUrbano /> },
      { path: '/caja/:taquillaId', element: <PagoTaquilla /> },
    ],
  },
  {
    element: <AppLayout />,
    errorElement: <ErrorPantalla />,
    children: [
      { path: '/cuenta/wallet', element: <EnlaceAnteriorDeSaldo a="/cuenta/saldo" /> },
      { path: '/empresa/wallet', element: <EnlaceAnteriorDeSaldo a="/empresa/saldo" /> },
      { path: '/admin/wallet', element: <EnlaceAnteriorDeSaldo a="/admin/saldo" /> },
      { path: '/', element: <MarketplaceHome /> },
      // Compra global (marketplace: todas las empresas)
      { path: '/salidas', element: <Salidas /> },
      { path: '/salidas/:id/asientos', element: <Asientos /> },
      { path: '/checkout', element: <Checkout /> },
      { path: '/boleto/:codigo', element: <Boleto /> },
      { path: '/seguimiento/:rutaId/:salidaId/:firma', element: <SeguimientoNacional /> },
      { path: '/recuperar-boletos', element: <RecuperarBoletos /> },
      { path: '/ingresar', element: <Acceso modo="login" /> },
      { path: '/plataforma', element: <AccesoPlataforma /> },
      { path: '/registro', element: <Acceso modo="registro" /> },
      // Escáner del pasajero
      { path: '/pagar', element: <EscanerPago /> },
      { path: '/mapa/:rutaId', element: <RequireAuth roles={['cliente']}><MapaRuta /></RequireAuth> },
      { path: '/busetas', element: <EnlaceAnteriorDeBusetas /> },
      { path: '/ayuda', element: <Ayuda /> },
      // Enlace de la biografía de Instagram: se cuenta la visita (lib/origen.ts) y se va al inicio
      { path: '/ig', element: <Navigate to="/" replace /> },
      // Páginas de pasajes para buscadores: todas, por ciudad y por ruta
      { path: '/pasajes', element: <Pasajes /> },
      { path: '/pasajes/precios', element: <PreciosHoy /> },
      { path: '/lineas/:slug', element: <PasajesLinea /> },
      { path: '/temporada/:slug', element: <PasajesTemporada /> },
      { path: '/terminales/:slug', element: <PaginaTerminal /> },
      { path: '/pasajes/:ciudad', element: <Pasajes /> },
      { path: '/pasajes/:origen/:destino', element: <Pasajes /> },
      // QR que muestra el conductor para cobrar la pieza de equipaje extra
      { path: '/equipaje/:token', element: <PagoEquipaje /> },
      {
        path: '/colector',
        element: (
          <RequireAuth roles={['colector']}>
            <Colector />
          </RequireAuth>
        ),
      },
      {
        path: '/admin',
        element: (
          <RequireAuth roles={['superadmin']}>
            <Outlet />
          </RequireAuth>
        ),
        children: [
          { index: true, element: <AdminDashboard /> },
          { path: 'empresas', element: <AdminEmpresas /> },
          { path: 'pasajeros', element: <AdminPasajeros /> },
          { path: 'demanda', element: <AdminDemanda /> },
          { path: 'contratos', element: <AdminContratos /> },
          { path: 'centrales', element: <AdminCentrales /> },
          { path: 'biblioteca', element: <AdminBiblioteca /> },
          { path: 'dispersion', element: <AdminDispersion /> },
          { path: 'integraciones', element: <AdminIntegraciones /> },
          { path: 'conectores', element: <AdminConectores /> },
          { path: 'liquidaciones', element: <AdminLiquidaciones /> },
          { path: 'facturas', element: <AdminFacturas /> },
          { path: 'tasas', element: <AdminTasas /> },
          { path: 'ciudades', element: <AdminCiudades /> },
          { path: 'auditoria', element: <AdminAuditoria /> },
          { path: 'saldo', element: <AdminWallet /> },
          { path: 'tarjetas-nfc', element: <AdminTarjetasNfc /> },
          { path: 'pagos', element: <AdminPagos /> },
          { path: 'seguridad', element: <AdminSeguridad /> },
        ],
      },
      { path: '/central', element: <RequireAuth roles={['central']}><Central /></RequireAuth> },
      { path: '/central/facturas', element: <RequireAuth roles={['central']}><EmpresaFacturas titular="central" /></RequireAuth> },
      { path: '/propietario', element: <RequireAuth roles={['propietario']}><Propietario /></RequireAuth> },
      { path: '/dispersion', element: <RequireAuth roles={['propietario', 'chofer']}><Dispersion /></RequireAuth> },
      {
        path: '/cuenta',
        element: (
          <RequireAuth roles={['cliente']}>
            <CuentaViajar />
          </RequireAuth>
        ),
      },
      {
        path: '/cuenta/boletos',
        element: (
          <RequireAuth roles={['cliente']}>
            <MisPasajes />
          </RequireAuth>
        ),
      },
      {
        path: '/cuenta/metodos',
        element: (
          <RequireAuth roles={['cliente']}>
            <EnlaceAnteriorDeSaldo a="/cuenta/saldo" ancla="#metodos-de-pago" />
          </RequireAuth>
        ),
      },
      {
        path: '/cuenta/saldo',
        element: (
          <RequireAuth roles={['cliente']}>
            <MiWallet />
          </RequireAuth>
        ),
      },
      {
        path: '/pos',
        element: (
          <RequireAuth roles={['cajero']}>
            <Pos />
          </RequireAuth>
        ),
      },
      {
        path: '/pos/cierre',
        element: (
          <RequireAuth roles={['cajero']}>
            <CierreTurno />
          </RequireAuth>
        ),
      },
      // «Pagos web» era lo mismo que «Mis ventas»; la verificación es del administrador (/empresa/pagos)
      { path: '/pos/pagos', element: <Navigate to="/pos/ventas" replace /> },
      {
        path: '/pos/ventas',
        element: (
          <RequireAuth roles={['cajero']}>
            <MisVentas />
          </RequireAuth>
        ),
      },
      {
        path: '/pos/reportes',
        element: (
          <RequireAuth roles={['cajero']}>
            <ReportesTurnos />
          </RequireAuth>
        ),
      },
      {
        path: '/pos/tasas',
        element: (
          <RequireAuth roles={['cajero']}>
            <TasasPos />
          </RequireAuth>
        ),
      },
      // El conductor trabaja desde la app: en la web solo se le dice dónde está lo suyo
      {
        path: '/app-conductor',
        element: (
          <RequireAuth roles={['chofer']}>
            <SoloApp />
          </RequireAuth>
        ),
      },
      { path: '/despacho', element: <RequireAuth roles={['fiscal', 'empresa']}><Despacho /></RequireAuth> },
      { path: '/chofer/*', element: <Navigate to="/app-conductor" replace /> },
      {
        path: '/empresa',
        element: (
          <RequireAuth roles={['empresa']}>
            <EmpresaLayout />
          </RequireAuth>
        ),
        children: [
          { index: true, element: <EmpresaDashboard /> },
          { path: 'salidas', element: <EnlaceAnteriorDeSalidas /> },
          { path: 'rutas', element: <CatalogoRutas /> },
          { path: 'flota', element: <EmpresaFlota /> },
          { path: 'turnos', element: <EmpresaTurnos /> },
          { path: 'flota/:unidadId', element: <FichaUnidad /> },
          // Rutas anteriores de la flota: siguen funcionando
          { path: 'unidades', element: <Navigate to="/empresa/flota?tab=unidades" replace /> },
          { path: 'unidades/:unidadId', element: <FichaUnidad /> },
          { path: 'personal', element: <EmpresaPersonal /> },
          { path: 'pagos', element: <VerificacionPagos /> },
          { path: 'boletos', element: <EmpresaBoletos /> },
          { path: 'reportes', element: <EmpresaReportes /> },
          { path: 'flota-en-vivo', element: <Navigate to="/empresa/flota" replace /> },
          { path: 'saldo', element: <EmpresaWallet /> },
          { path: 'facturas', element: <EmpresaFacturas /> },
          { path: 'configuracion', element: <EmpresaConfiguracion /> },
        ],
      },
      // Rutas legadas del módulo flota
      { path: '/flota', element: <Navigate to="/empresa/flota" replace /> },
      { path: '/flota/:unidadId', element: <Navigate to="/empresa/flota" replace /> },
      // Sin rutas huérfanas: cualquier URL desconocida vuelve al marketplace
      {
        path: '/perfil',
        element: (
          <RequireAuth roles={['cliente', 'empresa', 'fiscal', 'cajero', 'chofer', 'colector', 'superadmin', 'central', 'propietario']}>
            <Perfil />
          </RequireAuth>
        ),
      },
      { path: '*', element: <NoEncontrada /> },
    ],
  },
]);
