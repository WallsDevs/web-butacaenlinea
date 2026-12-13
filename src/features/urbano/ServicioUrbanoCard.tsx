import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cerrarTurnoDeUnidad,
  getRutasUrbanas,
  getRepartoUnidad,
  guardarRepartoUnidad,
  getServicioUrbano,
  getUsuariosEmpresa,
  guardarServicioUrbano,
} from '../../lib/api/endpoints';
import { StatusChip } from '../../components/ui/StatusChip';
import { textoTarifa } from '../../lib/urbano';
import { ApiError } from '../../lib/api/client';
import ui from '../../components/ui/ui.module.css';
import styles from '../flota/flota.module.css';

/**
 * Tarjeta "Servicio urbano" de la ficha de unidad (empresa): las rutas urbanas
 * que la unidad puede hacer, el esquema de reparto (línea/propietario/conductor,
 * debe sumar 100). El pago nunca
 * pregunta de quién es el bus: esta configuración lo resuelve por adelantado.
 *
 * La agenda determina qué salida puede iniciar el conductor de la unidad.
 */
export function ServicioUrbanoCard({
  unidadId,
  conductor,
  conRutasUrbanas,
  repartoPorContrato = false,
}: {
  unidadId: string;
  conductor?: string;
  conRutasUrbanas: boolean;
  repartoPorContrato?: boolean;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<{
    rutasUrbanaIds: string[];
    lineaPct: string;
    propietarioPct: string;
    conductorPct: string;
    propietarioUsuarioId: string;
  } | null>(null);

  const { data: config } = useQuery({
    queryKey: ['servicio-urbano', unidadId],
    queryFn: () => getServicioUrbano(unidadId),
    enabled: conRutasUrbanas,
  });
  const { data: repartoUnidad } = useQuery({
    queryKey: ['reparto-abordo', unidadId], queryFn: () => getRepartoUnidad(unidadId), enabled: !conRutasUrbanas,
  });
  const reparto = conRutasUrbanas ? config : repartoUnidad;
  const { data: rutas } = useQuery({ queryKey: ['rutas-urbanas'], queryFn: getRutasUrbanas, enabled: conRutasUrbanas });
  const { data: usuarios } = useQuery({ queryKey: ['usuarios-empresa'], queryFn: getUsuariosEmpresa, enabled: !repartoPorContrato });

  useEffect(() => {
    if (reparto && !form) {
      setForm({
        rutasUrbanaIds: config?.rutasUrbanaIds ?? [],
        lineaPct: String(reparto.repartoUrbano.lineaPct),
        propietarioPct: String(reparto.repartoUrbano.propietarioPct),
        conductorPct: String(reparto.repartoUrbano.conductorPct),
        propietarioUsuarioId: reparto.propietarioUsuarioId ? String(reparto.propietarioUsuarioId) : '',
      });
    }
  }, [config, reparto, form]);

  const cerrarTurno = useMutation({
    mutationFn: () => cerrarTurnoDeUnidad(unidadId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['servicio-urbano', unidadId] }),
  });

  const guardar = useMutation({
    mutationFn: () => {
      const porcentajes = {
        repartoUrbano: {
          lineaPct: Number(form!.lineaPct) || 0,
          propietarioPct: Number(form!.propietarioPct) || 0,
          conductorPct: Number(form!.conductorPct) || 0,
        },
        propietarioUsuarioId: form!.propietarioUsuarioId ? Number(form!.propietarioUsuarioId) : null,
      };
      return conRutasUrbanas ? guardarServicioUrbano(unidadId, { ...(!repartoPorContrato && porcentajes), rutasUrbanaIds: form!.rutasUrbanaIds })
        : guardarRepartoUnidad(unidadId, porcentajes);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [conRutasUrbanas ? 'servicio-urbano' : 'reparto-abordo', unidadId] }),
  });

  if (!form) return null;

  const suma = (Number(form.lineaPct) || 0) + (Number(form.propietarioPct) || 0) + (Number(form.conductorPct) || 0);
  const sumaOk = Math.round(suma * 100) / 100 === 100;
  const necesitaProp = (Number(form.propietarioPct) || 0) > 0;
  const tieneRutas = (config?.rutasUrbanaIds?.length ?? 0) > 0;
  const alternarRuta = (documentId: string) =>
    setForm({
      ...form,
      rutasUrbanaIds: form.rutasUrbanaIds.includes(documentId)
        ? form.rutasUrbanaIds.filter((x) => x !== documentId)
        : [...form.rutasUrbanaIds, documentId],
    });

  const campoPct = (label: string, key: 'lineaPct' | 'propietarioPct' | 'conductorPct') => (
    <label className={ui.field}>
      <span className={ui.fieldLabel}>{label}</span>
      <input
        className={ui.fieldInput}
        type="number"
        min={0}
        max={100}
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      />
    </label>
  );

  return (
    <div className={styles.tarjeta} style={{ marginTop: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div className={styles.kicker}>{conRutasUrbanas ? 'Servicio urbano y extraurbano' : 'Servicio extraurbano'}</div>
          <div style={{ fontSize: 13, color: 'var(--text-soft)', marginTop: 4 }}>
            {conductor ? `Conductor asignado · ${conductor}` : 'Sin conductor asignado'}
          </div>
        </div>
        {conRutasUrbanas && <div style={{ marginLeft: 'auto' }}>
          {config?.turnoEnCurso ? (
            <StatusChip tono="ok">En turno</StatusChip>
          ) : tieneRutas ? (
            <StatusChip tono="neutral">Con rutas asignadas</StatusChip>
          ) : (
            <StatusChip tono="neutral">Sin ruta</StatusChip>
          )}
        </div>}
      </div>

      {conRutasUrbanas && config?.turnoEnCurso && (
        <div style={s2.turno}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
            <span style={s2.punto} />
            <strong style={{ fontSize: 15 }}>{config.turnoEnCurso.conductor}</strong>
            <span style={{ fontSize: 14, color: 'var(--text-soft)' }}>
              está de turno{config.turnoEnCurso.ruta ? ` · ${config.turnoEnCurso.ruta}` : ''}
            </span>
            <button
              className={ui.btnSecondary}
              style={{ marginLeft: 'auto', fontSize: 13 }}
              disabled={cerrarTurno.isPending}
              onClick={() => {
                if (confirm(`¿Cerrar el turno de ${config.turnoEnCurso!.conductor}? La unidad dejará de cobrar pasajes hasta el próximo turno.`))
                  cerrarTurno.mutate();
              }}
            >
              {cerrarTurno.isPending ? 'Cerrando…' : 'Cerrar turno'}
            </button>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 6 }}>
            Abierto {desde(config.turnoEnCurso.abiertoEn)}.
          </div>
        </div>
      )}

      {conRutasUrbanas && config?.desincronizada && (
        <div style={s2.trabado}>
          <strong>La unidad figura en servicio sin un turno abierto.</strong> Libérala para que el conductor pueda iniciar su próxima salida programada.
          <div style={{ marginTop: 10 }}>
            <button
              className={ui.btnPrimary}
              style={{ fontSize: 13 }}
              disabled={cerrarTurno.isPending}
              onClick={() => cerrarTurno.mutate()}
            >
              {cerrarTurno.isPending ? 'Destrabando…' : 'Destrabar la unidad'}
            </button>
          </div>
        </div>
      )}

      {conRutasUrbanas && <div style={{ marginTop: 16 }}>
        <span className={ui.fieldLabel}>Rutas urbanas asignadas a la unidad</span>
        <div style={{ fontSize: 13, color: 'var(--text-soft)', margin: '4px 0 10px' }}>
          Guarda las rutas de esta unidad y programa su salida en <Link to="/despacho">Despacho</Link>.
          El conductor abre el turno de esa salida y cobra la tarifa de su ruta.
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {(rutas ?? []).length === 0 && (
            <div style={{ fontSize: 13, color: 'var(--text-faint)' }}>
              Esta empresa todavía no tiene rutas urbanas. <Link to="/empresa/rutas">Ir al catálogo de rutas</Link>.
            </div>
          )}
          {(rutas ?? []).map((r) => {
            const marcada = form.rutasUrbanaIds.includes(r.documentId);
            return (
              <label
                key={r.documentId}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '10px 12px',
                  border: `1px solid ${marcada ? 'var(--blue-200)' : 'var(--border)'}`,
                  background: marcada ? 'var(--tint-50)' : 'var(--surface)',
                  borderRadius: 12,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={marcada}
                  disabled={guardar.isPending || (marcada && config?.turnoEnCurso?.rutaId === r.documentId)}
                  onChange={() => alternarRuta(r.documentId)}
                />
                <span style={{ fontWeight: 600 }}>{r.nombre}</span>
                <span style={{ fontSize: 13, color: 'var(--text-soft)' }}>
                  {textoTarifa(r)}{config?.turnoEnCurso?.rutaId === r.documentId && ' · En turno'}
                </span>
              </label>
            );
          })}
        </div>
      </div>}

      {!repartoPorContrato && <><p style={{ marginTop: 16 }}>Cada pago a bordo abona estos porcentajes al saldo de sus titulares después de descontar la comisión de Butaca.</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 100px), 1fr))', maxWidth: 375, gap: 12, marginTop: 12, alignItems: 'end' }}>
        {campoPct('% Línea', 'lineaPct')}
        {campoPct('% Propietario', 'propietarioPct')}
        {campoPct('% Conductor', 'conductorPct')}
      </div>

      {necesitaProp && (
        <div style={{ marginTop: 12, maxWidth: 380 }}>
          <label className={ui.field}>
            <span className={ui.fieldLabel}>Propietario del bus (recibe su parte del cobro en su saldo)</span>
            <select
              className={ui.fieldInput}
              value={form.propietarioUsuarioId}
              onChange={(e) => setForm({ ...form, propietarioUsuarioId: e.target.value })}
            >
              <option value="">Escoger usuario…</option>
              {(usuarios ?? []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nombreCorto ?? u.username} ({u.rolNombre ?? u.rol})
                </option>
              ))}
            </select>
          </label>
        </div>
      )}</>}

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 14, flexWrap: 'wrap' }}>
        {!repartoPorContrato && <span style={{ fontSize: 13, color: sumaOk ? 'var(--text-soft)' : 'var(--bad-text)', fontWeight: sumaOk ? 400 : 600 }}>
          El reparto (después de la comisión de la plataforma) suma {suma}% {sumaOk ? '' : '— debe sumar 100%'}
        </span>}
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 10 }}>
          <button
            className={ui.btnPrimary}
            style={{ fontSize: 14 }}
            disabled={(!repartoPorContrato && (!sumaOk || (necesitaProp && !form.propietarioUsuarioId))) || guardar.isPending}
            onClick={() => guardar.mutate()}
          >
            {guardar.isPending ? 'Guardando…' : repartoPorContrato ? 'Guardar rutas' : 'Guardar configuración'}
          </button>
        </div>
      </div>
      {guardar.isError && (
        <div role="alert" style={{ fontSize: 13, color: 'var(--bad-text)', marginTop: 8 }}>{guardar.error instanceof ApiError && guardar.error.code === 'unidad_con_turno_abierto'
          ? 'Cierra el turno de la unidad antes de retirar su ruta en servicio.' : 'No se pudo guardar la configuración de la unidad. Revisa el reparto e inténtalo otra vez.'}</div>
      )}


    </div>
  );
}

/** "hace 3 h 12 min" — cuánto lleva abierto el turno. */
function desde(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  return `hace ${h} h ${min % 60} min`;
}

const s2: Record<string, React.CSSProperties> = {
  turno: {
    marginTop: 16,
    background: 'var(--ok-bg)',
    border: '1px solid var(--ok-dot)',
    borderRadius: 14,
    padding: '13px 15px',
  },
  punto: {
    width: 9,
    height: 9,
    borderRadius: '50%',
    background: 'var(--ok-dot)',
    display: 'inline-block',
    flex: 'none',
  },
  trabado: {
    marginTop: 16,
    background: 'var(--warn-bg)',
    color: 'var(--warn-text)',
    border: '1px solid var(--warn-border, #FDE68A)',
    borderRadius: 14,
    padding: '13px 15px',
    fontSize: 13,
    lineHeight: 1.55,
  },
};
