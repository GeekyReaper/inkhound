
using Foundation.Core.Interface;

namespace Inkhound.Core.Models;

public class RematchVolumeJobParameters : IJobParameters
{
    public Guid VolumeId { get; set; }
    public string Source { get; set; } = string.Empty;
    public string SourceId { get; set; } = string.Empty;

    // Étapes optionnelles — toutes activées par défaut. Utilisé par "Refresh" (popup à cases à
    // cocher, cf. VolumeController.Refresh) pour n'exécuter qu'un sous-ensemble des étapes ;
    // "Rematch" (changement de série via recherche libre) laisse toujours les 4 valeurs par défaut.
    public bool SyncFromSource { get; set; } = true;
    public bool RecalculateStatistics { get; set; } = true;
    public bool RegenerateComicInfo { get; set; } = true;
    public bool ScanKavita { get; set; } = true;

    // true si lancé depuis "Refresh" (LaunchJobRefreshVolume, même source déjà associée) — pilote
    // uniquement le libellé du Job ("Refresh — {titre}" au lieu de "Rematch — {titre}"), aucune
    // différence de comportement.
    public bool IsRefresh { get; set; } = false;

    // true = mode "NEW issues only" de la popup Refresh : on synchronise la metadata Volume/Serie
    // puis on ne récupère (endpoint détail par issue/album) QUE les ids source encore inconnus en
    // base, insérés en MISSING ; les issues déjà connues ne sont pas touchées (pas de maj metadata,
    // pas de renumérotation, pas de suppression d'orphelins). Les stats du volume sont recalculées
    // à la fin. false (défaut, seul cas pour le Rematch changement de série) = comportement complet
    // historique. N'a d'effet que si SyncFromSource == true.
    public bool SyncNewIssuesOnly { get; set; } = false;

    // true = radio "NEW only" sous la case "Regenerate ComicInfo.xml" de la popup Refresh : ne
    // (ré)injecte le ComicInfo.xml que dans les CBZ qui n'en contiennent pas encore (issues
    // sideloadées via torrent / import manuel), plus les renommages de fichier toujours effectués.
    // false (défaut, Rematch inclus) = réécrit ComicInfo.xml dans toutes les issues DOWNLOADED
    // (nécessaire quand la metadata du volume a changé). N'a d'effet que si RegenerateComicInfo.
    public bool RegenerateComicInfoNewOnly { get; set; } = false;

    // true = case "Check files" de la popup Refresh (exécutée avant Recalculate statistics) : pour
    // chaque issue DOWNLOADED ayant un CbzFilename — (1) fichier absent du disque → l'issue repasse
    // MISSING (reset complet, cf. ClearIssueDownloadState + suppression des IssueDownload) ;
    // (2) fichier présent jamais analysé → analyse CBZ ; (3) fichier présent déjà analysé mais dont
    // le SHA-256 courant diffère de AnalysisFileHash → ré-analyse. false (défaut, Rematch inclus).
    public bool CheckFiles { get; set; } = false;

    // true = case "Capture first page" de la popup Refresh : enregistre la première page de chaque
    // CBZ comme couverture de l'issue. MissingOnly (radio, défaut) : seulement les issues sans
    // vignette ; false = toutes les issues DOWNLOADED.
    public bool CaptureFirstPage { get; set; } = false;
    public bool CaptureFirstPageMissingOnly { get; set; } = true;

    // true = volume manuel (aucune source) rafraîchi uniquement pour la capture : ni sync, ni
    // renommage, ni autre étape.
    public bool CaptureOnly { get; set; } = false;

    public bool IsValid(out List<string> errors)
    {
        errors = new List<string>();
        if (VolumeId == Guid.Empty)
            errors.Add("VolumeId cannot be empty.");
        if (SyncFromSource && string.IsNullOrWhiteSpace(Source))
            errors.Add("Source cannot be empty.");
        if (SyncFromSource && string.IsNullOrWhiteSpace(SourceId))
            errors.Add("SourceId cannot be empty.");
        return errors.Count == 0;
    }
}
