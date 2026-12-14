import { useQuery } from '@tanstack/react-query';
import { SkeletonFilas } from '../../components/ui/Skeleton';
import { getRepartosAbordo } from '../../lib/api/endpoints';
import { bolivares } from '../../lib/urbano';
import { useAuth } from '../../stores/auth';
import { EstadoFinanzas } from './EstadoFinanzas';
import css from './FinanzasLinea.module.css';

export function RepartosAbordo({ ambito }: { ambito: 'empresa' | 'admin' }) {
  const usuario = useAuth(s => s.usuario);
  const consulta = useQuery({
    queryKey: ['repartos-abordo', ambito, usuario?.id, usuario?.linea?.documentId],
    queryFn: () => getRepartosAbordo(ambito),
    enabled: usuario?.role?.type === (ambito === 'empresa' ? 'empresa' : 'superadmin'),
    refetchInterval: 5_000,
  });
  const filas = consulta.data ?? [];
  return (
    <section className={css.panel} aria-label="Reparto de pasajes de hoy" style={{ marginBottom: '1rem' }}>
      <header className={css.cabecera}>
        <div>
          <h2>Reparto de pasajes de hoy</h2>
          <p>Montos acreditados con cada pago urbano o extraurbano. Se actualizan cada 5 segundos.</p>
        </div>
      </header>
      {consulta.isError || consulta.isPaused ? (
        <EstadoFinanzas icono="wallet" mensaje="No se pudo actualizar el reparto." reintentar={() => void consulta.refetch()} />
      ) : consulta.isPending ? (
        <SkeletonFilas mensaje="Cargando cobros a bordo" filas={2} columnas={3} />
      ) : !filas.length ? (
        <EstadoFinanzas icono="wallet" mensaje="Aún no hay pasajes cobrados a bordo hoy." />
      ) : (
        <table className={`${css.tabla} ${css.fichas}`} aria-label="Reparto por conductor en bolívares">
          <thead><tr>
            <th>Conductor</th><th>Pasajes</th><th className={css.importe}>Total cobrado</th>
            <th className={css.importe}>Al conductor</th><th className={css.importe}>A la línea</th>
            <th className={css.importe}>Al propietario</th><th className={css.importe}>Comisión Butaca</th>
          </tr></thead>
          <tbody>{filas.map(fila => (
            <tr key={`${fila.lineaId}-${fila.conductorId}`}>
              <td data-label="Conductor">{fila.conductor ?? 'Sin identificar'}{ambito === 'admin' && <small>{fila.linea}</small>}</td>
              <td data-label="Pasajes">{fila.urbanos + fila.extraurbanos}
                {fila.urbanos > 0 && <small>{fila.urbanos} {fila.urbanos === 1 ? 'urbano' : 'urbanos'}</small>}
                {fila.extraurbanos > 0 && <small>{fila.extraurbanos} {fila.extraurbanos === 1 ? 'extraurbano' : 'extraurbanos'}</small>}
              </td>
              <td data-label="Total cobrado" className={css.importe}>{bolivares(fila.cobradoBs)}</td>
              <td data-label="Al conductor" className={css.importe}><strong>{bolivares(fila.conductorBs)}</strong></td>
              <td data-label="A la línea" className={css.importe}>{bolivares(fila.lineaBs)}</td>
              <td data-label="Al propietario" className={css.importe}>{bolivares(fila.propietarioBs)}</td>
              <td data-label="Comisión Butaca" className={css.importe}>{bolivares(fila.comisionBs)}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </section>
  );
}
