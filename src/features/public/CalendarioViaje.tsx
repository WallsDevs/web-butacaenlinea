import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { fechaConAnio, fechaLarga, fechaParaInput, MESES_LARGO } from '../../lib/time';
import css from './CalendarioViaje.module.css';

const SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const fechaLocal = (anio: number, mes: number, dia: number) => new Date(anio, mes, dia, 12);
const inicioSemana = (fecha: Date) => (fecha.getDay() + 6) % 7;
const fechaCompleta = (iso: string) => fechaLarga(iso + 'T12:00:00') + ' de ' + iso.slice(0, 4);

export function CalendarioViaje({ id, fecha, hoy, elegir, cerrar }: {
  id: string;
  fecha: string;
  hoy: string;
  elegir: (valor: string) => void;
  cerrar: () => void;
}) {
  const titulo = useId();
  const dialogo = useRef<HTMLDialogElement>(null);
  const diaActivo = useRef<HTMLButtonElement>(null);
  const debeEnfocar = useRef(false);
  const minimo = new Date(hoy + 'T12:00:00');
  const [cursor, setCursor] = useState(() => new Date((fecha >= hoy ? fecha : hoy) + 'T12:00:00'));
  const anio = cursor.getFullYear();
  const mes = cursor.getMonth();
  const primerDia = 1 - inicioSemana(fechaLocal(anio, mes, 1));
  const inicioVisible = fechaLocal(anio, mes, primerDia);
  const finVisible = fechaLocal(anio, mes, primerDia + 41);
  const primerAnio = minimo.getFullYear();
  const ultimoAnioVisible = Math.min(9999, anio + 10);

  useLayoutEffect(() => {
    const el = dialogo.current!;
    el.showModal();
    diaActivo.current?.focus({ preventScroll: true });
    return () => el.close();
  }, []);

  useLayoutEffect(() => {
    if (debeEnfocar.current) diaActivo.current?.focus();
    debeEnfocar.current = false;
  }, [cursor]);

  function irA(dia: Date, enfocar: boolean) {
    debeEnfocar.current = enfocar;
    setCursor(dia < minimo ? minimo : dia.getFullYear() > 9999 ? fechaLocal(9999, 11, 31) : dia);
  }

  function irAlMes(nuevoAnio: number, nuevoMes: number, enfocar = false, numeroDia = cursor.getDate()) {
    const ultimoDia = fechaLocal(nuevoAnio, nuevoMes + 1, 0).getDate();
    irA(fechaLocal(nuevoAnio, nuevoMes, Math.min(ultimoDia, numeroDia)), enfocar);
  }

  function moverConTeclado(evento: KeyboardEvent<HTMLButtonElement>, dia: Date) {
    let salto: number;
    switch (evento.key) {
      case 'ArrowLeft': salto = -1; break;
      case 'ArrowRight': salto = 1; break;
      case 'ArrowUp': salto = -7; break;
      case 'ArrowDown': salto = 7; break;
      case 'Home': salto = -inicioSemana(dia); break;
      case 'End': salto = 6 - inicioSemana(dia); break;
      case 'PageUp':
      case 'PageDown': {
        evento.preventDefault();
        const avance = evento.key === 'PageUp' ? -1 : 1;
        irAlMes(dia.getFullYear(), dia.getMonth() + avance * (evento.shiftKey ? 12 : 1), true, dia.getDate());
        return;
      }
      default: return;
    }
    evento.preventDefault();
    irA(fechaLocal(dia.getFullYear(), dia.getMonth(), dia.getDate() + salto), true);
  }

  return createPortal(
    <dialog ref={dialogo} id={id} aria-labelledby={titulo} className={css.dialogo}
      onCancel={e => { e.preventDefault(); cerrar(); }}
      onClick={e => { if (e.target === e.currentTarget) cerrar(); }}>
      <div className={css.interior}>
        <header className={css.cabecera}>
          <span className={css.icono} aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 6 2.5 2.5L16 13"/>
            </svg>
          </span>
          <div>
            <h2 id={titulo} className={css.titulo}>Fecha del viaje</h2>
            <p className={css.seleccion}>Elegida · <time dateTime={fecha}>{fechaConAnio(fecha + 'T12:00:00')}</time></p>
          </div>
          <button type="button" className={css.cerrar} onClick={cerrar} aria-label="Cerrar calendario">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="m5 5 10 10M15 5 5 15"/></svg>
          </button>
        </header>
        <div className={css.cuerpo}>
          <div className={css.navegacion}>
            <button className={css.flecha} type="button" aria-label="Mes anterior"
              disabled={mes === minimo.getMonth() && anio === primerAnio} onClick={() => irAlMes(anio, mes - 1)}>
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m12 5-5 5 5 5"/></svg>
            </button>
            <div className={css.periodo}>
              <label className={css.selector}>
                <select aria-label="Mes" value={mes + 1} onChange={e => irAlMes(anio, Number(e.target.value) - 1)}>
                  {MESES_LARGO.map((nombre, i) => <option key={nombre} value={i + 1} disabled={anio === primerAnio && i < minimo.getMonth()}>{nombre[0].toUpperCase() + nombre.slice(1)}</option>)}
                </select>
              </label>
              <label className={css.selector}>
                <select aria-label="Año" value={anio} onChange={e => irAlMes(Number(e.target.value), mes)}>
                  {Array.from({ length: ultimoAnioVisible - primerAnio + 1 }, (_, i) => <option key={i} value={primerAnio + i}>{primerAnio + i}</option>)}
                </select>
              </label>
            </div>
            <button className={css.flecha} type="button" aria-label="Mes siguiente"
              disabled={anio === 9999 && mes === 11} onClick={() => irAlMes(anio, mes + 1)}>
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m8 5 5 5-5 5"/></svg>
            </button>
          </div>
          <span className={css.soloLectores} role="status">{MESES_LARGO[mes]} de {anio}</span>
          <div className={css.semana} aria-hidden="true">{SEMANA.map(d => <span key={d}>{d}</span>)}</div>
          <div className={css.dias} role="group" aria-label={MESES_LARGO[mes] + ' de ' + anio}>
            {Array.from({ length: 42 }, (_, i) => {
              const dia = fechaLocal(anio, mes, primerDia + i);
              if (dia.getFullYear() > 9999) return null;
              const iso = fechaParaInput(dia);
              const fueraDelMes = dia.getMonth() !== mes;
              const activo = !fueraDelMes && dia.getDate() === cursor.getDate();
              return (
                <button type="button" key={iso} className={css.dia} ref={activo ? diaActivo : undefined}
                  data-adyacente={fueraDelMes || undefined}
                  aria-label={fechaCompleta(iso)} aria-pressed={iso === fecha} aria-current={iso === hoy ? 'date' : undefined}
                  disabled={dia < minimo} tabIndex={activo ? 0 : -1} onKeyDown={e => moverConTeclado(e, dia)}
                  onClick={() => { elegir(iso); cerrar(); }}>
                  {dia.getDate()}{fueraDelMes && dia.getDate() === 1 && <small>{MESES_LARGO[dia.getMonth()].slice(0, 3)}</small>}
                </button>
              );
            })}
          </div>
        </div>
        <footer className={css.pie}>
          {inicioVisible <= minimo && minimo <= finVisible && <span className={css.leyenda}>Hoy</span>}
          <button type="button" className={css.hoy} onClick={() => irA(minimo, true)}>Ir a hoy</button>
        </footer>
      </div>
    </dialog>, document.body
  );
}
