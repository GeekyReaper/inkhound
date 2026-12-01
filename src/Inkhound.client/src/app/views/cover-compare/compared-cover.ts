import { VolumeImage } from '../../core/services/volume.service';

export interface ComparedCover {
  key: 'source' | 'file';
  label: string;
  thumbUrl: string;
  largeUrl: string;
}

// Couvertures disponibles d'un album : image de la source puis première page capturée sur le
// fichier. Seules celles qui existent sont retournées.
export function comparedCovers(source: VolumeImage | null, fileUrl: string | null): ComparedCover[] {
  const covers: ComparedCover[] = [];

  const thumb = source?.smallUrl ?? source?.thumbUrl;
  if (thumb) {
    const large = source?.originalUrl ?? source?.superUrl ?? source?.screenLargeUrl
      ?? source?.screenUrl ?? source?.mediumUrl ?? thumb;
    covers.push({ key: 'source', label: 'Source', thumbUrl: thumb, largeUrl: large });
  }

  if (fileUrl) covers.push({ key: 'file', label: 'Captured', thumbUrl: fileUrl, largeUrl: fileUrl });

  return covers;
}
