import { useState } from 'react';
import { SkeletonFilas } from '../../components/ui/Skeleton';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { actualizarConfiguracionEmpresa, getLineas } from '../../lib/api/endpoints';
import type { LineaDto } from '../../lib/api/types';
import { useAuth } from '../../stores/auth';
import { Field } from '../../components/ui/Field';
import { EncabezadoPantalla } from '../../components/ui/EncabezadoPantalla';
import { IconoNav } from '../../app/iconos';
import { TasasLinea } from './TasasLinea';
import ui from '../../components/ui/ui.module.css';
import styles from '../flota/flota.module.css';
import css from './GestionLinea.module.css';

export default function EmpresaConfiguracion() {
  const lineaId = useAuth(s => s.usuario?.linea?.documentId);
  const { data, isLoading, refetch } = useQuery({ queryKey: ['lineas'], queryFn: getLineas });
  const linea = data?.find(l => l.documentId === lineaId);
  return (
    <div className={styles.contenido}>
      <EncabezadoPantalla titulo="Configuración" descripcion="Gestiona los datos de tu línea, los cargos por pasajero y las tasas de cambio." />
      <div className={css.marcoConfig}><div className={css.columnasConfig}>
        {linea ? <DatosEmpresa key={linea.documentId} linea={linea} /> :
          <div className={css.panel}>
            {isLoading ? <SkeletonFilas mensaje="Cargando los datos de la línea" columnas={2} /> :
              <p className={css.aviso} role="alert">No se pudieron cargar los datos de tu línea.<button onClick={() => void refetch()}>Reintentar</button></p>}
          </div>}
        <TasasLinea />
      </div></div>
    </div>
  );
}

function DatosEmpresa({ linea }: { linea: LineaDto }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(() => ({
    nombre: linea.nombre,
    razonSocial: linea.razonSocial ?? '',
    rif: linea.rif ?? '',
    terminalBase: linea.terminalBase ?? '',
    telefono: linea.telefono ?? '',
    tasaTerminalUsd: String(linea.tasaTerminalUsd ?? ''),
    seguroViajeUsd: String(linea.seguroViajeUsd ?? ''),
    modoEtiquetaEquipaje: linea.modoEtiquetaEquipaje ?? 'empresa',
    piezasIncluidasPorBoleto: String(linea.piezasIncluidasPorBoleto ?? 1),
    tarifaPiezaExtraUsd: String(linea.tarifaPiezaExtraUsd ?? ''),
  }));
  const guardar = useMutation({
    mutationFn: () => actualizarConfiguracionEmpresa({
      ...form,
      tasaTerminalUsd: Number(form.tasaTerminalUsd) || 0,
      seguroViajeUsd: Number(form.seguroViajeUsd) || 0,
      piezasIncluidasPorBoleto: Number(form.piezasIncluidasPorBoleto) || 0,
      tarifaPiezaExtraUsd: Number(form.tarifaPiezaExtraUsd) || 0,
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['lineas'] }),
  });
  return (
    <form className={css.panel} onChange={() => { if (!guardar.isPending) guardar.reset(); }} onSubmit={e => { e.preventDefault(); guardar.mutate(); }}>
      <section className={css.grupoConfig}>
        <div className={css.grupoTitulo}><IconoNav id="empresas" size={21} /><h2>Datos de la empresa</h2></div>
        <div className={css.campos}>
          <Field label="Nombre público" value={form.nombre} required onChange={e => setForm({ ...form, nombre: e.target.value })} />
          <Field label="Razón social" value={form.razonSocial} onChange={e => setForm({ ...form, razonSocial: e.target.value })} />
          <Field label="RIF" value={form.rif} onChange={e => setForm({ ...form, rif: e.target.value })} />
          <Field label="Terminal base" value={form.terminalBase} onChange={e => setForm({ ...form, terminalBase: e.target.value })} />
          <Field label="Teléfono" type="tel" value={form.telefono} onChange={e => setForm({ ...form, telefono: e.target.value })} />
        </div>
      </section>
      <section className={css.grupoConfig}>
        <h2>Cargos por pasajero</h2>
        <p className={css.nota}>Butaca administra la comisión de la plataforma.</p>
        <div className={css.campos}>
          <Field label="Tasa de terminal (USD)" type="number" min={0} step="any" value={form.tasaTerminalUsd} onChange={e => setForm({ ...form, tasaTerminalUsd: e.target.value })} />
          <Field label="Seguro de viaje (USD)" type="number" min={0} step="any" value={form.seguroViajeUsd} onChange={e => setForm({ ...form, seguroViajeUsd: e.target.value })} />
        </div>
      </section>
      <section className={css.grupoConfig}>
        <h2>Equipaje en rutas largas</h2>
        <p className={css.nota}>Elige cómo se identifica cada pieza al abordar.</p>
        <div className={css.opciones} aria-label="Origen de las etiquetas" role="group">
          {(['empresa', 'app'] as const).map(m => (
            <button key={m} type="button" className={ui.pill + (form.modoEtiquetaEquipaje === m ? ' ' + ui.pillActive : '')}
              aria-pressed={form.modoEtiquetaEquipaje === m} onClick={() => { if (!guardar.isPending) guardar.reset(); setForm({ ...form, modoEtiquetaEquipaje: m }); }}>
              {m === 'empresa' ? 'Mis etiquetas numeradas' : 'Las genera la app'}
            </button>
          ))}
        </div>
        <p className={css.nota}>{form.modoEtiquetaEquipaje === 'empresa'
          ? 'El conductor registra el número del talonario y entrega la contraparte al pasajero. Asigna los rangos en la ficha de cada unidad.'
          : 'La app genera un código por pieza. El conductor lo ve al registrarla y el pasajero lo recibe en su boleto.'}</p>
        <div className={css.campos}>
          <Field label="Piezas incluidas en el boleto" type="number" min={0} step={1} value={form.piezasIncluidasPorBoleto} onChange={e => setForm({ ...form, piezasIncluidasPorBoleto: e.target.value })} />
          <Field label="Pieza extra (USD)" type="number" min={0} step="any" value={form.tarifaPiezaExtraUsd} onChange={e => setForm({ ...form, tarifaPiezaExtraUsd: e.target.value })} />
        </div>
      </section>
      <div className={css.pieForm}>
        {guardar.isSuccess && <span role="status" className={css.aviso}>Configuración guardada.</span>}
        {guardar.isError && <span role="alert" className={css.aviso}>No se pudo guardar la configuración.</span>}
        <button className={ui.btnPrimary} disabled={guardar.isPending || !form.nombre.trim()}>{guardar.isPending ? 'Guardando…' : 'Guardar cambios'}</button>
      </div>
    </form>
  );
}
