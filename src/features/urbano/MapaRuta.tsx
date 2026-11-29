import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { getMapaRutaUrbana } from '../../lib/api/endpoints';
import { MapaRecorrido } from './MapaRecorrido';
import { useSeo } from '../../lib/seo';
import { Letrero } from '../../components/ui/Letrero';
import { IconoNav } from '../../app/iconos';
import { bolivares as bs, modoTarifaDe } from '../../lib/urbano';
import { Isotipo } from '../../components/brand/LogoMark';
import { haversine } from './trazado';
import css from './MapaRuta.module.css';


const hace = (iso: string) => {
  const seg = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  return seg < 60 ? `hace ${seg} s` : `hace ${Math.round(seg / 60)} min`;
};

const distancia = (km: number) =>
  km < 1 ? `${Math.round(km * 1000)} m` : `${km.toLocaleString('es-VE', { maximumFractionDigits: 1 })} km`;

/**
 * Mapa público de una ruta urbana (PWA del pasajero): el recorrido dibujado
 * por la empresa y las busetas moviéndose en vivo (polling 8 s). El pasajero
 * llega aquí desde la pantalla de pago o desde el link que comparta la línea.
 */
export default function MapaRuta() {
  useSeo('¿Por dónde viene la buseta? — Butaca En Línea');
  const { rutaId } = useParams<{ rutaId: string }>();
  const [yo, setYo] = useState<{ lat: number; lng: number; precision?: number } | null>(null);
  const [errorUbic, setErrorUbic] = useState<string | null>(null);

  /**
   * Se sigue la posición del pasajero mientras la pantalla está abierta: lo
   * que le importa no es dónde está la buseta en abstracto, sino cuánto falta
   * entre ella y él. OJO: el navegador exige HTTPS (en dev solo localhost).
   */
  useEffect(() => {
    if (!navigator.geolocation) {
      setErrorUbic('Tu navegador no puede darnos la ubicación.');
      return;
    }
    const watch = navigator.geolocation.watchPosition(
      (pos) => {
        setErrorUbic(null);
        setYo({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          precision: pos.coords.accuracy,
        });
      },
      () => setErrorUbic('Activa tu ubicación para ver qué buseta está más cerca.'),
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 15_000 }
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, []);

  const { data: mapa, isLoading } = useQuery({
    queryKey: ['mapa-ruta', rutaId],
    queryFn: () => getMapaRutaUrbana(rutaId!),
    enabled: Boolean(rutaId),
    refetchInterval: 8000,
    retry: false,
  });

  /** La buseta más cercana a mí, que es la que voy a agarrar. */
  const masCerca = useMemo(() => {
    if (!yo || !mapa?.unidades?.length) return null;
    let mejor: { numero: string; km: number } | null = null;
    for (const u of mapa.unidades) {
      const km = haversine(yo, u);
      if (!mejor || km < mejor.km) mejor = { numero: u.numero, km };
    }
    return mejor;
  }, [yo, mapa]);

  const volver = <Link className={css.volver} to="/busetas"><span aria-hidden="true">←</span> Otras busetas</Link>;
  if (!mapa) {
    return (
      <main className={css.pagina}>
        {volver}
        <p className={css.mensaje} role="status">{isLoading ? 'Cargando recorrido…' : 'Esta ruta no está disponible.'}</p>
      </main>
    );
  }
  const paradas = mapa.paradas ?? [];
  const modo = modoTarifaDe(mapa);
  const enVivo = mapa.unidades.length > 0;

  return (
    <main className={css.pagina}>
      {volver}
      <header className={css.boleto}>
        <div className={css.ruta}>
          <span className={css.marca} aria-hidden="true"><Isotipo fondo="navy" size={190} /></span>
          {mapa.linea && <p className={css.linea}><IconoNav id="flota" size={20} />{mapa.linea}</p>}
          <h1>{mapa.nombre}</h1>
          {Boolean(mapa.letreros?.length) && (
            <div className={css.carteles}>
              <span className={css.etiqueta}>En el parabrisas</span>
              <Letrero variante="ruta" letreros={mapa.letreros} />
            </div>
          )}
        </div>
        <div className={css.talon}>
          <span className={css.concepto}><IconoNav id="boletos" size={23} />{modo === 'tramos' ? 'Pasaje por tramo' : 'Tarifa del pasaje'}</span>
          {modo === 'corto_largo' ? <div className={css.tarifasDobles}>
            <p className={css.importe}><small>Corto</small>{mapa.tarifaCortaBs != null ? bs(mapa.tarifaCortaBs) : '—'}</p>
            <p className={css.importe}><small>Largo</small>{mapa.tarifaLargaBs != null ? bs(mapa.tarifaLargaBs) : '—'}</p>
          </div> : <p className={css.importe}>{modo === 'tramos' && <small>Desde </small>}{bs(mapa.tarifaBs)}</p>}
        </div>
      </header>

      <div className={css.detalle}>
        <section className={css.panelMapa} aria-labelledby="titulo-mapa">
          <div className={css.encabezado}>
            <h2 id="titulo-mapa">Mapa del recorrido</h2>
            {paradas.length > 0 && <a href="#paradas" className={css.salto}>Ver paradas <span aria-hidden="true">↓</span></a>}
          </div>
          {mapa.recorrido.length || paradas.length ? (
            <MapaRecorrido
              vistaPrevia
              puntos={mapa.recorrido}
              buses={mapa.unidades}
              paradas={paradas}
              miUbicacion={yo}
              alto="var(--alto-mapa, 280px)"
              radio={12}
            />
          ) : (
            <div className={css.sinMapa}>
              <IconoNav id="busetas" size={28} />
              <p>El recorrido de esta ruta aún no está disponible en el mapa.</p>
            </div>
          )}
        </section>

        <div className={css.lateral}>
          <section className={css.panel} id="paradas" aria-labelledby="titulo-paradas">
            <div className={css.encabezado}>
              <h2 id="titulo-paradas">Paradas</h2>
              {paradas.length > 0 && <span className={css.cantidad} aria-label={paradas.length + ' paradas'}>{paradas.length}</span>}
            </div>
            {paradas.length > 0 ? (
              <ol className={css.paradas} role="list">
                {paradas.map((p, i) => {
                  const salida = i === 0;
                  const llegada = i === paradas.length - 1;
                  return (
                    <li key={p.orden}>
                      <span aria-hidden="true" className={css.numero}>{salida ? 'A' : llegada ? 'B' : i + 1}</span>
                      <div>
                        {(salida || llegada) && paradas.length > 1 && <small>{salida ? 'Salida' : 'Llegada'}</small>}
                        <span>{p.nombre}</span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : <p className={css.secundario}>La línea aún no ha publicado las paradas.</p>}
          </section>

          <section className={css.panel} aria-labelledby="titulo-busetas">
            <div className={css.encabezado}>
              <h2 id="titulo-busetas">Busetas en vivo</h2>
              <span className={css.senal} data-activa={enVivo} aria-hidden="true"><IconoNav id="flota" size={20} /></span>
            </div>
            {enVivo ? (
              <>
                {masCerca && (
                  <p className={css.cercana}>La buseta <strong>{masCerca.numero}</strong> está a <strong>{distancia(masCerca.km)}</strong> de ti.</p>
                )}
                <ul className={css.unidades} role="list">
                  {mapa.unidades.map(u => (
                    <li key={u.documentId}><strong>Unidad {u.numero}</strong><time dateTime={u.hora}>{hace(u.hora)}</time></li>
                  ))}
                </ul>
                {errorUbic && <p className={css.ayuda}>{errorUbic}</p>}
              </>
            ) : <p className={css.secundario}>Por ahora, ninguna unidad está transmitiendo su ubicación.</p>}
          </section>
        </div>
      </div>
    </main>
  );
}
