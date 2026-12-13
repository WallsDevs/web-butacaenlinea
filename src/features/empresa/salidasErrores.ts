import { ApiError, esSinConexion } from '../../lib/api/client';
import { fechaCorta, hora, horaLimiteVenezuela } from '../../lib/time';

type Detalles = {
  faltantes?: string[];
  afectados?: number;
  conflicto?: { fechaHoraSalida?: string | null; hasta?: string | null; turnoAbierto?: boolean; ruta?: string | null; destino?: string | null };
  ubicacion?: string;
  llegaAlli?: string;
  origenRuta?: string;
  proximoOrigen?: string;
  proximaSalida?: string;
  destinoRuta?: string;
  capacidad?: number;
  vendidos?: number;
  unidad?: string;
  asientos?: string[];
  maximo?: number;
  fechaHoraSalida?: string;
  motivo?: string;
  detalles?: Detalles;
};

const cuando = (iso?: string) => (iso ? `el ${fechaCorta(iso)} a las ${hora(iso)}` : '');

/** Por qué no se pudo programar o cambiar una salida, dicho para la línea. */
export function explicarSalida(codigo: string, d: Detalles = {}): string {
  switch (codigo) {
    case 'rampa_invalida':
      return 'Elige una rampa activa del terminal de esta salida.';
    case 'rampa_solo_nacional':
      return 'Las rampas se asignan a las salidas nacionales.';
    case 'lugar_catalogo_invalido':
      return 'Revisa el lugar de embarque y su ciudad en el catálogo de la línea.';
    case 'punto_embarque_requerido':
      return 'Define el punto de salida de este sentido en la ruta antes de programar el viaje.';
    case 'tarifas_incompletas':
      return `La ruta no tiene precio para los puestos «${(d.faltantes ?? []).join(', ')}» de ese bus. Edita la ruta y ponle el precio del pasaje (vale para todos) o uno para esa clase.`;
    case 'fecha_invalida':
      return 'Esa fecha y hora ya pasaron. Programa una salida futura.';
    case 'fecha_pasada':
      return 'Con esa hora la salida quedaría en el pasado.';
    case 'tiene_boletos':
      return `Ya tiene ${d.vendidos ?? d.afectados ?? 'puestos'} ${Number(d.vendidos ?? d.afectados) === 1 ? 'puesto vendido' : 'puestos vendidos'}: cámbiala sola, avisando antes a los pasajeros.`;
    case 'estado_invalido':
      return 'Ya partió, terminó o estaba cancelada.';
    case 'unidad_ocupada':
    case 'conductor_ocupado': {
      const conductor = codigo === 'conductor_ocupado';
      const recurso = conductor ? 'El conductor' : 'La unidad';
      const conflicto = d.conflicto;
      const inicio = conflicto?.fechaHoraSalida ? ` del ${horaLimiteVenezuela(conflicto.fechaHoraSalida)}` : '';
      const ruta = conflicto?.ruta ?? conflicto?.destino;
      const salida = `la salida${ruta ? ` de ${ruta}` : ''}${inicio}`;
      const motivo = conflicto?.turnoAbierto ? `sigue en turno por ${salida}` : `ya tiene asignada ${salida}`;
      const hasta = conflicto?.hasta ? ` Horario ocupado hasta el ${horaLimiteVenezuela(conflicto.hasta)}.` : '';
      return `${recurso} ${motivo}.${hasta} Cambia el horario o elige ${conductor ? 'otro conductor' : 'otra unidad'}.`;
    }
    case 'unidad_en_otra_ciudad':
      return `A esa hora el bus estará en ${d.ubicacion}${d.llegaAlli ? ` (llega ${cuando(d.llegaAlli)})` : ''}, así que no puede salir desde ${d.origenRuta}.`;
    case 'descuadra_itinerario':
      return `Ese viaje deja el bus en ${d.destinoRuta}, pero tiene una salida desde ${d.proximoOrigen} ${cuando(d.proximaSalida)}.`;
    case 'conductor_se_asigna_en_unidad':
      return 'El conductor se asigna en la ficha de la unidad, en Flota.';
    case 'salida_con_turno_abierto':
      return 'Esta salida tiene un turno abierto. El conductor debe cerrarlo antes de cambiar la unidad.';
    case 'unidad_con_turno_abierto':
      return 'El conductor debe cerrar el turno de esta unidad antes del relevo.';
    case 'chofer_invalido':
      return 'Elige un conductor de tu línea.';
    case 'turno_ya_iniciado':
      return 'Cierra el turno activo para cambiar su horario.';
    case 'turno_nacional_cierre_manual':
      return 'En una salida nacional, el conductor registra la llegada y cierra el turno.';
    case 'duracion_turno_invalida':
      return 'Revisa la duración del turno. El mínimo es un minuto.';
    case 'salida_de_otra_unidad':
      return 'La unidad de esta salida cambió. Actualiza la agenda para ver la asignación vigente.';
    case 'unidad_fuera_de_servicio':
      return 'Ese bus está fuera de servicio.';
    case 'unidad_sin_cupo':
      return `El bus ${d.unidad ?? ''} tiene ${d.capacidad} puestos y ya hay ${d.vendidos} vendidos. Escoge un bus de ${d.vendidos} puestos o más.`;
    case 'asientos_inexistentes':
      return `El bus ${d.unidad ?? ''} no tiene los puestos ${(d.asientos ?? []).join(', ')}, que ya están vendidos. Escoge otro bus o cambia esos pasajeros de puesto.`;
    case 'salida_con_ventas':
      return `No se le puede quitar el bus: ya hay ${d.vendidos} puestos vendidos.`;
    case 'serie_muy_larga':
      return `Son demasiadas salidas de una vez (máximo ${d.maximo}). Divide la programación en partes.`;
    default:
      return `No se pudo (${codigo}).`;
  }
}

/** El mensaje de un error de la API; en una serie dice además qué salida falló. */
export function mensajeDeError(e: unknown): string {
  if (esSinConexion(e) || !(e instanceof ApiError)) return 'Sin conexión con el servidor.';
  const d = (e.details ?? {}) as Detalles;
  if (e.code === 'serie_invalida' && d.motivo) {
    const fecha = d.fechaHoraSalida ? ` del ${horaLimiteVenezuela(d.fechaHoraSalida)}` : '';
    return `Corrige la salida${fecha} para guardar la programación. ${explicarSalida(d.motivo, d.detalles)}`;
  }
  return explicarSalida(e.code, d);
}
