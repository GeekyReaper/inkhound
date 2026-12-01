namespace Inkhound.Core.Models;

/// <summary>
/// Bilan de la suppression d'un download. <c>Found</c> = false : download inconnu ;
/// <c>Error</c> non nul : suppression refusée, rien n'a été touché.
/// </summary>
public record DeleteDownloadResult(bool Found, string? Error)
{
    public bool TorrentRemoved { get; init; }

    /// <summary>Lignes retirées avec le download demandé (jumelles du torrent comprises).</summary>
    public int DeletedCount { get; init; }

    /// <summary>Bans réellement créés (les doublons d'un ban existant ne sont pas recréés).</summary>
    public int BanCount { get; init; }

    public int DeletedFileCount { get; init; }

    /// <summary>Fichiers d'issues restés en place alors que le torrent était déjà retiré.</summary>
    public IReadOnlyList<string> FileErrors { get; init; } = [];
}
