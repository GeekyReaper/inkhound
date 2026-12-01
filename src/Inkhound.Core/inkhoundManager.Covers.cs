using Foundation.Core.Model;
using Inkhound.Core.ComicArchiveGenerator;
using Inkhound.Core.Models;
using Microsoft.EntityFrameworkCore;

namespace Inkhound.Core;

// Couvertures locales des albums (première page du fichier) — le stockage est dans
// ArchiveService.Covers.cs.
public partial class InkhoundManager
{
    // Supprime les vignettes devenues inutiles d'une issue : toutes sauf celle que porte
    // LocalCoverPath. À appeler APRÈS persistance de l'issue, pour ne jamais laisser la base pointer
    // vers un fichier supprimé si la sauvegarde échoue.
    private void PruneIssueCovers(Issue issue) =>
        GetService<ArchiveService, ArchiveOption>()
            .DeleteIssueCovers(issue.VolumeId, issue.Id, issue.LocalCoverPath);

    private void DeleteVolumeCovers(Guid volumeId) =>
        GetService<ArchiveService, ArchiveOption>().DeleteVolumeCovers(volumeId);

    // Étape "Capture first page" du Refresh : crée la couverture des issues téléchargées (toutes
    // catégories) à partir de leur CBZ. missingOnly : ignore les issues dont la vignette existe déjà.
    // Retourne false si au moins un album n'a pas pu être traité.
    private async Task<bool> CaptureVolumeCoversAsync(JobContext job, Guid volumeId, bool missingOnly)
    {
        var ctx = GetDb();
        var volume = await ctx.Volumes.FindAsync(volumeId);
        if (volume is null) { JobSendTrace("[Covers] Volume not found", ETraceLevel.ERROR); return false; }

        var library = await ctx.Libraries.FindAsync(volume.LibraryId);
        if (library is null) { JobSendTrace("[Covers] Library not found", ETraceLevel.ERROR); return false; }

        var archiveService = GetService<ArchiveService, ArchiveOption>();
        var issues = await ctx.Issues
            .Where(i => i.VolumeId == volumeId && i.Status == IssueStatus.DOWNLOADED && i.CbzFilename != null)
            .ToListAsync();
        if (missingOnly)
            issues = issues.Where(i => !archiveService.CoverExists(i.LocalCoverPath)).ToList();

        JobSendTrace($"[Covers] {issues.Count} cover(s) to capture for {volume.Title}");
        job.Progress.Reset();
        job.CallbackHandler.UpdateTotal(issues.Count);

        var seriesFolder = ArchiveService.GetPath(volume, library);
        var (captured, failed) = (0, 0);
        foreach (var issue in issues)
        {
            // Mêmes deux chemins candidats que CheckVolumeFilesAsync.
            var cbzPath = new[]
                {
                    ArchiveService.GetPath(issue, volume, library),
                    Path.Combine(seriesFolder, issue.CbzFilename!)
                }
                .Distinct()
                .FirstOrDefault(File.Exists);

            var coverPath = cbzPath is null
                ? null
                : await archiveService.SaveCoverFromCbzAsync(cbzPath, volume.Id, issue.Id);

            if (coverPath is null)
            {
                JobSendTrace(cbzPath is null
                    ? $"[Covers] #{issue.IssueNumber} '{issue.CbzFilename}' — CBZ file not found"
                    : $"[Covers] #{issue.IssueNumber} — no cover could be captured", ETraceLevel.WARNING);
                failed++;
            }
            else
            {
                issue.LocalCoverPath = coverPath;
                await ctx.SaveChangesAsync();
                PruneIssueCovers(issue);
                OnDataUpdated?.Invoke(UpdatedData.CreateUpdatedData<Issue>(issue.Id));
                captured++;
            }

            job.Progress.Increment(coverPath is not null);
            job.CallbackHandler.Callback(job.Progress);
        }

        JobSendTrace($"[Covers] Done — {captured} captured, {failed} failed");
        return failed == 0;
    }
}
