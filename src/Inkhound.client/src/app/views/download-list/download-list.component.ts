import { Component, computed, DestroyRef, inject, input, linkedSignal, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, Subscription, timer } from 'rxjs';
import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  AlertComponent, BadgeComponent, ButtonCloseDirective, ButtonDirective,
  FormControlDirective, FormLabelDirective,
  ModalBodyComponent, ModalComponent, ModalFooterComponent, ModalHeaderComponent, ModalTitleDirective,
  ProgressBarComponent, ProgressComponent,
  ColComponent, RowComponent, SpinnerComponent, TableDirective
} from '@coreui/angular';
import { IconDirective } from '@coreui/icons-angular';
import { DownloadItem, QBittorrentService } from '../../core/services/qbittorrent.service';
import {
  canProcess, downloadIssueLink, downloadStatusColor, downloadTitle, formatAdded, formatEta, formatSize, formatSpeed
} from '../../core/util/download-format';
import { DownloadDeleteModalComponent } from '../download-delete-modal/download-delete-modal.component';
import { DownloadDeletion } from '../download-delete-modal/download-deletion';
import { DownloadCardComponent } from '../download-card/download-card.component';
import { comparedCovers } from '../cover-compare/compared-cover';
import { CoverCompareModalComponent } from '../cover-compare/cover-compare-modal.component';
import { VerifiedSwitchComponent } from '../verified-switch/verified-switch.component';

// Délai après une validation, avant de recharger la liste et de refermer la popup de zoom : le
// temps de voir le switch passer au vert.
const VERIFIED_DELAY_MS = 800;

// Liste des téléchargements (tableau ou grille de cartes) et ses actions (process / correction de hash / suppression avec ses
// options « remove torrent » et « ban »), partagé par la page Downloads et la page Issue : une
// seule implémentation du rendu, de la carte mobile et du flux de suppression.
// Le parent garde ce qui lui est propre (filtres, pagination, polling, chargement) et réagit à
// `changed` pour recharger ses données.
@Component({
  selector: 'app-download-list',
  standalone: true,
  imports: [
    TableDirective, BadgeComponent, ButtonDirective, SpinnerComponent, AlertComponent,
    ProgressComponent, ProgressBarComponent, DecimalPipe, IconDirective, RouterLink,
    ModalComponent, ModalHeaderComponent, ModalBodyComponent, ModalFooterComponent,
    ModalTitleDirective, ButtonCloseDirective, FormControlDirective, FormLabelDirective,
    NgTemplateOutlet, RowComponent, ColComponent, DownloadCardComponent, CoverCompareModalComponent,
    VerifiedSwitchComponent, DownloadDeleteModalComponent
  ],
  templateUrl: './download-list.component.html',
  styleUrl: './download-list.component.scss'
})
export class DownloadListComponent {
  private qbService    = inject(QBittorrentService);
  readonly #destroyRef = inject(DestroyRef);

  readonly items = input.required<DownloadItem[]>();

  /** `table` (page Issue) ou `cards` : grille de vignettes avec la couverture (page Downloads). */
  readonly layout = input<'table' | 'cards'>('table');

  /** Masquer la colonne « Volume / Issue » — inutile quand la page porte déjà ce contexte (page Issue). */
  readonly showVolume = input(true);

  /** Une ligne a été supprimée / traitée / corrigée : le parent doit recharger sa liste. */
  readonly changed = output<void>();

  processingIds = signal<Set<string>>(new Set());

  // --- Validation manuelle des downloads terminés (mode cartes) ---
  verifyingIds = signal<Set<string>>(new Set());
  verifyError  = signal<string | null>(null);
  // Fins de validation en attente, par download : plusieurs cartes peuvent être validées de suite.
  private readonly pendingVerified = new Map<string, Subscription>();
  // État renvoyé par le serveur, affiché sans attendre le rechargement ; vidé dès que le parent
  // fournit une nouvelle liste.
  private readonly localUpdates = linkedSignal<DownloadItem[], ReadonlyMap<string, DownloadItem>>({
    source: () => this.items(),
    computation: () => new Map()
  });
  readonly cardItems = computed(() => this.items().map(i => this.localUpdates().get(i.id) ?? i));

  // --- Modale « Fix download » (ligne NotFound : corriger le hash orphelin) ---
  editModalVisible = signal(false);
  editingItem      = signal<DownloadItem | null>(null);
  editHashInput    = signal('');
  editSaving       = signal(false);
  editError        = signal<string | null>(null);

  // Compte rendu de la dernière suppression (popup app-download-delete-modal).
  deleteNotice        = signal<string | null>(null);
  private readonly deleteModal = viewChild.required(DownloadDeleteModalComponent);

  // Helpers de formatage partagés (core/util/download-format.ts).
  readonly statusBadgeColor = downloadStatusColor;
  readonly formatSpeed = formatSpeed;
  readonly formatEta = formatEta;
  readonly formatSize = formatSize;
  readonly formatAdded = formatAdded;
  readonly canProcess = canProcess;

