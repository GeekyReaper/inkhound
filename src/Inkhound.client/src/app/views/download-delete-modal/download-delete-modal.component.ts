import { Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, Subscription } from 'rxjs';
import {
  AlertComponent, ButtonCloseDirective, ButtonDirective, ModalBodyComponent, ModalComponent,
  ModalFooterComponent, ModalHeaderComponent, ModalTitleDirective, SpinnerComponent
} from '@coreui/angular';
import { DownloadIssueFile, DownloadItem, QBittorrentService } from '../../core/services/qbittorrent.service';
import { DownloadDeletion } from './download-deletion';

// Popup de confirmation de suppression d'un download (tout état), avec ses options « remove
// torrent », « ban » et suppression des fichiers d'issues. Partagée par la liste des downloads et la
// Quick Review.
@Component({
  selector: 'app-download-delete-modal',
  standalone: true,
  imports: [
    AlertComponent, ButtonDirective, ButtonCloseDirective, SpinnerComponent,
    ModalComponent, ModalHeaderComponent, ModalBodyComponent, ModalFooterComponent, ModalTitleDirective
  ],
  templateUrl: './download-delete-modal.component.html'
})
export class DownloadDeleteModalComponent {
  private qbService    = inject(QBittorrentService);
  readonly #destroyRef = inject(DestroyRef);

  /** Propose de supprimer les fichiers d'issues (page Downloads, pas la page Issue). */
  readonly withFiles = input(false);

  readonly deleted = output<DownloadDeletion>();

  readonly visible = signal(false);
  deleteTarget        = signal<DownloadItem | null>(null);
  deleteRemoveTorrent = signal(true);
  // Bannit le couple (issue, torrent) : les recherches Prowlarr suivantes le scoreront 0.
  deleteBan           = signal(true);
  deleteIssueFile     = signal(true);
  // Fichiers concernés (issue du download et issues du même torrent), chargés à l'ouverture.
  private readonly linkedFiles = signal<DownloadIssueFile[]>([]);
  loadingFiles        = signal(false);
  filesError          = signal<string | null>(null);
  private filesRequest?: Subscription;
  // Retirer le torrent supprime aussi les downloads jumeaux : leurs fichiers suivent alors.
  readonly filesToDelete = computed(() => {
    const files = this.linkedFiles();
    return this.deleteRemoveTorrent() ? files : files.filter(f => f.own);
  });
  readonly hasNotImportedFile = computed(() => this.filesToDelete().some(f => !f.imported));
  deleting            = signal(false);
  deleteError         = signal<string | null>(null);

  open(item: DownloadItem): void {
    this.deleteTarget.set(item);
    this.deleteRemoveTorrent.set(true);
    this.deleteBan.set(true);
    this.deleteIssueFile.set(true);
    this.deleteError.set(null);
    this.loadLinkedFiles(item);
    this.visible.set(true);
  }

  private loadLinkedFiles(item: DownloadItem): void {
    this.filesRequest?.unsubscribe();
    this.linkedFiles.set([]);
    this.filesError.set(null);
    this.loadingFiles.set(false);
    if (!this.withFiles()) return;

    this.loadingFiles.set(true);
    this.filesRequest = this.qbService.getDownloadFiles(item.id)
      .pipe(takeUntilDestroyed(this.#destroyRef), finalize(() => this.loadingFiles.set(false)))
      .subscribe({
        next:  files => this.linkedFiles.set(files),
        // Sans la liste, aucun fichier n'est supprimé : on ne détruit pas ce qu'on n'a pas montré.
        error: () => this.filesError.set('Could not list the issue files — they will be kept.')
      });
  }

  onVisibleChange(visible: boolean): void {
    if (!visible) this.close();
  }

  close(): void {
    this.visible.set(false);
    this.deleteTarget.set(null);
    this.deleteError.set(null);
  }

  confirmDelete(): void {
    const item = this.deleteTarget();
    if (!item || this.deleting() || this.loadingFiles()) return;

    const removeTorrent = this.deleteRemoveTorrent();
    const ban = this.deleteBan();
    const deleteFile = this.filesToDelete().length > 0 && this.deleteIssueFile();
    this.deleting.set(true);
    this.deleteError.set(null);
    this.qbService.deleteDownload(item.id, removeTorrent, ban, deleteFile)
      .pipe(takeUntilDestroyed(this.#destroyRef), finalize(() => this.deleting.set(false)))
      .subscribe({
        next: res => {
          const notices: string[] = [];
          if (removeTorrent && !res.torrentRemoved) {
            notices.push('Tracking removed. The torrent could not be removed from qBittorrent (service unavailable) — only this download was deleted.');
          } else if (res.torrentRemoved && res.deletedCount > 1) {
            notices.push(`Torrent removed from qBittorrent — ${res.deletedCount} downloads that shared it were deleted.`);
          }
          if (res.deletedFileCount > 1) notices.push(`${res.deletedFileCount} issue files deleted.`);
          if (res.fileErrors.length > 0) notices.push(`Files kept: ${res.fileErrors.join(' ; ')}`);
          this.close();
          this.deleted.emit({ itemId: item.id, notice: notices.length > 0 ? notices.join(' ') : null });
        },
        error: err => this.deleteError.set(err?.error?.message ?? 'Failed to delete download.')
      });
  }
}
