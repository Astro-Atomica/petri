param([string]$Blood="blood.exe",[string]$WasmLd=$env:BLOOD_WASM_LD)
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
$previousLinker=$env:BLOOD_WASM_LD
try {
  $compiler=(Get-Command $Blood).Source
  if ((& $compiler --version) -notmatch '^blood 0\.0\.28\s') { throw 'Expected Blood 0.0.28' }
  if (!$WasmLd) {
    $WasmLd=(Get-Command wasm-ld.exe -ErrorAction SilentlyContinue).Source
    if (!$WasmLd) {
      $vswhere=Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio/Installer/vswhere.exe'
      if (Test-Path -LiteralPath $vswhere) {
        $WasmLd=& $vswhere -latest -products '*' -find 'VC/Tools/Llvm/x64/bin/wasm-ld.exe' | Select-Object -First 1
      }
    }
  }
  if (!$WasmLd) { throw 'Specify -WasmLd with the path to wasm-ld.exe' }
  $env:BLOOD_WASM_LD=(Resolve-Path -LiteralPath $WasmLd).Path
  New-Item -ItemType Directory -Force out | Out-Null
  & $compiler load .
  if ($LASTEXITCODE) { throw 'Workspace load failed' }
  & $compiler build petri --target wasm32-unknown-unknown --emit cdylib --release -o out/petri-core.wasm
  if ($LASTEXITCODE) { throw 'Toolkit Wasm build failed' }
  & $compiler build atlas --target wasm32-unknown-unknown --emit cdylib --release -o out/petri.wasm
  if ($LASTEXITCODE) { throw 'Wasm build failed' }
  $html=[IO.File]::ReadAllText("$PSScriptRoot/web/index.html")
  $html=$html.Replace("WASM_BASE64",[Convert]::ToBase64String([IO.File]::ReadAllBytes("$PSScriptRoot/out/petri.wasm")))
  $html=$html.Replace("// RENDERER",[IO.File]::ReadAllText("$PSScriptRoot/web/render.js"))
  $html=$html.Replace("// INPUT",[IO.File]::ReadAllText("$PSScriptRoot/web/input.js"))
  $module=[IO.File]::ReadAllText("$PSScriptRoot/toolkit/model.mjs").Replace("WASM_BASE64",[Convert]::ToBase64String([IO.File]::ReadAllBytes("$PSScriptRoot/out/petri-core.wasm")))
  foreach ($source in 'draw','dense','viewer') {
    $module+="`n"+[IO.File]::ReadAllText("$PSScriptRoot/toolkit/$source.js")
  }
  $explorer=[IO.File]::ReadAllText("$PSScriptRoot/examples/index.html").Replace("// PETRI_MODULE",$module)
  $explorer=$explorer.Replace("// EXPLORER",[IO.File]::ReadAllText("$PSScriptRoot/examples/explorer.js"))
  $mark=[IO.File]::ReadAllText("$PSScriptRoot/docs/brand/petri.svg")
  $icon="data:image/svg+xml;base64,"+[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($mark))
  $html=$html.Replace("<!-- PETRI_MARK -->",$mark).Replace("PETRI_ICON",$icon)
  $explorer=$explorer.Replace("<!-- PETRI_MARK -->",$mark).Replace("PETRI_ICON",$icon)
  foreach ($notice in 'LICENSE','licenses/LICENSE','licenses/THIRD-PARTY-NOTICES.md','licenses/UNICODE-LICENSE.txt') {
    $text=[IO.File]::ReadAllText("$PSScriptRoot/$notice")
    if ($text.Contains('-->')) { throw "Unsafe comment delimiter in $notice" }
    if ($text.Contains('*/')) { throw "Unsafe JS comment delimiter in $notice" }
    $module+="`n/* $notice`n$text`n*/"
    $explorer+="`n<!-- $notice`n$text`n-->"
    $html+="`n<!-- $notice`n$text`n-->"
  }
  Copy-Item -LiteralPath toolkit/petri.d.mts -Destination out/petri.d.mts
  [IO.File]::WriteAllText("$PSScriptRoot/out/petri.mjs",$module)
  [IO.File]::WriteAllText("$PSScriptRoot/out/Petri-Toolkit.html",$explorer)
  [IO.File]::WriteAllText("$PSScriptRoot/out/Petri.html",$html)
} finally {
  $env:BLOOD_WASM_LD=$previousLinker
  Pop-Location
}
