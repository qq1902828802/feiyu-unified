param(
  [string]$DataPack = '',
  [string]$DataDir = '',
  [string]$AppDir = '',
  [string]$ProfileDir = '',
  [string]$Password = '',
  [switch]$Yes
)

$ErrorActionPreference = 'Stop'
$PkgRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$dshHome = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE '.dsh' }

function Info($m) { Write-Host "[*] $m" -ForegroundColor Cyan }
function Ok($m) { Write-Host "    OK  $m" -ForegroundColor Green }
function Warn($m) { Write-Host "    !!  $m" -ForegroundColor Yellow }
function Fail($m) { Write-Host "    XX  $m" -ForegroundColor Red }

function Read-Json($path) {
  if (-not (Test-Path -LiteralPath $path)) { return $null }
  try {
    $text = [System.IO.File]::ReadAllText($path, [System.Text.Encoding]::UTF8)
    if ($text.Length -gt 0 -and [int]$text[0] -eq 0xFEFF) { $text = $text.Substring(1) }
    return ($text | ConvertFrom-Json)
  } catch { return $null }
}
function Write-Json($path, $obj) {
  $dir = Split-Path -Parent $path
  if ($dir -and -not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
  $json = ($obj | ConvertTo-Json -Depth 40) + "`n"
  [System.IO.File]::WriteAllText($path, $json, (New-Object System.Text.UTF8Encoding($false)))
}
function Ensure-Obj($obj, $name) {
  $p = $obj.PSObject.Properties[$name]
  if (-not $p -or $null -eq $p.Value -or ($p.Value -isnot [System.Management.Automation.PSCustomObject])) {
    $obj | Add-Member -NotePropertyName $name -NotePropertyValue ([pscustomobject]@{}) -Force
    return $obj.PSObject.Properties[$name].Value
  }
  return $p.Value
}
function Set-Prop($obj, $name, $value) {
  $p = $obj.PSObject.Properties[$name]
  if ($p) { $p.Value = $value } else { $obj | Add-Member -NotePropertyName $name -NotePropertyValue $value }
}
function Get-Prop($obj, $name, $default = $null) {
  $p = $obj.PSObject.Properties[$name]
  if ($p) { return $p.Value }
  return $default
}
function Find-Node {
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $bases = @(
    (Join-Path $env:ProgramFiles 'DeepSeek Harness'),
    (Join-Path ${env:ProgramFiles(x86)} 'DeepSeek Harness'),
    (Join-Path $env:LOCALAPPDATA 'Programs\DeepSeek Harness')
  )
  foreach ($b in $bases) {
    if (-not $b) { continue }
    $p = Join-Path $b 'resources\runtime\primary-runtime\dependencies\node\bin\node.exe'
    if (Test-Path -LiteralPath $p) { return $p }
  }
  return ''
}
function Repair-ConfigPaths($dataDir) {
  $cfgPath = Join-Path $dataDir 'config.json'
  if (-not (Test-Path -LiteralPath $cfgPath)) { return }
  $cfg = Read-Json $cfgPath
  if (-not $cfg) { return }
  $adv = Ensure-Obj $cfg 'advanced'
  $sv2 = Ensure-Obj $adv 'socialV2'
  $sing = Ensure-Obj $sv2 'sing'
  Set-Prop $sing 'root' ((Join-Path $dataDir 'qq-ai-sing-data') -replace '\\', '/')
  Set-Prop $sing 'script' ((Join-Path $dataDir 'qq-ai-sing\pipeline\cover_job.py') -replace '\\', '/')
  $jd = $sing.PSObject.Properties['jobsDir']; if ($jd -and $jd.Value) { $jd.Value = '' }
  $py = $sing.PSObject.Properties['python']; if ($py -and $py.Value -and -not (Test-Path -LiteralPath ([string]$py.Value))) { $py.Value = '' }
  $voice = Ensure-Obj $cfg 'voice'
  $vr = $voice.PSObject.Properties['runtimeDir']
  if (-not $vr -or -not $vr.Value) { Set-Prop $voice 'runtimeDir' 'runtime/voice-runtime' }
  $qq = Ensure-Obj $cfg 'qq'
  foreach ($k in @('snowlumaHome', 'snowlumaLauncher')) {
    $p = $qq.PSObject.Properties[$k]
    if ($p -and $p.Value -and -not (Test-Path -LiteralPath ([string]$p.Value))) { $p.Value = '' }
  }
  Write-Json $cfgPath $cfg
  $curPath = Join-Path $dataDir 'characters\current.json'
  if (Test-Path -LiteralPath $curPath) {
    $cur = Read-Json $curPath
    if ($cur -and $cur.id) { Set-Prop $cur 'dir' (Join-Path $dataDir ("characters\" + $cur.id)); Write-Json $curPath $cur }
  }
}

function Import-DataPackFallback($dataDir, $packFile, $password) {
  $ts = Get-Date -Format 'yyyyMMddHHmmss'
  $tmp = Join-Path $env:TEMP "surfcore-datapack-$ts"
  New-Item -ItemType Directory -Force -Path $tmp | Out-Null
  $isZip = $false
  try {
    $fs = [System.IO.File]::OpenRead($packFile)
    $b = New-Object byte[] 2
    [void]$fs.Read($b, 0, 2)
    $fs.Close()
    if ($b[0] -eq 0x50 -and $b[1] -eq 0x4b) { $isZip = $true }
  } catch {}
  if ($isZip) {
    $rar = @('C:\Program Files\WinRAR\WinRAR.exe', 'C:\Program Files (x86)\WinRAR\WinRAR.exe') | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if ($rar) {
      & $rar x -inul "-p$password" $packFile "$tmp\"
    } else {
      $seven = Get-Command 7z.exe -ErrorAction SilentlyContinue
      if (-not $seven) {
        foreach ($cand in @('C:\Program Files\7-Zip\7z.exe', 'C:\Program Files (x86)\7-Zip\7z.exe')) { if (Test-Path -LiteralPath $cand) { $seven = $cand; break } }
      }
      if (-not $seven) { throw '加密数据整包需要 node 或 WinRAR/7-Zip 解压' }
      $sevenPath = if ($seven -is [string]) { $seven } else { $seven.Source }
      & $sevenPath x -y "-p$password" "-o$tmp" $packFile | Out-Null
    }
  } else {
    $tar = Get-Command tar.exe -ErrorAction SilentlyContinue
    if (-not $tar) { throw '找不到 node 和 tar.exe，无法导入数据整包' }
    & $tar.Source -xzf $packFile -C $tmp
  }
  if (-not (Test-Path -LiteralPath (Join-Path $tmp 'manifest.json'))) { throw '数据整包解压失败（密码错误？）或缺少 manifest.json' }
  $manifest = Read-Json (Join-Path $tmp 'manifest.json')
  if (-not $manifest -or $manifest.format -ne 'surfcore-data-pack') { throw '不是 SurfCore 数据整包（format 不匹配）' }
  $oldIndex = Read-Json (Join-Path $dataDir 'characters\index.json')
  $backup = Join-Path $dataDir ("backups\data-pack-backup-$ts")
  New-Item -ItemType Directory -Force -Path $backup | Out-Null
  foreach ($item in Get-ChildItem -LiteralPath $tmp -Force) {
    if ($item.Name -eq 'manifest.json') { continue }
    $dst = Join-Path $dataDir $item.Name
    if (Test-Path -LiteralPath $dst) {
      if ($item.Name -eq 'state.db') { continue }
      try { Copy-Item -LiteralPath $dst -Destination (Join-Path $backup $item.Name) -Recurse -Force } catch {}
      if ($item.PSIsContainer) { Remove-Item -LiteralPath $dst -Recurse -Force } else { Remove-Item -LiteralPath $dst -Force }
    }
    Copy-Item -LiteralPath $item.FullName -Destination $dst -Recurse -Force
  }
  $packIndex = Read-Json (Join-Path $dataDir 'characters\index.json')
  if (-not $packIndex) { $packIndex = [pscustomobject]@{ version = 1; currentId = ''; epoch = 0; characters = @() } }
  $chars = @()
  if (Get-Prop $packIndex 'characters') { $chars = @($packIndex.characters) }
  $existingChars = @()
  if ($oldIndex -and (Get-Prop $oldIndex 'characters')) { $existingChars = @($oldIndex.characters) }
  foreach ($e in $existingChars) {
    if (-not $e -or -not $e.id) { continue }
    $has = $false
    foreach ($c in $chars) { if ($c.id -eq $e.id) { $has = $true; break } }
    if (-not $has -and (Test-Path -LiteralPath (Join-Path $dataDir ("characters\" + $e.id)))) { $chars += $e }
  }
  Set-Prop $packIndex 'characters' $chars
  $packCur = Read-Json (Join-Path $dataDir 'characters\current.json')
  $curId = ''
  if ($packCur -and $packCur.id) { $curId = [string]$packCur.id }
  elseif ($manifest.currentCharacter -and $manifest.currentCharacter.id) { $curId = [string]$manifest.currentCharacter.id }
  if ($curId) {
    $oldEpoch = 0
    if ($oldIndex -and (Get-Prop $oldIndex 'epoch')) { $oldEpoch = [int]$oldIndex.epoch }
    $epoch = [Math]::Max($oldEpoch, [int](Get-Prop $packIndex 'epoch' 0)) + 1
    $name = $curId
    if ($packCur -and $packCur.name) { $name = [string]$packCur.name }
    elseif ($manifest.currentCharacter -and $manifest.currentCharacter.name) { $name = [string]$manifest.currentCharacter.name }
    Set-Prop $packIndex 'currentId' $curId
    Set-Prop $packIndex 'epoch' $epoch
    $curObj = [pscustomobject]@{ version = 1; id = $curId; name = $name; epoch = $epoch; dir = (Join-Path $dataDir ("characters\" + $curId)); switchedAt = (Get-Date).ToUniversalTime().ToString('o') }
    Write-Json (Join-Path $dataDir 'characters\current.json') $curObj
  }
  Write-Json (Join-Path $dataDir 'characters\index.json') $packIndex
  Repair-ConfigPaths $dataDir
  Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
  return [pscustomobject]@{ ok = $true; files = @($manifest.files).Count; backup = $backup; current = $curId; fallback = $true }
}

Write-Host '============================================================' -ForegroundColor Cyan
Write-Host '  SurfCore 一体版 — 导入白米数据整包' -ForegroundColor Cyan
Write-Host '============================================================' -ForegroundColor Cyan

Info '定位数据整包'
if (-not $DataPack) {
  foreach ($pattern in @('SurfCore-baimi-data-pack*.zip', '大肥鱼白米数据包*.zip', '*数据整包*.zip', '*数据整包*.tar.gz')) {
    $found = @(Get-ChildItem -LiteralPath $PkgRoot -Filter $pattern -File | Sort-Object Name -Descending)
    if ($found.Count -gt 0) { $DataPack = $found[0].FullName; break }
  }
}
if (-not $DataPack -or -not (Test-Path -LiteralPath $DataPack)) {
  Fail '未找到数据整包（SurfCore-baimi-data-pack*.zip / 大肥鱼白米数据包*.zip）。请把数据整包和本脚本放在同一目录，或用 -DataPack 指定。'
  if (-not $Yes) { Read-Host '按回车退出' }
  exit 1
}
Ok "数据整包 = $DataPack"

if (-not $Password) {
  $Password = Read-Host '请输入数据整包密码'
}
if (-not $Password) {
  Fail '未输入密码，已取消。'
  if (-not $Yes) { Read-Host '按回车退出' }
  exit 1
}

$dataDir = $DataDir
if (-not $dataDir) { $dataDir = $env:SURFCORE_UNIFIED_DATA_DIR }
if (-not $dataDir) { $dataDir = Join-Path $dshHome 'surfcore-unified' }
$dataDir = [System.IO.Path]::GetFullPath($dataDir)
if (-not (Test-Path -LiteralPath $dataDir)) {
  Fail "数据目录不存在：$dataDir。请先运行「安装.bat」安装主包。"
  if (-not $Yes) { Read-Host '按回车退出' }
  exit 1
}
Ok "数据目录 = $dataDir"

$appDir = $AppDir
if (-not $appDir) { $appDir = Join-Path $dshHome 'surfcore-unified-app' }
$appDir = [System.IO.Path]::GetFullPath($appDir)
$importScript = Join-Path $appDir 'plugin\scripts\import-data-pack.mjs'
if (-not (Test-Path -LiteralPath $importScript)) {
  $cand = $null
  $profilesRoot = Join-Path $dshHome 'profiles'
  if (Test-Path -LiteralPath $profilesRoot) {
    foreach ($p in @(Get-ChildItem -LiteralPath $profilesRoot -Directory)) {
      $link = Join-Path $p.FullName 'node_modules\@local\surfcore-unified\scripts\import-data-pack.mjs'
      if (Test-Path -LiteralPath $link) { $cand = $link; break }
    }
  }
  if ($cand) { $importScript = $cand; $appDir = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $cand)) }
}
if (-not (Test-Path -LiteralPath $importScript)) {
  Fail '找不到已安装的插件（import-data-pack.mjs）。请先运行同目录的「安装.bat」安装主包。'
  if (-not $Yes) { Read-Host '按回车退出' }
  exit 1
}
Ok "插件目录 = $appDir"

$node = Find-Node
if ($node) { Ok "node = $node" } else { Warn '未找到 node.exe，将使用备用解压/合并方式' }

$imported = $false
if ($node) {
  try {
    $outText = & $node $importScript --data $dataDir --file $DataPack --password $Password 2>&1
    $code = $LASTEXITCODE
    $text = ($outText | Out-String)
    if ($code -eq 0) {
      try {
        $r = $text | ConvertFrom-Json
        if ($r.ok) {
          $curName = ''
          $curId = ''
          if ($r.current) { $curName = [string]$r.current.name; $curId = [string]$r.current.id }
          Ok "已导入：$($r.files) 个文件；当前角色 $curName（$curId）；备份 $($r.backup)"
          $imported = $true
        }
      } catch {}
    }
    if (-not $imported) { Warn "node 导入失败（exit=$code）：$($text.Trim())" }
  } catch { Warn "node 导入异常：$($_.Exception.Message)" }
}
if (-not $imported) {
  try {
    $r = Import-DataPackFallback $dataDir $DataPack $Password
    Ok "已导入（备用方式）：$($r.files) 个文件；当前角色 $($r.current)；备份 $($r.backup)"
    $imported = $true
  } catch { Fail "数据整包导入失败：$($_.Exception.Message)" }
}
if ($imported) {
  Repair-ConfigPaths $dataDir
  Write-Host ''
  Write-Host '导入完成。请重启 DSH（或重载 SurfCore 插件）后生效；' -ForegroundColor Cyan
  Write-Host '默认角色大肥鱼保留，当前角色已切到白米；想切回可在 设置 → 角色 里加载。' -ForegroundColor Cyan
} else {
  Write-Host ''
  Write-Host '导入失败：请确认密码正确（密码请向作者获取）且数据整包完整。' -ForegroundColor Red
}
Write-Host ''
if (-not $Yes) { Read-Host '按回车退出' }
if (-not $imported) { exit 1 }
