import { Link, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  actualizarEstadoUnidad,
  asignarChoferUnidad,
  getChoferes,
  getLineas,
  getSalidas,
  getUnidad,
} from '../../lib/api/endpoints';
import { EncabezadoPantalla } from '../../components/ui/EncabezadoPantalla';
import { IconoNav } from '../../app/iconos';
import { capacidadPiso } from '../../lib/asientos';
import { ApiError } from '../../lib/api/client';
import { fechaCorta, hora } from '../../lib/time';
import { useAuth } from '../../stores/auth';
import { TurnosUnidad } from './TurnosUnidad';
import { QrPagoUnidad } from './QrPagoUnidad';
import { ServicioUrbanoCard } from '../urbano/ServicioUrbanoCard';
import { RepartoUnidad } from '../organizacion/RepartoUnidad';
import { useModulos } from '../../lib/useModulos';
import { EtiquetasEquipajeCard } from './EtiquetasEquipajeCard';
import { StatusChip } from '../../components/ui/StatusChip';
import { KilometrajeCard } from './mant/KilometrajeCard';
import { PlanCard } from './mant/PlanCard';
import { CauchosCard } from './mant/CauchosCard';
import { OrdenesCard } from './mant/OrdenesCard';
import ui from '../../components/ui/ui.module.css';
import styles from './flota.module.css';
import css from './FichaUnidad.module.css';

const NOMBRE_DOC: Record<string, string> = {
  seguro_rcv: 'Seguro RCV',
  certificado_intt: 'Certificado INTT',
  revision_tecnica: 'Revisión técnica',
  permiso_ruta: 'Permiso de ruta',
};

const fechaVe = (isoDate?: string) => {
  if (!isoDate) return '—';
  const [a, m, d] = isoDate.split('-');
  return `${d}/${m}/${a}`;
};

