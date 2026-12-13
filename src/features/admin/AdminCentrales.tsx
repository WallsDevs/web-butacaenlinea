import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getAdminEmpresas, getCatalogoModulos, getCatalogoPlanes } from '../../lib/api/endpoints';
import { afiliarLinea, crearCentral, errorOrganizacion, getCentrales, getContratosCentral, type CentralAdmin } from '../../lib/api/organizacion';
import { DialogoCatalogo } from '../../components/ui/DialogoCatalogo';
import { EditorContrato } from './AdminContratos';
import { FormOrganizacion } from '../organizacion/FormOrganizacion';
import ui from '../../components/ui/ui.module.css';
import s from '../organizacion/Organizacion.module.css';

export default function AdminCentrales() {
  const [nueva, setNueva] = useState(false);
  const [afiliando, setAfiliando] = useState<CentralAdmin | null>(null);
  const [contratando, setContratando] = useState<CentralAdmin | null>(null);
  const [historial, setHistorial] = useState<CentralAdmin | null>(null);
  const cache = useQueryClient();
  const centrales = useQuery({ queryKey: ['admin-centrales'], queryFn: getCentrales });
  const empresas = useQuery({ queryKey: ['admin-empresas'], queryFn: getAdminEmpresas, enabled: Boolean(afiliando) });
  const modulos = useQuery({ queryKey: ['catalogo-modulos'], queryFn: getCatalogoModulos, enabled: Boolean(contratando), staleTime: Infinity });
  const planes = useQuery({ queryKey: ['catalogo-planes'], queryFn: getCatalogoPlanes, enabled: Boolean(contratando), staleTime: Infinity });
  const versiones = useQuery({ queryKey: ['contratos-central-admin', historial?.documentId], queryFn: () => getContratosCentral(historial!.documentId), enabled: Boolean(historial) });
  const afiliadas = new Set(centrales.data?.flatMap(c => c.lineas.map(l => l.documentId)));
  const libres = empresas.data?.filter(l => !afiliadas.has(l.documentId));
  const actualizar = () => Promise.all(['admin-centrales', 'admin-contratos', 'contratos-central-admin'].map(k => cache.invalidateQueries({ queryKey: [k] })));
  const afiliar = useMutation({ mutationFn: (lineaId: string) => afiliarLinea(afiliando!.documentId, lineaId),
    onSuccess: async () => { await actualizar(); setAfiliando(null); } });

  return <main className={s.pagina}>
    <header className={s.cabecera}><h1>Centrales de transporte</h1><button className={ui.btnPrimary} onClick={() => setNueva(true)}>Nueva central</button></header>
    {centrales.isPending && <p role="status">Cargando centrales…</p>}
    {centrales.isError && <p role="alert" className={s.error}>No se pudieron cargar las centrales. <button className={ui.btnGhost} onClick={() => void centrales.refetch()}>Reintentar</button></p>}
    {centrales.data?.length === 0 && <p className={s.suave}>Todavía no hay centrales registradas.</p>}
    {centrales.data?.map(c => <section key={c.documentId} className={`${ui.card} ${s.seccion}`}>
      <header className={s.cabecera}><h2>{c.nombre}</h2>{c.rif && <span>{c.rif}</span>}</header>
      <p>{c.contrato ? <>Contrato v{c.contrato.version} · {c.contrato.estado === 'vencido' ? 'Vencido' : 'Vigente'} desde {c.contrato.vigenteDesde}</> : 'Pendiente de contrato'}</p>
      {c.lineas.length > 0 && <div><strong>Líneas afiliadas</strong><ul>{c.lineas.map(l => <li key={l.documentId}>{l.nombre}</li>)}</ul></div>}
      <div className={s.acciones}>
        <button className={ui.btnPrimary} onClick={() => setContratando(c)}>{c.contrato ? 'Nueva versión del contrato' : 'Crear contrato'}</button>
        <button className={ui.btnSecondary} onClick={() => { afiliar.reset(); setAfiliando(c); }}>Afiliar línea existente</button>
        <button className={ui.btnGhost} onClick={() => setHistorial(c)}>Historial de contratos</button>
      </div>
    </section>)}
    {nueva && <DialogoCatalogo titulo="Crear central" cerrar={() => setNueva(false)}>
      <FormOrganizacion central cerrar={() => setNueva(false)} guardar={async datos => { await crearCentral(datos); await actualizar(); }} />
    </DialogoCatalogo>}
    {afiliando && <DialogoCatalogo titulo={`Afiliar línea a ${afiliando.nombre}`} cerrar={() => { if (!afiliar.isPending) setAfiliando(null); }}>
      <form className={s.formulario} onSubmit={e => { e.preventDefault(); afiliar.mutate(String(new FormData(e.currentTarget).get('linea'))); }}>
        <label className={ui.field}><span>Línea independiente</span><select className={ui.fieldInput} name="linea" required>
          <option value="">Selecciona una línea</option>{libres?.map(l => <option key={l.documentId} value={l.documentId}>{l.nombre}</option>)}
        </select></label>
        <p className={s.suave}>La central verá la operación desde la afiliación. Su contrato aplica cuando entra en vigencia.</p>
        {empresas.isError && <p role="alert" className={s.error}>No se pudo cargar la lista de líneas.</p>}
        {afiliar.isError && <p role="alert" className={s.error}>{errorOrganizacion(afiliar.error)}</p>}
        <button className={ui.btnPrimary} disabled={!libres?.length || afiliar.isPending}>{afiliar.isPending ? 'Afiliando…' : 'Afiliar línea'}</button>
      </form>
    </DialogoCatalogo>}
    {contratando && (modulos.data && planes.data ? <EditorContrato centralId={contratando.documentId}
      resumen={{ linea: { ...contratando, slug: '' }, contrato: contratando.contrato }} catalogo={modulos.data} planes={planes.data}
      onCerrar={() => setContratando(null)} onGuardado={() => { setContratando(null); void actualizar(); }} /> :
      <DialogoCatalogo titulo="Contrato de la central" cerrar={() => setContratando(null)}>
        <p className={s.formulario} role="status">{modulos.isError || planes.isError ? 'No se pudo cargar el catálogo de módulos.' : 'Cargando módulos…'}</p>
      </DialogoCatalogo>)}
    {historial && <DialogoCatalogo titulo={`Contratos de ${historial.nombre}`} cerrar={() => setHistorial(null)}>
      <div className={s.formulario}>
        {versiones.isPending && <p role="status">Cargando historial…</p>}
        {versiones.isError && <p role="alert" className={s.error}>No se pudo cargar el historial.</p>}
        {versiones.data?.length === 0 && <p className={s.suave}>Todavía no hay contratos.</p>}
        {versiones.data?.map(c => <div key={c.documentId} className={s.fila}><strong>Versión {c.version}</strong>
          <span>Desde {c.vigenteDesde}{c.vigenteHasta ? ` · Sustituido el ${c.vigenteHasta}` : c.venceEn ? ` · Hasta ${c.venceEn}` : ''}</span></div>)}
      </div>
    </DialogoCatalogo>}
  </main>;
}
