param([switch]$Candidate)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$version = ([regex]::Match((Get-Content desktop/Cargo.toml -Raw), '(?m)^version\s*=\s*"([^"]+)"')).Groups[1].Value
if (!$version -or ($env:GITHUB_REF_TYPE -eq 'tag' -and $env:GITHUB_REF_NAME -ne "v$version")) {
    throw 'Check the release tag and desktop version'
}
if ((Get-Item -LiteralPath 'target/release/hatchdesk-desktop.exe').VersionInfo.ProductVersion -ne $version) {
    throw 'Desktop executable version does not match the release'
}
$desktopHash = (Get-FileHash -LiteralPath 'target/release/hatchdesk-desktop.exe' -Algorithm SHA256).Hash
if ($desktopHash -ne (Get-Content -LiteralPath 'target/release/hatchdesk-desktop.exe.sha256').Split(' ')[0]) {
    throw 'Desktop executable checksum mismatch'
}
$files = [ordered]@{
    'Hatch-Setup-x64.exe' = "target/release/bundle/nsis/Hatch_${version}_x64-setup.exe"
    'hatchdesk.exe' = 'target/release/hatchdesk.exe'
}
$outputDir = if ($Candidate) { "target/candidate-$version" } else { 'target/publish' }
$allowed = @('Hatch-Setup-x64.exe','Hatch-Setup-x64.exe.sig','hatchdesk.exe','Hatch-Portable-x64.zip','Hatch-Chromium.zip','Hatch-VSCode.vsix','SHA256SUMS.txt')
if ((Test-Path -LiteralPath $outputDir) -and (Get-ChildItem -LiteralPath $outputDir -Force | Where-Object { $_.Name -notin $allowed -or $_.PSIsContainer })) {
    throw 'The output folder contains unrelated files. Use a clean output folder.'
}
New-Item -ItemType Directory -Force $outputDir | Out-Null
$lines = foreach ($entry in $files.GetEnumerator()) {
    $hash = (Get-FileHash -LiteralPath $entry.Value -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($hash -ne (Get-Content -LiteralPath ($entry.Value+'.sha256')).Split(' ')[0]) {throw 'Checksum mismatch'}
    Copy-Item -LiteralPath $entry.Value -Destination (Join-Path $outputDir $entry.Key)
    "$hash  $($entry.Key)"
}
Set-Content -Encoding ascii -Path $outputDir/SHA256SUMS.txt -Value $lines
$portable = 'target/portable'
New-Item -ItemType Directory -Force $portable | Out-Null
Copy-Item -LiteralPath target/release/hatchdesk-desktop.exe -Destination "$portable/Hatch.exe"
$contents = @("$portable/Hatch.exe", "$outputDir/hatchdesk.exe", "LICENSE", "README.md", "CHANGELOG.md", "docs/third-party.txt")
$zip = 'Hatch-Portable-x64.zip'
Compress-Archive -LiteralPath $contents -DestinationPath "$outputDir/$zip" -Force
$hash = (Get-FileHash -LiteralPath "$outputDir/$zip" -Algorithm SHA256).Hash.ToLowerInvariant()
Add-Content -Encoding ascii -Path $outputDir/SHA256SUMS.txt -Value "$hash  $zip"

Compress-Archive -Path 'extension/*' -DestinationPath "$outputDir/Hatch-Chromium.zip" -Force
Copy-Item -LiteralPath 'target/Hatch-VSCode.vsix' -Destination "$outputDir/Hatch-VSCode.vsix"
& ./sign-update.ps1 -Installer "$outputDir/Hatch-Setup-x64.exe" -Version $version
foreach ($asset in 'Hatch-Chromium.zip','Hatch-VSCode.vsix','Hatch-Setup-x64.exe.sig') {
    $hash = (Get-FileHash -LiteralPath "$outputDir/$asset" -Algorithm SHA256).Hash.ToLowerInvariant()
    Add-Content -Encoding ascii -Path $outputDir/SHA256SUMS.txt -Value "$hash  $asset"
}

foreach ($line in Get-Content -LiteralPath (Join-Path $outputDir 'SHA256SUMS.txt')) {
    $expected, $name = $line -split '  ', 2
    $actual = (Get-FileHash -LiteralPath (Join-Path $outputDir $name) -Algorithm SHA256).Hash
    if ($actual -ne $expected) { throw "Staged checksum mismatch for $name" }
}
