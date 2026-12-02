import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../stores/auth';
import { getMisBoletos } from '../../lib/api/endpoints';
import { NOMBRE_TIPO_VIAJE, type BoletoMio } from '../../lib/api/types';
import { hora, fechaConAnio } from '../../lib/time';
import { StatusChip } from '../../components/ui/StatusChip';
import { PuntoSalida } from '../../components/ui/PuntoSalida';
import { PaginaPasajero } from './CuentaLayout';
import styles from './MisBoletos.module.css';

const CHIP: Record<string, { tono: 'ok' | 'warn' | 'bad' | 'neutral'; label: string }> = {
  abordado: { tono: 'ok', label: 'Abordado' },
  anulado: { tono: 'bad', label: 'Anulado' },
  no_show: { tono: 'neutral', label: 'No viajó' },
};

function Boleto({ b }: { b: BoletoMio }) {
  const chip = CHIP[b.estado] ?? (b.estadoPago === 'por_verificar'
    ? { tono: 'warn' as const, label: 'Pago por verificar' }
    : b.estadoPago === 'rechazado'
      ? { tono: 'bad' as const, label: 'Pago rechazado' }
      : { tono: 'ok' as const, label: 'Pagado' });
  const salida = b.salida;
  const ruta = salida?.ruta;
  const recorrido = [ruta?.origen, ruta?.destino].filter(Boolean).join(' → ');
  return (
    <tr>
      <th scope="row" className={styles.viaje}>
        <Link to={`/boleto/${b.qrId}`} aria-label={`Ver boleto ${b.folio} ${recorrido}`.trimEnd()}>
          {recorrido || b.folio}
        </Link>
        <small>{[b.linea?.nombre, ruta && NOMBRE_TIPO_VIAJE[ruta.tipoViaje]].filter(Boolean).join(' · ')}</small>
        {ruta?.puntoEmbarque && <small><PuntoSalida punto={ruta.puntoEmbarque} /></small>}
      </th>
      <td className={styles.fecha}>
        {salida ? <><time dateTime={salida.fechaHoraSalida}>{fechaConAnio(salida.fechaHoraSalida)}</time>
          <small>{hora(salida.fechaHoraSalida)}{salida.fechaHoraLlegada && ` → ${hora(salida.fechaHoraLlegada)}`}</small></> : '—'}
      </td>
      <td className={styles.puesto}>
        {b.pasajeroNombre}
        <small>Puesto {b.asientoId}{salida?.unidad?.numero && ` · Unidad ${salida.unidad.numero}`}</small>
      </td>
      <td className={styles.estado}>
        <StatusChip tono={chip.tono} size="sm">{chip.label}</StatusChip>
        <small>{b.folio}</small>
      </td>
    </tr>
  );
}

function GrupoBoletos({ titulo, boletos }: { titulo: string; boletos: BoletoMio[] }) {
  if (!boletos.length) return null;
  return (
    <section className={styles.grupo}>
      <h2>{titulo} <span>{boletos.length}</span></h2>
      <table aria-label={titulo}>
        <thead><tr>
          <th scope="col">Recorrido</th><th scope="col">Salida</th>
          <th scope="col">Pasajero</th><th scope="col">Boleto</th>
        </tr></thead>
        <tbody>{boletos.map(b => <Boleto key={b.qrId} b={b} />)}</tbody>
      </table>
    </section>
  );
}

/** Mis boletos: los próximos viajes primero, luego los anteriores. Cada boleto abre su QR. */
export default function MisBoletos() {
  const usuarioId = useAuth(s => s.usuario?.id);
  const { data: boletos, isLoading, isError, refetch } = useQuery({ queryKey: ['mis-boletos', usuarioId], queryFn: getMisBoletos });
  const ahora = Date.now() - 2 * 3600_000;
  const cuando = (b: BoletoMio) => (b.salida ? new Date(b.salida.fechaHoraSalida).getTime() : 0);
  const proximos = (boletos ?? []).filter((b) => b.estado === 'emitido' && cuando(b) > ahora).sort((a, b) => cuando(a) - cuando(b));
  const anteriores = (boletos ?? []).filter((b) => !proximos.includes(b)).sort((a, b) => cuando(b) - cuando(a));

  return (
    <PaginaPasajero
      titulo="Mis boletos"
      acciones={boletos?.length ? <Link className={styles.accion} to="/cuenta">Comprar otro pasaje</Link> : undefined}
    >
      {isLoading && <p className={styles.aviso} role="status">Cargando boletos…</p>}
      {isError && !boletos && (
        <div className={styles.aviso} role="alert">
          <strong>No pudimos cargar tus boletos.</strong>
          <button type="button" className={styles.accion} onClick={() => void refetch()}>Reintentar</button>
        </div>
      )}
      {boletos?.length === 0 && (
        <div className={styles.aviso}>
          <strong>Todavía no tienes boletos</strong>
          <Link className={styles.accion} to="/cuenta">Buscar salidas</Link>
        </div>
      )}
      <GrupoBoletos titulo="Próximos viajes" boletos={proximos} />
      <GrupoBoletos titulo="Anteriores" boletos={anteriores} />
    </PaginaPasajero>
  );
}
