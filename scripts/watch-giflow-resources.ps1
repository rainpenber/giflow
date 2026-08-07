#Requires -Version 5.1
<#
.SYNOPSIS
  Monitor Giflow / WebView2 memory & CPU for A/B comparison.

.DESCRIPTION
  Aggregates Working Set + approximate CPU% for:
    giflow, msedgewebview2

  giflow is now a single resident process (tray + WebView merged, no more
  separate giflow-helper.exe). Typical A/B:
    A) Window hidden to tray (WebView resident, not destroyed): idle includes WebView2.
    B) Window visible / mica-acrylic enabled: compare against A to see the effect's cost.

  Cold-start timing (optional):
    Measures how long until giflow.exe appears after launching --show
    (relevant for --start-hidden autostart / first launch after reboot).

.EXAMPLE
  # Live watch (Ctrl+C to stop)
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/watch-giflow-resources.ps1

.EXAMPLE
  # Sample idle (hidden to tray) for 60s, write CSV
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/watch-giflow-resources.ps1 `
    -DurationSec 60 -OutCsv logs\idle-hidden.csv

.EXAMPLE
  # Time cold start from dist-green (process not already running)
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/watch-giflow-resources.ps1 `
    -ColdStart -MainExe dist-green\giflow.exe -OutCsv logs\cold-start.csv
#>

