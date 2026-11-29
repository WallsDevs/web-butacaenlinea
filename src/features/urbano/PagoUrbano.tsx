import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getUnidadUrbana, getWallet, pagarPasajeUrbano } from '../../lib/api/endpoints';
import { ApiError, esSinConexion } from '../../lib/api/client';
import { hora } from '../../lib/time';
import { useAuth } from '../../stores/auth';
import { useSeo } from '../../lib/seo';
import { bolivares as bs, modoTarifaDe, precioTramo, type TipoPasaje } from '../../lib/urbano';
import { Letrero } from '../../components/ui/Letrero';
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

  // Confirmación en verde: la "pantalla del pagado"
  if (pagar.isSuccess) {
    const r = pagar.data;
    return (
      <div style={{ maxWidth: 430, margin: '0 auto', padding: '32px 16px' }}>
        <div
          style={{
            background: 'var(--ok-bg)',
            border: '2px solid var(--ok-dot)',
            borderRadius: 20,
            padding: '36px 24px',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              width: 72,
              height: 72,
              borderRadius: '50%',
              background: 'var(--ok-dot)',
              color: '#fff',
              display: 'grid',
              placeItems: 'center',
              fontSize: 40,
              margin: '0 auto 14px',
            }}
          >
            ✓
          </div>
          <div style={{ fontSize: 26, fontWeight: 700, color: 'var(--ok-text)' }}>Pasaje pagado</div>
          <div style={{ fontSize: 40, fontWeight: 700, margin: '10px 0 2px' }}>{bs(r.tarifaBs)}</div>
          <div style={{ fontSize: 15, color: 'var(--text-soft)' }}>
            {r.linea} · Unidad {r.unidad}
          </div>
          <div style={{ fontSize: 14, color: 'var(--text-soft)' }}>{r.ruta}{r.tipoPasaje ? ' · Pasaje ' + r.tipoPasaje : ''}</div>
          {r.desde && r.hasta && (
            <div style={{ marginTop: 12, background: 'var(--surface)', borderRadius: 12, padding: '10px 14px', fontSize: 14 }}>
              <div style={{ color: 'var(--text-soft)' }}>{r.desde.nombre} → {r.hasta.nombre}</div>
              <div style={{ fontWeight: 700, marginTop: 2 }}>Te bajas en {r.hasta.nombre}</div>
            </div>
          )}
          <div style={{ fontSize: 30, fontWeight: 700, letterSpacing: '0.04em', marginTop: 12 }}>
            {hora(r.hora)}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 10 }}>
            {r.hasta ? 'El colector y el conductor ven tu pago y dónde te bajas.' : 'El colector ve tu pago en su pantalla al instante.'}
          </div>
        </div>
        <div style={{ textAlign: 'center', marginTop: 16, fontSize: 14, color: 'var(--text-soft)' }}>
          Saldo restante: <strong>{bs(r.saldoBs)}</strong>
        </div>
        <button
          className={`${ui.btnSecondary}`}
          style={{ width: '100%', marginTop: 14 }}
          onClick={() => navigate('/cuenta/saldo')}
        >
          Ver mi saldo
        </button>
      </div>
    );
  }

  if (intento) {
    const vencido = Date.now() - intento.creadoEn >= VIGENCIA_REINTENTO;
    return <div className={ui.card} style={{ maxWidth: 430, margin: '24px auto', padding: 24 }}>
      <h2>{pagar.isPending ? 'Procesando tu pago' : vencido ? 'Consulta el movimiento' : 'Confirma tu pago'}</h2>
      <p style={{ marginBlock: 12 }}>Pasaje{intento.seleccion.tipoPasaje ? ' ' + intento.seleccion.tipoPasaje : ''} · {bs(intento.seleccion.montoEsperadoBs)}</p>
      {!pagar.isPending && <p style={{ marginBottom: 12 }}>{vencido ? 'Ha pasado una semana desde este pago. Revisa los movimientos de tu saldo.' : 'La respuesta quedó pendiente. Confirma el mismo pago para recibir tu comprobante.'}</p>}
      <button className={ui.btnPrimary} disabled={(!enLinea && !vencido) || pagar.isPending} onClick={confirmarPago}>
        {pagar.isPending ? 'Pagando…' : vencido ? 'Ver mi saldo' : enLinea ? 'Confirmar el mismo pago' : 'Conéctate para confirmar'}
      </button>
    </div>;
  }

  if (isLoading) {
    return <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-soft)' }}>Cargando…</div>;
  }
  if (isError && esSinConexion(errorInfo)) {
    return (
      <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-soft)', lineHeight: 1.5 }}>
        <div style={{ fontWeight: 700, fontSize: 18, color: 'var(--text)', marginBottom: 8 }}>Necesitas internet para pagar</div>
        <p style={{ margin: '0 0 16px', fontSize: 14 }}>No pudimos abrir esta buseta porque no hay conexión. Activa tus datos o el wifi y vuelve a intentarlo.</p>
        <button className={ui.btnPrimary} onClick={() => void reintentarInfo()}>Intentar de nuevo</button>
      </div>
    );
  }
  if (isError || !info) {
    return (
      <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-soft)' }}>
        Este código no corresponde a una buseta activa. Pide ayuda al colector.
      </div>
    );
  }

  // Jornada no iniciada: el QR no cobra (estilo Uber — el conductor debe
  // "Iniciar ruta" en su app). El refetch de 10 s lo despierta solo.
  if (!info.enServicio || !info.ruta) {
    return (
      <div style={{ maxWidth: 430, margin: '0 auto', padding: '32px 16px' }}>
        <div className={ui.card} style={{ padding: 30, textAlign: 'center' }}>
          <div style={{ fontSize: 44, marginBottom: 8 }}>🚌</div>
          <div style={{ fontSize: 20, fontWeight: 700 }}>
            Esta buseta no está en servicio en este momento
          </div>
          <div style={{ fontSize: 14, color: 'var(--text-soft)', marginTop: 8 }}>
            {info.linea.nombre} · Unidad {info.unidad.numero}{info.ruta ? ` · ${info.ruta.nombre}` : ''}
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-faint)', marginTop: 14, lineHeight: 1.5 }}>
            {info.ruta
              ? 'El cobro se activa cuando el conductor inicia su ruta. Si estás a bordo, avísale al colector. Esta pantalla se actualiza sola.'
              : 'Esta buseta todavía no tiene una ruta de cobro configurada por su línea.'}
          </div>
        </div>
        {info.ruta?.documentId && info.ruta.tipoViaje !== 'extraurbano' && (
          <button
            className={ui.btnSecondary}
            style={{ width: '100%', marginTop: 12 }}
            onClick={() => navigate(`/mapa/${info.ruta?.documentId}`)}
          >
            🗺 Ver la ruta en el mapa
          </button>
        )}
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 430, margin: '0 auto', padding: '32px 16px' }}>
      <div className={ui.card} style={{ padding: 26, textAlign: 'center' }}>
        <div style={{ fontSize: 13, color: 'var(--text-faint)' }}>{info.linea.nombre}</div>
        <div style={{ fontSize: 22, fontWeight: 700, margin: '4px 0' }}>Unidad {info.unidad.numero}</div>
        <div style={{ fontSize: 14, color: 'var(--text-soft)', marginBottom: info.ruta.letreros?.length ? 8 : 18 }}>{info.ruta.nombre}</div>
        {info.ruta.letreros?.length ? <div style={{ marginBottom: 18, display: 'flex', justifyContent: 'center' }}><Letrero letreros={info.ruta.letreros} /></div> : null}
        {modo === 'corto_largo' && <fieldset style={{ border: 0, margin: '0 0 16px', padding: 0, textAlign: 'left' }}>
          <legend style={{ marginBottom: 8, fontWeight: 700 }}>Elige tu pasaje</legend>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
            {([['corto', 'Corto', info.ruta.tarifaCortaBs], ['largo', 'Largo', info.ruta.tarifaLargaBs]] as const).map(([valor, nombre, monto]) =>
              <button key={valor} type="button" aria-pressed={tipo === valor} disabled={monto == null || monto <= 0}
                className={tipo === valor ? ui.btnPrimary : ui.btnSecondary} style={{ display: 'grid', gap: 4, paddingBlock: 12 }}
                onClick={() => { setError(null); setTipo(valor); }}>
                {nombre}<strong>{monto != null ? bs(monto) : 'Sin tarifa'}</strong>
              </button>)}
          </div>
        </fieldset>}
        {porTramos && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, textAlign: 'left', marginBottom: 14 }}>
            <label className={ui.field}>
              <span className={ui.fieldLabel}>Me subo en</span>
              <select className={ui.fieldInput} value={desde ?? ''} onChange={(e) => setDesde(Number(e.target.value))}>
                {info.ruta.paradas.map((p) => (
                  <option key={p.orden} value={p.orden}>{p.nombre}</option>
                ))}
              </select>
            </label>
            <label className={ui.field}>
              <span className={ui.fieldLabel}>Me bajo en</span>
              <select className={ui.fieldInput} value={hasta ?? ''} onChange={(e) => setHasta(Number(e.target.value))}>
                {info.ruta.paradas.map((p) => (
                  <option key={p.orden} value={p.orden}>{p.nombre}</option>
                ))}
              </select>
            </label>
            {desde !== null && hasta !== null && desde === hasta && (
              <div style={{ gridColumn: '1 / -1', fontSize: 12, color: 'var(--warn-text, #92400E)' }}>Elige una parada distinta para bajarte.</div>
            )}
            {info.ruta.circuito && desde !== null && hasta !== null && hasta < desde && (
              <div style={{ gridColumn: '1 / -1', fontSize: 12, color: 'var(--text-soft)' }}>La buseta da la vuelta: pasa por el origen y sigue hasta {nombreParada(hasta)}.</div>
            )}
          </div>
        )}
        <div style={{ fontSize: 13, color: 'var(--text-faint)' }}>{porTramos ? `Pasaje ${nombreParada(desde)} → ${nombreParada(hasta)}` : 'Pasaje'}</div>
        <div style={{ fontSize: 44, fontWeight: 700, letterSpacing: '-0.02em', marginBottom: 18 }}>
          {precioBs != null ? bs(precioBs) : '—'}
        </div>

        {!usuario ? (
          <button
            className={`${ui.btnPrimary} ${ui.btnPrimaryLg}`}
            style={{ width: '100%' }}
            onClick={() => navigate(`/ingresar?next=${encodeURIComponent(location.pathname + location.search)}`)}
          >
            Ingresar para pagar
          </button>
        ) : (
          <>
            <button
              className={`${ui.btnPrimary} ${ui.btnPrimaryLg}`}
              style={{ width: '100%' }}
              disabled={!enLinea || pagar.isPending || precioBs == null || precioBs <= 0}
              onClick={confirmarPago}
            >
              {!enLinea ? 'Sin internet: conéctate para pagar' : `Pagar con mi saldo · disponible ${bs(wallet?.saldoBs ?? 0)}`}
            </button>
            {error && (
              <div style={{ fontSize: 13, color: 'var(--bad-text)', marginTop: 12 }}>
                {error}{' '}
                {pagar.error instanceof ApiError && pagar.error.code === 'saldo_insuficiente' && <a href="/cuenta/saldo" style={{ fontWeight: 700 }}>Recargar</a>}
              </div>
            )}
          </>
        )}
      </div>
      {info.ruta?.documentId && info.ruta.tipoViaje !== 'extraurbano' && (
        <button
          className={ui.btnSecondary}
          style={{ width: '100%', marginTop: 12 }}
          onClick={() => navigate(`/mapa/${info.ruta?.documentId}`)}
        >
          🗺 Ver la ruta y las busetas en el mapa
        </button>
      )}
      <p style={{ fontSize: 12, color: 'var(--text-faint)', textAlign: 'center', marginTop: 12, lineHeight: 1.5 }}>
        Escaneaste el código QR de esta buseta. El pago se descuenta de tu saldo en Butaca y el
        colector lo ve entrar en su pantalla.
      </p>
    </div>
  );
}
