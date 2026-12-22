# Registers (or removes) a nightly Windows scheduled task for the discovery engine.
#   powershell -ExecutionPolicy Bypass -File tools\discovery\schedule.ps1            # every night 02:00, 4 hours
#   powershell -ExecutionPolicy Bypass -File tools\discovery\schedule.ps1 -Remove
# The task runs `node run.mjs auto`: discover (resumes the queue) -> validate -> supplementary
# -> catalogue (read-only) -> match -> enrich -> report. Stop any run by creating data\STOP.
param([switch]$Remove, [string]$At = "02:00", [int]$Minutes = 240, [string]$Region = "algiers")
$name = "PurdayDiscovery"
if ($Remove) { Unregister-ScheduledTask -TaskName $name -Confirm:$false; "removed $name"; return }
$dir = $PSScriptRoot
$node = (Get-Command node).Source
$action = New-ScheduledTaskAction -Execute $node -Argument "run.mjs auto --minutes $Minutes --region $Region" -WorkingDirectory $dir
$trigger = New-ScheduledTaskTrigger -Daily -At $At
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopOnIdleEnd -ExecutionTimeLimit (New-TimeSpan -Minutes ($Minutes + 90)) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Description "Purday destination discovery ($Region)" -Force | Out-Null
"registered $name: daily at $At, $Minutes min discovery for $Region; logs in $dir\data\logs"
