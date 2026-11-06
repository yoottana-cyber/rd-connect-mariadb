# Import the exact original 108-file web source into the GitHub LAB branch.
# Does not deploy, migrate a database, or touch rd-connect-fast.
[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$ZipPath)
$ErrorActionPreference='Stop'
$branch='feature/exact-original-ui-rar-20261104'
$expected='89e3ec965adae78213ee2bc1e791aab7f253474fb6250073ff557ab21f46236e'
$zip=(Resolve-Path -LiteralPath $ZipPath).Path
$repo=(& git rev-parse --show-toplevel 2>$null)
if($LASTEXITCODE -ne 0 -or -not $repo){throw 'Run this script inside a local clone of rd-connect-mariadb.'}
$repo=$repo.Trim()
if(((& git branch --show-current).Trim()) -ne $branch){throw "Switch to branch $branch before importing."}
if((@(& git status --porcelain)).Count -gt 0){throw 'Working tree must be clean before import.'}
$temp=Join-Path ([System.IO.Path]::GetTempPath()) ('rd-original-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $temp | Out-Null
try {
 Expand-Archive -LiteralPath $zip -DestinationPath $temp -Force
 $src=Join-Path $temp 'original-web'
 $manifest=Join-Path $temp 'manifest.sha256'
 if(-not (Test-Path -LiteralPath $src -PathType Container) -or -not (Test-Path -LiteralPath $manifest -PathType Leaf)){throw 'Archive is not the verified RD CONNECT source bundle.'}
 $app=Join-Path $src 'app.js'
 $sha=(Get-FileHash -Algorithm SHA256 -LiteralPath $app).Hash.ToLowerInvariant()
 if($sha -ne $expected){throw "Source mismatch: app.js checksum $sha"}
 $all=@(Get-ChildItem -LiteralPath $src -File -Recurse -Force)
 if($all.Count -ne 108){throw "Expected exactly 108 UI files, found $($all.Count)"}
 if(@($all|Where-Object {$_.Name -match '^(\.env|.*\.(sqlite|db))$'}).Count -ne 0){throw 'Source bundle contains forbidden database or secret files.'}
 $dest=Join-Path $repo 'legacy-original-web'
 if(Test-Path -LiteralPath $dest){throw 'legacy-original-web already exists; refusing to overwrite. Investigate first.'}
 New-Item -ItemType Directory -Path $dest | Out-Null
 Get-ChildItem -LiteralPath $src -Force | ForEach-Object {Copy-Item -LiteralPath $_.FullName -Destination $dest -Recurse -Force}
 Copy-Item -LiteralPath $manifest -Destination (Join-Path $repo 'legacy-original-manifest.sha256')
 Push-Location $repo
 try {
  & git add -A -- legacy-original-web legacy-original-manifest.sha256
  if($LASTEXITCODE -ne 0){throw 'git add failed'}
  & git diff --cached --check
  if($LASTEXITCODE -ne 0){throw 'git whitespace check failed'}
  & git commit -m 'feat(ui): import byte-exact original RD CONNECT web assets from rd-care.rar'
  if($LASTEXITCODE -ne 0){throw 'git commit failed'}
  & git push origin $branch
  if($LASTEXITCODE -ne 0){throw 'git push failed: check GitHub credentials/branch permissions'}
  Write-Host "GITHUB_IMPORT_OK branch=$branch files=108 app_sha256=$sha"
 } finally {Pop-Location}
} finally {Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue}
