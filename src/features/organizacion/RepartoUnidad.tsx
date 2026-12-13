import { useDeferredValue, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Field } from '../../components/ui/Field';
import ui from '../../components/ui/ui.module.css';
import { getUsuariosEmpresa } from '../../lib/api/endpoints';
import { asignarPropietario, buscarPropietarios, errorOrganizacion, getReglaUnidad, guardarReglaUnidad, RESPONSABLES_REPARTO } from '../../lib/api/organizacion';
import { useAuth } from '../../stores/auth';
import s from './Organizacion.module.css';

export function RepartoUnidad({ id, asignacion = false }: { id: string; asignacion?: boolean }) {
  const usuario = useAuth(s => s.usuario);
  const clave = ['regla-reparto', usuario?.id, id];
  const cache = useQueryClient();
  const [elegido, setElegido] = useState('');
  const [porcentaje, setPorcentaje] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const consulta = useDeferredValue(busqueda.trim());
  const esAdmin = usuario?.role?.type === 'superadmin';
  const regla = useQuery({ queryKey: clave, queryFn: () => getReglaUnidad(id) });
  const personal = useQuery({ queryKey: ['empresa-usuarios', usuario?.id], queryFn: getUsuariosEmpresa, enabled: asignacion && !esAdmin });
  const propietarios = useQuery({ queryKey: ['admin-propietarios', consulta], queryFn: () => buscarPropietarios(consulta), enabled: asignacion && esAdmin });
  const guardar = useMutation({ mutationFn: (valor: number | null) => guardarReglaUnidad(id, valor),
    onSuccess: data => { cache.setQueryData(clave, data); setPorcentaje(''); } });
  const asignar = useMutation({ mutationFn: (propietario: number) => asignarPropietario(id, propietario),
    onSuccess: data => { cache.setQueryData(clave, data); setElegido(''); setPorcentaje(''); } });
  const p = regla.data?.politica;
  if (regla.isPending) return null;
  if (regla.isError) return <p role="alert" className={s.error}>No se pudo consultar la regla de la unidad.</p>;
  if (!p && !asignacion) return null;
  return <section className={`${ui.card} ${s.seccion}`}>
    <h2>{p ? 'Reparto de la unidad' : 'Propietario de la unidad'}</h2>
    {asignacion && <form className={s.acciones} onSubmit={e => { e.preventDefault(); asignar.mutate(Number(elegido)); }}>
      {esAdmin && <Field label="Buscar propietario" type="search" value={busqueda} onChange={e => { setBusqueda(e.target.value); setElegido(''); }} />}
      <label className={ui.field}><span>Propietario {regla.data?.propietario && `· ${regla.data.propietario}`}</span>
        <select className={ui.fieldInput} value={elegido} onChange={e => setElegido(e.target.value)} required>
          <option value="">{regla.data?.propietario ? 'Cambiar propietario' : 'Selecciona un propietario'}</option>
          {(esAdmin ? propietarios.data : personal.data)?.filter(u => u.rol === 'propietario' && !u.bloqueado && u.id !== regla.data?.propietarioUsuarioId)
            .map(u => <option key={u.id} value={u.id}>{u.nombreCorto ?? u.username}</option>)}
        </select>
      </label>
      <button className={ui.btnSecondary} disabled={!elegido || asignar.isPending}>Asignar propietario</button>
    </form>}
    {asignacion && personal.data?.every(u => u.rol !== 'propietario' || u.bloqueado) && <p>Registra un propietario en Personal para asignarlo a la unidad.</p>}
    {p && <p>Línea {p.lineaPct} % después de la comisión · Conductor {p.conductorPct} % del resto · Configura {RESPONSABLES_REPARTO[p.responsable].toLowerCase()}</p>}
    {p && regla.data?.editable && <form className={s.acciones} onSubmit={e => { e.preventDefault(); guardar.mutate(Number(porcentaje)); }}>
      <Field label="Porcentaje del conductor" type="number" min={0} max={100} step="0.01" required
        value={porcentaje} placeholder={String(p.conductorPct)} onChange={e => setPorcentaje(e.target.value)} />
      <button className={ui.btnPrimary} disabled={guardar.isPending || !porcentaje}>Guardar para próximos turnos</button>
      {regla.data.excepcion && <button type="button" className={ui.btnGhost} disabled={guardar.isPending} onClick={() => guardar.mutate(null)}>Usar porcentaje general</button>}
    </form>}
    {(guardar.isError || asignar.isError) && <p role="alert" className={s.error}>{errorOrganizacion(guardar.error ?? asignar.error)}</p>}
    {(guardar.isSuccess || asignar.isSuccess) && <p role="status">Cambios guardados.</p>}
  </section>;
}
