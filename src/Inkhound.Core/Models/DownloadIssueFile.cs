namespace Inkhound.Core.Models;

/// <summary>
/// Fichier d'issue qu'une suppression de download peut emporter. <c>Own</c> : issue du download
/// demandé (sinon issue d'une jumelle partageant le torrent) ; <c>Imported</c> : le download de
/// cette issue est terminé, le fichier est a priori le sien.
/// </summary>
public record DownloadIssueFile(Guid IssueId, int IssueNumber, string FileName, bool Own, bool Imported);
