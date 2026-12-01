import { Injectable, inject } from '@angular/core';
import { JUSTIFICATION_REPOSITORY } from '../../core/data/justification.repository';
import { ToastService } from '../../shared/components/toast/toast.service';
import { JustificationEvidence } from '../../shared/models/justification.model';
import { ApiError } from '../../core/data/api-error';

/**
 * Descarga de evidencias privadas. Pide el archivo al backend con el Bearer (cada llamada se reautoriza), lo guarda mediante una
 * URL de objeto TEMPORAL que se libera de inmediato y no conserva nada en el navegador. No hay enlaces directos al archivo.
 * En modo demo el repositorio mock entrega un marcador de texto (nunca un documento real).
 */
@Injectable({ providedIn: 'root' })
export class EvidenceDownloadService {
  private readonly repo = inject(JUSTIFICATION_REPOSITORY);
  private readonly toast = inject(ToastService);

  download(justificationId: string, evidence: JustificationEvidence): void {
    this.repo.downloadEvidence(justificationId, evidence.id).subscribe({
      next: (blob) => {
        const demo = blob.type.startsWith('text/plain');
        save(blob, demo ? `${evidence.original_filename}.txt` : evidence.original_filename);
        if (demo) this.toast.info('Evidencia demo', 'Se descargó un archivo de ejemplo, no el documento original.');
      },
      error: (e: unknown) =>
        this.toast.error(
          'No se pudo descargar la evidencia',
          e instanceof ApiError && (e.status === 403 || e.status === 404) ? 'No tienes acceso a este archivo o ya no existe.' : 'Inténtalo de nuevo.',
        ),
    });
  }
}

function save(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
