import css from './Letrero.module.css';

/** Los nombres que aparecen en el cartel del parabrisas de la buseta. */
export function Letrero({ letreros, tamano = 'md', variante }: {
  letreros?: string[] | null;
  tamano?: 'sm' | 'md';
  variante?: 'ruta';
}) {
  if (!letreros?.length) return null;
  if (variante === 'ruta') {
    return (
      <ul className={css.letrerosRuta} aria-label="Letreros de la buseta" role="list">
        {letreros.map(letrero => <li key={letrero}>{letrero}</li>)}
      </ul>
    );
  }
  const chico = tamano === 'sm';
  return (
    <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: chico ? 4 : 6 }} aria-label={`Letrero: ${letreros.join(', ')}`}>
      {letreros.map((l) => (
        <span
          key={l}
          style={{
            display: 'inline-block',
            padding: chico ? '2px 6px' : '3px 8px',
            borderRadius: 4,
            background: '#FFFFFF',
            border: '1.5px solid var(--navy)',
            color: 'var(--navy)',
            fontSize: chico ? 10 : 11,
            fontWeight: 800,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            lineHeight: 1.3,
            whiteSpace: 'nowrap',
          }}
        >
          {l}
        </span>
      ))}
    </span>
  );
}
