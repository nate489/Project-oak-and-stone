# Development candidate. Package builder must supply runtime/node.exe and runtime/node.sha256.
$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot '..\runtime\node.exe'
$hashFile = Join-Path $PSScriptRoot '..\runtime\node.sha256'
if (-not (Test-Path -LiteralPath $source -PathType Leaf) -or -not (Test-Path -LiteralPath $hashFile -PathType Leaf)) {
    throw 'Incomplete setup package. Contact Green Automations.'
}
$expected = (Get-Content -LiteralPath $hashFile -Raw).Trim()
if ($expected -notmatch '^[a-fA-F0-9]{64}$') { throw 'Invalid runtime checksum.' }
if ((Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash -ne $expected) { throw 'Runtime checksum mismatch.' }
$signature = Get-AuthenticodeSignature -LiteralPath $source
if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch '(^|,\s*)O=(OpenJS Foundation|Node\.js Foundation)(,|$)') {
    throw 'Node runtime publisher could not be verified.'
}
$root = Join-Path $env:LOCALAPPDATA 'OakStoneDashboardRuntime'
New-Item -ItemType Directory -Path $root -Force | Out-Null
$target = Join-Path $root 'node.exe'
if (Test-Path -LiteralPath $target) {
    if ((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash -ne $expected) {
        throw 'A different runtime is installed. Contact Green Automations for a supervised runtime upgrade.'
    }
} else {
    $stage = Join-Path $root ([Guid]::NewGuid().ToString() + '.tmp')
    try {
        Copy-Item -LiteralPath $source -Destination $stage
        if ((Get-FileHash -LiteralPath $stage -Algorithm SHA256).Hash -ne $expected) { throw 'Runtime copy failed verification.' }
        Move-Item -LiteralPath $stage -Destination $target -ErrorAction Stop
    } finally {
        if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Force }
    }
}
& $target (Join-Path $PSScriptRoot '..\scripts\install.js') install
if ($LASTEXITCODE -ne 0) { throw 'Dashboard setup did not complete. See the error above.' }
