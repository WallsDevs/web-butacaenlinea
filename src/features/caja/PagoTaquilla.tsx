import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getCobroDeTaquilla,
  getWallet,
  pagarCobroTaquilla,
} from '../../lib/api/endpoints';
import { ApiError } from '../../lib/api/client';
import { fechaCorta, hora } from '../../lib/time';
import { useAuth } from '../../stores/auth';
import { useSeo } from '../../lib/seo';
import { PantallaPago } from '../cuenta/PantallaPago';
import css from '../cuenta/PagoPasajero.module.css';
import ui from '../../components/ui/ui.module.css';

const bs = (n: number) => `Bs ${n.toLocaleString('es-VE', { minimumFractionDigits: 2 })}`;

/**
 * Pantalla del QR FIJO de la taquilla (PWA del pasajero): el cajero publica
 * el cobro de la venta en curso y esta página lo muestra en vivo (polling
 * 3 s) — ruta, puestos, total en Bs — para pagarlo con la wallet. Los
 * boletos se emiten al instante (verificado) y el POS los imprime.
 */
export default function PagoTaquilla() {
  useSeo('Pagar en taquilla — Butaca En Línea', undefined, { noindex: true });
  const { taquillaId } = useParams<{ taquillaId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const usuario = useAuth((s) => s.usuario);
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading, isError, error: errorConsulta, refetch } = useQuery({
    queryKey: ['cobro-taquilla', taquillaId],
    queryFn: () => getCobroDeTaquilla(taquillaId!),
    enabled: Boolean(taquillaId),
    retry: false,
    refetchInterval: 3000,
  });
  const { data: wallet } = useQuery({
    queryKey: ['wallet', usuario?.id],
    queryFn: getWallet,
    enabled: usuario?.role?.type === 'cliente',
    staleTime: 0,
    refetchInterval: 20_000,
  });

  const pagar = useMutation({
    networkMode: 'always',
    mutationFn: async (cobroId: string) => {
      const recibo = await pagarCobroTaquilla(cobroId);
      if (recibo?.pagado !== true || !Array.isArray(recibo.boletos) || !Number.isFinite(recibo.totalBs) || !Number.isFinite(recibo.saldoBs)) {
        throw new ApiError(502, 'respuesta_no_confirmada');
      }
      return recibo;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wallet'] });
      queryClient.invalidateQueries({ queryKey: ['mis-boletos'] });
      queryClient.invalidateQueries({ queryKey: ['mis-pasajes'] });
    },
    onError: (e) => {
      if (e instanceof ApiError && e.code === 'saldo_insuficiente') {
        const d = e.details as { saldoBs?: number; requeridoBs?: number };
        setError(
          `Saldo insuficiente: tienes ${bs(d.saldoBs ?? 0)} y el total es ${bs(d.requeridoBs ?? 0)}. Recarga tu saldo y vuelve a intentar.`
        );
      } else if (e instanceof ApiError && (e.code === 'cobro_expirado' || e.code === 'cobro_no_disponible')) {
        setError('Este cobro ya no está disponible. Pídele al cajero que lo publique de nuevo.');
        queryClient.invalidateQueries({ queryKey: ['cobro-taquilla', taquillaId] });
      } else {
        setError('No pudimos confirmar el pago. Revisa tus boletos antes de volver a intentarlo.');
      }
    },
  });

  if (pagar.isPending) {
    return <PantallaPago titulo="Procesando tu pago" procesando>
      <p className={css.panel} role="status">Confirmando el cobro de la taquilla…</p>
    </PantallaPago>;
  }

  if (pagar.isSuccess) {
    const r = pagar.data;
    return (
      <PantallaPago titulo="Pago realizado" sub={data && data.taquilla.linea + ' · ' + data.taquilla.nombre}>
        <div className={css.columnas}>
          <section className={css.panel}>
            <h2>Boletos emitidos</h2>
            <ul className={css.lista}>
              {r.boletos.map(b => (
                <li key={b.qrId}><Link to={`/boleto/${b.qrId}`}><strong>{b.folio}</strong><span>Puesto {b.asientoId} · {b.pasajeroNombre}</span></Link></li>
              ))}
            </ul>
            <p>El cajero puede entregarte los boletos impresos.</p>
          </section>
          <section className={css.confirmado}>
            <h2>Total pagado</h2>
            <strong className={css.importe}>{bs(r.totalBs)}</strong>
            <p>Saldo restante · {bs(r.saldoBs)}</p>
            <Link className={ui.btnSecondary} to="/cuenta/boletos">Ver mis pasajes</Link>
          </section>
        </div>
      </PantallaPago>
    );
  }

  if (!data || isError) {
    const noExiste = errorConsulta instanceof ApiError && errorConsulta.status === 404;
    return (
      <PantallaPago titulo="Pagar en taquilla">
        <div className={css.panel} role="status">
          {isLoading ? 'Cargando taquilla…' : noExiste ? 'Este código no corresponde a una taquilla activa.' : 'No pudimos consultar la taquilla.'}
          {isError && !noExiste && <button className={ui.btnSecondary} onClick={() => void refetch()}>Reintentar</button>}
        </div>
      </PantallaPago>
    );
  }

  const cobro = data.cobro;
  if (!cobro) {
    return (
      <PantallaPago titulo="Pagar en taquilla" sub={data.taquilla.linea}>
        <div className={css.panel}>
          <h2>{data.taquilla.nombre}</h2>
          {data.taquilla.terminal && <p>{data.taquilla.terminal}</p>}
          {error ? <div role="alert">{error} <Link to="/cuenta/boletos">Ver mis pasajes</Link></div> :
            <p role="status">El importe aparecerá aquí cuando el cajero prepare tu cobro.</p>}
        </div>
      </PantallaPago>
    );
  }

  const res = cobro.resumen;
  const saldoInsuficiente = wallet != null && wallet.saldoBs < cobro.totalBs;
  const accion = !usuario ? (
    <button className={ui.btnPrimary} onClick={() => navigate(`/ingresar?next=${encodeURIComponent(`/caja/${taquillaId}`)}`)}>Ingresar para pagar</button>
  ) : usuario.role?.type === 'cliente' ? (
    <button className={ui.btnPrimary} disabled={saldoInsuficiente} onClick={() => { setError(null); pagar.mutate(cobro.documentId); }}>
      Pagar con mi saldo
    </button>
  ) : null;
  return (
    <PantallaPago accion={accion} titulo="Pagar en taquilla" sub={res.lineaNombre + ' · ' + res.taquillaNombre}>
      <div className={css.columnas}>
        <section className={css.panel}>
          <h2>{res.origen} → {res.destino}</h2>
          <p>{fechaCorta(res.fechaHoraSalida)} · {hora(res.fechaHoraSalida)}{res.unidadNumero ? ' · Unidad ' + res.unidadNumero : ''}</p>
          <ul className={css.lista}>
            {res.pasajeros.map(p => <li key={p.asientoId}><strong>Puesto {p.asientoId}</strong> · {p.nombre}</li>)}
          </ul>
        </section>
        <section className={css.resumen}>
          <h2>Total a pagar</h2>
          <strong className={css.importe}>{bs(cobro.totalBs)}</strong>
          {usuario && usuario.role?.type !== 'cliente' && <p>Para pagar necesitas una cuenta de pasajero.</p>}
          {wallet && <p>Saldo disponible · <strong>{bs(wallet.saldoBs)}</strong></p>}
          {saldoInsuficiente && !error && <div className={css.error} role="status">
            Tu saldo no alcanza para este pago. <Link to="/cuenta/saldo">Recargar</Link>
          </div>}
          {error && <div className={css.error} role="alert">{error}{' '}
            {pagar.error instanceof ApiError && pagar.error.code === 'saldo_insuficiente'
              ? <Link to="/cuenta/saldo">Recargar</Link> : <Link to="/cuenta/boletos">Ver mis pasajes</Link>}
          </div>}
        </section>
      </div>
    </PantallaPago>
  );
}
