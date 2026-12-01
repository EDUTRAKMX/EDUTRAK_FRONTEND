import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, throwError, timeout } from 'rxjs';
import { APP_ENV } from '../config/app-config';
import { toApiError } from './error-mapper';

export type QueryValue = string | number | boolean | null | undefined;

const DEFAULT_TIMEOUT_MS = 30_000;
const UPLOAD_TIMEOUT_MS = 120_000;

/**
 * Único punto por el que los repositorios HTTP hablan con la API Go. Antepone la URL base configurada (vacía = mismo origen,
 * `/api/...`), omite los parámetros vacíos, aplica un tiempo máximo y convierte los fallos en `ApiError`. Cancelar la
 * suscripción cancela la petición. No reintenta nada: los reintentos seguros ocurren (una vez) en el interceptor de sesión.
 */
@Injectable({ providedIn: 'root' })
export class ApiClient {
  private readonly http = inject(HttpClient);
  private readonly base = inject(APP_ENV).apiBaseUrl.replace(/\/+$/, '');

  /** URL absoluta de la API para una ruta `/api/...`. */
  url(path: string): string {
    return `${this.base}${path}`;
  }

  /** ¿La URL pertenece a la API autorizada? (el interceptor solo añade credenciales a estas). */
  isApiUrl(url: string): boolean {
    return url.startsWith(`${this.base}/api/`);
  }

  get<T>(path: string, query?: Record<string, QueryValue>, context?: HttpContext): Observable<T> {
    return this.pipe(this.http.get<T>(this.url(path), { params: toParams(query), context }));
  }

  post<T>(path: string, body: unknown = null, context?: HttpContext): Observable<T> {
    return this.pipe(this.http.post<T>(this.url(path), body, { context }));
  }

  put<T>(path: string, body: unknown = null): Observable<T> {
    return this.pipe(this.http.put<T>(this.url(path), body));
  }

  patch<T>(path: string, body: unknown = null): Observable<T> {
    return this.pipe(this.http.patch<T>(this.url(path), body));
  }

  /** POST `multipart/form-data` (el navegador fija el límite del `Content-Type`). */
  postForm<T>(path: string, form: FormData): Observable<T> {
    return this.http.post<T>(this.url(path), form).pipe(timeout(UPLOAD_TIMEOUT_MS), catchError((e) => throwError(() => toApiError(e))));
  }

  /** Descarga binaria autorizada (el Bearer lo añade el interceptor): devuelve el `Blob`. */
  getBlob(path: string): Observable<Blob> {
    return this.http.get(this.url(path), { responseType: 'blob' }).pipe(timeout(UPLOAD_TIMEOUT_MS), catchError((e) => throwError(() => toApiError(e))));
  }

  private pipe<T>(source: Observable<T>): Observable<T> {
    return source.pipe(timeout(DEFAULT_TIMEOUT_MS), catchError((e) => throwError(() => toApiError(e))));
  }
}

function toParams(query?: Record<string, QueryValue>): HttpParams | undefined {
  if (!query) return undefined;
  let params = new HttpParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') params = params.set(key, String(value));
  }
  return params;
}
