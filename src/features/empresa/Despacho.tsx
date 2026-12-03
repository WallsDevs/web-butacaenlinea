import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { EncabezadoPantalla } from '../../components/ui/EncabezadoPantalla';
import { asignarChoferUnidad, getChoferes, getUnidades } from '../../lib/api/endpoints';
import { ApiError } from '../../lib/api/client';
import { useModulos } from '../../lib/useModulos';
import { useSeo } from '../../lib/seo';
import { useAuth } from '../../stores/auth';
import { TurnosUnidad } from '../flota/TurnosUnidad';
import EmpresaSalidas from './EmpresaSalidas';
import FlotaEnVivo from './FlotaEnVivo';
import ui from '../../components/ui/ui.module.css';
import panel from './GestionLinea.module.css';
import styles from '../flota/flota.module.css';

function Conductores({ conHistorial }: { conHistorial: boolean }) {
  const [params, setParams] = useSearchParams();
  const slug = useAuth(s => s.usuario?.linea?.slug);
  const fiscal = useAuth(s => s.usuario?.role?.type === 'fiscal');
  const cache = useQueryClient();
  const unidades = useQuery({ queryKey: ['unidades', slug], queryFn: () => getUnidades(slug), enabled: !!slug });
  const choferes = useQuery({ queryKey: ['choferes', slug], queryFn: getChoferes, enabled: !!slug });
  const unidad = unidades.data?.find(u => u.documentId === params.get('unidad'));
  const [eleccion, elegir] = useState<string | null>(null);
  const actual = unidad?.choferAsignado?.documentId ?? '';
  const guardar = useMutation({
    mutationFn: ({ id, chofer }: { id: string; chofer: string }) => asignarChoferUnidad(id, chofer || null),
    onSuccess: async () => {
      await Promise.all(['unidades', 'unidad', 'empresa-salidas', 'flota-en-vivo', 'buses-salida', 'buses-varias'].map(key =>
        cache.invalidateQueries({ queryKey: [key] })));
      elegir(null);
    },
  });

  return <>
    <section className={panel.panel}>
      <h2>Conductor de la unidad</h2>
      <p className={panel.nota}>La asignación se aplica a las salidas pendientes de esa buseta.</p>
      {unidades.isError || choferes.isError ? <p role="alert">No se pudieron cargar las asignaciones. <button type="button" className={ui.btnGhost} onClick={() => { void unidades.refetch(); void choferes.refetch(); }}>Reintentar</button></p>
        : unidades.isPending || choferes.isPending ? <p role="status">Cargando unidades y conductores…</p>
        : !unidades.data.length ? <p>La línea aún no tiene unidades registradas.</p> :
        <form onSubmit={e => { e.preventDefault(); if (unidad && eleccion !== null && eleccion !== actual && !guardar.isPending) guardar.mutate({ id: unidad.documentId, chofer: eleccion }); }}>
          <div className={panel.campos}>
            <label className={ui.field}><span>Buseta</span>
              <select className={ui.fieldInput} value={unidad?.documentId ?? ''} disabled={guardar.isPending} onChange={e => {
                setParams({ tab: 'conductores', unidad: e.target.value }, { replace: true }); elegir(null); guardar.reset();
              }}>
                <option value="">Selecciona una unidad</option>
                {unidades.data.map(u => <option key={u.documentId} value={u.documentId}>{u.numero} · {u.choferAsignado?.nombre || 'Sin conductor'}</option>)}
              </select>
            </label>
            <label className={ui.field}><span>Conductor asignado</span>
              <select className={ui.fieldInput} value={eleccion ?? actual} disabled={!unidad || guardar.isPending} onChange={e => { elegir(e.target.value); guardar.reset(); }}>
                <option value="">Sin conductor</option>
                {choferes.data.map(c => <option key={c.documentId} value={c.documentId}>{c.nombre}</option>)}
              </select>
            </label>
          </div>
          <div className={panel.pieForm}>
            {guardar.isError ? <p role="alert" className={panel.aviso}>{guardar.error instanceof ApiError && guardar.error.code === 'unidad_con_turno_abierto'
              ? 'Esta unidad tiene un turno abierto. El conductor debe cerrarlo antes del relevo.' : 'No se pudo guardar la asignación.'}</p>
              : guardar.isSuccess ? <p role="status">Asignación guardada.</p>
              : unidad && !actual && <p className={panel.aviso}>Asigna un conductor para que esta buseta pueda iniciar turno.</p>}
            <button type="submit" className={ui.btnPrimary} disabled={!unidad || eleccion === null || eleccion === actual || guardar.isPending}>
              {guardar.isPending ? 'Guardando…' : 'Guardar asignación'}
            </button>
          </div>
        </form>}
    </section>
    {unidad && conHistorial && <TurnosUnidad key={unidad.documentId} unidadId={unidad.documentId} soloResumen={fiscal} />}
  </>;
}

type Pestana = 'agenda' | 'conductores' | 'vivo';

export default function Despacho() {
  useSeo('Despacho — Butaca En Línea', undefined, { noindex: true });
  const [params, setParams] = useSearchParams();
  const { tiene, modulos, integracionActiva, errorConsulta, reintentar } = useModulos();
  const [programar, abrir] = useState(0);
  const agenda = tiene('urbano') || tiene('boleteria');
  const gps = tiene('mantenimiento') || tiene('urbano');
  const items: { id: Pestana; label: string }[] = [];
  if (agenda) items.push({ id: 'agenda', label: 'Agenda de salidas' });
  if (tiene('flota')) items.push({ id: 'conductores', label: 'Unidades y conductores' });
  if (gps) items.push({ id: 'vivo', label: 'Mapa en vivo' });
  const activa = items.find(p => p.id === params.get('tab'))?.id ?? items[0]?.id;

  return <div data-panel-empresa><div className={styles.contenido}>
    <EncabezadoPantalla titulo="Despacho" seccion="Operación"
      acciones={modulos && activa === 'agenda' && (tiene('urbano') || !integracionActiva) &&
        <button type="button" className={ui.btnPrimary} onClick={() => abrir(n => n + 1)}>Programar salida</button>}
      pestanas={modulos && activa ? { items, value: activa, onChange: tab => setParams({ tab }, { replace: true }) } : undefined} />
    {errorConsulta && modulos === null ? <p role="alert">No se pudo cargar el despacho. <button type="button" className={ui.btnGhost} onClick={reintentar}>Reintentar</button></p>
      : modulos === null ? <p role="status">Consultando módulos de la línea…</p>
      : activa === 'agenda' ? <EmpresaSalidas despacho abrirProgramar={programar} />
      : activa === 'conductores' ? <Conductores conHistorial={agenda || gps} />
      : activa === 'vivo' ? <FlotaEnVivo /> : <p>El despacho requiere un módulo de flota activo.</p>}
  </div></div>;
}
