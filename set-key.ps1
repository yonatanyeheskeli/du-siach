# Saves the Anthropic API key to .env in this folder. The key is not shown on screen.
Set-Location -LiteralPath $PSScriptRoot
$secure = Read-Host "Paste your API key (it will not be shown) and press Enter" -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
    $key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr).Trim()
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}
if (-not $key.StartsWith("sk-ant-")) {
    Write-Host "This does not look like an Anthropic key (it should start with sk-ant-). Nothing was saved." -ForegroundColor Yellow
    exit 1
}
Set-Content -LiteralPath (Join-Path $PSScriptRoot ".env") -Value "ANTHROPIC_API_KEY=$key" -Encoding ascii
Remove-Variable key
Write-Host "Key saved to .env. Go back to Claude and say you're done." -ForegroundColor Green
