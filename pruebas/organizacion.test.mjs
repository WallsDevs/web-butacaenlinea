import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { simularGoogleMaps } from './google-maps-falso.mjs';

test('los paneles cargan la información del rol y la biblioteca prepara el editor habitual', async t => {
  const api = 'http://organizacion.butaca.test';
  const cacheDir = await mkdtemp(join(tmpdir(), 'butaca-org-web-'));
  const vite = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), cacheDir, logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false }, define: {
      'import.meta.env.VITE_API_URL': JSON.stringify(api),
      'import.meta.env.VITE_GOOGLE_MAPS_API_KEY': JSON.stringify('clave-de-prueba'),
    } });
  t.after(async () => { await vite.close(); await rm(cacheDir, { recursive: true, force: true }); });
  await vite.listen();
  const origen = 'http://127.0.0.1:' + vite.httpServer.address().port;
  const browser = await chromium.launch();
  t.after(() => browser.close());

  async function pagina(t, rol, responder) {
    const p = await browser.newPage({ viewport: { width: 390, height: 840 }, serviceWorkers: 'block' });
    t.after(() => p.close());
    p.setDefaultTimeout(8000);
    await p.addInitScript(rol => {
      const usuario = { id: 41, username: rol, role: { type: rol },
        ...(rol === 'empresa' && { linea: { slug: 'ejemplo', nombre: 'Línea Ejemplo' } }),
        ...(rol === 'central' && { central: { documentId: 'central-1', nombre: 'Central de Ejemplo' } }) };
      localStorage.setItem('bel-auth', JSON.stringify({ version: 0, state: { usuario, jwt: 'prueba.' + btoa('{"exp":4102444800}') + '.prueba' } }));
    }, rol);
    await p.route('**/*', r => {
      const u = new URL(r.request().url());
      if (u.origin === origen) return r.continue();
      if (u.origin !== api) return r.abort();
      return r.fulfill({ json: { data: responder(u.pathname, r.request()) ?? [] } });
    });
    return p;
  }

  await t.test('una línea importa un recorrido y fija su tarifa antes de guardar', async t => {
    const lugares = [
      { id: 12, bibliotecaId: 71, nombre: 'Parada Biblioteca Norte', ciudad: 'San Cristóbal', tipo: 'parada', activo: true, lat: 7.76, lng: -72.24, rampas: [] },
      { id: 13, bibliotecaId: 72, nombre: 'Parada Biblioteca Sur', ciudad: 'San Cristóbal', tipo: 'parada', activo: true, lat: 7.77, lng: -72.25, rampas: [] },
    ];
    const plantilla = { documentId: 'urbana-1', tipo: 'urbano', nombre: 'Corredor compartido', activa: true, lugares, circuito: false };
    let rutaGuardada;
    const p = await pagina(t, 'empresa', (ruta, req) => {
      if (ruta === '/api/contratos/mio') return { modulos: ['urbano'], vencido: false };
      if (ruta === '/api/biblioteca/rutas') return [plantilla];
      if (ruta === '/api/biblioteca/rutas/urbana-1/preparar') return plantilla;
      if (ruta === '/api/empresa/lugares') return lugares;
      if (ruta === '/api/rutas-urbanas' && req.method() === 'POST') {
        rutaGuardada = req.postDataJSON().data;
        return { documentId: 'recorrido-linea' };
      }
    });
    await simularGoogleMaps(p);
    await p.goto(origen + '/empresa/rutas');
    await p.getByRole('button', { name: 'Usar ruta de la biblioteca' }).click();
    await p.getByRole('dialog', { name: 'Elegir ruta de la biblioteca' }).getByRole('button', { name: 'Usar ruta', exact: true }).click();
    const editor = p.getByRole('dialog', { name: 'Nueva ruta urbana' });
    assert.equal(await editor.getByLabel('Nombre de la ruta').inputValue(), plantilla.nombre);
    assert.equal(await editor.getByRole('button', { name: 'Guardar ruta', exact: true }).isDisabled(), true);
    await editor.getByLabel('Tarifa única (Bs)').fill('200');
    await editor.getByRole('button', { name: 'Guardar ruta', exact: true }).click();
    await editor.waitFor({ state: 'hidden' });
    assert.equal(rutaGuardada.tarifaBs, 200);
    assert.deepEqual(rutaGuardada.paradas.map(p => p.lugarId), [12, 13]);
  });

  await t.test('el superadmin crea y bloquea un editor desde la línea seleccionada', async t => {
    const linea = { documentId: 'linea-gps', nombre: 'Línea de levantamiento', slug: 'linea-gps', activa: true, usuarios: 1,
      creadaEn: '2026-12-13T12:00:00.000Z' };
    const url = '/api/admin/empresas/linea-gps/editores-rutas';
    let editor;
    let datosAlta;
    const p = await pagina(t, 'superadmin', (ruta, req) => {
      if (ruta === '/api/admin/empresas') return [linea];
      if (ruta === url && req.method() === 'POST') {
        datosAlta = req.postDataJSON();
        editor = { id: 40, username: datosAlta.username, nombreCorto: datosAlta.nombreCorto, bloqueado: false };
        return { id: editor.id };
      }
      if (ruta === url) return editor ? [editor] : [];
      if (ruta === url + '/40/acceso') {
        editor.bloqueado = req.postDataJSON().bloqueado;
        return editor;
      }
    });
    await p.goto(origen + '/admin/empresas');
    await p.getByRole('button', { name: 'Editores de rutas' }).click();
    const dialogo = p.getByRole('dialog', { name: 'Editores de rutas' });
    await dialogo.getByText(linea.nombre).waitFor();
    await dialogo.getByLabel('Nombre', { exact: true }).fill('María');
    await dialogo.getByLabel('Usuario', { exact: true }).fill('maria.gps');
    const clave = dialogo.getByLabel('Clave de seis dígitos');
    await clave.fill('123');
    assert.ok(await dialogo.getByRole('button', { name: 'Crear editor' }).isDisabled());
    await clave.fill('123456');
    await dialogo.getByRole('button', { name: 'Crear editor' }).click();
    await dialogo.getByText('maria.gps').waitFor();
    assert.deepEqual(datosAlta, { nombreCorto: 'María', username: 'maria.gps', password: '123456' });
    await dialogo.getByRole('button', { name: 'Bloquear', exact: true }).click();
    await dialogo.getByRole('button', { name: 'Reactivar', exact: true }).waitFor();
  });

  await t.test('el propietario consulta su unidad y entra a su cuenta de dispersión', async t => {
    const p = await pagina(t, 'propietario', ruta => {
      if (ruta === '/api/propietario/unidades') return [{ documentId: 'bus-9', numero: '09', linea: 'Línea Ejemplo', placa: 'ABC09' }];
      if (ruta === '/api/propietario/unidades/bus-9/turnos') return [];
      if (ruta === '/api/wallet') return { saldoBs: 57, saldoPendienteDispersionBs: 57, movimientos: [] };
      if (ruta === '/api/unidades/bus-9/regla-reparto') return { politica: null, editable: false };
      if (ruta === '/api/dispersion') return { cuenta: null, envios: [], bancoHabilitado: false, saldoPendienteBs: 57 };
    });
    await p.goto(origen + '/propietario');
    await p.getByRole('heading', { name: 'Unidad 09' }).waitFor();
    await p.getByRole('link', { name: 'Cuenta de dispersión' }).click();
    await p.getByRole('heading', { name: 'Cuenta de dispersión' }).waitFor();
    await p.getByRole('button', { name: 'Registrar cuenta' }).click();
    await p.getByRole('dialog', { name: 'Registrar cuenta bancaria' }).getByLabel('Número de cuenta').waitFor();
  });
});
