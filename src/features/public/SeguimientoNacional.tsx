import { useState } from 'react';
import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { StatusChip, type TonoChip } from '../../components/ui/StatusChip';
import ui from '../../components/ui/ui.module.css';
import { ApiError } from '../../lib/api/client';
import { getSeguimientoNacional } from '../../lib/api/endpoints';
import { useSeo } from '../../lib/seo';
import { MapaRecorrido } from '../urbano/MapaRecorrido';
import css from './SeguimientoNacional.module.css';

const estados = {
  programada: { texto: 'Programada', tono: 'neutral' },
  abordando: { texto: 'Abordando', tono: 'info' },
  en_ruta: { texto: 'En ruta', tono: 'ok' },
  finalizada: { texto: 'Llegó a destino', tono: 'ok' },
  cancelada: { texto: 'Cancelada', tono: 'bad' },
} satisfies Record<string, { texto: string; tono: TonoChip }>;

const tiempo = new Intl.DateTimeFormat('es-VE', {
  timeZone: 'America/Caracas', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
});
const hora = new Intl.DateTimeFormat('es-VE', { timeZone: 'America/Caracas', hour: 'numeric', minute: '2-digit' });

export default function SeguimientoNacional() {
  useSeo('Seguimiento del viaje — Butaca En Línea', 'Consulta el estado y la ubicación de tu viaje nacional.', { noindex: true, ruta: '/' });
  const { rutaId = '', salidaId = '', firma = '' } = useParams();
  const [aviso, setAviso] = useState('');
  const [mostrarEnlace, setMostrarEnlace] = useState(false);
  const [centrar, setCentrar] = useState(0);
  const { data, error, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ['seguimiento-nacional', rutaId, salidaId, firma],
    queryFn: ({ signal }) => getSeguimientoNacional(rutaId, salidaId, firma, signal),
    refetchInterval: consulta => {
      const estado = consulta.state.data?.estado;
      return !estado || estado === 'finalizada' || estado === 'cancelada' ? false : 20_000;
    },
    retry: false,
    gcTime: 0,
  });

  async function copiar() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setAviso('Enlace copiado.');
    } catch {
      setMostrarEnlace(true);
    }
  }

  const invalido = error instanceof ApiError && error.status === 404;
  if (!data || invalido) {
    return <main className={css.pagina}>
      <section className={css.panel}>
        <h1>Seguimiento del viaje</h1>
        <p role="status">{isLoading ? 'Consultando tu viaje…' : invalido ? 'Este enlace de seguimiento no está disponible.' : 'No pudimos consultar el viaje.'}</p>
        {!isLoading && !invalido && <button type="button" className={ui.btnSecondary} disabled={isFetching} onClick={() => void refetch()}>Reintentar</button>}
      </section>
    </main>;
  }

  const estado = data.estado ? estados[data.estado] : undefined;
  const enRuta = data.estado === 'en_ruta';
  const posicion = data.posicion;
  const llegada = data.llegadaReal ?? data.llegadaProgramada;
  const enVivo = posicion?.enVivo && !isError;

  return <main className={css.pagina}>
    <header className={css.viaje}>
      <div className={css.cabecera}>
        <p>{data.linea ?? 'Seguimiento del viaje'}</p>
        {estado && <StatusChip tono={estado.tono} dot={enRuta}>{estado.texto}</StatusChip>}
      </div>
      <h1>{[data.ruta.origen, data.ruta.destino].filter(Boolean).join(' → ') || 'Viaje nacional'}</h1>
      <dl className={css.datos}>
        {data.saleEn && <div><dt>Salida programada</dt><dd><time dateTime={data.saleEn}>{tiempo.format(new Date(data.saleEn))}</time></dd></div>}
        {llegada && <div><dt>{data.llegadaReal ? 'Llegada' : 'Llegada programada'}</dt><dd><time dateTime={llegada}>{tiempo.format(new Date(llegada))}</time></dd></div>}
        {data.unidad && <div><dt>Unidad</dt><dd>{data.unidad}</dd></div>}
      </dl>
    </header>

    <section className={css.panel} aria-labelledby="titulo-ubicacion">
      <div className={css.cabecera}>
        <h2 id="titulo-ubicacion">Ubicación de la unidad</h2>
        {posicion && <button type="button" className={css.centrar} onClick={() => setCentrar(n => n + 1)}>Centrar en la unidad</button>}
      </div>
      {isError && <p role="status">No pudimos actualizar el viaje. Volveremos a consultar en unos segundos.</p>}
      {posicion ? <>
        <p className={css.lectura}>{enVivo ? 'Actualizada' : 'Última ubicación'} a las <time dateTime={posicion.hora}>{hora.format(new Date(posicion.hora))}</time></p>
        <MapaRecorrido key={salidaId} puntos={[]} alto="clamp(280px, 55vh, 540px)" ajustarCada={salidaId}
          buses={[{ documentId: salidaId, numero: data.unidad ?? '', lat: posicion.lat, lng: posicion.lng, resaltado: true, apagado: !enVivo }]}
          seguir={posicion} enfocar={centrar ? { ...posicion, clave: String(centrar) } : null} />
      </> : <p role="status">{enRuta ? 'Esperando señal GPS de la unidad.' : data.estado === 'finalizada' ? 'El viaje ha terminado.' : data.estado === 'cancelada' ? 'La línea canceló esta salida.' : 'La ubicación estará disponible cuando comience el viaje.'}</p>}
    </section>

    <div className={css.compartir}>
      <button type="button" className={`${ui.btnSecondary} ${css.copiar}`} onClick={copiar}>
        Copiar enlace del viaje
      </button>
      {aviso && <span role="status">{aviso}</span>}
      {mostrarEnlace && <input className={ui.fieldInput} aria-label="Enlace del viaje" readOnly value={window.location.href} onFocus={e => e.currentTarget.select()} autoFocus />}
    </div>
  </main>;
}
