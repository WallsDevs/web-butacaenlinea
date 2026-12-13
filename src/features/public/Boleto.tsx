import { resolverPuntoEmbarque } from '../../lib/embarque';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { getBoletoPorCodigo } from '../../lib/api/endpoints';
import { NOMBRE_TIPO_VIAJE } from '../../lib/api/types';
import { ApiError } from '../../lib/api/client';
import { useAuth } from '../../stores/auth';
import { useInstalacion } from '../../lib/instalacion';
import { hora, fechaConAnio } from '../../lib/time';
import { TicketCard } from '../../components/ticket/TicketCard';
import { IconoNav } from '../../app/iconos';
import { StatusChip } from '../../components/ui/StatusChip';
import ui from '../../components/ui/ui.module.css';
import styles from './Boleto.module.css';
import { useSeo } from '../../lib/seo';

/**
 * "Mi boleto" — vista del pasajero (móvil primero). El QR es el token firmado
 * regenerado por el servidor; el boleto queda en caché para consultarse sin señal.
 */
export default function Boleto() {
  useSeo('Tu boleto — Butaca En Línea', undefined, { noindex: true });
  const { codigo } = useParams<{ codigo: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const grupo = (location.state as { grupo?: { qrId: string; asientoId: string }[] } | null)?.grupo;

  const usuarioId = useAuth((s) => s.usuario?.id ?? null);
  const esCliente = useAuth((s) => s.usuario?.role?.type === 'cliente');
  const instalacion = useInstalacion();
  const [pistaInstalar, setPistaInstalar] = useState(false);
  const { data: boleto, isLoading, error, refetch, isFetching } = useQuery({
    // Con el usuario en la clave: al cerrar sesión no queda a la vista el boleto de la cuenta
    queryKey: ['boleto', codigo, usuarioId],
    queryFn: () => getBoletoPorCodigo(codigo!),
    enabled: Boolean(codigo),
    staleTime: 0,
    refetchInterval: query => {
      const b = query.state.data;
      return b?.estado === 'emitido' && b.salida.ruta?.tipoViaje === 'nacional' ? 30_000 : false;
    },
    gcTime: Infinity,
    // Un boleto que no existe no aparece por reintentar; una caída del servidor sí se recupera
    retry: (n, e) => !(e instanceof ApiError && [401, 403, 404].includes(e.status)) && n < 2,
  });

  if (isLoading) {
    return <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-soft)' }}>Cargando boleto…</div>;
  }
  if (!boleto && error instanceof ApiError && (error.code === 'boleto_de_cuenta' || error.code === 'boleto_ajeno')) {
    const ajeno = error.code === 'boleto_ajeno';
    return (
      <div style={{ maxWidth: 430, margin: '0 auto', padding: '48px 16px', textAlign: 'center', color: 'var(--text-soft)', lineHeight: 1.5 }}>
        <div style={{ fontWeight: 700, fontSize: 18, color: 'var(--text)', marginBottom: 8 }}>
          {ajeno ? 'Este boleto es de otra cuenta' : 'Ingresa para ver este boleto'}
        </div>
        <p style={{ margin: '0 0 16px', fontSize: 14 }}>
          {ajeno
            ? 'Se compró con otra cuenta de Butaca. Para verlo, ingresa con esa cuenta.'
            : 'Se compró con una cuenta de Butaca: solo lo ve quien lo compró.'}
        </p>
        <button className={ui.btnPrimary} onClick={() => navigate(`/ingresar?next=${encodeURIComponent(`/boleto/${codigo}`)}`)}>
          {ajeno ? 'Ingresar con otra cuenta' : 'Ingresar'}
        </button>
      </div>
    );
  }
  if (!boleto) {
    const noExiste = error instanceof ApiError && error.status === 404;
    return (
      <div style={{ maxWidth: 430, margin: '0 auto', padding: '48px 16px', textAlign: 'center', color: 'var(--text-soft)', lineHeight: 1.5 }}>
        <div style={{ fontWeight: 700, fontSize: 18, color: 'var(--text)', marginBottom: 8 }}>
          {noExiste ? 'No encontramos este boleto' : 'No pudimos abrir tu boleto'}
        </div>
        <p style={{ margin: '0 0 16px', fontSize: 14 }}>
          {noExiste
            ? 'Revisa el enlace. Si compraste sin cuenta, puedes buscarlo con los datos de tu comprobante de Pago Móvil.'
            : 'Tu boleto está guardado; el problema es de conexión con el servidor. Intenta de nuevo en un momento.'}
        </p>
        {noExiste ? (
          <button className={ui.btnPrimary} onClick={() => navigate('/recuperar-boletos')}>Buscar mis boletos</button>
        ) : (
          <button className={ui.btnPrimary} disabled={isFetching} onClick={() => refetch()}>
            {isFetching ? 'Intentando…' : 'Intentar de nuevo'}
          </button>
        )}
      </div>
    );
  }

  const chip =
    boleto.estado === 'anulado'
      ? { tono: 'bad' as const, label: 'Anulado' }
      : boleto.estadoPago === 'por_verificar'
        ? { tono: 'warn' as const, label: 'Pago por verificar' }
        : boleto.estadoPago === 'rechazado'
          ? { tono: 'bad' as const, label: 'Pago rechazado' }
          : boleto.estado === 'abordado'
            ? { tono: 'ok' as const, label: 'Abordado' }
            : { tono: 'ok' as const, label: 'Pagado' };

  const anulado = boleto.estado === 'anulado';
  function volver() {
    if (esCliente) navigate('/cuenta/boletos');
    else if (window.history.state?.idx) navigate(-1);
    else navigate('/');
  }

  return (
    <main className={styles.pagina}>
      <button type="button" className={`${ui.volver} no-print`} onClick={volver} style={{ marginBottom: 8 }}>
        <IconoNav id="volver" size={18} /> {esCliente ? 'Mis pasajes' : 'Volver'}
      </button>
      <header className={styles.encabezado}>
        <h1>Tu boleto</h1>
        <span>
          <StatusChip tono={chip.tono} dot={chip.tono === 'ok'}>
            {chip.label}
          </StatusChip>
        </span>
      </header>

      {anulado && (
        <div role="status" style={{ marginBottom: 12, padding: '12px 14px', borderRadius: 'var(--r-14)', background: 'var(--bad-bg)', color: 'var(--bad-text)', fontSize: 13, lineHeight: 1.45 }}>
          <strong>Este boleto fue anulado y ya no sirve para viajar.</strong>{' '}
          {boleto.estadoPago === 'reembolsado'
            ? 'Ya recibiste la devolución. Si pagaste con tu saldo, puedes verla en «Mi saldo».'
            : boleto.estadoPago === 'reembolso_pendiente'
              ? 'Butaca te devolverá el dinero por el mismo medio con que pagaste.'
              : boleto.estadoPago === 'rechazado'
                ? 'El pago no se confirmó, así que no hay nada que devolver.'
                : ''}
        </div>
      )}

      {!boleto.qr && !anulado && (
        <div className="no-print" role="status" style={{ marginBottom: 12, padding: '12px 14px', borderRadius: 'var(--r-14)', background: 'var(--warn-bg, #FEF3C7)', color: 'var(--warn-text, #92400E)', fontSize: 13, lineHeight: 1.45 }}>
          Tu boleto es válido, pero el código QR no se pudo generar ahora.{' '}
          <button type="button" onClick={() => refetch()} style={{ background: 'none', border: 0, padding: 0, color: 'inherit', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer' }}>
            Volver a intentar
          </button>
          {' '}· La línea puede ubicar tu boleto por el folio {boleto.folio}.
        </div>
      )}

      <div className={styles.rejilla}>
        <TicketCard
          data={{
            folio: boleto.folio,
            tipo: boleto.salida.ruta && NOMBRE_TIPO_VIAJE[boleto.salida.ruta.tipoViaje],
            codigo: boleto.qrId.slice(0, 8).toUpperCase(),
            qrValue: boleto.qr ?? undefined,
            lineaNombre: boleto.linea?.nombre,
            unidad: boleto.salida.unidad?.numero,
            origen: boleto.salida.ruta?.origen ?? '',
            destino: boleto.salida.ruta?.destino ?? '',
            fecha: fechaConAnio(boleto.salida.fechaHoraSalida),
            salidaHora: hora(boleto.salida.fechaHoraSalida),
            llegadaHora: hora(boleto.salida.fechaHoraLlegada),
            puestos: boleto.asientoId,
            piso: `${boleto.piso}${boleto.claseServicio === 'vip' ? ' VIP' : ''}`,
            puntoEmbarque: boleto.salida.ruta && resolverPuntoEmbarque(boleto.salida.ruta),
            rampa: boleto.salida.rampa?.replace('Rampa ', ''),
            pasajeroNombre: boleto.pasajeroNombre,
            pasajeroDoc: boleto.pasajeroDocumento,
            totalUsd: boleto.totalUsd,
            anulado,
          }}
        />
        <aside className={`${styles.herramientas} no-print`} aria-label="Opciones del boleto">
          {boleto.enlaceSeguimiento && <Link className={ui.btnPrimary} to={boleto.enlaceSeguimiento}>Seguir mi viaje</Link>}
          {grupo && grupo.length > 1 && (
            <div className={styles.puestos} role="group" aria-label="Boletos de esta compra">
              {grupo.map((g) => (
                <button
                  key={g.qrId}
                  className={ui.btnSecondary}
                  aria-pressed={g.qrId === codigo}
                  style={g.qrId === codigo ? { borderColor: 'var(--blue-600)', color: 'var(--blue-700)' } : undefined}
                  onClick={() => navigate(`/boleto/${g.qrId}`, { state: { grupo } })}
                >
                  Puesto {g.asientoId}
                </button>
              ))}
            </div>
          )}
          <button className={ui.btnSecondary} onClick={() => window.print()}>Imprimir o guardar PDF</button>
          {!instalacion.instalada && (
            <button className={ui.btnPrimary}
              onClick={() => (instalacion.puede ? void instalacion.instalar() : setPistaInstalar(true))}>
              Añadir a la pantalla de inicio
            </button>
          )}
          {pistaInstalar && (
            <p role="status">{instalacion.plataforma === 'ios'
              ? 'En el iPhone, toca Compartir y luego «Agregar a pantalla de inicio».'
              : 'Abre el menú del navegador y toca «Instalar app» o «Agregar a pantalla de inicio».'}</p>
          )}
          <p>El boleto queda guardado en este dispositivo para consultarlo sin señal.</p>
        </aside>
      </div>
    </main>
  );
}
