import { useMemo, useState } from 'react';
import { SkeletonFilas } from '../../components/ui/Skeleton';
import { useMutation } from '@tanstack/react-query';
import { programarSerie, type SalidaParaSerie, type RutaUrbanaDto } from '../../lib/api/endpoints';
import { NOMBRE_TIPO_VIAJE, type RutaDto, type TipoSalida, type UnidadDto } from '../../lib/api/types';
import { diasSemanales, duracionValida, enHora, horasEnMinutos, isoDia } from '../../lib/series';
import { fechaCorta, hora as horaDe, horaLimiteVenezuela, hoyISO } from '../../lib/time';
import { resolverPuntoEmbarque } from '../../lib/embarque';
import { SelectorRampa } from '../../components/ui/SelectorRampa';
import { SelectorLugar } from '../../components/ui/SelectorLugar';
import type { LugarEmbarque } from '../../lib/api/lugares';
import { useAuth } from '../../stores/auth';
import { Field } from '../../components/ui/Field';
import { mensajeDeError } from './salidasErrores';
import { DuracionTurno } from './DuracionTurno';
import { DialogoGestion } from './DialogoGestion';
import EmpresaRutas from './EmpresaRutas';
import { nombreRecorrido, TIPOS_SALIDA, type RutaProgramable } from './tiposSalida';
import { IconoModalidad } from '../public/FormularioViaje';
import ui from '../../components/ui/ui.module.css';
import styles from './EmpresaSalidas.module.css';

type Cuando = 'una' | 'calendario' | 'semanal';
const SEMANA = [
  [1, 'L', 'Lunes'],
  [2, 'M', 'Martes'],
  [3, 'M', 'Miércoles'],
  [4, 'J', 'Jueves'],
  [5, 'V', 'Viernes'],
  [6, 'S', 'Sábado'],
  [0, 'D', 'Domingo'],
] as const;
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const MAX = 200;

/** Horas sin repetir y en orden (dos «19:08» el mismo día serían la misma salida). */
const limpias = (h: string[]) => [...new Set(h.filter(Boolean))].sort();

/** Las horas de un día: una o varias, se agregan y se quitan. */
function Horas({ valor, onCambio, etiqueta }: { valor: string[]; onCambio: (h: string[]) => void; etiqueta: string }) {
  return (
    <div className={styles.horas}>
      {valor.map((h, i) => (
        <span key={i} className={styles.hora}>
          <input className={ui.fieldInput} type="time" value={h} aria-label={`${etiqueta}: hora ${i + 1}`} onChange={(e) => onCambio(valor.map((x, j) => (j === i ? e.target.value : x)))} />
          {valor.length > 1 && (
            <button type="button" aria-label="Quitar esta hora" onClick={() => onCambio(valor.filter((_, j) => j !== i))}>✕</button>
          )}
        </span>
      ))}
      <button type="button" className={styles.enlace} onClick={() => onCambio([...valor, ''])}>+ hora</button>
    </div>
  );
}

