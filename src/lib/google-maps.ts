export const coordenadasGoogle = ([lat, lng]: [number, number]) => ({ lat, lng });

const clave = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim();
let carga: Promise<typeof google.maps> | undefined;

declare global {
  interface Window {
    butacaGoogleMapsListo?: () => void;
    gm_authFailure?: () => void;
  }
}

/** Compartido por todos los mapas de la página. Solo se pide al montar un mapa. */
export function cargarGoogleMaps() {
  if (window.google?.maps?.Map) return Promise.resolve(window.google.maps);
  if (!clave) return Promise.reject(new Error('Google Maps requiere configuración.'));
  if (carga) return carga;
  carga = new Promise<typeof google.maps>((resolve, reject) => {
    const script = document.createElement('script');
    const params = new URLSearchParams({ key: clave, loading: 'async', v: 'quarterly', callback: 'butacaGoogleMapsListo' });
    const terminar = () => {
      clearTimeout(espera);
      delete window.butacaGoogleMapsListo;
    };
    const fallo = () => {
      terminar();
      script.remove();
      carga = undefined;
      reject(new Error('Google Maps no está disponible.'));
    };
    const espera = setTimeout(fallo, 15_000);
    window.butacaGoogleMapsListo = () => {
      if (!window.google?.maps?.Map) { fallo(); return; }
      terminar();
      resolve(window.google.maps);
    };
    window.gm_authFailure = () => window.dispatchEvent(new Event('butaca-google-maps-sin-acceso'));
    script.src = 'https://maps.googleapis.com/maps/api/js?' + params;
    script.async = true;
    script.onerror = fallo;
    document.head.appendChild(script);
  });
  return carga;
}
