import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getCobroEquipaje, getWallet, pagarCobroEquipaje } from '../../lib/api/endpoints';
import { ApiError } from '../../lib/api/client';
import { useAuth } from '../../stores/auth';
import { useSeo } from '../../lib/seo';
import { PaginaPasajero } from '../cuenta/CuentaLayout';
import css from '../cuenta/PagoPasajero.module.css';
import ui from '../../components/ui/ui.module.css';

const bs = (n: number) => `Bs ${n.toLocaleString('es-VE', { minimumFractionDigits: 2 })}`;

/**
 * Pieza de equipaje extra: el conductor muestra el QR en su teléfono, el
 * pasajero lo escanea y paga con su wallet. Mismo mecanismo que el QR de la
 * taquilla — el dinero va a la línea y la comisión a la plataforma.
 *
 * La decisión del dueño (2026-08-30) es que la pieza extra se cobra SOLO por
 * wallet: no hay efectivo en este flujo. Si el pasajero no tiene saldo, la
 * pieza se queda pendiente y la empresa la ve así.
 */
export default function PagoEquipaje() {
  useSeo('Pagar equipaje — Butaca En Línea', undefined, { noindex: true });
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const usuario = useAuth((s) => s.usuario);
  const [error, setError] = useState<string | null>(null);

  const { data: cobro, isLoading, isError } = useQuery({
    queryKey: ['cobro-equipaje', token],
    queryFn: () => getCobroEquipaje(token!),
    enabled: Boolean(token),
    retry: false,
    refetchInterval: 10_000,
  });
  const { data: wallet } = useQuery({
    queryKey: ['wallet'],
    queryFn: getWallet,
    enabled: Boolean(usuario),
  });

  const pagar = useMutation({
    mutationFn: () => pagarCobroEquipaje(token!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wallet'] });
      queryClient.invalidateQueries({ queryKey: ['cobro-equipaje', token] });
    },
    onError: (e) => {
      if (e instanceof ApiError && e.code === 'saldo_insuficiente') {
        const d = e.details as { saldoBs?: number; requeridoBs?: number };
        setError(
          `Saldo insuficiente: tienes ${bs(d.saldoBs ?? 0)} y la pieza cuesta ${bs(d.requeridoBs ?? 0)}. Recarga tu saldo.`
        );
      } else if (e instanceof ApiError && e.code === 'cobro_vencido') {
        setError('Este cobro ya venció. Pídele al conductor que lo genere otra vez.');
      } else if (e instanceof ApiError && e.code === 'cobro_tomado') {
        setError('Ese cobro se está pagando desde otro teléfono.');
      } else {
        setError('No se pudo procesar el pago. Intenta de nuevo.');
      }
    },
  });

  if (isLoading || isError || !cobro) {
    return (
      <PaginaPasajero titulo="Pagar equipaje">
        <p className={css.panel} role="status">{isLoading ? 'Cargando equipaje…' : 'Este código no corresponde a ningún cobro. Pídele ayuda al conductor.'}</p>
      </PaginaPasajero>
    );
  }

  if (cobro.estado === 'vencido' && !pagar.isSuccess) {
    return (
      <PaginaPasajero titulo="Este cobro venció">
        <p className={css.panel}>Pídele al conductor que vuelva a generarlo desde su app.</p>
      </PaginaPasajero>
    );
  }

  const pagado = cobro.estado === 'pagada' || pagar.isSuccess;
  const saldo = wallet?.saldoBs ?? 0;
  const alcanza = saldo >= cobro.montoBs;
  return (
    <PaginaPasajero titulo={pagado ? 'Equipaje pagado' : 'Pagar equipaje'} sub={cobro.linea}>
      <div className={css.columnas}>
        <section className={css.panel}>
          <h2>Pieza {cobro.codigo}</h2>
          {cobro.viaje && <p>{cobro.viaje}</p>}
          {!pagado && (cobro.unidad || cobro.asientoId) && <p>{[cobro.unidad && 'Unidad ' + cobro.unidad, cobro.asientoId && 'Puesto ' + cobro.asientoId].filter(Boolean).join(' · ')}</p>}
          {!pagado && cobro.pasajero && <p>{cobro.pasajero}</p>}
          {pagado && <p>Guarda tu talón hasta que te entreguen la maleta.</p>}
        </section>
        <section className={pagado ? css.confirmado : css.resumen}>
          <h2>{pagado ? 'Total pagado' : 'Total a pagar'}</h2>
          <strong className={css.importe}>{bs(cobro.montoBs)}</strong>
          {pagado ? (
            <>
              {pagar.data && <p>Saldo restante · <strong>{bs(pagar.data.saldoBs)}</strong></p>}
              <Link className={ui.btnSecondary} to="/cuenta/saldo">Ver mi saldo</Link>
            </>
          ) : !usuario ? (
            <button className={ui.btnPrimary} onClick={() => navigate(`/ingresar?next=/equipaje/${token}`)}>Entrar y pagar</button>
          ) : (
            <>
              {wallet && <p>Saldo disponible · <strong>{bs(saldo)}</strong></p>}
              {error && <div className={css.error} role="alert">{error}</div>}
              <button className={ui.btnPrimary} disabled={!alcanza || pagar.isPending} onClick={() => { setError(null); pagar.mutate(); }}>
                {pagar.isPending ? 'Pagando…' : 'Pagar ' + bs(cobro.montoBs)}
              </button>
              {!alcanza && <Link className={ui.btnSecondary} to="/cuenta/saldo">Recargar mi saldo</Link>}
            </>
          )}
        </section>
      </div>
    </PaginaPasajero>
  );
}
