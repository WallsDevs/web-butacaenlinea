import { Outlet, useLocation } from 'react-router';
import { LATERAL_EMPRESA, seccionDe } from '../../app/navegacion';
import { useSeo } from '../../lib/seo';

const paginas = LATERAL_EMPRESA.flatMap(seccion => seccion.items);

/** Marco del módulo Empresa: la navegación de secciones vive en el chrome global. */
export default function EmpresaLayout() {
  const { pathname } = useLocation();
  const activa = seccionDe(paginas, pathname);
  const titulo = paginas.find(pagina => pagina.id === activa)?.label ?? 'Mi línea';
  useSeo(`${titulo} — Butaca En Línea`, undefined, { noindex: true });
  return <div data-panel-empresa><Outlet /></div>;
}
