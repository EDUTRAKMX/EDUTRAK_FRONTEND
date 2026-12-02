import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTH_API, AuthApi, AuthError } from '../../../core/auth/auth.api';
import { AuthResult } from '../../../shared/models/auth.model';
import { LoginResponse, MfaVerifyRequest } from '../../../shared/models/security.model';
import { LoginPage } from './login.page';

const session: AuthResult = {
  token_type: 'Bearer', access_token: 't', access_expires_at: new Date(Date.now() + 900_000).toISOString(),
  session_expires_at: new Date(Date.now() + 3_600_000).toISOString(),
  user: { id: 'u', institutional_number: '93000001', email: 'a@b', first_name: 'A', last_name: 'B', roles: ['STUDENT'], must_change_password: false },
};
const challenge: LoginResponse = { mfa_required: true, challenge_token: 'chal-1', challenge_expires_at: '2030-01-01T00:00:00Z' };

class FakeAuth implements Partial<AuthApi> {
  readonly restoresFromCookie = true;
  verifications: MfaVerifyRequest[] = [];
  verifyResult: () => Observable<AuthResult> = () => of(session);
  login = vi.fn((): Observable<LoginResponse> => of(challenge));
  verifyMfa(r: MfaVerifyRequest) { this.verifications.push(r); return this.verifyResult(); }
  refresh() { return throwError(() => new AuthError(401, 'x', 'x')); }
}

function mount(api: FakeAuth) {
  TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }]), { provide: AUTH_API, useValue: api }] });
  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(LoginPage);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const type = (selector: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };
  const submit = async () => {
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return { fixture, el, type, submit, router };
}

describe('Login con verificación en dos pasos', () => {
  beforeEach(() => TestBed.resetTestingModule());

  async function reachSecondStep(api: FakeAuth) {
    const m = mount(api);
    m.type('#institutional_number', '93000001');
    m.type('#password', 'una-contrasena');
    await m.submit();
    return m;
  }

  it('tras la contraseña muestra el campo de código y no abre sesión ni navega', async () => {
    const api = new FakeAuth();
    const { el, router } = await reachSecondStep(api);
    expect(el.querySelector('#mfa_code')).not.toBeNull();
    expect(el.querySelector('#password')).toBeNull();
    expect(el.textContent).toContain('Verificación en dos pasos');
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    expect(el.querySelector<HTMLInputElement>('#mfa_code')!.getAttribute('autocomplete')).toBe('one-time-code');
  });

  it('un código válido canjea el desafío y navega a la pantalla del rol', async () => {
    const api = new FakeAuth();
    const { el, type, submit, router } = await reachSecondStep(api);
    type('#mfa_code', '123 456');
    await submit();
    expect(api.verifications).toEqual([{ challenge_token: 'chal-1', code: '123456' }]);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/alumno/inicio');
    expect(el.querySelector('[role=alert]')).toBeNull();
  });

  it('un código incorrecto muestra el error, conserva el desafío y deja reintentar', async () => {
    const api = new FakeAuth();
    api.verifyResult = () => throwError(() => new AuthError(401, 'invalid_mfa_code', 'x'));
    const { el, type, submit, router } = await reachSecondStep(api);
    type('#mfa_code', '000000');
    await submit();
    expect(el.querySelector('[role=alert]')?.textContent).toContain('El código no es válido');
    expect(el.querySelector('#mfa_code')).not.toBeNull();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('un desafío vencido obliga a volver a escribir la contraseña', async () => {
    const api = new FakeAuth();
    api.verifyResult = () => throwError(() => new AuthError(401, 'mfa_challenge_invalid', 'x'));
    const { el, type, submit } = await reachSecondStep(api);
    type('#mfa_code', '000000');
    await submit();
    expect(el.querySelector('#password')).not.toBeNull();
    expect(el.querySelector('[role=alert]')?.textContent).toContain('Inicia sesión de nuevo');
  });

  it('permite usar un código de respaldo y volver al primer paso', async () => {
    const api = new FakeAuth();
    const { el, fixture } = await reachSecondStep(api);
    const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>('button[type=button]'));
    buttons.find((b) => b.textContent?.includes('código de respaldo'))!.click();
    fixture.detectChanges();
    expect(el.querySelector<HTMLInputElement>('#mfa_code')!.placeholder).toBe('xxxx-xxxx-xxxx-xxxx');
    Array.from(el.querySelectorAll<HTMLButtonElement>('button[type=button]')).find((b) => b.textContent?.includes('Volver'))!.click();
    fixture.detectChanges();
    expect(el.querySelector('#password')).not.toBeNull();
  });

  it('enlaza a la recuperación de contraseña', () => {
    const { el } = mount(new FakeAuth());
    expect(el.querySelector('a[href="/recuperar-contrasena"]')).not.toBeNull();
  });
});
