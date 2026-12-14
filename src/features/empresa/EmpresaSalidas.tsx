import { Link } from 'react-router';
import { SkeletonFilas } from '../../components/ui/Skeleton';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useModulos } from '../../lib/useModulos';
import { AvisoIntegracion } from '../../components/ui/AvisoIntegracion';
import { cancelarSalida, cancelarSiguientes, getRutasDeLinea, getRutasUrbanas, getSalidas, getUnidades, programarSalida } from '../../lib/api/endpoints';
import type { SalidaDto, TipoSalida } from '../../lib/api/types';
import { fechaCorta, fechaLarga, hora, horaLimiteVenezuela, hoyISO, rangoDia } from '../../lib/time';
import { isoDia } from '../../lib/series';
import { useAuth } from '../../stores/auth';
import { ApiError } from '../../lib/api/client';
import { StatusChip } from '../../components/ui/StatusChip';
import { resolverPuntoEmbarque } from '../../lib/embarque';
import { PuntoSalida } from '../../components/ui/PuntoSalida';
import { ModalProgramar } from './ModalProgramar';
import { modalidadesSalida, nombreRecorrido, TIPOS_SALIDA, urbanaParaAgenda, type RutaProgramable } from './tiposSalida';
import { ModalRampaSalida } from './ModalRampaSalida';
import { ModalAsignacion } from './ModalAsignacion';
import { PanelVentas } from './PanelVentas';
import ui from '../../components/ui/ui.module.css';
import styles from './EmpresaSalidas.module.css';
import { IconoNav } from '../../app/iconos';
import panel from './Programacion.module.css';

type Periodo = 'hoy' | 'semana' | 'mes' | 'dia';
const PERIODO_INICIAL: Periodo = 'hoy';
type Pendiente = 'todas' | 'sinBus' | 'sinConductor';
/** Faltando esto para salir, «sin conductor» deja de ser un recordatorio y pasa a ser urgente. */
const HORAS_URGENTE = 3;

const masDias = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return isoDia(d);
};

/**
 * Programación de salidas: una agenda por día. Cada salida dice su bus, su
 * conductor y cuántos puestos lleva vendidos; lo que falta (bus o conductor)
 * se ve resaltado y se resuelve ahí mismo, salida por salida.
 */
