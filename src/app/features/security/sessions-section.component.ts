import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { SECURITY_API } from '../../core/security/security.api';
import { BadgeComponent } from '../../shared/components/badge/badge.component';
import { ButtonComponent } from '../../shared/components/button/button.component';
import { ConfirmDialogComponent } from '../../shared/components/dialog/confirm-dialog.component';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { SectionCardComponent } from '../../shared/components/section-card/section-card.component';
import { EmptyStateComponent } from '../../shared/components/state/empty-state.component';
import { ToastService } from '../../shared/components/toast/toast.service';
import { LucideLogOut, LucideMonitor, LucideSmartphone } from '../../shared/icons/lucide-icons';
import { SessionEntry } from '../../shared/models/security.model';
import { securityErrorMessage } from '../identity/auth-messages';

/**
 * Dispositivos con sesión abierta. Cada fila es un inicio de sesión (su `id` no cambia al renovar el token). Cerrar una sesión
 * ajena o todas las demás pide confirmación; la sesión actual solo se cierra con «Cerrar sesión» del menú.
 * Del dispositivo solo se muestra navegador, sistema y red aproximada (el servidor nunca entrega IP completa ni tokens).
 */
@Component({
  selector: 'edu-sessions-section',
  imports: [DatePipe, SectionCardComponent, BadgeComponent, ButtonComponent, IconComponent, ConfirmDialogComponent, EmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <edu-section-card title="Dispositivos y sesiones" subtitle="Sesiones abiertas con tu cuenta. Cierra las que no reconozcas.">
      @if (sessions().length === 0) {
        <edu-empty-state title="Sin sesiones que mostrar" description="No se pudo obtener la lista de sesiones o aún no hay ninguna." />
      } @else {
        <ul class="m-0 flex list-none flex-col gap-3 p-0" data-testid="sessions-list">
          @for (s of sessions(); track s.id) {
            <li class="flex flex-col gap-3 rounded-panel border border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between" [attr.data-current]="s.current">
              <div class="flex min-w-0 items-start gap-3">
                <span class="flex size-10 shrink-0 items-center justify-center rounded-panel bg-canvas text-ink">
                  <edu-icon [name]="s.device.kind === 'mobile' ? phoneIcon : desktopIcon" [size]="20" />
                </span>
                <div class="flex min-w-0 flex-col gap-[2px]">
                  <span class="flex flex-wrap items-center gap-2 text-[14px] font-semibold text-ink">
                    {{ s.device.browser }} en {{ s.device.os }}
                    @if (s.current) { <edu-badge tone="success">Este dispositivo</edu-badge> }
                  </span>
                  <span class="text-[12px] leading-4 text-muted">Red aproximada: {{ s.ip_hint }}</span>
                  <span class="text-[12px] leading-4 text-muted">
                    Inició {{ s.started_at | date: 'd MMM y, HH:mm' }} · Última actividad {{ s.last_active_at | date: 'd MMM y, HH:mm' }}
                  </span>
                  <span class="text-[12px] leading-4 text-muted">Vence {{ s.expires_at | date: 'd MMM y' }}</span>
                </div>
              </div>
              @if (!s.current) {
                <button eduButton variant="secondary" type="button" class="sm:!w-auto" [attr.aria-label]="'Cerrar la sesión de ' + s.device.browser + ' en ' + s.device.os" (click)="target.set(s)">
                  <edu-icon [name]="logoutIcon" [size]="16" /> Cerrar sesión
                </button>
              }
            </li>
          }
        </ul>
        @if (others() > 0) {
          <button eduButton variant="secondary" type="button" class="sm:!w-auto sm:self-start" data-testid="revoke-others" (click)="allOpen.set(true)">
            Cerrar todas las demás sesiones ({{ others() }})
          </button>
        }
      }
    </edu-section-card>

    <edu-confirm-dialog
      [open]="target() !== null"
      (openChange)="!$event && !busy() && target.set(null)"
      title="Cerrar sesión en ese dispositivo"
      message="Ese dispositivo tendrá que volver a iniciar sesión. Si no lo reconoces, cambia también tu contraseña."
      confirmLabel="Cerrar sesión"
      [busy]="busy()"
      (confirmed)="revokeOne()"
    />
    <edu-confirm-dialog
      [open]="allOpen()"
      (openChange)="!$event && !busy() && allOpen.set(false)"
      title="Cerrar las demás sesiones"
      message="Se cerrarán todas las sesiones salvo la de este dispositivo."
      confirmLabel="Cerrar todas"
      [busy]="busy()"
      (confirmed)="revokeAll()"
    />
  `,
})
export class SessionsSectionComponent {
  readonly sessions = input.required<readonly SessionEntry[]>();
  readonly changed = output<void>();

  private readonly api = inject(SECURITY_API);
  private readonly toast = inject(ToastService);

  protected readonly target = signal<SessionEntry | null>(null);
  protected readonly allOpen = signal(false);
  protected readonly busy = signal(false);

  protected readonly phoneIcon = LucideSmartphone;
  protected readonly desktopIcon = LucideMonitor;
  protected readonly logoutIcon = LucideLogOut;

  protected others(): number {
    return this.sessions().filter((s) => !s.current).length;
  }

  protected revokeOne(): void {
    const s = this.target();
    if (!s || this.busy()) return;
    this.busy.set(true);
    this.api.revokeSession(s.id).subscribe({
      next: () => this.done('Sesión cerrada', () => this.target.set(null)),
      error: (e: unknown) => this.failed(e, () => this.target.set(null)),
    });
  }

  protected revokeAll(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.api.revokeOtherSessions().subscribe({
      next: () => this.done('Se cerraron las demás sesiones', () => this.allOpen.set(false)),
      error: (e: unknown) => this.failed(e, () => this.allOpen.set(false)),
    });
  }

  private done(message: string, close: () => void): void {
    this.busy.set(false);
    close();
    this.toast.success(message);
    this.changed.emit();
  }

  private failed(error: unknown, close: () => void): void {
    this.busy.set(false);
    close();
    this.toast.error('No se pudo cerrar la sesión', securityErrorMessage(error));
    // Un 404 (la sesión ya no existe) también deja la lista desactualizada.
    this.changed.emit();
  }
}
