import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { IconoNav } from '../../app/iconos';
import ui from '../../components/ui/ui.module.css';
import formulario from './FormularioViaje.module.css';
import css from './SelectorTrayecto.module.css';

interface Props {
  titulo: 'Desde' | 'Hasta' | 'Origen' | 'Destino';
  valor: string;
  opciones: string[];
  opcional?: string;
  ejemplo?: string;
  deshabilitado?: boolean;
  compacto?: boolean;
  cambiar: (valor: string) => void;
}

const ALTO_FILA = 48;
const normalizar = (nombre: string) => nombre.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es').trim().replace(/\s+/g, ' ');

function IconoCerrar() {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="m5 5 10 10M15 5 5 15"/></svg>;
}

function ubicar(dialogo: HTMLDialogElement, boton: HTMLButtonElement) {
  const rect = boton.getBoundingClientRect();
  const ancho = Math.min(Math.max(rect.width, 260), document.documentElement.clientWidth - 16);
  const debajo = window.innerHeight - rect.bottom - 14;
  const encima = rect.top - 14;
  const arriba = debajo < 320 && encima > debajo;
  dialogo.dataset.arriba = String(arriba);
  dialogo.style.setProperty('--ancla-x', Math.max(8, Math.min(rect.left, document.documentElement.clientWidth - ancho - 8)) + 'px');
  dialogo.style.setProperty('--ancla-y', (arriba ? rect.top - 6 : rect.bottom + 6) + 'px');
  dialogo.style.setProperty('--ancla-ancho', ancho + 'px');
  dialogo.style.setProperty('--alto-popup', Math.min(420, arriba ? encima : debajo) + 'px');
  const vista = window.visualViewport;
  if (vista) {
    dialogo.style.setProperty('--alto-visual', vista.height + 'px');
    dialogo.style.setProperty('--pie-visual', Math.max(0, window.innerHeight - vista.height - vista.offsetTop) + 'px');
  }
}

