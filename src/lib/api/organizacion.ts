import { api, ApiError } from './client';
import type { Contrato, crearEmpresa } from './endpoints';

export const RESPONSABLES_REPARTO = {
  propietario: 'Propietario de la unidad', empresa: 'Administrador de la línea',
  chofer: 'Conductor asignado', superadmin: 'Butaca',
};
export interface PoliticaReparto {
  responsable: keyof typeof RESPONSABLES_REPARTO;
  lineaPct: number;
  conductorPct: number;
  permiteExcepciones: boolean;
}
export const REPARTO_INICIAL: PoliticaReparto = { responsable: 'propietario', lineaPct: 0, conductorPct: 0, permiteExcepciones: true };

export interface CentralResumen { documentId: string; nombre: string; rif: string | null; activa: boolean }
export interface LineaAfiliada { documentId: string; nombre: string; excepcionReparto?: PoliticaReparto | null }
export interface CentralAdmin extends CentralResumen { lineas: LineaAfiliada[]; contrato: Contrato | null }
export interface CifrasCentral {
  turnos: number; pasajesAbordo: number; cobradoBs: number; boletos: number; ventasUsd: number;
  lineaBs: number; propietarioBs: number; conductorBs: number; comisionBs: number; pendienteDispersionBs: number;
}
export interface ReporteCentral {
  desde: string; hasta: string;
  totales: CifrasCentral & { unidades: number };
  lineas: (LineaAfiliada & { activa: boolean; cifras: CifrasCentral;
    unidades: { documentId: string; numero: string; placa: string | null; estado: string | null; cifras: CifrasCentral }[] })[];
}
type DatosEmpresa = Parameters<typeof crearEmpresa>[0];
const centrales = '/api/admin/centrales';
export const getCentrales = () => api<CentralAdmin[]>(centrales);
export const crearCentral = (datos: Pick<DatosEmpresa, 'nombre' | 'rif' | 'admin'>) => api<CentralResumen>(centrales, { method: 'POST', body: datos });
export const afiliarLinea = (id: string, lineaId: string) => api(`${centrales}/${id}/lineas`, { method: 'POST', body: { lineaId } });
export const getContratosCentral = (id?: string) => api<Contrato[]>(id ? `${centrales}/${id}/contratos` : '/api/central/contratos');
export const crearLineaAfiliada = (datos: DatosEmpresa) => api('/api/central/lineas', { method: 'POST', body: datos });
export const getReporteCentral = (desde: string, hasta: string, linea?: string) => api<ReporteCentral>(
  `/api/central/reporte?${new URLSearchParams({ desde, hasta, ...(linea && { linea }) })}`);
export const excepcionDeLinea = (id: string, politica: PoliticaReparto | null) =>
  api(`/api/admin/lineas/${id}/regla-reparto`, { method: 'PUT', body: politica ?? { restablecer: true } });

export interface UnidadPropia {
  documentId: string; numero: string; placa: string | null; estado: string | null;
  linea: string; conductor: string | null; posicion: { lat: number; lng: number; actualizadoEn?: string } | null;
}
export interface TurnoPropietario {
  documentId: string; estado: string; abiertoEn: string; cerradoEn: string | null; vueltas: number; km: number;
  pasajes: number; cobradoBs: number; propietarioBs: number;
}
export interface ReglaUnidad {
  politica: PoliticaReparto | null; editable: boolean; excepcion: boolean; propietarioUsuarioId: number | null; propietario: string | null;
}
export const getUnidadesPropias = () => api<UnidadPropia[]>('/api/propietario/unidades');
export const buscarPropietarios = (q: string) => api<Pick<import('./endpoints').UsuarioEmpresa, 'id' | 'username' | 'nombreCorto' | 'rol' | 'bloqueado'>[]>(
  `/api/admin/propietarios?${new URLSearchParams({ q })}`);
export const getTurnosPropios = (id: string) => api<TurnoPropietario[]>(`/api/propietario/unidades/${id}/turnos`);
export const getReglaUnidad = (id: string) => api<ReglaUnidad>(`/api/unidades/${id}/regla-reparto`);
export const guardarReglaUnidad = (id: string, conductorPct: number | null) => api<ReglaUnidad>(`/api/unidades/${id}/regla-reparto`,
  { method: 'PUT', body: conductorPct === null ? { restablecer: true } : { conductorPct } });
export const asignarPropietario = (id: string, propietarioId: number) => api<ReglaUnidad>(`/api/unidades/${id}/propietario`,
  { method: 'PUT', body: { propietarioId } });

export interface DestinoDispersion { tipo: 'transferencia' | 'pago_movil'; banco: string; numero: string; titular: string; documento: string }
interface EnvioDispersion { documentId: string; montoBs: number; estado: 'preparada' | 'procesando' | 'pagada' | 'rechazada'; referencia: string | null; creadoEn: string }
export interface EstadoDispersion {
  bancoHabilitado: boolean; saldoPendienteBs: number;
  cuenta: { banco: string; terminacion: string; validada: boolean; rechazada: boolean } | null;
  envios: EnvioDispersion[];
}
export interface CuentaPorValidar { id: number; version: number; banco: string; terminacion: string; titular: string; tipo: string }
export const getDispersion = () => api<EstadoDispersion>('/api/dispersion');
export const guardarDestino = (datos: DestinoDispersion) => api<EstadoDispersion>('/api/dispersion/cuenta', { method: 'PUT', body: datos });
export const getCuentasPorValidar = () => api<CuentaPorValidar[]>('/api/admin/cuentas-dispersion');
export const getDestinoParaValidar = (id: number) => api<DestinoDispersion & { version: number }>(`/api/admin/cuentas-dispersion/${id}`);
export const validarDestino = (id: number, version: number, referencia: string) =>
  api(`/api/admin/cuentas-dispersion/${id}/validar`, { method: 'PUT', body: { version, referencia } });

const ERRORES: Record<string, string> = {
  usuario_ya_existe: 'Ya existe una cuenta con ese usuario.', password_corta: 'La contraseña debe tener al menos 6 caracteres.',
  linea_ya_afiliada: 'La línea ya pertenece a otra central.', contrato_sin_excepciones: 'El contrato vigente no permite excepciones.',
  propietario_requerido: 'Asigna un propietario a la unidad para guardar este reparto.',
  propietario_invalido: 'Selecciona un propietario activo de la línea.',
  reparto_no_delegado: 'El contrato vigente no te permite cambiar el reparto.',
  unidad_con_turno_abierto: 'Cierra el turno de la unidad antes de cambiar el propietario.',
  cuenta_dispersion_invalida: 'Revisa el banco, el documento y el número de cuenta o teléfono.',
  dispersion_en_proceso: 'Podrás actualizar la cuenta cuando se confirme la transferencia en curso.',
  cuenta_modificada: 'El titular actualizó los datos. Ábrelos de nuevo para verificar la cuenta.',
};
export const errorOrganizacion = (error: unknown) => error instanceof ApiError && ERRORES[error.code] || 'No se pudo completar la operación. Vuelve a intentarlo.';
