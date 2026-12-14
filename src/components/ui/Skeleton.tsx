import type { CSSProperties } from 'react';
import styles from './Skeleton.module.css';

export function Skeleton({ ancho = '100%', alto = 14 }: {
  ancho?: CSSProperties['width'];
  alto?: CSSProperties['height'];
}) {
  return <span className={styles.bloque} style={{ width: ancho, height: alto }} aria-hidden="true" />;
}

export function SkeletonFilas({ mensaje, filas = 3, columnas = 1 }: {
  mensaje: string;
  filas?: number;
  columnas?: number;
}) {
  return <div className={styles.filas} role="status" aria-label={mensaje} aria-busy="true"
    style={{ '--columnas-skeleton': columnas } as CSSProperties}>
    {Array.from({ length: filas }, (_, fila) => <div key={fila} className={styles.fila} aria-hidden="true">
      {Array.from({ length: columnas }, (_, columna) => <div className={styles.celda} key={columna}>
        <Skeleton ancho={columna === 0 ? '78%' : '62%'} />
        {columna === 0 && <Skeleton ancho="48%" alto={10} />}
      </div>)}
    </div>)}
  </div>;
}
