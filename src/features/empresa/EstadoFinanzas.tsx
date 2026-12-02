import { IconoNav } from '../../app/iconos';
import css from './FinanzasLinea.module.css';

/** Estado de una consulta dentro de su sección. */
export function EstadoFinanzas({ icono, mensaje, detalle, reintentar }: {
  icono: string;
  mensaje: string;
  detalle?: string;
  reintentar?: () => void;
}) {
  return (
    <div className={css.estado} role="status">
      <span className={css.icono}><IconoNav id={icono} size={22}/></span>
      <div>
        <strong>{mensaje}</strong>
        {detalle && <p>{detalle}</p>}
      </div>
      {reintentar && <button className={css.enlace} onClick={reintentar}>Reintentar</button>}
    </div>
  );
}
