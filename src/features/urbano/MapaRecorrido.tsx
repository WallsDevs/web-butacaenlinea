import { MapaGoogle, type Coordenadas, type EnfoqueGoogle, type MarcaGoogle, type PuntoGoogle } from '../../components/ui/MapaGoogle';
import { coordenadasGoogle } from '../../lib/google-maps';

export interface ParadaEnMapa extends PuntoGoogle { nombre: string }
export interface BusEnMapa extends PuntoGoogle {
  documentId: string;
  numero: string;
  apagado?: boolean;
  resaltado?: boolean;
}
export interface PagoEnMapa extends PuntoGoogle { pagos: number; nombre?: string | null }

export function MapaRecorrido({
  puntos, onChange, buses = [], paradas = [], miUbicacion, vistaPrevia = false, alto = 320, radio = 16, zoomEn = 'topleft',
  rutaFondo = [], enfocar, seguir, ajustarCada = '', pagos = [], centrarEnRecorrido = false,
}: {
  puntos: Coordenadas[];
  onChange?: (puntos: Coordenadas[]) => void;
  buses?: BusEnMapa[];
  paradas?: ParadaEnMapa[];
  miUbicacion?: (PuntoGoogle & { precision?: number }) | null;
  vistaPrevia?: boolean;
  alto?: number | string;
  radio?: number;
  zoomEn?: 'topleft' | 'topright';
  rutaFondo?: Coordenadas[];
  enfocar?: EnfoqueGoogle | null;
  seguir?: PuntoGoogle | null;
  ajustarCada?: string;
  pagos?: PagoEnMapa[];
  centrarEnRecorrido?: boolean;
}) {
  const traza = puntos.map(coordenadasGoogle);
  const planeada = rutaFondo.map(coordenadasGoogle);
  const marcas: MarcaGoogle[] = [
    ...paradas.map((p, i) => ({
      ...p, titulo: p.nombre, etiqueta: i === 0 ? 'A' : i === paradas.length - 1 ? 'B' : String(i + 1),
    })),
    ...buses.map(b => ({
      ...b, titulo: 'Unidad ' + b.numero + (b.apagado ? ' · última posición conocida' : ''), etiqueta: b.numero,
      color: b.apagado ? '#64748b' : '#2563eb', tamano: b.resaltado ? 17 : 13, prioridad: b.resaltado ? 100 : 30,
    })),
    ...pagos.map(p => ({
      ...p, titulo: [p.nombre, p.pagos + (p.pagos === 1 ? ' pasaje' : ' pasajes')].filter(Boolean).join(' · '),
      etiqueta: String(p.pagos), color: '#167453', prioridad: 50,
      tamano: Math.min(24, 11 + Math.log2(1 + p.pagos) * 2),
    })),
    ...(miUbicacion ? [{ ...miUbicacion, titulo: 'Estás aquí', color: '#2563eb', tamano: 8 }] : []),
  ];
  const recorrido = traza.length > 1 ? traza : planeada;
  const encuadre = centrarEnRecorrido && recorrido.length
    ? [...recorrido]
    : [...traza, ...planeada, ...paradas, ...pagos];
  if (!vistaPrevia) {
    const elegidas = buses.filter(b => b.resaltado);
    encuadre.push(...(elegidas.length ? elegidas : encuadre.length ? [] : buses));
  }
  const lineas = [{ puntos: planeada, color: '#85aaff', ancho: 7 }, { puntos: traza }];
  return <MapaGoogle etiqueta={vistaPrevia ? 'Mapa del recorrido y sus paradas' : 'Mapa del recorrido'}
    style={{ height: alto, borderRadius: radio }} marcas={marcas} lineas={lineas}
    encuadre={encuadre} claveEncuadre={ajustarCada}
    vistaPrevia={vistaPrevia} esquinaZoom={zoomEn} enfocar={enfocar} seguir={seguir}
    onToque={onChange && (p => onChange([...puntos, [p.lat, p.lng]]))}
    precision={miUbicacion?.precision && miUbicacion.precision > 20 ? { ...miUbicacion, radio: miUbicacion.precision } : null} />;
}
