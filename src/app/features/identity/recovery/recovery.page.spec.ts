import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthError } from '../../../core/auth/auth.api';
import { FakeSecurityApi } from '../../../core/security/fake-security.api';
import { SECURITY_API } from '../../../core/security/security.api';
import { RecoveryPage } from './recovery.page';

function mount(api: FakeSecurityApi) {
  TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }]), { provide: SECURITY_API, useValue: api }] });
  const router = TestBed.inject(Router);
  const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(RecoveryPage);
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
  return { el, type, submit, navigate, fixture };
}

describe('Recuperación de contraseña', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('solo ofrece los métodos que el despliegue puede entregar', () => {
    const api = new FakeSecurityApi();
    api.methods = ['EMAIL', 'SMS'];
    const { el } = mount(api);
    const labels = Array.from(el.querySelectorAll('fieldset label')).map((l) => l.textContent?.trim());
    expect(labels).toHaveLength(2);
    expect(labels[0]).toContain('Correo');
    expect(labels[1]).toContain('SMS');
  });

  it('sin métodos configurados lo dice y no muestra el formulario', () => {
    const api = new FakeSecurityApi();
    api.methods = [];
    const { el } = mount(api);
    expect(el.querySelector('form')).toBeNull();
    expect(el.textContent).toContain('no está disponible');
  });

  it('flujo completo: identificar → código → nueva contraseña → login', async () => {
    const api = new FakeSecurityApi();
    const { el, type, submit, navigate } = mount(api);
    type('#identifier', '93000001');
    await submit();
    expect(api.calls).toContain('request:93000001:EMAIL');
    // Mensaje genérico: nunca afirma que la cuenta existe.
    expect(el.textContent).toContain('Si los datos son correctos');
    type('#recovery_code', '12345678');
    await submit();
    expect(api.calls).toContain('verify:rec-1:12345678');
    type('#recovery_new_password', 'nueva-contrasena-1');
    type('#recovery_confirm_password', 'nueva-contrasena-1');
    await submit();
    expect(api.calls).toContain('reset:reset-token-1:nueva-contrasena-1:');
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('pide la respuesta de la pregunta secreta solo cuando la cuenta la tiene', async () => {
    const api = new FakeSecurityApi();
    api.verified = { reset_token: 'rt', expires_at: '2030-01-01T00:00:00Z', secret_question: { code: 'FIRST_BOOK', text: '¿Primer libro?' } };
    const { el, type, submit } = mount(api);
    type('#identifier', '93000001');
    await submit();
    type('#recovery_code', '12345678');
    await submit();
    expect(el.querySelector('#secret_answer')).not.toBeNull();
    // Sin respuesta no se envía.
    type('#recovery_new_password', 'nueva-contrasena-1');
    type('#recovery_confirm_password', 'nueva-contrasena-1');
    await submit();
    expect(api.calls.some((c) => c.startsWith('reset:'))).toBe(false);
    type('#secret_answer', 'El Principito');
    await submit();
    expect(api.calls).toContain('reset:rt:nueva-contrasena-1:El Principito');
  });

  it('un código incorrecto muestra el error genérico y deja reintentar', async () => {
    const api = new FakeSecurityApi();
    const { el, type, submit } = mount(api);
    type('#identifier', '93000001');
    await submit();
    api.failNext = new AuthError(401, 'invalid_recovery_code', 'x');
    type('#recovery_code', '00000000');
    await submit();
    expect(el.querySelector('[role=alert]')?.textContent).toContain('no es válido o ya expiró');
    expect(el.querySelector('#recovery_code')).not.toBeNull();
  });

  it('rechaza una contraseña corta o una confirmación distinta sin llamar al servidor', async () => {
    const api = new FakeSecurityApi();
    const { type, submit } = mount(api);
    type('#identifier', '93000001');
    await submit();
    type('#recovery_code', '12345678');
    await submit();
    type('#recovery_new_password', 'corta');
    type('#recovery_confirm_password', 'corta');
    await submit();
    type('#recovery_new_password', 'nueva-contrasena-1');
    type('#recovery_confirm_password', 'otra-distinta-123');
    await submit();
    expect(api.calls.some((c) => c.startsWith('reset:'))).toBe(false);
  });
});
