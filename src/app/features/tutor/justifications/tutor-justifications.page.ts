import { ChangeDetectionStrategy, Component } from '@angular/core';
import { JustificationsBoardComponent } from '../../justifications/justifications-board.component';

/**
 * Justificantes del Tutor. Desktop: Figma 183:13667. Mobile: Figma 201:3761 + Status Sheet 201:3952 (bottom sheet «Razón
 * de la solicitud»). Reutiliza la bandeja compartida y el repositorio de la Fase 4: el tutor decide solo `PENDING_TUTOR`
 * de los grupos que tutora; aprobar pasa la solicitud a `PENDING_TEACHER` (NO justifica la falta: eso lo hace el
 * profesor); rechazar exige comentario y termina el flujo (`TUTOR_REJECTED`).
 */
@Component({
  selector: 'edu-tutor-justifications-page',
  imports: [JustificationsBoardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<edu-justifications-board stage="TUTOR" />`,
})
export class TutorJustificationsPage {}
