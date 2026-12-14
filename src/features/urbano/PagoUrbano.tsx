import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getUnidadUrbana, getWallet, pagarPasajeUrbano, type ReciboUrbano } from '../../lib/api/endpoints';
import { ApiError, esSinConexion } from '../../lib/api/client';
import { hora } from '../../lib/time';
import { useAuth } from '../../stores/auth';
import { useSeo } from '../../lib/seo';
import { bolivares as bs, modoTarifaDe, precioTramo, type TipoPasaje } from '../../lib/urbano';
import { Letrero } from '../../components/ui/Letrero';
import { Skeleton } from '../../components/ui/Skeleton';
import { IconoNav } from '../../app/iconos';
import { PantallaPago } from '../cuenta/PantallaPago';
import css from '../cuenta/PagoPasajero.module.css';
import ui from '../../components/ui/ui.module.css';

type Intento = { unidadId: string; clave: string; creadoEn: number; seleccion: Parameters<typeof pagarPasajeUrbano>[2] };
// La API conserva la respuesta de una clave de idempotencia durante siete días.
const VIGENCIA_REINTENTO = 7 * 24 * 60 * 60 * 1000;
const MAX_PASAJES_POR_COMPRA = 10;
const textoPasajes = (cantidad: number) => cantidad === 1 ? '1 pasaje' : `${cantidad} pasajes`;

function leerIntento(valor: string | null, unidadId: string): Intento | null {
  if (!valor) return null;
  const pago = JSON.parse(valor) as Intento | null;
  return pago?.unidadId === unidadId && typeof pago.clave === 'string' && Number.isFinite(pago.creadoEn)
    && Number.isFinite(pago.seleccion?.montoEsperadoBs) ? pago : null;
}

function leerPendiente(clave: string, unidadId: string, claveAnterior: string) {
  try {
    const compartido = leerIntento(localStorage.getItem(clave), unidadId);
    if (compartido) return compartido;
  } catch { /* El navegador puede bloquear el almacenamiento compartido. */ }
  try {
    return leerIntento(sessionStorage.getItem(claveAnterior), unidadId);
  } catch {
    return null;
  }
}

/** Pago del pasajero al escanear el QR de una unidad en servicio. */
export default function PagoUrbano() {
  const { unidadId } = useParams<{ unidadId: string }>();
  const usuarioId = useAuth(s => s.usuario?.id);
  const [query] = useSearchParams();
  const terminal = query.get('terminal');
  const turnoQr = query.get('turno');
  const clavePendiente = 'bel-pago-urbano:' + usuarioId + ':' + unidadId;
  return <DetallePago key={JSON.stringify([clavePendiente, turnoQr, terminal])}
    unidadId={unidadId!} clavePendiente={clavePendiente} turnoQr={turnoQr} terminal={terminal}/>;
}

