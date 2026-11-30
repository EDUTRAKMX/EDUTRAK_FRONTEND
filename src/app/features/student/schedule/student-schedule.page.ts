import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ScheduleViewComponent } from '../../schedule/schedule-view.component';

/**
 * Horario del Alumno. Desktop: Figma 159:1648 (calendario semanal). Mobile: Figma 183:11189 (lista por día). Reutiliza la vista
 * compartida: las franjas son las MISMAS que arma el Director y que ve el Profesor; el repositorio solo entrega las de las
 * materias en las que el alumno está inscrito. Solo lectura.
 */
@Component({
  selector: 'edu-student-schedule-page',
  imports: [ScheduleViewComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<edu-schedule-view role="student" />`,
})
export class StudentSchedulePage {}
