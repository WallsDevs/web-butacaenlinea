import type { PuntoEmbarqueDto } from '../../lib/api/types';

export function PuntoSalida({ punto, conMapa = false }: { punto: PuntoEmbarqueDto; conMapa?: boolean }) {
  const { nombre, lat, lng } = punto;
  const coordenadas = lat != null && lng != null ? `${lat.toFixed(5)}, ${lng.toFixed(5)}` : null;
  return (
    <span>
      {punto.tipo === 'terminal' ? 'Terminal de salida' : 'Parada de salida'} · <b>{nombre || coordenadas || 'Por confirmar'}</b>
      {conMapa && coordenadas && <> · <a href={`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`} target="_blank" rel="noreferrer">Ver en el mapa</a></>}
    </span>
  );
}