export function ModalProgramar({ rutas, tipos, tipoInicial, cargaViajes, cargaUrbanas, flota, onCerrar, onListo }: {
  rutas: RutaProgramable[];
  tipos: TipoSalida[];
  tipoInicial: TipoSalida;
  cargaViajes: { data?: RutaDto[]; isLoading: boolean; isError: boolean; refetch: () => void };
  flota: { data?: UnidadDto[]; isLoading: boolean; isError: boolean; refetch: () => void };
  cargaUrbanas: { data?: RutaUrbanaDto[]; isLoading: boolean; isError: boolean; refetch: () => void };
  onCerrar: () => void;
  onListo: (creadas: number, primerDia: string, tipo: TipoSalida) => void;
}) {
  const esFiscal = useAuth(s => s.usuario?.role?.type === 'fiscal');
  const [embarque, elegirEmbarque] = useState<{ ruta: string; lugar: LugarEmbarque } | null>(null);
  const [tipoElegido, setTipo] = useState(tipoInicial);
  const tipo = tipos.includes(tipoElegido) ? tipoElegido : tipos[0];
  const carga = tipo === 'urbano' ? cargaUrbanas : cargaViajes;
  const [editor, setEditor] = useState<'nueva' | 'editar' | null>(null);
  const [rutaNueva, setRutaNueva] = useState<RutaProgramable | null>(null);
  const catalogo = rutaNueva && !rutas.some(r => r.documentId === rutaNueva.documentId) ? [...rutas, rutaNueva] : rutas;
  const rutasDelTipo = catalogo.filter(r => r.activa !== false && (r.tipoViaje ?? 'nacional') === tipo);
  const porId = new Map(rutasDelTipo.map(r => [r.id, r]));
  const visibles = rutasDelTipo.filter(r => !r.inversaId || !porId.has(r.inversaId) || r.id < r.inversaId);
  const [unidadId, setUnidadId] = useState('');
  const [horasTurno, setHorasTurno] = useState('');
  const duracionTurnoMin = tipo === 'nacional' ? null : horasEnMinutos(horasTurno);
  const unidad = flota.data?.find(u => u.documentId === unidadId);
  const [rutaId, setRutaId] = useState('');
  const [sentido, setSentido] = useState<'ida' | 'vuelta'>('ida');
  const [cuando, setCuando] = useState<Cuando>('una');
  const [primeraHora] = useState(() => new Date(Date.now() + 5 * 60000));
  const [dia, setDia] = useState(isoDia(primeraHora));
  const [marcados, setMarcados] = useState<string[]>([]);
  const [mes, setMes] = useState(() => ({ anio: new Date().getFullYear(), mes: new Date().getMonth() }));
  // Horas: generales (una vez y calendario), por día marcado (si se cambian) y por día de la semana
  const [generales, setGenerales] = useState<string[]>([horaDe(primeraHora.toISOString())]);
  const [porDia, setPorDia] = useState<Record<string, string[]>>({});
  const [porSemana, setPorSemana] = useState<Record<number, string[]>>({ 1: ['06:00'], 3: ['06:00'], 5: ['06:00'] });
  const [desde, setDesde] = useState(hoyISO());
  const [hasta, setHasta] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 28);
    return isoDia(d);
  });
  const [rampa, setRampa] = useState<{ terminalId: number; id: number } | null>(null);
  const [sinPasajeros, setSinPasajeros] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const base = visibles.find(r => r.documentId === rutaId) ?? visibles[0];
  const vuelta = base?.inversaId ? porId.get(base.inversaId) : undefined;
  const ida = sentido === 'vuelta' && vuelta ? vuelta : base;
  const elegido = embarque && embarque.ruta === ida?.documentId ? embarque.lugar : null;
  const origenLugarId = elegido?.id ?? ida?.origenLugarId ?? null;
  const terminalId = tipo === 'nacional' ? origenLugarId : null;
  const rampaId = terminalId && rampa?.terminalId === terminalId ? rampa.id : null;
  const punto = ida ? resolverPuntoEmbarque(ida) : null;
  const faltaPunto = !elegido && punto && !punto.nombre && (punto.lat == null || punto.lng == null);
  const semana = Object.keys(porSemana).map(Number);

  // Cada día con sus horas
  const plan: { dia: string; horas: string[] }[] =
    cuando === 'una'
      ? (dia ? [{ dia, horas: limpias(generales) }] : [])
      : cuando === 'calendario'
        ? [...marcados].sort().map((d) => ({ dia: d, horas: limpias(porDia[d] ?? generales) }))
        : diasSemanales(desde, hasta, semana).map((d) => ({ dia: d, horas: limpias(porSemana[new Date(`${d}T12:00:00`).getDay()] ?? []) }));
  const clavePlan = JSON.stringify(plan);

  const { salidas, pasadas } = useMemo(() => {
    const lista: SalidaParaSerie[] = [];
    let saltadas = 0;
    if (!ida) return { salidas: lista, pasadas: 0 };
    for (const { dia: d, horas } of plan) {
      for (const h of horas) {
        const sale = enHora(d, h);
        if (new Date(sale).getTime() <= Date.now()) {
          saltadas++;
          continue;
        }
        lista.push(ida.tipoViaje === 'urbano'
          ? { rutaUrbanaId: ida.documentId, fechaHoraSalida: sale }
          : { rutaId: ida.documentId, fechaHoraSalida: sale });
      }
    }
    return { salidas: lista.sort((a, b) => a.fechaHoraSalida.localeCompare(b.fechaHoraSalida)), pasadas: saltadas };
  }, [ida, clavePlan]); // eslint-disable-line react-hooks/exhaustive-deps

  const crear = useMutation({
    mutationFn: () => programarSerie({
      salidas,
      ...(elegido && { embarqueLugarId: elegido.id }),
      ...(unidadId && { unidadId }),
      ...(tipo === 'nacional' && { rampaId }),
      ...(tipo !== 'nacional' && { duracionTurnoMin }),
      sinPasajeros: (tipo !== 'urbano' && sinPasajeros) || undefined,
    }),
    onSuccess: (r) => onListo(r.creadas, isoDia(new Date(salidas[0].fechaHoraSalida)), tipo),
    onError: (e) => setError(mensajeDeError(e)),
  });

  const sinHoras = plan.some((p) => !p.horas.length);
  const pista = !duracionValida(duracionTurnoMin) ? 'Revisa la duración del turno.'
    : !ida
    ? 'Escoge la ruta.'
    : faltaPunto && (tipo === 'urbano' || !sinPasajeros)
      ? 'Elige el lugar de embarque para esta salida.'
    : !plan.length
      ? cuando === 'una' ? 'Escoge una fecha.' : cuando === 'calendario' ? 'Marca los días en el calendario.' : 'Escoge los días de la semana y hasta cuándo.'
      : sinHoras
        ? 'Cada día necesita al menos una hora de salida.'
        : !salidas.length
          ? 'Esas fechas y horas ya pasaron.'
          : salidas.length > MAX
            ? `Son ${salidas.length} salidas: el máximo es ${MAX} de una vez.`
            : null;

  // Calendario del mes (la semana empieza el lunes)
  const primero = new Date(mes.anio, mes.mes, 1);
  const vacios = (primero.getDay() + 6) % 7;
  const diasMes = new Date(mes.anio, mes.mes + 1, 0).getDate();
  const hoy = hoyISO();
  const cambiarMes = (n: number) =>
    setMes((m) => {
      const d = new Date(m.anio, m.mes + n, 1);
      return { anio: d.getFullYear(), mes: d.getMonth() };
    });
  const alternar = (d: string) => setMarcados((l) => (l.includes(d) ? l.filter((x) => x !== d) : [...l, d]));
  const alternarSemana = (n: number) =>
    setPorSemana((s) => {
      const c = { ...s };
      if (c[n]) delete c[n];
      else c[n] = [...(Object.values(s)[0] ?? ['06:00'])];
      return c;
    });

  const viajeEditable = tipo !== 'urbano' && cargaViajes.data?.find(r => r.documentId === base?.documentId);
  const urbanaEditable = tipo === 'urbano' && cargaUrbanas.data?.find(r => r.documentId === base?.documentId);
  const edicion = viajeEditable ? { viaje: viajeEditable, vuelta: cargaViajes.data?.find(r => r.id === viajeEditable.inversaId) }
    : urbanaEditable ? { urbana: urbanaEditable } : undefined;
  if (editor) {
    return <EmpresaRutas tipoParaSalida={tipo} edicion={editor === 'editar' ? edicion : undefined} onFinRutaParaSalida={ruta => {
      if (ruta) {
        setRutaNueva(ruta);
        setRutaId(ruta.documentId);
        if (editor === 'nueva') setSentido('ida');
      }
      setEditor(null);
    }} />;
  }
  const textoCobro = tipo === 'urbano'
    ? 'El pasajero paga al abordar con tarjeta NFC o código QR.'
    : tipo !== 'extraurbano'
    ? 'El pasajero compra su puesto y presenta el boleto al abordar.'
    : ida && !Number(ida.tarifaBs)
      ? 'Configura la tarifa en bolívares de esta ruta para cobrar a bordo.'
      : 'El pasajero paga al abordar con tarjeta NFC o código QR.';
  const cerrar = () => { if (!crear.isPending) onCerrar(); };
  return (
      <DialogoGestion titulo="titulo-programar-salidas" className={styles.programador} cerrar={cerrar} cerrarAlTocarFondo>
        <div className={styles.modalCabecera}>
          <div>
            <h2 id="titulo-programar-salidas" className={styles.modalTitulo}>Programar salidas</h2>
            <p className={styles.nota}>Elige la ruta y el horario. La salida usará el conductor asignado a la unidad en Flota.</p>
          </div>
          <button type="button" className={styles.cerrar} onClick={cerrar} disabled={crear.isPending} aria-label="Cerrar">✕</button>
        </div>

        <div className={styles.modalCuerpo} inert={crear.isPending} onChange={() => setError(null)}>
          <section className={styles.seccion}>
            <h3 className={styles.rotulo} id="titulo-tipo-salida">Tipo de salida</h3>
            <div className={styles.tiposSalida} role="group" aria-labelledby="titulo-tipo-salida">
              {tipos.map(id => (
                <button key={id} type="button" aria-pressed={tipo === id} onClick={() => {
                  if (id === tipo) return;
                  setTipo(id);
                  setRutaId('');
                  setUnidadId('');
                  setSentido('ida');
                  setError(null);
                }}>
                  <IconoModalidad modalidad={NOMBRE_TIPO_VIAJE[id]} />{TIPOS_SALIDA[id].nombre}
                </button>
              ))}
            </div>
            <p className={styles.nota}>{textoCobro}</p>
          </section>
          <section className={styles.seccion}>
            <div className={styles.encabezadoRuta}>
              <h3 className={styles.rotulo}>Ruta</h3>
              {!esFiscal && <button type="button" className={styles.enlace} onClick={() => { setError(null); setEditor('nueva'); }}>
                {TIPOS_SALIDA[tipo].crear}
              </button>}
            </div>
            {base ? (
              <select className={ui.fieldInput} value={base.documentId} onChange={(e) => { setRutaId(e.target.value); setUnidadId(''); setSentido('ida'); setError(null); }} aria-label="Ruta">
                {visibles.map((r) => (
                  <option key={r.documentId} value={r.documentId}>
                    {nombreRecorrido(r, !!r.inversaId && porId.has(r.inversaId))}{r.codigo && ` · ${r.codigo}`}
                  </option>
                ))}
              </select>
            ) : carga.isLoading ? <SkeletonFilas mensaje="Cargando rutas para programar" filas={2} />
              : carga.isError ? <p className={styles.nota} role="alert">No se pudieron cargar las rutas. <button className={styles.enlace} type="button" onClick={() => void carga.refetch()}>Reintentar</button></p>
              : <p className={styles.sinRutas}>Aún no hay rutas de este tipo en la línea.</p>}
            {base && vuelta && (
              <div className={styles.segmento} role="radiogroup" aria-label="Sentido">
                {([['ida', `${base.origen} → ${base.destino}`], ['vuelta', `${vuelta.origen} → ${vuelta.destino}`]] as const).map(([id, txt]) => (
                  <button key={id} type="button" role="radio" aria-checked={sentido === id} className={sentido === id ? styles.segActivo : ''} onClick={() => setSentido(id)}>
                    {txt}
                  </button>
                ))}
              </div>
            )}
            {ida && punto && <SelectorLugar key={ida.documentId} etiqueta={tipo === 'nacional' ? 'Terminal de salida' : 'Parada de salida'}
              tipo={punto.tipo} ciudad={tipo === 'urbano' ? null : ida.origen} lugarId={origenLugarId}
              nombreActual={punto.nombre} usarOrigenRuta onCambio={lugar => elegirEmbarque(lugar ? { ruta: ida.documentId, lugar } : null)} />}
            {!esFiscal && edicion && faltaPunto && <button type="button" className={styles.enlace}
              onClick={() => setEditor('editar')}>Definir punto de salida en la ruta</button>}
          </section>

          {base && <>
          <section className={styles.seccion}>
            <label className={ui.field}>
              <span className={ui.fieldLabel}>Unidad de la salida</span>
              <select className={ui.fieldInput} value={unidadId} onChange={e => { setUnidadId(e.target.value); setError(null); }}>
                <option value="">Asignar después</option>
                {flota.data?.filter(u => u.estado !== 'fuera_de_servicio').map(u => (
                  <option key={u.documentId} value={u.documentId}>{u.numero} · {u.choferAsignado?.nombre ?? 'Sin conductor'}{u.estado === 'en_mantenimiento' ? ' · En mantenimiento' : ''}</option>
                ))}
              </select>
            </label>
            {flota.isLoading ? <SkeletonFilas mensaje="Cargando unidades disponibles" filas={2} />
              : flota.isError ? <p className={styles.nota} role="alert">No se pudieron cargar las unidades. <button className={styles.enlace} type="button" onClick={() => void flota.refetch()}>Reintentar</button></p>
              : unidad && !unidad.choferAsignado
                ? <p className={styles.aviso} role="status">La unidad {unidad.numero} está sin conductor. Asígnale uno a la unidad para habilitar el turno.</p>
                : !unidad && <p className={styles.nota}>Puedes guardar la salida y asignar la unidad con su conductor antes de partir.</p>}
          </section>
          <section className={styles.seccion}>
            <div className={styles.rotulo}>Cuándo sale</div>
            <div className={styles.segmento} role="radiogroup" aria-label="Cuándo">
              {([['semanal', 'Semanal'], ['calendario', 'Días del calendario'], ['una', 'Una vez']] as const).map(([id, txt]) => (
                <button key={id} type="button" role="radio" aria-checked={cuando === id} className={cuando === id ? styles.segActivo : ''} onClick={() => setCuando(id)}>
                  {txt}
                </button>
              ))}
            </div>

            {cuando === 'una' && (
              <div className={styles.dosColumnas}>
                <Field label="Fecha" type="date" min={hoy} value={dia} onChange={(e) => setDia(e.target.value)} />
                <div>
                  <span className={ui.fieldLabel}>Horas de salida</span>
                  <Horas valor={generales} onCambio={setGenerales} etiqueta="Salida" />
                </div>
              </div>
            )}

            {cuando === 'semanal' && (
              <>
                <div className={styles.semana} role="group" aria-label="Días de la semana">
                  {SEMANA.map(([n, l, nombre]) => (
                    <button key={n} type="button" aria-pressed={semana.includes(n)} title={nombre} className={semana.includes(n) ? styles.semanaActivo : ''} onClick={() => alternarSemana(n)}>
                      {l}
                    </button>
                  ))}
                </div>
                {semana.length > 0 && (
                  <div className={styles.tablaHoras}>
                    {SEMANA.filter(([n]) => semana.includes(n)).map(([n, , nombre]) => (
                      <div key={n} className={styles.filaHoras}>
                        <span className={styles.filaDia}>Todos los {nombre.toLowerCase()}{nombre.endsWith('s') ? '' : 's'}</span>
                        <Horas valor={porSemana[n]} onCambio={(h) => setPorSemana((s) => ({ ...s, [n]: h }))} etiqueta={nombre} />
                      </div>
                    ))}
                  </div>
                )}
                <div className={styles.dosColumnas}>
                  <Field label="Desde" type="date" min={hoy} value={desde} onChange={(e) => setDesde(e.target.value)} />
                  <Field label="Hasta" type="date" min={desde} value={hasta} onChange={(e) => setHasta(e.target.value)} />
                </div>
              </>
            )}

            {cuando === 'calendario' && (
              <>
                <div className={styles.calendario}>
                  <div className={styles.calMes}>
                    <button type="button" onClick={() => cambiarMes(-1)} aria-label="Mes anterior">‹</button>
                    <span>{MESES[mes.mes]} {mes.anio}</span>
                    <button type="button" onClick={() => cambiarMes(1)} aria-label="Mes siguiente">›</button>
                  </div>
                  <div className={styles.calGrilla}>
                    {SEMANA.map(([n, l]) => <span key={n} className={styles.calDiaSemana}>{l}</span>)}
                    {Array.from({ length: vacios }, (_, i) => <span key={`v${i}`} />)}
                    {Array.from({ length: diasMes }, (_, i) => {
                      const d = isoDia(new Date(mes.anio, mes.mes, i + 1));
                      const propias = porDia[d];
                      return (
                        <button
                          key={d}
                          type="button"
                          disabled={d < hoy}
                          aria-pressed={marcados.includes(d)}
                          className={`${styles.calDia} ${marcados.includes(d) ? styles.calMarcado : ''} ${d === hoy ? styles.calHoy : ''}`}
                          onClick={() => alternar(d)}
                          title={marcados.includes(d) ? `Sale a las ${limpias(propias ?? generales).join(', ')}` : undefined}
                        >
                          {i + 1}
                          {marcados.includes(d) && propias && <i className={styles.calPropia} aria-hidden />}
                        </button>
                      );
                    })}
                  </div>
                  <div className={styles.calPie}>
                    <span>{marcados.length ? `${marcados.length} día${marcados.length === 1 ? '' : 's'} marcado${marcados.length === 1 ? '' : 's'} · el punto indica hora propia` : 'Toca los días en que sale'}</span>
                    {marcados.length > 0 && <button type="button" className={styles.enlace} onClick={() => { setMarcados([]); setPorDia({}); }}>Quitar todos</button>}
                  </div>
                </div>
                <div className={styles.filaHoras}>
                  <span className={styles.filaDia}>Hora general</span>
                  <Horas valor={generales} onCambio={setGenerales} etiqueta="Hora general" />
                </div>
                {marcados.length > 0 && (
                  <div className={styles.tablaHoras}>
                    {[...marcados].sort().map((d) => (
                      <div key={d} className={styles.filaHoras}>
                        <span className={styles.filaDia}>{fechaCorta(`${d}T12:00:00`)}</span>
                        {porDia[d] ? (
                          <>
                            <Horas valor={porDia[d]} onCambio={(h) => setPorDia((m) => ({ ...m, [d]: h }))} etiqueta={d} />
                            <button type="button" className={styles.enlaceSuave} onClick={() => setPorDia((m) => { const c = { ...m }; delete c[d]; return c; })}>usar la general</button>
                          </>
                        ) : (
                          <>
                            <span className={styles.horasGenerales}>{limpias(generales).join(' · ') || '—'}</span>
                            <button type="button" className={styles.enlace} onClick={() => setPorDia((m) => ({ ...m, [d]: [...generales] }))}>cambiar</button>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

          </section>

          {tipo !== 'nacional' && <section className={styles.seccion}>
            <DuracionTurno horas={horasTurno} cambiar={setHorasTurno} salida={salidas.length === 1 ? salidas[0].fechaHoraSalida : undefined} />
          </section>}
          {tipo === 'nacional' && unidad && <p className={styles.nota}>La llegada estimada se usa para programar. El conductor debe cerrar el turno anterior antes de iniciar otro.</p>}

          {tipo !== 'urbano' && <section className={styles.seccion}>
            <div className={styles.dosColumnas}>
              {terminalId && <SelectorRampa key={terminalId} terminalId={terminalId} rampaId={rampaId}
                onCambio={valor => setRampa(valor ? { terminalId, id: valor.id } : null)} />}
              <label className={styles.check} style={{ alignSelf: 'end', paddingBottom: 10 }}>
                <input type="checkbox" checked={sinPasajeros} onChange={(e) => setSinPasajeros(e.target.checked)} />
                <span>
                  Sin pasajeros
                  <small>Viaja vacío: no sale a la venta</small>
                </span>
              </label>
            </div>
          </section>}

          {salidas.length > 0 && (
            <section className={styles.seccion}>
              <div className={styles.rotulo}>Se van a programar · {salidas.length}</div>
              <div className={styles.vista}>
                {salidas.slice(0, 30).map((s, i) => (
                  <span key={i}>{fechaCorta(s.fechaHoraSalida)} · {horaDe(s.fechaHoraSalida)}
                    {duracionTurnoMin && duracionValida(duracionTurnoMin) ? ' → ' + horaLimiteVenezuela(new Date(Date.parse(s.fechaHoraSalida) + duracionTurnoMin * 60_000).toISOString()) : ''}
                  </span>
                ))}
                {salidas.length > 30 && <span className={styles.vistaMas}>y {salidas.length - 30} más</span>}
              </div>
            </section>
          )}
          </>}
        </div>

        <div className={styles.modalPie}>
          <div className={styles.resumen}>
            {error ? <span className={styles.error} role="alert">{error}</span> : pista ? <span>{base && pista}</span> : (
              <span>
                <strong>{salidas.length} salida{salidas.length === 1 ? '' : 's'}</strong>
                {ida ? ` · ${nombreRecorrido(ida)}` : ''}
                {pasadas > 0 ? ` · se saltan ${pasadas} que ya pasaron` : ''}
              </span>
            )}
          </div>
          <button type="button" className={ui.btnSecondary} disabled={crear.isPending} onClick={cerrar}>Cancelar</button>
          {base && <button type="button" className={ui.btnPrimary} disabled={Boolean(pista) || crear.isPending} onClick={() => { setError(null); crear.mutate(); }}>
            {crear.isPending ? 'Programando…' : salidas.length ? `Programar ${salidas.length} salida${salidas.length === 1 ? '' : 's'}` : 'Programar salidas'}
          </button>}
        </div>
      </DialogoGestion>
  );
}
