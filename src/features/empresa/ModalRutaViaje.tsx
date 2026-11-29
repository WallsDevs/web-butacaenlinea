import { useEffect, useState, type ReactNode } from 'react';
import type { Ciudad } from '../../lib/api/endpoints';
import { NOMBRE_TIPO_VIAJE, type LugarRuta, type TipoViaje } from '../../lib/api/types';
import { MapaTrayecto, type Punta, type TrazadoTrayecto } from './MapaTrayecto';
import { SelectorCiudad } from '../../components/ui/SelectorCiudad';
import { Field } from '../../components/ui/Field';
import ui from '../../components/ui/ui.module.css';
import styles from './ModalRutaViaje.module.css';

export interface FormRuta {
  documentId: string | null;
  tipoViaje: TipoViaje;
  tarifaBs: string;
  tarifaLargaBs: string;
  preventaExtraurbana: boolean;
  codigo: string;
  origen: string;
  destino: string;
  duracionMin: string;
  distanciaKm: string;
  /** Precio por clase de asiento; `precioVuelta` es el de la vuelta si cambia ('' = el mismo de la ida). */
  tarifas: { claseServicio: string; precioUsd: string; precioVuelta?: string }[];
  /** Ida y vuelta: una sola ruta; el sistema mantiene la vuelta y el sentido se elige al programar. */
  idaYVuelta: boolean;
  /** Sitio exacto de salida y de llegada marcado en el mapa (null = la ciudad, sin sitio). */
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
  const montoValido = (valor: string) => /^\d+(?:\.\d{1,2})?$/.test(valor) && Number(valor) > 0;
  const pista = !origen || !destino ? 'Elige el origen y el destino.'
    : extraurbana && (!montoValido(form.tarifaBs) || (form.tarifaLargaBs !== '' && !montoValido(form.tarifaLargaBs))) ? 'Indica una tarifa de abordaje positiva con hasta dos decimales.'
    : conPreventa && !(Number(precioIda) > 0) ? 'Indica el precio del puesto.' : null;
  const listo = !pista;

  const tramoIda = origen && destino ? `${origen} → ${destino}` : 'Ida';
  const tramoVuelta = origen && destino ? `${destino} → ${origen}` : 'Vuelta';
  const duracion = duracionTexto(Number(form.duracionMin) || 0);
  const base = tarifas.find((t) => t.claseServicio === 'estandar');
  const vuelta = Number(base?.precioVuelta) > 0 ? base!.precioVuelta! : precioIda;
  const usadas = new Set(tarifas.map((t) => t.claseServicio));

