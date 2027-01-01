param([string]$Blood = "blood.exe", [string]$OutputName = 'Petri.exe')
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    $compiler = (Get-Command $Blood -ErrorAction Stop).Source
    $version = & $compiler --version
    if ($LASTEXITCODE -or $version -notmatch '^blood 0\.0\.28\s') { throw "Petri requires Blood 0.0.28, found $version" }
    New-Item -ItemType Directory -Force out | Out-Null
    & $compiler load .
    if ($LASTEXITCODE) { throw 'Blood workspace load failed' }
    & $compiler lint
    if ($LASTEXITCODE) { throw 'Blood lint failed' }
    & $compiler test --release
    if ($LASTEXITCODE) { throw 'Blood tests failed' }
    if ($OutputName -notmatch '^[\w.-]+\.exe$') { throw 'Use an executable filename without a directory' }
    $target = Join-Path out $OutputName
    & $compiler build atlas.main --release -o $target
    if ($LASTEXITCODE) { throw 'Petri build failed' }
    $process = Start-Process -FilePath (Resolve-Path $target).Path -ArgumentList '--smoke' -WindowStyle Hidden -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "Petri window smoke failed with exit $($process.ExitCode)" }
    Write-Output "$OutputName passed the hidden-window smoke test."
} finally { Pop-Location }