[CmdletBinding()]
param(
  [int]$IntervalMs = 1000,
  [int]$DurationSec = 0,              # 0 = run until Ctrl+C
  [string]$OutCsv = "",
  [switch]$ColdStart,
  [string]$MainExe = "",              # required for -ColdStart if giflow not already findable
  [int]$ColdStartTimeoutSec = 60,
  [string[]]$ProcessNames = @("giflow", "msedgewebview2")
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Continue"

function Get-ProcessSnapshot {
  param([string[]]$Names)

  $procs = @(Get-Process -ErrorAction SilentlyContinue |
    Where-Object { $Names -contains $_.ProcessName })

  $rows = foreach ($name in $Names) {
    $group = @($procs | Where-Object { $_.ProcessName -eq $name })
    $ws = 0L
    $cpu = 0.0
    $count = $group.Count
    foreach ($p in $group) {
      try { $ws += [int64]$p.WorkingSet64 } catch {}
      try {
        # TotalProcessorTime is cumulative; caller diffs across samples for CPU%
        $cpu += $p.TotalProcessorTime.TotalSeconds
      } catch {}
    }
    [pscustomobject]@{
      Name  = $name
      Count = $count
      WsMb  = [math]::Round($ws / 1MB, 2)
      CpuSec = $cpu
    }
  }

  $totalWs = ($rows | Measure-Object -Property WsMb -Sum).Sum
  [pscustomobject]@{
    At      = Get-Date
    Rows    = $rows
    TotalMb = [math]::Round($totalWs, 2)
    Procs   = $procs
  }
}

function Format-Line {
  param($Snap, $CpuPctByName)

  $parts = foreach ($r in $Snap.Rows) {
    $cpu = if ($CpuPctByName.ContainsKey($r.Name)) {
      ("{0:N1}%" -f $CpuPctByName[$r.Name])
    } else { "n/a" }
    "{0}: n={1} {2}MB cpu={3}" -f $r.Name, $r.Count, $r.WsMb, $cpu
  }
  "{0:HH:mm:ss.fff}  TOTAL={1}MB  |  {2}" -f $Snap.At, $Snap.TotalMb, ($parts -join "  ||  ")
}

function Resolve-MainExe {
  param([string]$Hint)
  if ($Hint -and (Test-Path -LiteralPath $Hint)) {
    return (Resolve-Path -LiteralPath $Hint).Path
  }
  $candidates = @(
    "dist-green\giflow.exe",
    "src-tauri\target\release\giflow.exe",
    "src-tauri\target\debug\giflow.exe"
  )
  foreach ($c in $candidates) {
    if (Test-Path -LiteralPath $c) {
      return (Resolve-Path -LiteralPath $c).Path
    }
  }
  return $null
}

# --- optional cold start ---
$coldMs = $null
if ($ColdStart) {
  $exe = Resolve-MainExe -Hint $MainExe
  if (-not $exe) {
    Write-Error "ColdStart: giflow.exe not found. Pass -MainExe path\to\giflow.exe"
    exit 1
  }
  if (Get-Process -Name giflow -ErrorAction SilentlyContinue) {
    Write-Host "ColdStart: giflow.exe already running — measuring focus path is not a cold start." -ForegroundColor Yellow
    Write-Host "Quit main UI first (leave helper if desired), then re-run with -ColdStart." -ForegroundColor Yellow
  } else {
    Write-Host "ColdStart: launching $exe --show ..." -ForegroundColor Cyan
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    Start-Process -FilePath $exe -ArgumentList "--show" | Out-Null
    $deadline = (Get-Date).AddSeconds($ColdStartTimeoutSec)
    while ((Get-Date) -lt $deadline) {
      if (Get-Process -Name giflow -ErrorAction SilentlyContinue) {
        $coldMs = $sw.ElapsedMilliseconds
        break
      }
      Start-Sleep -Milliseconds 50
    }
    if ($null -eq $coldMs) {
      Write-Warning "ColdStart: timed out after ${ColdStartTimeoutSec}s waiting for giflow.exe"
    } else {
      Write-Host ("ColdStart: giflow.exe appeared in {0} ms (process start, not full UI ready)" -f $coldMs) -ForegroundColor Green
    }
  }
}

# --- CSV prep ---
$csvRows = New-Object System.Collections.Generic.List[object]
if ($OutCsv) {
  $dir = Split-Path -Parent $OutCsv
  if ($dir -and -not (Test-Path -LiteralPath $dir)) {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
  }
}

Write-Host ""
Write-Host "Watching: $($ProcessNames -join ', ')  interval=${IntervalMs}ms" -ForegroundColor Cyan
Write-Host "Tip A (hidden idle): close main window via 'minimize to tray' (closeBehavior=minimize) and sample." -ForegroundColor DarkGray
Write-Host "Tip B (effect cost): toggle Settings > glass effect (Mica/Acrylic), restart, and compare idle totals." -ForegroundColor DarkGray
Write-Host "Ctrl+C to stop." -ForegroundColor DarkGray
Write-Host ""

$prev = Get-ProcessSnapshot -Names $ProcessNames
$prevAt = Get-Date
$logicalCpus = [Environment]::ProcessorCount
if ($logicalCpus -lt 1) { $logicalCpus = 1 }

$endAt = if ($DurationSec -gt 0) { (Get-Date).AddSeconds($DurationSec) } else { [datetime]::MaxValue }

try {
  while ((Get-Date) -lt $endAt) {
    Start-Sleep -Milliseconds $IntervalMs
    $snap = Get-ProcessSnapshot -Names $ProcessNames
    $now = Get-Date
    $dt = ($now - $prevAt).TotalSeconds
    if ($dt -le 0) { $dt = $IntervalMs / 1000.0 }

    $cpuPct = @{}
    foreach ($r in $snap.Rows) {
      $prevRow = $prev.Rows | Where-Object { $_.Name -eq $r.Name } | Select-Object -First 1
      $prevCpu = if ($prevRow) { $prevRow.CpuSec } else { $r.CpuSec }
      $delta = [math]::Max(0.0, $r.CpuSec - $prevCpu)
      # % of one core * cores → overall % like Task Manager "CPU"
      $pct = ($delta / $dt) * 100.0 / $logicalCpus
      $cpuPct[$r.Name] = [math]::Round($pct, 1)
    }

    Write-Host (Format-Line -Snap $snap -CpuPctByName $cpuPct)

    if ($OutCsv) {
      $flat = [ordered]@{
        timestamp   = $snap.At.ToString("o")
        total_mb    = $snap.TotalMb
        cold_start_ms = $(if ($null -ne $coldMs) { $coldMs } else { "" })
      }
      foreach ($r in $snap.Rows) {
        $flat["$($r.Name)_count"] = $r.Count
        $flat["$($r.Name)_mb"] = $r.WsMb
        $flat["$($r.Name)_cpu_pct"] = $cpuPct[$r.Name]
      }
      $csvRows.Add([pscustomobject]$flat) | Out-Null
    }

    $prev = $snap
    $prevAt = $now
  }
}
finally {
  if ($OutCsv -and $csvRows.Count -gt 0) {
    $csvRows | Export-Csv -Path $OutCsv -NoTypeInformation -Encoding UTF8
    Write-Host ""
    Write-Host "Wrote $($csvRows.Count) samples -> $OutCsv" -ForegroundColor Green
  }

  # Summary of last sample
  if ($prev) {
    Write-Host ""
    Write-Host "Last sample TOTAL Working Set: $($prev.TotalMb) MB" -ForegroundColor Cyan
    foreach ($r in $prev.Rows) {
      Write-Host ("  {0,-18} count={1,-3} {2,8} MB" -f $r.Name, $r.Count, $r.WsMb)
    }
    if ($null -ne $coldMs) {
      Write-Host ("Cold start (process appear): {0} ms" -f $coldMs)
    }
  }
}
