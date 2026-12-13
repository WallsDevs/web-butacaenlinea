import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Ciudad } from '../../lib/api/endpoints';
import type { LugarRuta, ParadaRuta, TipoViaje } from '../../lib/api/types';
import { MapaTrayecto, type Punta, type TrazadoTrayecto } from './MapaTrayecto';
import { SelectorLugar } from '../../components/ui/SelectorLugar';
import { EditorLugar, type DatosEditorLugar } from '../../components/ui/EditorLugar';
import {
  centroDeLugar, conPuntoDeLugar, puntoDeLugar, ubicacionInicialLugar, type SeleccionLugarMapa, type UbicacionLugar,
} from '../../components/ui/ubicacionLugar';
import { SelectorCiudad } from '../../components/ui/SelectorCiudad';
import { etiquetaPuntoEmbarque } from '../../lib/embarque';
import { Field } from '../../components/ui/Field';
import ui from '../../components/ui/ui.module.css';
import styles from './ModalRutaViaje.module.css';

export interface FormRuta {
  documentId: string | null;
  tipoViaje: TipoViaje;
  tarifaBs: string;
  tarifaLargaBs: string;
  modoTarifa: 'unica' | 'corto_largo';
  preventaExtraurbana: boolean;
  paradas: ParadaRuta[];
  codigo: string;
  origen: string;
  destino: string;
  duracionMin: string;
  distanciaKm: string;
  /** Precio por clase de asiento; `precioVuelta` es el de la vuelta si cambia ('' = el mismo de la ida). */
  tarifas: { claseServicio: string; precioUsd: string; precioVuelta?: string }[];
  /** Ida y vuelta: una sola ruta; el sistema mantiene la vuelta y el sentido se elige al programar. */
  idaYVuelta: boolean;
  /** Sitios de embarque de ida y vuelta, con nombre y ubicación opcional. */
  origenLugarId: number | null;
  destinoLugarId: number | null;
  origenLugar: LugarRuta | null;
  destinoLugar: LugarRuta | null;
}

const CLASES = [
  { valor: 'semicama', nombre: 'Semicama' },
  { valor: 'vip', nombre: 'VIP Cama' },
  { valor: 'cama_ejecutivo', nombre: 'Cama Ejecutivo' },
];

const horasDe = (min: string) => (Number(min) > 0 ? String(Math.floor(Number(min) / 60)) : '');
const minutosDe = (min: string) => (Number(min) > 0 ? String(Number(min) % 60) : '');
const duracionTexto = (min: number) => (min > 0 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, '0')}` : ''}` : '');

/**
 * Nueva ruta de viaje (o su edición). Se lee como un boleto que se llena: el
 * trayecto con el interruptor de sentido sobre la línea, cuánto tarda y el
 * precio por sentido; abajo, siempre visible, el resumen de lo que se guarda.
 */
