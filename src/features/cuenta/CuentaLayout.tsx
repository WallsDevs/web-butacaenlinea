import type { ReactNode } from 'react';
import styles from './cuenta.module.css';

export function PaginaPasajero({
  titulo,
  sub,
  acciones,
  children,
}: {
  titulo: ReactNode;
  sub?: ReactNode;
  acciones?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className={styles.pagina}>
      <header className={styles.cabecera}>
        <div>
          <h1 className={styles.titulo}>{titulo}</h1>
          {sub && <div className={styles.sub}>{sub}</div>}
        </div>
        {acciones && <div className={styles.acciones}>{acciones}</div>}
      </header>
      {children}
    </main>
  );
}
