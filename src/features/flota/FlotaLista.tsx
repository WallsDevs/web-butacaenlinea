import { useState } from 'react';
import { SkeletonFilas } from '../../components/ui/Skeleton';
import { Link } from 'react-router';
import { IconoNav } from '../../app/iconos';
import { capacidadPiso } from '../../lib/asientos';
import { useQuery } from '@tanstack/react-query';
import { getSalidas, getUnidades } from '../../lib/api/endpoints';
import { useAuth } from '../../stores/auth';
import { useModulos } from '../../lib/useModulos';
import { StatusChip } from '../../components/ui/StatusChip';
import { NuevaUnidad } from './NuevaUnidad';
import ui from '../../components/ui/ui.module.css';
import css from '../empresa/GestionLinea.module.css';

const ESTADO: Record<string, { label: string; tono: 'ok' | 'warn' | 'bad' | 'info' | 'neutral' }> = {
  disponible: { label: 'Activo', tono: 'ok' },
  en_ruta: { label: 'En Ruta', tono: 'info' },
  en_mantenimiento: { label: 'En Mantenimiento', tono: 'warn' },
  fuera_de_servicio: { label: 'Fuera de Servicio', tono: 'bad' },
};

export default function FlotaLista() {
  const [creando, setCreando] = useState(false);
  const slug = useAuth((s) => s.usuario)?.linea?.slug;
  const { tiene } = useModulos();
  const { data: unidades, isLoading, isError, refetch } = useQuery({ queryKey: ['unidades', slug], queryFn: () => getUnidades(slug) });
  const { data: viajando } = useQuery({
    queryKey: ['salidas-en-ruta', slug],
    queryFn: () => getSalidas({ estados: ['en_ruta'], lineaSlug: slug }),
    refetchInterval: 30_000,
    // «En ruta» sale de las salidas: solo existen con Boletería contratada
    enabled: tiene('boleteria'),
  });
  const destinoDe = new Map((viajando ?? []).map((s) => [s.unidad?.documentId, s.ruta?.destino]));

  return (
    <>
      <section className={css.directorio} aria-labelledby="inventario-unidades">
        <div className={css.cabecera}>
          <div className={css.grupoTitulo}>
            <IconoNav id="flota" size={21} /><h2 id="inventario-unidades">Unidades registradas</h2>
            {unidades && <span className={css.cantidad}>{unidades.length}</span>}
          </div>
          <button className={ui.btnPrimary} onClick={() => setCreando(true)}>Nueva unidad</button>
        </div>
        {isLoading ? <SkeletonFilas mensaje="Cargando unidades" columnas={5} />
          : isError ? <p className={css.estado} role="alert">No se pudieron cargar las unidades.<button onClick={() => void refetch()}>Reintentar</button></p>
          : !unidades?.length ? <p className={css.estado}>Registra tu primera unidad para configurar sus puestos y asignarle viajes.</p>
          : <table aria-labelledby="inventario-unidades">
              <thead><tr><th>Unidad</th><th>Placa</th><th>Puestos</th><th>Kilometraje</th><th>Estado</th><th>Ubicación</th></tr></thead>
              <tbody>{unidades.map(u => {
                const total = u.configuracionAsientos?.pisos?.reduce((s, p) => s + capacidadPiso(p), 0);
                const destino = destinoDe.get(u.documentId);
                const ubicacion = u.estado === 'en_ruta' ? (destino ? 'Hacia ' + destino : 'En viaje') : u.ubicacionActual;
                return (
                  <tr key={u.documentId}>
                    <td><div className={css.persona}>
                      <Link className={css.identidadUnidad} to={'/empresa/flota/' + u.documentId}><IconoNav id="flota" size={20} />Unidad {u.numero}</Link>
                      {u.marcaModelo && <small>{u.marcaModelo}</small>}
                    </div></td>
                    <td data-label="Placa">{u.placa || '—'}</td>
                    <td data-label="Puestos">{total ?? '—'}</td>
                    <td data-label="Kilometraje">{u.kilometraje.toLocaleString('es-VE')} km</td>
                    <td data-label="Estado"><StatusChip tono={ESTADO[u.estado]?.tono ?? 'neutral'} size="sm">{ESTADO[u.estado]?.label ?? u.estado}</StatusChip></td>
                    <td data-label="Ubicación">{ubicacion || '—'}</td>
                  </tr>
                );
              })}</tbody>
            </table>}
      </section>
      {creando && <NuevaUnidad onCerrar={() => setCreando(false)} />}
    </>
  );
}
