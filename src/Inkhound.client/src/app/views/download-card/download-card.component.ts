import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BadgeComponent, CardBodyComponent, CardComponent } from '@coreui/angular';
import { IconDirective } from '@coreui/icons-angular';
import { DownloadItem } from '../../core/services/qbittorrent.service';
import { downloadStatusColor } from '../../core/util/download-format';

// Vignette d'un téléchargement : couverture de l'issue, titre du volume + numéro, début du nom du
// torrent, et badge de statut en surimpression. Utilisée par la carte « Downloads » du Dashboard
// et sa sous-page (bloqués puis en cours) — même gabarit que les cartes « Most
// wanted » juste au-dessus, pour que le tableau de bord se lise d'un seul coup d'œil.
// Le contenu projeté s'ajoute au pied de la carte : app-download-list (page Downloads) y place la
// progression et les actions.
@Component({
  selector: 'app-download-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CardComponent, CardBodyComponent, BadgeComponent, RouterLink, IconDirective],
  templateUrl: './download-card.component.html'
})
export class DownloadCardComponent {
  readonly item = input.required<DownloadItem>();

  /** Ajoute le titre de l'issue sous celui du volume. */
  readonly showIssueTitle = input(false);

  /** Nom du torrent en entier, sur plusieurs lignes, au lieu d'une ligne tronquée. */
  readonly fullTorrentName = input(false);

  /** Un clic sur la couverture émet `zoom` au lieu de suivre le lien de la carte. */
  readonly zoomable = input(false);
  readonly zoom = output<void>();

  readonly cover = computed(() => this.item().coverUrl);

  /** Download validé à la main : cadre vert et bandeau « Verified » au pied de la couverture. */
  readonly verified = computed(() => this.item().verifiedAt !== null);

  // Titre affiché : celui du volume, à défaut le nom du torrent (download orphelin).
  readonly title = computed(() => this.item().volumeTitle ?? this.item().torrentTitle);

  // Lien vers la page de l'issue — null si volume/library inconnus (entité supprimée entre-temps) :
  // la carte reste affichée, simplement non cliquable.
  readonly link = computed<unknown[] | null>(() => {
    const i = this.item();
    return i.volumeId && i.libraryId
      ? ['/library', i.libraryId, 'volume', i.volumeId, 'issue', i.issueId]
      : null;
  });

  onCoverClick(event: Event): void {
    if (!this.zoomable()) return;
    event.stopPropagation();
    this.zoom.emit();
  }

  // Un téléchargement bloqué est une alerte : rouge, plutôt que l'orange générique du statut.
  readonly badgeColor = computed(() =>
    this.item().status === 'Stalled' ? 'danger' : downloadStatusColor(this.item().status));
}
