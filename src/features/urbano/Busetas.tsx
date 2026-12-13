import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { IconoNav } from '../../app/iconos';
import { getRutasUrbanasPublicas, type RutaUrbanaPublica } from '../../lib/api/endpoints';
import { useSeo } from '../../lib/seo';
import { textoTarifa } from '../../lib/urbano';
import { BusetasCercanas } from './BusetasCercanas';
import css from './Busetas.module.css';

const palabras = (texto: string) =>
  texto.toLocaleLowerCase('es').normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function FilaRuta({ ruta, porCercania }: { ruta: RutaUrbanaPublica; porCercania: boolean }) {
  const extremos = [ruta.origen, ruta.destino].filter(Boolean);
  const recorrido = extremos.join(' → ');
  const referencias = [ruta.nombre, ...extremos].map(nombre => ' ' + palabras(nombre ?? '') + ' ');
  const letreros = ruta.letreros?.filter(letrero => !referencias.some(texto => texto.includes(' ' + palabras(letrero) + ' ')));
  const km = ruta.kmALaParadaMasCercana;
  const paradas = ruta.paradas === 1 ? '1 parada' : `${ruta.paradas} paradas`;

  return (
    <tr className={css.fila}>
      <th scope="row" className={css.ruta}>
        <Link className={css.enlace} to={`/mapa/${ruta.documentId}`}>{ruta.nombre}</Link>
        {recorrido && palabras(recorrido) !== palabras(ruta.nombre) && <span className={css.detalle}>{recorrido}</span>}
        {!!letreros?.length && <span className={css.cartel}>Letrero · {letreros.join(' / ')}</span>}
        {ruta.busetasEnCamino > 0 && <span className={css.enServicio}>En servicio</span>}
      </th>
      <td className={css.linea}>{ruta.linea || '—'}</td>
      <td className={css.paradas}>
        {porCercania && km != null && <strong>{km < 1 ? Math.round(km * 1000) + ' m' : km.toLocaleString('es-VE', { maximumFractionDigits: 1 }) + ' km'}</strong>}
        {paradas}
      </td>
      <td className={css.tarifa}>{textoTarifa(ruta)}</td>
      <td className={css.flecha} aria-hidden="true">→</td>
    </tr>
  );
}

export default function Busetas() {
  useSeo('Busetas en vivo — Butaca En Línea', 'Consulta las busetas cerca de ti y las paradas de cada ruta urbana.');
  const [buscar, setBuscar] = useState('');
  const [punto, setPunto] = useState<{ lat: number; lng: number } | null>(null);
  const filtro = buscar.trim();

  const { data: rutas, isError, isLoading, refetch } = useQuery({
    queryKey: ['rutas-urbanas-publicas', filtro, punto?.lat, punto?.lng],
    queryFn: () => getRutasUrbanasPublicas({ buscar: filtro, lat: punto?.lat, lng: punto?.lng }),
    refetchInterval: 15_000,
  });

  return (
    <main className={css.pagina}>
      <header className={css.cabecera}>
        <h1>Busetas en vivo</h1>
        <label className={css.buscador}>
          <IconoNav id="viajar" size={20} />
          <input type="search" aria-label="Buscar ruta, empresa o sector" placeholder="Buscar ruta, empresa o sector"
            value={buscar} onChange={evento => setBuscar(evento.target.value)} />
        </label>
      </header>
      <BusetasCercanas onUbicacion={setPunto} />

      <section className={css.directorio} aria-labelledby="titulo-rutas">
        <div className={css.encabezado}>
          <h2 id="titulo-rutas">{filtro ? 'Resultados de búsqueda' : 'Rutas urbanas'}
            {!!rutas?.length && <span className={css.cantidad}>{rutas.length}</span>}
          </h2>
          {!isError && !!rutas?.length && rutas.every(r => r.busetasEnCamino === 0) && (
            <span className={css.sinServicio} role="status">{filtro ? 'Sin busetas en vivo en estas rutas' : 'Sin busetas en vivo'}</span>
          )}
        </div>
        {isError && (
          <div className={css.estado} role="status">
            <p>{rutas ? 'No se pudo actualizar el listado.' : 'No pudimos cargar las rutas.'}</p>
            <button type="button" onClick={() => { void refetch(); }}>Reintentar</button>
          </div>
        )}
        {isLoading && <p className={css.estado} role="status">Buscando rutas…</p>}
        {!isError && rutas?.length === 0 && (
          <div className={css.estado} role="status">
            <p>{filtro ? `No encontramos rutas para «${filtro}».` : 'Aún no hay rutas urbanas publicadas.'}</p>
            {filtro && <button type="button" onClick={() => setBuscar('')}>Limpiar búsqueda</button>}
          </div>
        )}
        {!!rutas?.length && (
          <table className={css.tabla} aria-labelledby="titulo-rutas">
            <thead><tr>
              <th scope="col">Ruta</th><th scope="col">Línea</th>
              <th scope="col">{punto ? 'Parada más cercana' : 'Paradas'}</th><th scope="col">Pasaje</th>
              <th scope="col" aria-label="Ver recorrido" />
            </tr></thead>
            <tbody>{rutas.map(ruta => <FilaRuta key={ruta.documentId} ruta={ruta} porCercania={!!punto} />)}</tbody>
          </table>
        )}
      </section>
    </main>
  );
}
