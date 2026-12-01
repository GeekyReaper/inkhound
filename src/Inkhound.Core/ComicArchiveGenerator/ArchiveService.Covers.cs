using System.IO.Compression;
using Foundation.Core.Model;
using Inkhound.Core.CbzQuality.Analysis;
using SkiaSharp;

namespace Inkhound.Core.ComicArchiveGenerator;

// Couvertures locales : la première page du fichier d'un album, rangée sous
// {ImagesPath}/covers/{volumeId}/{issueId}-{ticks}.webp et servie par le mapping statique /images.
// Les chemins échangés (et stockés dans Issue.LocalCoverPath) sont relatifs à ImagesPath, séparés
// par "/" : ils servent tels quels à construire l'URL.
public partial class ArchiveService
{
    /// <summary>Hauteur maximale d'une couverture : assez pour un affichage en grand, sans stocker la page entière.</summary>
    internal const int CoverMaxHeightPx = 1600;
    private const int CoverQuality = 80;
    private const string CoversFolder = "covers";

    private static readonly string[] CoverSourceExtensions = [".jpg", ".jpeg", ".png", ".gif", ".webp"];

    /// <summary>
    /// Enregistre une page comme couverture d'un album (WebP, jamais agrandie). Ne supprime pas les
    /// couvertures précédentes : voir <see cref="DeleteIssueCovers"/>, à appeler une fois le nouveau
    /// chemin persisté.
    /// </summary>
    /// <returns>Le chemin relatif à ImagesPath, ou null si la page n'a pas pu être décodée ou écrite.</returns>
    public async Task<string?> SaveCoverAsync(Stream page, Guid volumeId, Guid issueId)
    {
        try
        {
            using var buffer = new MemoryStream();
            await page.CopyToAsync(buffer);
            buffer.Position = 0;

            var relativePath = $"{CoversFolder}/{volumeId:N}/{issueId:N}-{DateTime.UtcNow.Ticks}.webp";
            var fullPath = Path.Combine(Options.ImagesPath, relativePath);

            // Même contrainte mémoire native que la conversion des pages — voir ImageDecodeGate.
            await ImageDecodeGate.WaitAsync();
            try
            {
                using var bitmap = SKBitmap.Decode(buffer);
                if (bitmap is null)
                {
                    SendTrace("Cover could not be decoded", ETraceLevel.WARNING);
                    return null;
                }

                var resized = bitmap.Height > CoverMaxHeightPx
                    ? bitmap.Resize(new SKImageInfo(
                        (int)Math.Round(bitmap.Width * (CoverMaxHeightPx / (double)bitmap.Height)),
                        CoverMaxHeightPx), SKFilterQuality.High)
                    : null;
                try
                {
                    using var data = (resized ?? bitmap).Encode(SKEncodedImageFormat.Webp, CoverQuality);

                    var directory = Path.GetDirectoryName(fullPath)!;
                    Directory.CreateDirectory(directory);
                    await using var output = File.Create(fullPath);
                    data.SaveTo(output);
                }
                finally
                {
                    resized?.Dispose();
                }
            }
            finally
            {
                ImageDecodeGate.Release();
            }

            return relativePath;
        }
        catch (Exception ex)
        {
            SendTrace($"Cover could not be saved: {ex.Message}", ETraceLevel.WARNING);
            return null;
        }
    }

    /// <summary>Couverture tirée de la première page d'un CBZ, sans extraire le reste de l'archive.</summary>
    public async Task<string?> SaveCoverFromCbzAsync(string cbzPath, Guid volumeId, Guid issueId)
    {
        try
        {
            using var zip = ZipFile.OpenRead(cbzPath);
            var first = zip.Entries
                .Where(e => CoverSourceExtensions.Contains(Path.GetExtension(e.Name).ToLowerInvariant()))
                .OrderBy(e => e.FullName, NaturalSortComparer.Instance)
                .FirstOrDefault();
            if (first is null)
            {
                SendTrace($"No image page found in {Path.GetFileName(cbzPath)}", ETraceLevel.WARNING);
                return null;
            }

            await using var page = first.Open();
            return await SaveCoverAsync(page, volumeId, issueId);
        }
        catch (Exception ex)
        {
            SendTrace($"Could not read {Path.GetFileName(cbzPath)}: {ex.Message}", ETraceLevel.WARNING);
            return null;
        }
    }

    public bool CoverExists(string? relativePath) =>
        !string.IsNullOrEmpty(relativePath) && File.Exists(Path.Combine(Options.ImagesPath, relativePath));

    /// <summary>Supprime les couvertures d'un album, sauf <paramref name="keepRelativePath"/> s'il est fourni.</summary>
    public void DeleteIssueCovers(Guid volumeId, Guid issueId, string? keepRelativePath = null)
    {
        var directory = GetVolumeCoversDirectory(volumeId);
        if (!Directory.Exists(directory)) return;

        var keepName = keepRelativePath is null ? null : Path.GetFileName(keepRelativePath);
        foreach (var file in Directory.EnumerateFiles(directory, $"{issueId:N}-*.webp"))
        {
            if (string.Equals(Path.GetFileName(file), keepName, StringComparison.OrdinalIgnoreCase)) continue;
            TryDeleteCoverEntry(() => File.Delete(file), file);
        }
    }

    public void DeleteVolumeCovers(Guid volumeId)
    {
        var directory = GetVolumeCoversDirectory(volumeId);
        if (Directory.Exists(directory))
            TryDeleteCoverEntry(() => Directory.Delete(directory, recursive: true), directory);
    }

    // Construit uniquement à partir d'un Guid : la cible reste forcément sous {ImagesPath}/covers.
    private string GetVolumeCoversDirectory(Guid volumeId) =>
        Path.Combine(Options.ImagesPath, CoversFolder, volumeId.ToString("N"));

    // Une couverture orpheline est sans conséquence : un échec disque ne doit rien interrompre.
    private void TryDeleteCoverEntry(Action delete, string path)
    {
        try
        {
            delete();
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            SendTrace($"Could not delete cover '{path}': {ex.Message}", ETraceLevel.WARNING);
        }
    }
}
