import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { VolumeImage } from '../../core/services/volume.service';
import { comparedCovers } from './compared-cover';
import { CoverCompareModalComponent } from './cover-compare-modal.component';

// Couvertures d'un album côte à côte : image de la source et première page capturée sur le fichier.
// Un clic les affiche en grand (app-cover-compare-modal). Les images gardent leur ratio d'origine
// (aucun recadrage), sinon la comparaison serait faussée. N'affiche que ce qui existe ; sans aucune
// image, un cadre « No cover ». Le contenu projeté s'ajoute au pied de la popup.
@Component({
  selector: 'app-cover-compare',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CoverCompareModalComponent],
  templateUrl: './cover-compare.component.html'
})
export class CoverCompareComponent {
  readonly source  = input<VolumeImage | null>(null);
  readonly fileUrl = input<string | null>(null);
  readonly title   = input('');
  /** Affiche le pied de la popup pour le contenu projeté. */
  readonly hasFooterContent = input(false);

  readonly modalVisible = signal(false);

  readonly covers = computed(() => comparedCovers(this.source(), this.fileUrl()));

  close(): void {
    this.modalVisible.set(false);
  }
}
