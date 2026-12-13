import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const ruta = {
  nombre: 'Circuito de prueba', linea: 'Línea de prueba', tarifaBs: 18,
  letreros: ['Hospital Central Universitario', 'Centro de San Cristóbal', 'Avenida Principal'],
  recorrido: [[7.775, -72.260], [7.785, -72.240], [7.779, -72.219], [7.775, -72.208]],
  paradas: [
    { orden: 1, nombre: 'Universidad', lat: 7.775, lng: -72.260 },
    { orden: 2, nombre: 'Mercado', lat: 7.779, lng: -72.219 },
    { orden: 3, nombre: 'Terminal', lat: 7.776, lng: -72.198 },
  ],
  unidades: [{ documentId: 'unidad', numero: '12', lat: 8.62, lng: -71.15, hora: new Date().toISOString() }],
};
const jwt = 'e30.' + Buffer.from(JSON.stringify({ exp: 4102444800 })).toString('base64url') + '.firma';

/** Posiciones relativas al marco: desplazar la página nunca altera estas medidas. */
async function medir(mapa) {
  return mapa.evaluate(el => {
    const marco = el.getBoundingClientRect();
    const paradas = [...el.querySelectorAll('.leaflet-marker-icon')].filter(n => ['A', '2', 'B'].includes(n.textContent.trim()));
    const lineas = [...el.querySelectorAll('svg path[fill="none"]')].filter(p => p.getTotalLength() > 1);
    const cajas = [...paradas, ...lineas].map(n => n.getBoundingClientRect());
    return {
      cantidad: paradas.length,
      ancho: marco.width, alto: marco.height,
      izquierda: Math.min(...cajas.map(c => c.left)) - marco.left,
      derecha: marco.right - Math.max(...cajas.map(c => c.right)),
      arriba: Math.min(...cajas.map(c => c.top)) - marco.top,
      abajo: marco.bottom - Math.max(...cajas.map(c => c.bottom)),
    };
  });
}

