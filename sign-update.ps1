param([Parameter(Mandatory)][string]$Installer,[Parameter(Mandatory)][string]$Version)
$ErrorActionPreference='Stop'
$local = !$env:TAURI_SIGNING_PRIVATE_KEY
try {
    if ($local) {
        Add-Type -AssemblyName System.Security
        $file=Join-Path $env:LOCALAPPDATA 'HatchSigning/updater.dpapi'
        if (!(Test-Path -LiteralPath $file)) { throw 'Configure TAURI_SIGNING_PRIVATE_KEY for this release.' }
        $bytes=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($file),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
        $env:TAURI_SIGNING_PRIVATE_KEY=[Text.Encoding]::UTF8.GetString($bytes)
        [Array]::Clear($bytes,0,$bytes.Length)
    }
    node node_modules/@tauri-apps/cli/tauri.js signer sign --app-version $Version $Installer | Out-Null
    if ($LASTEXITCODE) {throw 'Update signing failed'}
} finally {
    if ($local) {Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY -ErrorAction SilentlyContinue}
}
node verify-update.mjs $Installer $Version
if ($LASTEXITCODE) {throw 'Update signature verification failed'}
