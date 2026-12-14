import { MapaRecorrido } from '../urbano/MapaRecorrido';
import type { MetricasDeTurno } from '../../lib/api/endpoints';
import { Skeleton } from '../../components/ui/Skeleton';
import css from './TurnosUnidad.module.css';

export function MapaTurno({ puntos = [], metricas, titulo }: {
  puntos?: { lat: number; lng: number }[];
  metricas?: MetricasDeTurno | null;
  titulo?: string;
}) {
  const gpsPagos = metricas?.lugaresPago;
  const pagos = gpsPagos?.puntos ?? [];
  const fondo = metricas?.recorridoRuta ?? [];
  const hayMapa = Boolean(puntos.length || pagos.length || fondo.length);
  const encabezado = titulo ?? (puntos.length < 2 && fondo.length > 0 ? 'Ruta programada' : 'Recorrido del turno');
  return <div className={css.mapaTurno}>
    <header className={css.cabeceraMapa}>
      <h3>{encabezado}</h3>
      {gpsPagos && (gpsPagos.conGps > 0 || gpsPagos.sinGps > 0) && <p>
        {gpsPagos.conGps > 0 && <span className={css.pagosUbicados}>
          {gpsPagos.conGps} {gpsPagos.conGps === 1 ? 'pasaje ubicado' : 'pasajes ubicados'}
        </span>}
        {gpsPagos.sinGps > 0 && <span>{gpsPagos.sinGps} {gpsPagos.sinGps === 1 ? 'pasaje' : 'pasajes'} sin GPS</span>}
      </p>}
    </header>
    {hayMapa ? <MapaRecorrido puntos={puntos.map(p => [p.lat, p.lng])}
      rutaFondo={fondo.map(p => [p.lat, p.lng])} pagos={pagos} alto="var(--alto-mapa-turno)" centrarEnRecorrido />
      : <p className={css.sinMapa}>Todavía no hay ubicaciones registradas.</p>}
  </div>;
}

export function CargaMapaTurno({ mensaje }: { mensaje: string }) {
  return <div className={css.mapaTurno} role="status" aria-busy="true" aria-label={mensaje}>
    <Skeleton ancho="11rem" alto={20} />
    <Skeleton alto="var(--alto-mapa-turno)" />
  </div>;
}

export function ZonasPagoTurno({ lugares }: { lugares?: MetricasDeTurno['lugaresPago'] }) {
  const pagos = lugares?.puntos ?? [];
  if (!pagos.length) return null;
  return <div className={css.zonasPago}>
    <h3>Pasajes por zona</h3>
    <ul className={css.zonas}>
      {pagos.slice(0, 5).map((p, i) => <li key={p.lat + '/' + p.lng}>
        <span><strong>{p.nombre || 'Zona ' + (i + 1)}</strong><small>{p.qr} QR · {p.tarjeta} tarjeta</small></span>
        <strong>{p.pagos} {p.pagos === 1 ? 'pasaje' : 'pasajes'}</strong>
      </li>)}
    </ul>
  </div>;
}
