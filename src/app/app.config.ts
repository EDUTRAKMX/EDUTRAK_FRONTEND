import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { environment } from '../environments/environment';
import { routes } from './app.routes';
import { AuthService } from './core/auth/auth.service';
import { provideAuth } from './core/auth/provide-auth';
import { APP_ENV, assertSafeEnvironment } from './core/config/app-config';
import { provideDataSources } from './core/data/provide-data-sources';
import { apiInterceptor } from './core/http/api.interceptor';

assertSafeEnvironment(environment);

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    // Cliente HTTP único de la API Go: el interceptor añade Bearer / cabecera CSRF y renueva la sesión una vez ante un 401.
    provideHttpClient(withFetch(), withInterceptors([apiInterceptor])),
    { provide: APP_ENV, useValue: environment },
    provideDataSources(),
    provideAuth(),
    // Restauración de la sesión antes de la primera navegación: refresh con la cookie HttpOnly (real) o pista demo (mock).
    provideAppInitializer(() => inject(AuthService).restore()),
  ],
};
