import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { eliminarMetodoPago, getMetodosPago, guardarMetodoPago } from '../../lib/api/endpoints';
import { Field } from '../../components/ui/Field';
import { StatusChip } from '../../components/ui/StatusChip';
import { PaginaPasajero } from './CuentaLayout';
import css from './FinanzasPasajero.module.css';
import type { MetodoPagoCliente } from '../../lib/api/types';
import ui from '../../components/ui/ui.module.css';

const NOMBRE_TIPO: Record<string, string> = {
  pago_movil: 'Pago Móvil',
  transferencia: 'Transferencia',
  zelle: 'Zelle',
  tarjeta_cop: 'Tarjeta COP',
};

/** Métodos de pago guardados: se precargan en el checkout. */
export default function MetodosPago() {
  const queryClient = useQueryClient();
  const [editando, setEditando] = useState<Partial<MetodoPagoCliente> | null>(null);

  const { data: metodos, isLoading, isError, refetch } = useQuery({ queryKey: ['metodos-pago'], queryFn: getMetodosPago });

  const guardar = useMutation({
    mutationFn: (m: Partial<MetodoPagoCliente>) => guardarMetodoPago(m),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['metodos-pago'] });
      setEditando(null);
    },
  });
  const eliminar = useMutation({
    mutationFn: (id: string) => eliminarMetodoPago(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['metodos-pago'] }),
  });

  return (
    <PaginaPasajero titulo="Métodos de pago" acciones={!editando && (
      <button type="button" className={ui.btnPrimary} onClick={() => {
        guardar.reset();
        setEditando({ tipo: 'pago_movil', predeterminado: !metodos?.length });
      }}>Agregar método de pago</button>
    )}>
      <div className={css.contenido}>
        {editando && (
          <form key={editando.documentId ?? 'nuevo'} className={css.editor} aria-labelledby="titulo-metodo" onSubmit={evento => {
            evento.preventDefault();
            if (!guardar.isPending && editando.tipo) guardar.mutate(editando);
          }}>
            <h2 id="titulo-metodo">{editando.documentId ? 'Editar método' : 'Nuevo método de pago'}</h2>
            <div className={css.camposMetodo}>
              <label className={ui.field}>
                <span className={ui.fieldLabel}>Tipo</span>
                <select
                  className={ui.fieldInput}
                  autoFocus
                  value={editando.tipo ?? 'pago_movil'}
                  onChange={(e) => setEditando({ ...editando, tipo: e.target.value as MetodoPagoCliente['tipo'] })}
                >
                  {Object.entries(NOMBRE_TIPO).map(([v, n]) => (
                    <option key={v} value={v}>{n}</option>
                  ))}
                </select>
              </label>
              <Field label="Alias (ej. Mi pago móvil)" value={editando.alias ?? ''} onChange={(e) => setEditando({ ...editando, alias: e.target.value })} />
              <Field label="Banco" value={editando.banco ?? ''} onChange={(e) => setEditando({ ...editando, banco: e.target.value })} />
              <Field type="tel" label="Teléfono asociado" value={editando.telefonoPago ?? ''} onChange={(e) => setEditando({ ...editando, telefonoPago: e.target.value })} />
              <Field label="Titular" value={editando.titular ?? ''} onChange={(e) => setEditando({ ...editando, titular: e.target.value })} />
              <Field label="Documento del titular" value={editando.documentoTitular ?? ''} onChange={(e) => setEditando({ ...editando, documentoTitular: e.target.value })} />
            </div>
            <label className={css.predeterminado}>
              <input
                type="checkbox"
                checked={Boolean(editando.predeterminado)}
                onChange={(e) => setEditando({ ...editando, predeterminado: e.target.checked })}
              />
              Usar como método predeterminado
            </label>
            {guardar.isError && <p className={css.error} role="alert">No pudimos guardar el método de pago. Inténtalo de nuevo.</p>}
            <div className={css.botones}>
              <button type="button" className={ui.btnSecondary} disabled={guardar.isPending} onClick={() => setEditando(null)}>Cancelar</button>
              <button className={ui.btnPrimary} disabled={guardar.isPending || !editando.tipo}>
                {guardar.isPending ? 'Guardando…' : 'Guardar'}
              </button>
            </div>
          </form>
        )}
        {isError && <div className={css.estado} role="status">
          <p>No pudimos cargar los métodos de pago.</p>
          <button className={ui.btnGhost} onClick={() => void refetch()}>Reintentar</button>
        </div>}
        {eliminar.isError && <p className={css.error} role="alert">No pudimos eliminar el método de pago. Inténtalo de nuevo.</p>}
        {isLoading && <p className={css.estado} role="status">Cargando métodos de pago…</p>}
        {metodos?.length === 0 && !editando && <p className={`${css.panel} ${css.estado}`}>Aún no has guardado un método de pago.</p>}
        {!!metodos?.length && (
          <div className={css.panel}>
            <table className={`${css.tabla} ${css.metodos}`} aria-label="Métodos de pago guardados">
              <thead><tr><th scope="col">Método</th><th scope="col">Datos de pago</th><th scope="col">Titular</th><th scope="col">Acciones</th></tr></thead>
              <tbody>{metodos.map(m => (
                <tr key={m.documentId}>
                  <th scope="row" className={css.concepto}>
                    {m.alias || NOMBRE_TIPO[m.tipo]}
                    {m.alias && m.alias !== NOMBRE_TIPO[m.tipo] && <small>{NOMBRE_TIPO[m.tipo]}</small>}
                    {m.predeterminado && <span className={css.insignia}><StatusChip tono="info" size="sm">Predeterminado</StatusChip></span>}
                  </th>
                  <td className={css.datos}>{m.banco || m.telefonoPago || '—'}{m.banco && m.telefonoPago && <small>{m.telefonoPago}</small>}</td>
                  <td className={css.titular}>{m.titular || '—'}</td>
                  <td className={css.operaciones}>
                    <button type="button" disabled={guardar.isPending} className={ui.btnGhost} onClick={() => {
                      guardar.reset();
                      setEditando(m);
                    }}>Editar</button>
                    <button type="button" className={css.eliminar} disabled={eliminar.isPending || guardar.isPending}
                      onClick={() => eliminar.mutate(m.documentId)}>Eliminar</button>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
    </PaginaPasajero>
  );
}