export default function EmpresaSalidas({ abrirProgramar }: { abrirProgramar: number }) {
  const queryClient = useQueryClient();
  const esFiscal = useAuth(s => s.usuario?.role?.type === 'fiscal');
  const slug = useAuth((s) => s.usuario)?.linea?.slug;
  const { integracionActiva, tiene, modulos } = useModulos();
  const conUrbanas = tiene('urbano');
  const conViajes = tiene('boleteria');
  const tipos = modalidadesSalida.filter(t => t === 'urbano' ? conUrbanas : conViajes);
  // La integración gestiona las salidas de boletería. Las urbanas usan el catálogo local de la línea.
  const tiposEditables = tipos.filter(t => t === 'urbano' || !integracionActiva);
  const editable = (salida: SalidaDto) => tiposEditables.includes(salida.ruta?.tipoViaje ?? 'nacional');
  const [periodo, setPeriodo] = useState<Periodo>(PERIODO_INICIAL);
  const [dia, setDia] = useState(hoyISO());
  const [rutaFiltro, setRutaFiltro] = useState('');
  const [tipoFiltro, setTipoFiltro] = useState<TipoSalida | ''>('');
  const [pendiente, setPendiente] = useState<Pendiente>('todas');
  const [verPasadas, setVerPasadas] = useState(false);
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);
  const [programando, setProgramando] = useState(false);
  const [salidaConRampa, elegirSalidaConRampa] = useState<SalidaDto | null>(null);
  const [asignando, setAsignando] = useState<SalidaDto[] | null>(null);
  // Salidas marcadas para asignarles el mismo bus de una vez
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const marcar = (ids: string[], si: boolean) =>
    setMarcadas((m) => {
      const n = new Set(m);
      for (const id of ids) {
        if (si) n.add(id);
        else n.delete(id);
      }
      return n;
    });
  const [aviso, setAviso] = useState<string | null>(null);
  // Las ventas de una salida, en vivo
  const [viendoVentas, setViendoVentas] = useState<SalidaDto | null>(null);

  // Solo un clic nuevo en «Programar salidas» (cabecera) abre el modal
  const clicVisto = useRef(abrirProgramar);
  useEffect(() => {
    if (abrirProgramar === clicVisto.current) return;
    clicVisto.current = abrirProgramar;
    setProgramando(true);
  }, [abrirProgramar]);

  const rango =
    periodo === 'hoy'
      ? rangoDia(hoyISO())
      : periodo === 'dia'
        ? rangoDia(dia || hoyISO())
        : { desde: rangoDia(verPasadas ? masDias(-7) : hoyISO()).desde, hasta: rangoDia(masDias(periodo === 'semana' ? 6 : 29)).hasta };
  const tipoConsulta = conViajes ? tipoFiltro || undefined : 'urbano';
  const { data: salidas, isLoading, isError, refetch } = useQuery({
    queryKey: ['empresa-salidas', slug, rango.desde, rango.hasta, tipoConsulta],
    queryFn: () => getSalidas({ ...rango, tipoViaje: tipoConsulta, lineaSlug: slug, estados: ['programada', 'abordando', 'en_ruta', 'finalizada', 'cancelada'], limite: 100 }),
    enabled: !!slug && modulos !== null && tipos.length > 0,
    // En vivo: los vendidos y quién está comprando se actualizan solos
    refetchInterval: 15_000,
  });
  const catalogo = useQuery({ queryKey: ['rutas', slug, 'catalogo'], queryFn: () => getRutasDeLinea(slug), enabled: !!slug && modulos !== null && conViajes });
  const urbanas = useQuery({ queryKey: ['rutas-urbanas', slug], queryFn: getRutasUrbanas, enabled: !!slug && modulos !== null && conUrbanas });
  const viajes = (conViajes && catalogo.data) || [];
  const rutas: RutaProgramable[] = [...viajes, ...(conUrbanas && urbanas.data ? urbanas.data.map(urbanaParaAgenda) : [])];
  const unidades = useQuery({ queryKey: ['unidades', slug], queryFn: () => getUnidades(slug), enabled: Boolean(asignando || programando) });
  const refrescar = () => {
    void queryClient.invalidateQueries({ queryKey: ['empresa-salidas'] });
    void queryClient.invalidateQueries({ queryKey: ['empresa-dashboard'] });
  };
  const [cancelandoSerie, setCancelandoSerie] = useState<SalidaDto | null>(null);

  const cancelar = useMutation({
    mutationFn: ({ id, force }: { id: string; force?: boolean }) => cancelarSalida(id, force),
    onSuccess: (r) => {
      setAviso(
        r.afectados
          ? `Salida cancelada. ${r.afectados} boleto${r.afectados === 1 ? '' : 's'} anulado${r.afectados === 1 ? '' : 's'}; ${r.reembolsosPendientes} con dinero por devolver (están en Pagos como «Reembolsos pendientes»).`
          : 'Salida cancelada.'
      );
      refrescar();
    },
    onError: (e, vars) => {
      if (e instanceof ApiError && e.code === 'tiene_boletos') {
        const d = e.details as { afectados?: number; pagados?: number };
        if (confirm(`Esta salida tiene ${d.afectados} boleto${d.afectados === 1 ? '' : 's'} (${d.pagados} cobrados).\n\nAl cancelar se anulan todos; los cobrados quedan como REEMBOLSO PENDIENTE.\n\n¿Cancelar de todas formas?`)) {
          cancelar.mutate({ id: vars.id, force: true });
        }
      } else setAviso('No se pudo cancelar la salida.');
    },
  });

  // Cancelar esta y las siguientes de la serie: las que tienen boletos se dejan para cancelarlas una por una
  const cancelarSerie = useMutation({
    mutationFn: (id: string) => cancelarSiguientes(id),
    onSuccess: (r) => {
      setAviso(
        `${r.canceladas.length} salida${r.canceladas.length === 1 ? '' : 's'} cancelada${r.canceladas.length === 1 ? '' : 's'}.` +
          (r.fallidas.length ? ` ${r.fallidas.length} no: ${r.fallidas.some((f) => f.motivo === 'tiene_boletos') ? 'tienen boletos vendidos; cancélalas una por una para decidir qué pasa con esos pasajeros' : 'ya partieron o estaban canceladas'}.` : '')
      );
      setCancelandoSerie(null);
      refrescar();
    },
    onError: () => setAviso('No se pudieron cancelar las salidas.'),
  });

  // Regreso vacío: si el bus quedó en otra ciudad, la línea lo registra sin pasajeros desde la agenda
  const registrarRegreso = useMutation({
    mutationFn: ({ rutaId, unidadId, llegada }: { rutaId: string; unidadId: string; llegada: string }) =>
      programarSalida({ rutaId, unidadId, fechaHoraSalida: new Date(Date.parse(llegada) + 60 * 60_000).toISOString(), sinPasajeros: true }),
    onSuccess: () => {
      setAviso('Regreso sin pasajeros registrado una hora después de la llegada. Cámbiale la hora si fue otra.');
      refrescar();
    },
    onError: (e) => setAviso(`No se pudo registrar el regreso (${e instanceof ApiError ? e.code : 'sin conexión'}).`),
  });

  const ahora = Date.now();
  const porId = new Map(viajes.map((r) => [r.id, r]));
  const rutaSeleccionada = rutas.find((r) => r.documentId === rutaFiltro);
  const rutaInversa = rutaSeleccionada?.inversaId ? porId.get(rutaSeleccionada.inversaId) : undefined;
  const porRuta = (salidas ?? []).filter((s) =>
    tipos.includes(s.ruta?.tipoViaje ?? 'nacional') &&
    (!rutaFiltro || s.ruta?.documentId === rutaFiltro || (rutaInversa && s.ruta?.documentId === rutaInversa.documentId)) &&
    (verPasadas || (s.estado !== 'cancelada' && s.estado !== 'finalizada'))
  );
  const activas = porRuta.filter((s) => s.estado === 'programada' || s.estado === 'abordando');
  const sinBus = activas.filter((s) => !s.unidad);
  const sinConductor = activas.filter((s) => s.unidad && !s.chofer);
  const lista = pendiente === 'sinBus' ? sinBus : pendiente === 'sinConductor' ? sinConductor : porRuta;
  const seleccionadas = lista.filter((s) => editable(s) && marcadas.has(s.documentId) && (s.estado === 'programada' || s.estado === 'abordando'));
  const filtrosActivos = Boolean(rutaFiltro || tipoFiltro || pendiente !== 'todas' || periodo !== PERIODO_INICIAL || verPasadas);
  const restablecer = () => {
    setRutaFiltro('');
    setTipoFiltro('');
    setPendiente('todas');
    setPeriodo(PERIODO_INICIAL);
    setDia(hoyISO());
    setVerPasadas(false);
    setMarcadas(new Set());
  };
  const porDia = new Map<string, SalidaDto[]>();
  for (const s of lista) {
    const k = isoDia(new Date(s.fechaHoraSalida));
    porDia.set(k, [...(porDia.get(k) ?? []), s]);
  }
  const rutasVisibles = rutas.filter((r) => (!tipoFiltro || (r.tipoViaje ?? 'nacional') === tipoFiltro) &&
    (!r.inversaId || !porId.has(r.inversaId) || r.id < r.inversaId));

  return (
    <>
      {integracionActiva && conViajes && <AvisoIntegracion que="salidas de boletería" />}
      <section className={panel.panel} aria-labelledby="titulo-agenda">
        <header className={panel.cabecera}>
          <div>
            <h2 id="titulo-agenda">Agenda de salidas</h2>
            <p>{fechaCorta(rango.desde)}{isoDia(new Date(rango.desde)) !== isoDia(new Date(rango.hasta)) && ` – ${fechaCorta(rango.hasta)}`}</p>
          </div>
          <div className={panel.accionesFiltros}>
            {filtrosActivos && <button className={panel.restablecer} type="button" onClick={restablecer}>Restablecer filtros</button>}
            <button className={panel.verFiltros} type="button" aria-controls="filtros-agenda" aria-expanded={filtrosAbiertos} onClick={() => setFiltrosAbiertos(!filtrosAbiertos)}>
              Filtros
            </button>
          </div>
        </header>
        <div id="filtros-agenda" className={panel.filtros} data-abierto={filtrosAbiertos}>
          <div className={panel.campo}>
            <span id="periodo-salidas">Período</span>
            <div className={panel.segmento} role="group" aria-labelledby="periodo-salidas">
              {([['hoy', 'Hoy'], ['semana', '7 días'], ['mes', '30 días'], ['dia', 'Un día']] as const).map(([id, txt]) => (
                <button key={id} type="button" aria-pressed={periodo === id} onClick={() => setPeriodo(id)}>{txt}</button>
              ))}
            </div>
          </div>
          {periodo === 'dia' && <label className={panel.campo}>Día
            <input className={ui.fieldInput} type="date" value={dia} onChange={(e) => setDia(e.target.value || hoyISO())} />
          </label>}
          <label className={panel.campo}>Tipo de salida
            <select className={ui.fieldInput} value={tipoFiltro} onChange={e => {
              setTipoFiltro(e.target.value as TipoSalida | '');
              setRutaFiltro('');
              setMarcadas(new Set());
            }}>
              <option value="">Todos los tipos</option>
              {tipos.map(id => <option key={id} value={id}>{TIPOS_SALIDA[id].nombre}</option>)}
            </select>
          </label>
          <label className={panel.campo}>Ruta
            <select className={ui.fieldInput} value={rutaFiltro} onChange={(e) => setRutaFiltro(e.target.value)}>
              <option value="">Todas las rutas</option>
              {rutasVisibles.map((r) => <option key={r.documentId} value={r.documentId}>{nombreRecorrido(r, !!r.inversaId && porId.has(r.inversaId))}</option>)}
            </select>
          </label>
          <label className={panel.historial}>
            <input type="checkbox" checked={verPasadas} onChange={(e) => setVerPasadas(e.target.checked)} />
            Ver pasadas y canceladas
          </label>
        </div>

        <div className={panel.asignaciones} role="group" aria-label="Filtrar por asignación">
          {([['todas', 'Todas', porRuta.length], ['sinBus', 'Sin bus', sinBus.length], ['sinConductor', 'Sin conductor', sinConductor.length]] as const).map(([id, etiqueta, cuenta]) => (
            <button key={id} type="button" aria-pressed={pendiente === id} onClick={() => setPendiente(pendiente === id ? 'todas' : id)}>
              {etiqueta}{!isLoading && !isError && <b data-pendiente={id !== 'todas' && cuenta > 0}>{cuenta}</b>}
            </button>
          ))}
        </div>

        {aviso && (
          <div className={styles.mensaje} role="status">
            <span>{aviso}</span>
            <button type="button" onClick={() => setAviso(null)} aria-label="Cerrar aviso">✕</button>
          </div>
        )}

        {isError ? (
          <div className={panel.vacio} role="alert">
            <strong>No se pudo cargar la agenda</strong>
            <button type="button" className={panel.restablecer} onClick={() => void refetch()}>Reintentar</button>
          </div>
        ) : isLoading ? (
          <SkeletonFilas mensaje="Cargando la agenda de salidas" columnas={5} />
        ) : !lista.length ? (
          <div className={panel.vacio} role="status">
            <span className={panel.iconoVacio}><IconoNav id="flota" size={28} /></span>
            <strong>{pendiente !== 'todas' ? 'Sin asignaciones pendientes' : 'Sin salidas en este período'}</strong>
            <p>{pendiente !== 'todas' ? 'Selecciona «Todas» para consultar el resto de la agenda.' : 'Elige otro período o consulta una ruta distinta.'}</p>
          </div>
        ) : (
          [...porDia.entries()].map(([d, delDia]) => (
            <section key={d} className={styles.dia}>
              <header className={styles.diaCabecera}>
                <span className={styles.diaNombre}>{d === hoyISO() ? 'Hoy' : d === masDias(1) ? 'Mañana' : fechaLarga(`${d}T12:00:00`)}</span>
                {d === hoyISO() || d === masDias(1) ? <span className={styles.diaFecha}>{fechaLarga(`${d}T12:00:00`)}</span> : null}
                <span className={styles.diaCuenta}>{delDia.length} salida{delDia.length === 1 ? '' : 's'}</span>
                {(() => {
                  const activasDia = delDia.filter((x) => editable(x) && ['programada', 'abordando'].includes(x.estado));
                  const sinBusDia = activasDia.filter((x) => !x.unidad);
                  const todasMarcadas = activasDia.length > 0 && activasDia.every((x) => marcadas.has(x.documentId));
                  return activasDia.length > 0 ? (
                    <span className={styles.diaAcciones}>
                      {sinBusDia.length > 0 && (
                        <button type="button" onClick={() => marcar(sinBusDia.map((x) => x.documentId), true)}>Marcar las sin bus ({sinBusDia.length})</button>
                      )}
                      <button type="button" onClick={() => marcar(activasDia.map((x) => x.documentId), !todasMarcadas)}>{todasMarcadas ? 'Desmarcar el día' : 'Marcar el día'}</button>
                    </span>
                  ) : null;
                })()}
              </header>
              <div className={styles.filas}>
                {delDia.map((s) => {
                  const activa = ['programada', 'abordando'].includes(s.estado);
                  const puedeEditar = activa && editable(s);
                  const faltan = (new Date(s.fechaHoraSalida).getTime() - ahora) / 3600_000;
                  const urgente = activa && faltan < HORAS_URGENTE;
                  const vendidos = s.vendidos ?? 0;
                  const capacidad = s.capacidad ?? 0;
                  const soloABordo = !s.sinPasajeros && (s.ruta?.tipoViaje === 'urbano' || (s.ruta?.tipoViaje === 'extraurbano' && Number(s.ruta.tarifaBs) > 0 &&
                    !Object.values(s.preciosUsd ?? {}).some(precio => precio > 0) && !vendidos && !s.comprando));
                  const vuelta = s.ruta?.inversaId ? porId.get(s.ruta.inversaId) : undefined;
                  const llegada = s.fechaHoraLlegada;
                  const unidadId = s.unidad?.documentId;
                  return (
                    <article key={s.documentId} className={`${styles.salida} ${marcadas.has(s.documentId) ? styles.salidaMarcada : ''}`}>
                      <label className={styles.marca} title={activa ? 'Marcar para asignar varias de una vez' : undefined}>
                        <input type="checkbox" disabled={!puedeEditar} checked={marcadas.has(s.documentId)} onChange={(e) => marcar([s.documentId], e.target.checked)} aria-label={`Marcar la salida de las ${hora(s.fechaHoraSalida)}`} />
                      </label>
                      <div className={styles.horaCol}>
                        <span className={styles.horaSale}>{hora(s.fechaHoraSalida)}</span>
                        {llegada && <span className={styles.horaLlega}>llega {hora(llegada)}</span>}
                        {s.venceTurnoEn && (s.estado === 'en_ruta' || (activa && (s.ruta?.tipoViaje === 'urbano' || s.duracionTurnoMin))) && <span className={styles.horaLlega}>
                          Turno hasta {horaLimiteVenezuela(s.venceTurnoEn)}
                        </span>}
                      </div>
                      <div className={styles.rutaCol}>
                        <span className={styles.rutaNombre}>{s.ruta ? nombreRecorrido(s.ruta) : 'Ruta borrada'}</span>
                        {s.ruta && <small className={styles.origenSalida}><PuntoSalida punto={resolverPuntoEmbarque(s.ruta)} /></small>}
                        <span className={styles.chips}>
                          {s.ruta && <span className={styles.chipSuave}>{TIPOS_SALIDA[s.ruta.tipoViaje ?? 'nacional'].nombre}</span>}
                          {s.serieId && <span className={styles.chipSerie} title="Programada en serie">↻ Serie</span>}
                          {s.sinPasajeros && <StatusChip tono="neutral" size="sm">Sin pasajeros</StatusChip>}
                          {puedeEditar && s.embarqueLugarId && (s.ruta?.tipoViaje ?? 'nacional') === 'nacional'
                            ? <button type="button" className={styles.rampa} aria-label={s.rampa ? `Cambiar rampa · ${s.rampa}` : 'Asignar rampa'}
                                onClick={() => elegirSalidaConRampa(s)}>{s.rampa ? `${s.rampa} · Cambiar` : 'Asignar rampa'}</button>
                            : s.rampa && <span className={styles.chipSuave}>{s.rampa}</span>}
                        </span>
                      </div>
                      <button type="button" className={`${styles.asig} ${styles.asigBus} ${!s.unidad ? styles.falta : ''}`} disabled={!puedeEditar} onClick={() => setAsignando([s])} title={s.unidad ? 'Cambiar el bus' : 'Asignar una unidad a esta salida'}>
                        <span className={styles.asigRotulo}>Bus</span>
                        <span className={styles.asigValor}>{s.unidad ? s.unidad.numero : 'Sin bus'}{s.unidad && capacidad > 0 && ` · ${capacidad} puestos`}</span>
                      </button>
                      <div className={`${styles.asig} ${styles.asigConductor} ${activa && s.unidad && !s.chofer ? (urgente ? styles.faltaUrgente : styles.falta) : ''}`}>
                        <span className={styles.asigRotulo}>Conductor</span>
                        <span className={styles.asigValor}>{s.chofer?.nombre ?? (s.unidad ? 'Sin conductor' : 'Pendiente de unidad')}</span>
                        {activa && s.unidad && tiene('flota') && (
                          <Link className={styles.enlace} to={`/despacho?tab=conductores&unidad=${s.unidad.documentId}`}>{s.chofer ? 'Cambiar conductor' : 'Asignar conductor'}</Link>
                        )}
                      </div>
                      {soloABordo ? <div className={styles.cobroABordo}>
                        <span className={styles.asigRotulo}>Cobro a bordo</span>
                        <span className={styles.asigValor}>NFC o QR</span>
                      </div> : <button type="button" disabled={esFiscal} className={styles.ocupacion} title={esFiscal ? undefined : "Ver quién compró y quién está comprando ahora"} onClick={() => setViendoVentas(s)}>
                        <span className={styles.asigRotulo}>Ocupación</span>
                        {s.sinPasajeros ? (
                          <span className={styles.ocupTexto}>No se vende</span>
                        ) : capacidad ? (
                          <>
                            <span className={styles.ocupTexto}><b>{vendidos}</b> / {capacidad}</span>
                            <span className={styles.ocupBarra}><i style={{ width: `${Math.min(100, (vendidos / capacidad) * 100)}%` }} /></span>
                          </>
                        ) : (
                          <span className={styles.ocupTexto}>—</span>
                        )}
                        {(s.comprando ?? 0) > 0 && (
                          <span className={styles.comprando}><i aria-hidden />{s.comprando} comprando</span>
                        )}
                      </button>}
                      <div className={styles.estadoCol}>
                        {s.estado === 'abordando' ? <StatusChip tono="info" size="sm">Abordando</StatusChip>
                          : s.estado === 'en_ruta' ? <StatusChip tono="info" size="sm">En ruta</StatusChip>
                          : s.estado === 'finalizada' ? <StatusChip tono="ok" size="sm">Finalizada</StatusChip>
                          : s.estado === 'cancelada' ? <StatusChip tono="bad" size="sm">Cancelada</StatusChip>
                          : <StatusChip tono="neutral" size="sm">Programada</StatusChip>}
                      </div>
                      <div className={styles.acciones}>
                        {s.enlaceSeguimiento && <Link className={styles.enlace} to={s.enlaceSeguimiento} target="_blank" rel="noopener noreferrer">Seguimiento</Link>}
                        {puedeEditar && !esFiscal && (
                          <button
                            type="button"
                            className={styles.enlacePeligro}
                            onClick={() => (s.serieId ? setCancelandoSerie(s) : confirm(`¿Cancelar la salida de las ${hora(s.fechaHoraSalida)} a ${s.ruta?.destino}?`) && cancelar.mutate({ id: s.documentId }))}
                          >
                            Cancelar
                          </button>
                        )}
                        {!integracionActiva && s.estado === 'finalizada' && vuelta && unidadId && llegada && (
                          <button type="button" className={styles.enlace} onClick={() => registrarRegreso.mutate({ rutaId: vuelta.documentId, unidadId, llegada })} title={`El bus volvió vacío de ${s.ruta?.destino}`}>¿Volvió vacío?</button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))
        )}
        {(salidas?.length ?? 0) >= 100 && <div className={styles.nota}>Se muestran las primeras 100 salidas. Elige «Un día» para consultar una fecha concreta.</div>}
      </section>

      {seleccionadas.length > 0 && (
        <div className={styles.barraMarcadas} role="region" aria-label="Salidas marcadas">
          <span><b>{seleccionadas.length}</b> salida{seleccionadas.length === 1 ? '' : 's'} marcada{seleccionadas.length === 1 ? '' : 's'}</span>
          <button type="button" className={ui.btnPrimary} onClick={() => setAsignando(seleccionadas)}>Asignar unidad</button>
          <button type="button" className={styles.enlaceClaro} onClick={() => setMarcadas(new Set())}>Quitar marcas</button>
        </div>
      )}

      {viendoVentas && <PanelVentas salida={viendoVentas} onCerrar={() => setViendoVentas(null)} />}

      {programando && tiposEditables.length > 0 && (
        <ModalProgramar
          rutas={rutas}
          tipos={tiposEditables}
          tipoInicial={tipoFiltro || rutaSeleccionada?.tipoViaje || tiposEditables[0]}
          cargaViajes={catalogo}
          cargaUrbanas={urbanas}
          flota={unidades}
          onCerrar={() => setProgramando(false)}
          onListo={(n, primerDia, tipo) => {
            setProgramando(false);
            setTipoFiltro(tipo);
            setRutaFiltro('');
            setPendiente('todas');
            setMarcadas(new Set());
            setAviso(`${n} salida${n === 1 ? '' : 's'} programada${n === 1 ? '' : 's'}.`);
            if (n === 1 || primerDia > masDias(29)) {
              setPeriodo('dia');
              setDia(primerDia);
            } else setPeriodo('mes');
            refrescar();
          }}
        />
      )}
      {cancelandoSerie && (
        <div className={styles.velo} onClick={() => setCancelandoSerie(null)}>
          <div className={`${styles.modal} ${styles.modalChico}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Cancelar salida de una serie">
            <div className={styles.modalCabecera}>
              <div>
                <div className={styles.modalTitulo}>Cancelar salida</div>
                <div className={styles.nota}>{cancelandoSerie.ruta && nombreRecorrido(cancelandoSerie.ruta) + ' · '}{hora(cancelandoSerie.fechaHoraSalida)} · es parte de una serie</div>
              </div>
              <button type="button" className={styles.cerrar} onClick={() => setCancelandoSerie(null)} aria-label="Cerrar">✕</button>
            </div>
            <div className={styles.modalCuerpo}>
              <div className={styles.nota}>{cancelandoSerie.ruta?.tipoViaje === 'urbano'
                ? 'Puedes cancelar este horario o los próximos de la misma serie.'
                : 'Las que tengan boletos vendidos no se cancelan en grupo: se hacen una por una para decidir qué pasa con esos pasajeros.'}</div>
            </div>
            <div className={styles.modalPie}>
              <div className={styles.resumen} />
              <button type="button" className={ui.btnSecondary} onClick={() => { const id = cancelandoSerie.documentId; setCancelandoSerie(null); cancelar.mutate({ id }); }}>
                Solo esta
              </button>
              <button type="button" className={ui.btnPrimary} style={{ background: 'var(--bad-border)' }} disabled={cancelarSerie.isPending} onClick={() => cancelarSerie.mutate(cancelandoSerie.documentId)}>
                {cancelarSerie.isPending ? 'Cancelando…' : 'Esta y las siguientes'}
              </button>
            </div>
          </div>
        </div>
      )}

      {salidaConRampa?.embarqueLugarId && <ModalRampaSalida salida={salidaConRampa} terminalId={salidaConRampa.embarqueLugarId}
        cancelar={() => elegirSalidaConRampa(null)} guardado={() => {
          elegirSalidaConRampa(null);
          setAviso('Rampa actualizada para esta salida.');
          refrescar();
          void queryClient.invalidateQueries({ queryKey: ['mapa', salidaConRampa.documentId] });
          for (const clave of ['mis-boletos', 'boleto', 'pos-salidas', 'salidas', 'salidas-home']) {
            void queryClient.invalidateQueries({ queryKey: [clave] });
          }
        }} />}
      {asignando && (
        <ModalAsignacion
          salidas={asignando}
          unidades={unidades.data ?? []}
          onCerrar={() => setAsignando(null)}
          onListo={(n) => {
            const varias = asignando.length > 1;
            setAsignando(null);
            setAviso(varias ? `${n} salida${n === 1 ? '' : 's'} actualizada${n === 1 ? '' : 's'}.` : 'Salida actualizada.');
            if (varias) setMarcadas(new Set());
            refrescar();
          }}
        />
      )}
    </>
  );
}
