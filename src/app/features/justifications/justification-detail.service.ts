import { Injectable, OnDestroy, inject, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { JUSTIFICATION_REPOSITORY } from '../../core/data/justification.repository';
import { Justification } from '../../shared/models/justification.model';

/**
 * Detalle de justificantes bajo demanda (D-J1). `GET /api/justifications` devuelve un resumen sin `evidence` ni `reviews`; el detalle
 * completo (`GET /api/justifications/{id}`) se pide SOLO cuando la persona abre o selecciona una solicitud, una sola vez por id
 * (caché y petición en curso compartidas), y la petición se cancela si el componente se destruye. Se provee por componente (no es
 * global): la caché muere con la pantalla y nunca atraviesa un cambio de usuario.
 */
@Injectable()
export class JustificationDetailService implements OnDestroy {
  private readonly repo = inject(JUSTIFICATION_REPOSITORY);
  private readonly cache = signal<ReadonlyMap<string, Justification>>(new Map());
  private readonly inflight = new Map<string, Subscription>();
  /** Ids cuya carga falló (se reintenta al volver a seleccionar). */
  readonly failed = signal<ReadonlySet<string>>(new Set());

  /** El detalle si ya se cargó; si no, el resumen recibido. Lee una señal: úsalo dentro de `computed`. */
  merge(summary: Justification): Justification {
    return this.cache().get(summary.id) ?? summary;
  }

  has(id: string): boolean {
    return this.cache().has(id);
  }

  ensure(id: string): void {
    if (this.cache().has(id) || this.inflight.has(id)) return;
    const sub = this.repo.getById(id).subscribe({
      next: (full) => {
        this.inflight.delete(id);
        this.cache.update((m) => new Map(m).set(id, full));
        this.failed.update((s) => { const n = new Set(s); n.delete(id); return n; });
      },
      error: () => {
        this.inflight.delete(id);
        this.failed.update((s) => new Set(s).add(id));
      },
    });
    this.inflight.set(id, sub);
  }

  /** Descarta lo cargado (tras una decisión o una recarga del listado). */
  invalidate(): void {
    this.cache.set(new Map());
  }

  ngOnDestroy(): void {
    for (const s of this.inflight.values()) s.unsubscribe();
    this.inflight.clear();
  }
}
