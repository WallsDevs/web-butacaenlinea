/**
 * Soporte offline del chófer: manifiesto y clave pública precargados en
 * IndexedDB, validación en frío, y cola (outbox) de validaciones que se
 * sincroniza con reintentos al recuperar señal. Los POST son idempotentes
 * (el servidor deduplica por idempotencyKey): reenviar es inocuo.
 */
import { openDB, type IDBPDatabase } from 'idb';
import { getClavePublica, sincronizarValidaciones } from '../../lib/api/endpoints';
import { importarClavePublica, verificarJwsLocal } from '../../lib/qrLocal';
import type { Manifiesto, RespuestaValidacion } from '../../lib/api/types';
import { useAuth } from '../../stores/auth';

export interface FilaManifiestoLocal {
  salidaId: string;
  qrId: string;
  folio: string;
  asientoId: string;
  piso: number;
  pasajeroNombre: string;
  pasajeroDocumento?: string;
  estado: 'abordado' | 'pendiente' | 'no_show' | 'descendido';
  pagoVerificado?: boolean;
  operacionLocal?: string;
  equipajePiezas: number;
  equipajeNota?: string;
  origenLocal?: boolean; // marcado abordado sin señal, pendiente de sincronizar
}

interface EntradaOutbox {
  idempotencyKey: string;
  usuarioId?: number;
  turnoId?: string;
  qr?: string;
  qrId?: string;
  salidaId: string;
  escaneadoEn: string;
  dispositivoId: string;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function db() {
  if (!dbPromise) {
    dbPromise = openDB('bel-chofer', 1, {
      upgrade(d) {
        d.createObjectStore('viajes', { keyPath: 'salidaId' });
        const m = d.createObjectStore('manifiesto', { keyPath: ['salidaId', 'qrId'] });
        m.createIndex('porSalida', 'salidaId');
        d.createObjectStore('outbox', { keyPath: 'idempotencyKey' });
        d.createObjectStore('config');
      },
    });
  }
  return dbPromise;
}

export const DISPOSITIVO_ID = (() => {
  const clave = 'bel-dispositivo';
  let id = localStorage.getItem(clave);
  if (!id) {
    id = `tab-${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(clave, id);
  }
  return id;
})();

/** Precarga (con red): manifiesto completo + clave pública de validación. */
export async function precargarViaje(salidaId: string, manifiesto: Manifiesto, usuarioId: number): Promise<void> {
  const d = await db();
  const tx = d.transaction(['viajes', 'manifiesto'], 'readwrite');
  await tx.objectStore('viajes').put({
    salidaId,
    usuarioId,
    salida: manifiesto.salida,
    fetchedAt: new Date().toISOString(),
  });
  const confirmados = new Set(manifiesto.pasajeros.map(p => p.qrId));
  const almacen = tx.objectStore('manifiesto');
  for (const fila of await almacen.index('porSalida').getAll(salidaId)) {
    if (!confirmados.has(fila.qrId)) await almacen.delete([salidaId, fila.qrId]);
  }
  for (const p of manifiesto.pasajeros) {
    // No pisar marcas locales aún no sincronizadas
    const previa = (await tx.objectStore('manifiesto').get([salidaId, p.qrId])) as
      | FilaManifiestoLocal
      | undefined;
    if (previa?.origenLocal && p.pagoVerificado && p.estado === 'pendiente') continue;
    await tx.objectStore('manifiesto').put({ salidaId, ...p, origenLocal: false });
  }
  await tx.done;

  try {
    const clave = await getClavePublica();
    await (await db()).put('config', clave.pem, 'clavePem');
  } catch {
    /* sin red: se usa la clave ya guardada */
  }
}

export async function manifiestoLocal(salidaId: string): Promise<FilaManifiestoLocal[]> {
  const d = await db();
  const viaje = await d.get('viajes', salidaId);
  if (!viaje?.usuarioId || viaje.usuarioId !== useAuth.getState().usuario?.id) return [];
  const filas = (await d.getAllFromIndex('manifiesto', 'porSalida', salidaId)) as FilaManifiestoLocal[];
  return filas.sort((a, b) => a.asientoId.localeCompare(b.asientoId));
}

/** Validación sin red: firma (WebCrypto) → manifiesto local → outbox. */
export async function validarLocal(params: {
  qr?: string;
  qrId?: string;
  salidaId: string;
}): Promise<RespuestaValidacion> {
  const d = await db();
  let qrId = params.qrId ?? null;

  if (params.qr) {
    const pem = (await d.get('config', 'clavePem')) as string | undefined;
    if (pem) {
      const clave = await importarClavePublica(pem);
      const v = await verificarJwsLocal(params.qr, clave);
      if (!v.ok) {
        return {
          resultado: v.error === 'vencido' ? 'vencido' : 'no_encontrado',
          repetida: false,
          boleto: null,
        };
      }
      if (v.claims.s !== params.salidaId) {
        return { resultado: 'salida_incorrecta', repetida: false, boleto: null };
      }
      qrId = v.claims.jti;
    } else {
      // Sin clave precargada: no se puede verificar en frío
      return { resultado: 'no_encontrado', repetida: false, boleto: null };
    }
  }
  if (!qrId) return { resultado: 'no_encontrado', repetida: false, boleto: null };

  const tx = d.transaction(['viajes', 'manifiesto', 'outbox'], 'readwrite');
  const viaje = await tx.objectStore('viajes').get(params.salidaId);
  const usuarioId = useAuth.getState().usuario?.id;
  if (!usuarioId || viaje?.usuarioId !== usuarioId || !viaje.salida.turnoId) return { resultado: 'turno_incorrecto', repetida: false, boleto: null };
  const fila = (await tx.objectStore('manifiesto').get([params.salidaId, qrId])) as FilaManifiestoLocal | undefined;
  if (!fila) return { resultado: 'no_encontrado', repetida: false, boleto: null };
  if (!fila.pagoVerificado) return { resultado: 'pago_pendiente', repetida: false, boleto: filaABoleto(fila) };
  if (fila.estado === 'abordado' || fila.estado === 'descendido') {
    return { resultado: 'duplicado', repetida: false, boleto: filaABoleto(fila) };
  }

  const ahora = new Date().toISOString();
  const idempotencyKey = crypto.randomUUID();
  await tx.objectStore('manifiesto').put({ ...fila, estado: 'abordado', origenLocal: true, operacionLocal: idempotencyKey });
  await tx.objectStore('outbox').put({
    idempotencyKey,
    turnoId: viaje.salida.turnoId,
    usuarioId,
    qr: params.qr,
    qrId,
    salidaId: params.salidaId,
    escaneadoEn: ahora,
    dispositivoId: DISPOSITIVO_ID,
  } satisfies EntradaOutbox);
  await tx.done;

  return { resultado: 'valido', repetida: false, boleto: filaABoleto(fila) };
}

const filaABoleto = (f: FilaManifiestoLocal): RespuestaValidacion['boleto'] => ({
  folio: f.folio,
  qrId: f.qrId,
  asientoId: f.asientoId,
  piso: f.piso,
  claseServicio: '',
  pasajeroNombre: f.pasajeroNombre,
  pasajeroDocumento: f.pasajeroDocumento,
  equipajePiezas: f.equipajePiezas,
  equipajeNota: f.equipajeNota,
});

export async function pendientesDeSincronizar(): Promise<number> {
  const entradas: EntradaOutbox[] = await (await db()).getAll('outbox');
  return entradas.filter(e => !e.usuarioId || e.usuarioId === useAuth.getState().usuario?.id).length;
}

/** Drena la outbox (evento online, arranque, intervalo). Idempotente. */
export async function sincronizarOutbox(): Promise<{ enviadas: number; restantes: number }> {
  const d = await db();
  const usuario = useAuth.getState().usuario;
  if (!usuario) return { enviadas: 0, restantes: 0 };
  const entradas = ((await d.getAll('outbox')) as EntradaOutbox[]).filter(
    e => e.usuarioId === usuario.id || (!e.usuarioId && usuario.role?.type === 'chofer')
  );
  if (!entradas.length) return { enviadas: 0, restantes: 0 };
  try {
    const r = await sincronizarValidaciones(entradas.map(({usuarioId: _usuarioId, ...entrada}) => entrada));
    const tx = d.transaction(['manifiesto', 'outbox'], 'readwrite');
    let enviadas = 0;
    for (const res of r.resultados) {
      const e = entradas.find(entrada => entrada.idempotencyKey === res.idempotencyKey);
      if (!e || res.resultado === 'error_servidor' || (!e.usuarioId && res.resultado === 'turno_incorrecto')) continue;
      await tx.objectStore('outbox').delete(res.idempotencyKey);
      enviadas++;
      if (!e.qrId) continue;
      const f = await tx.objectStore('manifiesto').get([e.salidaId, e.qrId]);
      if (f?.operacionLocal === res.idempotencyKey) {
        const estado = ['valido', 'duplicado'].includes(res.resultado) ? 'abordado' : 'pendiente';
        await tx.objectStore('manifiesto').put({ ...f, estado, origenLocal: false, operacionLocal: undefined });
      }
    }
    await tx.done;
    return { enviadas, restantes: await pendientesDeSincronizar() };
  } catch {
    return { enviadas: 0, restantes: entradas.length };
  }
}
