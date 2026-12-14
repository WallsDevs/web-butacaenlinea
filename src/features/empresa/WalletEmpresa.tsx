import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { eliminarCuentaRetiro, getCuentasRetiro, getWalletLinea, guardarCuentaRetiro, retiroLinea, type CuentaRetiro } from '../../lib/api/endpoints';
import { ApiError } from '../../lib/api/client';
import { Field } from '../../components/ui/Field';
import { Skeleton, SkeletonFilas } from '../../components/ui/Skeleton';
import { StatusChip } from '../../components/ui/StatusChip';
import ui from '../../components/ui/ui.module.css';
import css from './FinanzasLinea.module.css';

const bs = (n: number) => `Bs ${n.toLocaleString('es-VE', { minimumFractionDigits: 2 })}`;
const NOMBRE_TIPO: Record<CuentaRetiro['tipo'], string> = { pago_movil: 'Pago Móvil', transferencia: 'Transferencia' };
const describir = (c: CuentaRetiro) => `${c.alias || NOMBRE_TIPO[c.tipo]} · ${c.banco} · ${c.numero}`;

/**
 * Saldo wallet de la línea (pasajes urbanos + ventas web cobradas por wallet)
 * y solicitud de retiro a una de sus cuentas guardadas. El retiro queda
 * pendiente hasta que la plataforma haga la transferencia real y lo confirme
 * (cola del superadmin, igual que las recargas).
 */
export function WalletEmpresa() {
  const queryClient = useQueryClient();
  const [monto, setMonto] = useState('');
  const [cuentaId, setCuentaId] = useState('');
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: wallet, error: errorWallet, refetch } = useQuery({ queryKey: ['wallet-linea'], queryFn: getWalletLinea, retry: 1 });
  const disponible = wallet?.disponibleBs ?? wallet?.saldoBs;
  const cuentasRetiro = useQuery({ queryKey: ['cuentas-retiro'], queryFn: getCuentasRetiro });
  const cuentas = cuentasRetiro.data;
  const elegida = (cuentas ?? []).find((c) => c.id === cuentaId) ?? (cuentas ?? []).find((c) => c.predeterminada) ?? cuentas?.[0];

  const retirar = useMutation({
    mutationFn: () => retiroLinea(Number(monto), elegida!.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wallet-linea'] });
      setMensaje(`Retiro de ${bs(Number(monto))} solicitado a ${describir(elegida!)}. Se acredita cuando la plataforma lo procese.`);
      setError(null);
      setMonto('');
    },
    onError: (e) => {
      setMensaje(null);
      if (e instanceof ApiError && e.code === 'saldo_insuficiente') {
        const d = e.details as { disponibleBs?: number };
        setError(`Puedes retirar hasta ${bs(d?.disponibleBs ?? disponible ?? 0)}.`);
      } else {
        setError('No se pudo solicitar el retiro. Revisa el monto.');
      }
    },
  });

  return (
    <section className={`${css.caja} ${css.balance}`}>
      <h2 className={css.titulo}>Saldo disponible</h2>
      {disponible != null ? <strong>{bs(disponible)}</strong>
        : errorWallet ? <p className={css.nota} role="alert">No se pudo consultar el saldo. <button className={css.enlace} type="button" onClick={() => void refetch()}>Reintentar</button></p>
        : <div role="status" aria-label="Cargando saldo disponible" aria-busy="true"><Skeleton ancho={132} alto={34} /></div>}

      {mensaje && (
        <div style={{ fontSize: 13, color: 'var(--ok-text)', background: 'var(--ok-bg)', borderRadius: 12, padding: '10px 12px', marginTop: 14 }}>{mensaje}</div>
      )}
      {error && <div style={{ fontSize: 13, color: 'var(--bad-text)', marginTop: 14 }}>{error}</div>}

      {!cuentas ? cuentasRetiro.isError
        ? <p className={css.nota} role="alert">No se pudieron cargar las cuentas. <button className={css.enlace} type="button" onClick={() => void cuentasRetiro.refetch()}>Reintentar</button></p>
        : <SkeletonFilas mensaje="Cargando opciones de retiro" filas={2} />
        : !cuentas.length ? (
        <div style={{ fontSize: 13, color: 'var(--text-soft)', background: 'var(--tint-50)', borderRadius: 12, padding: '10px 12px', marginTop: 16 }}>
          Para retirar, guarda primero la cuenta de la línea en «Cuentas para retiros».
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, marginTop: 16 }}>
          <Field label="Monto a retirar (Bs)" type="number" value={monto} onChange={(e) => setMonto(e.target.value)} />
          <label className={ui.field}>
            <span className={ui.fieldLabel}>A la cuenta</span>
            <select className={ui.fieldInput} value={elegida?.id ?? ''} onChange={(e) => setCuentaId(e.target.value)}>
              {(cuentas ?? []).map((c) => (
                <option key={c.id} value={c.id}>{describir(c)}</option>
              ))}
            </select>
          </label>
          <button
            className={ui.btnPrimary}
            style={{ fontSize: 14, justifySelf: 'end' }}
            disabled={disponible == null || !(Number(monto) > 0) || !elegida || retirar.isPending}
            onClick={() => retirar.mutate()}
          >
            {retirar.isPending ? 'Solicitando…' : 'Solicitar retiro'}
          </button>
        </div>
      )}
    </section>
  );
}

