import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthError } from '../../core/auth/auth.api';
import { FakeSecurityApi } from '../../core/security/fake-security.api';
import { SECURITY_API } from '../../core/security/security.api';
import { SessionEntry } from '../../shared/models/security.model';
import { SecurityPage } from './security.page';

const session = (id: string, current: boolean, kind: 'desktop' | 'mobile' = 'desktop'): SessionEntry => ({
  id, current, started_at: '2026-11-30T10:00:00Z', last_active_at: '2026-12-01T10:00:00Z', expires_at: '2026-12-30T10:00:00Z',
  device: { browser: kind === 'mobile' ? 'Chrome Móvil' : 'Firefox', os: kind === 'mobile' ? 'Android' : 'Windows', kind }, ip_hint: '192.0.2.0/24',
});

async function mount(api: FakeSecurityApi) {
  TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: SECURITY_API, useValue: api }] });
  const fixture = TestBed.createComponent(SecurityPage);
  const flush = async () => { fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };
  await flush();
  const el = fixture.nativeElement as HTMLElement;
  const click = async (predicate: (b: HTMLButtonElement) => boolean) => {
    Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(predicate)!.click();
    await flush();
  };
  const type = async (selector: string, value: string) => {
    const input = document.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await flush();
  };
  const submitDialogForm = async (id: string) => {
    document.querySelector<HTMLFormElement>(`#${id}`)!.dispatchEvent(new Event('submit'));
    await flush();
  };
  return { el, click, type, submitDialogForm, flush, fixture };
}

