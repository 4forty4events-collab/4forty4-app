# Purday collection and Windows Task Scheduler. For this user only, no administrator rights, never wakes the computer.
param([Parameter(Mandatory = $true)][ValidateSet('install', 'remove', 'enable', 'disable', 'run', 'show')][string]$do)
$name = 'Purday collection'; $here = Split-Path -Parent $MyInvocation.MyCommand.Path; $task = Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
if ($do -eq 'install') {
  $me = [Security.Principal.WindowsIdentity]::GetCurrent().Name
  $action = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\wscript.exe" -Argument ('"' + (Join-Path $here 'hidden.vbs') + '"') -WorkingDirectory $here
  # At sign-in, and a look every 10 minutes after it: if the supervisor is running Windows ignores the look, if it died it starts it.
  $logon = New-ScheduledTaskTrigger -AtLogOn -User $me; $logon.Delay = 'PT1M'
  $look = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 10)
  # Mains power only (the Windows default). WakeToRun stays off: a sleeping computer sleeps.
  $set = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -Priority 7
  $who = New-ScheduledTaskPrincipal -UserId $me -LogonType Interactive -RunLevel Limited
  Register-ScheduledTask -TaskName $name -Action $action -Trigger $logon, $look -Settings $set -Principal $who -Description 'Keeps the Purday place collection running. Pause, resume or remove it with collection.cmd in tools\discovery.' -Force | Out-Null; 'Installed: starts when you sign in.'
}
elseif (-not $task) { 'Not installed.' }
elseif ($do -eq 'remove') { Unregister-ScheduledTask -TaskName $name -Confirm:$false; 'Removed from Windows startup.' }
elseif ($do -eq 'enable') { Enable-ScheduledTask -TaskName $name | Out-Null; 'Enabled.' }
elseif ($do -eq 'disable') { Disable-ScheduledTask -TaskName $name | Out-Null; 'Disabled: Windows will not start it.' }
elseif ($do -eq 'run') { Start-ScheduledTask -TaskName $name; 'Asked Windows to start it.' }
else { $i = $task | Get-ScheduledTaskInfo; "Windows task: $($task.State); last run $($i.LastRunTime); wakes the computer: $($task.Settings.WakeToRun); second copy: $($task.Settings.MultipleInstances)" }
