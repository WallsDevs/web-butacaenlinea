import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { LogoLockup } from '../../components/brand/LogoMark';
import { useAuth } from '../../stores/auth';
import ui from '../../components/ui/ui.module.css';
import css from './PagoPasajero.module.css';

export function PantallaPago({ titulo, sub, procesando = false, accion, children }: {
  titulo: string; sub?: string; procesando?: boolean; accion?: ReactNode; children: ReactNode;
}) {
  const pasajero = useAuth(s => s.usuario?.role?.type === 'cliente');

  return (
    <main className={css.pantallaPago}>
      <div className={css.hoja}>
        <header className={css.cabeceraPago}>
          <LogoLockup />
          <h1>{titulo}</h1>
          {sub && <p>{sub}</p>}
        </header>
        {children}
        {!procesando && <footer className={css.accionesPago}>
          {accion}
          <Link to={pasajero ? '/cuenta' : '/'} replace className={ui.btnSecondary}>Salir</Link>
        </footer>}
      </div>
    </main>
  );
}
