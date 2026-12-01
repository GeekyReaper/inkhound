# Arrete toutes les instances locales du backend (Inkhound.Web) lancees depuis ce depot :
# debug VS Code (y compris les processus orphelins qui gardent le port et les DLL), dotnet run et
# dotnet watch. Les conteneurs Docker, ng serve et les builds en cours ne sont pas touches.
# -WhatIf : liste les processus concernes sans les arreter.
# Fichier volontairement sans accents : Windows PowerShell 5.1 lit mal l'UTF-8 sans BOM.
[CmdletBinding(SupportsShouldProcess)]
param()

# Charge le module a part : sinon -WhatIf s'applique aussi a la creation de ses alias.
$whatIfRequested = $WhatIfPreference
$WhatIfPreference = $false
Import-Module CimCmdlets
$WhatIfPreference = $whatIfRequested

$webDir = Join-Path (Split-Path -Parent $PSScriptRoot) 'src\Inkhound.Web'
$binPattern = [regex]::Escape((Join-Path $webDir 'bin') + '\')

function Get-BackendProcess {
    Get-CimInstance Win32_Process -Filter "Name = 'dotnet.exe' OR Name = 'Inkhound.Web.exe'" |
        Where-Object {
            $line = "$($_.CommandLine)".Replace('/', '\')
            # Application lancee depuis bin\ (Inkhound.Web.dll ou .exe)...
            ($line -match ($binPattern + '.*Inkhound\.Web\.(dll|exe)')) -or
            # ... ou dotnet watch sur le projet, qui la relancerait.
            ($line -match '\bwatch\b.*Inkhound\.Web')
        }
}

$targets = @(Get-BackendProcess)
if ($targets.Count -eq 0) {
    Write-Host 'Aucune instance du backend en cours.'
    exit 0
}

# dotnet watch en premier, sinon il peut relancer l'application qu'on vient d'arreter.
$targets = $targets | Sort-Object { if ($_.CommandLine -match '\bwatch\b') { 0 } else { 1 } }

foreach ($process in $targets) {
    $label = "PID $($process.ProcessId) ($($process.Name), demarre $($process.CreationDate))"
    if ($PSCmdlet.ShouldProcess($label, 'Arreter')) {
        Stop-Process -Id $process.ProcessId -Force -Confirm:$false -ErrorAction SilentlyContinue
        Wait-Process -Id $process.ProcessId -Timeout 15 -ErrorAction SilentlyContinue
        Write-Host "Arrete : $label"
    }
}

if ($WhatIfPreference) { exit 0 }

$remaining = @(Get-BackendProcess)
if ($remaining.Count -gt 0) {
    Write-Host "Encore actif(s) : $(($remaining | ForEach-Object { $_.ProcessId }) -join ', ')" -ForegroundColor Red
    exit 1
}
Write-Host 'Toutes les instances du backend sont arretees.' -ForegroundColor Green
exit 0
