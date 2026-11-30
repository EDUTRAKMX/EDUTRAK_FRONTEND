import { ChangeDetectionStrategy, Component } from '@angular/core';
import { JustificationsBoardComponent } from '../../justifications/justifications-board.component';

/**
 * Justificantes del Profesor (Figma 131:3877 / 41:11418). La bandeja es la compartida con el Tutor: aquí decide la etapa
 * TEACHER (solo `PENDING_TEACHER` de sus asignaciones; aprobar pasa la falta ABSENT → JUSTIFIED).
 */
@Component({
  selector: 'edu-justifications-page',
  imports: [JustificationsBoardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<edu-justifications-board stage="TEACHER" />`,
})
export class JustificationsPage {}
