import { useState } from 'react';
import { MapaRecorrido } from '../urbano/MapaRecorrido';
import type { MetricasDeTurno } from '../../lib/api/endpoints';
import ui from '../../components/ui/ui.module.css';
import css from './TurnosUnidad.module.css';

export function MapaTurno({ puntos = [], metricas }: { puntos?: { lat: number; lng: number }[]; metricas?: MetricasDeTurno | null }) {
  const [visor, setVisor] = useState<'sin abrir' | 'abierto' | 'oculto'>('sin abrir');
  const abierto = visor === 'abierto';
  const gpsPagos = metricas?.lugaresPago;
  const pagos = gpsPagos?.puntos ?? [];
  const fondo = metricas?.recorridoRuta ?? [];
  const hayMapa = Boolean(puntos.length || pagos.length || fondo.length);
  return <div className={css.mapaTurno}>
    <h3>{puntos.length ? 'Recorrido GPS y pagos' : 'Zonas de pago'}</h3>
    {gpsPagos && (
      <p>{gpsPagos.conGps} {gpsPagos.conGps === 1 ? 'pago ubicado' : 'pagos ubicados'}
        {gpsPagos.sinGps ? ' · ' + gpsPagos.sinGps + ' sin GPS' : ''}. {pagos.length > 0 && 'Los círculos verdes indican la cantidad de pagos por zona.'}</p>
    )}
    {hayMapa ? <button type="button" className={ui.btnSecondary} aria-expanded={abierto}
      onClick={() => setVisor(abierto ? 'oculto' : 'abierto')}>
      {abierto ? 'Ocultar mapa' : 'Ver en el mapa'}
    </button> : <p>Todavía no hay ubicaciones registradas.</p>}
    {hayMapa && visor !== 'sin abrir' && <div hidden={!abierto}>
      <MapaRecorrido puntos={puntos.map(p => [p.lat, p.lng])}
        rutaFondo={fondo.map(p => [p.lat, p.lng])} pagos={pagos} alto={320} />
    </div>}
    {pagos.length > 0 && <ul className={css.zonas}>
      {pagos.slice(0, 5).map((p, i) => <li key={p.lat + '/' + p.lng}>
        <span><strong>{p.nombre || 'Zona ' + (i + 1)}</strong><small>{p.qr} QR · {p.tarjeta} tarjeta</small></span>
        <strong>{p.pagos} {p.pagos === 1 ? 'pago' : 'pagos'}</strong>
      </li>)}
    </ul>}
  </div>;
}
