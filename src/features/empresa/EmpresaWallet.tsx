import { useState } from 'react';
import { SkeletonFilas } from '../../components/ui/Skeleton';
import { useQuery } from '@tanstack/react-query';
import { getWalletLinea } from '../../lib/api/endpoints';
import { fechaCorta, hora } from '../../lib/time';
import { StatusChip } from '../../components/ui/StatusChip';
import { EncabezadoPantalla } from '../../components/ui/EncabezadoPantalla';
import { CuentasRetiro, WalletEmpresa } from './WalletEmpresa';
import { DepositosTaquilla } from './DepositosTaquilla';
import { EstadoFinanzas } from './EstadoFinanzas';
import { RepartosAbordo } from './RepartosAbordo';
import { CuentaDispersion } from '../organizacion/Dispersion';
import { useModulos } from '../../lib/useModulos';
import css from './FinanzasLinea.module.css';
import styles from '../flota/flota.module.css';

const bs = (n: number) => `Bs ${n.toLocaleString('es-VE', { minimumFractionDigits: 2 })}`;
const NOMBRE_MOV: Record<string, string> = { reparto: 'Venta pagada con saldo', retiro: 'Retiro', ajuste: 'Ajuste', comision: 'Comisión', recarga: 'Abono', reembolso: 'Devolución al pasajero' };
/** El pasaje urbano lleva unidad; el boleto de viaje, su folio en la referencia. */
const nombreMov = (m: { tipo: string; unidad?: string | null; nota?: string | null }) =>
  m.tipo === 'pasaje'
    ? m.unidad ? 'Pasaje a bordo' : m.nota?.startsWith('Depósito de taquilla') ? 'Depósito de taquilla' : 'Boleto de viaje'
    : m.tipo === 'ajuste' && m.nota?.startsWith('Comisión devuelta') ? 'Comisión devuelta por Butaca' : (NOMBRE_MOV[m.tipo] ?? m.tipo);
const FILTROS = [
  { id: 'todo', label: 'Todo' },
  { id: 'urbano', label: 'Pasajes a bordo' },
  { id: 'viajes', label: 'Boletos de viaje' },
  { id: 'devoluciones', label: 'Devoluciones' },
  { id: 'retiros', label: 'Retiros' },
] as const;
type Filtro = (typeof FILTROS)[number]['id'];
const pasaFiltro = (f: Filtro, m: { tipo: string; unidad?: string | null }) =>
  f === 'todo' ||
  (f === 'urbano' && m.tipo === 'pasaje' && Boolean(m.unidad)) ||
  (f === 'viajes' && (m.tipo === 'pasaje' || m.tipo === 'reparto') && !m.unidad) ||
  (f === 'devoluciones' && m.tipo === 'reembolso') ||
  (f === 'retiros' && m.tipo === 'retiro');
const TONO_ESTADO: Record<string, 'ok' | 'warn' | 'bad' | 'neutral'> = { confirmado: 'ok', pendiente: 'warn', rechazado: 'bad' };

/**
 * La wallet de la línea como pantalla propia: lo que entra (pasajes urbanos
 * por QR y ventas cobradas con wallet, ya sin la comisión), lo que sale
 * (retiros al banco) y la solicitud de retiro.
 */
export default function EmpresaWallet() {
  const { contrato } = useModulos();
  const { data: wallet, isLoading, isError, refetch } = useQuery({ queryKey: ['wallet-linea'], queryFn: getWalletLinea, refetchInterval: 30_000 });
  const [filtro, setFiltro] = useState<Filtro>('todo');
  const movimientos = wallet?.movimientos ?? [];
  const visibles = movimientos.filter((m) => pasaFiltro(filtro, m));
  const entradasConfirmadas = movimientos.filter((m) => m.direccion === 'entrada' && m.estado === 'confirmado');
  const retirosPendientes = movimientos.filter((m) => m.tipo === 'retiro' && m.estado === 'pendiente');
  const cobradoBs = entradasConfirmadas.reduce((s, m) => s + m.montoBs, 0);
  const pendienteBs = retirosPendientes.reduce((s, m) => s + m.montoBs, 0);

  return (
    <div className={`${styles.contenido} ${css.superficie}`}>
      <EncabezadoPantalla
        titulo="Saldo de la línea"
        chip={retirosPendientes.length > 0 && <StatusChip tono="warn">{retirosPendientes.length} {retirosPendientes.length === 1 ? 'retiro en proceso' : 'retiros en proceso'}</StatusChip>}
        descripcion="Consulta lo cobrado por la línea y solicita retiros a tus cuentas registradas."
      />
      <RepartosAbordo ambito="empresa" />
      <div className={css.saldo}>
        <div className={css.gestionMovimientos}>
          <section className={css.panel}>
            <div className={css.cabecera}>
              <div><h2>Movimientos</h2>
              {wallet && <p>{entradasConfirmadas.length} {entradasConfirmadas.length === 1 ? 'cobro' : 'cobros'} por {bs(cobradoBs)}{pendienteBs ? ` · ${bs(pendienteBs)} en retiros por procesar` : ''}</p>}</div>
            </div>
            <div role="group" aria-label="Filtrar movimientos" className={css.pestanas}>
              {FILTROS.map((f) => (
                <button key={f.id} type="button" aria-pressed={filtro === f.id} onClick={() => setFiltro(f.id)}>{f.label}</button>
              ))}
            </div>
            {isError ? <EstadoFinanzas icono="wallet" mensaje="No se pudieron cargar los movimientos." reintentar={() => void refetch()}/> :
              isLoading ? <SkeletonFilas mensaje="Cargando movimientos de saldo" columnas={4} /> :
              !visibles.length ? <EstadoFinanzas icono="wallet" mensaje={movimientos.length ? 'Sin movimientos de este tipo' : 'Todavía no hay movimientos'}/> :
              <table className={`${css.tabla} ${css.fichas}`} aria-label="Movimientos de saldo">
                <thead><tr><th>Movimiento</th><th>Fecha</th><th>Estado</th><th className={css.importe}>Monto</th></tr></thead>
                <tbody>{visibles.map(m => <tr key={m.documentId}>
                  <td data-label="Movimiento">{nombreMov(m)}{m.unidad ? ` · unidad ${m.unidad}` : ''}
                    {m.tipo !== 'pasaje' && m.contraparte && m.contraparte !== 'Retiro' ? ` · ${m.contraparte}` : ''}
                    {m.referencia && !m.nota?.includes(m.referencia) && <small>{m.tipo === 'pasaje' || m.tipo === 'reembolso' ? 'Boleto' : 'Ref.'} {m.referencia}</small>}
                    {m.nota && <small>{m.nota}</small>}
                  </td>
                  <td data-label="Fecha">{fechaCorta(m.fecha)}<small>{hora(m.fecha)}</small></td>
                  <td data-label="Estado"><StatusChip tono={TONO_ESTADO[m.estado] ?? 'neutral'} size="sm">{m.estado}</StatusChip></td>
                  <td data-label="Monto" className={css.importe}><strong style={{ color: m.direccion === 'entrada' ? 'var(--ok-text)' : undefined }}>{m.direccion === 'entrada' ? '+' : '−'}{bs(m.montoBs)}</strong></td>
                </tr>)}</tbody>
              </table>}
          </section>
          <DepositosTaquilla />
        </div>
        <div className={css.gestion}>
          {contrato?.politicaReparto && <CuentaDispersion />}
          <WalletEmpresa />
          <CuentasRetiro />
        </div>
      </div>
    </div>
  );
}
