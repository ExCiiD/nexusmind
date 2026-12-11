# Secret scan of the WHOLE git history, every branch and tag (12/12, docs/notes/PLAN_ANTI_COPIE.md § 1, Cyber A3).
# -------------------------------------------------------------------------------------------------------------------
# Run it before the transition (step 0) and again just before the source repository is made private (step 5).
# The repository has been public since March 2026: anything it finds must be REVOKED (new key, new secret), since
# making the repository private does not erase it from existing clones. Removing it from the history is not enough.
#
# Needs gitleaks on the PATH (not installed by this script):  winget install Gitleaks.Gitleaks
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File scripts/gitleaks-scan.ps1
#
# The report is written OUTSIDE the repository (%TEMP%), with the secrets redacted, so it is never committed.
# Exit code: 0 nothing found, 1 findings (read the report), 2 gitleaks missing or failed.

[CmdletBinding()]
param()
$ErrorActionPreference = 'Continue'

$repoRoot = Split-Path -Parent $PSScriptRoot
$gl = Get-Command gitleaks -ErrorAction SilentlyContinue
if (-not $gl) {
    Write-Host "[gitleaks] gitleaks is not installed. Install it with: winget install Gitleaks.Gitleaks" -ForegroundColor Yellow
    exit 2
}

$report = Join-Path ([System.IO.Path]::GetTempPath()) ("ascend-gitleaks-{0}.json" -f (Get-Date -Format 'yyyyMMdd-HHmmss'))
Write-Host "[gitleaks] $(& gitleaks version) on every commit of every branch and tag of $repoRoot ..." -ForegroundColor Cyan

# gitleaks 8.19+ has `gitleaks git`; older versions only `gitleaks detect`. --log-opts="--all": every ref, not just HEAD.
& gitleaks git $repoRoot --log-opts="--all" --redact --report-format json --report-path $report --exit-code 1
$code = $LASTEXITCODE
if ($code -ne 0 -and $code -ne 1) {
    & gitleaks detect --source $repoRoot --log-opts="--all" --redact --report-format json --report-path $report --exit-code 1
    $code = $LASTEXITCODE
}

if ($code -eq 0) { Write-Host "[gitleaks] Nothing found." -ForegroundColor Green; exit 0 }
if ($code -eq 1) {
    $n = 0
    try { $n = @(Get-Content $report -Raw | ConvertFrom-Json).Count } catch {}
    Write-Host "[gitleaks] $n finding(s). Report (secrets redacted): $report" -ForegroundColor Red
    Write-Host "[gitleaks] Known false positive (Cyber 12/12): the fake test value of commit 28d603aa." -ForegroundColor Yellow
    Write-Host "[gitleaks] Every real secret must be revoked before the repository is made private." -ForegroundColor Red
    exit 1
}
Write-Host "[gitleaks] gitleaks failed (exit $code)." -ForegroundColor Red
exit 2
