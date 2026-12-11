# Git push guard for the public releases-only repository (12/12, docs/notes/PLAN_ANTI_COPIE.md § 1, Cyber A2).
# ---------------------------------------------------------------------------------------------------------------
# ExCiiD/ascend is PUBLIC and holds only releases (README, LICENSE, installers). A `git push` to it from a checkout
# of the source would publish the code. This guard rewrites every push URL of that repository to an address that
# cannot exist (https://push-interdit.invalid/), in the GLOBAL git config of this PC, so it covers every checkout,
# worktree and forgotten clone. Fetch and clone are unaffected, and so is `gh release` (it uses the API, not git).
#
# pushInsteadOf compares the START of the URL: the source repository must never be named with "ascend" as a prefix
# (it is ExCiiD/nexusmind-src), or its pushes would be blocked too.
#
# Usage (once per PC that has a checkout):
#   powershell -ExecutionPolicy Bypass -File scripts/git-push-guard.ps1            # install (idempotent)
#   powershell -ExecutionPolicy Bypass -File scripts/git-push-guard.ps1 -Check     # say whether it is installed and works
#   powershell -ExecutionPolicy Bypass -File scripts/git-push-guard.ps1 -Remove    # take it away

[CmdletBinding()]
param(
    [switch]$Check,
    [switch]$Remove
)
$ErrorActionPreference = 'Continue'

$Target = 'https://push-interdit.invalid/'
$Key = "url.$Target.pushInsteadOf"
# GitHub names are case-insensitive but pushInsteadOf is not: the usual spellings of the account (ExCiiD, exciid,
# EXCIID) over https, and ExCiiD / exciid over ssh. Any other casing would pass: the ruleset of the public repository
# (Cyber A1) stays the real protection.
$Prefixes = @(
    'https://github.com/ExCiiD/ascend',
    'https://github.com/exciid/ascend',
    'https://github.com/EXCIID/ascend',
    'git@github.com:ExCiiD/ascend',
    'git@github.com:exciid/ascend',
    'ssh://git@github.com/ExCiiD/ascend',
    'ssh://git@github.com/exciid/ascend'
)

function Get-Installed {
    $values = @(git config --global --get-all $Key 2>$null)
    return $values
}

function Test-Guard {
    # The URL git would push to for the public repository, computed by git itself (no network).
    $ok = $true
    foreach ($url in @('https://github.com/ExCiiD/ascend.git', 'https://github.com/exciid/ascend', 'git@github.com:ExCiiD/ascend.git', 'git@github.com:exciid/ascend.git')) {
        $tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("guard-" + [guid]::NewGuid().ToString('N'))
        git init -q $tmp 2>$null | Out-Null
        git -C $tmp remote add origin $url 2>$null
        $push = (git -C $tmp remote get-url --push origin 2>$null)
        Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
        if ($push -notlike "$Target*") { Write-Host "  NOT blocked: $url -> $push" -ForegroundColor Red; $ok = $false }
        else { Write-Host "  blocked:     $url -> $push" -ForegroundColor Green }
    }
    # The source repository must stay pushable.
    $tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("guard-" + [guid]::NewGuid().ToString('N'))
    git init -q $tmp 2>$null | Out-Null
    git -C $tmp remote add origin 'https://github.com/ExCiiD/nexusmind-src.git' 2>$null
    $push = (git -C $tmp remote get-url --push origin 2>$null)
    Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
    if ($push -like "$Target*") { Write-Host "  WRONGLY blocked: ExCiiD/nexusmind-src" -ForegroundColor Red; $ok = $false }
    else { Write-Host "  still pushable: https://github.com/ExCiiD/nexusmind-src.git" -ForegroundColor Green }
    return $ok
}

if ($Remove) {
    git config --global --unset-all $Key 2>$null
    Write-Host "[guard] Removed." -ForegroundColor Yellow
    exit 0
}

if (-not $Check) {
    $have = Get-Installed
    foreach ($p in $Prefixes) {
        if ($have -notcontains $p) { git config --global --add $Key $p }
    }
    Write-Host "[guard] Installed in the global git config ($Key)." -ForegroundColor Cyan
}

$installed = Get-Installed
Write-Host ("[guard] {0} of {1} prefixes installed." -f @($Prefixes | Where-Object { $installed -contains $_ }).Count, $Prefixes.Count)
if (Test-Guard) { Write-Host "[guard] OK." -ForegroundColor Green; exit 0 }
Write-Host "[guard] NOT working: do not push anything until it is fixed." -ForegroundColor Red
exit 1
