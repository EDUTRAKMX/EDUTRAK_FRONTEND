import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ScheduleViewComponent } from '../../schedule/schedule-view.component';

/** Horario del Profesor (Figma 131:4809 / 176:583): vista compartida con el Alumno. */
@Component({
  selector: 'edu-professor-schedule-page',
  imports: [ScheduleViewComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<edu-schedule-view role="teacher" />`,
})
export class ProfessorSchedulePage {}
