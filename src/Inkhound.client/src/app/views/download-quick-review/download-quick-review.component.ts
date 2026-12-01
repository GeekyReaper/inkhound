import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, Subscription, timer } from 'rxjs';
import { ButtonDirective, SpinnerComponent } from '@coreui/angular';
import { IconDirective } from '@coreui/icons-angular';
import { DownloadItem, QBittorrentService } from '../../core/services/qbittorrent.service';
import { downloadIssueLink, downloadTitle } from '../../core/util/download-format';
import { comparedCovers } from '../cover-compare/compared-cover';
import { CoverCompareModalComponent } from '../cover-compare/cover-compare-modal.component';
import { DownloadDeleteModalComponent } from '../download-delete-modal/download-delete-modal.component';
import { DownloadDeletion } from '../download-delete-modal/download-deletion';

// Temps d'affichage de la validation avant de passer au download suivant.
const VERIFIED_DELAY_MS = 800;
// Taille de la file chargée d'un coup ; une fois vidée, elle est rechargée.
const QUEUE_SIZE = 500;

// Revue rapide des downloads terminés non vérifiés, un à la fois : comparaison des couvertures,
// validation ou suppression, navigation entre les downloads.
@Component({
  selector: 'app-download-quick-review',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ButtonDirective, SpinnerComponent, IconDirective,
    CoverCompareModalComponent, DownloadDeleteModalComponent
  ],
  templateUrl: './download-quick-review.component.html'
})
export class DownloadQuickReviewComponent {
  private qbService    = inject(QBittorrentService);
  readonly #destroyRef = inject(DestroyRef);

  /** La revue est refermée : la liste de la page doit être rechargée. */
  readonly closed = output<void>();

  readonly visible = signal(false);
  private readonly queue = signal<DownloadItem[]>([]);
  readonly index   = signal(0);
  readonly count   = computed(() => this.queue().length);
  readonly current = computed<DownloadItem | null>(() => this.queue()[this.index()] ?? null);

  readonly loading = signal(false);
  readonly error   = signal<string | null>(null);
  readonly notice  = signal<string | null>(null);
  // Vrai de la demande de validation jusqu'au passage au suivant : les actions sont bloquées.
  readonly verifying = signal(false);

  private readonly deleteModal = viewChild.required(DownloadDeleteModalComponent);
  private loadRequest?: Subscription;
  private pendingAdvance?: Subscription;

  readonly covers = computed(() => {
    const item = this.current();
    return item ? comparedCovers(item.sourceImage, item.localCoverUrl) : [];
  });

  readonly title = computed(() => {
    const item = this.current();
    return item ? `${this.index() + 1} / ${this.count()} — ${downloadTitle(item)}` : 'Quick Review';
  });

  readonly link = computed(() => {
    const item = this.current();
    return item ? downloadIssueLink(item) : null;
  });

  readonly emptyMessage = computed(() => {
    if (this.loading()) return 'Loading…';
    if (this.error()) return '';
    return this.current() ? 'No cover available for this download.' : 'Nothing left to review.';
  });

  open(): void {
    this.pendingAdvance?.unsubscribe();
    this.queue.set([]);
    this.index.set(0);
    this.notice.set(null);
    this.verifying.set(false);
    this.visible.set(true);
    this.load([]);
  }

  onVisibleChange(visible: boolean): void {
    if (visible || !this.visible()) return;
    this.visible.set(false);
    this.pendingAdvance?.unsubscribe();
    this.loadRequest?.unsubscribe();
    this.closed.emit();
  }

  previous(): void {
    this.move(-1);
  }

  next(): void {
    this.move(1);
  }

  private move(step: number): void {
    const target = this.index() + step;
    if (this.verifying() || target < 0 || target >= this.count()) return;
    this.error.set(null);
    this.index.set(target);
  }

  verify(): void {
    const item = this.current();
    if (!item || this.verifying()) return;

    this.verifying.set(true);
    this.error.set(null);
    this.notice.set(null);
    this.qbService.setDownloadVerified(item.id, true)
      .pipe(takeUntilDestroyed(this.#destroyRef))
      .subscribe({
        next: updated => {
          this.queue.update(list => list.map(i => i.id === updated.id ? updated : i));
          this.pendingAdvance = timer(VERIFIED_DELAY_MS)
            .pipe(takeUntilDestroyed(this.#destroyRef))
            .subscribe(() => this.removeVerified(updated.id));
        },
        error: err => {
          this.verifying.set(false);
          this.error.set(err?.error?.message ?? 'Failed to update the download.');
        }
      });
  }

  // Retirer le download validé fait glisser le suivant à sa place. Après le dernier, on revient au
  // début : il ne reste alors que ceux qui ont été passés.
  private removeVerified(itemId: string): void {
    this.verifying.set(false);
    this.queue.update(list => list.filter(i => i.id !== itemId));
    if (this.index() >= this.count()) this.index.set(0);
    if (this.count() === 0) this.load([]);
  }

  requestDelete(): void {
    const item = this.current();
    if (!item || this.verifying()) return;
    this.notice.set(null);
    this.deleteModal().open(item);
  }

  // Une suppression peut emporter d'autres downloads (même torrent, même issue) : la file est
  // rechargée, et on reprend au premier survivant à partir de la position courante.
  onDeleted(deletion: DownloadDeletion): void {
    this.notice.set(deletion.notice);
    const following = this.queue().slice(this.index())
      .map(i => i.id)
      .filter(id => id !== deletion.itemId);
    this.queue.set([]);
    this.load(following);
  }

  private load(preferredIds: string[]): void {
    const previousIndex = this.index();
    this.loadRequest?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.loadRequest = this.qbService.getDownloads(['Done'], 1, QUEUE_SIZE, false)
      .pipe(takeUntilDestroyed(this.#destroyRef), finalize(() => this.loading.set(false)))
      .subscribe({
        next: result => {
          const items = result.items;
          const survivor = preferredIds
            .map(id => items.findIndex(i => i.id === id))
            .find(position => position >= 0);
          this.index.set(survivor ?? Math.max(0, Math.min(previousIndex, items.length - 1)));
          this.queue.set(items);
        },
        error: () => this.error.set('Could not load the downloads to review.')
      });
  }
}