  // --- Comparatif des couvertures en grand (mode cartes) ---
  // Copie de l'item au clic : le poll de la page remplace `items` toutes les 10 s.
  zoomedItem = signal<DownloadItem | null>(null);

  readonly zoomCovers = computed(() => {
    const item = this.zoomedItem();
    return item ? comparedCovers(item.sourceImage, item.localCoverUrl) : [];
  });

  readonly zoomTitle = computed(() => {
    const item = this.zoomedItem();
    return item ? downloadTitle(item) : '';
  });

  readonly zoomLink = computed(() => {
    const item = this.zoomedItem();
    return item ? downloadIssueLink(item) : null;
  });

  processOne(item: DownloadItem): void {
    if (this.processingIds().has(item.id)) return;
    this.processingIds.update(ids => new Set(ids).add(item.id));
    this.qbService.processDownload(item.id)
      .pipe(
        takeUntilDestroyed(this.#destroyRef),
        finalize(() => this.processingIds.update(ids => {
          const next = new Set(ids);
          next.delete(item.id);
          return next;
        }))
      )
      .subscribe({ next: () => {}, error: () => {} });
  }

  setVerified(item: DownloadItem, event: Event): void {
    const toggle = event.target as HTMLInputElement;
    const verified = toggle.checked;
    if (this.verifyingIds().has(item.id)) return;

    // Un nouveau clic pendant le délai annule la fin de validation programmée.
    this.pendingVerified.get(item.id)?.unsubscribe();
    this.pendingVerified.delete(item.id);
    this.verifyingIds.update(ids => new Set(ids).add(item.id));
    this.verifyError.set(null);
    this.qbService.setDownloadVerified(item.id, verified)
      .pipe(
        takeUntilDestroyed(this.#destroyRef),
        finalize(() => this.verifyingIds.update(ids => {
          const next = new Set(ids);
          next.delete(item.id);
          return next;
        }))
      )
      .subscribe({
        next: updated => {
          this.localUpdates.update(map => new Map(map).set(updated.id, updated));
          // La popup travaille sur une copie : sans cette mise à jour son switch resterait figé.
          if (this.zoomedItem()?.id === updated.id) this.zoomedItem.set(updated);

          // Une validation attend avant de prendre effet, une dévalidation est immédiate (et
          // laisse la popup ouverte).
          if (verified) {
            this.finishVerificationLater(updated.id);
          } else {
            this.changed.emit();
          }
        },
        error: err => {
          // Le navigateur a déjà basculé le switch : on revient à l'état réel.
          toggle.checked = !verified;
          this.verifyError.set(err?.error?.message ?? 'Failed to update the download.');
        }
      });
  }

  // `changed` n'est émis qu'à la fin du délai : le rechargement du parent peut retirer la carte, et
  // détruire la liste (popup comprise) si c'était la dernière de la page.
  private finishVerificationLater(itemId: string): void {
    this.pendingVerified.set(itemId, timer(VERIFIED_DELAY_MS)
      .pipe(takeUntilDestroyed(this.#destroyRef))
      .subscribe(() => {
        this.pendingVerified.delete(itemId);
        if (this.zoomedItem()?.id === itemId) this.zoomedItem.set(null);
        this.changed.emit();
      }));
  }

  // --- Modale « Fix download » ---

  openEditModal(item: DownloadItem): void {
    this.editingItem.set(item);
    this.editHashInput.set('');
    this.editError.set(null);
    this.editModalVisible.set(true);
  }

  onEditModalVisibleChange(visible: boolean): void {
    if (!visible) this.closeEditModal();
  }

  closeEditModal(): void {
    this.editModalVisible.set(false);
    this.editingItem.set(null);
    this.editHashInput.set('');
    this.editError.set(null);
  }

  saveHash(): void {
    const item = this.editingItem();
    const hash = this.editHashInput().trim();
    if (!item || !hash || this.editSaving()) return;

    this.editSaving.set(true);
    this.editError.set(null);
    this.qbService.updateDownloadHash(item.id, hash)
      .pipe(takeUntilDestroyed(this.#destroyRef), finalize(() => this.editSaving.set(false)))
      .subscribe({
        next:  () => { this.closeEditModal(); this.changed.emit(); },
        error: err => this.editError.set(err?.error?.message ?? 'Failed to update hash.')
      });
  }

  // --- Suppression ---

  requestDelete(item: DownloadItem): void {
    this.deleteNotice.set(null);
    this.deleteModal().open(item);
  }

  onDeleted(deletion: DownloadDeletion): void {
    this.deleteNotice.set(deletion.notice);
    this.changed.emit();
  }

  dismissNotice(): void {
    this.deleteNotice.set(null);
  }
}
