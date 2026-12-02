import { HttpContext, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injector, inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { SessionStore } from '../auth/session.store';
import { ApiClient } from './api-client';
import { errorBody } from './error-mapper';
import { COOKIE_AUTH_REQUEST, NO_SESSION_RETRY, RETRIED_AFTER_REFRESH } from './http-context';

/** Cabecera obligatoria de login/refresh/logout (defensa CSRF; no es un secreto). Ver docs/ANGULAR_AUTH_INTEGRATION_GUIDE.md. */
export const WEB_CLIENT_HEADER = 'X-EduTrak-Client';

/**
 * Interceptor único de la API Go.
 *  - Solo actúa sobre URLs de la API autorizada (`/api/...` del origen configurado): a cualquier otro destino no se envían
 *    credenciales ni tokens.
 *  - login/refresh/logout (contexto `COOKIE_AUTH_REQUEST`): cabecera `X-EduTrak-Client: web` y `withCredentials`; sin Bearer.
 *  - Resto: `Authorization: Bearer <access token en memoria>`.
 *  - 401 con token: una sola renovación coordinada de la sesión y UN reintento. Las lecturas (GET/HEAD) se reintentan siempre.
 *    Una ESCRITURA (POST/PATCH/PUT/DELETE) solo se reintenta si el 401 trae `WWW-Authenticate: Bearer`: esa cabecera la pone ÚNICAMENTE
 *    el middleware de autenticación del backend, que rechaza la petición ANTES de ejecutar el caso de uso (nada se escribió). Un 401 sin
 *    esa cabecera (o cualquier otro fallo) no demuestra que la escritura no se ejecutó y NO se reintenta. Los errores de red/timeout
 *    NUNCA se reintentan (una escritura pudo ejecutarse y la respuesta perderse). El AuthService se resuelve de forma diferida para evitar la dependencia circular
 *    HttpClient → interceptor → AuthService → HttpAuthApi → HttpClient.
 */
export const apiInterceptor: HttpInterceptorFn = (req, next) => {
  const client = inject(ApiClient);
  if (!client.isApiUrl(req.url)) return next(req);

  if (req.context.get(COOKIE_AUTH_REQUEST)) {
    return next(req.clone({ setHeaders: { [WEB_CLIENT_HEADER]: 'web' }, withCredentials: true }));
  }

  const injector = inject(Injector);
  const store = inject(SessionStore);
  const token = store.session()?.accessToken ?? null;
  const authed = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

  return next(authed).pipe(
    catchError((err: unknown) => {
      // Política de MFA obligatorio: la cuenta debe enrolar su autenticador antes de usar el resto de la API.
      if (err instanceof HttpErrorResponse && err.status === 403 && errorBody(err)?.code === 'mfa_setup_required') {
        const router = injector.get(Router);
        if (!router.url.includes('/seguridad')) void router.navigate(['/seguridad'], { queryParams: { motivo: 'mfa-obligatorio' } });
        return throwError(() => err);
      }
      const safeMethod = req.method === 'GET' || req.method === 'HEAD';
      const rejectedByAuthMiddleware = err instanceof HttpErrorResponse && /^Bearer/i.test(err.headers?.get('WWW-Authenticate') ?? '');
      const retryable =
        err instanceof HttpErrorResponse && err.status === 401 && token !== null &&
        !req.context.get(NO_SESSION_RETRY) && !req.context.get(RETRIED_AFTER_REFRESH) &&
        (safeMethod || rejectedByAuthMiddleware);
      if (!retryable) return throwError(() => err);
      const auth = injector.get(AuthService);
      return from(auth.renewAfterUnauthorized(token)).pipe(
        switchMap((renewed) => {
          const fresh = store.session()?.accessToken;
          if (!renewed || !fresh) return throwError(() => err);
          const context = new HttpContext().set(RETRIED_AFTER_REFRESH, true);
          return next(req.clone({ context, setHeaders: { Authorization: `Bearer ${fresh}` } }));
        }),
      );
    }),
  );
};
