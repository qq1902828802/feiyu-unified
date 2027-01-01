param(
  [string]$ProfileDir = '',
  [string]$DataDir = '',
  [string]$AppDir = '',
  [string]$MainPack = '',
  [switch]$NoBackup,
  [switch]$Yes,
  [switch]$Test
)

$ErrorActionPreference = 'Stop'
$PkgRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$PkgVersion = '0.1.0'
$BundleName = '@local/surfcore-unified'
$script:fail = 0
$dshHome = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE '.dsh' }

function Info($m) { Write-Host "[*] $m" -ForegroundColor Cyan }
function Ok($m) { Write-Host "    OK  $m" -ForegroundColor Green }
function Warn($m) { Write-Host "    !!  $m" -ForegroundColor Yellow }
function Fail($m) { Write-Host "    XX  $m" -ForegroundColor Red; $script:fail++ }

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

function Find-ProfileDir {
  if ($ProfileDir) {
    if (Test-Path -LiteralPath (Join-Path $ProfileDir 'package.json')) { return (Resolve-Path -LiteralPath $ProfileDir).Path }
    Warn "指定的 profile 目录无效：$ProfileDir"
  }
  if ($env:DSH_PROFILE_DIR -and (Test-Path -LiteralPath (Join-Path $env:DSH_PROFILE_DIR 'package.json'))) {
    return (Resolve-Path -LiteralPath $env:DSH_PROFILE_DIR).Path
  }
  $profilesRoot = Join-Path $dshHome 'profiles'
  if (Test-Path -LiteralPath $profilesRoot) {
    $cands = @(Get-ChildItem -LiteralPath $profilesRoot -Directory | Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'package.json') })
    $desktop = $cands | Where-Object { $_.Name -eq 'desktop' } | Select-Object -First 1
    if ($desktop) { return $desktop.FullName }
    if ($cands.Count -eq 1) { return $cands[0].FullName }
    if ($cands.Count -gt 1) {
      Write-Host '找到多个 DSH profile：'
      foreach ($c in $cands) { Write-Host "    $($c.FullName)" }
      if ($Yes) { return $cands[0].FullName }
      $inputDir = Read-Host '请输入要安装到的 profile 目录（留空退出）'
      if ($inputDir -and (Test-Path -LiteralPath (Join-Path $inputDir 'package.json'))) { return (Resolve-Path -LiteralPath $inputDir).Path }
      return ''
    }
  }
  if ($Yes) { return '' }
  $inputDir = Read-Host '未自动找到 DSH profile（含 package.json），请输入 profile 目录（留空退出）'
  if ($inputDir -and (Test-Path -LiteralPath (Join-Path $inputDir 'package.json'))) { return (Resolve-Path -LiteralPath $inputDir).Path }
  return ''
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