export function ModalRutaViaje({
  form,
  setForm,
  ciudades,
  ciudadOficial,
  avisoCiudades,
  selectorTipo,
  error,
  guardando,
  onCancelar,
  onGuardar,
}: {
  form: FormRuta;
  setForm: (f: (actual: FormRuta | null) => FormRuta | null) => void;
  ciudades: Ciudad[];
  ciudadOficial: (t: string) => string | null;
  /** Si la lista de ciudades no cargó: el aviso con «Reintentar». */
  avisoCiudades?: ReactNode;
  selectorTipo?: ReactNode;
  error?: string | null;
  guardando: boolean;
  onCancelar: () => void;
  onGuardar: () => void;
}) {
  const cambiar = (cambios: Partial<FormRuta>) => setForm((f) => (f ? { ...f, ...cambios } : f));
  // Lo que da la carretera entre A y B: se ofrece como distancia y duración
  const [trazado, setTrazado] = useState<TrazadoTrayecto | null>(null);
  // Qué punta marca el próximo toque del mapa: la que se tocó en el formulario o la que falta
  const [marcando, setMarcando] = useState<Punta>(form.origen && !form.destino ? 'destino' : 'origen');
  const [edicionLugar, setEdicionLugar] = useState<{ datos: DatosEditorLugar; ubicacion: UbicacionLugar } | null>(null);
  const cuerpo = useRef<HTMLDivElement>(null);
  const lado = useRef<HTMLDivElement>(null);
  const desplazamiento = useRef({ cuerpo: 0, lado: 0 });
  const editandoLugar = Boolean(edicionLugar);

  function editarEnRuta(datos: DatosEditorLugar) {
    desplazamiento.current = { cuerpo: cuerpo.current?.scrollTop ?? 0, lado: lado.current?.scrollTop ?? 0 };
    setEdicionLugar({ datos, ubicacion: ubicacionInicialLugar(datos) });
  }
  function cambiarUbicacion(ubicacion: UbicacionLugar) {
    setEdicionLugar(edicion => edicion && { ...edicion, ubicacion });
  }
  useLayoutEffect(() => {
    if (cuerpo.current) cuerpo.current.scrollTop = editandoLugar ? 0 : desplazamiento.current.cuerpo;
    if (!editandoLugar && lado.current) lado.current.scrollTop = desplazamiento.current.lado;
  }, [editandoLugar]);
  useEffect(() => {
    if (!trazado?.sobreCalles) return;
    // En una ruta nueva se llena solo lo que está vacío; lo escrito no se toca
    setForm((f) => (f ? { ...f, distanciaKm: f.distanciaKm || String(trazado.km), duracionMin: f.duracionMin || (trazado.minBus ? String(trazado.minBus) : '') } : f));
  }, [trazado, setForm]);
  const origen = ciudadOficial(form.origen);
  const destino = ciudadOficial(form.destino);
  const precioIda = form.tarifas.find((t) => t.claseServicio === 'estandar')?.precioUsd ?? '';
  // El pasaje base siempre es la primera fila; las clases especiales van debajo
  const tarifas = form.tarifas.some((t) => t.claseServicio === 'estandar') ? form.tarifas : [{ claseServicio: 'estandar', precioUsd: '' }, ...form.tarifas];
  const fijar = (i: number, cambios: Partial<FormRuta['tarifas'][number]>) => cambiar({ tarifas: tarifas.map((t, j) => (j === i ? { ...t, ...cambios } : t)) });
  const fijarDuracion = (h: string, m: string) => {
    const total = (Number(h) || 0) * 60 + (Number(m) || 0);
    cambiar({ duracionMin: total > 0 ? String(total) : '' });
  };
  const escritoSinLista = !avisoCiudades && [form.origen, form.destino].some((c) => c.trim() && !ciudadOficial(c));
  const extraurbana = form.tipoViaje === 'extraurbano';
  const conPreventa = !extraurbana || form.preventaExtraurbana;
  const cortoLargo = form.modoTarifa === 'corto_largo';
  const montoValido = (valor: string) => /^\d{1,8}(?:\.\d{1,2})?$/.test(valor) && Number(valor) > 0;
  const etiquetaSalida = etiquetaPuntoEmbarque(form.tipoViaje);
  const lugarSalida = form.tipoViaje === 'nacional' ? 'el terminal de salida' : 'la parada de salida';
  const [inicial] = useState(form);
  const puntoValido = (punta: Punta) => {
    const lugar = form[`${punta}Lugar`];
    if (form[`${punta}LugarId`]) return true;
    // Una edición de tarifa puede conservar un punto histórico todavía sin catalogar.
    return Boolean(form.documentId && inicial[punta] === form[punta] && lugar && lugar === inicial[`${punta}Lugar`] &&
      (lugar.nombre?.trim() || (lugar.lat != null && lugar.lng != null)));
  };
  const pista = !origen || !destino ? 'Elige el origen y el destino.'
    : !puntoValido('origen') ? `Elige o crea ${lugarSalida} en ${origen}.`
    : (form.idaYVuelta || form.destinoLugar) && !puntoValido('destino') ? `Elige o crea el lugar en ${destino}.`
    : extraurbana && form.paradas.some(p => !p.nombre.trim()) ? 'Elige cada parada intermedia o quita la fila vacía.'
    : extraurbana && (!montoValido(form.tarifaBs) || (cortoLargo && !montoValido(form.tarifaLargaBs))) ? 'Indica el precio de cada pasaje a bordo en bolívares.'
    : conPreventa && !(Number(precioIda) > 0) ? 'Indica el precio del puesto.' : null;
  const listo = !pista;

  const tramoIda = origen && destino ? `${origen} → ${destino}` : 'Ida';
  const tramoVuelta = origen && destino ? `${destino} → ${origen}` : 'Vuelta';
  const duracion = duracionTexto(Number(form.duracionMin) || 0);
  const base = tarifas.find((t) => t.claseServicio === 'estandar');
  const vuelta = Number(base?.precioVuelta) > 0 ? base!.precioVuelta! : precioIda;
  const usadas = new Set(tarifas.map((t) => t.claseServicio));
  const nombreTipo = { nacional: 'ruta nacional', extraurbano: 'ruta extraurbana', tours: 'tour' }[form.tipoViaje];
  const titulo = (form.documentId ? 'Editar ' : form.tipoViaje === 'tours' ? 'Nuevo ' : 'Nueva ') + nombreTipo;
  const ciudadEmbarque = edicionLugar ? ciudadOficial(edicionLugar.ubicacion.ciudad) : null;
  const seleccionLugar: SeleccionLugarMapa | undefined = edicionLugar ? {
    centro: centroDeLugar(ciudades.find(c => c.nombre === ciudadEmbarque), ubicacionInicialLugar(edicionLugar.datos)),
    punto: puntoDeLugar(edicionLugar.ubicacion),
    cambiar: punto => setEdicionLugar(edicion => edicion && {
      ...edicion, ubicacion: conPuntoDeLugar(edicion.ubicacion, punto),
    }),
  } : undefined;

  return (
    <div className={styles.panel} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={titulo}>
      <div className={styles.cabecera}>
        <h2 className={styles.titulo}>{titulo}</h2>
        {!editandoLugar && <>
          {selectorTipo}
          <button type="button" className={styles.cerrar} disabled={guardando} onClick={onCancelar} aria-label="Cerrar">
            ✕
          </button>
        </>}
      </div>

      <div className={styles.cuerpo} ref={cuerpo}>
        <div className={styles.columnaMapa}>
          <MapaTrayecto
            ciudades={ciudades}
            tipoViaje={form.tipoViaje}
            origen={origen}
            destino={destino}
            origenLugar={form.origenLugar}
            destinoLugar={form.destinoLugar}
            marcando={marcando}
            onMarcando={setMarcando}
            onElegir={(punta, e) => cambiar({ [punta]: e.ciudad, [`${punta}Lugar`]: e.lugar, [`${punta}LugarId`]: null })}
            onTrazado={setTrazado}
            seleccionLugar={seleccionLugar}
          />
        </div>

        <div className={styles.columnaLado} ref={lado} hidden={editandoLugar}>
        {/* El trayecto de arriba abajo, A → B como en el mapa; el sentido va sobre la línea que las une */}
        <section className={styles.seccion}>
          <div className={styles.rotulo}>Trayecto</div>
          <div className={styles.trayecto}>
            {(['origen', 'destino'] as const).map((p) => {
              const esOrigen = p === 'origen';
              const fila = (
                <div key={p} className={`${styles.punta} ${marcando === p ? styles.puntaMarcando : ''}`} onFocusCapture={() => setMarcando(p)}>
                  <button
                    type="button"
                    className={styles.letraPunta}
                    aria-pressed={marcando === p}
                    title={`Marcar la ${esOrigen ? 'salida' : 'llegada'} en el mapa`}
                    onClick={() => setMarcando(p)}
                  >
                    <span>{esOrigen ? 'A' : 'B'}</span>
                  </button>
                  <div className={styles.puntaCampo}>
                    <SelectorCiudad label={esOrigen ? 'Ciudad de origen' : 'Ciudad de destino'} valor={form[p]} ciudades={ciudades}
                      excluir={(esOrigen ? destino : origen) ?? undefined}
                      onCambio={v => { if (v !== form[p]) cambiar({ [p]: v, [`${p}Lugar`]: null, [`${p}LugarId`]: null }); }} />
                    {(esOrigen ? origen : destino) && <SelectorLugar
                      key={`${p}-${form[p]}-${form.tipoViaje === 'nacional'}`}
                      etiqueta={esOrigen ? etiquetaSalida : form.idaYVuelta ? `${etiquetaSalida} de la vuelta` : 'Lugar de llegada (opcional)'}
                      tipo={form.tipoViaje === 'nacional' ? 'terminal' : 'parada'} ciudad={esOrigen ? origen : destino}
                      lugarId={form[`${p}LugarId`]} nombreActual={form[`${p}Lugar`]?.nombre} inicial={form[`${p}Lugar`] ?? undefined}
                      editarEnRuta={editarEnRuta}
                      onCambio={lugar => cambiar({
                        [`${p}LugarId`]: lugar?.id ?? null,
                        [`${p}Lugar`]: lugar ? { nombre: lugar.nombre, lat: lugar.lat, lng: lugar.lng } : null,
                      })} />}
                    {form.documentId && !form[`${p}LugarId`] && form[`${p}Lugar`] && puntoValido(p) &&
                      <small className={styles.aviso}>Lugar anterior pendiente de vincular. Elígelo en el catálogo o créalo con estos datos.</small>}
                  </div>
                </div>
              );
              return esOrigen ? (
                [
                  fila,
                  <div key="conector" className={styles.conector}>
                    <span className={styles.riel} aria-hidden />
                    <button
                      type="button"
                      className={`${styles.sentido} ${form.idaYVuelta ? styles.sentidoIdaVuelta : ''}`}
                      aria-pressed={form.idaYVuelta}
                      onClick={() => cambiar({ idaYVuelta: !form.idaYVuelta })}
                      title={form.idaYVuelta ? 'Hace los dos sentidos: toca para que sea solo de ida' : 'Solo de ida: toca para que haga también la vuelta'}
                    >
                      <span className={styles.flecha} aria-hidden>{form.idaYVuelta ? '⇅' : '↓'}</span>
                      {form.idaYVuelta ? 'Ida y vuelta' : 'Solo ida'}
                    </button>
                  </div>,
                ]
              ) : (
                fila
              );
            })}
          </div>
          {avisoCiudades}
          {escritoSinLista && <div className={styles.aviso}>Elige las ciudades de la lista: son las mismas para todas las líneas, así el pasajero encuentra tus pasajes.</div>}
          <div className={styles.nota}>
            {form.idaYVuelta
              ? 'Una sola ruta para los dos sentidos: eliges el sentido al programar cada salida.'
              : 'Solo de ida. Si el bus vuelve sin pasajeros, regístralo al programar como viaje sin pasajeros.'}
          </div>
        </section>

        {extraurbana && <section className={styles.seccion} aria-label="Paradas intermedias">
          <div className={styles.rotulo}>Paradas intermedias</div>
          {form.paradas.map((p, i) => <div className={styles.parada} key={i}>
            <SelectorLugar etiqueta={`Parada ${i + 1}`} tipo="parada" lugarId={p.lugarId ?? null} nombreActual={p.nombre} editarEnRuta={editarEnRuta}
              onCambio={lugar => cambiar({ paradas: form.paradas.map((actual, j) => j === i ? {
                ...actual, lugarId: lugar?.id ?? null, nombre: lugar?.nombre ?? '', ciudad: lugar?.ciudad ?? null,
              } : actual) })} />
            <button type="button" aria-label={`Quitar parada ${i + 1}`} className={styles.quitar}
              onClick={() => cambiar({ paradas: form.paradas.filter((_, j) => j !== i) })}>✕</button>
          </div>)}
          <button type="button" className={styles.agregar}
            onClick={() => cambiar({ paradas: [...form.paradas, { nombre: '', orden: form.paradas.length + 1 }] })}>+ Agregar parada</button>
        </section>}

        {/* Cuánto tarda: en horas y minutos, como se piensa un viaje */}
        <section className={styles.seccion}>
          <div className={styles.rotulo}>Viaje</div>
          <div className={styles.datos}>
            <Field label="Horas" type="number" min={0} placeholder="5" value={horasDe(form.duracionMin)} onChange={(e) => fijarDuracion(e.target.value, minutosDe(form.duracionMin))} />
            <Field label="Minutos" type="number" min={0} max={59} placeholder="30" value={minutosDe(form.duracionMin)} onChange={(e) => fijarDuracion(horasDe(form.duracionMin), e.target.value)} />
            <Field label="Distancia (km)" type="number" min={0} placeholder="230" value={form.distanciaKm} onChange={(e) => cambiar({ distanciaKm: e.target.value })} />
            <Field label="Código (opcional)" placeholder="205" value={form.codigo} onChange={(e) => cambiar({ codigo: e.target.value })} />
          </div>
          {trazado?.sobreCalles && (
            <div className={styles.nota}>
              Según el mapa: {trazado.km} km por carretera{trazado.minBus ? `, unas ${duracionTexto(trazado.minBus)} en bus` : ''}.{' '}
              {(String(trazado.km) !== form.distanciaKm || (trazado.minBus && String(trazado.minBus) !== form.duracionMin)) && (
                <button
                  type="button"
                  className={styles.usar}
                  onClick={() => cambiar({ distanciaKm: String(trazado.km), ...(trazado.minBus ? { duracionMin: String(trazado.minBus) } : {}) })}
                >
                  Usar estos datos
                </button>
              )}
            </div>
          )}
        </section>

        {extraurbana && <section className={styles.seccion}>
          <div className={styles.rotulo}>Pago a bordo · Bs</div>
          <div className={styles.modalidades} role="group" aria-label="Tarifa a bordo">
            <button type="button" aria-pressed={!cortoLargo} onClick={() => cambiar({ modoTarifa: 'unica' })}>Tarifa única</button>
            <button type="button" aria-pressed={cortoLargo} onClick={() => cambiar({ modoTarifa: 'corto_largo' })}>Corto y largo</button>
          </div>
          <div className={styles.datos}>
            <Field label={cortoLargo ? 'Pasaje corto (Bs)' : 'Pasaje (Bs)'} type="number" min="0.01" step="0.01" value={form.tarifaBs} onChange={e => cambiar({ tarifaBs: e.target.value })}/>
            {cortoLargo && <Field label="Pasaje largo (Bs)" type="number" min="0.01" step="0.01" value={form.tarifaLargaBs} onChange={e => cambiar({ tarifaLargaBs: e.target.value })}/>}
          </div>
          <p className={styles.nota}>El pasajero paga al subir con tarjeta NFC o QR.</p>
          <label className={styles.preventa}><input type="checkbox" checked={form.preventaExtraurbana} onChange={e => cambiar({ preventaExtraurbana: e.target.checked })}/> Ofrecer también puestos en preventa</label>
        </section>}
        {/* El precio: una fila por clase de asiento y una columna por sentido.
            La vuelta repite el de la ida mientras no se escriba otro. */}
        {conPreventa && <section className={styles.seccion}>
          <div className={styles.rotulo}>Precio del pasaje · USD</div>
          <div className={`${styles.tarifa} ${form.idaYVuelta ? styles.tarifaDoble : ''}`}>
            <div className={`${styles.fila} ${styles.filaCabeza}`}>
              <span>Puestos</span>
              <span title={tramoIda}>{form.idaYVuelta ? `Ida · ${origen ?? 'A'} →` : 'Precio'}</span>
              {form.idaYVuelta && <span title={tramoVuelta}>Vuelta · {destino ?? 'B'} →</span>}
              <span />
            </div>
            {tarifas.map((t, i) => {
              const esBase = t.claseServicio === 'estandar';
              const nombre = esBase ? 'Todos los puestos' : (CLASES.find((c) => c.valor === t.claseServicio)?.nombre ?? 'Clase especial');
              return (
                <div key={i} className={`${styles.fila} ${esBase ? '' : styles.filaEspecial}`}>
                  {esBase ? (
                    <span className={styles.filaTramo}>
                      Todos los puestos
                      <span className={styles.filaSub}>El pasaje normal</span>
                    </span>
                  ) : (
                    <select className={ui.fieldInput} aria-label="Clase de asiento" value={t.claseServicio} onChange={(e) => fijar(i, { claseServicio: e.target.value })}>
                      <option value="">Clase de asiento…</option>
                      {CLASES.filter((c) => c.valor === t.claseServicio || !usadas.has(c.valor)).map((c) => (
                        <option key={c.valor} value={c.valor}>{c.nombre}</option>
                      ))}
                    </select>
                  )}
                  <label className={styles.monto}>
                    <span>$</span>
                    <input className={ui.fieldInput} type="number" min={0} placeholder={esBase ? '12' : ''} aria-label={`${nombre}: precio de ida`} value={t.precioUsd} onChange={(e) => fijar(i, { precioUsd: e.target.value })} />
                  </label>
                  {form.idaYVuelta && (
                    <label className={styles.monto}>
                      <span>$</span>
                      <input
                        className={ui.fieldInput}
                        type="number"
                        min={0}
                        placeholder={t.precioUsd || (esBase ? '12' : '')}
                        title="Vacío = el mismo de la ida"
                        aria-label={`${nombre}: precio de vuelta`}
                        value={t.precioVuelta ?? ''}
                        onChange={(e) => fijar(i, { precioVuelta: e.target.value })}
                      />
                    </label>
                  )}
                  {esBase ? (
                    <span />
                  ) : (
                    <button type="button" className={styles.quitar} aria-label={`Quitar ${nombre}`} onClick={() => cambiar({ tarifas: tarifas.filter((_, j) => j !== i) })}>
                      ✕
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {CLASES.some((c) => !usadas.has(c.valor)) && (
            <button type="button" className={styles.agregar} onClick={() => cambiar({ tarifas: [...tarifas, { claseServicio: '', precioUsd: '' }] })}>
              + Precio para una clase especial (VIP, cama)
            </button>
          )}
          <div className={styles.nota}>
            Cada clase cobra su propio precio, no se suma al pasaje: solo en unidades que tengan esos puestos; el resto paga el pasaje normal.
            {form.idaYVuelta && ' Si dejas la vuelta vacía, cobra lo mismo que la ida.'}
          </div>
        </section>}
        </div>
        {edicionLugar && <div className={styles.columnaLado}>
          <EditorLugar {...edicionLugar.datos} mapaDeRuta={{ ubicacion: edicionLugar.ubicacion, cambiar: cambiarUbicacion }}
            cerrar={() => {
              edicionLugar.datos.cerrar();
              setEdicionLugar(null);
            }}
            guardado={lugar => {
              edicionLugar.datos.guardado(lugar);
              setEdicionLugar(null);
            }}
            usar={lugar => {
              edicionLugar.datos.usar?.(lugar);
              setEdicionLugar(null);
            }}/>
        </div>}
      </div>

      {!editandoLugar && <div className={styles.pie}>
        <div className={styles.resumen}>
          {origen && destino ? (
            <>
              <strong>
                {origen} {form.idaYVuelta ? '⇄' : '→'} {destino}
              </strong>
              {duration(duracion)}
              {extraurbana && Number(form.tarifaBs) > 0 && ` · A bordo Bs ${form.tarifaBs}${cortoLargo && form.tarifaLargaBs ? ' / Bs ' + form.tarifaLargaBs : ''}`}
              {conPreventa && Number(precioIda) > 0 ? ` · $${precioIda}${form.idaYVuelta && vuelta !== precioIda ? ` / $${vuelta}` : ''}` : ''}
            </>
          ) : (
            pista
          )}
          {error && <div className={styles.error}>{error}</div>}
          {!error && origen && destino && pista && <div className={styles.aviso}>{pista}</div>}
        </div>
        <button type="button" className={ui.btnSecondary} disabled={guardando} onClick={onCancelar}>
          Cancelar
        </button>
        <button type="button" className={ui.btnPrimary} disabled={!listo || guardando} onClick={onGuardar}>
          {guardando ? 'Guardando…' : form.documentId ? 'Guardar cambios' : 'Guardar ruta'}
        </button>
      </div>}
    </div>
  );
}

const duration = (d: string) => (d ? ` · ${d}` : '');
