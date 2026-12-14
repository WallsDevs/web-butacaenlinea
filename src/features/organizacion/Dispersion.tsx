import { useState } from 'react';
import { SkeletonFilas } from '../../components/ui/Skeleton';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api/client';
import type { UnidadDto } from '../../lib/api/types';
import { errorOrganizacion, getDispersion, guardarDestino, type DestinoDispersion } from '../../lib/api/organizacion';
import { useAuth } from '../../stores/auth';
import { bolivares } from '../../lib/urbano';
import { fechaCorta } from '../../lib/time';
import { Field } from '../../components/ui/Field';
import { DialogoCatalogo } from '../../components/ui/DialogoCatalogo';
import ui from '../../components/ui/ui.module.css';
import { RepartoUnidad } from './RepartoUnidad';
import s from './Organizacion.module.css';

const ESTADOS = { preparada: 'Pendiente de envío', procesando: 'En proceso', pagada: 'Pagada', rechazada: 'Rechazada por el banco' };

export function CuentaDispersion() {
  const id = useAuth(s => s.usuario?.id);
  const clave = ['cuenta-dispersion', id];
  const cache = useQueryClient();
  const estado = useQuery({ queryKey: clave, queryFn: getDispersion, refetchInterval: 60_000 });
  const [editando, setEditando] = useState(false);
  const [tipo, setTipo] = useState<DestinoDispersion['tipo']>('transferencia');
  const guardar = useMutation({ mutationFn: guardarDestino, onSuccess: data => { cache.setQueryData(clave, data); setEditando(false); } });
  if (estado.isPending) return <section className={`${ui.card} ${s.seccion}`}>
    <header className={s.cabecera}><h2>Cuenta de dispersión</h2></header>
    <SkeletonFilas mensaje="Cargando la cuenta de dispersión" filas={2} />
  </section>;
  if (estado.isError) return <p role="alert" className={s.error}>No se pudo cargar la cuenta de dispersión. <button className={ui.btnGhost} onClick={() => void estado.refetch()}>Reintentar</button></p>;
  const { cuenta, bancoHabilitado, saldoPendienteBs, envios } = estado.data;
  const iniciar = () => { guardar.reset(); setTipo('transferencia'); setEditando(true); };
  return <section className={`${ui.card} ${s.seccion}`}>
    <header className={s.cabecera}><h2>Cuenta de dispersión</h2>
      <button className={ui.btnSecondary} onClick={iniciar}>{cuenta ? 'Actualizar cuenta' : 'Registrar cuenta'}</button>
    </header>
    <dl className={s.cifras}>
      <div><dt>Pendiente de dispersión</dt><dd>{bolivares(saldoPendienteBs)}</dd></div>
      <div><dt>Cuenta de destino</dt><dd>{cuenta ? `${cuenta.banco} · ${cuenta.terminacion}` : 'Por registrar'}</dd></div>
    </dl>
    <p>{cuenta?.rechazada ? 'El banco no pudo verificar la cuenta. Revisa los datos para recibir tu saldo.' : bancoHabilitado ? cuenta?.validada ? 'La dispersión se envía automáticamente a esta cuenta.'
      : cuenta ? 'Tu cuenta está pendiente de verificación. Mientras tanto, tu saldo queda pendiente.'
        : 'Registra tu cuenta para recibir la dispersión automática.'
      : 'Tu saldo queda pendiente hasta que Butaca active la conexión con el banco y verifique tu cuenta.'}</p>
    {Boolean(envios.length) && <div><h3>Transferencias</h3><ul className={s.lista}>{envios.map(e => <li key={e.documentId} className={s.fila}>
      <span>{fechaCorta(e.creadoEn)} · {ESTADOS[e.estado]}{e.referencia && ` · Ref. ${e.referencia}`}</span><strong>{bolivares(e.montoBs)}</strong>
    </li>)}</ul></div>}
    {editando && <DialogoCatalogo titulo="Registrar cuenta bancaria" cerrar={() => { if (!guardar.isPending) setEditando(false); }}>
      <form className={s.formulario} onSubmit={e => {
        e.preventDefault();
        const datos = new FormData(e.currentTarget);
        const texto = (clave: string) => String(datos.get(clave) ?? '').trim();
        guardar.mutate({ tipo, banco: texto('banco'), numero: texto('numero'), titular: texto('titular'), documento: texto('documento') });
      }}>
        <label className={ui.field}><span>Tipo de cuenta</span><select className={ui.fieldInput} value={tipo} onChange={e => setTipo(e.target.value as DestinoDispersion['tipo'])}>
          <option value="transferencia">Transferencia bancaria</option><option value="pago_movil">Pago móvil</option>
        </select></label>
        <Field label="Banco" name="banco" required maxLength={80} />
        <Field label={tipo === 'transferencia' ? 'Número de cuenta' : 'Teléfono afiliado'} name="numero" inputMode="numeric"
          required pattern={tipo === 'transferencia' ? '[0-9]{20}' : '04[0-9]{9}'} maxLength={tipo === 'transferencia' ? 20 : 11} />
        <Field label="Titular" name="titular" required maxLength={120} />
        <Field label="Cédula o RIF del titular" name="documento" required maxLength={30} />
        {guardar.isError && <p role="alert" className={s.error}>{errorOrganizacion(guardar.error)}</p>}
        <button className={ui.btnPrimary} disabled={guardar.isPending}>{guardar.isPending ? 'Guardando…' : 'Guardar cuenta'}</button>
      </form>
    </DialogoCatalogo>}
  </section>;
}

export default function Dispersion() {
  const usuario = useAuth(s => s.usuario);
  const unidad = useQuery({ queryKey: ['mi-unidad', usuario?.id], queryFn: () => api<UnidadDto | null>('/api/unidades/mi-unidad'),
    enabled: usuario?.role?.type === 'chofer' });
  return <main className={s.pagina}>
    <header className={s.cabecera}><h1>Dispersión</h1></header>
    <CuentaDispersion />
    {unidad.data && <RepartoUnidad id={unidad.data.documentId} />}
  </main>;
}
