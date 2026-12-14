import { useState } from 'react';
import { SkeletonFilas } from '../../components/ui/Skeleton';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fijarTasaLinea, getTasasLinea, usarTasaPlataforma } from '../../lib/api/endpoints';
import { IconoNav } from '../../app/iconos';
import { StatusChip } from '../../components/ui/StatusChip';
import { Field } from '../../components/ui/Field';
import ui from '../../components/ui/ui.module.css';
import css from './GestionLinea.module.css';

const MONEDAS = [
  { clave: 'bs', moneda: 'BS', nombre: 'Bolívares', unidad: 'Bs', referencia: 'BCV' },
  { clave: 'cop', moneda: 'COP', nombre: 'Pesos colombianos', unidad: 'COP', referencia: 'Plataforma' },
] as const;

export function TasasLinea() {
  const queryClient = useQueryClient();
  const [valores, setValores] = useState<Record<string, string>>({});
  const [aviso, setAviso] = useState('');
  const { data: tasas, isLoading, isError, refetch } = useQuery({ queryKey: ['tasas-linea'], queryFn: getTasasLinea });
  const invalidar = () => {
    void queryClient.invalidateQueries({ queryKey: ['tasas-linea'] });
    void queryClient.invalidateQueries({ queryKey: ['tasas'] });
  };
  const fijar = useMutation({
    mutationFn: ({ moneda, valor }: { moneda: 'BS' | 'COP'; valor: number }) => fijarTasaLinea(moneda, valor),
    onSuccess: (_r, v) => {
      invalidar();
      setValores(x => ({ ...x, [v.moneda]: '' }));
      setAviso('La tasa propia en ' + v.moneda + ' ya se aplica a tus ventas.');
    },
  });
  const volver = useMutation({
    mutationFn: (moneda: 'BS' | 'COP') => usarTasaPlataforma(moneda),
    onSuccess: (_r, moneda) => {
      invalidar();
      setAviso('Tus ventas en ' + moneda + ' usan la tasa de la plataforma.');
    },
  });
  const error = fijar.isError || volver.isError;
  return (
    <section className={css.panel} aria-labelledby="tasas-linea">
      <div className={css.grupoTitulo}><IconoNav id="tasas" size={21} /><h2 id="tasas-linea">Tasas de cambio</h2></div>
      <p className={css.nota}>Tus ventas web y en taquilla usan la tasa vigente de cada moneda. Puedes fijar una tasa propia por dólar.</p>
      {isLoading && <SkeletonFilas mensaje="Cargando tasas" filas={2} columnas={2} />}
      {isError && <p className={css.aviso} role="alert">No se pudieron cargar las tasas.<button onClick={() => void refetch()}>Reintentar</button></p>}
      {error && <p className={css.aviso} role="alert">No se pudo actualizar la tasa.</p>}
      {!error && aviso && <p className={css.aviso} role="status">{aviso}</p>}
      {tasas && <div className={css.tasas}>{MONEDAS.map(({ clave, moneda, nombre, unidad, referencia }) => {
        const tasa = tasas[clave];
        const valor = Number(valores[moneda]);
        return (
          <div className={css.tasa} key={clave}>
            <header><h3>{nombre}</h3><StatusChip tono={tasa.propia ? 'info' : 'neutral'} size="sm">{tasa.propia ? 'Tasa propia' : referencia}</StatusChip></header>
            <strong className={css.importe}>{unidad} {tasa.valor.toLocaleString('es-VE', { maximumFractionDigits: 2 })}</strong>
            <small className={css.nota}>{tasa.propia ? referencia + ' · ' + unidad + ' ' + tasa.plataforma.toLocaleString('es-VE', { maximumFractionDigits: 2 }) : 'Equivalente a 1 USD'}</small>
            <form className={css.formTasa} onSubmit={e => { e.preventDefault(); volver.reset(); fijar.mutate({ moneda, valor }); }}>
              <Field label={'Nueva tasa (' + unidad + ')'} type="number" step="any" min={0} value={valores[moneda] ?? ''} onChange={e => setValores(x => ({ ...x, [moneda]: e.target.value }))} />
              <button className={ui.btnSecondary} disabled={!(valor > 0) || fijar.isPending || volver.isPending}>Fijar</button>
            </form>
            {tasa.propia && <button className={ui.btnGhost} style={{ marginTop: 12 }} disabled={volver.isPending || fijar.isPending} onClick={() => {
              if (confirm('¿Volver a la tasa de la plataforma para ' + moneda + '?')) { fijar.reset(); volver.mutate(moneda); }
            }}>Volver a la tasa de la plataforma</button>}
          </div>
        );
      })}</div>}
    </section>
  );
}
