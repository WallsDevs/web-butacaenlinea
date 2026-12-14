import { Fragment, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getTurnosEmpresa, getRegistroTurno, type FiltroTurnos } from '../../lib/api/endpoints';
import { duracionEnSegundos, hora, horaLimiteVenezuela } from '../../lib/time';
import { bolivares } from '../../lib/urbano';
import { MapaTurno } from './MapaTurno';
import { useAuth } from '../../stores/auth';
import { IconoNav } from '../../app/iconos';
import { SkeletonFilas } from '../../components/ui/Skeleton';
import { StatusChip } from '../../components/ui/StatusChip';
import ui from '../../components/ui/ui.module.css';
import lista from '../empresa/GestionLinea.module.css';
import css from './TurnosUnidad.module.css';

const fechaHora = (valor: string | null) => valor ? horaLimiteVenezuela(valor) : '—';
const modalidades: Record<string, string> = { urbano: 'Urbano', extraurbano: 'Extraurbano', nacional: 'Nacional', tours: 'Tour', jornada: 'Solo rastreo' };

function DetalleTurno({ id }: { id: string }) {
  const usuarioId = useAuth(s => s.usuario?.id);
  const { data, isError, refetch } = useQuery({ queryKey: ['registro-turno', usuarioId, id], queryFn: () => getRegistroTurno(id) });
  if (!data) return isError
    ? <p className={lista.estado} role="alert">No se pudo cargar el registro. <button type="button" onClick={() => refetch()}>Reintentar</button></p>
    : <SkeletonFilas mensaje="Cargando registro del turno" columnas={2} />;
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

export function TurnosUnidad({ unidadId, soloResumen = false, filtro, acciones }: {
  unidadId?: string;
  soloResumen?: boolean;
  filtro?: FiltroTurnos;
  acciones?: ReactNode;
}) {
  const usuarioId = useAuth(s => s.usuario?.id);
  const [pagina, setPagina] = useState(1);
  const [abierto, setAbierto] = useState<string | null>(null);
  const criterios = { ...filtro, unidadId };
  const { data, isError, isFetching, refetch } = useQuery({
    refetchInterval: 30_000, staleTime: 15_000,
    queryKey: ['turnos-unidad', usuarioId, criterios, pagina, soloResumen],
    queryFn: () => getTurnosEmpresa(criterios, pagina),
  });
  function cambiarPagina(n: number) { setAbierto(null); setPagina(n); }
  const titulo = unidadId ? 'Turnos de la unidad' : 'Historial de turnos';
  return <section className={`${lista.directorio}${unidadId ? ' ' + css.unidad : ''}`} aria-label={titulo}>
    <header className={lista.cabecera}>
      <div className={lista.grupoTitulo}><IconoNav id="reportes" size={20} /><h2>{titulo}</h2></div>
      {acciones}
    </header>
    {isError && <p className={lista.estado} role={data ? 'status' : 'alert'}>
      {data ? 'Se muestra el último historial disponible.' : 'No se pudieron cargar los turnos.'}
      <button type="button" disabled={isFetching} onClick={() => refetch()}>Reintentar</button>
    </p>}
    {!data && !isError && <SkeletonFilas mensaje="Cargando historial de turnos" columnas={4} />}
    {data?.length === 0 && <p className={lista.estado}>{pagina === 1 ? 'Sin turnos en este período.' : 'Llegaste al final del historial.'}</p>}
    {!!data?.length && <table className={css.tabla} aria-label={titulo}>
      <thead><tr>
        <th scope="col">Recorrido</th><th scope="col">Conductor</th><th scope="col">Horario</th><th scope="col">Estado</th>
        {!soloResumen && <th scope="col">Registro</th>}
      </tr></thead>
      <tbody>{data.map(t => {
        const ruta = t.ruta || modalidades[t.tipoViaje] || 'Turno';
        const nombre = t.conductor || 'Sin conductor registrado';
        const expandido = abierto === t.documentId;
        const vencido = t.cierre?.motivo === 'vencimiento';
        const estado = t.estado === 'abierto' ? 'En curso' : vencido ? 'Vencido' : 'Cerrado';
        const modo = t.ruta ? modalidades[t.tipoViaje] : null;
        const bus = !unidadId && t.unidad ? 'Unidad ' + t.unidad : null;
        return <Fragment key={t.documentId}>
          <tr className={expandido ? css.expandido : undefined}>
            <td><div className={css.identidad}>
              <span className={css.icono}><IconoNav id="flota" size={18} /></span>
              <div className={lista.persona}><strong>{ruta}</strong>{(modo || bus) && <small>{[modo, bus].filter(Boolean).join(' · ')}</small>}</div>
            </div></td>
            <td data-label="Conductor">{nombre}</td>
            <td data-label="Horario" className={css.horario}>
              <time dateTime={t.abiertoEn ?? undefined}>{fechaHora(t.abiertoEn)}</time>
              {(t.cerradoEn || t.venceEn) && <small>{t.cerradoEn ? 'Cierre · ' + fechaHora(t.cerradoEn) : 'Hasta ' + fechaHora(t.venceEn ?? null)}</small>}
            </td>
            <td data-label="Estado"><StatusChip tono={t.estado === 'abierto' ? 'ok' : vencido ? 'warn' : 'neutral'} size="sm">{estado}</StatusChip></td>
            {!soloResumen && <td><div className={lista.accionesFila}>
              <button className={ui.btnGhost} type="button" aria-expanded={expandido}
                aria-label={(expandido ? 'Ocultar turno de ' : 'Ver turno de ') + nombre + ' · ' + ruta + ' · ' + fechaHora(t.abiertoEn)}
                onClick={() => setAbierto(expandido ? null : t.documentId)}>
                {expandido ? 'Ocultar' : 'Ver turno'}
              </button>
            </div></td>}
          </tr>
          {expandido && <tr className={css.filaDetalle}><td colSpan={5}><DetalleTurno id={t.documentId} /></td></tr>}
        </Fragment>;
      })}</tbody>
    </table>}
    {(pagina > 1 || data?.length === 60) && <nav className={css.paginas} aria-label="Páginas del historial">
      <button type="button" className={ui.btnSecondary} disabled={pagina === 1} onClick={() => cambiarPagina(pagina - 1)}>Anterior</button>
      <span>Página {pagina}</span><button type="button" className={ui.btnSecondary} disabled={data?.length !== 60} onClick={() => cambiarPagina(pagina + 1)}>Siguiente</button>
    </nav>}
  </section>;
}
