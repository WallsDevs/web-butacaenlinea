import { useState } from 'react';
import { Link } from 'react-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useAuth } from '../../stores/auth';
import { getMisPasajes } from '../../lib/api/endpoints';
import { NOMBRE_TIPO_VIAJE, type BoletoMio, type PasajeAbordoMio, type TipoSalida } from '../../lib/api/types';
import { hora, fechaConAnio } from '../../lib/time';
import { useSeo } from '../../lib/seo';
import { StatusChip } from '../../components/ui/StatusChip';
import { PuntoSalida } from '../../components/ui/PuntoSalida';
import { PaginaPasajero } from './CuentaLayout';
import styles from './MisPasajes.module.css';

const CHIP: Record<string, { tono: 'ok' | 'warn' | 'bad' | 'neutral'; label: string }> = {
  abordado: { tono: 'ok', label: 'Abordado' },
  anulado: { tono: 'bad', label: 'Anulado' },
  no_show: { tono: 'neutral', label: 'No viajó' },
};

const FILTROS = [
  { valor: 'todos', titulo: 'Todos' },
  { valor: 'urbano', titulo: 'Urbanos' },
  { valor: 'extraurbano', titulo: 'Extraurbanos' },
  { valor: 'nacional', titulo: 'Nacionales' },
  { valor: 'tours', titulo: 'Tours' },
] as const satisfies readonly { valor: TipoSalida | 'todos'; titulo: string }[];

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

function GrupoAbordo({ pasajes }: { pasajes: PasajeAbordoMio[] }) {
  if (!pasajes.length) return null;
  const hayUrbanos = pasajes.some(p => p.tipoViaje === 'urbano');
  const cantidad = pasajes.reduce((total, p) => total + (p.cantidad ?? 1), 0);
  return (
    <section className={styles.grupo}>
      <h2>Pasajes a bordo <span>{cantidad}</span></h2>
      <table className={styles.tablaAbordo} aria-label="Pasajes a bordo">
        <thead><tr>
          <th scope="col">Recorrido</th><th scope="col">Fecha de pago</th>
          <th scope="col">Medio de pago</th>{hayUrbanos && <th scope="col">Lugar de pago</th>}
        </tr></thead>
        <tbody>{pasajes.map(p => (
          <tr key={p.documentId} data-urbano={p.tipoViaje === 'urbano' || undefined}>
            <th scope="row" className={styles.viaje}>
              {p.ruta || (p.unidad ? `Unidad ${p.unidad}` : 'Pasaje a bordo')}
              <small>{[NOMBRE_TIPO_VIAJE[p.tipoViaje], p.linea, p.ruta && p.unidad && `Unidad ${p.unidad}`].filter(Boolean).join(' · ')}</small>
              {p.origen && p.destino && <small>{p.origen} → {p.destino}</small>}
            </th>
            <td className={styles.fecha}>
              {p.fecha ? <><time dateTime={p.fecha}>{fechaConAnio(p.fecha)}</time><small>{hora(p.fecha)}</small></> : '—'}
            </td>
            <td className={styles.puesto}>
              {p.medio === 'nfc' ? 'Tarjeta Butaca' : 'QR'}
              {p.cantidad != null && p.cantidad > 1 && <small>{p.cantidad} pasajes</small>}
            </td>
            {hayUrbanos && (
              <td className={styles.lugarPago}>
                {p.tipoViaje === 'urbano' ? <>
                  <small>Lugar de pago</small>
                  {p.lugarPago ? (
                    <a href={`https://www.google.com/maps/search/?api=1&query=${p.lugarPago.lat},${p.lugarPago.lng}`}
                      target="_blank" rel="noreferrer">
                      {p.lugarPago.paradaCercana ? `Cerca de ${p.lugarPago.paradaCercana}` : 'Ver ubicación aproximada'}
                    </a>
                  ) : <span>Sin ubicación registrada</span>}
                </> : '—'}
              </td>
            )}
          </tr>
        ))}</tbody>
      </table>
    </section>
  );
}

export default function MisPasajes() {
  useSeo('Mis pasajes — Butaca En Línea', undefined, { noindex: true });
  const usuarioId = useAuth(s => s.usuario?.id);
  const [tipo, setTipo] = useState<TipoSalida | 'todos'>('todos');
  const q = useInfiniteQuery({
    queryKey: ['mis-pasajes', usuarioId, tipo],
    queryFn: ({ pageParam, signal }) => getMisPasajes(pageParam, tipo === 'todos' ? undefined : tipo, signal),
    initialPageParam: 1,
    getNextPageParam: ultima => ultima.siguientePagina,
  });
  const boletos = q.data?.pages.flatMap(p => p.boletos) ?? [];
  const abordo = q.data?.pages.flatMap(p => p.abordo) ?? [];
  const tienePasajes = boletos.length > 0 || abordo.length > 0;
  const ahora = Date.now() - 2 * 3600_000;
  const cuando = (b: BoletoMio) => (b.salida ? new Date(b.salida.fechaHoraSalida).getTime() : 0);
  const esProximo = (b: BoletoMio) => b.estado === 'emitido' && cuando(b) > ahora;
  const proximos = boletos.filter(esProximo).sort((a, b) => cuando(a) - cuando(b));
  const anteriores = boletos.filter(b => !esProximo(b)).sort((a, b) => cuando(b) - cuando(a));

  return (
    <PaginaPasajero
      titulo="Mis pasajes"
      acciones={tienePasajes ? <Link className={styles.accion} to="/cuenta">Comprar otro pasaje</Link> : undefined}
    >
      <div className={styles.filtros} role="group" aria-label="Tipo de pasaje">
        {FILTROS.map(filtro => (
          <button key={filtro.valor} type="button" aria-pressed={tipo === filtro.valor} onClick={() => setTipo(filtro.valor)}>
            {filtro.titulo}
          </button>
        ))}
      </div>
      {q.isPending && <p className={styles.aviso} role="status">Cargando pasajes…</p>}
      {q.isError && !q.data && (
        <div className={styles.aviso} role="alert">
          <strong>No pudimos cargar tus pasajes.</strong>
          <button type="button" className={styles.accion} onClick={() => void q.refetch()}>Reintentar</button>
        </div>
      )}
      {q.data && !tienePasajes && (
        <div className={styles.aviso} role="status">
          {tipo === 'todos' ? <>
            <strong>Todavía no tienes pasajes</strong>
            <Link className={styles.accion} to="/cuenta">Buscar salidas</Link>
          </> : <strong>Todavía no tienes pasajes de este tipo</strong>}
        </div>
      )}
      <GrupoBoletos titulo="Próximos viajes" boletos={proximos} />
      <GrupoAbordo pasajes={abordo} />
      <GrupoBoletos titulo="Anteriores" boletos={anteriores} />
      {q.hasNextPage && (
        <div className={styles.aviso}>
          {q.isFetchNextPageError && <strong role="alert">No pudimos cargar más pasajes.</strong>}
          <button type="button" className={styles.accion} disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
            {q.isFetchingNextPage ? 'Cargando pasajes…' : q.isFetchNextPageError ? 'Reintentar' : 'Ver más pasajes'}
          </button>
        </div>
      )}
    </PaginaPasajero>
  );
}
