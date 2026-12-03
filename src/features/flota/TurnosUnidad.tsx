import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getTurnosUnidad, getRegistroTurno } from '../../lib/api/endpoints';
import { fechaConAnio, hora } from '../../lib/time';
import { bolivares } from '../../lib/urbano';
import { MapaRecorrido } from '../urbano/MapaRecorrido';
import { StatusChip } from '../../components/ui/StatusChip';
import ui from '../../components/ui/ui.module.css';
import css from './TurnosUnidad.module.css';

const fechaHora = (valor: string | null) => valor ? fechaConAnio(valor) + ' · ' + hora(valor) : '—';
const modalidades: Record<string, string> = { urbano: 'Urbano', extraurbano: 'Extraurbano', nacional: 'Nacional', tours: 'Tour', jornada: 'Solo rastreo' };

function DetalleTurno({ id }: { id: string }) {
  const { data, isError, refetch } = useQuery({ queryKey: ['registro-turno', id], queryFn: () => getRegistroTurno(id) });
  if (!data) return isError ? <p role="alert">No se pudo cargar el registro. <button className={ui.btnGhost} onClick={() => refetch()}>Reintentar</button></p> : <p role="status">Cargando registro…</p>;
  const { recorrido, pasajeros, turno } = data;
  const puntos = recorrido.puntos.map(p => [p.lat, p.lng] as [number, number]);
  const extremos = puntos.length ? [recorrido.puntos[0], ...(puntos.length > 1 ? [recorrido.puntos.at(-1)!] : [])].map((p, i) => ({ lat: p.lat, lng: p.lng, nombre: (i ? 'Última' : 'Primera') + ' posición' })) : [];
  return <section className={css.detalle} aria-label="Registro del turno">
    <div>
      <h3>Recorrido GPS</h3>
      {puntos.length ? <>
        <MapaRecorrido puntos={puntos} paradas={extremos} vistaPrevia alto={240}/>
        <p>{recorrido.total} {recorrido.total === 1 ? 'posición registrada' : 'posiciones registradas'} · {turno.km.toLocaleString('es-VE')} km reportados</p>
      </> : <p>Todavía no hay posiciones GPS registradas para este turno.</p>}
    </div>
    <div>
      <h3>Abordajes ({pasajeros.length})</h3>
      {turno.cierre?.cobradoBs != null && <p>Total cobrado a bordo · <strong>{bolivares(turno.cierre.cobradoBs)}</strong></p>}
      {pasajeros.length ? <ul className={css.manifiesto}>
        {pasajeros.map((p, i) => <li key={i}>
          <span><strong>{p.nombre || 'Pasajero sin nombre'}</strong><small>{p.tipo === 'validacion' ? 'Boleto confirmado' + (p.boleto ? ' · ' + p.boleto : '') : 'Pago ' + (p.medio === 'nfc' ? 'con NFC' : 'por QR')}</small></span>
          <span>{p.montoBs != null && <strong>{bolivares(p.montoBs)}</strong>}<small>{p.hora && hora(p.hora)}</small></span>
        </li>)}
      </ul> : <p>Sin abordajes registrados.</p>}
    </div>
  </section>;
}

export function TurnosUnidad({ unidadId, soloResumen = false }: { unidadId: string; soloResumen?: boolean }) {
  const [pagina, setPagina] = useState(1);
  const [abierto, setAbierto] = useState<string | null>(null);
  const { data, isError, refetch } = useQuery({ refetchInterval: 30_000, queryKey: ['turnos-unidad', unidadId, pagina, soloResumen], queryFn: () => getTurnosUnidad(unidadId, pagina) });
  const Fila = soloResumen ? 'div' : 'button';
  function cambiarPagina(n: number) { setAbierto(null); setPagina(n); }
  return <section className={css.panel} aria-label="Turnos de la unidad">
    <h2>Turnos de la unidad</h2>
    {!data && (isError ? <p role="alert">No se pudieron cargar los turnos. <button className={ui.btnGhost} onClick={() => refetch()}>Reintentar</button></p> : <p role="status">Cargando turnos…</p>)}
    {data?.length === 0 && <p>{pagina === 1 ? 'Esta unidad aún no tiene turnos registrados.' : 'Llegaste al final del historial.'}</p>}
    {data?.map(t => <article key={t.documentId} className={css.turno}>
      <Fila className={css.fila} {...(!soloResumen && { type: 'button' as const, 'aria-expanded': abierto === t.documentId, onClick: () => setAbierto(abierto === t.documentId ? null : t.documentId) })}>
        <span><strong>{t.ruta || modalidades[t.tipoViaje] || 'Turno'}</strong><small>{t.conductor || 'Conductor sin nombre'}{t.ruta && modalidades[t.tipoViaje] ? ' · ' + modalidades[t.tipoViaje] : ''}</small></span>
        <span><strong>{fechaHora(t.abiertoEn)}</strong><small>{t.cerradoEn ? 'Cierre · ' + fechaHora(t.cerradoEn) : 'Turno en curso'}</small></span>
        <StatusChip tono={t.estado === 'abierto' ? 'ok' : 'neutral'} size="sm">{t.estado === 'abierto' ? 'Abierto' : 'Cerrado'}</StatusChip>
        {!soloResumen && <span aria-hidden="true">{abierto === t.documentId ? '−' : '+'}</span>}
      </Fila>
      {abierto === t.documentId && <DetalleTurno id={t.documentId}/>}
    </article>)}
    {(pagina > 1 || data?.length === 60) && <nav className={css.paginas} aria-label="Páginas del historial">
      <button className={ui.btnSecondary} disabled={pagina === 1} onClick={() => cambiarPagina(pagina - 1)}>Anterior</button>
      <span>Página {pagina}</span><button className={ui.btnSecondary} disabled={data?.length !== 60} onClick={() => cambiarPagina(pagina + 1)}>Siguiente</button>
    </nav>}
  </section>;
}
