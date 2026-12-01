import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { IconDirective } from '@coreui/icons-angular';

// Switch « Verified », commun aux cartes de la page Downloads, à la popup de zoom et à la page Issue.
// Purement visuel : l'appel API et le retour arrière en cas d'échec (via l'événement) sont au parent.
@Component({
  selector: 'app-verified-switch',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconDirective],
  templateUrl: './verified-switch.component.html',
  styleUrl: './verified-switch.component.scss'
})
export class VerifiedSwitchComponent {
  readonly inputId  = input.required<string>();
  readonly checked  = input(false);
  readonly disabled = input(false);
  /** Icône seule, en petit (cartes) ; le texte reste lu par les lecteurs d'écran. */
  readonly iconOnly = input(false);
  /** Switch agrandi (popup de zoom). */
  readonly large    = input(false);

  readonly toggled = output<Event>();
}
