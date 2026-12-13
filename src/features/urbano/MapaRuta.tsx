import { lazy, Suspense, useState } from 'react';
import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { getMapaRutaUrbana } from '../../lib/api/endpoints';
import { BusetasCercanas } from './BusetasCercanas';
import { useSeo } from '../../lib/seo';
import { Letrero } from '../../components/ui/Letrero';
import { IconoNav } from '../../app/iconos';
import { bolivares as bs, modoTarifaDe } from '../../lib/urbano';
import { Isotipo } from '../../components/brand/LogoMark';
import { useAuth } from '../../stores/auth';
import css from './MapaRuta.module.css';

const MapaRecorrido = lazy(() => import('./MapaRecorrido').then(m => ({ default: m.MapaRecorrido })));

export default function MapaRuta() {
  useSeo('Recorrido de la buseta — Butaca En Línea', undefined, { noindex: true });
  const { rutaId = '' } = useParams<{ rutaId: string }>();
  const pasajeroId = useAuth(s => s.usuario?.id);
  const [visor, setVisor] = useState<{ rutaId: string; abierto: boolean }>();
  const mapaCargado = visor?.rutaId === rutaId;
  const mapaAbierto = mapaCargado && visor.abierto;

  const { data: mapa, isLoading } = useQuery({
    queryKey: ['mapa-ruta', rutaId, pasajeroId],
    queryFn: () => getMapaRutaUrbana(rutaId),
    enabled: Boolean(rutaId) && pasajeroId !== undefined,
    retry: false,
  });

  if (!mapa) {
    return (
      <main className={css.pagina}>
        <p className={css.mensaje} role="status">{isLoading ? 'Cargando recorrido…' : 'Esta ruta no está disponible.'}</p>
      </main>
    );
  }
  const paradas = mapa.paradas ?? [];
  const modo = modoTarifaDe(mapa);
  const tieneTrazado = mapa.recorrido.length > 0 || paradas.length > 0;

  return (
    <main className={css.pagina}>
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

      <BusetasCercanas key={`${pasajeroId}/${rutaId}`} rutaId={rutaId} paradas={paradas} />

      <div className={css.detalle}>
        <section className={css.panelMapa} aria-labelledby="titulo-mapa" data-abierto={mapaAbierto}>
          <div className={css.encabezado}>
            <h2 id="titulo-mapa">Recorrido</h2>
            {tieneTrazado && (
              <button type="button" className={css.salto} aria-expanded={mapaAbierto} aria-controls="mapa-del-recorrido"
                onClick={() => setVisor({ rutaId, abierto: !mapaAbierto })}>
                {mapaAbierto ? 'Ocultar mapa' : 'Ver mapa'}
              </button>
            )}
          </div>
          {tieneTrazado ? (
            <div id="mapa-del-recorrido" hidden={!mapaAbierto}>
              {mapaCargado && <Suspense fallback={<p className={css.sinMapa} role="status">Cargando mapa…</p>}>
                <MapaRecorrido vistaPrevia puntos={mapa.recorrido} paradas={paradas} alto="var(--alto-mapa, 280px)" radio={12} />
              </Suspense>}
            </div>
          ) : (
            <div className={css.sinMapa}>
              <IconoNav id="busetas" size={28} />
              <p>El recorrido de esta ruta aún no está disponible en el mapa.</p>
            </div>
          )}
        </section>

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
                      {(salida || llegada) && <small>{salida ? 'Parada de salida' : 'Llegada'}</small>}
                      <span>{p.nombre}</span>
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : <p className={css.secundario}>La línea aún no ha publicado las paradas.</p>}
        </section>
      </div>
    </main>
  );
}
