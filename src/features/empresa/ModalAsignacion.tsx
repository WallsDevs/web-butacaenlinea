import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cambiarDuracionTurno, cambiarHoraSalida, getBusesParaSalida, getBusesParaVarias, getSiguientesSerie, reasignarSalida, reasignarVarias } from '../../lib/api/endpoints';
import type { SalidaDto, UnidadDto } from '../../lib/api/types';
import { fechaCorta, hora } from '../../lib/time';
import { explicarSalida, mensajeDeError } from './salidasErrores';
import { nombreRecorrido } from './tiposSalida';
import { DuracionTurno } from './DuracionTurno';
import { duracionValida, horasEnMinutos } from '../../lib/series';
import { expandirConfiguracion } from '../../lib/asientos';
import ui from '../../components/ui/ui.module.css';
import styles from './EmpresaSalidas.module.css';

/** «Sin cambiar» (solo con varias): ese campo no se toca. */
const IGUAL = '__igual__';
/** La hora de una salida en Venezuela, «HH:MM» (para el campo de hora). */
const horaVe = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Caracas' });

export function ModalAsignacion({
  salidas,
  unidades,
  onCerrar,
  onListo,
}: {
  salidas: SalidaDto[];
  unidades: UnidadDto[];
  onCerrar: () => void;
  onListo: (asignadas: number) => void;
}) {
  const queryClient = useQueryClient();
  const una = salidas.length === 1 ? salidas[0] : null;
  const [unidadId, setUnidadId] = useState(una ? (una.unidad?.documentId ?? '') : IGUAL);
  const [error, setError] = useState<string | null>(null);
  // Salida de una serie: aplicar solo a esta o a esta y las siguientes
  const [alcance, setAlcance] = useState<'esta' | 'siguientes'>('esta');
  const [horaNueva, setHoraNueva] = useState(una ? horaVe(una.fechaHoraSalida) : '');
  const [avisoHora, setAvisoHora] = useState<string | null>(null);
  const [horasTurno, setHorasTurno] = useState(una?.duracionTurnoMin ? String(una.duracionTurnoMin / 60) : '');
  const [avisoDuracion, setAvisoDuracion] = useState<string | null>(null);
  const duracion = horasEnMinutos(horasTurno);
  const guardarDuracion = useMutation({
    mutationFn: () => cambiarDuracionTurno(una!.documentId, duracion),
    onSuccess: () => onListo(1),
    onError: e => setAvisoDuracion(mensajeDeError(e)),
  });
  const { data: siguientes } = useQuery({
    queryKey: ['siguientes-serie', una?.documentId],
    queryFn: () => getSiguientesSerie(una!.documentId),
    enabled: Boolean(una?.serieId),
  });
  const masDeUna = (siguientes?.documentIds.length ?? 0) > 1;
  // Lo que más vendió manda: el bus tiene que alcanzar para esa
  const vendidos = Math.max(0, ...salidas.map((s) => s.vendidos ?? 0));
  const elegida = unidades.find((u) => u.documentId === unidadId);
  const puestos = elegida?.configuracionAsientos
    ? expandirConfiguracion(elegida.configuracionAsientos).reduce((total, piso) => total + piso.totalAsientos, 0)
    : 0;
  const noAlcanza = Boolean(elegida) && puestos < vendidos;
  const quitaBusConVentas = unidadId === '' && vendidos > 0;
  const hayCambio = unidadId !== (una ? una.unidad?.documentId ?? '' : IGUAL);
  const cambios = { unidadId: unidadId || null };

  const guardar = useMutation({
    mutationFn: async () => {
      if (una && alcance === 'siguientes' && siguientes && masDeUna) return reasignarVarias(siguientes.documentIds, cambios);
      if (una) {
        await reasignarSalida(una.documentId, cambios);
        return { asignadas: [una.documentId], fallidas: [] };
      }
      return reasignarVarias(salidas.map((s) => s.documentId), cambios);
    },
    onSuccess: (r) => {
      if (!r.fallidas.length) onListo(r.asignadas.length);
      else void queryClient.invalidateQueries({ queryKey: ['empresa-salidas'] });
    },
    onError: (e) => setError(mensajeDeError(e)),
  });

  const resultadoParcial = guardar.data?.fallidas.length ? guardar.data : null;

  // Con una salida: cada bus dice dónde estará a esa hora y si puede hacerla
  const { data: opciones, isLoading: cargandoBuses } = useQuery({
    queryKey: ['buses-salida', una?.documentId],
    queryFn: () => getBusesParaSalida(una!.documentId),
    enabled: Boolean(una),
  });
  // Con varias: cada bus dice dónde estará a la hora de la primera y en cuántas de las marcadas puede ir
  const { data: opcionesVarias, isLoading: cargandoVarias } = useQuery({
    queryKey: ['buses-varias', salidas.map((s) => s.documentId).join(',')],
    queryFn: () => getBusesParaVarias(salidas.map((s) => s.documentId)),
    enabled: !una,
  });
  const busSeleccionado = (una ? opciones?.buses : opcionesVarias?.buses)?.find(b => b.documentId === unidadId);
  const cambiarHora = useMutation({
    mutationFn: () => cambiarHoraSalida(una!.documentId, horaNueva, alcance === 'siguientes' && masDeUna ? 'siguientes' : 'esta'),
    onSuccess: (r) => {
      setAvisoHora(
        r.fallidas.length
          ? `Cambiaron ${r.cambiadas.length}. No se pudieron ${r.fallidas.length}: ${r.fallidas.map((f) => explicarSalida(f.motivo, f.detalles)).join(' · ')}`
          : `Listo: ${r.cambiadas.length === 1 ? 'la salida sale' : `las ${r.cambiadas.length} salidas salen`} a las ${horaNueva}.`
      );
      // Todas cambiaron: se cierra; si alguna no, el modal queda abierto con el motivo (y la agenda ya refrescada)
      if (!r.fallidas.length) onListo(r.cambiadas.length);
      else void queryClient.invalidateQueries({ queryKey: ['empresa-salidas'] });
    },
    onError: (e) => setAvisoHora(mensajeDeError(e)),
  });
  const porId = new Map(salidas.map((s) => [s.documentId, s]));
  const soloUrbanas = salidas.every(s => s.ruta?.tipoViaje === 'urbano');
  const titulo = una
    ? `${una.ruta ? nombreRecorrido(una.ruta) + ' · ' : ''}${fechaCorta(una.fechaHoraSalida)} a las ${hora(una.fechaHoraSalida)}`
    : `${salidas.length} salidas marcadas`;

  return (
    <div className={styles.velo} onClick={onCerrar}>
      <div className={`${styles.modal} ${styles.modalChico}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Asignar unidad">
        <div className={styles.modalCabecera}>
          <div>
            <div className={styles.modalTitulo}>{una ? 'Unidad de la salida' : 'Asignar unidad a varias salidas'}</div>
            <div className={styles.nota}>
              {titulo}
              {!soloUrbanas && (vendidos ? ` · ${una ? '' : 'la que más lleva: '}${vendidos} puesto${vendidos === 1 ? '' : 's'} vendido${vendidos === 1 ? '' : 's'}` : ' · sin puestos vendidos')}
            </div>
          </div>
          <button type="button" className={styles.cerrar} onClick={onCerrar} aria-label="Cerrar">✕</button>
        </div>

        {resultadoParcial ? (
          <div className={styles.modalCuerpo}>
            <div className={styles.aviso}>
              {resultadoParcial.asignadas.length
                ? `Salidas actualizadas: ${resultadoParcial.asignadas.length}. Pendientes: ${resultadoParcial.fallidas.length}.`
                : 'No se pudo actualizar la asignación.'}
            </div>
            <ul className={styles.fallidas}>
              {resultadoParcial.fallidas.map((f) => {
                const s = porId.get(f.documentId);
                return (
                  <li key={f.documentId}>
                    <b>{s ? `${fechaCorta(s.fechaHoraSalida)} · ${hora(s.fechaHoraSalida)}` : 'Salida'}</b>
                    <span>{explicarSalida(f.motivo, f.detalles)}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <div className={styles.modalCuerpo}>
            {una ? (
              <div className={ui.field}>
                <span className={ui.fieldLabel}>Bus · sale de {opciones?.origen ?? una.ruta?.origen}</span>
                <div className={styles.buses} role="radiogroup" aria-label="Bus">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={unidadId === ''}
                    disabled={vendidos > 0}
                    className={`${styles.bus} ${unidadId === '' ? styles.busElegido : ''}`}
                    onClick={() => setUnidadId('')}
                  >
                    <span className={styles.busNumero}>Por asignar</span>
                    <span className={styles.busDonde}>{vendidos > 0 ? 'Ya hay puestos vendidos' : 'Puedes asignar el bus después'}</span>
                  </button>
                  {cargandoBuses && <div className={styles.nota}>Revisando dónde está cada bus…</div>}
                  {(opciones?.buses ?? []).map((b) => {
                    const enOrigen = b.ubicacion === opciones?.origen;
                    return (
                      <button
                        key={b.documentId}
                        type="button"
                        role="radio"
                        aria-checked={unidadId === b.documentId}
                        disabled={!b.puede && !b.actual}
                        className={`${styles.bus} ${unidadId === b.documentId ? styles.busElegido : ''} ${!b.puede ? styles.busNo : ''}`}
                        onClick={() => { setUnidadId(b.documentId); setError(null); }}
                      >
                        <span className={styles.busNumero}>
                          {b.numero} <small>{b.puestos} puestos{b.marcaModelo ? ` · ${b.marcaModelo}` : ''}</small>
                          {b.actual && <em>el actual</em>}
                        </span>
                        <span className={`${styles.busDonde} ${b.puede && enOrigen ? styles.busAqui : ''}`}>
                          {b.ubicacion ? `En ${b.ubicacion}${b.desde ? ` desde ${fechaCorta(b.desde)} ${hora(b.desde)}` : ''}` : 'Sin ubicación registrada'}
                        </span>
                        {!b.puede && b.motivo && <span className={styles.busMotivo}>{explicarSalida(b.motivo, b.detalles)}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className={ui.field}>
                <span className={ui.fieldLabel}>Bus · la primera sale de {opcionesVarias?.origen ?? '…'}</span>
                <div className={styles.buses} role="radiogroup" aria-label="Bus">
                  <button type="button" role="radio" aria-checked={unidadId === IGUAL} className={`${styles.bus} ${unidadId === IGUAL ? styles.busElegido : ''}`} onClick={() => setUnidadId(IGUAL)}>
                    <span className={styles.busNumero}>Sin cambiar</span>
                    <span className={styles.busDonde}>Cada salida conserva su bus</span>
                  </button>
                  <button type="button" role="radio" aria-checked={unidadId === ''} disabled={vendidos > 0} className={`${styles.bus} ${unidadId === '' ? styles.busElegido : ''}`} onClick={() => setUnidadId('')}>
                    <span className={styles.busNumero}>Por asignar</span>
                    <span className={styles.busDonde}>{vendidos > 0 ? 'Ya hay puestos vendidos' : 'Puedes asignar el bus después'}</span>
                  </button>
                  {cargandoVarias && <div className={styles.nota}>Revisando dónde está cada bus…</div>}
                  {(opcionesVarias?.buses ?? []).map((b) => (
                    <button
                      key={b.documentId}
                      type="button"
                      role="radio"
                      aria-checked={unidadId === b.documentId}
                      disabled={b.pueden === 0}
                      className={`${styles.bus} ${unidadId === b.documentId ? styles.busElegido : ''} ${b.pueden === 0 ? styles.busNo : ''}`}
                      onClick={() => { setUnidadId(b.documentId); setError(null); }}
                    >
                      <span className={styles.busNumero}>
                        {b.numero} <small>{b.puestos} puestos{b.marcaModelo ? ` · ${b.marcaModelo}` : ''}</small>
                      </span>
                      <span className={`${styles.busDonde} ${b.pueden === b.total && b.ubicacion === opcionesVarias?.origen ? styles.busAqui : ''}`}>
                        {b.ubicacion ? `En ${b.ubicacion}${b.desde ? ` desde ${fechaCorta(b.desde)} ${hora(b.desde)}` : ''}` : 'Sin ubicación registrada'} · puede en {b.pueden} de {b.total}
                      </span>
                      {b.pueden < b.total && b.motivo && <span className={styles.busMotivo}>{explicarSalida(b.motivo, b.detalles)}</span>}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {noAlcanza && <div className={styles.aviso}>El bus {elegida!.numero} tiene {puestos} puestos y ya hay {vendidos} vendidos. Escoge un bus de {vendidos} puestos o más.</div>}
            {elegida && !noAlcanza && vendidos > 0 && <div className={styles.nota}>Alcanza: {puestos} puestos para {vendidos} vendidos. Los pasajeros conservan su puesto.</div>}
            {!una && elegida && <div className={styles.nota}>Se asigna en orden de fecha: si el bus no puede hacer alguna (está en otra ciudad u ocupado), te digo cuál y las demás quedan.</div>}
            {unidadId === '' && !vendidos && <div className={styles.nota}>{soloUrbanas ? 'Asigna la buseta para que la salida aparezca en la app de su conductor.' : 'Sin bus la salida no se vende hasta que le pongas uno.'}</div>}

            {una && masDeUna && (
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
                <input type="checkbox" checked={alcance === 'siguientes'} onChange={(e) => setAlcance(e.target.checked ? 'siguientes' : 'esta')} />
                Aplicar también a las siguientes de la serie ({siguientes!.documentIds.length - 1} más)
              </label>
            )}

            {busSeleccionado && (busSeleccionado.choferAsignado
              ? <div className={styles.nota}>Conductor de la unidad · <strong>{busSeleccionado.choferAsignado.nombre}</strong></div>
              : <div className={styles.aviso} role="status">La unidad {busSeleccionado.numero} está sin conductor. Asígnale uno en Flota para que pueda iniciar el turno.</div>)}
            {error && <div className={styles.aviso}>{error}</div>}

            {una && (
              <div className={ui.field} style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                <span className={ui.fieldLabel}>Hora de salida{masDeUna && alcance === 'siguientes' ? ' (esta y las siguientes)' : ''}</span>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input className={ui.fieldInput} type="time" value={horaNueva} onChange={(e) => { setHoraNueva(e.target.value); setAvisoHora(null); }} style={{ maxWidth: 140 }} />
                  <button type="button" className={ui.btnSecondary} disabled={!horaNueva || horaNueva === horaVe(una.fechaHoraSalida) || cambiarHora.isPending} onClick={() => cambiarHora.mutate()}>
                    {cambiarHora.isPending ? 'Cambiando…' : 'Cambiar hora'}
                  </button>
                </div>
                <div className={styles.nota}>Cada salida conserva su día. Las que ya tienen puestos vendidos no se cambian: avisa antes a los pasajeros.</div>
                {avisoHora && <div className={styles.aviso}>{avisoHora}</div>}
              </div>
            )}
            {una?.estado === 'programada' && (una.ruta?.tipoViaje ?? 'nacional') !== 'nacional' && (
              <div className={ui.field}>
                <DuracionTurno horas={horasTurno} cambiar={valor => { setHorasTurno(valor); setAvisoDuracion(null); }} salida={una.fechaHoraSalida} />
                <button type="button" className={ui.btnSecondary}
                  disabled={!duracionValida(duracion) || duracion === (una.duracionTurnoMin ?? null) || guardarDuracion.isPending}
                  onClick={() => guardarDuracion.mutate()}>
                  {guardarDuracion.isPending ? 'Guardando…' : 'Guardar duración'}
                </button>
                {avisoDuracion && <p role="alert" className={styles.aviso}>{avisoDuracion}</p>}
              </div>
            )}
          </div>
        )}

        <div className={styles.modalPie}>
          <div className={styles.resumen} />
          {resultadoParcial ? (
            <button type="button" className={ui.btnPrimary} onClick={() => onListo(resultadoParcial.asignadas.length)}>Listo</button>
          ) : (
            <>
              <button type="button" className={ui.btnSecondary} onClick={onCerrar}>Cancelar</button>
              <button
                type="button"
                className={ui.btnPrimary}
                disabled={!hayCambio || noAlcanza || quitaBusConVentas || guardar.isPending}
                onClick={() => { setError(null); guardar.mutate(); }}
              >
                {guardar.isPending ? 'Guardando…' : una ? (alcance === 'siguientes' && masDeUna ? `Guardar en ${siguientes!.documentIds.length}` : 'Guardar cambios') : `Asignar a ${salidas.length}`}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
