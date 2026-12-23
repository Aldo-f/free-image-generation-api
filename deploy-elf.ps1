# deploy-elf.ps1 - zet de API_KEY secret EN redeploy worker.js naar de "elf" worker.
# Per Cloudflare-account uit te voeren met dat account zijn eigen cfat_/cfut_ token.
#
#   # Account Aldo  (https://elf.aldo-fieuw.workers.dev)
#   $env:CLOUDFLARE_API_TOKEN = '<cfat_ token Aldo>'
#   .\deploy-elf.ps1 -ApiKey 'aldos_elf_...'
#
#   # Account Usful (https://elf.usful.workers.dev)
#   $env:CLOUDFLARE_API_TOKEN = '<cfut_ token Usful>'
#   .\deploy-elf.ps1 -ApiKey 'aldos_elf_...'
#
# Opmerking: wrangler draait vanuit een lokale staging-copy, omdat de Z:-mount
# (sshfs) geen .wrangler/tmp mag aanmaken -> deploy faalt anders met een
# permission error op Z:\...\.wrangler\tmp.
param(
  [string]$AccountId,
  [Parameter(Mandatory = $true)][string]$ApiKey
)
$ErrorActionPreference = 'Stop'
if (-not $env:CLOUDFLARE_API_TOKEN) { throw 'Zet eerst $env:CLOUDFLARE_API_TOKEN (token van DIT account).' }
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$stage = Join-Path $env:TEMP 'elf-deploy'
New-Item -ItemType Directory -Force $stage | Out-Null
Copy-Item (Join-Path $here 'worker.js')    (Join-Path $stage 'worker.js') -Force
Copy-Item (Join-Path $here 'wrangler.toml') (Join-Path $stage 'wrangler.toml') -Force
Push-Location $stage
try {
  $acct = @()
  if ($AccountId) { $acct = @('--account-id', $AccountId) }
  $env:WRANGLER_HIDE_BANNER = 'true'; $env:WRANGLER_SEND_METRICS = 'false'
  npx wrangler whoami @acct
  # 1) worker-secret API_KEY zetten (dezelfde waarde voor beide elf-workers)
  $ApiKey | npx wrangler secret put API_KEY --name elf @acct
  # 2) worker.js deployen (wrangler.toml: name=elf, main=worker.js, [ai] binding=AI)
  npx wrangler deploy --compatibility-date 2026-12-08 @acct
} finally { Pop-Location }
