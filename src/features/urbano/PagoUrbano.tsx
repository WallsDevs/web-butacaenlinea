import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getUnidadUrbana, getWallet, pagarPasajeUrbano } from '../../lib/api/endpoints';
import { ApiError, esSinConexion } from '../../lib/api/client';
import { hora } from '../../lib/time';
import { useAuth } from '../../stores/auth';
import { useSeo } from '../../lib/seo';
import { bolivares as bs, modoTarifaDe, precioTramo, type TipoPasaje } from '../../lib/urbano';
import { Letrero } from '../../components/ui/Letrero';
import { PaginaPasajero } from '../cuenta/CuentaLayout';
import css from '../cuenta/PagoPasajero.module.css';
import ui from '../../components/ui/ui.module.css';

type Intento = { unidadId: string; clave: string; creadoEn: number; seleccion: Parameters<typeof pagarPasajeUrbano>[2] };
// La API conserva la respuesta de una clave de idempotencia durante siete días.
const VIGENCIA_REINTENTO = 7 * 24 * 60 * 60 * 1000;

function leerPendiente(clave: string, unidadId: string): Intento | null {
  try {
    const pago = JSON.parse(sessionStorage.getItem(clave) ?? 'null') as Intento | null;
    if (pago?.unidadId === unidadId && typeof pago.clave === 'string' && Number.isFinite(pago.creadoEn) && Number.isFinite(pago.seleccion?.montoEsperadoBs)) return pago;
  } catch { /* El navegador puede desactivar el almacenamiento. */ }
  return null;
}

/** Pago del pasajero al escanear el QR de una unidad en servicio. */
export default function PagoUrbano() {
  const { unidadId } = useParams<{ unidadId: string }>();
  const usuarioId = useAuth(s => s.usuario?.id);
  const [query] = useSearchParams();
  const conTerminal = query.has('terminal') || query.has('turno');
  const terminal = conTerminal ? { terminal: query.get('terminal') ?? '', turnoId: query.get('turno') ?? '' } : undefined;
  const clavePendiente = 'bel-pago-urbano:' + usuarioId + ':' + unidadId + (terminal ? ':' + terminal.terminal : '');
  return <DetallePago key={clavePendiente} unidadId={unidadId!} clavePendiente={clavePendiente} terminal={terminal}/>;
}

