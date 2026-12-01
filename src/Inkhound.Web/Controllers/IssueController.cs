using Inkhound.Core;
using Inkhound.Core.Models;
using Inkhound.Core.Sources;
using Inkhound.Web.Controllers.Dtos;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Inkhound.Web.Controllers;

[ApiController]
[Route("api/volumes/{volumeId:guid}/issues")]
[Authorize]
public class IssueController(InkhoundManager manager) : ControllerBase
{
    private record IssueDto(
        Guid Id,
        Guid VolumeId,
        string SourceId,
        int IssueNumber,
        IssueCategory Category,
        string? Title,
        int? Year,
        string? Description,
        IssueStatus Status,
        List<VolumeAuthor> Authors,
        VolumeImage? Image,
        string? LocalCoverUrl,
        DateTime? VerifiedAt,
        string? CbzFilename,
        DateTime? PublishedAt,
        string? Ean,
        string? Collection,
        string? Publisher,
        string? LegalDepositDate,
        int? OfficialPageCount,
        string? Genre,
        double? CommunityRating,
        int? CommunityRatingCount,
        int? AnalysisScore,
        string? AnalysisScoreBand,
        string? AnalysisDominantImageFormat,
        int? AnalysisDominantResolutionWidth,
        int? AnalysisDominantResolutionHeight,
        int? AnalysisPageCount,
        bool? AnalysisHasComicInfo,
        double? AnalysisZipCompressionPercent,
        long? AnalysisFileSizeBytes,
        double? AnalysisAveragePageSizeBytes,
        string? AnalysisFileHash,
        DateTime? AnalyzedAt);

    // VerifiedAt n'a de sens que pour un album dont le fichier est là.
    private static IssueDto ToDto(Issue i, IReadOnlyDictionary<Guid, DateTime> verifiedDates)
        => new(i.Id, i.VolumeId, i.SourceId, i.IssueNumber, i.Category, i.Title, i.Year,
               i.Description, i.Status, i.Authors, i.Image,
               i.LocalCoverPath is { Length: > 0 } cover ? $"/images/{cover}" : null,
               i.Status == IssueStatus.DOWNLOADED && verifiedDates.TryGetValue(i.Id, out var verifiedAt)
                   ? verifiedAt : null,
               i.CbzFilename, i.PublishedAt,
               i.Ean, i.Collection, i.Publisher, i.LegalDepositDate,
               i.OfficialPageCount, i.Genre, i.CommunityRating, i.CommunityRatingCount,
               i.AnalysisScore, i.AnalysisScoreBand, i.AnalysisDominantImageFormat,
               i.AnalysisDominantResolutionWidth, i.AnalysisDominantResolutionHeight,
               i.AnalysisPageCount, i.AnalysisHasComicInfo, i.AnalysisZipCompressionPercent,
               i.AnalysisFileSizeBytes, i.AnalysisAveragePageSizeBytes,
               i.AnalysisFileHash, i.AnalyzedAt);

    private record SourceIssueDto(
        string SourceId, string Source, string? Name, string IssueNumber,
        DateTime? CoverDate, string? ImageUrl, string? SiteUrl);

    private record SourceIssuePageDto(
        IEnumerable<SourceIssueDto> Items, int PageNumber, int PageSize,
        int TotalItems, int TotalPages, bool HasNext, bool HasPrev);

    // GET /api/issues/{issueId}
    [HttpGet("/api/issues/{issueId:guid}")]
    public async Task<IActionResult> GetById(Guid issueId)
    {
        var issue = await manager.GetIssueAsync(issueId);
        if (issue is null) return NotFound();

        var verifiedDates = await manager.GetVerifiedIssueDatesAsync([issue.Id]);
        return Ok(ToDto(issue, verifiedDates));
    }

    public record SetIssueVerifiedRequest(bool Verified);

    // PATCH /api/issues/{issueId}/verified — validation de l'album (ses downloads terminés).
    [HttpPatch("/api/issues/{issueId:guid}/verified")]
    public async Task<IActionResult> SetVerified(Guid issueId, [FromBody] SetIssueVerifiedRequest req)
    {
        var (found, error) = await manager.SetIssueVerifiedAsync(issueId, req.Verified);
        if (!found) return NotFound(new { message = error });
        return error is null ? await GetById(issueId) : Conflict(new { message = error });
    }

    // GET /api/issues/source?source=comicvine&sourceVolumeId=XXX&page=1&pageSize=10
    [HttpGet("/api/issues/source")]
    public async Task<IActionResult> GetBySourceVolumeId(
        [FromQuery] string source,
        [FromQuery] string sourceVolumeId,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10)
    {
        try
        {
            var result = await manager.GetIssuesBySourceAsync(source, sourceVolumeId, page, pageSize);
            return Ok(new SourceIssuePageDto(
                result.Items.Select(i => new SourceIssueDto(
                    i.SourceId, i.Source, i.Name, i.IssueNumber,
                    i.CoverDate, i.ImageUrl, i.SiteUrl)),
                result.PageNumber, result.PageSize, result.TotalItems,
                result.TotalPages, result.HasNext, result.HasPrev));
        }
        catch (InvalidOperationException ex) { return StatusCode(503, new { message = ex.Message }); }
    }

