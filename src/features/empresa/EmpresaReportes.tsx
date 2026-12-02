import { useState } from 'react';
import { Cargando } from '../../components/ui/PantallaCarga';
import { useQuery } from '@tanstack/react-query';
import { getReportesEmpresa } from '../../lib/api/endpoints';
import { ApiError } from '../../lib/api/client';
import { fechaParaInput, hoyISO } from '../../lib/time';
import { Field } from '../../components/ui/Field';
import { EncabezadoPantalla } from '../../components/ui/EncabezadoPantalla';

import { StatusChip } from '../../components/ui/StatusChip';
import ui from '../../components/ui/ui.module.css';
import styles from '../flota/flota.module.css';
import css from './FinanzasLinea.module.css';
import { EstadoFinanzas } from './EstadoFinanzas';

const NOMBRE_CLAVE: Record<string, string> = {
  web: 'Venta web',
  wallet: 'Saldo Butaca',
  pos: 'Taquilla',
  efectivo_bs: 'Efectivo Bs',
  efectivo_usd: 'Efectivo USD',
  pago_movil: 'Pago Móvil',
  transferencia: 'Transferencia',
  punto_venta: 'Punto de venta',
  tarjeta_cop: 'Pesos COP',
  zelle: 'Zelle',
};

function Tabla({ titulo, filas }: { titulo: string; filas: { clave: string; boletos: number; totalUsd: number }[] }) {
  return (
    <section className={css.panel}>
      <div className={css.cabecera}><h2>{titulo}</h2></div>
      <table aria-label={titulo} className={css.tabla}>
        <tbody>
          {filas.map((f) => (
            <tr key={f.clave}>
              <td>{NOMBRE_CLAVE[f.clave] ?? f.clave}</td>
              <td style={{ color: 'var(--text-soft)' }}>{f.boletos} {f.boletos === 1 ? 'boleto' : 'boletos'}</td>
              <td style={{ textAlign: 'right', fontWeight: 700 }}>
                $ {f.totalUsd.toLocaleString('es-VE', { minimumFractionDigits: 2 })}
              </td>
            </tr>
          ))}
          {!filas.length && (
            <tr>
              <td colSpan={3} style={{ color: 'var(--text-soft)', textAlign: 'center', padding: 18 }}>Sin ventas en el período.</td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}

/** Reportes de la empresa: ventas por período + liquidaciones de comisión. */
export default function EmpresaReportes() {
  const [desde, setDesde] = useState(() => {
    const d = new Date(Date.now() - 6 * 24 * 3600 * 1000);
    return fechaParaInput(d);
  });
  const [hasta, setHasta] = useState(hoyISO());

  const periodoValido = Boolean(desde && hasta && desde <= hasta);
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['empresa-reportes', desde, hasta],
    queryFn: () => getReportesEmpresa(desde, hasta),
    retry: 1,
    enabled: periodoValido,
  });
  const codigo = error instanceof ApiError ? `${error.status || 'sin conexión'} · ${error.code}` : error ? String(error) : null;

  return (
    <div className={`${styles.contenido} ${css.superficie}`}>
      <EncabezadoPantalla titulo="Reportes" descripcion="Revisa las ventas y la comisión de la línea para el período que elijas." />
      <section className={css.panel} aria-label="Período del reporte">
        <div className={css.filtros}>
          <Field label="Desde" type="date" max={hasta || undefined} value={desde} onChange={(e) => setDesde(e.target.value)} />
          <Field label="Hasta" type="date" min={desde || undefined} value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </div>
        {!periodoValido && <EstadoFinanzas icono="reportes" mensaje="Elige un período válido." detalle="La fecha final debe ser igual o posterior a la inicial." />}
      </section>
      {!periodoValido ? null : error ? (
        <div className={ui.card} style={{ padding: 28, textAlign: 'center' }}>
          <div style={{ fontWeight: 700 }}>No se pudo calcular el reporte</div>
          <div style={{ fontSize: 13, color: 'var(--text-soft)', marginTop: 6 }}>
            {error instanceof ApiError && error.status === 401
              ? 'Tu sesión venció: vuelve a entrar.'
              : error instanceof ApiError && error.code === 'modulo_no_contratado'
                ? 'Tu contrato no incluye reportes de venta.'
                : `El servidor respondió: ${codigo}.`}
          </div>
          <button className={ui.btnSecondary} style={{ marginTop: 14 }} onClick={() => refetch()}>Reintentar</button>
        </div>
      ) : isLoading || !data ? (
        <Cargando mensaje="Calculando el reporte…" />
      ) : (
        <>
          <dl className={css.metricas}>
            {[
              { n: String(data.totales.boletos), label: 'Boletos vendidos' },
              { n: `$ ${data.totales.totalUsd.toLocaleString('es-VE', { minimumFractionDigits: 2 })}`, label: 'Ventas del período' },
              { n: String(data.totales.anulados), label: 'Anulaciones' },
              { n: `$ ${data.totales.comisionUsd.toLocaleString('es-VE', { minimumFractionDigits: 2 })}`, label: 'Comisión de plataforma' },
            ].map((c) => (
              <div key={c.label}>
                <dt>{c.label}</dt>
                <dd>{c.n}</dd>
              </div>
            ))}
          </dl>

          <div className={css.informes}>
            <Tabla titulo="Por día" filas={data.porDia} />
            <Tabla titulo="Por canal" filas={data.porCanal} />
            <Tabla titulo="Por método de pago" filas={data.porMetodo} />
            <Tabla titulo="Por cajero" filas={data.porCajero} />
          </div>

          <section className={css.panel}>
            <div className={css.cabecera}><h2>Liquidaciones de comisión</h2></div>
            <table className={`${css.tabla} ${css.fichas}`} aria-label="Liquidaciones de comisión">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Boletos</th>
                  <th>Ventas</th>
                  <th>Comisión</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {data.liquidaciones.map((l) => (
                  <tr key={l.documentId}>
                    <td data-label="Fecha">{l.fecha}</td>
                    <td data-label="Boletos">{l.boletos}</td>
                    <td data-label="Ventas">$ {l.ventasUsd.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</td>
                    <td data-label="Comisión">$ {l.comisionUsd.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</td>
                    <td data-label="Estado">
                      {l.estado === 'cobrada' ? (
                        <StatusChip tono="ok" size="sm">Cobrada</StatusChip>
                      ) : l.estado === 'retenida' ? (
                        <StatusChip tono="ok" size="sm">Retenida por Butaca</StatusChip>
                      ) : (
                        <StatusChip tono="warn" size="sm">Pendiente</StatusChip>
                      )}
                    </td>
                  </tr>
                ))}
                {!data.liquidaciones.length && (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-soft)', padding: 20 }}>
                      Sin liquidaciones en el período.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
