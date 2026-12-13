import ui from '../../components/ui/ui.module.css';
import { horasEnMinutos, duracionValida } from '../../lib/series';
import { horaLimiteVenezuela } from '../../lib/time';

export function DuracionTurno({ horas, cambiar, salida }: { horas: string; cambiar: (horas: string) => void; salida?: string }) {
  const minutos = horasEnMinutos(horas);
  const valida = duracionValida(minutos);
  const hasta = salida && minutos && valida ? new Date(Date.parse(salida) + minutos * 60_000).toISOString() : null;
  return <label className={ui.field}>
    <span className={ui.fieldLabel}>Duración del turno (horas)</span>
    <input type="number" min="0" step="any" inputMode="decimal" placeholder="Hasta medianoche"
      className={ui.fieldInput} value={horas} onChange={e => cambiar(e.target.value)} aria-invalid={!valida} />
    <small>{!valida ? 'Escribe una duración válida en horas. El mínimo es un minuto.'
      : hasta ? 'Cierre automático · ' + horaLimiteVenezuela(hasta)
        : minutos === null ? 'Si se deja vacío, el turno cierra a medianoche.' : 'Se cuenta desde la hora programada de salida.'}</small>
  </label>;
}