function Find-DshVersion {
  $cmd = Get-Command dsh -ErrorAction SilentlyContinue
  if ($cmd) {
    try { $v = (& $cmd.Source --version 2>$null | Select-Object -First 1); if ($v) { return [string]$v } } catch {}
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

function Backup-Dir($dir) {
  if (-not (Test-Path -LiteralPath $dir)) { return '' }
  $ts = Get-Date -Format 'yyyyMMddHHmmss'
  $backup = Join-Path $dir ("backups\pre-install-$ts")
  New-Item -ItemType Directory -Force -Path $backup | Out-Null
  $skip = @('runtime', 'backups', 'agents', 'shots', 'voice', 'secrets.json')
  foreach ($item in Get-ChildItem -LiteralPath $dir -Force) {
    if ($skip -contains $item.Name) { continue }
    try { Copy-Item -LiteralPath $item.FullName -Destination (Join-Path $backup $item.Name) -Recurse -Force } catch {}
  }
  return $backup
}

function Find-SnowLumaDir {
  $cands = @(
    (Join-Path $env:USERPROFILE 'SnowLuma'),
    'D:\SnowLuma',
    'C:\SnowLuma',
    (Join-Path $env:LOCALAPPDATA 'SnowLuma'),
    (Join-Path $env:ProgramFiles 'SnowLuma'),
    (Join-Path ${env:ProgramFiles(x86)} 'SnowLuma')
  )
  foreach ($c in $cands) {
    if (-not $c) { continue }
    if ((Test-Path -LiteralPath (Join-Path $c 'node.exe')) -or (Test-Path -LiteralPath (Join-Path $c 'start-hidden.vbs')) -or (Test-Path -LiteralPath (Join-Path $c 'package.json'))) { return $c }
  }
  return ''
}

function Find-DoubaoExe {
  $cands = @(
    'D:\Doubao\app\Doubao.exe',
    'D:\Program Files (x86)\Doubao\app\Doubao.exe',
    'D:\Program Files\Doubao\app\Doubao.exe',
    (Join-Path $env:ProgramFiles 'Doubao\app\Doubao.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'Doubao\app\Doubao.exe'),
    (Join-Path $env:LOCALAPPDATA 'Doubao\app\Doubao.exe'),
    (Join-Path $env:LOCALAPPDATA 'Programs\Doubao\app\Doubao.exe'),
    (Join-Path $env:ProgramFiles 'Doubao\Doubao.exe'),
    (Join-Path $env:LOCALAPPDATA 'Doubao\Doubao.exe')
  )
  foreach ($c in $cands) { if ($c -and (Test-Path -LiteralPath $c -PathType Leaf)) { return $c } }
  try {
    $keys = @('HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*')
    foreach ($k in $keys) {
      foreach ($item in @(Get-ItemProperty $k -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -match '豆包|Doubao' })) {
        $loc = [string]$item.InstallLocation
        if ($loc) {
          foreach ($sub in @('app\Doubao.exe', 'Doubao.exe')) {
            $p = Join-Path $loc $sub
            if (Test-Path -LiteralPath $p -PathType Leaf) { return $p }
          }
        }
        $icon = [string]$item.DisplayIcon
        if ($icon) {
          $iconPath = (($icon -split ',')[0]).Trim().Trim('"')
          if ($iconPath -and (Test-Path -LiteralPath $iconPath -PathType Leaf)) {
            $dir = Split-Path -Parent $iconPath
            foreach ($sub in @('app\Doubao.exe', 'Doubao.exe')) {
              $p = Join-Path $dir $sub
              if (Test-Path -LiteralPath $p -PathType Leaf) { return $p }
            }
          }
        }
      }
    }
  } catch {}
  return ''
}

function Find-SingRuntime {
  $cands = @('D:\sing-runtime', (Join-Path $env:USERPROFILE 'sing-runtime'), 'C:\sing-runtime')
  foreach ($c in $cands) {
    if (-not $c) { continue }
    $rvc = Join-Path $c 'RVC'
    $uvr = Join-Path $c 'UVR'
    if ((Test-Path -LiteralPath (Join-Path $rvc 'runtime\python.exe')) -or (Test-Path -LiteralPath (Join-Path $uvr 'venv\Scripts\python.exe'))) {
      return [pscustomobject]@{ Base = $c; Rvc = $rvc; Uvr = $uvr; RvcPy = (Join-Path $rvc 'runtime\python.exe'); UvrPy = (Join-Path $uvr 'venv\Scripts\python.exe') }
    }
  }
  return $null
}

function Patch-PainterExe($pluginDir, $exe) {
  $file = Join-Path $pluginDir 'lib\modules\painter.js'
  if (-not (Test-Path -LiteralPath $file)) { return $false }
  try {
    $text = [System.IO.File]::ReadAllText($file, [System.Text.Encoding]::UTF8)
    $escaped = ([string]$exe).Replace('\', '\\').Replace("'", "\'")
    $new = [regex]::Replace($text, "appExe:\s*'[^']*'", "appExe: '$escaped'")
    if ($new -eq $text) { return $false }
    [System.IO.File]::WriteAllText($file, $new, (New-Object System.Text.UTF8Encoding($false)))
    return $true
  } catch { return $false }
}

function Extract-MainPack($zipPath, $dest) {
  $tar = Get-Command tar.exe -ErrorAction SilentlyContinue
  if ($tar) {
    & $tar.Source -xf $zipPath -C $dest
    if ($LASTEXITCODE -eq 0) { return $true }
  }
  try {
    Expand-Archive -LiteralPath $zipPath -DestinationPath $dest -Force
    return $true
  } catch { return $false }
}

# ============================== 开始 ==============================
Write-Host '============================================================' -ForegroundColor Cyan
Write-Host "  SurfCore 一体版 安装程序 v$PkgVersion" -ForegroundColor Cyan
Write-Host '============================================================' -ForegroundColor Cyan

Info '定位主包压缩包'
$ExtractedMain = ''
if (-not $MainPack) {
  foreach ($pattern in @('SurfCore-main*.zip', '*主包*.zip')) {
    $found = @(Get-ChildItem -LiteralPath $PkgRoot -Filter $pattern -File | Sort-Object Name -Descending)
    if ($found.Count -gt 0) { $MainPack = $found[0].FullName; break }
  }
}
if (-not $MainPack -or -not (Test-Path -LiteralPath $MainPack)) {
  $looksExtracted = (Test-Path -LiteralPath (Join-Path $PkgRoot 'plugin\index.js')) -and (Test-Path -LiteralPath (Join-Path $PkgRoot 'manifest.json')) -and (Test-Path -LiteralPath (Join-Path $PkgRoot '主包数据模板'))
  if ($looksExtracted) {
    $ExtractedMain = $PkgRoot
    Ok "检测到已解压的主包目录：$ExtractedMain"
  } else {
    Write-Host "未找到主包压缩包（SurfCore-main*.zip / *主包*.zip），当前目录也不是解压后的主包。请把主包 zip 和 安装.bat 放在同一目录，或解压主包后运行里面的 安装.bat，或用 -MainPack 指定。" -ForegroundColor Red
    exit 1
  }
} else {
  Ok "主包 = $MainPack"
}

Info '定位 DSH profile'
$profDir = Find-ProfileDir
if (-not $profDir) { Write-Host '未找到 DSH profile，请用 -ProfileDir 指定（例如 C:\Users\你\.dsh\profiles\desktop）。' -ForegroundColor Red; exit 1 }
Ok "profile = $profDir"

$node = Find-Node
if ($node) { Ok "node = $node" } else { Warn '未找到 node.exe（自检会跳过语法检查/整包校验）' }
$dshVer = Find-DshVersion
if ($dshVer) {
  if ($dshVer -notmatch '^0\.3\.') {
    Warn "检测到 DSH 版本 $dshVer；本包按 0.3.0-rc.2 构建，可能不兼容。"
    if (-not $Yes) {
      $ans = Read-Host '仍要继续安装吗？(Y/n)'
      if ($ans -and $ans.ToLower() -ne 'y') { Write-Host '已取消。'; exit 0 }
    }
  } else { Ok "DSH 版本 = $dshVer" }
} else {
  Warn '未能自动检测 DSH 版本（本包适配 0.3.0-rc.2）；如果版本不同可能不兼容，继续尝试。'
}

$dataDir = $DataDir
if (-not $dataDir) { $dataDir = $env:SURFCORE_UNIFIED_DATA_DIR }
if (-not $dataDir) { $dataDir = Join-Path $dshHome 'surfcore-unified' }
$dataDir = [System.IO.Path]::GetFullPath($dataDir)
if (-not $AppDir) { $AppDir = Join-Path $dshHome 'surfcore-unified-app' }
$AppDir = [System.IO.Path]::GetFullPath($AppDir)
Ok "数据目录 = $dataDir"
Ok "程序目录 = $AppDir"

$ts = Get-Date -Format 'yyyyMMddHHmmss'
if ($ExtractedMain) {
  Info '使用已解压的主包目录'
  $AppDir = $ExtractedMain
  $extractTmp = $ExtractedMain
  Ok "程序目录 = $AppDir"
} else {
  Info '解压主包'
  $extractTmp = Join-Path $dshHome (".surfcore-extract-$ts")
  if (Test-Path -LiteralPath $extractTmp) { Remove-Item -LiteralPath $extractTmp -Recurse -Force }
  New-Item -ItemType Directory -Force -Path $extractTmp | Out-Null
  if (-not (Extract-MainPack $MainPack $extractTmp)) { Write-Host "主包解压失败：$MainPack" -ForegroundColor Red; exit 1 }
}
$missing = @()
foreach ($n in @('plugin', '主包数据模板', 'weights', 'qq-ai-sing', 'manifest.json')) {
  if (-not (Test-Path -LiteralPath (Join-Path $extractTmp $n))) { $missing += $n }
}
if ($missing.Count -gt 0) { Write-Host "主包内容不完整，缺少：$($missing -join ', ')" -ForegroundColor Red; Remove-Item -LiteralPath $extractTmp -Recurse -Force; exit 1 }
Ok '主包内容检查通过'
if ($node) {
  try {
    $vout = & $node (Join-Path $extractTmp 'plugin\scripts\verify-package.mjs') $extractTmp 2>&1 | Out-String
    $vcode = $LASTEXITCODE
    if ($vcode -eq 0) { Ok '主包 manifest 校验通过' }
    else { Fail "主包校验失败：$($vout.Trim())"; Remove-Item -LiteralPath $extractTmp -Recurse -Force; exit 1 }
  } catch { Warn "主包校验跳过：$($_.Exception.Message)" }
}
if (-not $ExtractedMain -and (Test-Path -LiteralPath $AppDir)) {
  $bak = "$AppDir.bak-$ts"
  Move-Item -LiteralPath $AppDir -Destination $bak -Force
  Warn "旧程序目录已移到 $bak"
}
if (-not $ExtractedMain) {
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $AppDir) | Out-Null
  Move-Item -LiteralPath $extractTmp -Destination $AppDir -Force
}
$PluginSrc = Join-Path $AppDir 'plugin'
$TemplateSrc = Join-Path $AppDir '主包数据模板'
$WeightsSrc = Join-Path $AppDir 'weights'
$QqSingSrc = Join-Path $AppDir 'qq-ai-sing'
Ok "程序已解压到 $AppDir"

if (-not $NoBackup) {
  foreach ($f in @('package.json', 'cordis.patch.yml')) {
    $src = Join-Path $profDir $f
    if (Test-Path -LiteralPath $src) { Copy-Item -LiteralPath $src -Destination (Join-Path $profDir "$f.bak-surfcore-$ts") -Force }
  }
  Ok '已备份 profile 的 package.json / cordis.patch.yml'
}

Info '安装插件 bundle 到 profile'
$linkDir = Join-Path $profDir 'node_modules\@local\surfcore-unified'
$linkParent = Split-Path -Parent $linkDir
if (-not (Test-Path -LiteralPath $linkParent)) { New-Item -ItemType Directory -Force -Path $linkParent | Out-Null }
if (Test-Path -LiteralPath $linkDir) {
  $item = Get-Item -LiteralPath $linkDir -Force
  if ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) {
    & cmd.exe /c ('rmdir "' + $linkDir + '"') | Out-Null
  } else {
    $bak = "$linkDir.bak-$ts"
    Move-Item -LiteralPath $linkDir -Destination $bak -Force
    Warn "原有目录已移到 $bak"
  }
}
& cmd.exe /c ('mklink /J "' + $linkDir + '" "' + $PluginSrc + '"') | Out-Null
if ($LASTEXITCODE -eq 0 -and (Test-Path -LiteralPath $linkDir)) { Ok "已建立目录联接：$linkDir -> $PluginSrc" }
else { Fail "建立目录联接失败：$linkDir" }

$pkgFile = Join-Path $profDir 'package.json'
$pkg = Read-Json $pkgFile
if (-not $pkg) { Fail "profile package.json 解析失败：$pkgFile"; exit 1 }
$deps = Ensure-Obj $pkg 'dependencies'
Set-Prop $deps $BundleName ('link:' + ($PluginSrc -replace '\\', '/'))
$dsh = Ensure-Obj $pkg 'dsh'
$prof = Ensure-Obj $dsh 'profile'
$bundles = @()
$bProp = $prof.PSObject.Properties['bundles']
if ($bProp -and $bProp.Value) { $bundles = @($bProp.Value) }
if ($bundles -notcontains $BundleName) { $bundles += $BundleName }
Set-Prop $prof 'bundles' $bundles
Write-Json $pkgFile $pkg
Ok 'profile package.json 已更新（依赖 + dsh.profile.bundles）'

Info '写入数据目录'
if (-not (Test-Path -LiteralPath $dataDir)) { New-Item -ItemType Directory -Force -Path $dataDir | Out-Null }
if ((Test-Path -LiteralPath (Join-Path $dataDir 'config.json')) -and -not $NoBackup) {
  $bak = Backup-Dir $dataDir
  if ($bak) { Ok "已备份现有数据到 $bak" }
}
foreach ($item in Get-ChildItem -LiteralPath $TemplateSrc -Force) {
  Copy-Item -LiteralPath $item.FullName -Destination (Join-Path $dataDir $item.Name) -Recurse -Force
}
$weightsDst = Join-Path $dataDir 'weights'
$qqSingDst = Join-Path $dataDir 'qq-ai-sing'
New-Item -ItemType Directory -Force -Path $weightsDst, $qqSingDst | Out-Null
foreach ($item in Get-ChildItem -LiteralPath $WeightsSrc -Force) {
  Copy-Item -LiteralPath $item.FullName -Destination (Join-Path $weightsDst $item.Name) -Recurse -Force
}
foreach ($item in Get-ChildItem -LiteralPath $QqSingSrc -Force) {
  Copy-Item -LiteralPath $item.FullName -Destination (Join-Path $qqSingDst $item.Name) -Recurse -Force
}
Ok '默认数据模板 / 权重 / qq-ai-sing 已复制'

$secretsFile = Join-Path $dataDir 'secrets.json'
if (-not (Test-Path -LiteralPath $secretsFile)) {
  Write-Json $secretsFile ([pscustomobject]@{ qq = [pscustomobject]@{ accessToken = '' }; bili = [pscustomobject]@{ cookie = '' } })
  Ok '已生成 secrets.json 模板（凭据自己填）'
}
$singCfgFile = Join-Path $dataDir 'qq-ai-sing\pipeline\config.local.json'
if (-not (Test-Path -LiteralPath $singCfgFile)) {
  $singCfg = [pscustomobject]@{
    dataRoot = ((Join-Path $dataDir 'qq-ai-sing-data') -replace '\\', '/')
    voiceId = 'klee_full'
    voiceLabel = '可莉（全音域）'
    rvcHome = ''
    rvcModel = 'klee_full.pth'
    rvcIndex = 'klee_full/added_IVF6549_Flat_nprobe_1_klee_full_v2.index'
    uvrHome = ''
    uvrWeight = 'MelBandRoformer.ckpt'
    uvrConfig = 'config_vocals_mel_band_roformer_kim.yaml'
    rvcPy = ''
    uvrPy = ''
  }
  Write-Json $singCfgFile $singCfg
  Ok '已生成 qq-ai-sing\pipeline\config.local.json 模板'
}
Repair-ConfigPaths $dataDir
Ok 'config.json 路径已按目标机改写'

Info '检测第三方软件路径'
$cfgFile = Join-Path $dataDir 'config.json'
$cfg = Read-Json $cfgFile
if (-not $cfg) { $cfg = [pscustomobject]@{} }
$qqCfg = Ensure-Obj $cfg 'qq'
$advCfg = Ensure-Obj $cfg 'advanced'
$sv2Cfg = Ensure-Obj $advCfg 'socialV2'
$singCfg = Ensure-Obj $sv2Cfg 'sing'
$voiceCfg = Ensure-Obj $cfg 'voice'

# SnowLuma
$snowDir = ''
$existingSnow = [string](Get-Prop $qqCfg 'snowlumaHome' '')
if ($existingSnow -and (Test-Path -LiteralPath $existingSnow -PathType Container)) { $snowDir = $existingSnow }
if (-not $snowDir) { $snowDir = Find-SnowLumaDir }
if (-not $snowDir -and -not $Yes) {
  $ans = Read-Host '未自动找到 SnowLuma，请输入 SnowLuma 目录（留空跳过）'
  if ($ans -and (Test-Path -LiteralPath $ans -PathType Container)) { $snowDir = $ans }
}
if ($snowDir) {
  Set-Prop $qqCfg 'snowlumaHome' $snowDir
  $nodeExe = Join-Path $snowDir 'node.exe'
  if (Test-Path -LiteralPath $nodeExe -PathType Leaf) { Set-Prop $qqCfg 'snowlumaLauncher' $nodeExe }
  Ok "SnowLuma = $snowDir"
} else {
  Warn '未找到 SnowLuma（QQ 模块会 pending；装好后在 设置 → QQ 填 SnowLuma 目录/启动程序/地址/token）'
}

# 豆包（插件里 painter.js 的 appExe 是写死的，这里在解压出来的程序目录里改掉）
$doubaoExe = Find-DoubaoExe
if (-not $doubaoExe -and -not $Yes) {
  $ans = Read-Host '未自动找到豆包客户端，请输入 Doubao.exe 路径（留空跳过）'
  if ($ans -and (Test-Path -LiteralPath $ans -PathType Leaf)) { $doubaoExe = $ans }
}
if ($doubaoExe) {
  $patched = Patch-PainterExe $PluginSrc $doubaoExe
  if ($patched) { Ok "豆包 = $doubaoExe（已写入绘图配置）" }
  else { Warn "找到豆包 $doubaoExe，但写入绘图配置失败（检查 plugin\lib\modules\painter.js）" }
} else {
  Warn '未找到豆包（绘图/豆包问答不可用；把豆包装到默认位置或重跑安装并指定 Doubao.exe 路径）'
}

# 语音运行时
$voiceRuntime = ''
foreach ($rel in @('runtime\voice-runtime', 'runtime\voice-local')) {
  $cand = Join-Path $dataDir $rel
  if (Test-Path -LiteralPath (Join-Path $cand 'run.bat') -PathType Leaf) { $voiceRuntime = $rel; break }
}
if ($voiceRuntime) {
  Set-Prop $voiceCfg 'runtimeDir' ($voiceRuntime -replace '\\', '/')
  Ok "语音运行时 = $voiceRuntime"
} else {
  Warn '未安装语音运行时（voice 模块 pending；按 程序目录\docs\recipes\语音运行时.txt 安装）'
}

# 唱歌运行时
$sing = Find-SingRuntime
if (-not $sing -and -not $Yes) {
  $ans = Read-Host '未自动找到唱歌运行时（D:\sing-runtime\RVC + UVR），请输入 sing-runtime 根目录（留空跳过）'
  if ($ans -and (Test-Path -LiteralPath $ans -PathType Container)) {
    $sing = [pscustomobject]@{ Base = $ans; Rvc = (Join-Path $ans 'RVC'); Uvr = (Join-Path $ans 'UVR'); RvcPy = (Join-Path $ans 'RVC\runtime\python.exe'); UvrPy = (Join-Path $ans 'UVR\venv\Scripts\python.exe') }
  }
}
if ($sing) {
  $singCfgFile = Join-Path $dataDir 'qq-ai-sing\pipeline\config.local.json'
  $local = Read-Json $singCfgFile
  if (-not $local) { $local = [pscustomobject]@{} }
  if (Test-Path -LiteralPath $sing.RvcPy -PathType Leaf) {
    Set-Prop $local 'rvcHome' ($sing.Rvc -replace '\\', '/')
    Set-Prop $local 'rvcPy' ($sing.RvcPy -replace '\\', '/')
    Set-Prop $singCfg 'python' ($sing.RvcPy -replace '\\', '/')
    Ok "唱歌 RVC = $($sing.Rvc)"
  } else { Warn "找到 sing-runtime 但缺 $($sing.RvcPy)" }
  if (Test-Path -LiteralPath $sing.UvrPy -PathType Leaf) {
    Set-Prop $local 'uvrHome' ($sing.Uvr -replace '\\', '/')
    Set-Prop $local 'uvrPy' ($sing.UvrPy -replace '\\', '/')
    Ok "唱歌 UVR = $($sing.Uvr)"
  } else { Warn "找到 sing-runtime 但缺 $($sing.UvrPy)" }
  Write-Json $singCfgFile $local
} else {
  Warn '未找到唱歌运行时（qq-sing 模块 pending；按 程序目录\docs\recipes\唱歌运行时.txt 安装）'
}

# Python（翻唱脚本用）
$pyPath = ''
$cmdPy = Get-Command python -ErrorAction SilentlyContinue
if ($cmdPy) { $pyPath = $cmdPy.Source }
if (-not $pyPath) {
  $cand = Join-Path $env:LOCALAPPDATA 'Programs\Python\Python310\python.exe'
  if (Test-Path -LiteralPath $cand -PathType Leaf) { $pyPath = $cand }
}
$existingPy = [string](Get-Prop $singCfg 'python' '')
if (-not $existingPy -or -not (Test-Path -LiteralPath $existingPy -PathType Leaf)) {
  if ($pyPath) { Set-Prop $singCfg 'python' ($pyPath -replace '\\', '/'); Ok "Python = $pyPath" }
  else { Warn '未找到 Python（唱歌的 config.local.json / 唱歌设置 里需填 Python 解释器）' }
}

# Ollama（可选）
$ollamaOnline = $false
try {
  $r = Invoke-WebRequest -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 2 -UseBasicParsing -ErrorAction Stop
  if ($r.StatusCode -eq 200) { $ollamaOnline = $true }
} catch {}
if ($ollamaOnline) { Ok 'Ollama 在线（向量记忆可用）' }
else { Warn 'Ollama 未运行（可选；向量记忆会回退词法召回，装好后 设置 → 记忆 → 向量记忆 可改 serviceUrl）' }

# ffmpeg（B站抽帧 / 语音 / 唱歌）
$ffmpeg = ''
$cands = @($env:FFMPEG)
$cmdFf = Get-Command ffmpeg -ErrorAction SilentlyContinue
if ($cmdFf) { $cands += $cmdFf.Source }
$cands += (Join-Path $AppDir 'plugin\vendor\bili-tools\bin\ffmpeg.exe')
$cands += (Join-Path $dataDir 'runtime\voice-runtime\tools\bin\ffmpeg.exe')
if ($sing) { $cands += (Join-Path $sing.Rvc 'ffmpeg.exe') }
foreach ($c in $cands) { if ($c -and (Test-Path -LiteralPath $c -PathType Leaf)) { $ffmpeg = $c; break } }
if ($ffmpeg) { Ok "ffmpeg = $ffmpeg" }
else { Warn '未找到 ffmpeg（B站抽帧/语音/唱歌会缺工具；winget install ffmpeg 或设 FFMPEG 环境变量）' }

Write-Json $cfgFile $cfg
Ok 'config.json 已写入检测到的第三方路径'

Info '自检'
$checks = @(
  [pscustomobject]@{ Name = '程序目录'; Path = $AppDir },
  [pscustomobject]@{ Name = '插件联接'; Path = $linkDir },
  [pscustomobject]@{ Name = 'profile package.json'; Path = $pkgFile },
  [pscustomobject]@{ Name = '数据 config.json'; Path = (Join-Path $dataDir 'config.json') },
  [pscustomobject]@{ Name = '默认/当前角色'; Path = (Join-Path $dataDir 'characters\current.json') },
  [pscustomobject]@{ Name = 'state.db'; Path = (Join-Path $dataDir 'state.db') },
  [pscustomobject]@{ Name = '梗百科词库'; Path = (Join-Path $dataDir 'knowledge') },
  [pscustomobject]@{ Name = '唱歌试听'; Path = (Join-Path $dataDir 'sing-previews') },
  [pscustomobject]@{ Name = '唱歌音色权重'; Path = (Join-Path $dataDir 'weights\sing\klee_full.pth') },
  [pscustomobject]@{ Name = '语音音色权重'; Path = (Join-Path $dataDir 'weights\gsv\unified-voice-v3-e10.ckpt') },
  [pscustomobject]@{ Name = 'qq-ai-sing'; Path = (Join-Path $dataDir 'qq-ai-sing\pipeline\cover_job.py') },
  [pscustomobject]@{ Name = '语音配方'; Path = (Join-Path $AppDir 'docs\recipes\语音运行时.txt') },
  [pscustomobject]@{ Name = '唱歌配方'; Path = (Join-Path $AppDir 'docs\recipes\唱歌运行时.txt') }
)
$passed = 0
foreach ($c in $checks) {
  if (Test-Path -LiteralPath $c.Path) { Ok $c.Name; $passed++ } else { Fail "缺少 $($c.Name)：$($c.Path)" }
}
if ($node) {
  try {
    & $node --check (Join-Path $PluginSrc 'index.js') 2>$null
    if ($LASTEXITCODE -eq 0) { Ok 'index.js 语法检查'; $passed++ } else { Fail 'index.js 语法检查失败' }
  } catch { Warn 'node 语法检查跳过' }
}
if ($Test -and $node) {
  Info '运行插件测试（node tests/run-all.mjs）'
  & $node (Join-Path $PluginSrc 'tests\run-all.mjs')
  if ($LASTEXITCODE -eq 0) { Ok '插件测试通过' } else { Warn "插件测试返回 $LASTEXITCODE（可忽略，先看设置页体检）" }
}

Write-Host ''
Write-Host "自检：$passed 项通过，$($script:fail) 项失败" -ForegroundColor $(if ($script:fail -eq 0) { 'Green' } else { 'Yellow' })
Write-Host ''
Write-Host '下一步：' -ForegroundColor Cyan
Write-Host '  1. 重启 DSH（关闭后重新打开），让插件加载'
Write-Host '  2. 如需白米的人设/记忆/日记/B站记忆：运行同目录的「导入数据整包.bat」'
Write-Host '  3. 打开 SurfCore 设置页：'
Write-Host '     - 模型：给 7 个目标选模型（DSH 里要先配好模型连接）'
Write-Host '     - QQ：填 SnowLuma 目录/地址/token、白名单、主人 QQ'
Write-Host '     - 角色：默认角色是模板「大肥鱼」，请自行完善'
Write-Host '     - 语音/唱歌：按 程序目录\docs\recipes 安装运行时后再填路径'
Write-Host '  4. 设置 → 概览 → 一键检查'
Write-Host ''
if (-not $Yes) { Read-Host '按回车退出' }
