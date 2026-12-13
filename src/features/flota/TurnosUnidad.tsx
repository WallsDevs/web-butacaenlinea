import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getTurnosEmpresa, getRegistroTurno, type FiltroTurnos } from '../../lib/api/endpoints';
import { duracionEnSegundos, hora, horaLimiteVenezuela } from '../../lib/time';
import { bolivares } from '../../lib/urbano';
import { MapaTurno } from './MapaTurno';
import { useAuth } from '../../stores/auth';
import { StatusChip } from '../../components/ui/StatusChip';
import ui from '../../components/ui/ui.module.css';
import css from './TurnosUnidad.module.css';

const fechaHora = (valor: string | null) => valor ? horaLimiteVenezuela(valor) : '—';
const modalidades: Record<string, string> = { urbano: 'Urbano', extraurbano: 'Extraurbano', nacional: 'Nacional', tours: 'Tour', jornada: 'Solo rastreo' };

function DetalleTurno({ id }: { id: string }) {
  const usuarioId = useAuth(s => s.usuario?.id);
  const { data, isError, refetch } = useQuery({ queryKey: ['registro-turno', usuarioId, id], queryFn: () => getRegistroTurno(id) });
  if (!data) return isError ? <p role="alert">No se pudo cargar el registro. <button className={ui.btnGhost} onClick={() => refetch()}>Reintentar</button></p> : <p role="status">Cargando registro…</p>;
  const { recorrido, pasajeros, turno, resumen, metricas } = data;
  return <section className={css.detalle} aria-label="Registro del turno">
    <div>
      <MapaTurno puntos={recorrido.puntos} metricas={metricas} />
      <p>{turno.km.toLocaleString('es-VE')} km · {turno.vueltas ?? 0} vueltas reportadas</p>
      {!!metricas?.vueltas.length && <>
        <h3>Vueltas medidas por GPS</h3>
        <ul className={css.zonas}>
          {metricas.vueltas.map(v => <li key={v.inicio}><span>{fechaHora(v.inicio)} a {fechaHora(v.fin)}</span><strong>{duracionEnSegundos(v.segundos)}</strong></li>)}
        </ul>
      </>}
    </div>
    <div>
      <h3>Abordajes ({pasajeros.length})</h3>
      {(resumen || turno.cierre) && <p>Total cobrado a bordo · <strong>{bolivares(resumen?.cobradoBs ?? turno.cierre?.cobradoBs ?? 0)}</strong></p>}
      {pasajeros.length ? <ul className={css.manifiesto}>
        {pasajeros.map((p, i) => <li key={i}>
          <span><strong>{p.nombre || 'Pasajero sin nombre'}</strong><small>{p.tipo === 'validacion' ? 'Boleto confirmado' + (p.boleto ? ' · ' + p.boleto : '') : 'Pago ' + (p.medio === 'nfc' ? 'con NFC' : 'por QR')}</small></span>
          <span>{p.montoBs != null && <strong>{bolivares(p.montoBs)}</strong>}<small>{p.hora && hora(p.hora)}</small></span>
        </li>)}
      </ul> : <p>Sin abordajes registrados.</p>}
    </div>
  </section>;
}

export function TurnosUnidad({ unidadId, soloResumen = false, filtro }: { unidadId?: string; soloResumen?: boolean; filtro?: FiltroTurnos }) {
  const usuarioId = useAuth(s => s.usuario?.id);
  const [pagina, setPagina] = useState(1);
  const [abierto, setAbierto] = useState<string | null>(null);
  const criterios = { ...filtro, unidadId };
  const { data, isError, refetch } = useQuery({ refetchInterval: 30_000, queryKey: ['turnos-unidad', usuarioId, criterios, pagina, soloResumen], queryFn: () => getTurnosEmpresa(criterios, pagina) });
  const Fila = soloResumen ? 'div' : 'button';
  function cambiarPagina(n: number) { setAbierto(null); setPagina(n); }
  const titulo = unidadId ? 'Turnos de la unidad' : 'Historial de turnos';
  return <section className={css.panel} aria-label={titulo}>
    <h2>{titulo}</h2>
    {!data && (isError ? <p role="alert">No se pudieron cargar los turnos. <button className={ui.btnGhost} onClick={() => refetch()}>Reintentar</button></p> : <p role="status">Cargando turnos…</p>)}
    {data?.length === 0 && <p>{pagina === 1 ? 'No hay turnos registrados en esta consulta.' : 'Llegaste al final del historial.'}</p>}
    {data?.map(t => <article key={t.documentId} className={css.turno}>
      <Fila className={css.fila} {...(!soloResumen && { type: 'button' as const, 'aria-expanded': abierto === t.documentId, onClick: () => setAbierto(abierto === t.documentId ? null : t.documentId) })}>
        <span><strong>{t.ruta || modalidades[t.tipoViaje] || 'Turno'}</strong><small>{[t.conductor || 'Conductor sin nombre', !unidadId && t.unidad && 'Unidad ' + t.unidad].filter(Boolean).join(' · ')}</small></span>
        <span><strong>{fechaHora(t.abiertoEn)}</strong><small>{t.cerradoEn ? 'Cierre · ' + fechaHora(t.cerradoEn) : t.venceEn ? 'Hasta ' + fechaHora(t.venceEn) : 'Turno en curso'}</small></span>
        <StatusChip tono={t.estado === 'abierto' ? 'ok' : 'neutral'} size="sm">{t.estado === 'abierto' ? 'Abierto' : t.cierre?.motivo === 'vencimiento' ? 'Vencido' : 'Cerrado'}</StatusChip>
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