function BuscarTrayecto({ id, titulo, opciones, opcional, valor, ancla, inicial, elegir, cerrar }: Pick<Props, 'titulo' | 'opciones' | 'opcional' | 'valor'> & {
  id: string; ancla: HTMLButtonElement; inicial: string; elegir: (valor: string) => void; cerrar: () => void;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const [busqueda, setBusqueda] = useState(inicial);
  const catalogo = useMemo(() => {
    const filas = opciones.map(nombre => ({ nombre, valor: nombre, clave: normalizar(nombre) }));
    if (opcional) filas.unshift({ nombre: opcional, valor: '', clave: normalizar(opcional) });
    return filas;
  }, [opciones, opcional]);
  const filtro = normalizar(busqueda);
  const resultados = useMemo(() => filtro ? catalogo.filter(fila => fila.clave.includes(filtro)) : catalogo, [catalogo, filtro]);
  const [indice, setIndice] = useState(() => Math.max(0, resultados.findIndex(fila => fila.valor === valor)));
  const activo = Math.min(indice, resultados.length - 1);
  const [scroll, setScroll] = useState(0);
  const inicio = Math.max(0, Math.floor(scroll / ALTO_FILA) - 3);
  // La hoja mide como máximo 30rem. Se mantienen algunas filas extra en ambos extremos al desplazarla.
  const fin = inicio + 24;
  const nombre = titulo === 'Desde' || titulo === 'Origen' ? 'origen' : 'destino';
  const tituloDialogo = 'Elegir ' + nombre;
  const idOpcion = (i: number) => id + '-opcion-' + i;

  useLayoutEffect(() => {
    const el = dialogo.current!;
    const actualizar = () => ubicar(el, ancla);
    actualizar();
    el.showModal();
    entrada.current?.focus({ preventScroll: true });
    window.addEventListener('resize', actualizar);
    window.addEventListener('scroll', actualizar);
    const vista = window.visualViewport;
    vista?.addEventListener('resize', actualizar);
    vista?.addEventListener('scroll', actualizar);
    return () => {
      window.removeEventListener('resize', actualizar);
      window.removeEventListener('scroll', actualizar);
      vista?.removeEventListener('resize', actualizar);
      vista?.removeEventListener('scroll', actualizar);
      el.close();
      if (ancla.isConnected) ancla.focus({ preventScroll: true });
    };
  }, [ancla]);

  useLayoutEffect(() => {
    const el = lista.current;
    if (!el || activo < 0) return;
    const top = activo * ALTO_FILA;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (top + ALTO_FILA > el.scrollTop + el.clientHeight) el.scrollTop = top + ALTO_FILA - el.clientHeight;
    setScroll(el.scrollTop);
  }, [activo, filtro]);

  function buscar(texto: string) {
    setBusqueda(texto);
    setIndice(0);
    if (lista.current) lista.current.scrollTop = 0;
    setScroll(0);
  }

  function navegar(evento: KeyboardEvent<HTMLInputElement>) {
    if (evento.nativeEvent.isComposing || activo < 0) return;
    const pagina = Math.max(1, Math.floor((lista.current?.clientHeight ?? ALTO_FILA) / ALTO_FILA));
    switch (evento.key) {
      case 'ArrowDown': setIndice(Math.min(activo + 1, resultados.length - 1)); break;
      case 'ArrowUp': setIndice(Math.max(activo - 1, 0)); break;
      case 'PageDown': setIndice(Math.min(activo + pagina, resultados.length - 1)); break;
      case 'PageUp': setIndice(Math.max(activo - pagina, 0)); break;
      case 'Home': if (busqueda) return; setIndice(0); break;
      case 'End': if (busqueda) return; setIndice(resultados.length - 1); break;
      case 'Enter': elegir(resultados[activo].valor); break;
      default: return;
    }
    evento.preventDefault();
  }

  return createPortal(
    <dialog ref={dialogo} id={id} className={css.popup} aria-labelledby={id + '-titulo'}
      onCancel={e => { e.preventDefault(); cerrar(); }}
      onClick={e => { if (e.target === e.currentTarget) cerrar(); }}>
      <div className={css.interior}>
        <header className={css.cabecera}>
          <h2 id={id + '-titulo'} className={css.titulo}>{tituloDialogo}</h2>
          <button type="button" aria-label="Cerrar" className={css.cerrar} onClick={cerrar}><IconoCerrar/></button>
        </header>
        <div className={css.busqueda}>
          <IconoNav id="viajar" size={18}/>
          <input ref={entrada} role="combobox" aria-label={'Buscar ' + nombre} aria-autocomplete="list"
            aria-expanded="true" aria-controls={id + '-lista'}
            aria-activedescendant={activo >= inicio && activo < fin ? idOpcion(activo) : undefined}
            autoComplete="off" spellCheck={false} placeholder={'Buscar ' + nombre} value={busqueda}
            onChange={e => buscar(e.target.value)} onKeyDown={navegar}/>
          {busqueda && <button type="button" className={css.limpiar} aria-label="Limpiar búsqueda"
            onClick={() => { buscar(''); entrada.current?.focus(); }}><IconoCerrar/></button>}
        </div>
        <div ref={lista} id={id + '-lista'} role="listbox" aria-label={titulo} className={css.lista}
          onScroll={e => setScroll(e.currentTarget.scrollTop)}>
          <div role="presentation" className={css.espacio} style={{ height: resultados.length * ALTO_FILA }}>
            {resultados.slice(inicio, fin).map((fila, offset) => {
              const i = inicio + offset;
              return <button type="button" role="option" tabIndex={-1} key={fila.valor} id={idOpcion(i)}
                className={css.opcion} style={{ top: i * ALTO_FILA }} title={fila.nombre}
                aria-selected={fila.valor === valor} aria-setsize={resultados.length} aria-posinset={i + 1}
                data-activa={i === activo} onClick={() => elegir(fila.valor)}>
                <span>{fila.nombre}</span>
                {fila.valor === valor && <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m3.5 10 4 4 9-9"/></svg>}
              </button>;
            })}
          </div>
        </div>
        {!resultados.length && <p role="status" className={css.vacio}>Sin coincidencias. Prueba con otro nombre.</p>}
      </div>
    </dialog>, document.body
  );
}

export function SelectorTrayecto({ titulo, valor, opciones, opcional, ejemplo, deshabilitado, compacto, cambiar }: Props) {
  const id = useId();
  const [apertura, setApertura] = useState<{ ancla: HTMLButtonElement; texto: string } | null>(null);
  const abrir = (ancla: HTMLButtonElement, texto = '') => {
    ancla.focus({ preventScroll: true });
    setApertura({ ancla, texto });
  };
  const visible = valor || opcional || ejemplo;
  return <>
    <button type="button" role="combobox" aria-label={titulo} aria-describedby={id + '-valor'}
      aria-haspopup="dialog" aria-controls={apertura ? id : undefined} aria-expanded={!!apertura}
      className={compacto ? ui.fieldInput + ' ' + formulario.campoCatalogo : formulario.ciudad}
      disabled={deshabilitado} onClick={e => abrir(e.currentTarget)}
      onKeyDown={e => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); abrir(e.currentTarget); }
        else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault(); abrir(e.currentTarget, e.key);
        }
      }}>
      {compacto ? <span id={id + '-valor'} className={css.valor}>{visible}</span> :
        <><i aria-hidden="true"/><span>{titulo}<strong id={id + '-valor'} className={formulario.valorTrayecto + ' ' + css.valor}>{visible}</strong></span></>}
      <svg aria-hidden="true" className={css.chevron} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round"><path d="m5 8 5 5 5-5"/></svg>
    </button>
    {apertura && <BuscarTrayecto id={id} titulo={titulo} valor={valor} opciones={opciones} opcional={opcional}
      ancla={apertura.ancla} inicial={apertura.texto} cerrar={() => setApertura(null)}
      elegir={nuevo => { setApertura(null); if (nuevo !== valor) cambiar(nuevo); }}/>}
  </>;
}