test('la ficha urbana adapta sus letreros y paradas manteniendo el mapa fijo y centrado', async t => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'butaca-mapa-'));
  const api = 'http://api.butaca.test';
  const servidor = await createServer({
    root: fileURLToPath(new URL('../', import.meta.url)), cacheDir, logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false }, define: { 'import.meta.env.VITE_API_URL': JSON.stringify(api) },
  });
  t.after(async () => { await servidor.close(); await rm(cacheDir, { recursive: true, force: true }); });
  await servidor.listen();
  const origen = 'http://127.0.0.1:' + servidor.httpServer.address().port;
  const navegador = await chromium.launch();
  t.after(() => navegador.close());
  const pagina = await navegador.newPage({
    viewport: { width: 1280, height: 660 }, serviceWorkers: 'block', reducedMotion: 'reduce',
    permissions: ['geolocation'], geolocation: { latitude: 10.5, longitude: -66.9 },
  });
  const sinDatos = { ...ruta, nombre: 'Ruta sin trazado', recorrido: [], paradas: [], letreros: [], unidades: [] };
  const rutas = { '/api/urbano/rutas/circuito/mapa': ruta, '/api/urbano/rutas/vacia/mapa': sinDatos };
  const consultasCercanas = [], consultasMapa = [];
  await pagina.route('**/*', peticion => {
    const url = new URL(peticion.request().url());
    if (url.origin === origen) return peticion.continue();
    if (url.origin === api) {
      if (url.pathname === '/api/urbano/busetas-cercanas') {
        assert.equal(peticion.request().method(), 'POST');
        assert.equal(peticion.request().headers().authorization, 'Bearer ' + jwt);
        const consulta = peticion.request().postDataJSON();
        consultasCercanas.push(consulta);
        const data = consulta.rutaId === 'circuito' ? [
          { numero: '07', ruta: ruta.nombre, rutaId: 'circuito', distanciaMaximaMetros: 500 },
          { numero: '09', ruta: ruta.nombre, rutaId: 'circuito', distanciaMaximaMetros: 2000, parada: consulta.paradaOrden === 2 ? 'Mercado' : 'Universidad' },
          { numero: '13', ruta: ruta.nombre, rutaId: 'circuito', distanciaMaximaMetros: 1000 },
        ] : [];
        return peticion.fulfill({ json: { data } });
      }
      if (url.pathname in rutas) {
        consultasMapa.push(url.pathname);
        assert.equal(peticion.request().headers().authorization, 'Bearer ' + jwt);
      }
      const data = rutas[url.pathname] ?? [];
      return peticion.fulfill({ json: { data } });
    }
    return peticion.abort();
  });

  await pagina.goto(origen + '/busetas');
  await pagina.waitForURL(origen + '/#buscar-pasajes');
  assert.equal(await pagina.getByRole('link', { name: 'Busetas', exact: true }).count(), 0);
  await pagina.goto(origen + '/mapa/circuito');
  await pagina.waitForURL(origen + '/ingresar?next=%2Fmapa%2Fcircuito');
  assert.equal(await pagina.getByRole('region', { name: 'Busetas cerca de ti' }).count(), 0);
  assert.deepEqual(consultasMapa, []);
  assert.deepEqual(consultasCercanas, []);
  await pagina.evaluate(token => {
    const usuario = { id: 1, username: 'pasajero', role: { type: 'cliente' } };
    localStorage.setItem('bel-auth', JSON.stringify({ state: { jwt: token, usuario }, version: 0 }));
  }, jwt);
  await pagina.goto(origen + '/busetas');
  await pagina.waitForURL(origen + '/cuenta?tipo=urbano');
  assert.equal(await pagina.getByRole('link', { name: 'Busetas', exact: true }).count(), 0);
  await pagina.goto(origen + '/mapa/circuito');
  await pagina.getByRole('heading', { name: ruta.nombre }).waitFor();
  assert.deepEqual(consultasMapa, ['/api/urbano/rutas/circuito/mapa']);
  const mapa = pagina.locator('.leaflet-container');
  assert.equal(await mapa.count(), 0, 'el mapa no se carga al abrir la ficha');
  assert.equal(consultasCercanas.length, 0, 'la ubicación se consulta por decisión del pasajero');
  const cercanas = pagina.getByRole('region', { name: 'Busetas cerca de ti' });
  await cercanas.getByRole('button', { name: 'Usar mi ubicación' }).click();
  await cercanas.getByText('Unidad 07', { exact: true }).waitFor();
  await cercanas.getByText('Entre 250 y 500 m', { exact: true }).waitFor();
  await cercanas.getByRole('heading', { name: 'A 500 m o menos' }).waitFor();
  await cercanas.getByRole('heading', { name: 'En camino a Universidad' }).waitFor();
  await cercanas.getByText('Hasta 2 km', { exact: true }).waitFor();
  assert.deepEqual(consultasCercanas[0], { lat: 10.5, lng: -66.9, rutaId: 'circuito' });
  assert.equal(await cercanas.getByText('Unidad 13', { exact: true }).count(), 0);
  await cercanas.getByRole('combobox', { name: 'Tu parada' }).selectOption('2');
  await cercanas.getByRole('heading', { name: 'En camino a Mercado' }).waitFor();
  assert.equal(consultasCercanas.at(-1).paradaOrden, 2);
  assert.equal(await pagina.getByText('Unidad 12', { exact: true }).count(), 0);
  assert.equal(await mapa.count(), 0, 'ver las busetas cercanas tampoco carga el mapa');
  await pagina.getByRole('button', { name: 'Ver mapa' }).click();
  async function comprobarEncuadre() {
    await t.waitFor(async () => {
      const m = await medir(mapa);
      assert.equal(m.cantidad, 3);
      assert(Math.min(m.izquierda, m.derecha, m.arriba, m.abajo) >= 0, 'el marco debe incluir todas las paradas y el trazado');
      assert(Math.abs(m.izquierda - m.derecha) < 36 && Math.abs(m.arriba - m.abajo) < 36, 'el recorrido debe estar centrado');
      assert(m.ancho - m.izquierda - m.derecha > m.ancho * 0.5, 'las ubicaciones distantes no deben alejar la cámara');
    });
  }
  await comprobarEncuadre();
  assert.equal(await mapa.locator('.leaflet-marker-icon').count(), ruta.paradas.length);
  const parada = pagina.getByRole('region', { name: 'Paradas', exact: true }).getByText('Mercado', { exact: true });
  const mapaEscritorio = await mapa.boundingBox();
  const paradaEscritorio = await parada.boundingBox();
  assert(paradaEscritorio.x >= mapaEscritorio.x + mapaEscritorio.width ||
    paradaEscritorio.x + paradaEscritorio.width <= mapaEscritorio.x, 'en escritorio las paradas deben estar al lado del mapa');
  assert(paradaEscritorio.y >= mapaEscritorio.y && paradaEscritorio.y < mapaEscritorio.y + mapaEscritorio.height);
  assert.equal(await mapa.locator('.leaflet-control-zoom').count(), 0);
  assert.equal(await pagina.getByTitle('Centrar en mi ubicación').count(), 0);
  assert.equal(await mapa.locator('.leaflet-marker-icon[tabindex="0"]').count(), 0);

  await pagina.setViewportSize({ width: 320, height: 600 });
  const volver = pagina.getByRole('button', { name: 'Volver', exact: true });
  assert.equal(await volver.count(), 1);
  assert.equal(await pagina.getByRole('link', { name: 'Otras busetas' }).count(), 0);
  await comprobarEncuadre();
  const mapaMovil = await mapa.boundingBox();
  assert((await parada.boundingBox()).y >= mapaMovil.y + mapaMovil.height, 'en móvil las paradas deben quedar debajo del mapa');
  assert(await pagina.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'sin desplazamiento horizontal');
  const etiquetas = pagina.getByRole('list', { name: 'Letreros de la buseta' });
  assert.deepEqual(await etiquetas.getByRole('listitem').allTextContents(), ruta.letreros);
  for (const texto of ruta.letreros) {
    const etiqueta = etiquetas.getByText(texto, { exact: true });
    assert(await etiqueta.evaluate(el => {
      const rango = document.createRange();
      rango.selectNodeContents(el);
      return [...rango.getClientRects()].every(r => r.left >= 0 && r.right <= window.innerWidth);
    }), 'el letrero debe leerse completo en móvil: ' + texto);
  }
  await mapa.scrollIntoViewIfNeeded();
  const antes = await medir(mapa);
  const caja = await mapa.boundingBox();
  const x = caja.x + caja.width / 2, y = caja.y + caja.height / 2;
  await pagina.mouse.move(x, y);
  await pagina.mouse.down();
  await pagina.mouse.move(x + 55, y + 35, { steps: 8 });
  await pagina.mouse.up();
  await pagina.mouse.dblclick(x, y);
  const desplazamientoInicial = await pagina.evaluate(() => window.scrollY);
  await pagina.mouse.wheel(0, 180);
  await pagina.waitForFunction(inicial => window.scrollY > inicial, desplazamientoInicial);
  await pagina.waitForFunction(() => !document.querySelector('.leaflet-zoom-anim'));
  const despues = await medir(mapa);
  for (const lado of ['izquierda', 'derecha', 'arriba', 'abajo']) {
    assert(Math.abs(despues[lado] - antes[lado]) < 1, 'los gestos no deben mover ni ampliar el mapa');
  }
  await pagina.goto(origen + '/mapa/vacia');
  await pagina.getByRole('heading', { name: sinDatos.nombre }).waitFor();
  assert.equal(await mapa.count(), 0);
  assert.equal(await etiquetas.count(), 0);
  await pagina.getByText(/aún no ha publicado las paradas/i).waitFor();
  await cercanas.getByRole('button', { name: 'Usar mi ubicación' }).click();
  await cercanas.getByText('No hay busetas cerca en este momento.').waitFor();
  await volver.click();
  await pagina.waitForURL(origen + '/cuenta?tipo=urbano');
});
