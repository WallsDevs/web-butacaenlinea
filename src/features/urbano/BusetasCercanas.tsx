import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { IconoNav } from '../../app/iconos';
import { getBusetasCercanas, type BusetaCercana } from '../../lib/api/endpoints';
import { useAuth } from '../../stores/auth';
import css from './BusetasCercanas.module.css';

type Punto = { lat: number; lng: number };

function distancia(buseta: BusetaCercana) {
  const metros = buseta.distanciaMaximaMetros;
  if (!buseta.parada && metros === 500) return 'Entre 250 y 500 m';
  return metros < 1000 ? `Hasta ${metros} m` : `Hasta ${metros / 1000} km`;
}

function ListaBusetas({ busetas }: { busetas: BusetaCercana[] }) {
  return <ul className={css.lista} role="list" aria-label="Distancias aproximadas">
    {busetas.map((buseta, indice) => (
      <li key={`${buseta.rutaId}-${buseta.numero}-${indice}`}>
        <strong>Unidad {buseta.numero}</strong>
        <span>{distancia(buseta)}</span>
      </li>
    ))}
  </ul>;
}

export function BusetasCercanas({ rutaId, paradas }: {
  rutaId: string;
  paradas: { orden: number; nombre: string }[];
}) {
  const pasajeroId = useAuth(s => s.usuario?.id);
  const selectorParadaId = useId();
  const [punto, setPunto] = useState<Punto | null>(null);
  const [paradaOrden, setParadaOrden] = useState<number>();
  const [ubicando, setUbicando] = useState(false);
  const [aviso, setAviso] = useState('');
  const { data: busetas, isLoading, isError } = useQuery({
    queryKey: ['busetas-cercanas', pasajeroId, rutaId, paradaOrden, punto?.lat, punto?.lng],
    queryFn: ({ signal }) => getBusetasCercanas(punto!, rutaId, paradaOrden, signal),
    enabled: punto !== null && pasajeroId !== undefined,
    refetchInterval: 15_000,
    gcTime: 0,
    retry: false,
  });
  const cercanas = busetas?.filter(b => !b.parada && b.distanciaMaximaMetros <= 500) ?? [];
  const enCamino = busetas?.filter(b => Boolean(b.parada)) ?? [];
  const opcionesParada = paradas.filter(p => Number.isSafeInteger(p.orden) && p.orden > 0);

  function ubicar() {
    if (!navigator.geolocation) {
      setAviso('Este navegador no admite la ubicación.');
      return;
    }
    setAviso('');
    setUbicando(true);
    setPunto(null);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const ubicacion = { lat: coords.latitude, lng: coords.longitude };
        setPunto(ubicacion);
        setUbicando(false);
      },
      () => {
        setAviso('Activa el permiso de ubicación para ver las busetas cercanas.');
        setUbicando(false);
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 15_000 },
    );
  }

  return (
    <section className={css.panel} aria-labelledby="titulo-busetas-cercanas">
      <div className={css.cabecera}>
        <h2 id="titulo-busetas-cercanas">Busetas cerca de ti</h2>
        <button type="button" className={css.ubicacion} onClick={ubicar} disabled={ubicando}>
          <IconoNav id="busetas" size={18} />
          {ubicando ? 'Ubicando…' : punto ? 'Actualizar ubicación' : 'Usar mi ubicación'}
        </button>
      </div>
      {punto && !!opcionesParada.length && (
        <div className={css.selector}>
          <label htmlFor={selectorParadaId}>Tu parada</label>
          <select id={selectorParadaId} value={paradaOrden ?? ''} onChange={e => setParadaOrden(e.target.value ? Number(e.target.value) : undefined)}>
            <option value="">La más cercana</option>
            {opcionesParada.map(p => <option key={p.orden} value={p.orden}>{p.nombre || `Parada ${p.orden}`}</option>)}
          </select>
        </div>
      )}
      {aviso && <p role="status">{aviso}</p>}
      {isLoading && <p role="status">Buscando busetas…</p>}
      {isError && <p role="status">No pudimos consultar las busetas cercanas.</p>}
      {!isError && busetas && !cercanas.length && !enCamino.length && <p role="status">No hay busetas cerca en este momento.</p>}
      {!isError && !!cercanas.length && <div className={css.grupo}>
        <h3>A 500 m o menos</h3>
        <ListaBusetas busetas={cercanas} />
      </div>}
      {!isError && !!enCamino.length && <div className={css.grupo}>
        <h3>En camino a {enCamino[0].parada}</h3>
        <ListaBusetas busetas={enCamino} />
      </div>}
    </section>
  );
}
