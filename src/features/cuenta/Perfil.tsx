import { Link, Navigate, useNavigate } from 'react-router';
import { IconoNav } from '../../app/iconos';
import ui from '../../components/ui/ui.module.css';
import { useSeo } from '../../lib/seo';
import { useAuth } from '../../stores/auth';
import { PaginaPasajero } from './CuentaLayout';
import css from './perfil.module.css';

const ROL: Record<string, string> = { cliente: 'Pasajero', fiscal: 'Fiscal de línea', empresa: 'Administrador de la línea', cajero: 'Cajero', chofer: 'Conductor', colector: 'Colector', superadmin: 'Operador de la plataforma' };
const enlaces = [
  { id: 'boletos', nombre: 'Mis boletos', ruta: '/cuenta/boletos' },
  { id: 'wallet', nombre: 'Mi saldo', ruta: '/cuenta/saldo' },
  { id: 'busetas', nombre: 'Busetas', ruta: '/busetas' },
  { id: 'metodos', nombre: 'Métodos de pago', ruta: '/cuenta/metodos' },
  { id: 'ayuda', nombre: 'Ayuda y tutoriales', ruta: '/ayuda' },
];

export default function Perfil() {
  useSeo('Mi perfil — Butaca En Línea', undefined, { noindex: true });
  const navigate = useNavigate();
  const usuario = useAuth((s) => s.usuario);
  const cerrarSesion = useAuth((s) => s.cerrarSesion);
  if (!usuario) return null;
  if (usuario.role?.type === 'chofer') return <Navigate to="/app-conductor" replace />;

  const nombre = usuario.nombreCorto || usuario.username;
  const iniciales = nombre.trim().split(/\s+/u).map(palabra => palabra[0]).join('').slice(0, 2).toUpperCase();
  const pasajero = usuario.role?.type === 'cliente';
  const datos = [
    ['Usuario', usuario.username],
    ['Correo', usuario.email],
    ['Teléfono', usuario.telefono],
    ['Documento', usuario.documento],
    ['Línea', usuario.linea?.nombre],
    ['Taquilla', usuario.taquilla?.nombre],
  ];

  return (
    <PaginaPasajero titulo="Mi perfil">
      <div className={css.perfil}>
        <div className={css.ficha}>
          <div className={css.identidad}>
            <span className={css.avatar} aria-hidden="true">{iniciales}</span>
            <div>
              <h2>{nombre}</h2>
              <p>{ROL[usuario.role?.type ?? ''] ?? usuario.role?.name}</p>
            </div>
          </div>
          <section className={css.informacion} aria-labelledby="datos-titulo">
            <h2 id="datos-titulo">Datos de la cuenta</h2>
            <dl className={css.datos}>
              {datos.map(([etiqueta, valor]) => valor && (
                <div key={etiqueta}><dt>{etiqueta}</dt><dd>{valor}</dd></div>
              ))}
            </dl>
            <p className={css.nota}>{pasajero
              ? 'Para actualizar tus datos, contacta al equipo de Butaca.'
              : 'Para actualizar tus datos, contacta a quien administra tu línea o a la plataforma.'}</p>
          </section>
        </div>
        {pasajero && (
          <nav className={css.enlaces} aria-label="Accesos de mi cuenta">
            {enlaces.map(enlace => (
              <Link key={enlace.ruta} to={enlace.ruta} data-guia={`perfil-${enlace.id}`}>
                <IconoNav id={enlace.id} size={19} />{enlace.nombre}
                <span aria-hidden="true">›</span>
              </Link>
            ))}
          </nav>
        )}
        <div className={css.sesion}>
          <span>Al cerrar sesión, este dispositivo vuelve al sitio público.</span>
          <button type="button" className={ui.btnSecondary} onClick={async () => {
            try {
              await navigate('/', { replace: true, flushSync: true });
            } finally {
              cerrarSesion();
            }
          }}>
            Cerrar sesión
          </button>
        </div>
      </div>
    </PaginaPasajero>
  );
}