export default function FichaUnidad() {
  const { unidadId } = useParams<{ unidadId: string }>();
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const usuario = useAuth((s) => s.usuario);
  // Cada bloque pide su módulo: sin él el backend respondería modulo_no_contratado
  const { tiene, contrato } = useModulos();
  const conMant = tiene('mantenimiento');
  const enMantenimiento = conMant && params.get('tab') === 'mantenimiento';
  const conFlota = tiene('flota');
  const conBol = tiene('boleteria');
  const conEq = tiene('equipaje');
  const conUrb = tiene('urbano');
  const esEmpresa = usuario?.role?.type === 'empresa';

  const { data: unidad, isLoading, refetch } = useQuery({ queryKey: ['unidad', unidadId], queryFn: () => getUnidad(unidadId!) });
  const { data: choferes } = useQuery({ queryKey: ['choferes'], queryFn: getChoferes, enabled: !enMantenimiento });
  // El modo de etiqueta lo fija la empresa; decide qué tarjeta de equipaje se ve
  const { data: lineas } = useQuery({ queryKey: ['lineas'], queryFn: getLineas, enabled: !enMantenimiento && conEq });
  const miLinea = lineas?.find((l) => l.documentId === usuario?.linea?.documentId);
  const asignarChofer = useMutation({
    mutationFn: (choferId: string | null) => asignarChoferUnidad(unidadId!, choferId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['unidad', unidadId] }),
        ...['unidades', 'empresa-salidas', 'buses-salida', 'buses-varias', 'historial-conductor']
          .map(clave => queryClient.invalidateQueries({ queryKey: [clave] })),
      ]);
    },
  });
  const { data: viajes } = useQuery({
    queryKey: ['viajes-unidad', unidadId],
    queryFn: () =>
      getSalidas({
        unidadId,
        estados: ['programada', 'abordando', 'en_ruta', 'finalizada', 'cancelada'],
        orden: 'fechaHoraSalida:desc',
      }),
    enabled: Boolean(unidadId) && conBol && !enMantenimiento,
  });

  const cambiarEstado = useMutation({
    mutationFn: (estado: string) => actualizarEstadoUnidad(unidadId!, estado),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['unidad', unidadId] }),
  });

  const volverAMantenimiento = enMantenimiento || (!conFlota && conMant);
  const volver = <Link className={css.volver} to={'/empresa/flota?tab=' + (volverAMantenimiento ? 'mantenimiento' : 'unidades')}>
    <IconoNav id="volver" size={18} /> {volverAMantenimiento ? 'Mantenimiento de flota' : 'Todas las unidades'}
  </Link>;

  if (!unidad) return (
    <div className={styles.contenido}>
      {volver}
      {isLoading ? <p role="status">Cargando unidad…</p> :
        <div className={css.error} role="alert"><p>No se pudo cargar la unidad.</p><button className={ui.btnSecondary} onClick={() => void refetch()}>Reintentar</button></div>}
    </div>
  );

  const pisos = unidad.configuracionAsientos?.pisos ?? [];
  const totalPuestos = pisos.reduce((total, piso) => total + capacidadPiso(piso), 0);
  const clases = pisos.map(piso => `${capacidadPiso(piso)} ${piso.nombre}`).join(' / ');
  const descripcion = [
    unidad.marcaModelo,
    unidad.placa && `Placa ${unidad.placa}`,
    !enMantenimiento && unidad.anio,
    !enMantenimiento && pisos.length > 0 && `${pisos.length === 2 ? 'Doble piso' : 'Piso sencillo'}, ${totalPuestos} puestos (${clases})`,
  ].filter(Boolean).join(' · ');
  const cabecera = <EncabezadoPantalla<'ficha' | 'mantenimiento'>
    titulo={`Unidad ${unidad.numero}`} seccion="Flota" descripcion={descripcion}
    pestanas={conMant ? {
      items: [{ id: 'ficha', label: 'Ficha de la unidad' }, { id: 'mantenimiento', label: 'Mantenimiento' }],
      value: enMantenimiento ? 'mantenimiento' : 'ficha',
      onChange: tab => setParams(previos => {
        const nuevos = new URLSearchParams(previos);
        if (tab === 'mantenimiento') nuevos.set('tab', tab);
        else nuevos.delete('tab');
        return nuevos;
      }),
    } : undefined}
  />;

  if (enMantenimiento) return (
    <div className={`${styles.contenido} ${css.ficha}`} key={unidad.documentId}>
      {volver}
      {cabecera}
      <PlanCard key={unidad.documentId} unidadId={unidad.documentId} esEmpresa={esEmpresa} />
      <OrdenesCard unidadId={unidad.documentId} kilometraje={unidad.kilometraje} esEmpresa={esEmpresa} />
      <CauchosCard unidadId={unidad.documentId} esEmpresa={esEmpresa} />
      <div className={css.kilometraje}>
        <KilometrajeCard unidadId={unidad.documentId} kilometraje={unidad.kilometraje} esEmpresa={esEmpresa} />
      </div>
    </div>
  );

  return (
    <div className={`${styles.contenido} ${css.ficha}`} key={unidad.documentId}>
      {volver}
      {cabecera}
      <div className={css.operacion}>
        {esEmpresa && (conUrb || conBol) && <QrPagoUnidad unidadId={unidad.documentId} numeroUnidad={unidad.numero} lineaNombre={usuario?.linea?.nombre ?? ''}/>}
        {unidad.estado === 'en_ruta' && <StatusChip tono="info">En Ruta</StatusChip>}
        {unidad.estado !== 'en_ruta' && unidad.ubicacionActual && (
          <StatusChip tono="neutral">En {unidad.ubicacionActual}</StatusChip>
        )}
        <span className={css.etiquetaEstado}>Estado de la unidad</span>
        <div className={ui.pillGroup} role="group" aria-label="Estado de la unidad">
          {[
            ['disponible', 'Activo'],
            ['en_mantenimiento', 'En Mantenimiento'],
            ['fuera_de_servicio', 'Fuera de Servicio'],
          ].map(([valor, label]) => (
            <button
              key={valor}
              className={`${ui.pill} ${unidad.estado === valor ? ui.pillActive : ''}`}
              style={{ fontSize: 12, padding: '9px 14px' }}
              type="button" aria-pressed={unidad.estado === valor} disabled={cambiarEstado.isPending}
              onClick={() => cambiarEstado.mutate(valor)}
            >
              {label}
            </button>
          ))}
        </div>
        {cambiarEstado.isError && <p role="alert" className={css.errorEstado}>No se pudo actualizar el estado de la unidad.</p>}
      </div>

      {/* Kilometraje y conductor */}
      <div className={`${styles.tresTarjetas} ${styles.dosTarjetas}`}>
        {conMant ? (
          <KilometrajeCard unidadId={unidad.documentId} kilometraje={unidad.kilometraje} esEmpresa={esEmpresa} />
        ) : (
          <div className={styles.tarjeta}>
            <div className={styles.kicker}>Kilometraje</div>
            <div className={styles.cifraKm}>{unidad.kilometraje.toLocaleString('es-VE')}</div>
            <div className={styles.notaKm}>km en el odómetro</div>
          </div>
        )}

        <div className={styles.tarjeta}>
          <div className={styles.kicker}>Documentación y chófer</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 14, fontSize: 14 }}>
            {(unidad.documentos ?? []).map((d, i) => (
              <div key={i} className={styles.filaDato}>
                <span>{NOMBRE_DOC[d.tipo] ?? d.tipo}</span>
                <span>{fechaVe(d.vence)}</span>
              </div>
            ))}
          </div>
          <div className={styles.divisor} />
          <label htmlFor="conductor-unidad" className={ui.fieldLabel}>Conductor asignado</label>
          <select
            id="conductor-unidad"
            className={ui.fieldInput}
            value={unidad.choferAsignado?.documentId ?? ''}
            disabled={asignarChofer.isPending}
            onChange={(e) => asignarChofer.mutate(e.target.value || null)}
          >
            <option value="">Sin asignar</option>
            {(choferes ?? []).map((c) => (
              <option key={c.documentId} value={c.documentId}>
                {c.nombre}
                {c.cedula ? ` · ${c.cedula}` : ''}
              </option>
            ))}
          </select>
          <p role="status" style={{ fontSize: 13, color: unidad.choferAsignado ? 'var(--text-soft)' : 'var(--warn-text)', marginTop: 8 }}>
            {unidad.choferAsignado
              ? 'Las salidas programadas de esta unidad aparecen en la app de su conductor.'
              : 'Asigna un conductor a esta buseta para que pueda iniciar el turno de una salida programada.'}
          </p>
          {asignarChofer.isError && <p role="alert" style={{ color: 'var(--bad-text)', marginTop: 6 }}>
            {asignarChofer.error instanceof ApiError && asignarChofer.error.code === 'unidad_con_turno_abierto'
              ? 'Cierra el turno de esta unidad antes de cambiar su conductor.' : 'No se pudo cambiar el conductor asignado.'}
          </p>}
          {unidad.choferAsignado && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 12 }}>
              <span className={styles.avatarChofer}>
                {unidad.choferAsignado.nombre
                  .split(' ')
                  .map((p) => p[0])
                  .slice(0, 2)
                  .join('')}
              </span>
              <div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{unidad.choferAsignado.nombre}</div>
                <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                  {unidad.choferAsignado.cedula ?? 'sin cédula'}
                  {unidad.choferAsignado.licenciaGrado
                    ? ` · licencia ${unidad.choferAsignado.licenciaGrado} · vence ${fechaVe(unidad.choferAsignado.licenciaVence).slice(3)}`
                    : ''}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {esEmpresa && (conMant || conBol || conUrb) && <TurnosUnidad key={'turnos-' + unidad.documentId} unidadId={unidad.documentId}/>}

      {/* Servicio urbano: ruta, reparto y QR de la buseta */}
      {esEmpresa && (conUrb || (conBol && !contrato?.politicaReparto)) && (
        <ServicioUrbanoCard
          key={unidad.documentId + String(conUrb)}
          conRutasUrbanas={conUrb}
          repartoPorContrato={Boolean(contrato?.politicaReparto)}
          conductor={unidad.choferAsignado?.nombre}
          unidadId={unidad.documentId}
        />
      )}
      {esEmpresa && conFlota && <RepartoUnidad key={`propietario-${unidad.documentId}`} id={unidad.documentId} asignacion />}

      {/* Talonario de etiquetas de equipaje (rutas largas) */}
      {usuario?.role?.type === 'empresa' && conEq && (
        <EtiquetasEquipajeCard
          unidadId={unidad.documentId}
          modoEmpresa={(miLinea?.modoEtiquetaEquipaje ?? 'empresa') === 'empresa'}
        />
      )}

      {/* Historial de viajes de la unidad */}
      {conBol && (
        <div className={styles.tarjeta} style={{ marginTop: 20 }}>
          <div className={styles.kicker}>Historial de viajes</div>
          <div className={css.desplazable}><table className={styles.tablaOrdenes ?? ''} style={{ width: '100%', marginTop: 10, borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', fontSize: 12, color: 'var(--text-faint)' }}>
                <th style={{ padding: '8px 6px' }}>Fecha</th>
                <th style={{ padding: '8px 6px' }}>Ruta</th>
                <th style={{ padding: '8px 6px' }}>Salida</th>
                <th style={{ padding: '8px 6px' }}>Llegada real</th>
                <th style={{ padding: '8px 6px' }}>Pasajeros</th>
                <th style={{ padding: '8px 6px' }}>Estado</th>
              </tr>
            </thead>
            <tbody>
              {(viajes ?? []).map((v) => (
                <tr key={v.documentId} style={{ borderTop: '1px solid var(--border)', fontSize: 13 }}>
                  <td style={{ padding: '10px 6px', fontWeight: 600 }}>{fechaCorta(v.fechaHoraSalida)}</td>
                  <td style={{ padding: '10px 6px' }}>
                    {v.ruta?.origen} → {v.ruta?.destino}
                  </td>
                  <td style={{ padding: '10px 6px', color: 'var(--text-soft)' }}>{hora(v.fechaHoraSalida)}</td>
                  <td style={{ padding: '10px 6px', color: 'var(--text-soft)' }}>
                    {v.fechaHoraLlegadaReal ? `${fechaCorta(v.fechaHoraLlegadaReal)} ${hora(v.fechaHoraLlegadaReal)}` : '—'}
                  </td>
                  <td style={{ padding: '10px 6px', color: 'var(--text-soft)' }}>
                    {v.reporteSalida?.abordados ?? '—'}
                  </td>
                  <td style={{ padding: '10px 6px' }}>
                    {v.estado === 'finalizada' ? (
                      <StatusChip tono="ok" size="sm">Finalizada</StatusChip>
                    ) : v.estado === 'en_ruta' ? (
                      <StatusChip tono="info" size="sm">En Ruta</StatusChip>
                    ) : v.estado === 'cancelada' ? (
                      <StatusChip tono="bad" size="sm">Cancelada</StatusChip>
                    ) : v.estado === 'abordando' ? (
                      <StatusChip tono="info" size="sm">Abordando</StatusChip>
                    ) : (
                      <StatusChip tono="neutral" size="sm">Programada</StatusChip>
                    )}
                  </td>
                </tr>
              ))}
              {!viajes?.length && (
                <tr>
                  <td colSpan={6} style={{ padding: 18, textAlign: 'center', color: 'var(--text-soft)', fontSize: 13 }}>
                    Esta unidad aún no tiene viajes.
                  </td>
                </tr>
              )}
            </tbody>
          </table></div>
        </div>
      )}

    </div>
  );
}