    public record UpdateIssueManuallyRequest(string? Title, int? Year, string? Description, IssueStatus Status);

    // PUT /api/issues/{issueId}
    [HttpPut("/api/issues/{issueId:guid}")]
    public async Task<IActionResult> Update(Guid issueId, [FromBody] UpdateIssueManuallyRequest req)
    {
        var updated = await manager.UpdateIssueManuallyAsync(issueId, req.Title, req.Year, req.Description, req.Status);
        return updated ? NoContent() : NotFound();
    }

    // POST /api/issues/{issueId}/analyze — lance l'analyse CBZ en tant que Job et retourne
    // immédiatement son JobId ; le frontend suit la progression/les traces via SignalR, puis
    // reçoit l'Issue mise à jour via son abonnement existant à ManagerDataUpdated.
    [HttpPost("/api/issues/{issueId:guid}/analyze")]
    public async Task<IActionResult> Analyze(Guid issueId)
    {
        var job = await manager.LaunchJobAnalyzeIssue(new AnalyzeIssueJobParameters { IssueId = issueId });
        return Accepted(new { jobId = job.JobId });
    }

    public record ImportIssueFileRequest(string FilePath);

    // POST /api/issues/{issueId}/import — importe un fichier d'archive local comme CBZ de l'issue
    // (Job) ; même suivi que /analyze (jobId + ManagerDataUpdated).
    [HttpPost("/api/issues/{issueId:guid}/import")]
    public async Task<IActionResult> Import(Guid issueId, [FromBody] ImportIssueFileRequest req)
    {
        var job = await manager.LaunchJobImportIssueFile(new ImportIssueFileJobParameters
        { IssueId = issueId, FilePath = req.FilePath });
        return Accepted(new { jobId = job.JobId });
    }

    // DELETE /api/issues/{issueId}/file — supprime le CBZ de la librairie, remet l'issue à MISSING,
    // efface l'analyse et le suivi de download associés (torrent qBittorrent non touché).
    [HttpDelete("/api/issues/{issueId:guid}/file")]
    public async Task<IActionResult> DeleteFile(Guid issueId)
    {
        var (success, error) = await manager.DeleteIssueFileAsync(issueId);
        return success ? NoContent() : BadRequest(new { message = error });
    }

    // GET /api/issues/{issueId}/downloads — téléchargements de cette issue (carte de sa page détail).
    [HttpGet("/api/issues/{issueId:guid}/downloads")]
    public async Task<IActionResult> GetDownloads(Guid issueId)
    {
        var items = await manager.GetIssueDownloadsAsync(issueId);
        return Ok(items.Select(DownloadItemDto.From));
    }

    private record IssueBanDto(
        Guid Id, Guid IssueId, string TorrentTitle, string? TrackerName,
        string DownloadUrl, string TorrentHash, DateTime CreatedAt, string? Reason);

    // GET /api/issues/{issueId}/bans — torrents bannis pour cette issue (carte de la page Issue).
    [HttpGet("/api/issues/{issueId:guid}/bans")]
    public async Task<IActionResult> GetBans(Guid issueId)
    {
        var bans = await manager.GetIssueBansAsync(issueId);
        return Ok(bans.Select(b => new IssueBanDto(
            b.Id, b.IssueId, b.TorrentTitle, b.TrackerName,
            b.DownloadUrl, b.TorrentHash, b.CreatedAt, b.Reason)));
    }

    // DELETE /api/issues/bans/{banId} — lève un ban ; le torrent redevient scoré normalement.
    [HttpDelete("/api/issues/bans/{banId:guid}")]
    public async Task<IActionResult> DeleteBan(Guid banId)
        => await manager.DeleteIssueBanAsync(banId) ? NoContent() : NotFound();

    // GET /api/volumes/{volumeId}/issues
    [HttpGet]
    public async Task<IActionResult> GetByVolume(Guid volumeId)
    {
        try
        {
            var volume = await manager.GetVolumeAsync(volumeId);
            if (volume is null) return NotFound();

            var issues = await manager.GetIssuesByVolumeAsync(volumeId);
            var verifiedDates = await manager.GetVerifiedIssueDatesAsync([.. issues.Select(i => i.Id)]);
            return Ok(issues.Select(i => ToDto(i, verifiedDates)));
        }
        catch (InvalidOperationException ex) { return StatusCode(503, new { message = ex.Message }); }
    }
}
