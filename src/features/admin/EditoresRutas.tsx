import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Field } from '../../components/ui/Field';
import { StatusChip } from '../../components/ui/StatusChip';
import ui from '../../components/ui/ui.module.css';
import { ApiError } from '../../lib/api/client';
import { cambiarAccesoEditorRutas, crearEditorRutas, getEditoresRutas, type AdminEmpresa } from '../../lib/api/endpoints';
import { DialogoGestion } from '../empresa/DialogoGestion';
import estilos from './EditoresRutas.module.css';

const vacio = { nombreCorto: '', username: '', password: '' };
const errorDeAlta = (error: unknown) => {
  if (error instanceof ApiError && error.code === 'pin_invalido') return 'Ingresa una clave de seis dígitos.';
  if (error instanceof ApiError && error.code === 'no_se_pudo_crear') return 'El nombre de usuario ya está en uso.';
  return 'No se pudo crear el editor.';
};

export function EditoresRutas({ linea, cerrar }: { linea: AdminEmpresa; cerrar: () => void }) {
  const cliente = useQueryClient();
  const clave = ['admin-editores-rutas', linea.documentId];
  const lista = useQuery({ queryKey: clave, queryFn: () => getEditoresRutas(linea.documentId) });
  const [form, setForm] = useState(vacio);
  const crear = useMutation({
    mutationFn: () => crearEditorRutas(linea.documentId, {
      nombreCorto: form.nombreCorto.trim(), username: form.username.trim(), password: form.password,
    }),
    onSuccess: () => {
      setForm(vacio);
      void cliente.invalidateQueries({ queryKey: clave });
      void cliente.invalidateQueries({ queryKey: ['admin-empresas'] });
    },
  });
  const acceso = useMutation({
    mutationFn: ({ id, bloqueado }: { id: number; bloqueado: boolean }) => cambiarAccesoEditorRutas(linea.documentId, id, bloqueado),
    onSuccess: () => void cliente.invalidateQueries({ queryKey: clave }),
  });
  const valido = !!form.nombreCorto.trim() && !!form.username.trim() && /^\d{6}$/.test(form.password);

  return <DialogoGestion titulo="editores-rutas" cerrar={cerrar}>
    <div className={estilos.cabecera}>
      <div><h2 id="editores-rutas">Editores de rutas</h2><p>{linea.nombre}</p></div>
      <button type="button" className={ui.btnGhost} onClick={cerrar}>Cerrar</button>
    </div>
    <section aria-label="Editores de la línea" className={estilos.lista}>
      {lista.isPending && <p role="status">Cargando editores…</p>}
      {lista.isError && <p role="alert">No se pudieron consultar los accesos. <button className={ui.btnGhost} onClick={() => void lista.refetch()}>Reintentar</button></p>}
      {lista.data?.length === 0 && <p>Aún no hay editores en esta línea.</p>}
      {lista.data?.map(editor => <div key={editor.id} className={estilos.persona}>
        <div><strong>{editor.nombreCorto || editor.username}</strong><p>{editor.username}</p></div>
        <StatusChip tono={editor.bloqueado ? 'bad' : 'ok'} size="sm">{editor.bloqueado ? 'Bloqueado' : 'Activo'}</StatusChip>
        <button type="button" className={ui.btnGhost} disabled={acceso.isPending}
          onClick={() => acceso.mutate({ id: editor.id, bloqueado: !editor.bloqueado })}>{editor.bloqueado ? 'Reactivar' : 'Bloquear'}</button>
      </div>)}
      {acceso.isError && <p role="alert">No se pudo cambiar el acceso.</p>}
    </section>
    <form className={estilos.form} onSubmit={e => { e.preventDefault(); if (valido) crear.mutate(); }}>
      <h3>Agregar editor</h3>
      <Field label="Nombre" value={form.nombreCorto} maxLength={100} required onChange={e => setForm({ ...form, nombreCorto: e.target.value })} />
      <Field label="Usuario" autoComplete="off" value={form.username} maxLength={100} required onChange={e => setForm({ ...form, username: e.target.value })} />
      <Field label="Clave de seis dígitos" type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]{6}" required
        value={form.password} onChange={e => setForm({ ...form, password: e.target.value.replace(/\D/g, '').slice(0, 6) })} />
      {crear.isError && <p role="alert">{errorDeAlta(crear.error)}</p>}
      {crear.isSuccess && <p role="status">El editor ya puede entrar en la app con su usuario y clave.</p>}
      <button className={ui.btnPrimary} disabled={!valido || crear.isPending}>{crear.isPending ? 'Guardando…' : 'Crear editor'}</button>
    </form>
  </DialogoGestion>;
}
