import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../stores/auth';
import { getMetricasRutaTurnos, getResumenTurnos } from '../../lib/api/endpoints';
import { useSeo } from '../../lib/seo';
import { bolivares } from '../../lib/urbano';
import { TurnosUnidad } from '../flota/TurnosUnidad';
import { MapaTurno } from '../flota/MapaTurno';
import { duracionEnSegundos } from '../../lib/time';
import ui from '../../components/ui/ui.module.css';
import css from './EmpresaTurnos.module.css';

const hoyVenezuela = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Caracas' }).format(new Date());
const numero = (n: number) => n.toLocaleString('es-VE');

export default function EmpresaTurnos() {
  useSeo('Turnos de la línea — Butaca En Línea', undefined, { noindex: true });
  const linea = useAuth(s => s.usuario?.linea?.documentId);
  const [dia, setDia] = useState(hoyVenezuela);
  const [general, setGeneral] = useState(false);
  const [ruta, setRuta] = useState<string | null>(null);
  const periodo = { dia: general ? undefined : dia };
  const resumen = useQuery({
    queryKey: ['resumen-turnos-empresa', linea, periodo], queryFn: () => getResumenTurnos(periodo), staleTime: 30_000,
  });
  const detalle = useQuery({
    queryKey: ['metricas-ruta-turnos', linea, ruta, periodo],
    queryFn: () => getMetricasRutaTurnos(ruta!, periodo), enabled: Boolean(ruta), staleTime: 60_000,
  });
  const t = resumen.data?.totales;
  const rutas = resumen.data?.rutas ?? [];
  const nombreRuta = rutas.find(r => r.rutaId === ruta)?.ruta;
  const seleccionarDia = (valor: string) => { setGeneral(false); setDia(valor || hoyVenezuela()); setRuta(null); };

  return <main className={css.pagina}>
    <header className={css.cabecera}>
      <h1>Turnos de la línea</h1>
      <div className={css.filtros}>
        <div role="group" aria-label="Período de turnos">
          <button className={general ? ui.btnSecondary : ui.btnPrimary} type="button" aria-pressed={!general} onClick={() => seleccionarDia(dia)}>Por día</button>
          <button className={general ? ui.btnPrimary : ui.btnSecondary} type="button" aria-pressed={general} onClick={() => { setGeneral(true); setRuta(null); }}>Historial general</button>
        </div>
        {!general && <label className={css.fecha}>Día
          <input className={ui.fieldInput} type="date" max={hoyVenezuela()} value={dia} onChange={e => seleccionarDia(e.target.value)} />
        </label>}
        <button type="button" className={ui.btnGhost} disabled={resumen.isFetching || detalle.isFetching}
          onClick={() => { void resumen.refetch(); if (ruta) void detalle.refetch(); }}>Actualizar resumen</button>
      </div>
    </header>
    {resumen.isPending && <p role="status">Cargando turnos…</p>}
    {resumen.isError && <p role="alert">No pudimos consultar los turnos.</p>}
    {t && <dl className={css.tarjetas} aria-label="Resumen de operación">
      <div><dt>Turnos</dt><dd>{numero(t.turnos)}</dd><small>{numero(t.activos)} en curso</small></div>
      <div><dt>Abordajes</dt><dd>{numero(t.pasajeros)}</dd></div>
      <div><dt>Cobrado a bordo</dt><dd>{bolivares(t.cobradoBs)}</dd></div>
      <div><dt>Recorrido</dt><dd>{numero(t.km)} km</dd><small>{numero(t.vueltas)} vueltas reportadas</small></div>
      <div><dt>Tiempo en operación</dt><dd>{duracionEnSegundos(t.minutos * 60)}</dd></div>
    </dl>}
    <section className={css.panel} aria-label="Resumen por ruta">
      <div className={css.encabezado}><h2>Resumen por ruta</h2>
        {ruta && <button className={ui.btnGhost} type="button" onClick={() => setRuta(null)}>Ver todas las rutas</button>}
      </div>
      {rutas.length ? <ul className={css.rutas}>
        {rutas.map(r => <li key={r.rutaId ?? r.ruta ?? 'sin-ruta'}>
          <div><strong>{r.ruta || 'Sin ruta registrada'}</strong><small>{numero(r.turnos)} {r.turnos === 1 ? 'turno' : 'turnos'} · {numero(r.vueltas)} vueltas</small></div>
          <span>{numero(r.pasajeros)} {r.pasajeros === 1 ? 'abordaje' : 'abordajes'}</span>
          {r.rutaId && <button className={ui.btnSecondary} type="button" aria-pressed={ruta === r.rutaId}
            aria-label={'Ver detalle de ' + (r.ruta || 'la ruta')} onClick={() => setRuta(r.rutaId)}>Ver detalle</button>}
        </li>)}
      </ul> : !resumen.isPending && <p>No hay turnos para este período.</p>}
    </section>
    {ruta && <section className={css.panel} aria-label="Detalle de la ruta">
      <h2>{nombreRuta || 'Detalle de la ruta'}</h2>
      {detalle.isPending && <p role="status">Cargando métricas de la ruta…</p>}
      {detalle.isError && <p role="alert">No pudimos consultar las métricas de esta ruta.</p>}
      {detalle.data && <>
        <p className={css.vueltas}>{detalle.data.promedioSegundos != null && detalle.data.vueltasMedidas
          ? 'Tiempo medio por vuelta · ' + duracionEnSegundos(detalle.data.promedioSegundos) + ' (' + numero(detalle.data.vueltasMedidas) + ' medidas por GPS)'
          : 'Aún no hay vueltas completas medidas por GPS.'}</p>
        <MapaTurno metricas={detalle.data} />
      </>}
    </section>}
    <TurnosUnidad key={(general ? 'general' : dia) + '/' + (ruta || '')} filtro={{ ...periodo, rutaId: ruta || undefined }} />
  </main>;
}
