param([ValidateRange(1024,65535)][int]$BotPort = 3001, [switch]$Inspect)
$ErrorActionPreference = 'Stop'
$projectDir = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$botScript = Join-Path $projectDir 'services\whatsapp-bot\server.mjs'
$nodePath = (Get-Command node -ErrorAction Stop).Source
$listenerIds = @(netstat -ano -p tcp | ForEach-Object {
    if ($_ -match "^\s*TCP\s+127\.0\.0\.1:$BotPort\s+\S+\s+LISTENING\s+(\d+)\s*$") { [int]$Matches[1] }
} | Select-Object -Unique)
foreach ($listenerId in $listenerIds) {
    $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId = $listenerId"
    if ($Inspect) { Write-Output $processInfo.CommandLine; continue }
    $servesPanel = (Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$BotPort/control.js" -TimeoutSec 3).Content -ceq (Get-Content -LiteralPath (Join-Path $projectDir 'services\whatsapp-bot\public\control.js') -Raw)
    $isBotCommand = $processInfo.CommandLine -match 'services[\\/]whatsapp-bot[\\/]server\.mjs' -or $processInfo.CommandLine -match '^\s*(?:"[^"]*node(?:\.exe)?"|\S*node(?:\.exe)?)\s+server\.mjs\s*$'
    if ($processInfo.Name -ne 'node.exe' -or -not $isBotCommand -or -not $servesPanel) {
        throw "Port $BotPort is used by another application. No process was stopped."
    }
    $targetBotProcess = [System.Diagnostics.Process]::GetProcessById($listenerId)
    $targetBotProcess.Kill()
    if (-not $targetBotProcess.WaitForExit(5000)) { throw 'Previous WhatsApp bot did not stop.' }
}
if ($Inspect) { exit 0 }
$artifactDir = Join-Path $projectDir 'artifacts'
New-Item -ItemType Directory -Force -Path $artifactDir | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$stdoutPath = Join-Path $artifactDir "wa-bot-$stamp.stdout.log"
$stderrPath = Join-Path $artifactDir "wa-bot-$stamp.stderr.log"
$env:WHATSAPP_PORT = [string]$BotPort
$botProcess = Start-Process -FilePath $nodePath -ArgumentList @('"' + $botScript + '"') -WorkingDirectory $projectDir -WindowStyle Hidden -RedirectStandardOutput $stdoutPath -RedirectStandardError $stderrPath -PassThru
Write-Output "Started fixed WhatsApp bot (PID $($botProcess.Id)) on http://127.0.0.1:$BotPort"
$deadline = (Get-Date).AddSeconds(15)
do {
    try {
        Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$BotPort/" -TimeoutSec 2 | Out-Null
        Write-Output 'Administrator panel is ready.'
        exit 0
    } catch {
        if ($botProcess.HasExited) {
            Get-Content -LiteralPath $stderrPath
            throw 'WhatsApp bot exited during startup.'
        }
        Start-Sleep -Milliseconds 300
    }
} while ((Get-Date) -lt $deadline)
throw 'Administrator panel did not start within 15 seconds.'
