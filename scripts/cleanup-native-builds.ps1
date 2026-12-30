[CmdletBinding(SupportsShouldProcess = $true)]
param([switch]$Apply)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path.TrimEnd('\')
$modules = Join-Path $root 'node_modules'

if (!(Test-Path -LiteralPath $modules -PathType Container)) {
    Write-Output 'No node_modules directory. Nothing to clean.'
    return
}

function Assert-SafeDirectory([string]$candidate) {
    $resolved = (Resolve-Path -LiteralPath $candidate).Path
    if (!$resolved.StartsWith($modules + '\', [StringComparison]::OrdinalIgnoreCase)) {
        throw "Target outside the project's node_modules: $resolved"
    }
    $item = Get-Item -LiteralPath $resolved -Force
    while ($item -and $item.FullName.StartsWith($root, [StringComparison]::OrdinalIgnoreCase)) {
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw "Refusing to follow a reparse point: $($item.FullName)"
        }
        if ($item.FullName -eq $root) { break }
        $item = $item.Parent
    }
    return $resolved
}

# Never clear intermediate files while a native tool may be using them.
if ($Apply -and (Get-Process -Name java, javaw, gradle, ninja, cmake, adb -ErrorAction SilentlyContinue)) {
    throw 'Android/native build tools are running. Close them before cleanup.'
}

$packages = @(Get-ChildItem -LiteralPath $modules -Directory | Where-Object { $_.Name -notlike '@*' })
$packages += @(Get-ChildItem -LiteralPath $modules -Directory | Where-Object { $_.Name -like '@*' } |
    ForEach-Object { Get-ChildItem -LiteralPath $_.FullName -Directory })
$total = 0L
$removed = 0L

foreach ($package in $packages) {
    foreach ($suffix in @('android\build', 'android\.cxx', 'android\.gradle')) {
        $candidate = Join-Path $package.FullName $suffix
        if (!(Test-Path -LiteralPath $candidate -PathType Container)) { continue }
        try {
            $target = Assert-SafeDirectory $candidate
            $relative = $target.Substring($root.Length + 1)
            git -C $root check-ignore -q -- $relative
            if ($LASTEXITCODE -ne 0) { throw 'Target is not ignored by Git.' }
            if (@(git -C $root ls-files -- $relative).Count -ne 0) { throw 'Target contains tracked files.' }
            $items = @(Get-ChildItem -LiteralPath $target -Recurse -Force)
            if ($items | Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint } | Select-Object -First 1) {
                throw 'Target contains a reparse point.'
            }
            $bytes = [long](($items | Where-Object { !$_.PSIsContainer } | Measure-Object Length -Sum).Sum)
            $total += $bytes
            if ($Apply -and $PSCmdlet.ShouldProcess($target, 'Remove generated Android intermediates')) {
                if (Get-Process -Name java, javaw, gradle, ninja, cmake, adb -ErrorAction SilentlyContinue) {
                    throw 'A native build tool started during the scan; refusing removal.'
                }
                Remove-Item -LiteralPath $target -Recurse -Force
                if (Test-Path -LiteralPath $target) { throw 'Directory remains after cleanup.' }
                $removed += $bytes
                Write-Output ('Removed {0:N2} MiB: {1}' -f ($bytes / 1MB), $relative)
            } else {
                Write-Output ('Candidate {0:N2} MiB: {1}' -f ($bytes / 1MB), $relative)
            }
        } catch {
            Write-Warning "Skipped or failed: ${candidate}: $_"
        }
    }
}

Write-Output ('Eligible: {0:N2} MiB. Removed: {1:N2} MiB.' -f ($total / 1MB), ($removed / 1MB))
if (!$Apply) { Write-Output 'Dry run only. Use -Apply once native build tools are closed.' }
