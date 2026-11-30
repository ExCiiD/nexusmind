<#
  Ascend - FPS impact of the recording on League of Legends (30/11/2026, for the showcase site's claim).

  Measures the game's real frame times with PresentMon (Intel, open source, free) for N seconds, plus the CPU used by
  the game and by Ascend over the same window, and appends one summary line to fps-results.csv.

  One-time setup:
    1. Download the PresentMon CONSOLE build (PresentMon-2.x.x-x64.exe) from
       https://github.com/GameTechDev/PresentMon/releases and put it next to this script as PresentMon.exe.
    2. Run PowerShell AS ADMINISTRATOR (PresentMon reads the Windows graphics events).

  Protocol (same scene each time, alternate A / B, 4 runs):
    - Practice Tool, same champion, camera locked, stand mid lane with waves on (or fight the dummy), same settings.
    - A = no recording: Ascend closed, or Settings > Recording > auto-record OFF.
    - B = recording:    Ascend open, auto-record ON (check that a recording started).
    Run, from this folder, while you are in the game:
      .\measure-fps.ps1 -Label A1      (3 min, do the same thing in game)
      .\measure-fps.ps1 -Label B1
      .\measure-fps.ps1 -Label A2
      .\measure-fps.ps1 -Label B2
    Then:  .\measure-fps.ps1 -Summary
    Tip: the in-game counter (Ctrl+F) is fine for a glance, but PresentMon gives the 1 % lows (stutter).
#>
param(
  [string]$Label = '',
  [int]$Seconds = 180,
  [string]$PresentMon = (Join-Path $PSScriptRoot 'PresentMon.exe'),
  [string]$Game = 'League of Legends.exe',
  [switch]$Summary
)

$results = Join-Path $PSScriptRoot 'fps-results.csv'

function Get-Percentile([double[]]$sorted, [double]$q) {
  if ($sorted.Count -eq 0) { return [double]::NaN }
  $i = [Math]::Min($sorted.Count - 1, [Math]::Floor($q * $sorted.Count))
  return $sorted[[int]$i]
}

if ($Summary) {
  if (-not (Test-Path $results)) { Write-Host "No results yet ($results)."; exit 1 }
  $rows = Import-Csv $results
  $rows | Format-Table -AutoSize
  foreach ($kind in 'A', 'B') {
    $r = $rows | Where-Object { $_.label -like "$kind*" }
    if ($r) {
      $avg = ($r | Measure-Object -Property avg_fps -Average).Average
      $low = ($r | Measure-Object -Property low1_fps -Average).Average
      $asc = ($r | Measure-Object -Property ascend_cpu_pct -Average).Average
      Write-Host ("{0}: avg {1:N1} fps, 1% low {2:N1} fps, Ascend CPU {3:N1} % ({4} runs)" -f $kind, $avg, $low, $asc, @($r).Count)
    }
  }
  $a = ($rows | Where-Object { $_.label -like 'A*' } | Measure-Object -Property avg_fps -Average).Average
  $b = ($rows | Where-Object { $_.label -like 'B*' } | Measure-Object -Property avg_fps -Average).Average
  if ($a -and $b) { Write-Host ("Recording impact on average FPS: {0:N1} %" -f ((($b - $a) / $a) * 100)) }
  exit 0
}

if (-not $Label) { Write-Host 'Give a label: -Label A1 (no recording) or -Label B1 (recording).'; exit 1 }
if (-not (Test-Path $PresentMon)) { Write-Host "PresentMon.exe not found at $PresentMon (see the setup at the top of this script)."; exit 1 }
$gameName = [IO.Path]::GetFileNameWithoutExtension($Game)
if (-not (Get-Process -Name $gameName -ErrorAction SilentlyContinue)) { Write-Host "$Game is not running: start the Practice Tool first."; exit 1 }

# CPU time of the game and of Ascend (all its processes) before / after: no localized counter names needed.
function Get-CpuSeconds([string[]]$names) {
  $t = 0.0
  foreach ($n in $names) { Get-Process -Name $n -ErrorAction SilentlyContinue | ForEach-Object { try { $t += $_.TotalProcessorTime.TotalSeconds } catch {} } }
  return $t
}
$ascendNames = @('Ascend', 'nexusmind', 'electron')
$cores = [Environment]::ProcessorCount
$csv = Join-Path $env:TEMP ("presentmon-{0}-{1}.csv" -f $Label, (Get-Date -Format 'HHmmss'))
$g0 = Get-CpuSeconds @($gameName); $a0 = Get-CpuSeconds $ascendNames; $t0 = Get-Date

Write-Host "Measuring $Label for $Seconds s - play the same scene now..."
& $PresentMon --process_name $Game --output_file $csv --timed $Seconds --terminate_after_timed --stop_existing_session --v1_metrics | Out-Null

$elapsed = ((Get-Date) - $t0).TotalSeconds
$gameCpu = (Get-CpuSeconds @($gameName)) - $g0
$ascCpu = (Get-CpuSeconds $ascendNames) - $a0
if (-not (Test-Path $csv)) { Write-Host 'PresentMon wrote no file (run PowerShell as administrator?).'; exit 1 }

$data = Import-Csv $csv
$col = @('MsBetweenPresents', 'msBetweenPresents', 'FrameTime') | Where-Object { $data[0].PSObject.Properties.Name -contains $_ } | Select-Object -First 1
if (-not $col) { Write-Host "No frame time column in $csv"; exit 1 }
$ft = [double[]]($data | ForEach-Object { [double]::Parse($_.$col, [Globalization.CultureInfo]::InvariantCulture) } | Where-Object { $_ -gt 0 }) | Sort-Object
$mean = ($ft | Measure-Object -Average).Average
$line = [pscustomobject]@{
  label          = $Label
  time           = (Get-Date -Format 's')
  seconds        = [Math]::Round($elapsed)
  frames         = $ft.Count
  avg_fps        = [Math]::Round(1000 / $mean, 1)
  low1_fps       = [Math]::Round(1000 / (Get-Percentile $ft 0.99), 1)
  low01_fps      = [Math]::Round(1000 / (Get-Percentile $ft 0.999), 1)
  p99_ms         = [Math]::Round((Get-Percentile $ft 0.99), 2)
  game_cpu_pct   = [Math]::Round(100 * $gameCpu / $elapsed / $cores, 1)
  ascend_cpu_pct = [Math]::Round(100 * $ascCpu / $elapsed / $cores, 1)
}
$line | Export-Csv -Append -NoTypeInformation -Path $results
$line | Format-List
Write-Host "Saved to $results (raw frames: $csv)."
