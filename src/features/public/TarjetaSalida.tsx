import { PuntoSalida } from '../../components/ui/PuntoSalida';
import { resolverPuntoEmbarque } from '../../lib/embarque';
import { Money } from '../../components/ui/Money';
import type { SalidaDto } from '../../lib/api/types';
import { duracion, fechaCorta, hora } from '../../lib/time';
import { soloPagoABordo } from '../../seo/contenido.mjs';
import { bolivares } from '../../lib/urbano';
import css from './TarjetaSalida.module.css';

interface Props {
  salida: SalidaDto;
  libres?: number;
  abierta?: boolean;
  mostrarFecha?: boolean;
  alElegir: () => void;
}

export function TarjetaSalida({ salida, libres, abierta, mostrarFecha, alElegir }: Props) {
  const { ruta, unidad, linea } = salida;
  const precios = Object.values(salida.preciosUsd ?? {}).filter(Number.isFinite);
  const catalogo = abierta === undefined;
  const pisos = unidad?.configuracionAsientos?.pisos ?? [];
  const clases = [...new Set(pisos.map(p => p.nombre).filter(Boolean))];
  const servicio = [
    unidad?.marcaModelo,
    unidad?.numero && `Unidad ${unidad.numero}`,
    catalogo && pisos.length > 0 && (pisos.length > 1 ? 'Doble piso' : 'Piso sencillo'),
    catalogo && clases.join(' + '),
  ].filter(Boolean).join(' · ');
  const estado = salida.estado === 'abordando' ? 'Abordando' : 'Programada';

  const aBordo = soloPagoABordo(salida);
  const Contenedor = aBordo ? 'article' : 'button';
  return (
    <Contenedor className={css.tarjeta} {...(!aBordo && { type: 'button' as const, 'aria-expanded': abierta, onClick: alElegir })}>
      <span className={css.horario}>
        <span>Salida{mostrarFecha && ` · ${fechaCorta(salida.fechaHoraSalida)}`}</span>
        <strong>{hora(salida.fechaHoraSalida)}</strong>
        {salida.fechaHoraLlegada && <span>Llega {hora(salida.fechaHoraLlegada)}</span>}
      </span>
      <span className={css.viaje}>
        <strong className={css.destino}>{ruta?.destino || 'Destino por confirmar'}</strong>
        {ruta && <span>Desde {ruta.origen}{ruta.duracionMin > 0 && ` · ${duracion(ruta.duracionMin)}`}</span>}
        {ruta && <PuntoSalida punto={resolverPuntoEmbarque(ruta)} />}
        {linea?.nombre && <b className={css.linea}>{linea.nombre}</b>}
        {servicio && <span>{servicio}</span>}
        {catalogo && !!unidad?.amenidades?.length && <span>{unidad.amenidades.join(' · ')}</span>}
      </span>
      <span className={css.disponibilidad}>
        <b className={css.estado} data-abordando={salida.estado === 'abordando'}>{estado}</b>
        {!aBordo && libres != null && <span>{libres} {libres === 1 ? 'puesto libre' : 'puestos libres'}</span>}
      </span>
      <span className={css.compra}>
        <span>
          {aBordo ? <><strong className={css.precio}>{ruta?.tarifaBs ? (ruta.tarifaLargaBs ? 'Desde ' : '') + bolivares(Math.min(ruta.tarifaBs, ruta.tarifaLargaBs ?? ruta.tarifaBs)) : 'Tarifa a bordo'}</strong><span>Tarjeta NFC o QR al subir</span></> : precios.length ? (
            <>
              <strong className={css.precio}>
                {new Set(precios).size > 1 && <small>Desde </small>}
                <Money usd={Math.min(...precios)} />
              </strong>
              <span>por pasajero</span>
            </>
          ) : <strong>Tarifa por confirmar</strong>}
        </span>
        {!aBordo && <span className={css.accion}>
          {catalogo ? 'Escoger puesto' : abierta ? 'Ocultar puestos' : 'Ver puestos'}
          <span aria-hidden="true">{catalogo ? '→' : abierta ? '−' : '+'}</span>
        </span>}
      </span>
    </Contenedor>
  );
}