function DetallePago({ unidadId, clavePendiente, turnoQr, terminal }: {
  unidadId: string; clavePendiente: string; turnoQr: string | null; terminal: string | null;
}) {
  const claveAnterior = clavePendiente + (terminal ? ':' + terminal : '');
  useSeo('Pagar pasaje — Butaca En Línea', undefined, { noindex: true });
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const usuario = useAuth((s) => s.usuario);
  const guardado = location.state?.reciboUrbano as { clavePendiente: string; recibo: ReciboUrbano } | undefined;
  const reciboEnHistorial = guardado?.clavePendiente === clavePendiente ? guardado.recibo : undefined;
  const [intento, setIntento] = useState<Intento | null>(() => leerPendiente(clavePendiente, unidadId, claveAnterior));
  const consultaImporte = !intento && !reciboEnHistorial?.pagado;
  const enviando = useRef(false);
  const enPantalla = useRef(false);
  useEffect(() => {
    enPantalla.current = true;
    return () => { enPantalla.current = false; };
  }, []);
  const [qrCaducado, setQrCaducado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Pagar exige internet (decisión de negocio): sin conexión no se ofrece y se dice por qué
  const [enLinea, setEnLinea] = useState(() => navigator.onLine);
  useEffect(() => {
    const cambiar = () => setEnLinea(navigator.onLine);
    window.addEventListener('online', cambiar);
    window.addEventListener('offline', cambiar);
    return () => {
      window.removeEventListener('online', cambiar);
      window.removeEventListener('offline', cambiar);
    };
  }, []);

  const { data: info, isLoading, isError, error: errorInfo, refetch: reintentarInfo } = useQuery({
    queryKey: ['unidad-urbana', unidadId, usuario?.id],
    queryFn: () => getUnidadUrbana(unidadId!),
    enabled: Boolean(unidadId) && consultaImporte,
    retry: false,
    // Re-chequeo suave: si la buseta inicia su jornada mientras la pantalla
    // está abierta, el botón de pago aparece solo
    refetchInterval: 10_000,
  });
  const { data: wallet } = useQuery({
    queryKey: ['wallet', usuario?.id],
    queryFn: getWallet,
    enabled: usuario?.role?.type === 'cliente' && consultaImporte,
    staleTime: 0,
    refetchInterval: 20_000,
  });

  // Con tarifa por tramos el pasajero dice desde dónde hasta dónde va; el precio sale de ahí
  const ruta = info?.ruta ?? null;
  const modo = ruta ? modoTarifaDe(ruta) : null;
  const porTramos = modo === 'tramos';
  const [tipo, setTipo] = useState<TipoPasaje | null>(null);
  const [cantidad, setCantidad] = useState(1);
  const [desde, setDesde] = useState<number | null>(null);
  const [hasta, setHasta] = useState<number | null>(null);
  useEffect(() => {
    setTipo(null);
    setDesde(porTramos && ruta ? ruta.paradaSugerida ?? ruta.paradas[0]?.orden ?? null : null);
    setHasta(porTramos && ruta ? ruta.paradas[ruta.paradas.length - 1]?.orden ?? null : null);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info?.turnoId, ruta?.documentId, modo]);
  const nombreParada = (orden: number | null) => ruta?.paradas.find((p) => p.orden === orden)?.nombre ?? '';
  const tramoListo = desde !== null && hasta !== null && desde !== hasta && nombreParada(desde) && nombreParada(hasta);
  let precioBs: number | null = ruta?.tarifaBs ?? null;
  if (ruta && porTramos) precioBs = tramoListo
    ? precioTramo(ruta.tramos, ruta.tarifaBs, ruta.paradas.map(p => p.orden), desde!, hasta!, Boolean(ruta.circuito)) : null;
  if (ruta && modo === 'corto_largo') precioBs = tipo === 'corto' ? ruta.tarifaCortaBs ?? null : tipo === 'largo' ? ruta.tarifaLargaBs ?? null : null;

  const totalBs = precioBs == null ? null : Math.round(precioBs * cantidad * 100) / 100;
  const saldoInsuficiente = wallet != null && totalBs != null && wallet.saldoBs < totalBs;

  function cambiarCantidad(nueva: number) {
    setCantidad(nueva);
    setError(null);
  }

  // Si la respuesta se pierde, incluso el reintento manual repite la misma operación.
  function guardarIntento(pago: Intento) {
    setIntento(pago);
    // Un nuevo escaneo desde la cámara puede abrir otra pestaña o traer un QR nuevo de la misma unidad.
    try {
      localStorage.setItem(clavePendiente, JSON.stringify(pago));
    } catch {
      try { sessionStorage.setItem(claveAnterior, JSON.stringify(pago)); } catch { /* Disponible en memoria. */ }
    }
  }
  function quitarIntento(pago: Intento) {
    setIntento(null);
    try {
      if (leerIntento(localStorage.getItem(clavePendiente), unidadId)?.clave === pago.clave) localStorage.removeItem(clavePendiente);
    } catch { /* Disponible en memoria. */ }
    try {
      const claveSesion = clavePendiente + (pago.seleccion.terminal ? ':' + pago.seleccion.terminal : '');
      for (const clave of new Set([claveSesion, claveAnterior])) {
        if (leerIntento(sessionStorage.getItem(clave), unidadId)?.clave === pago.clave) sessionStorage.removeItem(clave);
      }
    } catch { /* Disponible en memoria. */ }
  }
  const pagar = useMutation({
    mutationFn: async (solicitud: Intento) => {
      const recibo = await pagarPasajeUrbano(solicitud.unidadId, solicitud.clave, solicitud.seleccion);
      if (recibo?.pagado !== true || !Number.isFinite(recibo.tarifaBs) || !Number.isFinite(recibo.saldoBs) ||
          (recibo.cantidad ?? 1) !== (solicitud.seleccion.cantidad ?? 1) ||
          (recibo.totalBs ?? recibo.tarifaBs) !== solicitud.seleccion.montoEsperadoBs) {
        throw new ApiError(502, 'respuesta_no_confirmada');
      }
      return recibo;
    },
    networkMode: 'always',
    retry: (n, e) => navigator.onLine && esSinConexion(e) && n < 1,
    onSuccess: (recibo, solicitud) => {
      // Conservar el comprobante en esta entrada del historial incluso al actualizar la página.
      if (useAuth.getState().usuario?.id === usuario?.id && window.location.pathname + window.location.search === location.pathname + location.search) {
        void navigate(location.pathname + location.search, { replace: true, state: { reciboUrbano: { clavePendiente, recibo } } });
      }
      quitarIntento(solicitud);
      void queryClient.invalidateQueries({ queryKey: ['wallet'] });
      void queryClient.invalidateQueries({ queryKey: ['mis-pasajes'] });
    },
    onError: (e, solicitud) => {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500
          && ![401, 408, 429].includes(e.status) && e.code !== 'operacion_en_curso') quitarIntento(solicitud);
      if (e instanceof ApiError && ['tarifa_cambiada', 'ruta_cambiada', 'tipo_pasaje_requerido', 'tipo_pasaje_invalido'].includes(e.code)) {
        setError('Cambió la tarifa o la ruta. Revisa el pasaje y confirma el importe actualizado.');
        setTipo(null);
        void reintentarInfo();
      } else if (e instanceof ApiError && e.code === 'saldo_insuficiente') {
        const d = e.details as { saldoBs?: number; requeridoBs?: number };
        setError(`Te faltan ${bs(Math.max(0, (d?.requeridoBs ?? solicitud.seleccion.montoEsperadoBs) - (d?.saldoBs ?? 0)))} de saldo.`);
      } else if (e instanceof ApiError && ['cantidad_invalida', 'total_fuera_de_rango'].includes(e.code)) {
        setError('Ajusta la cantidad de pasajes.');
      } else if (e instanceof ApiError && e.code === 'servicio_cambiado' && turnoQr === null && terminal === null) {
        setError('Cambió el turno de esta unidad. Revisa el servicio y el importe antes de volver a pagar.');
        setTipo(null);
        void reintentarInfo();
      } else if (e instanceof ApiError && ['qr_utilizado', 'qr_vencido', 'qr_invalido', 'servicio_cambiado'].includes(e.code)) {
        if ((solicitud.seleccion.terminal ?? null) === terminal && (turnoQr === null || solicitud.seleccion.turnoId === turnoQr)) {
          setQrCaducado(true);
        } else {
          setError('El intento anterior ya no se puede completar. Revisa el pasaje del nuevo código.');
          void reintentarInfo();
        }
      } else if (e instanceof ApiError && e.code === 'tramo_requerido') {
        setError('Dinos desde qué parada hasta cuál vas para calcular tu pasaje.');
        queryClient.invalidateQueries({ queryKey: ['unidad-urbana', unidadId] });
      } else if (e instanceof ApiError && e.code === 'buseta_fuera_de_servicio') {
        setError('Esta buseta acaba de salir de servicio. Pregúntale al colector.');
        queryClient.invalidateQueries({ queryKey: ['unidad-urbana', unidadId] });
      } else if (esSinConexion(e)) {
        setError('Se perdió la conexión. Reintenta para confirmar este mismo pago.');
      } else {
        setError(e instanceof ApiError && (e.status >= 500 || e.code === 'operacion_en_curso' || [408, 429].includes(e.status))
          ? 'El servicio aún no ha confirmado el resultado. Consulta el mismo pago.'
          : 'No se pudo procesar el pago. Intenta de nuevo.');
      }
    },
  });

  async function confirmarPago() {
    if (pagar.isPending || enviando.current || pagar.data?.pagado || reciboEnHistorial?.pagado) return;
    setError(null);
    if (intento) {
      if (Date.now() - intento.creadoEn >= VIGENCIA_REINTENTO) {
        quitarIntento(intento);
        navigate('/cuenta/saldo');
        return;
      }
      pagar.mutate(intento);
      return;
    }
    if (!info?.enServicio || !info.turnoId || !ruta || totalBs == null || totalBs <= 0 || saldoInsuficiente) return;
    const seleccion = { turnoId: turnoQr ?? info.turnoId,
      ...(terminal !== null ? { terminal } : {}), montoEsperadoBs: totalBs, rutaId: ruta.documentId,
      ...(cantidad > 1 && { cantidad }),
      ...(modo === 'corto_largo' && tipo ? { tipoPasaje: tipo } : {}),
      ...(porTramos && desde !== null && hasta !== null ? { desdeOrden: desde, hastaOrden: hasta } : {}) };
    const preparar = () => {
      if (!enPantalla.current) return;
      const previo = leerPendiente(clavePendiente, unidadId, claveAnterior);
      if (previo) {
        setIntento(previo);
        return;
      }
      const nuevo = { unidadId, clave: crypto.randomUUID(), creadoEn: Date.now(), seleccion };
      guardarIntento(nuevo);
      pagar.mutate(nuevo);
    };
    enviando.current = true;
    try {
      if (navigator.locks) await navigator.locks.request(clavePendiente, preparar);
      else preparar();
    } finally {
      enviando.current = false;
    }
  }

  const r = pagar.data ?? reciboEnHistorial;
  if (r?.pagado) {
    const comprados = r.cantidad ?? 1;
    return (
      <PantallaPago compacto finalizado titulo={comprados === 1 ? 'Pasaje pagado' : `${comprados} pasajes pagados`}>
        <section className={css.reciboPasaje} aria-label="Comprobante del pasaje">
          <div className={css.reciboTotal}>
            <span className={css.marcaConfirmado} aria-hidden="true">✓</span>
            <div><p>Total pagado</p><strong className={css.importe}>{bs(r.totalBs ?? r.tarifaBs)}</strong></div>
          </div>
          <div className={css.detalleUnidad}>
            <strong>{r.ruta}{r.tipoPasaje ? ' · ' + r.tipoPasaje : ''}</strong>
            <p>{r.linea} · Unidad {r.unidad} · {hora(r.hora)}</p>
            {r.desde && r.hasta && <p>{r.desde.nombre} → {r.hasta.nombre}</p>}
            {r.pagoId && <small>Referencia · {r.pagoId}</small>}
          </div>
          <p className={css.saldoPasaje}><span>{r.saldoActualizado ? 'Saldo actual' : 'Saldo restante'}</span><strong>{bs(r.saldoBs)}</strong></p>
        </section>
      </PantallaPago>
    );
  }

  if (intento) {
    const vencido = Date.now() - intento.creadoEn >= VIGENCIA_REINTENTO;
    return (
      <PantallaPago compacto procesando={pagar.isPending} titulo={pagar.isPending ? 'Procesando tu pago' : vencido ? 'Consulta el movimiento' : 'Confirma tu pago'}>
        <div className={css.panel}>
          <strong>{textoPasajes(intento.seleccion.cantidad ?? 1)} · {bs(intento.seleccion.montoEsperadoBs)}</strong>
          {!pagar.isPending && error && <p role="alert">{error}</p>}
          {!pagar.isPending && <p>{vencido ? 'Ha pasado una semana desde este pago. Revisa los movimientos de tu saldo.' : 'La respuesta quedó pendiente. Confirma el mismo pago para recibir tu comprobante.'}</p>}
          <button className={ui.btnPrimary} disabled={(!enLinea && !vencido) || pagar.isPending} onClick={confirmarPago}>
            {pagar.isPending ? 'Pagando…' : vencido ? 'Ver mi saldo' : enLinea ? 'Confirmar el mismo pago' : 'Conéctate para confirmar'}
          </button>
          {!pagar.isPending && !vencido && <Link className={ui.btnSecondary} to="/cuenta/saldo">Consultar mis movimientos</Link>}
        </div>
      </PantallaPago>
    );
  }

  if (qrCaducado || (terminal !== null && (!terminal || !turnoQr)) || turnoQr === '' ||
      (turnoQr && info?.turnoId !== undefined && info.turnoId !== turnoQr)) {
    return <PantallaPago compacto titulo="Escanea el QR vigente"><div className={css.panel}>
      <p>Este código ya no permite pagar. Pide al conductor el QR actual de la unidad.</p>
      <Link className={ui.btnPrimary} to="/pagar">Escanear otro código</Link>
    </div></PantallaPago>;
  }

  if (!info) {
    const noExiste = errorInfo instanceof ApiError && errorInfo.status === 404;
    return (
      <PantallaPago compacto titulo="Pagar pasaje">
        <div className={css.panel} role="status">
          {!enLinea ? 'Conéctate a internet para pagar.' : isLoading ? <div aria-label="Cargando el pasaje" aria-busy="true" className={css.cargaPasaje}>
            <Skeleton ancho="65%" alto={18} /><Skeleton ancho="42%" /><Skeleton alto={84} />
          </div>
            : noExiste ? 'Este código no corresponde a una buseta activa. Pide ayuda al colector.' : 'No pudimos consultar la unidad. Vuelve a intentar.'}
          {enLinea && isError && !noExiste && <button className={ui.btnPrimary} onClick={() => void reintentarInfo()}>Intentar de nuevo</button>}
        </div>
      </PantallaPago>
    );
  }

  if (!info.enServicio || !info.turnoId || !info.ruta) {
    return (
      <PantallaPago compacto titulo={'Unidad ' + info.unidad.numero} sub={info.linea.nombre}>
        <div className={css.panel}>
          <h2>Buseta fuera de servicio</h2>
          <p>El pago se habilita al iniciar el turno.</p>
        </div>
      </PantallaPago>
    );
  }

  const accion = !usuario ? (
    <button className={ui.btnPrimary} onClick={() => navigate(`/ingresar?next=${encodeURIComponent(location.pathname + location.search)}`)}>Ingresar para pagar</button>
  ) : usuario.role?.type === 'cliente' ? (
    <button className={ui.btnPrimary} disabled={!enLinea || pagar.isPending || totalBs == null || totalBs <= 0 || saldoInsuficiente} onClick={confirmarPago}>
      {enLinea ? `Pagar ${textoPasajes(cantidad)}` : 'Conéctate para pagar'}
    </button>
  ) : null;
  return (
    <PantallaPago compacto accion={accion} titulo="Pagar pasaje">
      <div className={css.compraPasaje}>
        <section className={css.identidadUnidad} aria-label="Unidad">
          <span className={css.iconoUnidad}><IconoNav id="flota" size={24} /></span>
          <div className={css.detalleUnidad}>
            <h2>{info.ruta.nombre}</h2>
            <p>{info.linea.nombre} · Unidad {info.unidad.numero}</p>
            {!!info.ruta.letreros?.length && <Letrero letreros={info.ruta.letreros} />}
          </div>
        </section>
        {modo === 'corto_largo' && (
          <fieldset className={css.tarifas}>
            <legend>Tipo de pasaje</legend>
            <div className={css.opciones}>
              {([['corto', 'Corto', info.ruta.tarifaCortaBs], ['largo', 'Largo', info.ruta.tarifaLargaBs]] as const).map(([valor, nombre, monto]) => (
                <button key={valor} type="button" aria-pressed={tipo === valor} disabled={monto == null || monto <= 0}
                  className={ui.btnSecondary} onClick={() => { setError(null); setTipo(valor); }}>
                  {nombre}<strong>{monto != null ? bs(monto) : 'Sin tarifa'}</strong>
                </button>
              ))}
            </div>
          </fieldset>
        )}
        {porTramos && (
          <div className={css.opciones}>
            <label className={ui.field}><span className={ui.fieldLabel}>Me subo en</span>
              <select className={ui.fieldInput} value={desde ?? ''} onChange={e => { setDesde(Number(e.target.value)); setError(null); }}>
                {info.ruta.paradas.map(p => <option key={p.orden} value={p.orden}>{p.nombre}</option>)}
              </select>
            </label>
            <label className={ui.field}><span className={ui.fieldLabel}>Me bajo en</span>
              <select className={ui.fieldInput} value={hasta ?? ''} onChange={e => { setHasta(Number(e.target.value)); setError(null); }}>
                {info.ruta.paradas.map(p => <option key={p.orden} value={p.orden}>{p.nombre}</option>)}
              </select>
            </label>
            {desde !== null && hasta !== null && desde === hasta && <p>Elige una parada distinta para bajarte.</p>}
            {info.ruta.circuito && desde !== null && hasta !== null && hasta < desde && <p>La buseta pasa por el origen antes de llegar a {nombreParada(hasta)}.</p>}
          </div>
        )}
        <section className={css.resumenPasaje} aria-label="Resumen del pago">
          <div className={css.selectorPasajes}>
            <div><strong>Pasajes</strong>{precioBs != null && <small>{bs(precioBs)} por pasaje</small>}</div>
            <div className={css.cantidadPasajes} role="group" aria-label="Cantidad de pasajes">
              <button type="button" aria-label="Quitar un pasaje" disabled={cantidad <= 1} onClick={() => cambiarCantidad(cantidad - 1)}>−</button>
              <output aria-label="Pasajes seleccionados">{cantidad}</output>
              <button type="button" aria-label="Agregar un pasaje" disabled={cantidad >= MAX_PASAJES_POR_COMPRA}
                onClick={() => cambiarCantidad(cantidad + 1)}>+</button>
            </div>
          </div>
          <div className={css.totalPasaje} aria-live="polite">
            <span>Total a pagar</span><strong className={css.importe}>{totalBs != null ? bs(totalBs) : '—'}</strong>
          </div>
          {wallet && <p className={css.saldoPasaje}><span>Saldo disponible</span><strong>{bs(wallet.saldoBs)}</strong></p>}
        </section>
        {usuario && usuario.role?.type !== 'cliente' && <p>Para pagar necesitas una cuenta de pasajero.</p>}
        {saldoInsuficiente && !error && <div className={css.error} role="status">
          Saldo insuficiente. <Link to="/cuenta/saldo">Recargar saldo</Link>
        </div>}
        {error && <div className={css.error} role="alert">{error}{' '}
          {pagar.error instanceof ApiError && pagar.error.code === 'saldo_insuficiente' && <Link to="/cuenta/saldo">Recargar saldo</Link>}
        </div>}
      </div>
    </PantallaPago>
  );
}
