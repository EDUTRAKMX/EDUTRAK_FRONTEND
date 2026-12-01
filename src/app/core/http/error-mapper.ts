import { HttpErrorResponse } from '@angular/common/http';
import { TimeoutError } from 'rxjs';
import { ApiError } from '../data/api-error';

/** Mensajes genéricos (nunca se muestra el cuerpo crudo del servidor: puede traer detalles internos). */
const GENERIC: Readonly<Record<number, string>> = {
  400: 'La solicitud no es válida.',
  401: 'Tu sesión no es válida. Inicia sesión de nuevo.',
  403: 'No tienes permiso para realizar esta acción.',
  404: 'No se encontró el recurso solicitado.',
  409: 'La operación entra en conflicto con el estado actual.',
  413: 'El archivo o la solicitud es demasiado grande.',
  415: 'Tipo de contenido no admitido.',
  422: 'Los datos enviados no son válidos.',
  429: 'Demasiadas solicitudes. Inténtalo más tarde.',
};

/** Código y mensaje del cuerpo `{error:{code,message}}` si lo trae. */
export function errorBody(err: HttpErrorResponse): { code: string; message: string } | null {
  const body: unknown = err.error;
  if (typeof body === 'object' && body !== null && 'error' in body) {
    const e = (body as { error?: { code?: unknown; message?: unknown } }).error;
    if (e && typeof e.code === 'string') return { code: e.code, message: typeof e.message === 'string' ? e.message : '' };
  }
  return null;
}

/** Convierte cualquier fallo de transporte en el `ApiError` que ya consume la interfaz (mismo tipo que lanzaban los mocks). */
export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (err instanceof TimeoutError) return new ApiError(0, 'timeout', 'El servidor tardó demasiado en responder.');
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return new ApiError(0, 'network_error', 'No se pudo conectar con el servidor.');
    const body = errorBody(err);
    const status = err.status;
    return new ApiError(status, body?.code ?? (status >= 500 ? 'server_error' : 'error'), status >= 500 ? 'Error del servidor. Inténtalo de nuevo más tarde.' : (GENERIC[status] ?? 'No se pudo completar la operación.'));
  }
  return new ApiError(0, 'unknown_error', 'Ocurrió un error inesperado.');
}

/** `Retry-After` en segundos (429), si viene. */
export function retryAfterSeconds(err: HttpErrorResponse): number | undefined {
  const raw = err.headers?.get('Retry-After');
  const n = raw ? Number(raw) : NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
}