function DetallePago({ unidadId, clavePendiente, terminal }: { unidadId: string; clavePendiente: string; terminal?: { terminal: string; turnoId: string } }) {
  useSeo('Pagar pasaje — Butaca En Línea', undefined, { noindex: true });
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const usuario = useAuth((s) => s.usuario);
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
    queryKey: ['unidad-urbana', unidadId],
    queryFn: () => getUnidadUrbana(unidadId!),
    enabled: Boolean(unidadId),
    retry: false,
    // Re-chequeo suave: si la buseta inicia su jornada mientras la pantalla
    // está abierta, el botón de pago aparece solo
    refetchInterval: 10_000,
  });
  const { data: wallet } = useQuery({
    queryKey: ['wallet', usuario?.id],
    queryFn: getWallet,
    enabled: Boolean(usuario),
  });

  // Con tarifa por tramos el pasajero dice desde dónde hasta dónde va; el precio sale de ahí
  const ruta = info?.ruta ?? null;
  const modo = ruta ? modoTarifaDe(ruta) : null;
  const porTramos = modo === 'tramos';
  const [tipo, setTipo] = useState<TipoPasaje | null>(null);
  const [desde, setDesde] = useState<number | null>(null);
  const [hasta, setHasta] = useState<number | null>(null);
  useEffect(() => {
    setTipo(null);
    setDesde(porTramos && ruta ? ruta.paradaSugerida ?? ruta.paradas[0]?.orden ?? null : null);
    setHasta(porTramos && ruta ? ruta.paradas[ruta.paradas.length - 1]?.orden ?? null : null);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ruta?.documentId, modo]);
  const nombreParada = (orden: number | null) => ruta?.paradas.find((p) => p.orden === orden)?.nombre ?? '';
  const tramoListo = desde !== null && hasta !== null && desde !== hasta && nombreParada(desde) && nombreParada(hasta);
  let precioBs: number | null = ruta?.tarifaBs ?? null;
  if (ruta && porTramos) precioBs = tramoListo
    ? precioTramo(ruta.tramos, ruta.tarifaBs, ruta.paradas.map(p => p.orden), desde!, hasta!, Boolean(ruta.circuito)) : null;
  if (ruta && modo === 'corto_largo') precioBs = tipo === 'corto' ? ruta.tarifaCortaBs ?? null : tipo === 'largo' ? ruta.tarifaLargaBs ?? null : null;

  // Si la respuesta se pierde, incluso el reintento manual repite la misma operación.
  const [intento, setIntento] = useState<Intento | null>(() => leerPendiente(clavePendiente, unidadId));
  function guardarIntento(pago: Intento | null) {
    setIntento(pago);
    try {
      if (pago) sessionStorage.setItem(clavePendiente, JSON.stringify(pago));
      else sessionStorage.removeItem(clavePendiente);
    } catch { /* El reintento sigue disponible en memoria. */ }
  }
  const pagar = useMutation({
    mutationFn: (solicitud: Intento) => pagarPasajeUrbano(solicitud.unidadId, solicitud.clave, solicitud.seleccion),
    // Sin respuesta del servidor se reintenta solo: con la misma clave no hay cobro doble
    retry: (n, e) => esSinConexion(e) && n < 2,
    onSuccess: () => {
      guardarIntento(null);
      void queryClient.invalidateQueries({ queryKey: ['wallet'] });
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500
          && ![401, 408, 429].includes(e.status) && e.code !== 'operacion_en_curso') guardarIntento(null);
      if (e instanceof ApiError && ['tarifa_cambiada', 'ruta_cambiada', 'tipo_pasaje_requerido', 'tipo_pasaje_invalido'].includes(e.code)) {
        setError('Cambió la tarifa o la ruta. Revisa el pasaje y confirma el importe actualizado.');
        setTipo(null);
        void reintentarInfo();
      } else if (e instanceof ApiError && e.code === 'saldo_insuficiente') {
        const d = e.details as { saldoBs?: number; requeridoBs?: number };
        setError(`Saldo insuficiente: tienes ${bs(d.saldoBs ?? 0)} y el pasaje es ${bs(d.requeridoBs ?? 0)}. Recarga tu saldo.`);
      } else if (e instanceof ApiError && ['qr_utilizado', 'qr_vencido', 'qr_invalido', 'servicio_cambiado'].includes(e.code)) {
        setError('Este QR ya no está disponible. Escanea uno nuevo en la tablet.');
      } else if (e instanceof ApiError && e.code === 'tramo_requerido') {
        setError('Dinos desde qué parada hasta cuál vas para calcular tu pasaje.');
        queryClient.invalidateQueries({ queryKey: ['unidad-urbana', unidadId] });
      } else if (e instanceof ApiError && e.code === 'buseta_fuera_de_servicio') {
        setError('Esta buseta acaba de salir de servicio. Pregúntale al colector.');
        queryClient.invalidateQueries({ queryKey: ['unidad-urbana', unidadId] });
      } else if (esSinConexion(e)) {
        setError('Se perdió la conexión. Reintenta para confirmar este mismo pago.');
      } else {
        setError('No se pudo procesar el pago. Intenta de nuevo.');
      }
    },
  });

  function confirmarPago() {
    if (pagar.isPending) return;
    setError(null);
    if (intento) {
      if (Date.now() - intento.creadoEn >= VIGENCIA_REINTENTO) {
        guardarIntento(null);
        navigate('/cuenta/saldo');
        return;
      }
      pagar.mutate(intento);
      return;
    }
    if (!ruta || precioBs == null || precioBs <= 0) return;
    const seleccion = { ...terminal, montoEsperadoBs: precioBs, rutaId: ruta.documentId,
      ...(modo === 'corto_largo' && tipo ? { tipoPasaje: tipo } : {}),
      ...(porTramos && desde !== null && hasta !== null ? { desdeOrden: desde, hastaOrden: hasta } : {}) };
    const nuevo = { unidadId, clave: crypto.randomUUID(), creadoEn: Date.now(), seleccion };
    guardarIntento(nuevo);
    pagar.mutate(nuevo);
  }

  if (pagar.isSuccess) {
    const r = pagar.data;
    return (
      <PaginaPasajero titulo="Pasaje pagado">
        <div className={css.columnas}>
          <section className={css.confirmado} aria-label="Comprobante del pasaje">
            <strong className={css.importe}>{bs(r.tarifaBs)}</strong>
            <p>{r.linea} · Unidad {r.unidad} · {hora(r.hora)}</p>
            <p>{r.ruta}{r.tipoPasaje ? ' · Pasaje ' + r.tipoPasaje : ''}</p>
            {r.desde && r.hasta && <p>{r.desde.nombre} → <strong>{r.hasta.nombre}</strong></p>}
          </section>
          <section className={css.resumen}>
            <h2>Saldo restante</h2>
            <strong className={css.importe}>{bs(r.saldoBs)}</strong>
            <Link className={ui.btnSecondary} to="/cuenta/saldo">Ver mi saldo</Link>
          </section>
        </div>
      </PaginaPasajero>
    );
  }

  if (intento) {
    const vencido = Date.now() - intento.creadoEn >= VIGENCIA_REINTENTO;
    return (
      <PaginaPasajero titulo={pagar.isPending ? 'Procesando tu pago' : vencido ? 'Consulta el movimiento' : 'Confirma tu pago'}>
        <div className={css.panel}>
          <strong>Pasaje{intento.seleccion.tipoPasaje ? ' ' + intento.seleccion.tipoPasaje : ''} · {bs(intento.seleccion.montoEsperadoBs)}</strong>
          {!pagar.isPending && <p>{vencido ? 'Ha pasado una semana desde este pago. Revisa los movimientos de tu saldo.' : 'La respuesta quedó pendiente. Confirma el mismo pago para recibir tu comprobante.'}</p>}
          <button className={ui.btnPrimary} disabled={(!enLinea && !vencido) || pagar.isPending} onClick={confirmarPago}>
            {pagar.isPending ? 'Pagando…' : vencido ? 'Ver mi saldo' : enLinea ? 'Confirmar el mismo pago' : 'Conéctate para confirmar'}
          </button>
        </div>
      </PaginaPasajero>
    );
  }

  if (isLoading || isError || !info) {
    const sinInternet = isError && esSinConexion(errorInfo);
    return (
      <PaginaPasajero titulo="Pagar pasaje">
        <div className={css.panel} role="status">
          {isLoading ? 'Cargando unidad…' : sinInternet ? 'Necesitas conexión a internet para consultar y pagar el pasaje.' : 'Este código no corresponde a una buseta activa. Pide ayuda al colector.'}
          {sinInternet && <button className={ui.btnPrimary} onClick={() => void reintentarInfo()}>Intentar de nuevo</button>}
        </div>
      </PaginaPasajero>
    );
  }

  const mapa = info.ruta?.documentId && info.ruta.tipoViaje !== 'extraurbano' && (
    <Link className={ui.btnSecondary} to={`/mapa/${info.ruta.documentId}`}>Ver recorrido</Link>
  );

  if (!info.enServicio || !info.ruta) {
    return (
      <PaginaPasajero titulo={'Unidad ' + info.unidad.numero} sub={info.linea.nombre} acciones={mapa}>
        <div className={css.panel}>
          <h2>Buseta fuera de servicio</h2>
          <p>{info.ruta
            ? `El cobro se habilitará cuando el conductor inicie el turno de ${info.ruta.nombre}.`
            : 'La línea todavía no ha configurado una ruta de cobro para esta unidad.'}</p>
        </div>
      </PaginaPasajero>
    );
  }

  return (
    <PaginaPasajero titulo="Pagar pasaje" acciones={mapa}>
      <div className={css.columnas}>
        <section className={css.panel}>
          <h2>{info.ruta.nombre}</h2>
          <p>{info.linea.nombre} · Unidad {info.unidad.numero}</p>
          {!!info.ruta.letreros?.length && <Letrero letreros={info.ruta.letreros} />}
          {modo === 'corto_largo' && (
            <fieldset className={css.tarifas}>
              <legend>Elige tu pasaje</legend>
              <div className={css.opciones}>
                {([['corto', 'Corto', info.ruta.tarifaCortaBs], ['largo', 'Largo', info.ruta.tarifaLargaBs]] as const).map(([valor, nombre, monto]) => (
                  <button key={valor} type="button" aria-pressed={tipo === valor} disabled={monto == null || monto <= 0}
                    className={tipo === valor ? ui.btnPrimary : ui.btnSecondary} onClick={() => { setError(null); setTipo(valor); }}>
                    {nombre}<strong>{monto != null ? bs(monto) : 'Sin tarifa'}</strong>
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          {porTramos && (
            <div className={css.opciones}>
              <label className={ui.field}><span className={ui.fieldLabel}>Me subo en</span>
                <select className={ui.fieldInput} value={desde ?? ''} onChange={(e) => setDesde(Number(e.target.value))}>
                  {info.ruta.paradas.map(p => <option key={p.orden} value={p.orden}>{p.nombre}</option>)}
                </select>
              </label>
              <label className={ui.field}><span className={ui.fieldLabel}>Me bajo en</span>
                <select className={ui.fieldInput} value={hasta ?? ''} onChange={(e) => setHasta(Number(e.target.value))}>
                  {info.ruta.paradas.map(p => <option key={p.orden} value={p.orden}>{p.nombre}</option>)}
                </select>
              </label>
              {desde !== null && hasta !== null && desde === hasta && <p>Elige una parada distinta para bajarte.</p>}
              {info.ruta.circuito && desde !== null && hasta !== null && hasta < desde && <p>La buseta pasa por el origen antes de llegar a {nombreParada(hasta)}.</p>}
            </div>
          )}
        </section>
        <section className={css.resumen} aria-label="Resumen del pago">
          <h2>Total a pagar</h2>
          {porTramos && tramoListo && <p>{nombreParada(desde)} → {nombreParada(hasta)}</p>}
          <strong className={css.importe}>{precioBs != null ? bs(precioBs) : '—'}</strong>
          {!usuario ? (
            <button className={ui.btnPrimary} onClick={() => navigate(`/ingresar?next=${encodeURIComponent(location.pathname + location.search)}`)}>Ingresar para pagar</button>
          ) : (
            <>
              {wallet && <p>Saldo disponible · <strong>{bs(wallet.saldoBs)}</strong></p>}
              <button className={ui.btnPrimary} disabled={!enLinea || pagar.isPending || precioBs == null || precioBs <= 0} onClick={confirmarPago}>
                {enLinea ? 'Pagar con mi saldo' : 'Conéctate para pagar'}
              </button>
              {error && <div className={css.error} role="alert">{error}{' '}
                {pagar.error instanceof ApiError && pagar.error.code === 'saldo_insuficiente' && <Link to="/cuenta/saldo">Recargar</Link>}
              </div>}
            </>
          )}
        </section>
      </div>
    </PaginaPasajero>
  );
}
