import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { errorOrganizacion, getCuentasPorValidar, getDestinoParaValidar, validarDestino } from '../../lib/api/organizacion';
import { Field } from '../../components/ui/Field';
import { DialogoCatalogo } from '../../components/ui/DialogoCatalogo';
import ui from '../../components/ui/ui.module.css';
import s from '../organizacion/Organizacion.module.css';

export default function AdminDispersion() {
  const cache = useQueryClient();
  const [id, setId] = useState<number | null>(null);
  const cola = useQuery({ queryKey: ['admin-cuentas-dispersion'], queryFn: getCuentasPorValidar });
  const datos = useMutation({ mutationFn: getDestinoParaValidar, gcTime: 0 });
  const ver = (id: number) => { setId(id); datos.mutate(id); };
  const cerrar = () => { datos.reset(); validar.reset(); setId(null); };
  const validar = useMutation({ mutationFn: (referencia: string) => validarDestino(id!, datos.data!.version, referencia),
    onSuccess: () => { cerrar(); void cache.invalidateQueries({ queryKey: ['admin-cuentas-dispersion'] }); } });
  return <main className={s.pagina}>
    <header className={s.cabecera}><h1>Cuentas de dispersión</h1></header>
    <section className={`${ui.card} ${s.seccion}`}>
      <h2>Pendientes de verificación</h2>
      {cola.isPending && <p role="status">Cargando cuentas…</p>}
      {cola.isError && <p role="alert" className={s.error}>No se pudieron cargar las cuentas.</p>}
      {cola.data?.length === 0 && <p>Las cuentas nuevas aparecerán aquí.</p>}
      <ul className={s.lista}>{cola.data?.map(c => <li className={s.fila} key={c.id}>
        <div><strong>{c.titular}</strong><p>{c.banco} · Terminación {c.terminacion}</p></div>
        <button className={ui.btnSecondary} onClick={() => ver(c.id)}>Revisar cuenta</button>
      </li>)}</ul>
    </section>
    {id !== null && <DialogoCatalogo titulo="Verificar cuenta" cerrar={() => { if (!validar.isPending) cerrar(); }}>
      <div className={s.formulario}>
        {datos.isPending && <p role="status">Cargando datos bancarios…</p>}
        {datos.isError && <p className={s.error} role="alert">No se pudieron consultar los datos.</p>}
        {datos.data && <form className={s.formulario} onSubmit={e => {
          e.preventDefault(); validar.mutate(String(new FormData(e.currentTarget).get('referencia') ?? ''));
        }}>
          <dl className={s.cifras}>
            <div><dt>Banco</dt><dd>{datos.data.banco}</dd></div><div><dt>Titular</dt><dd>{datos.data.titular}</dd></div>
            <div><dt>Documento</dt><dd>{datos.data.documento}</dd></div><div><dt>Cuenta o teléfono</dt><dd>{datos.data.numero}</dd></div>
          </dl>
          <Field label="Referencia de verificación bancaria" name="referencia" required maxLength={100} />
          {validar.isError && <p role="alert" className={s.error}>{errorOrganizacion(validar.error)}</p>}
          <button className={ui.btnPrimary} disabled={validar.isPending}>Confirmar cuenta verificada</button>
        </form>}
      </div>
    </DialogoCatalogo>}
  </main>;
}
