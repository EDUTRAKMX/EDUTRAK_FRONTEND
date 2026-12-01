import { HttpContextToken } from '@angular/common/http';

/** La petición es de autenticación por cookie (login/refresh/logout): lleva `X-EduTrak-Client` y credenciales, nunca Bearer ni reintento por 401. */
export const COOKIE_AUTH_REQUEST = new HttpContextToken<boolean>(() => false);

/** No intentar renovar la sesión ante un 401 de esta petición (p. ej. `me` durante la restauración o el cambio de contraseña). */
export const NO_SESSION_RETRY = new HttpContextToken<boolean>(() => false);

/** Marca interna: la petición ya fue reintentada tras renovar el access token (máximo un reintento). */
export const RETRIED_AFTER_REFRESH = new HttpContextToken<boolean>(() => false);
