import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { getTurnosPropios, getUnidadesPropias, type UnidadPropia } from '../../lib/api/organizacion';
import { getWallet } from '../../lib/api/endpoints';
import { useAuth } from '../../stores/auth';
import { horaLimiteVenezuela } from '../../lib/time';
import { bolivares } from '../../lib/urbano';
import { MapaGoogle } from '../../components/ui/MapaGoogle';
import ui from '../../components/ui/ui.module.css';
import tabla from '../flota/flota.module.css';
import { RepartoUnidad } from './RepartoUnidad';
import s from './Organizacion.module.css';

export default function Propietario() {
  const usuarioId = useAuth(s => s.usuario?.id);
  const unidades = useQuery({ queryKey: ['mis-unidades', usuarioId], queryFn: getUnidadesPropias });
  const saldo = useQuery({ queryKey: ['wallet-propietario', usuarioId], queryFn: getWallet });
  const [id, seleccionar] = useState('');
  const actual = unidades.data?.find(u => u.documentId === id) ?? unidades.data?.[0];
  return <main className={s.pagina}>
    <header className={s.cabecera}><h1>Mis unidades</h1><Link className={ui.btnSecondary} to="/dispersion">Cuenta de dispersión</Link></header>
    {saldo.data && <dl className={s.cifras}>
      <div><dt>Saldo en Butaca</dt><dd>{bolivares(saldo.data.saldoBs)}</dd></div>
      <div><dt>Pendiente de dispersión</dt><dd>{bolivares(saldo.data.saldoPendienteDispersionBs ?? 0)}</dd></div>
    </dl>}
    {unidades.isPending && <p role="status">Consultando tus unidades…</p>}
    {unidades.isError && <p role="alert" className={s.error}>No se pudieron cargar tus unidades. <button className={ui.btnGhost} onClick={() => void unidades.refetch()}>Reintentar</button></p>}
    {unidades.data?.length === 0 && <p className={s.suave}>Tu línea todavía no te ha asignado ninguna unidad.</p>}
    {actual && <>
      <label className={`${ui.field} ${s.campo}`}><span>Unidad</span>
        <select className={ui.fieldInput} value={actual.documentId} onChange={e => seleccionar(e.target.value)}>
          {unidades.data?.map(u => <option key={u.documentId} value={u.documentId}>{u.numero} · {u.linea}{u.placa && ` · ${u.placa}`}</option>)}
        </select>
      </label>
      <UnidadTurnos key={actual.documentId} unidad={actual} />
      <RepartoUnidad key={`reparto-${actual.documentId}`} id={actual.documentId} />
    </>}
    {Boolean(saldo.data?.movimientos.length) && <section className={`${ui.card} ${s.seccion}`}>
      <h2>Movimientos de saldo</h2>
      <ul className={s.lista}>{saldo.data?.movimientos.map(m => <li key={m.documentId} className={s.fila}>
        <div><strong>{m.tipo === 'retiro' ? 'Dispersión' : m.tipo === 'reparto' ? 'Abono de pasaje' : 'Movimiento de saldo'}</strong>
          <p>{m.fecha ? horaLimiteVenezuela(m.fecha) : '—'}{m.unidad && ` · Unidad ${m.unidad}`}</p></div>
        <strong>{m.direccion === 'entrada' ? '+' : '−'}{bolivares(m.montoBs)}</strong>
      </li>)}</ul>
    </section>}
  </main>;
}

function UnidadTurnos({ unidad }: { unidad: UnidadPropia }) {
  const [mapa, mostrarMapa] = useState(false);
  const usuarioId = useAuth(s => s.usuario?.id);
  const turnos = useQuery({ queryKey: ['turnos-propietario', usuarioId, unidad.documentId], queryFn: () => getTurnosPropios(unidad.documentId) });
  const posicion = unidad.posicion;
  return <section className={`${ui.card} ${s.seccion}`}>
    <header className={s.cabecera}><div><h2>Unidad {unidad.numero}</h2><p>{[unidad.linea, unidad.placa, unidad.conductor].filter(Boolean).join(' · ')}</p></div>
      {posicion && <button className={ui.btnSecondary} aria-expanded={mapa} onClick={() => mostrarMapa(!mapa)}>{mapa ? 'Ocultar ubicación' : 'Ver última ubicación'}</button>}
    </header>
    {mapa && posicion && <MapaGoogle className={s.mapa} etiqueta={`Última ubicación de la unidad ${unidad.numero}`}
      centro={posicion} marcas={[{ ...posicion, titulo: `Unidad ${unidad.numero}` }]} zoom={15} />}
    <h3>Turnos recientes</h3>
    {turnos.isPending && <p role="status">Consultando turnos…</p>}
    {turnos.isError && <p role="alert" className={s.error}>No se pudieron cargar los turnos.</p>}
    {turnos.data?.length === 0 && <p>Todavía no hay turnos registrados.</p>}
    {Boolean(turnos.data?.length) && <div className={s.tabla}><table className={tabla.tabla}>
      <thead><tr><th>Inicio</th><th>Cierre</th><th>Vueltas</th><th>Kilómetros</th><th>Pasajes</th><th>Cobrado a bordo</th><th>Tu parte</th></tr></thead>
      <tbody>{turnos.data?.map(t => <tr key={t.documentId}>
        <td>{horaLimiteVenezuela(t.abiertoEn)}</td><td>{t.cerradoEn ? horaLimiteVenezuela(t.cerradoEn) : 'En curso'}</td>
        <td>{t.vueltas ?? 0}</td><td>{t.km ?? 0}</td><td>{t.pasajes}</td><td>{bolivares(t.cobradoBs)}</td><td>{bolivares(t.propietarioBs)}</td>
      </tr>)}</tbody>
    </table></div>}
  </section>;
}
