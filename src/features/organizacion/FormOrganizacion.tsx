import { useState, type FormEvent } from 'react';
import type { crearEmpresa } from '../../lib/api/endpoints';
import { Field } from '../../components/ui/Field';
import ui from '../../components/ui/ui.module.css';
import { errorOrganizacion, RESPONSABLES_REPARTO, type PoliticaReparto } from '../../lib/api/organizacion';
import s from './Organizacion.module.css';

type DatosRegistro = Parameters<typeof crearEmpresa>[0];

export function FormOrganizacion({ central = false, guardar, cerrar }: {
  central?: boolean; guardar: (datos: DatosRegistro) => Promise<unknown>; cerrar: () => void;
}) {
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (cargando) return;
    const datos = new FormData(e.currentTarget);
    const texto = (clave: string) => String(datos.get(clave) ?? '').trim();
    setCargando(true);
    setError('');
    try {
      await guardar({ nombre: texto('nombre'), rif: texto('rif') || undefined, terminalBase: texto('terminal') || undefined,
        admin: { username: texto('usuario'), password: String(datos.get('clave') ?? ''), nombreCorto: texto('administrador') || undefined } });
      cerrar();
    } catch (fallo) { setError(errorOrganizacion(fallo)); }
    finally { setCargando(false); }
  }
  return <form className={s.formulario} onSubmit={e => void enviar(e)}>
    <div className={s.cuadricula}>
      <Field label={central ? 'Nombre de la central' : 'Nombre de la línea'} name="nombre" required autoFocus maxLength={150} />
      <Field label="RIF" name="rif" maxLength={50} />
      {!central && <Field label="Terminal base" name="terminal" maxLength={150} />}
      <Field label="Nombre del administrador" name="administrador" maxLength={100} />
      <Field label="Usuario del administrador" name="usuario" autoComplete="off" required maxLength={100} />
      <Field label="Contraseña inicial" name="clave" type="password" autoComplete="new-password" required minLength={6} maxLength={64} />
    </div>
    {error && <p className={s.error} role="alert">{error}</p>}
    <div className={s.acciones}>
      <button type="button" className={ui.btnSecondary} onClick={cerrar} disabled={cargando}>Cancelar</button>
      <button className={ui.btnPrimary} disabled={cargando}>{cargando ? 'Guardando…' : central ? 'Crear central' : 'Crear línea'}</button>
    </div>
  </form>;
}

export function CamposPolitica({ valor, cambiar }: { valor: PoliticaReparto; cambiar: (valor: PoliticaReparto) => void }) {
  return <>
    <div className={s.cuadricula}>
      <label className={ui.field}><span>Quién define el porcentaje por unidad</span>
        <select className={ui.fieldInput} value={valor.responsable}
          onChange={e => cambiar({ ...valor, responsable: e.target.value as PoliticaReparto['responsable'] })}>
          {Object.entries(RESPONSABLES_REPARTO).map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
        </select>
      </label>
      <Field label="Porcentaje para la línea" type="number" min={0} max={100} step="0.01" value={valor.lineaPct}
        onChange={e => cambiar({ ...valor, lineaPct: Number(e.target.value) })} />
      <Field label="Porcentaje para el conductor" type="number" min={0} max={100} step="0.01" value={valor.conductorPct}
        onChange={e => cambiar({ ...valor, conductorPct: Number(e.target.value) })} />
    </div>
    <label className={s.opcion}><input type="checkbox" checked={valor.permiteExcepciones}
      onChange={e => cambiar({ ...valor, permiteExcepciones: e.target.checked })} /> Permitir excepciones por línea y unidad</label>
    <p className={s.suave}>Del cobro se descuenta la comisión de Butaca y la parte de la línea. El conductor recibe su porcentaje del resto y el propietario recibe lo que queda. Los cambios aplican a turnos nuevos.</p>
  </>;
}
