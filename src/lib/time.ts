/** Formateo de fechas/horas en es-VE (el diseño usa "Vie 21 ago", "20:30", "9 h 45"). */

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const DIAS_LARGO = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const MESES_LARGO = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "20:30" */
export function hora(isoDate: string | null): string {
  if (isoDate === null) return '—';
  const d = new Date(isoDate);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** "Vie 21 ago" */
export function fechaCorta(isoDate: string): string {
  const d = new Date(isoDate);
  return `${cap(DIAS[d.getDay()])} ${d.getDate()} ${MESES[d.getMonth()]}`;
}

/** "Viernes 21 de agosto" */
/** «Vie 15 oct 2027»: para fechas que pueden quedar a más de un año (contratos, facturas). */
export function fechaConAnio(isoDate: string): string {
  return `${fechaCorta(isoDate)} ${new Date(isoDate).getFullYear()}`;
}

export function fechaLarga(isoDate: string): string {
  const d = new Date(isoDate);
  return `${cap(DIAS_LARGO[d.getDay()])} ${d.getDate()} de ${MESES_LARGO[d.getMonth()]}`;
}

/** "9 h 45" */
export function duracion(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return `${h} h ${String(m).padStart(2, '0')}`;
}

/** Input date "2026-08-21" → inicio y fin de día en ISO (filtros de búsqueda). */
export function rangoDia(fecha: string): { desde: string; hasta: string } {
  const d = new Date(`${fecha}T00:00:00`);
  const fin = new Date(`${fecha}T23:59:59.999`);
  return { desde: d.toISOString(), hasta: fin.toISOString() };
}

/** Fecha del calendario local para un input date. */
export function fechaParaInput(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const hoyISO = () => fechaParaInput(new Date());

const calendarioVe = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Caracas' });
const periodoVe = new Intl.DateTimeFormat('es-VE', {
  timeZone: 'America/Caracas', day: 'numeric', month: 'short', year: 'numeric',
});

export const diaVenezuela = (fecha: Date | number = Date.now()) => calendarioVe.format(fecha);

export function periodoVenezuela(desde: string, hasta: string) {
  return periodoVe.formatRange(new Date(desde + 'T12:00:00-04:00'), new Date(hasta + 'T12:00:00-04:00'));
}

const fechaHoraVe = new Intl.DateTimeFormat('es-VE', {
  timeZone: 'America/Caracas', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
});

export const horaLimiteVenezuela = (iso: string) => fechaHoraVe.format(new Date(iso));

export function duracionEnSegundos(segundos: number) {
  const h = Math.floor(segundos / 3600);
  const m = Math.floor(segundos % 3600 / 60);
  const s = segundos % 60;
  return [h ? h + ' h' : '', m ? m + ' min' : '', s || !segundos ? s + ' s' : ''].filter(Boolean).join(' ');
}
