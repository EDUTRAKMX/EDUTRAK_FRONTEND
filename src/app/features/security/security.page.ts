import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { SECURITY_API } from '../../core/security/security.api';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../shared/components/state/empty-state.component';
import { LoadingStateComponent } from '../../shared/components/state/loading-state.component';
import { SecuritySummary, SessionEntry } from '../../shared/models/security.model';
import { MfaSectionComponent } from './mfa-section.component';
import { RecoveryOptionsSectionComponent } from './recovery-options-section.component';
import { SessionsSectionComponent } from './sessions-section.component';

/**
 * Seguridad de la propia cuenta, disponible para los 4 roles: verificación en dos pasos, dispositivos con sesión abierta y datos de
 * recuperación. Es la única pantalla alcanzable cuando la política exige MFA y aún no se activó (el resto de la API responde 403
 * `mfa_setup_required`).
 */
@Component({
  selector: 'edu-security-page',
  imports: [PageHeaderComponent, LoadingStateComponent, EmptyStateComponent, MfaSectionComponent, SessionsSectionComponent, RecoveryOptionsSectionComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-4 lg:gap-5">
      <edu-page-header title="Seguridad de la cuenta" subtitle="Protege tu acceso y revisa dónde está abierta tu sesión." />

      @if (motivo() === 'mfa-obligatorio' || (summary()?.mfa?.required_by_policy && !summary()?.mfa?.enabled)) {
        <p class="m-0 rounded-panel bg-warning-bg px-4 py-3 text-[13px] font-semibold leading-5 text-warning-fg" role="alert" data-testid="mfa-required-banner">
          Tu rol exige verificación en dos pasos. Actívala para seguir usando EDUTRAK.
        </p>
      }

      @if (loading() && !summary()) {
        <edu-loading-state label="Cargando la seguridad de tu cuenta…" />
      } @else if (error(); as message) {
        <edu-empty-state title="No se pudo cargar" [description]="message">
          <button type="button" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas" (click)="load()">Reintentar</button>
        </edu-empty-state>
      } @else if (summary(); as s) {
        <edu-mfa-section [summary]="s" (changed)="load()" />
        <edu-sessions-section [sessions]="sessions()" (changed)="load()" />
        <edu-recovery-options-section [summary]="s" (changed)="load()" />
      }
    </div>
  `,
})
export class SecurityPage {
  /** Query param `motivo` (enlazado por `withComponentInputBinding`). */
  readonly motivo = input<string | undefined>();

  private readonly api = inject(SECURITY_API);

  protected readonly summary = signal<SecuritySummary | null>(null);
  protected readonly sessions = signal<readonly SessionEntry[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({ summary: this.api.summary(), sessions: this.api.sessions() }).subscribe({
      next: ({ summary, sessions }) => {
        this.summary.set(summary);
        this.sessions.set(sessions);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set('Inténtalo de nuevo en unos segundos.');
      },
    });
  }
}
