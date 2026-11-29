import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright';
import { createServer } from 'vite';

test('portada y aviso de instalación en pantallas de distintos tamaños', async t => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'butaca-portada-'));
  const servidor = await createServer({
    root: fileURLToPath(new URL('../', import.meta.url)), cacheDir,
    server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error',
    define: { 'import.meta.env.VITE_API_URL': JSON.stringify('http://api.butaca.test') },
  });
  t.after(async () => { await servidor.close(); await rm(cacheDir, { recursive: true, force: true }); });
  await servidor.listen();
  const origen = 'http://127.0.0.1:' + servidor.httpServer.address().port;
  const navegador = await chromium.launch();
  t.after(() => navegador.close());

  async function paginaDePrueba(t, opciones) {
    const pagina = await navegador.newPage({ ...opciones, serviceWorkers: 'block', reducedMotion: 'reduce' });
    t.after(() => pagina.close());
    pagina.setDefaultTimeout(8000);
    await pagina.route('**/*', interceptada => {
      const url = new URL(interceptada.request().url());
      if (url.origin === origen) return interceptada.continue();
      if (url.hostname === 'api.butaca.test') return interceptada.fulfill({ json: { data: [] } });
      return interceptada.abort();
    });
    return pagina;
  }

  await t.test('en iPhone el modal se cierra sin mover el filtro y la búsqueda queda a mano', async t => {
    const viewport = { width: 393, height: 852 };
    const pagina = await paginaDePrueba(t, { ...devices['iPhone 16'], viewport });
    await pagina.goto(origen);
    const aviso = pagina.getByRole('dialog', { name: /Butaca/i });
    await aviso.waitFor();
    await aviso.getByText(/Agregar a inicio/i).waitFor();
    const filtro = pagina.locator('#buscar-pasajes');
    await filtro.waitFor();
    const antes = await filtro.boundingBox();
    assert(await aviso.evaluate(el => el.contains(document.activeElement)), 'el foco debe estar dentro del aviso');
    await aviso.getByRole('button', { name: 'Entendido' }).click();
    await aviso.waitFor({ state: 'hidden' });
    const despues = await filtro.boundingBox();
    assert(Math.abs(antes.y - despues.y) < 1, 'cerrar el aviso no debe mover el buscador');
    assert.equal(await pagina.locator('#boleto-de-muestra').isVisible(), false);
    for (const nombre of ['Urbano', 'Extraurbano', 'Nacional', 'Tours']) {
      const boton = filtro.getByRole('button', { name: nombre, exact: true });
      const caja = await boton.boundingBox();
      assert(caja && caja.x >= 0 && caja.x + caja.width <= viewport.width);
      assert(caja.y >= 0 && caja.y + caja.height < viewport.height / 2, 'el tipo de viaje debe estar en la primera mitad de la pantalla');
    }
    const destino = await filtro.getByLabel('Hasta', { exact: true }).boundingBox();
    assert(destino && destino.y + destino.height <= viewport.height, 'el destino debe verse sin desplazarse');
    const nacional = filtro.getByRole('button', { name: 'Nacional', exact: true });
    await nacional.click();
    assert.equal(await nacional.getAttribute('aria-pressed'), 'true');
    await pagina.reload();
    await filtro.waitFor();
    assert.equal(await aviso.isVisible(), false, 'el cierre debe recordarse durante la visita');
  });

  await t.test('entrar a Plataforma en una ventana estrecha lleva directamente al ingreso', async t => {
    const pagina = await paginaDePrueba(t, { viewport: { width: 620, height: 820 } });
    await pagina.goto(origen + '/plataforma');
    await pagina.getByRole('heading', { name: 'Plataforma', exact: true }).waitFor();
    assert.equal(await pagina.getByRole('dialog').count(), 0);
    const usuario = pagina.getByRole('textbox', { name: 'Usuario' });
    await usuario.fill('prueba');
    assert.equal(await usuario.inputValue(), 'prueba');
  });

  await t.test('Agregar abre el diálogo nativo cuando el navegador lo ofrece', async t => {
    const pagina = await paginaDePrueba(t, { viewport: { width: 393, height: 659 } });
    await pagina.goto(origen);
    const aviso = pagina.getByRole('dialog', { name: /Butaca/i });
    await aviso.waitFor();
    await pagina.evaluate(() => {
      const evento = new Event('beforeinstallprompt', { cancelable: true });
      evento.prompt = async () => { window.llamadasInstalar++; };
      evento.userChoice = Promise.resolve({ outcome: 'accepted' });
      window.llamadasInstalar = 0;
      window.dispatchEvent(evento);
    });
    await aviso.getByRole('button', { name: 'Agregar', exact: true }).click();
    await aviso.waitFor({ state: 'hidden' });
    assert.equal(await pagina.evaluate(() => window.llamadasInstalar), 1);
    await pagina.getByRole('button', { name: 'Tours', exact: true }).click();
  });

  await t.test('la portada de escritorio conserva el boleto de muestra', async t => {
    const pagina = await paginaDePrueba(t, { viewport: { width: 1440, height: 900 } });
    await pagina.goto(origen);
    await pagina.getByRole('complementary', { name: 'Ejemplo de boleto' }).waitFor();
    await pagina.getByRole('group', { name: 'Tipo de viaje' }).waitFor();
    assert.equal(await pagina.getByRole('dialog').count(), 0);
  });
});
