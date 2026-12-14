import { useState } from 'react';
import { SkeletonFilas } from '../../../components/ui/Skeleton';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { IconoNav } from '../../../app/iconos';
import { StatusChip } from '../../../components/ui/StatusChip';
import { aplicarPlanBase, getAlertas, getPlan } from '../../../lib/api/endpoints';
import type { ServicioPlan } from '../../../lib/api/types';
import { EditorServicioPlan, RegistroServicioPlan } from './EditorServicioPlan';
import { fechaCortaVe, km, mensajeError } from './comun';
import ui from '../../../components/ui/ui.module.css';
import css from './PlanUnidad.module.css';

type Dialogo = { tipo: 'editar'; servicio: ServicioPlan | null } | { tipo: 'registrar'; servicio: ServicioPlan };
type Aviso = { texto: string; conOrden?: boolean };
const estados = { bad: 'Vencido', warn: 'Por vencer', ok: 'Al día' } as const;

function sinReferencia(s: ServicioPlan) {
  return s.faltanKm == null && s.faltanDias == null;
}

function requiereAtencion(s: ServicioPlan) {
  return s.activo && (s.tono !== 'ok' || sinReferencia(s));
}

function frecuencia(s: ServicioPlan) {
  return [
    s.controlPor !== 'fecha' && s.intervaloKm ? `${km(s.intervaloKm)} km` : '',
    s.controlPor !== 'kilometraje' && s.intervaloDias ? `${s.intervaloDias} ${s.intervaloDias === 1 ? 'día' : 'días'}` : '',
  ].filter(Boolean).join(' o ') || 'Por definir';
}

/** El límite de calendario es fijo. La estimación por GPS puede adelantarse a él. */
function ProximaRevision({ servicio: s, odometro }: { servicio: ServicioPlan; odometro: number }) {
  if (!s.activo) return <span aria-label="Seguimiento en pausa">—</span>;
  const limiteKm = s.faltanKm != null ? odometro + s.faltanKm : null;
  let fechaLimite = '';
  if (s.controlPor !== 'kilometraje' && s.ultimaFecha && s.intervaloDias) {
    const fecha = new Date(s.ultimaFecha.slice(0, 10) + 'T00:00:00Z');
    fecha.setUTCDate(fecha.getUTCDate() + s.intervaloDias);
    if (Number.isFinite(fecha.getTime())) fechaLimite = fechaCortaVe(fecha.toISOString());
  }
  const limites = [limiteKm != null ? `${km(limiteKm)} km` : '', fechaLimite].filter(Boolean);
  return (
    <>
      <strong>{limites.join(' o ') || 'Pendiente de referencia'}</strong>
      {s.faltanKm != null && <small>{s.faltanKm < 0 ? `${km(-s.faltanKm)} km de atraso` : s.faltanKm === 0 ? 'Kilometraje alcanzado' : `Faltan ${km(s.faltanKm)} km`}</small>}
      {s.controlPor === 'kilometraje' && s.faltanKm != null && s.faltanKm > 0 && s.fechaEstimada && <small>Fecha estimada por GPS · {fechaCortaVe(s.fechaEstimada)}</small>}
      {s.controlPor !== 'kilometraje' && !fechaLimite && <small>Falta la fecha del último servicio.</small>}
    </>
  );
}

