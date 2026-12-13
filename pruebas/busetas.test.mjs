import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const api = 'http://api.butaca.test';
const activa = {
  documentId: 'circuito-universidad', nombre: 'Circuito universitario', linea: 'Transportes de prueba',
  origen: 'Santa Ana', destino: 'Universidad', letreros: ['Hospital Central Universitario', 'La Ermita'],
  tarifaBs: 25, paradas: 5, busetasEnCamino: 2, kmALaParadaMasCercana: null,
};
const detenida = { ...activa, documentId: 'ruta-inactiva', nombre: 'Circuito del parque', busetasEnCamino: 0 };
const sinServicio = /(?:ninguna buseta|(?:no hay|sin) busetas? (?:en vivo|en servicio|activas?|en camino))/i;

test('directorio de busetas en la cuenta del pasajero', async t => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'butaca-lista-busetas-'));
  const servidor = await createServer({
    root: fileURLToPath(new URL('../', import.meta.url)), cacheDir, logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false }, define: { 'import.meta.env.VITE_API_URL': JSON.stringify(api) },
  });
  t.after(async () => { await servidor.close(); await rm(cacheDir, { recursive: true, force: true }); });
  await servidor.listen();
  const origen = 'http://127.0.0.1:' + servidor.httpServer.address().port;
  const navegador = await chromium.launch();
  t.after(() => navegador.close());

  async function abrir(sub, listar) {
    const pagina = await navegador.newPage({
      viewport: { width: 1440, height: 900 }, serviceWorkers: 'block',
      permissions: ['geolocation'], geolocation: { latitude: 7.77, longitude: -72.23 },
    });
    sub.after(() => pagina.close());
    pagina.setDefaultTimeout(8000);
    await pagina.addInitScript(() => {
      const jwt = 'prueba.' + btoa('{"exp":4102444800}') + '.prueba';
      const usuario = { id: 43, username: 'pasajero', nombreCorto: 'Pasajero', role: { type: 'cliente' } };
      localStorage.setItem('bel-auth', JSON.stringify({ state: { jwt, usuario }, version: 0 }));
      sessionStorage.setItem('bel-aviso-instalar-cerrado', '1');
    });
    await pagina.route('**/*', peticion => {
      const url = new URL(peticion.request().url());
      if (url.origin === origen) return peticion.continue();
      if (url.origin !== api) return peticion.abort();
      if (url.pathname === '/api/urbano/rutas') return listar(peticion, url.searchParams);
      if (url.pathname === '/api/urbano/busetas-cercanas') {
        assert.deepEqual(peticion.request().postDataJSON(), { lat: 7.77, lng: -72.23 });
        return peticion.fulfill({ json: { data: [{ numero: '15', ruta: activa.nombre, rutaId: activa.documentId, distanciaMaximaMetros: 250 }] } });
      }
      if (url.pathname === '/api/urbano/rutas/' + activa.documentId + '/mapa') {
        return peticion.fulfill({ json: { data: { ...activa, paradas: [], recorrido: [], unidades: [] } } });
      }
      return peticion.fulfill({ json: { data: [] } });
    });
    await pagina.goto(origen + '/busetas');
    return pagina;
  }

  await t.test('con rutas publicadas y ningún vehículo activo muestra un solo aviso de servicio', async sub => {
    const pagina = await abrir(sub, r => r.fulfill({ json: { data: [detenida] } }));
    const avisos = pagina.getByText(sinServicio).filter({ visible: true });
    await avisos.first().waitFor();
    assert.equal(await avisos.count(), 1);
    await pagina.locator('a[href="/mapa/' + detenida.documentId + '"]').first().waitFor();
  });

  await t.test('el escritorio usa el espacio junto al menú y el teléfono permite elegir la ruta sin desplazamiento lateral', async sub => {
    const pagina = await abrir(sub, (r, params) => {
      const buscar = (params.get('buscar') ?? '').toLowerCase();
      const data = [activa, detenida].filter(ruta => ruta.nombre.toLowerCase().includes(buscar));
      return r.fulfill({ json: { data } });
    });
    const busqueda = pagina.getByRole('searchbox');
    const enlaceDeRuta = pagina.getByRole('link', { name: activa.nombre, exact: true });
    const fila = pagina.getByRole('table').getByRole('row').filter({ has: enlaceDeRuta });
    const enlace = fila.getByRole('link', { name: activa.nombre, exact: true });
    const linea = fila.getByText(activa.linea, { exact: true });
    await enlace.waitFor();
    const tabla = await pagina.getByRole('table').boundingBox();
    const menu = await pagina.getByRole('complementary', { name: 'Menú principal' }).boundingBox();
    assert(tabla.width > (pagina.viewportSize().width - menu.width) * .72, 'el listado debe aprovechar el ancho disponible en laptop');
    const nombreEscritorio = await enlace.boundingBox();
    assert((await linea.boundingBox()).x >= nombreEscritorio.x + nombreEscritorio.width, 'en laptop la línea debe ir en su propia columna');
    await busqueda.fill('Nombre inexistente');
    await enlace.waitFor({ state: 'hidden' });
    await pagina.getByText(/no encontramos rutas|sin coincidencias|ninguna ruta coincide/i).first().waitFor();
    await pagina.getByRole('button', { name: /limpiar|borrar búsqueda|quitar filtro/i }).last().click();
    assert.equal(await busqueda.inputValue(), '');
    await enlace.waitFor();
    await pagina.setViewportSize({ width: 360, height: 800 });
    const caja = await enlace.boundingBox();
    assert((await linea.boundingBox()).y >= caja.y + caja.height, 'en el teléfono la línea debe aparecer debajo de la ruta');
    assert(caja.x >= 0 && caja.x + caja.width <= 361);
    assert(await pagina.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    const cercanas = pagina.getByRole('region', { name: 'Busetas cerca de ti' });
    await cercanas.getByRole('button', { name: 'Usar mi ubicación' }).click();
    await cercanas.getByText('Unidad 15').waitFor();
    await cercanas.getByText('Hasta 250 m').waitFor();
    assert.equal(await pagina.locator('.leaflet-container').count(), 0);
    await cercanas.getByRole('link', { name: activa.nombre }).click();
    await pagina.waitForURL('**/mapa/' + activa.documentId);
    await pagina.getByRole('heading', { name: activa.nombre }).waitFor();
  });

  await t.test('si la consulta falla ofrece reintentar y recupera el listado', async sub => {
    let fallar = true;
    const pagina = await abrir(sub, r => fallar
      ? r.fulfill({ status: 503, json: { error: { message: 'servicio_temporalmente_no_disponible' } } })
      : r.fulfill({ json: { data: [activa] } }));
    const reintentar = pagina.getByRole('button', { name: /reintent|volver a intentar/i });
    await reintentar.waitFor();
    assert.equal(await pagina.getByText(sinServicio).filter({ visible: true }).count(), 0);
    fallar = false;
    await reintentar.click();
    await pagina.getByText(activa.nombre, { exact: true }).first().waitFor();
  });
});
