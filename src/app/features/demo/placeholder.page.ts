import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SectionCardComponent } from '../../shared/components/section-card/section-card.component';
import { EmptyStateComponent } from '../../shared/components/state/empty-state.component';

/**
 * Aviso para los destinos del menú que NO tienen pantalla (Director: Asignaciones de tutores, Analytics, Alertas y Auditoría; ver
 * docs/FRONTEND_HARDENING_REPORT.md). Es explícito sobre su estado para no presentarse como funcional.
 */
@Component({
  selector: 'edu-placeholder-page',
  imports: [SectionCardComponent, EmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <edu-section-card [title]="title()">
      <edu-empty-state
        title="Aún no disponible"
        description="Esta función no forma parte de la versión actual: no tiene diseño en Figma y/o su contrato con el backend está pendiente de definir. No hay datos que mostrar ni acciones disponibles."
      />
    </edu-section-card>
  `,
})
export class PlaceholderPage {
  /** Título tomado de `data.title` de la ruta. */
  readonly title = input<string>('Pantalla');
}
