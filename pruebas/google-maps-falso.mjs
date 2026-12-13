// Expone las llamadas que hace la aplicación al SDK, sin acceso ni cargo a Google.
export async function simularGoogleMaps(pagina) {
  const solicitudes = [];
  await pagina.route('https://maps.googleapis.com/maps/api/js?*', r => {
    const url = new URL(r.request().url());
    solicitudes.push(url);
    return r.fulfill({ contentType: 'application/javascript', body: '(' + instalar.toString() + ')(' + JSON.stringify(url.searchParams.get('callback')) + ');' });
  });
  return solicitudes;
}

export async function marcarPuntoEnMapa(mapa, punto) {
  await mapa.evaluate((el, p) => { el.dataset.puntoPrueba = JSON.stringify(p); }, punto);
  await mapa.click();
}

function instalar(callback) {
  let instancias = 0;
  class Escuchable {
    escuchas = {};
    addListener(nombre, escuchar) {
      this.escuchas[nombre] = escuchar;
      return { remove: () => { delete this.escuchas[nombre]; } };
    }
  }
  class LatLngBounds {
    puntos = [];
    extend(p) { this.puntos.push({ lat: p.lat, lng: p.lng }); }
    getNorthEast() { return { equals: () => this.puntos.every(p => p.lat === this.puntos[0].lat && p.lng === this.puntos[0].lng) }; }
    getSouthWest() { return {}; }
    contains() { return false; }
  }
  class Map extends Escuchable {
    constructor(el, opciones) {
      super();
      this.el = el;
      this.zoom = opciones.zoom;
      el.dataset.instanciaMapa = String(++instancias);
      el.dataset.gestos = opciones.gestureHandling;
      el.dataset.zoom = String(opciones.zoomControl);
      this.setCenter(opciones.center);
      el.addEventListener('click', () => {
        if (!el.dataset.puntoPrueba) return;
        const [lat, lng] = JSON.parse(el.dataset.puntoPrueba);
        delete el.dataset.puntoPrueba;
        this.escuchas.click?.({ latLng: { lat: () => lat, lng: () => lng } });
      });
    }
    fitBounds(b) { this.el.dataset.encuadre = JSON.stringify(b.puntos); }
    getBounds() { return new LatLngBounds(); }
    setCenter(p) { this.el.dataset.centro = JSON.stringify({ lat: p.lat, lng: p.lng }); }
    panTo(p) { this.setCenter(p); }
    getZoom() { return this.zoom; }
    setZoom(n) { this.zoom = n; }
  }
  class Marcador extends Escuchable {
    constructor(o) {
      super();
      this.el = document.createElement('span');
      this.el.dataset.googleMarcador = '';
      this.el.dataset.lat = String(o.position.lat);
      this.el.dataset.lng = String(o.position.lng);
      this.el.textContent = o.label?.text ?? '';
      this.el.title = o.title;
      o.map.el.append(this.el);
    }
    setMap() { this.el.remove(); }
  }
  class Linea extends Escuchable {
    constructor(o) {
      super();
      this.el = document.createElement('div');
      this.el.dataset.googleLinea = JSON.stringify(o.path);
      o.map.el.append(this.el);
    }
    setMap() { this.el.remove(); }
  }
  window.google = { maps: {
    Map, Marker: Marcador, Polyline: Linea, Circle: Linea, LatLngBounds,
    ControlPosition: { TOP_LEFT: 1, TOP_RIGHT: 2, BOTTOM_RIGHT: 3 }, SymbolPath: { CIRCLE: 0 },
    event: { clearInstanceListeners() {} },
  } };
  window[callback]();
}
