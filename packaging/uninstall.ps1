param(
  [string]$ProfileDir = '',
  [string]$AppDir = '',
  [switch]$Yes
)

$ErrorActionPreference = 'Stop'
$BundleName = '@local/surfcore-unified'

function Read-Json($path) {
  if (-not (Test-Path -LiteralPath $path)) { return $null }
  try {
    $text = [System.IO.File]::ReadAllText($path, [System.Text.Encoding]::UTF8)
    if ($text.Length -gt 0 -and [int]$text[0] -eq 0xFEFF) { $text = $text.Substring(1) }
    return ($text | ConvertFrom-Json)
  } catch { return $null }
}
function Write-Json($path, $obj) {
  $json = ($obj | ConvertTo-Json -Depth 40) + "`n"
  [System.IO.File]::WriteAllText($path, $json, (New-Object System.Text.UTF8Encoding($false)))
}

$profDir = $ProfileDir
if (-not $profDir -and $env:DSH_PROFILE_DIR -and (Test-Path -LiteralPath (Join-Path $env:DSH_PROFILE_DIR 'package.json'))) { $profDir = $env:DSH_PROFILE_DIR }
if (-not $profDir) {
  $dshHome = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE '.dsh' }
  $desktop = Join-Path $dshHome 'profiles\desktop'
  if (Test-Path -LiteralPath (Join-Path $desktop 'package.json')) { $profDir = $desktop }
}
if (-not $profDir -or -not (Test-Path -LiteralPath (Join-Path $profDir 'package.json'))) {
  Write-Host '未找到 DSH profile，请用 -ProfileDir 指定。' -ForegroundColor Red
  exit 1
}
$profDir = (Resolve-Path -LiteralPath $profDir).Path
Write-Host "profile = $profDir"

$ts = Get-Date -Format 'yyyyMMddHHmmss'
$pkgFile = Join-Path $profDir 'package.json'
Copy-Item -LiteralPath $pkgFile -Destination (Join-Path $profDir "package.json.bak-uninstall-$ts") -Force
$pkg = Read-Json $pkgFile
if ($pkg) {
  $deps = $pkg.PSObject.Properties['dependencies']
  if ($deps -and $deps.Value) {
    $p = $deps.Value.PSObject.Properties[$BundleName]
    if ($p) { $deps.Value.PSObject.Properties.Remove($BundleName); Write-Host "已移除依赖 $BundleName" -ForegroundColor Green }
  }
  $dsh = $pkg.PSObject.Properties['dsh']
  if ($dsh -and $dsh.Value) {
    $prof = $dsh.Value.PSObject.Properties['profile']
    if ($prof -and $prof.Value) {
      $bp = $prof.Value.PSObject.Properties['bundles']
      if ($bp -and $bp.Value) {
        $new = @($bp.Value | Where-Object { $_ -ne $BundleName })
        $bp.Value = $new
        Write-Host '已从 dsh.profile.bundles 移除' -ForegroundColor Green
      }
    }
  }
  Write-Json $pkgFile $pkg
}

$linkDir = Join-Path $profDir 'node_modules\@local\surfcore-unified'
if (Test-Path -LiteralPath $linkDir) {
  $item = Get-Item -LiteralPath $linkDir -Force
  if ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) {
    & cmd.exe /c ('rmdir "' + $linkDir + '"') | Out-Null
    Write-Host '已移除目录联接' -ForegroundColor Green
  } else {
    Write-Host "警告：$linkDir 不是联接，未删除，请手动处理。" -ForegroundColor Yellow
  }
}
$dshHome = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE '.dsh' }
$appDir = $AppDir
if (-not $appDir) { $appDir = Join-Path $dshHome 'surfcore-unified-app' }
if (Test-Path -LiteralPath $appDir) {
  try { Remove-Item -LiteralPath $appDir -Recurse -Force; Write-Host '已移除程序目录 surfcore-unified-app' -ForegroundColor Green } catch { Write-Host "程序目录未能删除，请手动处理：$appDir" -ForegroundColor Yellow }
}
Write-Host ''
Write-Host '卸载完成（数据目录保留，未删除）：%USERPROFILE%\.dsh\surfcore-unified' -ForegroundColor Cyan
Write-Host '如需彻底清理，请手动删除该数据目录。重启 DSH 后生效。' -ForegroundColor Cyan
if (-not $Yes) { Read-Host '按回车退出' }