const NUEVA = { tipo: 'pago_movil' as CuentaRetiro['tipo'], alias: '', banco: '', numero: '', titular: '', documento: '', predeterminada: false };

/** Las cuentas bancarias o pago móvil de la línea para recibir retiros: se guardan una vez y se eligen al retirar. */
export function CuentasRetiro() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<(typeof NUEVA & { id?: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data: cuentas, isPending, isError, refetch } = useQuery({ queryKey: ['cuentas-retiro'], queryFn: getCuentasRetiro });

  const guardar = useMutation({
    mutationFn: () => guardarCuentaRetiro({ ...form!, alias: form!.alias || undefined, documento: form!.documento || undefined }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cuentas-retiro'] });
      setForm(null);
      setError(null);
    },
    onError: (e) => setError(e instanceof ApiError && e.code === 'demasiadas_cuentas' ? 'Máximo cinco cuentas guardadas.' : 'No se pudo guardar: banco, número y titular son obligatorios.'),
  });
  const eliminar = useMutation({
    mutationFn: (id: string) => eliminarCuentaRetiro(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['cuentas-retiro'] }),
  });
  const listo = form && form.banco.trim() && form.numero.trim() && form.titular.trim();

  return (
    <section className={css.caja}>
      <div className={css.filaAcciones}>
        <h2 className={css.titulo}>Cuentas para retiros</h2>
        {!form && cuentas && (
          <button className={ui.btnSecondary} style={{ marginLeft: 'auto', fontSize: 13 }} onClick={() => setForm({ ...NUEVA, predeterminada: !cuentas?.length })}>
            Agregar cuenta
          </button>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 14 }}>
        {(cuentas ?? []).map((c) => (
          <div key={c.id} className={css.cuentaGuardada}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>
                {c.alias || NOMBRE_TIPO[c.tipo]}{' '}
                {c.predeterminada && <StatusChip tono="info" size="sm">Predeterminada</StatusChip>}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                {NOMBRE_TIPO[c.tipo]} · {c.banco} · {c.numero} · {c.titular}{c.documento ? ` · ${c.documento}` : ''}
              </div>
            </div>
            <button className={ui.btnGhost} style={{ fontSize: 12 }} onClick={() => setForm({ tipo: c.tipo, alias: c.alias ?? '', banco: c.banco, numero: c.numero, titular: c.titular, documento: c.documento ?? '', predeterminada: c.predeterminada, id: c.id })}>
              Editar
            </button>
            <button style={{ fontSize: 12, fontWeight: 600, color: 'var(--bad-text)' }} onClick={() => eliminar.mutate(c.id)}>
              Quitar
            </button>
          </div>
        ))}
        {isPending && <SkeletonFilas mensaje="Cargando cuentas para retiros" filas={2} />}
        {isError && !cuentas && <p className={css.nota} role="alert">No se pudieron consultar las cuentas guardadas. <button className={css.enlace} type="button" onClick={() => void refetch()}>Reintentar</button></p>}
        {cuentas?.length === 0 && !form && (
          <div style={{ fontSize: 13, color: 'var(--text-soft)', padding: '6px 0' }}>Todavía no hay ninguna cuenta guardada.</div>
        )}
      </div>

      {form && (
        <div className={css.formCuenta}>
          <label className={ui.field}>
            <span className={ui.fieldLabel}>Tipo</span>
            <select className={ui.fieldInput} value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as CuentaRetiro['tipo'] })}>
              <option value="pago_movil">Pago Móvil</option>
              <option value="transferencia">Transferencia</option>
            </select>
          </label>
          <Field label="Alias (opcional)" placeholder="Cuenta principal" value={form.alias} onChange={(e) => setForm({ ...form, alias: e.target.value })} />
          <Field label="Banco" placeholder="Banesco" value={form.banco} onChange={(e) => setForm({ ...form, banco: e.target.value })} />
          <Field label={form.tipo === 'pago_movil' ? 'Teléfono' : 'Número de cuenta'} placeholder={form.tipo === 'pago_movil' ? '0414-1234567' : '0134-0000-00-0000000000'} value={form.numero} onChange={(e) => setForm({ ...form, numero: e.target.value })} />
          <Field label="Titular" value={form.titular} onChange={(e) => setForm({ ...form, titular: e.target.value })} />
          <Field label="Cédula o RIF del titular" placeholder="J-12345678-9" value={form.documento} onChange={(e) => setForm({ ...form, documento: e.target.value })} />
          <label style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
            <input type="checkbox" checked={form.predeterminada} onChange={(e) => setForm({ ...form, predeterminada: e.target.checked })} />
            Usar esta cuenta por defecto
          </label>
          {error && <div style={{ gridColumn: '1 / -1', fontSize: 13, color: 'var(--bad-text)' }}>{error}</div>}
          <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <button className={ui.btnSecondary} onClick={() => { setForm(null); setError(null); }}>Cancelar</button>
            <button className={ui.btnPrimary} disabled={!listo || guardar.isPending} onClick={() => guardar.mutate()}>
              {guardar.isPending ? 'Guardando…' : form.id ? 'Guardar cambios' : 'Guardar cuenta'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
