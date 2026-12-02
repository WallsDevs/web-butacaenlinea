import { useId, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { Field } from '../../../components/ui/Field';
import ui from '../../../components/ui/ui.module.css';
import { actualizarAceite, actualizarItem, borrarItem, crearItem, crearOrden, type DatosItem } from '../../../lib/api/endpoints';
import type { ServicioPlan } from '../../../lib/api/types';
import { DialogoGestion } from '../../empresa/DialogoGestion';
import { ErrorLinea, enteroDe, hoyVe, km, mensajeError } from './comun';
import css from './EditorServicioPlan.module.css';

interface DatosFormulario {
  unidadId: string;
  kilometraje: number;
  onCerrar: (guardado: boolean) => void;
}

const controles: [ServicioPlan['controlPor'], string][] = [
  ['kilometraje', 'Kilometraje'],
  ['fecha', 'Tiempo'],
  ['ambos', 'Ambos'],
];

function actualizarPlan(cliente: QueryClient, unidadId: string) {
  for (const clave of ['plan', 'alertas', 'unidad']) {
    void cliente.invalidateQueries({ queryKey: [clave, unidadId] });
  }
  void cliente.invalidateQueries({ queryKey: ['tablero-mant'] });
}

// Acepta enteros sin separadores o con separadores de miles venezolanos.
function CampoEntero({ label, valor, cambiar, minimo = 0, requerido = false, ejemplo }: {
  label: string; valor: string; cambiar: (v: string) => void; minimo?: number; requerido?: boolean; ejemplo?: string;
}) {
  const patron = '(?:[0-9]+|[0-9]{1,3}(?:[. ][0-9]{3})+)';
  return <Field label={label} value={valor} inputMode="numeric" required={requerido} placeholder={ejemplo}
    pattern={minimo > 0 ? '(?=.*[1-9])' + patron : patron}
    onChange={e => {
      const texto = e.currentTarget.value;
      const numero = enteroDe(texto);
      const valido = !texto || (e.currentTarget.validity.patternMismatch === false && numero !== null && numero >= minimo && numero <= 2147483647);
      e.currentTarget.setCustomValidity(valido ? '' : `Escribe un número entero desde ${km(minimo)}.`);
      cambiar(texto);
    }} />;
}

export function EditorServicioPlan({ unidadId, kilometraje, servicio, onCerrar }: DatosFormulario & { servicio: ServicioPlan | null }) {
  const cliente = useQueryClient();
  const tituloId = useId();
  const enviando = useRef(false);
  const esAceite = servicio?.clave === 'aceite';
  const [nombre, setNombre] = useState(servicio?.nombre ?? '');
  const [control, setControl] = useState<ServicioPlan['controlPor']>(servicio?.controlPor ?? 'kilometraje');
  const [intervaloKm, setIntervaloKm] = useState(String(servicio?.intervaloKm ?? ''));
  const [intervaloDias, setIntervaloDias] = useState(String(servicio?.intervaloDias ?? ''));
  const [ultimoKm, setUltimoKm] = useState(String(servicio ? servicio.ultimoKm ?? '' : kilometraje));
  const [ultimaFecha, setUltimaFecha] = useState(servicio ? servicio.ultimaFecha?.slice(0, 10) ?? '' : hoyVe());
  const [confirmarBorrado, setConfirmarBorrado] = useState(false);
  const porKm = control !== 'fecha';
  const porFecha = control !== 'kilometraje';

  const cambio = useMutation({
    mutationFn: async (accion: 'guardar' | 'pausa' | 'quitar') => {
      if (accion === 'quitar' && servicio) return borrarItem(servicio.clave);
      if (accion === 'pausa' && servicio) return actualizarItem(servicio.clave, { activo: !servicio.activo });
      if (esAceite) return actualizarAceite(unidadId, {
        intervaloAceiteKm: enteroDe(intervaloKm) ?? undefined,
        kmUltimoCambioAceite: enteroDe(ultimoKm) ?? undefined,
      });
      const datos: DatosItem = {
        nombre: nombre.trim(), controlPor: control,
        intervaloKm: porKm ? enteroDe(intervaloKm) : null,
        intervaloDias: porFecha ? enteroDe(intervaloDias) : null,
        ultimoKm: porKm ? enteroDe(ultimoKm) : servicio?.ultimoKm ?? null,
        ultimaFecha: porFecha ? ultimaFecha || null : servicio?.ultimaFecha ?? null,
      };
      return servicio ? actualizarItem(servicio.clave, datos) : crearItem({ ...datos, unidad: unidadId, activo: true });
    },
    retry: false,
    onSuccess: () => {
      actualizarPlan(cliente, unidadId);
      onCerrar(true);
    },
    onError: () => { enviando.current = false; },
  });
  const ejecutar = (accion: 'guardar' | 'pausa' | 'quitar') => {
    if (enviando.current) return;
    enviando.current = true;
    cambio.mutate(accion);
  };
  const cancelar = () => { if (!enviando.current) onCerrar(false); };
  const titulo = servicio ? 'Editar servicio' : 'Agregar servicio';

  return <DialogoGestion titulo={tituloId} cerrar={cancelar} className={css.dialogo}>
    <header className={css.cabecera}><h2 id={tituloId}>{titulo}</h2>{esAceite && <p>{servicio.nombre}</p>}</header>
    <form onSubmit={e => { e.preventDefault(); if (!confirmarBorrado) ejecutar('guardar'); }}>
      <fieldset disabled={cambio.isPending} className={css.cuerpo}>
        {!esAceite && <Field label="Nombre del servicio" value={nombre} required maxLength={255} autoFocus={!servicio}
          pattern={'.*\\S.*'} onChange={e => setNombre(e.target.value)} placeholder="Ej. Revisión de frenos" />}
        {!esAceite && <fieldset className={css.frecuencia}>
          <legend>¿Cómo se calcula el próximo servicio?</legend>
          <div className={css.opciones}>{controles.map(([valor, texto]) =>
            <label key={valor}>
              <input type="radio" name="control-servicio" value={valor} checked={control === valor} onChange={() => setControl(valor)} />
              <span>{texto}</span>
            </label>)}</div>
          {control === 'ambos' && <p className={css.ayuda}>El servicio vence al alcanzar el primero de los dos límites.</p>}
        </fieldset>}
        <div className={css.campos}>
          {porKm && <CampoEntero label="Intervalo (km)" valor={intervaloKm} cambiar={setIntervaloKm} minimo={1} requerido ejemplo="Ej. 10.000" />}
          {porFecha && <CampoEntero label="Intervalo (días)" valor={intervaloDias} cambiar={setIntervaloDias} minimo={1} requerido ejemplo="Ej. 90" />}
        </div>
        <section className={css.referencia}>
          <h3>Punto de partida</h3>
          <p className={css.ayuda}>{servicio ? 'Estos datos sirven para calcular el próximo vencimiento.' : 'Puedes empezar a contar desde hoy o usar los datos del último mantenimiento.'}</p>
          <div className={css.campos}>
            {porKm && <CampoEntero label="Kilometraje de referencia" valor={ultimoKm} cambiar={setUltimoKm} requerido={esAceite && servicio.ultimoKm !== null} ejemplo="0" />}
            {porFecha && <Field label="Fecha de referencia" type="date" value={ultimaFecha} max={hoyVe()} onChange={e => setUltimaFecha(e.target.value)} />}
          </div>
          {porFecha && !ultimaFecha && <p className={css.ayuda}>Añade una fecha de referencia para calcular el vencimiento por días.</p>}
        </section>
        {servicio && !esAceite && <details className={css.gestion} onToggle={e => { if (!e.currentTarget.open) setConfirmarBorrado(false); }}>
          <summary>Administrar servicio</summary>
          {confirmarBorrado ? <div className={css.confirmacion}>
            <strong>¿Quitar «{servicio.nombre}» del plan de esta unidad?</strong>
            <div><button type="button" onClick={() => setConfirmarBorrado(false)}>Conservar servicio</button>
              <button type="button" className={css.peligro} onClick={() => ejecutar('quitar')}>Sí, quitar</button></div>
          </div> : <div className={css.secundarias}>
            <button type="button" onClick={() => ejecutar('pausa')}>{servicio.activo ? 'Pausar servicio' : 'Reanudar servicio'}</button>
            <button type="button" className={css.peligro} onClick={() => setConfirmarBorrado(true)}>Quitar del plan</button>
          </div>}
        </details>}
        <ErrorLinea texto={cambio.error ? mensajeError(cambio.error) : null} />
      </fieldset>
      <footer className={css.acciones}>
        <button type="button" className={ui.btnSecondary} disabled={cambio.isPending} onClick={cancelar}>Cancelar</button>
        <button type="submit" className={ui.btnPrimary} disabled={cambio.isPending || confirmarBorrado}>{cambio.isPending ? 'Guardando…' : servicio ? 'Guardar cambios' : 'Agregar al plan'}</button>
      </footer>
    </form>
  </DialogoGestion>;
}

export function RegistroServicioPlan({ unidadId, kilometraje, servicio, onCerrar }: DatosFormulario & { servicio: ServicioPlan }) {
  const cliente = useQueryClient();
  const tituloId = useId();
  const enviando = useRef(false);
  const [fecha, setFecha] = useState(hoyVe);
  const [lectura, setLectura] = useState(String(kilometraje));
  const [notas, setNotas] = useState('');
  const [costo, setCosto] = useState('');
  const [error, setError] = useState<string | null>(null);
  const registro = useMutation({
    mutationFn: (lecturaKm: number) => crearOrden({
      unidad: unidadId, tipo: 'preventivo', estado: 'cerrada', fecha, fechaFin: fecha,
      km: lecturaKm, servicios: [servicio.clave], intervencion: servicio.nombre,
      detalle: notas.trim() || undefined, costoManoObraUsd: costo === '' ? undefined : Number(costo),
    }),
    retry: false,
    onSuccess: () => {
      actualizarPlan(cliente, unidadId);
      for (const clave of ['ordenes', 'resumen-mant']) void cliente.invalidateQueries({ queryKey: [clave, unidadId] });
      onCerrar(true);
    },
    onError: e => {
      enviando.current = false;
      setError(mensajeError(e));
    },
  });
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (enviando.current) return;
    const lecturaKm = enteroDe(lectura);
    if (lecturaKm === null || (servicio.ultimoKm !== null && lecturaKm < servicio.ultimoKm)) {
      setError(`El último servicio se registró a los ${km(servicio.ultimoKm)} km. Revisa el kilometraje.`);
      return;
    }
    enviando.current = true;
    setError(null);
    registro.mutate(lecturaKm);
  };
  const cancelar = () => { if (!enviando.current) onCerrar(false); };

  return <DialogoGestion titulo={tituloId} cerrar={cancelar} className={css.dialogo}>
    <header className={css.cabecera}><h2 id={tituloId}>Registrar mantenimiento</h2><p>{servicio.nombre}</p></header>
    <form onSubmit={enviar}>
      <fieldset disabled={registro.isPending} className={css.cuerpo}>
        <div className={css.campos}>
          <Field label="Fecha del servicio" type="date" value={fecha} min={servicio.ultimaFecha?.slice(0, 10)} max={hoyVe()} required onChange={e => setFecha(e.target.value)} />
          <CampoEntero label="Kilometraje del servicio" valor={lectura} cambiar={setLectura} requerido />
        </div>
        <p className={css.ayuda}>Se creará una orden de trabajo cerrada. El próximo vencimiento se calculará desde este registro.</p>
        <details className={css.gestion}>
          <summary>Añadir costo o notas</summary>
          <div className={css.opcionales}>
            <Field label="Mano de obra (USD)" type="number" step="0.01" min="0" value={costo} onChange={e => setCosto(e.target.value)} />
            <Field label="Notas del trabajo" value={notas} maxLength={5000} onChange={e => setNotas(e.target.value)} />
          </div>
        </details>
        <ErrorLinea texto={error} />
      </fieldset>
      <footer className={css.acciones}>
        <button type="button" disabled={registro.isPending} className={ui.btnSecondary} onClick={cancelar}>Cancelar</button>
        <button type="submit" disabled={registro.isPending} className={ui.btnPrimary}>{registro.isPending ? 'Guardando…' : 'Guardar registro'}</button>
      </footer>
    </form>
  </DialogoGestion>;
}