export function PlanCard({ unidadId, esEmpresa }: { unidadId: string; esEmpresa: boolean }) {
  const queryClient = useQueryClient();
  const consulta = useQuery({ queryKey: ['plan', unidadId], queryFn: () => getPlan(unidadId) });
  const alertas = useQuery({ queryKey: ['alertas', unidadId], queryFn: () => getAlertas(unidadId) });
  const [soloPendientes, setSoloPendientes] = useState(false);
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const base = useMutation({
    mutationFn: () => aplicarPlanBase(unidadId),
    onSuccess: async () => {
      await Promise.all([
        ...['plan', 'alertas', 'unidad'].map(k => queryClient.invalidateQueries({ queryKey: [k, unidadId] })),
        queryClient.invalidateQueries({ queryKey: ['tablero-mant'] }),
      ]);
      setAviso({ texto: 'Plan base aplicado.' });
    },
  });

  const plan = consulta.data;
  const servicios = plan?.servicios ?? [];
  const pendientes = servicios.filter(requiereAtencion);
  const visibles = soloPendientes ? pendientes : servicios;
  const puedeAplicarBase = plan && !servicios.some(s => s.clave !== 'aceite');
  const nombres = new Set(servicios.map(s => s.nombre));
  const otrasAlertas = (alertas.data ?? []).filter(a =>
    a.tono !== 'ok' && !nombres.has(a.titulo) && a.titulo !== 'Cambio de aceite vencido' && a.titulo !== 'Cambio de aceite y filtros'
  );

  function cerrar(guardado: boolean) {
    if (guardado && dialogo) {
      if (dialogo.tipo === 'registrar') {
        setAviso({ texto: `Se registró el servicio «${dialogo.servicio.nombre}».`, conOrden: true });
      } else {
        setAviso({ texto: 'Plan actualizado.' });
        if (!dialogo.servicio) setSoloPendientes(false);
      }
    }
    setDialogo(null);
  }

  return (
    <section className={css.plan} aria-labelledby="titulo-plan-unidad">
      <header className={css.cabecera}>
        <span className={css.icono}><IconoNav id="reportes" size={23} /></span>
        <div>
          <h2 id="titulo-plan-unidad">Plan de mantenimiento</h2>
          {plan && <p>Odómetro de la unidad <strong>{km(plan.kilometraje)} km</strong></p>}
        </div>
        {esEmpresa && plan && <button type="button" className={ui.btnSecondary} disabled={base.isPending}
          onClick={() => setDialogo({ tipo: 'editar', servicio: null })}>Agregar servicio</button>}
      </header>

      {aviso && <p className={css.aviso} role="status">{aviso.texto} {aviso.conOrden && <a href="#ordenes-unidad">Ver órdenes de trabajo</a>}</p>}
      {consulta.isError && <div className={css.problema} role="alert">
        {plan ? 'No se pudo actualizar el plan. Se muestra la última consulta.' : 'No se pudo cargar el plan de esta unidad.'}
        <button type="button" onClick={() => void consulta.refetch()}>Reintentar</button>
      </div>}
      {consulta.isLoading && <SkeletonFilas mensaje="Cargando servicios de la unidad" columnas={3} />}

      {plan && <>
        {servicios.length > 0 && <>
          <div className={css.filtros} role="group" aria-label="Filtrar servicios">
            <button type="button" aria-pressed={!soloPendientes} onClick={() => setSoloPendientes(false)}>Todos <b>{servicios.length}</b></button>
            <button type="button" aria-pressed={soloPendientes} onClick={() => setSoloPendientes(true)}>Por atender <b>{pendientes.length}</b></button>
          </div>
          {visibles.length > 0 ? <table className={css.tabla} aria-label="Servicios del plan">
            <thead><tr><th scope="col">Servicio</th><th scope="col">Próxima revisión</th><th scope="col">Frecuencia</th>{esEmpresa && <th scope="col">Acciones</th>}</tr></thead>
            <tbody>{visibles.map(s => {
              const sinDatos = sinReferencia(s);
              const ultimo = [s.ultimoKm != null ? `${km(s.ultimoKm)} km` : '', s.ultimaFecha ? fechaCortaVe(s.ultimaFecha) : ''].filter(Boolean).join(' · ');
              return (
                <tr key={s.clave}>
                  <th scope="row" className={css.servicio}>
                    <span>{s.nombre}</span>
                    <StatusChip tono={!s.activo || sinDatos ? 'neutral' : s.tono} size="sm">
                      {!s.activo ? 'En pausa' : sinDatos ? 'Sin referencia' : estados[s.tono]}
                    </StatusChip>
                  </th>
                  <td data-label="Próxima revisión" className={css.revision}><ProximaRevision servicio={s} odometro={plan.kilometraje} /></td>
                  <td data-label="Frecuencia" className={css.frecuencia}>
                    {frecuencia(s)}
                    {ultimo && <details><summary>Ver referencia</summary><small>{ultimo}</small></details>}
                  </td>
                  {esEmpresa && <td className={css.acciones}><div>
                    {s.activo && <button type="button" className={css.registrar} aria-label={`Registrar ${s.nombre}`} onClick={() => setDialogo({ tipo: 'registrar', servicio: s })}>Registrar</button>}
                    <button type="button" aria-label={`Editar ${s.nombre}`} onClick={() => setDialogo({ tipo: 'editar', servicio: s })}>Editar</button>
                  </div></td>}
                </tr>
              );
            })}</tbody>
          </table> : <p className={css.mensaje} role="status">Ningún servicio requiere atención ahora.</p>}
        </>}

        {puedeAplicarBase && <div className={css.inicial}>
          <div><h3>{servicios.length ? 'Completar con el plan base' : 'Crea el plan de esta unidad'}</h3>
            <p>{esEmpresa
              ? 'El plan base programa revisiones de filtros, frenos, correas y otros servicios desde hoy y el kilometraje actual. Puedes ajustar cada intervalo.'
              : 'El administrador de la línea puede configurar los servicios y su frecuencia.'}</p></div>
          {esEmpresa && <button type="button" className={ui.btnPrimary} disabled={base.isPending} onClick={() => base.mutate()}>
            {base.isPending ? 'Aplicando…' : 'Aplicar plan base'}
          </button>}
        </div>}
        {base.isError && <p className={css.problema} role="alert">{mensajeError(base.error)}</p>}

        {alertas.isError ? <div className={css.problema} role="alert">No se pudieron consultar los avisos de documentos y cauchos.
          <button type="button" onClick={() => void alertas.refetch()}>Reintentar</button></div>
          : alertas.data && (otrasAlertas.length > 0 ? <details className={css.alertas}>
            <summary>Documentos y cauchos <span>{otrasAlertas.length} {otrasAlertas.length === 1 ? 'aviso' : 'avisos'}</span></summary>
            <ul>{otrasAlertas.map((a, i) => <li key={i} data-tono={a.tono}><strong>{a.titulo}</strong><small>{a.nota}</small></li>)}</ul>
          </details> : <p className={css.sinAlertas}>Documentos y cauchos <span>Sin avisos</span></p>)}

        {esEmpresa && dialogo?.tipo === 'editar' && <EditorServicioPlan unidadId={unidadId} kilometraje={plan.kilometraje} servicio={dialogo.servicio} onCerrar={cerrar} />}
        {esEmpresa && dialogo?.tipo === 'registrar' && <RegistroServicioPlan unidadId={unidadId} kilometraje={plan.kilometraje} servicio={dialogo.servicio} onCerrar={cerrar} />}
      </>}
    </section>
  );
}
