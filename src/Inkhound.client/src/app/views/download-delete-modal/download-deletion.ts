export interface DownloadDeletion {
  /** Download dont la suppression a été demandée. */
  itemId: string;
  /** Compte rendu à afficher quand la suppression a eu des effets à signaler. */
  notice: string | null;
}
