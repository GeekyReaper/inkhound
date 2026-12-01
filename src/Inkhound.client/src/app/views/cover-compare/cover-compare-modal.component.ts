import { ChangeDetectionStrategy, Component, inject, input, model, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  ButtonCloseDirective, ButtonDirective, ModalBodyComponent, ModalComponent, ModalFooterComponent,
  ModalHeaderComponent, ModalTitleDirective
} from '@coreui/angular';
import { IconDirective } from '@coreui/icons-angular';
import { ComparedCover } from './compared-cover';

// Couvertures en grand, côte à côte, avec leurs dimensions réelles. Partagée par la page Issue
// (app-cover-compare) et les cartes de la page Downloads. `link` (optionnel) ajoute un bouton de
// navigation : la modale est fermée avant de naviguer. Le contenu projeté s'ajoute au pied de la
// modale (switch « Verified » de la page Downloads).
@Component({
  selector: 'app-cover-compare-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ModalComponent, ModalHeaderComponent, ModalBodyComponent, ModalFooterComponent,
    ModalTitleDirective, ButtonCloseDirective, ButtonDirective, IconDirective
  ],
  templateUrl: './cover-compare-modal.component.html'
})
export class CoverCompareModalComponent {
  readonly covers    = input<ComparedCover[]>([]);
  readonly title     = input('');
  readonly visible   = model(false);
  readonly link      = input<unknown[] | null>(null);
  readonly linkLabel = input('Details');
  /** `static` : ni le clic extérieur ni Échap ne ferment la popup. */
  readonly backdrop  = input<true | 'static'>(true);
  /** Texte affiché quand il n'y a aucune image. */
  readonly emptyMessage = input('No cover');
  /** Affiche le pied de modale pour le contenu projeté, même sans `link`. */
  readonly hasFooterContent = input(false);

  private readonly router = inject(Router);

  // Clés (url) dont le grand format a échoué → repli sur la vignette.
  private readonly failed = signal<ReadonlySet<string>>(new Set());
  // Dimensions réelles de chaque image affichée en grand, lues au chargement.
  readonly sizes = signal<Record<string, string>>({});

  largeSrc(cover: ComparedCover): string {
    return this.failed().has(cover.largeUrl) ? cover.thumbUrl : cover.largeUrl;
  }

  onLargeError(cover: ComparedCover): void {
    if (cover.largeUrl === cover.thumbUrl || this.failed().has(cover.largeUrl)) return;
    this.failed.update(set => new Set(set).add(cover.largeUrl));
  }

  onLargeLoad(cover: ComparedCover, event: Event): void {
    const img = event.target as HTMLImageElement;
    this.sizes.update(s => ({ ...s, [this.largeSrc(cover)]: `${img.naturalWidth} × ${img.naturalHeight} px` }));
  }

  followLink(): void {
    const link = this.link();
    if (!link) return;
    this.visible.set(false);
    this.router.navigate(link);
  }
}
