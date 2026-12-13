import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { DialogoCatalogo } from '../../components/ui/DialogoCatalogo';
import { Field } from '../../components/ui/Field';
import ui from '../../components/ui/ui.module.css';
import { crearLineaAfiliada, getContratosCentral, getReporteCentral, type CifrasCentral } from '../../lib/api/organizacion';
import { bolivares } from '../../lib/urbano';
import { useAuth } from '../../stores/auth';
import tabla from '../flota/flota.module.css';
import { FormOrganizacion } from './FormOrganizacion';
import s from './Organizacion.module.css';

const usd = (n: number) => n.toLocaleString('es-VE', { style: 'currency', currency: 'USD' });

function Totales({ total }: { total: CifrasCentral & { unidades: number } }) {
  return <dl className={s.cifras}>
    <div><dt>Unidades</dt><dd>{total.unidades}</dd></div>
    <div><dt>Turnos iniciados</dt><dd>{total.turnos}</dd></div>
    <div><dt>Pasajes a bordo</dt><dd>{total.pasajesAbordo}</dd></div>
    <div><dt>Cobrado a bordo</dt><dd>{bolivares(total.cobradoBs)}</dd></div>
    <div><dt>Boletos confirmados</dt><dd>{total.boletos}</dd></div>
    <div><dt>Ventas en boletería</dt><dd>{usd(total.ventasUsd)}</dd></div>
    <div><dt>Pendiente de dispersión</dt><dd>{bolivares(total.pendienteDispersionBs)}</dd></div>
  </dl>;
}

const columnas = <><th>Turnos</th><th>Pasajes</th><th>Cobrado a bordo</th><th>Boletos</th><th>Ventas en boletería</th><th>Pendiente de dispersión</th></>;
const celdas = (c: CifrasCentral) => <><td>{c.turnos}</td><td>{c.pasajesAbordo}</td><td>{bolivares(c.cobradoBs)}</td>
  <td>{c.boletos}</td><td>{usd(c.ventasUsd)}</td><td>{bolivares(c.pendienteDispersionBs)}</td></>;

export default function Central() {
  const sesion = useAuth(s => s.usuario);
  const queryClient = useQueryClient();
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Caracas' });
  const [periodo, setPeriodo] = useState({ desde: hoy, hasta: hoy });
  const [linea, setLinea] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const periodoValido = Boolean(periodo.desde && periodo.hasta && periodo.desde <= periodo.hasta);
  const reporte = useQuery({ queryKey: ['reporte-central', sesion?.central?.documentId, periodo], enabled: periodoValido,
    queryFn: () => getReporteCentral(periodo.desde, periodo.hasta) });
  const contratos = useQuery({ queryKey: ['contrato-central', sesion?.central?.documentId], queryFn: () => getContratosCentral() });
  const actual = reporte.data?.lineas.find(l => l.documentId === linea);
  const contrato = contratos.data?.find(c => c.vigenteDesde <= hoy && (!c.vigenteHasta || hoy < c.vigenteHasta));

  return <main className={s.pagina}>
    <header className={s.cabecera}><h1>{sesion?.central?.nombre ?? 'Central de transporte'}</h1>
      <div className={s.acciones}><Link className={ui.btnSecondary} to="/central/facturas">Facturas</Link>
        <button className={ui.btnPrimary} onClick={() => setCreando(true)}>Crear línea</button></div>
    </header>
    <section className={`${ui.card} ${s.seccion}`}>
      <h2>Reporte de la central</h2>
      <div className={s.acciones}>
        <Field label="Desde" type="date" value={periodo.desde} max={periodo.hasta || hoy} onChange={e => setPeriodo({ ...periodo, desde: e.target.value })} />
        <Field label="Hasta" type="date" value={periodo.hasta} min={periodo.desde} onChange={e => setPeriodo({ ...periodo, hasta: e.target.value })} />
        <button className={ui.btnSecondary} onClick={() => setPeriodo({ desde: hoy, hasta: hoy })}>Hoy</button>
        <button className={ui.btnSecondary} onClick={() => setPeriodo({ desde: `${hoy.slice(0, 7)}-01`, hasta: hoy })}>Este mes</button>
      </div>
      {!periodoValido && <p role="alert" className={s.error}>Selecciona un período válido.</p>}
      {periodoValido && reporte.isPending && <p role="status">Cargando reporte…</p>}
      {reporte.isError && <p role="alert" className={s.error}>No se pudo cargar el reporte. <button className={ui.btnGhost} onClick={() => void reporte.refetch()}>Reintentar</button></p>}
      {reporte.data && <Totales total={reporte.data.totales} />}
    </section>
    {reporte.data && <section className={`${ui.card} ${s.seccion}`}>
      <h2>Líneas afiliadas</h2>
      {reporte.data.lineas.length ? <div className={s.tabla}><table className={tabla.tabla}>
        <thead><tr><th>Línea</th><th>Unidades</th>{columnas}<th aria-label="Acciones" /></tr></thead>
        <tbody>{reporte.data.lineas.map(l => <tr key={l.documentId}>
          <th scope="row">{l.nombre}{!l.activa && ' · Inactiva'}</th><td>{l.unidades.length}</td>{celdas(l.cifras)}
          <td><button className={ui.btnSecondary} aria-expanded={linea === l.documentId}
            onClick={() => setLinea(linea === l.documentId ? null : l.documentId)}>{linea === l.documentId ? 'Ocultar unidades' : 'Ver unidades'}</button></td>
        </tr>)}</tbody>
      </table></div> : <p>Aún no hay líneas afiliadas.</p>}
    </section>}
    {actual && <section className={`${ui.card} ${s.seccion}`}>
      <h2>Unidades de {actual.nombre}</h2>
      <p>Línea {bolivares(actual.cifras.lineaBs)} · Propietarios {bolivares(actual.cifras.propietarioBs)} · Conductores {bolivares(actual.cifras.conductorBs)} · Butaca {bolivares(actual.cifras.comisionBs)}</p>
      {actual.unidades.length ? <div className={s.tabla}><table className={tabla.tabla}>
        <thead><tr><th>Unidad</th><th>Placa</th>{columnas}</tr></thead>
        <tbody>{actual.unidades.map(u => <tr key={u.documentId}>
          <th scope="row">{u.numero}</th><td>{u.placa || '—'}</td>{celdas(u.cifras)}
        </tr>)}</tbody>
      </table></div> : <p>La línea todavía no ha registrado unidades.</p>}
    </section>}
    {contratos.data && <section className={`${ui.card} ${s.seccion}`}>
      <h2>Contrato de la central</h2>
      {contrato ? <p>Versión {contrato.version} · {contrato.estado === 'vencido' ? 'Vencido' : 'Vigente'} · Desde {contrato.vigenteDesde}
        {contrato.venceEn && ` hasta ${contrato.venceEn}`}</p> : <p>La central está pendiente de contrato.</p>}
    </section>}
    {creando && <DialogoCatalogo titulo="Crear línea afiliada" cerrar={() => setCreando(false)}>
      <FormOrganizacion cerrar={() => setCreando(false)} guardar={async datos => {
        await crearLineaAfiliada(datos);
        await queryClient.invalidateQueries({ queryKey: ['reporte-central'] });
      }} />
    </DialogoCatalogo>}
  </main>;
}