  return (
    <div className={styles.panel} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={form.documentId ? 'Editar ruta de viaje' : 'Nueva ruta'}>
      <div className={styles.cabecera}>
        <div className={styles.titulo}>{form.documentId ? 'Editar ruta de viaje' : 'Nueva ruta'}</div>
        <div style={{ minWidth: 0, flex: 1 }}>{selectorTipo}</div>
        <button type="button" className={styles.cerrar} onClick={onCancelar} aria-label="Cerrar">
          ✕
        </button>
      </div>

      <div className={styles.cuerpo}>
        <div className={styles.columnaMapa}>
          <MapaTrayecto
            ciudades={ciudades}
            origen={origen}
            destino={destino}
            origenLugar={form.origenLugar}
            destinoLugar={form.destinoLugar}
            marcando={marcando}
            onMarcando={setMarcando}
            onElegir={(punta, e) => (punta === 'origen' ? cambiar({ origen: e.ciudad, origenLugar: e.lugar }) : cambiar({ destino: e.ciudad, destinoLugar: e.lugar }))}
            onTrazado={setTrazado}
          />
        </div>

        <div className={styles.columnaLado}>
        {/* El trayecto de arriba abajo, A → B como en el mapa; el sentido va sobre la línea que las une */}
        <section className={styles.seccion}>
          <div className={styles.rotulo}>Trayecto</div>
          <label className={ui.field}>
            <span className={ui.fieldLabel}>Tipo de viaje</span>
            <select className={ui.fieldInput} value={form.tipoViaje} onChange={(e) => cambiar({ tipoViaje: e.target.value as TipoViaje })}>
              {Object.entries(NOMBRE_TIPO_VIAJE).map(([tipo, nombre]) => <option key={tipo} value={tipo}>{nombre}</option>)}
            </select>
          </label>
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
                    {esOrigen ? (
                      <SelectorCiudad label="Sale de" valor={form.origen} ciudades={ciudades} excluir={destino ?? undefined} onCambio={(v) => cambiar({ origen: v, origenLugar: v === form.origen ? form.origenLugar : null })} />
                    ) : (
                      <SelectorCiudad label="Llega a" valor={form.destino} ciudades={ciudades} excluir={origen ?? undefined} onCambio={(v) => cambiar({ destino: v, destinoLugar: v === form.destino ? form.destinoLugar : null })} />
                    )}
                    <SitioExacto
                      lugar={esOrigen ? form.origenLugar : form.destinoLugar}
                      onQuitar={() => cambiar(esOrigen ? { origenLugar: null } : { destinoLugar: null })}
                    />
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
          <div className={styles.datos}>
            <Field label={form.tarifaLargaBs ? 'Pasaje corto (Bs)' : 'Pasaje (Bs)'} type="number" min="0.01" step="0.01" value={form.tarifaBs} onChange={e => cambiar({ tarifaBs: e.target.value })}/>
            <Field label="Pasaje largo (Bs, opcional)" type="number" min="0.01" step="0.01" value={form.tarifaLargaBs} onChange={e => cambiar({ tarifaLargaBs: e.target.value })}/>
          </div>
          <p className={styles.nota}>Deja el pasaje largo vacío para cobrar una tarifa única. El pasajero paga al subir con tarjeta NFC o QR.</p>
          <label><input type="checkbox" checked={form.preventaExtraurbana} onChange={e => cambiar({ preventaExtraurbana: e.target.checked })}/> Ofrecer también puestos en preventa</label>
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
      </div>

      <div className={styles.pie}>
        <div className={styles.resumen}>
          {origen && destino ? (
            <>
              <strong>
                {origen} {form.idaYVuelta ? '⇄' : '→'} {destino}
              </strong>
              {duration(duracion)}
              {extraurbana && Number(form.tarifaBs) > 0 && ` · A bordo Bs ${form.tarifaBs}${form.tarifaLargaBs ? ' / Bs ' + form.tarifaLargaBs : ''}`}
              {conPreventa && Number(precioIda) > 0 ? ` · $${precioIda}${form.idaYVuelta && vuelta !== precioIda ? ` / $${vuelta}` : ''}` : ''}
            </>
          ) : (
            pista
          )}
          {error && <div className={styles.error}>{error}</div>}
          {!error && origen && destino && pista && <div className={styles.aviso}>{pista}</div>}
        </div>
        <button type="button" className={ui.btnSecondary} onClick={onCancelar}>
          Cancelar
        </button>
        <button type="button" className={ui.btnPrimary} disabled={!listo || guardando} onClick={onGuardar}>
          {guardando ? 'Guardando…' : form.documentId ? 'Guardar cambios' : 'Guardar ruta'}
        </button>
      </div>
    </div>
  );
}

/** El sitio exacto marcado en el mapa, bajo la ciudad; se puede quitar para usar solo la ciudad. */
function SitioExacto({ lugar, onQuitar }: { lugar: LugarRuta | null; onQuitar: () => void }) {
  if (!lugar) return null;
  return (
    <div className={styles.sitio}>
      <span className={styles.sitioPin} aria-hidden>●</span>
      <span className={styles.sitioNombre} title={lugar.nombre ?? undefined}>{lugar.nombre ?? 'Punto marcado en el mapa'}</span>
      <button type="button" className={styles.sitioQuitar} aria-label="Quitar el sitio exacto" onClick={onQuitar}>
        ✕
      </button>
    </div>
  );
}

const duration = (d: string) => (d ? ` · ${d}` : '');
