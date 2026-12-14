import { Fragment, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { IconoNav } from '../../app/iconos';
import { EncabezadoPantalla } from '../../components/ui/EncabezadoPantalla';
import { PillTabs } from '../../components/ui/PillTabs';
import { Skeleton, SkeletonFilas } from '../../components/ui/Skeleton';
import { useAuth } from '../../stores/auth';
import { getMetricasRutaTurnos, getResumenTurnos, type FiltroTurnos } from '../../lib/api/endpoints';
import { bolivares } from '../../lib/urbano';
import { diaVenezuela, duracionEnSegundos } from '../../lib/time';
import { TurnosUnidad } from '../flota/TurnosUnidad';
import { CargaMapaTurno, MapaTurno, ZonasPagoTurno } from '../flota/MapaTurno';
import ui from '../../components/ui/ui.module.css';
import marco from '../flota/flota.module.css';
import lista from './GestionLinea.module.css';
import css from './EmpresaTurnos.module.css';

const DIA_MS = 86_400_000;
const numero = (n: number) => n.toLocaleString('es-VE');
const PERIODOS = [
  { id: '7', label: '7 días' },
  { id: '30', label: '30 días' },
  { id: 'dia', label: 'Por día' },
  { id: 'general', label: 'Historial general' },
] as const;
const VISTAS = [
  { id: 'historial', label: 'Historial' },
  { id: 'rutas', label: 'Por ruta' },
] as const;
type Periodo = typeof PERIODOS[number]['id'];
type Vista = typeof VISTAS[number]['id'];

export default function EmpresaTurnos() {
  const usuario = useAuth(s => s.usuario);
  const linea = usuario?.linea?.documentId;
  const cache = useQueryClient();
  const [dia, setDia] = useState(() => diaVenezuela());
  const [periodo, setPeriodo] = useState<Periodo>('7');
  const [vista, setVista] = useState<Vista>('historial');
  const [rutaDetalle, setRutaDetalle] = useState<string | null>(null);
  const [rutaHistorial, setRutaHistorial] = useState('');
  const ahora = Date.now();
  const hoy = diaVenezuela(ahora);
  const fechas: FiltroTurnos = periodo === 'dia' ? { dia } : periodo === 'general' ? {}
    : { desde: diaVenezuela(ahora - (Number(periodo) - 1) * DIA_MS), hasta: hoy };

  const resumen = useQuery({
    queryKey: ['resumen-turnos-empresa', linea, fechas], queryFn: () => getResumenTurnos(fechas), staleTime: 30_000,
  });
  const detalle = useQuery({
    queryKey: ['metricas-ruta-turnos', linea, rutaDetalle, fechas],
    queryFn: () => getMetricasRutaTurnos(rutaDetalle!, fechas),
    enabled: vista === 'rutas' && Boolean(rutaDetalle), staleTime: 60_000,
  });
  const t = resumen.data?.totales;
  const rutas = resumen.data?.rutas ?? [];
  const total = t && [
    { titulo: 'Turnos', valor: numero(t.turnos), icono: 'reportes', detalle: t.activos > 0 ? `${numero(t.activos)} en curso` : undefined },
    { titulo: 'Abordajes', valor: numero(t.pasajeros), icono: 'pasajeros' },
    { titulo: 'Cobrado a bordo', valor: bolivares(t.cobradoBs), icono: 'cobros' },
    { titulo: 'Recorrido GPS', valor: `${numero(t.km)} km`, icono: 'busetas', detalle: `${numero(t.vueltas)} ${t.vueltas === 1 ? 'vuelta' : 'vueltas'}` },
    { titulo: 'Tiempo en operación', valor: duracionEnSegundos(t.minutos * 60), icono: 'reportes' },
  ];
  const filtro = { ...fechas, rutaId: rutaHistorial || undefined };
  const actualizar = () => {
    void resumen.refetch();
    void cache.invalidateQueries({ queryKey: ['turnos-unidad', usuario?.id] });
    if (vista === 'rutas' && rutaDetalle) void detalle.refetch();
  };
  const cambiarPeriodo = (nuevo: Periodo) => {
    if (nuevo === periodo) return;
    setPeriodo(nuevo);
    setRutaDetalle(null);
    setRutaHistorial('');
  };

  return <main className={marco.contenido}>
    <EncabezadoPantalla titulo="Turnos de la línea" seccion="Operación"
      pestanas={{ items: [...VISTAS], value: vista, onChange: setVista }}
      acciones={<button type="button" className={ui.btnSecondary} disabled={resumen.isFetching} onClick={actualizar}>Actualizar</button>} />
    <div className={css.pagina}>
      <div className={css.filtros}>
        <div role="group" className={css.periodos} aria-labelledby="periodo-turnos">
          <span id="periodo-turnos">Período</span>
          <PillTabs items={[...PERIODOS]} value={periodo} onChange={cambiarPeriodo} />
        </div>
        {periodo === 'dia' && <label className={ui.field}><span>Día</span>
          <input className={ui.fieldInput} type="date" max={hoy} value={dia}
            onChange={e => {
              if (!e.target.value || e.target.value > hoy) return;
              setDia(e.target.value);
              setRutaDetalle(null);
              setRutaHistorial('');
            }} />
        </label>}
      </div>
      {resumen.isPending && <div className={css.tarjetas} role="status" aria-label="Cargando resumen de turnos" aria-busy="true">
        {Array.from({ length: 5 }, (_, i) => <div key={i} className={css.cifraCarga}>
          <Skeleton ancho="80%" /><Skeleton ancho="55%" alto={24} />
        </div>)}
      </div>}
      {resumen.isError && <p className={lista.aviso} role={t ? 'status' : 'alert'}>
        {t ? 'Se muestra el último resumen disponible.' : 'No pudimos consultar el resumen.'}
        <button type="button" disabled={resumen.isFetching} onClick={() => resumen.refetch()}>Reintentar</button>
      </p>}
      {total && <dl className={css.tarjetas} aria-label="Resumen de operación">
        {total.map(m => <div key={m.titulo}>
          <dt><IconoNav id={m.icono} size={17} />{m.titulo}</dt>
          <dd>{m.valor}{m.detalle && <small>{m.detalle}</small>}</dd>
        </div>)}
      </dl>}
      {vista === 'historial' ? <TurnosUnidad key={JSON.stringify(filtro)} filtro={filtro}
        acciones={rutas.some(r => r.rutaId) && <div className={css.filtroRuta}>
          <label htmlFor="ruta-historial-turnos">Ruta</label>
          <select id="ruta-historial-turnos" className={ui.fieldInput} value={rutaHistorial} onChange={e => setRutaHistorial(e.target.value)}>
            <option value="">Todas las rutas</option>
            {rutas.flatMap(r => r.rutaId ? <option key={r.rutaId} value={r.rutaId}>{r.ruta || 'Ruta sin nombre'}</option> : [])}
          </select>
        </div>} /> : <section className={lista.directorio} aria-labelledby="resumen-rutas-turnos">
        <header className={lista.cabecera}><div className={lista.grupoTitulo}>
          <IconoNav id="busetas" size={20} /><h2 id="resumen-rutas-turnos">Resumen por ruta</h2>
        </div></header>
        {resumen.isPending ? <SkeletonFilas mensaje="Cargando resumen por ruta" columnas={4} />
          : rutas.length ? <table className={css.rutas} aria-labelledby="resumen-rutas-turnos">
            <thead><tr><th scope="col">Ruta</th><th scope="col">Turnos</th><th scope="col">Abordajes</th><th scope="col">Vueltas</th><th scope="col">Detalle</th></tr></thead>
            <tbody>{rutas.map(r => {
              const activa = Boolean(r.rutaId && r.rutaId === rutaDetalle);
              const id = r.rutaId ?? r.ruta ?? 'sin-ruta';
              const nombre = r.ruta || 'Sin ruta registrada';
              return <Fragment key={id}>
                <tr className={activa ? css.activa : undefined}>
                  <td><strong>{nombre}</strong></td>
                  <td data-label="Turnos">{numero(r.turnos)}</td>
                  <td data-label="Abordajes">{numero(r.pasajeros)}</td>
                  <td data-label="Vueltas">{numero(r.vueltas)}</td>
                  <td><div className={lista.accionesFila}>{r.rutaId && <button className={ui.btnGhost} type="button" aria-expanded={activa}
                    aria-label={(activa ? 'Ocultar detalle de ' : 'Ver detalle de ') + nombre} onClick={() => setRutaDetalle(activa ? null : r.rutaId)}>
                    {activa ? 'Ocultar' : 'Ver detalle'}
                  </button>}</div></td>
                </tr>
                {activa && <tr className={css.filaDetalle}><td colSpan={5}>
                  <section className={css.detalleRuta} aria-label={`Detalle de ${nombre}`}>
                    {detalle.isPending ? <CargaMapaTurno mensaje="Cargando métricas de la ruta" />
                      : detalle.isError ? <p role="alert">No pudimos consultar las métricas. <button className={ui.btnGhost} type="button" onClick={() => detalle.refetch()}>Reintentar</button></p>
                      : detalle.data && <>
                        <MapaTurno metricas={detalle.data} titulo="Recorrido de la ruta" />
                        <div className={css.cabeceraDetalle}>
                          <p>{detalle.data.promedioSegundos != null && detalle.data.vueltasMedidas
                            ? 'Tiempo medio por vuelta · ' + duracionEnSegundos(detalle.data.promedioSegundos) + ' (' + numero(detalle.data.vueltasMedidas) + ' medidas por GPS)'
                            : 'Sin vueltas completas medidas por GPS.'}</p>
                          <button className={ui.btnSecondary} type="button" onClick={() => {
                            setRutaHistorial(r.rutaId ?? '');
                            setVista('historial');
                          }}>Ver turnos de esta ruta</button>
                        </div>
                        <ZonasPagoTurno lugares={detalle.data.lugaresPago} />
                      </>}
                  </section>
                </td></tr>}
              </Fragment>;
            })}</tbody>
          </table> : t && <p className={lista.estado}>No hay turnos para este período.</p>}
      </section>}
    </div>
  </main>;
}
