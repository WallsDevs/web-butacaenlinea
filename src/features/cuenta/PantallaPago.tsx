import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { LogoLockup } from '../../components/brand/LogoMark';
import { useAuth } from '../../stores/auth';
import ui from '../../components/ui/ui.module.css';
import css from './PagoPasajero.module.css';

export function PantallaPago({ titulo, sub, procesando = false, compacto = false, finalizado = false, accion, children }: {
  titulo: string; sub?: string; procesando?: boolean; compacto?: boolean; finalizado?: boolean; accion?: ReactNode; children: ReactNode;
}) {
  const pasajero = useAuth(s => s.usuario?.role?.type === 'cliente');
  const destino = pasajero ? finalizado ? '/cuenta/boletos' : '/cuenta' : '/';

  return (
    <main className={compacto ? `${css.pantallaPago} ${css.pantallaCompacta}` : css.pantallaPago}>
      <div className={compacto ? `${css.hoja} ${css.hojaCompacta}` : css.hoja}>
        <header className={css.cabeceraPago}>
          <LogoLockup />
          <h1>{titulo}</h1>
          {sub && <p>{sub}</p>}
        </header>
        {children}
        {!procesando && <footer className={compacto && accion ? `${css.accionesPago} ${css.accionesCompra}` : css.accionesPago}>
          {accion}
          <Link to={destino} replace className={finalizado ? ui.btnPrimary : ui.btnSecondary}>{finalizado ? 'Listo' : 'Salir'}</Link>
        </footer>}
      </div>
    </main>
  );
}