describe('Seguridad de la cuenta', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('lista los dispositivos y marca el actual sin ofrecer cerrarlo', async () => {
    const api = new FakeSecurityApi();
    api.sessionsValue = [session('s1', true), session('s2', false, 'mobile')];
    const { el } = await mount(api);
    const rows = el.querySelectorAll('[data-testid=sessions-list] li');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Este dispositivo');
    expect(rows[0].querySelector('button')).toBeNull();
    expect(rows[1].textContent).toContain('Chrome Móvil en Android');
    expect(rows[1].textContent).toContain('192.0.2.0/24');
    expect(el.textContent).not.toMatch(/\b\d+\.\d+\.\d+\.\d+\b(?!\/)/);
  });

  it('cerrar una sesión pide confirmación y llama al servidor con su id', async () => {
    const api = new FakeSecurityApi();
    api.sessionsValue = [session('s1', true), session('s2', false)];
    const { click } = await mount(api);
    await click((b) => b.textContent?.includes('Cerrar sesión') ?? false);
    expect(api.calls.some((c) => c.startsWith('revoke:'))).toBe(false);
    expect(document.body.textContent).toContain('Cerrar sesión en ese dispositivo');
    await click((b) => b.hasAttribute('data-autofocus'));
    expect(api.calls).toContain('revoke:s2');
    expect(api.calls.filter((c) => c === 'sessions').length).toBe(2); // se recarga la lista
  });

  it('«cerrar las demás» solo aparece con otras sesiones y confirma antes', async () => {
    const api = new FakeSecurityApi();
    api.sessionsValue = [session('s1', true), session('s2', false), session('s3', false)];
    const { click, el } = await mount(api);
    expect(el.querySelector('[data-testid=revoke-others]')!.textContent).toContain('(2)');
    await click((b) => b.dataset['testid'] === 'revoke-others');
    expect(api.calls).not.toContain('revoke-others');
    await click((b) => b.hasAttribute('data-autofocus'));
    expect(api.calls).toContain('revoke-others');
  });

  it('activar MFA: contraseña → QR y clave → código → códigos de respaldo (solo se cierran tras confirmar que se guardaron)', async () => {
    const api = new FakeSecurityApi();
    const { click, type, submitDialogForm, el, flush } = await mount(api);
    await click((b) => b.dataset['testid'] === 'mfa-enable');
    await type('#mfa_password', 'mi-contrasena');
    await submitDialogForm('mfa-enroll-form');
    expect(api.calls).toContain('enroll:mi-contrasena');
    expect(document.querySelector('edu-qr-code svg')).not.toBeNull();
    expect(document.querySelector('[data-testid=mfa-secret]')!.textContent).toContain('JBSW Y3DP EHPK 3PXP');
    await type('#mfa_confirm_code', '123456');
    await submitDialogForm('mfa-confirm-form');
    expect(api.calls).toContain('confirm:123456');
    expect(document.querySelectorAll('[data-testid=backup-codes] li')).toHaveLength(10);
    const done = document.querySelector<HTMLButtonElement>('[data-testid=codes-done]')!;
    expect(done.disabled).toBe(true);
    document.querySelector<HTMLInputElement>('[data-testid=codes-saved]')!.click();
    await flush();
    expect(done.disabled).toBe(false);
    done.click();
    await flush();
    expect(document.querySelector('[data-testid=backup-codes]')).toBeNull();
    expect(el.textContent).toBeDefined();
  });

  it('una contraseña incorrecta al activar muestra el error y no avanza', async () => {
    const api = new FakeSecurityApi();
    const { click, type, submitDialogForm } = await mount(api);
    await click((b) => b.dataset['testid'] === 'mfa-enable');
    api.failNext = new AuthError(422, 'wrong_current_password', 'x');
    await type('#mfa_password', 'incorrecta');
    await submitDialogForm('mfa-enroll-form');
    expect(document.body.textContent).toContain('La contraseña no es correcta');
    expect(document.querySelector('edu-qr-code')).toBeNull();
  });

  it('con MFA activo muestra los códigos restantes y permite desactivar con contraseña y código', async () => {
    const api = new FakeSecurityApi();
    api.summaryValue = { ...api.summaryValue, mfa: { available: true, enabled: true, enrollment_pending: false, required_by_policy: false, backup_codes_remaining: 7 } };
    const { click, type, submitDialogForm, el } = await mount(api);
    expect(el.querySelector('[data-testid=backup-remaining]')!.textContent).toContain('7');
    await click((b) => b.textContent?.trim() === 'Desactivar');
    await type('#mfa_action_password', 'pw');
    await type('#mfa_action_code', '654321');
    await submitDialogForm('mfa-action-form');
    expect(api.calls).toContain('disable:pw:654321');
  });

  it('si la política exige MFA no ofrece desactivarlo', async () => {
    const api = new FakeSecurityApi();
    api.summaryValue = { ...api.summaryValue, mfa: { available: true, enabled: true, enrollment_pending: false, required_by_policy: true, backup_codes_remaining: 10 } };
    const { el } = await mount(api);
    expect(Array.from(el.querySelectorAll('button')).some((b) => b.textContent?.trim() === 'Desactivar')).toBe(false);
    expect(el.textContent).toContain('no se puede desactivar');
  });

  it('con política y sin MFA muestra el aviso de activación obligatoria', async () => {
    const api = new FakeSecurityApi();
    api.summaryValue = { ...api.summaryValue, mfa: { available: true, enabled: false, enrollment_pending: false, required_by_policy: true, backup_codes_remaining: 0 } };
    const { el } = await mount(api);
    expect(el.querySelector('[data-testid=mfa-required-banner]')).not.toBeNull();
  });

  it('sin clave de cifrado en el despliegue declara la función como no disponible', async () => {
    const api = new FakeSecurityApi();
    api.summaryValue = { ...api.summaryValue, mfa: { available: false, enabled: false, enrollment_pending: false, required_by_policy: false, backup_codes_remaining: 0 } };
    const { el } = await mount(api);
    expect(el.querySelector('[data-testid=mfa-unavailable]')).not.toBeNull();
    expect(el.querySelector('[data-testid=mfa-enable]')).toBeNull();
  });

  it('teléfono y pregunta secreta: enmascarado y cambios con contraseña', async () => {
    const api = new FakeSecurityApi();
    api.summaryValue = { ...api.summaryValue, phone: { configured: true, hint: '+52 ••• ••• 5678', pending: false } };
    const { click, type, submitDialogForm, el } = await mount(api);
    expect(el.querySelector('[data-testid=recovery-phone]')!.textContent).toContain('5678');
    await click((b) => b.textContent?.trim() === 'Quitar' && !!b.closest('[data-testid=recovery-phone]'));
    await type('#ro_password', 'pw');
    await submitDialogForm('recovery-options-form');
    expect(api.calls).toContain('phone-remove:pw');
  });

  it('un fallo al cargar permite reintentar', async () => {
    const api = new FakeSecurityApi();
    api.failNext = new AuthError(500, 'server_error', 'x');
    const { el, click } = await mount(api);
    expect(el.textContent).toContain('No se pudo cargar');
    await click((b) => b.textContent?.trim() === 'Reintentar');
    expect(el.querySelector('edu-mfa-section')).not.toBeNull();
  });
});
