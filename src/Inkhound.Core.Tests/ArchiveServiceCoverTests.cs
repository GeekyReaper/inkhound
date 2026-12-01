using System.IO.Compression;
using Inkhound.Core.ComicArchiveGenerator;
using SkiaSharp;
using Xunit;

namespace Inkhound.Core.Tests;

/// <summary>Couverture locale tirée de la première page d'un CBZ.</summary>
public sealed class ArchiveServiceCoverTests : IDisposable
{
    private readonly ArchiveService _service = new();
    private readonly Guid _volumeId = Guid.NewGuid();
    private readonly Guid _issueId = Guid.NewGuid();
    private readonly string _cbzPath = Path.Combine(Path.GetTempPath(), $"inkhound-cover-{Guid.NewGuid():N}.cbz");

    [Fact]
    public async Task SaveCoverFromCbzAsync_utilise_la_premiere_page_en_tri_naturel_et_la_reduit()
    {
        // "index-10" précède "index-2" en tri lexicographique : le tri doit être naturel.
        CreateCbz(("index-10.png", SKColors.Blue, 100, 150), ("index-2.png", SKColors.Red, 2000, 3000));

        var relativePath = await _service.SaveCoverFromCbzAsync(_cbzPath, _volumeId, _issueId);

        Assert.NotNull(relativePath);
        Assert.StartsWith($"covers/{_volumeId:N}/{_issueId:N}-", relativePath);
        Assert.True(_service.CoverExists(relativePath));

        using var cover = SKBitmap.Decode(Path.Combine(_service.ImagesPath, relativePath));
        Assert.Equal(1600, cover.Height);
        Assert.Equal(1067, cover.Width);
        Assert.True(cover.GetPixel(10, 10).Red > 200);
    }

    [Fact]
    public async Task SaveCoverFromCbzAsync_n_agrandit_pas_et_DeleteIssueCovers_garde_la_vignette_courante()
    {
        CreateCbz(("page_0001.png", SKColors.Red, 100, 150));

        var first = await _service.SaveCoverFromCbzAsync(_cbzPath, _volumeId, _issueId);
        var second = await _service.SaveCoverFromCbzAsync(_cbzPath, _volumeId, _issueId);

        using (var cover = SKBitmap.Decode(Path.Combine(_service.ImagesPath, second!)))
            Assert.Equal(150, cover.Height);

        _service.DeleteIssueCovers(_volumeId, _issueId, second);
        Assert.False(_service.CoverExists(first));
        Assert.True(_service.CoverExists(second));

        _service.DeleteIssueCovers(_volumeId, _issueId);
        Assert.False(_service.CoverExists(second));
    }

    [Fact]
    public async Task SaveCoverFromCbzAsync_retourne_null_sans_page_image()
    {
        CreateCbz();

        Assert.Null(await _service.SaveCoverFromCbzAsync(_cbzPath, _volumeId, _issueId));
    }

    private void CreateCbz(params (string Name, SKColor Color, int Width, int Height)[] pages)
    {
        using var zip = ZipFile.Open(_cbzPath, ZipArchiveMode.Create);
        foreach (var (name, color, width, height) in pages)
        {
            using var bitmap = new SKBitmap(width, height);
            bitmap.Erase(color);
            using var data = bitmap.Encode(SKEncodedImageFormat.Png, 100);
            using var entry = zip.CreateEntry(name).Open();
            data.SaveTo(entry);
        }
    }

    public void Dispose()
    {
        _service.DeleteVolumeCovers(_volumeId);
        File.Delete(_cbzPath);
    }
}
