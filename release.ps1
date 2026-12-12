$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$version = ([regex]::Match((Get-Content desktop/Cargo.toml -Raw), '(?m)^version\s*=\s*"([^"]+)"')).Groups[1].Value
if (!$version -or ($env:GITHUB_REF_TYPE -eq 'tag' -and $env:GITHUB_REF_NAME -ne "v$version")) {
    throw 'Check the release tag and desktop version'
}
$files = [ordered]@{
    'Hatch-Setup-x64.exe' = "target/release/bundle/nsis/Hatch_${version}_x64-setup.exe"
    'hatchdesk.exe' = 'target/release/hatchdesk.exe'
}
New-Item -ItemType Directory -Force target/publish | Out-Null
$lines = foreach ($entry in $files.GetEnumerator()) {
    $hash = (Get-FileHash -LiteralPath $entry.Value -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($hash -ne (Get-Content -LiteralPath ($entry.Value+'.sha256')).Split(' ')[0]) {throw 'Checksum mismatch'}
    Copy-Item -LiteralPath $entry.Value -Destination (Join-Path target/publish $entry.Key)
    "$hash  $($entry.Key)"
}
Set-Content -Encoding ascii -Path target/publish/SHA256SUMS.txt -Value $lines
