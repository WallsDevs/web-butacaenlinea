import { MapaGoogle, type Coordenadas } from './MapaGoogle';
import { coordenadasGoogle } from '../../lib/google-maps';
import s from './CatalogoEmbarque.module.css';

export type { Coordenadas } from './MapaGoogle';
export default function MapaLugar({ centro, punto, cambiar }: {
  centro: Coordenadas | null; punto: Coordenadas | null; cambiar: (punto: Coordenadas) => void;
}) {
  const puntoMapa = punto ? coordenadasGoogle(punto) : null;
  const foco = centro ? { ...coordenadasGoogle(centro), clave: centro.join(','), zoom: 14 } : null;
  return <MapaGoogle className={s.mapa} etiqueta="Mapa para marcar el lugar de embarque"
    centro={{ lat: 8.4, lng: -66 }} zoom={6} enfocar={foco} encuadre={puntoMapa ? [puntoMapa] : []}
    marcas={puntoMapa ? [{ ...puntoMapa, titulo: 'Lugar de embarque', color: '#2563eb' }] : []}
    onToque={p => cambiar([p.lat, p.lng])} />;
}
