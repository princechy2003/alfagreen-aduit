param([switch]$Run,[switch]$Remove,[switch]$Probe)
$ErrorActionPreference = 'Stop'
$root = Join-Path $env:LOCALAPPDATA 'AlfaGreenK40'
$task = 'AlfaGreen-K40-' + $env:USERNAME
$python = Join-Path $root 'venv\Scripts\python.exe'
$worker = Join-Path $root 'connector.py'
$config = Join-Path $root 'private.xml'
if ($Remove) {
  Unregister-ScheduledTask -TaskName $task -Confirm:$false
  Remove-Item $config -ErrorAction SilentlyContinue
  Write-Host "Task removed. Review retained queue and log in $root"
  exit
}
function Reveal-LocalSecret($secret) {
  return [System.Net.NetworkCredential]::new('local',$secret).Password
}
if ($Run) {
  $settings = Import-Clixml $config
  $env:AG_TOKEN = Reveal-LocalSecret $settings.Token
  $env:AG_KEY = Reveal-LocalSecret $settings.Key
  $env:AG_START = $settings.Start
  & $python $worker
  exit $LASTEXITCODE
}
New-Item -ItemType Directory -Force -Path $root | Out-Null
if (!(Test-Path $python)) {
  py -3.11 -m venv "$root\venv"
  if ($LASTEXITCODE) { throw 'Install Python 3.11 including py launcher' }
}
& $python -m pip install pyzk==0.9
if ($LASTEXITCODE) { throw 'Cannot install pyzk' }
$key = Read-Host 'Existing numeric terminal communication key (0 if no key)' -AsSecureString
$env:AG_KEY = Reveal-LocalSecret $key
$env:AG_START = Get-Date -Format yyyy-MM-dd
& $python "$PSScriptRoot\connector.py" --probe
if ($LASTEXITCODE) { throw 'Device test failed. No task installed.' }
if ($Probe) { exit }
$token = Read-Host 'ERP K40_TOKEN (64 lowercase hex characters)' -AsSecureString
$plain = Reveal-LocalSecret $token
if ($plain -cnotmatch '^[0-9a-f]{64}$') { throw 'Invalid token format' }
$headers = @{Authorization="Bearer $plain"}
$result = Invoke-RestMethod -Uri 'https://alfa.jagannathconstructionnepal.com/api/k40/sync' -Method Post -ContentType 'application/json' -Body '{"serial":"GED7250201004","events":[]}' -Headers $headers -MaximumRedirection 0
if ($null -eq $result.accepted -or $result.accepted -ne 0) { throw 'ERP test failed' }
$start = Read-Host 'First Nepal date to sync YYYY-MM-DD (Enter for today)'
if ($start) { $env:AG_START = [datetime]::ParseExact($start,'yyyy-MM-dd',[cultureinfo]::InvariantCulture).ToString('yyyy-MM-dd') }
if (Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue) { Stop-ScheduledTask -TaskName $task }
Copy-Item "$PSScriptRoot\connector.py" $worker -Force
Copy-Item $PSCommandPath "$root\setup.ps1" -Force
[pscustomobject]@{Key=$key;Token=$token;Start=$env:AG_START} | Export-Clixml $config
$user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -NonInteractive -WindowStyle Hidden -File "'+$root+'\setup.ps1" -Run')
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
$options = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([timespan]::Zero) -RestartCount 5 -RestartInterval (New-TimeSpan -Minutes 2) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $task -User $user -Action $action -Trigger $trigger -Settings $options -Force | Out-Null
Start-ScheduledTask -TaskName $task
Write-Host "Started. Check $root\sync.log and Staff Desk."