$ErrorActionPreference = 'Continue'
$log = Join-Path (Split-Path -Parent $PSScriptRoot) 'restart.log'
function Log($m) { Add-Content -LiteralPath $log -Value ("{0} {1}" -f (Get-Date -Format o), $m) -Encoding UTF8 }
Log "helper started pid=$PID"
Start-Sleep -Seconds 8
$main = Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'DeepSeek Harness.exe' -and $_.CommandLine -notmatch '--type=' -and $_.CommandLine -notmatch '--expose-internals' -and $_.CommandLine -notmatch 'runner\.js' -and $_.CommandLine -notmatch '--max-old-space-size' } | Select-Object -First 1
if ($main) {
  Log "killing DSH main tree $($main.ProcessId)"
  & taskkill /PID $main.ProcessId /T /F *>> $log
} else {
  Log 'main not found or changed; listing DSH processes'
  Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'DeepSeek Harness.exe' -and $_.CommandLine -notmatch '--type=' } | ForEach-Object {
    Log ("still-running {0} {1}" -f $_.ProcessId, $_.CommandLine)
  }
}
Start-Sleep -Seconds 3
Log 'starting DeepSeek Harness'
Start-Process -FilePath 'D:\Program Files (x86)\DeepSeek Harness\DeepSeek Harness.exe' -WorkingDirectory 'D:\Program Files (x86)\DeepSeek Harness'
Log 'restart command sent'
