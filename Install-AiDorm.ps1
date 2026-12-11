<#
.SYNOPSIS
  Builds AiDormOverlay.exe, verifies assets, and installs/uninstalls the AI Dorm plugin
  into ~/.gemini/config/plugins/ai-dorm/ for Antigravity Desktop (Windows).
.NOTES
  Strictly uses official Antigravity plugin discovery (~/.gemini/config/plugins/ai-dorm/).
  Never modifies Antigravity host binaries or hand-edits ~/.gemini/config/config.json.
#>
[CmdletBinding()]
param(
  [switch]$Uninstall,
  [switch]$SkipBuild,
  [switch]$SkipVerify,
  [string]$PluginName = 'ai-dorm'
)

$ErrorActionPreference = 'Stop'
$RepoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$PluginsRoot = Join-Path $env:USERPROFILE '.gemini\config\plugins'
$TargetDir = Join-Path $PluginsRoot $PluginName

if ($Uninstall) {
  if (Test-Path $TargetDir) {
    Write-Host "Removing AI Dorm plugin directory: $TargetDir"
    Remove-Item -Recurse -Force $TargetDir
    Write-Host "Uninstalled $PluginName successfully."
  } else {
    Write-Host "Plugin directory not found: $TargetDir"
  }
  exit 0
}

# 1. Build Windows WPF + WebView2 Overlay
if (-not $SkipBuild) {
  Write-Host "[1/3] Building AiDormOverlay.exe..."
  & (Join-Path $RepoRoot 'overlay\build-overlay.ps1')
  if ($LASTEXITCODE -ne 0) {
    throw "Overlay build failed."
  }
}

# 2. Verify character sprites & manifests
if (-not $SkipVerify) {
  Write-Host "[2/3] Verifying character assets..."
  & node (Join-Path $RepoRoot 'scripts\verify-assets.mjs')
  if ($LASTEXITCODE -ne 0) {
    throw "Asset verification failed."
  }
}

# 3. Deploy runtime plugin bundle cleanly to ~/.gemini/config/plugins/ai-dorm/
Write-Host "[3/3] Deploying plugin bundle to $TargetDir..."
New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null

# Root manifest, hooks, and README
foreach ($file in @('plugin.json', 'hooks.json', 'README.md')) {
  $src = Join-Path $RepoRoot $file
  if (Test-Path $src) {
    Copy-Item -Force $src (Join-Path $TargetDir $file)
  }
}

# Mirror clean runtime subdirectories (preserving runtime state outside plugin folder)
$dirsToCopy = @(
  @{ Src = 'assets'; Dst = 'assets' },
  @{ Src = 'hooks'; Dst = 'hooks' },
  @{ Src = 'sidecars\pet-host'; Dst = 'sidecars\pet-host' },
  @{ Src = 'overlay\bin'; Dst = 'overlay\bin' }
)

foreach ($entry in $dirsToCopy) {
  $srcDir = Join-Path $RepoRoot $entry.Src
  $dstDir = Join-Path $TargetDir $entry.Dst
  if (-not (Test-Path $srcDir)) {
    throw "Missing required source directory: $srcDir"
  }
  New-Item -ItemType Directory -Force -Path $dstDir | Out-Null
  # Copy files in-place so live running sidecar CWD handles on Windows never block hot updates
  Get-ChildItem -Path $srcDir -Recurse -File | ForEach-Object {
    $rel = $_.FullName.Substring($srcDir.Length).TrimStart('\', '/')
    $dstFile = Join-Path $dstDir $rel
    $dstParent = Split-Path -Parent $dstFile
    if (-not (Test-Path $dstParent)) {
      New-Item -ItemType Directory -Force -Path $dstParent | Out-Null
    }
    try {
      Copy-Item -Force $_.FullName $dstFile
    } catch {
      if ($entry.Src -eq 'overlay\bin') {
        Write-Warning "Skipped in-use overlay binary: $rel"
      } else {
        throw
      }
    }
  }
}

# Trigger graceful self-reload on running sidecar so updated backend modules load automatically
$runtimeCandidates = @(
  (Join-Path $env:USERPROFILE '.gemini\antigravity\sidecar_data\ai-dorm\pet-host\data\runtime.json'),
  (Join-Path $env:USERPROFILE '.gemini\antigravity\ai-dorm\runtime.json')
)
foreach ($rtFile in $runtimeCandidates) {
  if (Test-Path $rtFile) {
    try {
      $rt = Get-Content $rtFile -Raw | ConvertFrom-Json
      if ($rt.port) {
        $headers = @{}
        if ($rt.token) { $headers['x-aidorm-token'] = $rt.token }
        Invoke-RestMethod -Uri "http://127.0.0.1:$($rt.port)/api/reload" -Method Post -Headers $headers -ContentType 'application/json' -Body '{}' -TimeoutSec 2 | Out-Null
        Write-Host "Triggered graceful Sidecar reload on port $($rt.port)."
        break
      }
    } catch {
      # Older sidecar build without /api/reload — user can toggle/restart once in dashboard
    }
  }
}

Write-Host ""
Write-Host "AI Dorm deployed successfully to: $TargetDir"
Write-Host "Manage or toggle the plugin in Antigravity Customizations (ai-dorm)."
