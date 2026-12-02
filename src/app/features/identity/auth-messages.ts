import { AuthError } from '../../core/auth/auth.api';

/** Textos de usuario para los errores del puerto de autenticación (códigos del backend). */
export function loginErrorMessage(error: unknown): string {
  if (error instanceof AuthError) {
    if (error.status === 401) return 'El número institucional o la contraseña son incorrectos.';
    if (error.status === 403 && error.code === 'account_inactive') return 'Tu cuenta está desactivada. Contacta a la administración.';
    if (error.status === 403) return 'No fue posible validar el origen de la solicitud. Recarga la página e inténtalo de nuevo.';
    if (error.status === 0) return 'No se pudo conectar con el servidor. Verifica tu conexión e inténtalo de nuevo.';
    if (error.status === 429) {
      const wait = error.retryAfter ? ` Inténtalo de nuevo en ${error.retryAfter} segundos.` : ' Inténtalo más tarde.';
      return `Demasiados intentos fallidos.${wait}`;
    }
  }
  return 'No fue posible iniciar sesión. Inténtalo de nuevo.';
}

export function changePasswordErrorMessage(error: unknown): string {
  if (error instanceof AuthError) {
    if (error.status === 401) return 'La contraseña actual no es correcta.';
    if (error.code === 'same_password') return 'La nueva contraseña debe ser distinta de la actual.';
    if (error.code === 'weak_password') return 'La nueva contraseña no cumple los requisitos de longitud.';
    if (error.status === 422) return 'La nueva contraseña no es válida.';
  }
  return 'No fue posible cambiar la contraseña. Inténtalo de nuevo.';
}

function waitText(error: AuthError): string {
  return error.retryAfter ? ` Inténtalo de nuevo en ${error.retryAfter} segundos.` : ' Inténtalo más tarde.';
}

/** Segundo paso del login. `invalid_mfa_code` deja reintentar; `mfa_challenge_invalid` obliga a volver a escribir la contraseña. */
export function mfaVerifyErrorMessage(error: unknown): string {
  if (error instanceof AuthError) {
    if (error.code === 'invalid_mfa_code') return 'El código no es válido. Revisa que sea el que muestra tu aplicación ahora mismo.';
    if (error.code === 'mfa_challenge_invalid') return 'La verificación expiró o ya se usó. Inicia sesión de nuevo.';
    if (error.status === 429) return `Demasiados intentos.${waitText(error)}`;
    if (error.status === 0) return 'No se pudo conectar con el servidor. Verifica tu conexión e inténtalo de nuevo.';
  }
  return 'No fue posible verificar el código. Inténtalo de nuevo.';
}

/** Errores de las acciones de seguridad de la cuenta (MFA, teléfono, pregunta, sesiones). */
export function securityErrorMessage(error: unknown): string {
  if (error instanceof AuthError) {
    switch (error.code) {
      case 'wrong_current_password':
        return 'La contraseña no es correcta.';
      case 'invalid_mfa_code':
        return 'El código no es válido.';
      case 'mfa_already_enabled':
        return 'Ya tienes un autenticador activo. Desactívalo primero si quieres configurar otro.';
      case 'mfa_not_enabled':
        return 'La verificación en dos pasos no está activa.';
      case 'mfa_enrollment_not_started':
        return 'Empieza de nuevo la configuración del autenticador.';
      case 'mfa_required_by_policy':
        return 'Tu rol exige verificación en dos pasos: no se puede desactivar.';
      case 'channel_unavailable':
        return 'Esta función no está disponible en este despliegue. Contacta a la administración.';
      case 'invalid_phone':
        return 'Escribe el teléfono en formato internacional, por ejemplo +5215512345678.';
      case 'invalid_phone_code':
        return 'El código del teléfono no es válido o expiró.';
      case 'invalid_secret_question':
        return 'Elige una de las preguntas de la lista.';
      case 'weak_secret_answer':
        return 'La respuesta debe tener al menos 6 caracteres.';
      case 'session_not_found':
        return 'Esa sesión ya no existe. Actualiza la lista.';
      case 'cannot_revoke_current':
        return 'Para cerrar esta sesión usa «Cerrar sesión» en el menú.';
    }
    if (error.status === 429) return `Demasiados intentos.${waitText(error)}`;
    if (error.status === 0) return 'No se pudo conectar con el servidor. Verifica tu conexión e inténtalo de nuevo.';
    if (error.status === 401) return 'La contraseña o el código no son correctos.';
  }
  return 'No fue posible completar la acción. Inténtalo de nuevo.';
}

/** Pantalla de recuperación de contraseña. Las respuestas del backend son deliberadamente genéricas. */
export function recoveryErrorMessage(error: unknown): string {
  if (error instanceof AuthError) {
    if (error.code === 'invalid_recovery_code') return 'El código no es válido o ya expiró. Solicita uno nuevo.';
    if (error.code === 'invalid_secret_answer') return 'La respuesta a la pregunta secreta no es correcta.';
    if (error.code === 'weak_password') return 'La nueva contraseña debe tener al menos 10 caracteres.';
    if (error.code === 'channel_unavailable') return 'Este método de recuperación no está disponible. Elige otro o contacta a la administración.';
    if (error.status === 429) return `Demasiados intentos.${waitText(error)}`;
    if (error.status === 0) return 'No se pudo conectar con el servidor. Verifica tu conexión e inténtalo de nuevo.';
    if (error.status === 422) return 'Los datos enviados no son válidos.';
  }
  return 'No fue posible completar la recuperación. Inténtalo de nuevo.';
}
