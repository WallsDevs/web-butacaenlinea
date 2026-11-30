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
import { PaginaPasajero } from '../cuenta/CuentaLayout';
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

  const { data, isLoading, isError } = useQuery({
    queryKey: ['cobro-taquilla', taquillaId],
    queryFn: () => getCobroDeTaquilla(taquillaId!),
    enabled: Boolean(taquillaId),
    retry: false,
    refetchInterval: 3000,
  });
  const { data: wallet } = useQuery({
    queryKey: ['wallet'],
    queryFn: getWallet,
    enabled: Boolean(usuario),
  });

  const pagar = useMutation({
    mutationFn: (cobroId: string) => pagarCobroTaquilla(cobroId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wallet'] });
      queryClient.invalidateQueries({ queryKey: ['mis-boletos'] });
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
        setError('No se pudo procesar el pago. Intenta de nuevo.');
      }
    },
  });

  if (isLoading || isError || !data) {
    return (
      <PaginaPasajero titulo="Pagar en taquilla">
        <p className={css.panel} role="status">{isLoading ? 'Cargando taquilla…' : 'Este código no corresponde a una taquilla activa.'}</p>
      </PaginaPasajero>
    );
  }

  if (pagar.isSuccess) {
    const r = pagar.data;
    return (
      <PaginaPasajero titulo="Pago realizado" sub={data.taquilla.linea + ' · ' + data.taquilla.nombre}>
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
            <Link className={ui.btnSecondary} to="/cuenta/boletos">Ver mis boletos</Link>
          </section>
        </div>
      </PaginaPasajero>
    );
  }

  const cobro = data.cobro;
  if (!cobro) {
    return (
      <PaginaPasajero titulo="Pagar en taquilla" sub={data.taquilla.linea}>
        <div className={css.panel}>
          <h2>{data.taquilla.nombre}</h2>
          {data.taquilla.terminal && <p>{data.taquilla.terminal}</p>}
          <p role="status">El importe aparecerá aquí cuando el cajero prepare tu cobro.</p>
        </div>
      </PaginaPasajero>
    );
  }

  const res = cobro.resumen;
  return (
    <PaginaPasajero titulo="Pagar en taquilla" sub={res.lineaNombre + ' · ' + res.taquillaNombre}>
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
          {!usuario ? (
            <button className={ui.btnPrimary} onClick={() => navigate(`/ingresar?next=${encodeURIComponent(`/caja/${taquillaId}`)}`)}>Ingresar para pagar</button>
          ) : (
            <>
              {wallet && <p>Saldo disponible · <strong>{bs(wallet.saldoBs)}</strong></p>}
              <button className={ui.btnPrimary} disabled={pagar.isPending} onClick={() => { setError(null); pagar.mutate(cobro.documentId); }}>
                {pagar.isPending ? 'Pagando…' : 'Pagar con mi saldo'}
              </button>
              {error && <div className={css.error} role="alert">{error} <Link to="/cuenta/saldo">Ver mi saldo</Link></div>}
            </>
          )}
        </section>
      </div>
    </PaginaPasajero>
  );
}
