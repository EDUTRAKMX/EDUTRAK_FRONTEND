import { TestBed } from '@angular/core/testing';
import { Subject, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { JUSTIFICATION_REPOSITORY } from '../../core/data/justification.repository';
import { Justification } from '../../shared/models/justification.model';
import { JustificationDetailService } from './justification-detail.service';

const summary = { id: 'j1', evidence: [], reviews: [] } as unknown as Justification;
const full = { id: 'j1', evidence: [{ id: 'e1' }], reviews: [] } as unknown as Justification;

function setup(getById: (id: string) => unknown) {
  TestBed.configureTestingModule({ providers: [JustificationDetailService, { provide: JUSTIFICATION_REPOSITORY, useValue: { getById } }] });
  return TestBed.inject(JustificationDetailService);
}

describe('JustificationDetailService (D-J1)', () => {
  it('pide el detalle una sola vez por id y lo reutiliza', () => {
    const getById = vi.fn(() => of(full));
    const svc = setup(getById);
    svc.ensure('j1');
    svc.ensure('j1');
    expect(getById).toHaveBeenCalledTimes(1);
    expect(svc.merge(summary)).toBe(full);
  });

  it('no duplica la petición mientras está en curso y la cancela al destruirse', () => {
    const subject = new Subject<Justification>();
    const getById = vi.fn(() => subject);
    const svc = setup(getById);
    svc.ensure('j1');
    svc.ensure('j1');
    expect(getById).toHaveBeenCalledTimes(1);
    expect(subject.observed).toBe(true);
    svc.ngOnDestroy();
    expect(subject.observed).toBe(false);
  });

  it('un fallo se marca y se puede reintentar; el resumen se conserva', () => {
    const subject = new Subject<Justification>();
    const getById = vi.fn(() => subject);
    const svc = setup(getById);
    svc.ensure('j1');
    subject.error(new Error('x'));
    expect(svc.failed().has('j1')).toBe(true);
    expect(svc.merge(summary)).toBe(summary);
    svc.ensure('j1');
    expect(getById).toHaveBeenCalledTimes(2);
  });
});
