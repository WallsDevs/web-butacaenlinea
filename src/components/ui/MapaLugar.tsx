import { MapaGoogle } from './MapaGoogle';
import { seleccionLugarEnMapa, type SeleccionLugarMapa } from './ubicacionLugar';
import s from './CatalogoEmbarque.module.css';

export function MapaLugar(seleccion: SeleccionLugarMapa) {
  return <MapaGoogle className={s.mapa} etiqueta="Mapa para marcar el lugar de embarque"
    centro={{ lat: 8.4, lng: -66 }} zoom={6} {...seleccionLugarEnMapa(seleccion)} />;
}
