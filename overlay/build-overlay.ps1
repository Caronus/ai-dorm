<#
.SYNOPSIS
  Builds AiDormOverlay.exe (.NET Framework 4.8 WPF + WebView2) using built-in Windows csc.exe
  and the official Microsoft.Web.WebView2 NuGet package (zero .NET SDK required).
#>
[CmdletBinding()]
param(
  [string]$WebView2Version = '1.0.2903.40',
  [switch]$DownloadOnly
)

$ErrorActionPreference = 'Stop'
$OverlayDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$BinDir = Join-Path $OverlayDir 'bin'
$CacheDir = Join-Path $OverlayDir '.nuget'
$NupkgPath = Join-Path $CacheDir "Microsoft.Web.WebView2.$WebView2Version.nupkg"
$ExtractDir = Join-Path $CacheDir "Microsoft.Web.WebView2.$WebView2Version"

New-Item -ItemType Directory -Force -Path $BinDir, $CacheDir | Out-Null

# 1. Fetch official Microsoft.Web.WebView2 NuGet package if not cached
if (-not (Test-Path $ExtractDir)) {
  if (-not (Test-Path $NupkgPath)) {
    $verLower = $WebView2Version.ToLowerInvariant()
    $url = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$verLower/microsoft.web.webview2.$verLower.nupkg"
    Write-Host "Downloading official Microsoft.Web.WebView2 $WebView2Version..."
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -Uri $url -OutFile $NupkgPath -UseBasicParsing
  }
  Write-Host "Extracting WebView2 assemblies..."
  $zipCopy = "$NupkgPath.zip"
  Copy-Item -Force $NupkgPath $zipCopy
  Expand-Archive -Path $zipCopy -DestinationPath $ExtractDir -Force
  Remove-Item -Force $zipCopy -ErrorAction SilentlyContinue
}

# Locate net462 or net45 WebView2 assemblies
$LibDir = Join-Path $ExtractDir 'lib\net462'
if (-not (Test-Path $LibDir)) {
  $LibDir = Join-Path $ExtractDir 'lib\net45'
}
$CoreDll = Join-Path $LibDir 'Microsoft.Web.WebView2.Core.dll'
$WpfDll = Join-Path $LibDir 'Microsoft.Web.WebView2.Wpf.dll'
$LoaderDll = Join-Path $ExtractDir 'runtimes\win-x64\native\WebView2Loader.dll'

foreach ($f in @($CoreDll, $WpfDll, $LoaderDll)) {
  if (-not (Test-Path $f)) {
    throw "Missing WebView2 binary in NuGet package: $f"
  }
}

Copy-Item -Force $CoreDll (Join-Path $BinDir 'Microsoft.Web.WebView2.Core.dll')
Copy-Item -Force $WpfDll (Join-Path $BinDir 'Microsoft.Web.WebView2.Wpf.dll')
Copy-Item -Force $LoaderDll (Join-Path $BinDir 'WebView2Loader.dll')

if ($DownloadOnly) {
  Write-Host "WebView2 binaries ready in $BinDir"
  exit 0
}

# 2. Locate Windows built-in .NET Framework 4.8 C# compiler & WPF reference assemblies
$NetFxDir = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319'
$CscExe = Join-Path $NetFxDir 'csc.exe'
$WpfRefDir = Join-Path $NetFxDir 'WPF'
if (-not (Test-Path $CscExe)) {
  throw "csc.exe not found at $CscExe"
}

$SourceFile = Join-Path $OverlayDir 'AiDormOverlay.cs'
$ManifestFile = Join-Path $OverlayDir 'app.manifest'
$OutExe = Join-Path $BinDir 'AiDormOverlay.exe'

$cscArgs = @(
  '/nologo',
  '/target:winexe',
  '/platform:x64',
  '/optimize+',
  '/utf8output',
  "/win32manifest:$ManifestFile",
  "/out:$OutExe",
  "/r:$NetFxDir\System.dll",
  "/r:$NetFxDir\System.Core.dll",
  "/r:$NetFxDir\System.Drawing.dll",
  "/r:$NetFxDir\System.Net.Http.dll",
  "/r:$NetFxDir\System.Web.Extensions.dll",
  "/r:$NetFxDir\System.Windows.Forms.dll",
  "/r:$NetFxDir\System.Xaml.dll",
  "/r:$WpfRefDir\WindowsBase.dll",
  "/r:$WpfRefDir\PresentationCore.dll",
  "/r:$WpfRefDir\PresentationFramework.dll",
  "/r:$(Join-Path $BinDir 'Microsoft.Web.WebView2.Core.dll')",
  "/r:$(Join-Path $BinDir 'Microsoft.Web.WebView2.Wpf.dll')",
  $SourceFile
)

Write-Host "Compiling AiDormOverlay.exe with csc.exe..."
& $CscExe @cscArgs
if ($LASTEXITCODE -ne 0) {
  throw "csc.exe failed with exit code $LASTEXITCODE"
}

$sizeKb = [Math]::Round((Get-Item $OutExe).Length / 1KB, 1)
Write-Host "Built $OutExe ($sizeKb KB) successfully."
