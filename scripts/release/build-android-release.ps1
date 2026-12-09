$ErrorActionPreference = 'Stop'

trap {
    Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

function Test-Java21([string]$javaHome) {
    if (-not $javaHome) { return $false }
    $releaseFile = Join-Path $javaHome 'release'
    if (-not (Test-Path (Join-Path $javaHome 'bin\java.exe')) -or
        -not (Test-Path (Join-Path $javaHome 'bin\javac.exe')) -or
        -not (Test-Path $releaseFile)) {
        return $false
    }
    $versionLine = Get-Content -LiteralPath $releaseFile |
        Where-Object { $_ -match '^JAVA_VERSION="(\d+)' } |
        Select-Object -First 1
    return $versionLine -match '^JAVA_VERSION="(\d+)' -and [int]$matches[1] -ge 21
}

function Set-ReleaseJava {
    $candidateHomes = @($env:JAVA_HOME)
    $candidateHomes += @(
        ($env:Path -split ';' | Where-Object { $_ } | ForEach-Object { Split-Path -Parent $_ })
    )
    $roots = @()
    if ($env:LOCALAPPDATA) {
        $roots += Join-Path $env:LOCALAPPDATA 'Programs\Eclipse Adoptium'
    }
    foreach ($programFiles in @($env:ProgramW6432, $env:ProgramFiles, ${env:ProgramFiles(x86)}) | Where-Object { $_ }) {
        $roots += Join-Path $programFiles 'Eclipse Adoptium'
        $roots += Join-Path $programFiles 'Android\Android Studio\jbr'
    }
    foreach ($root in $roots | Select-Object -Unique) {
        if (Test-Path -LiteralPath $root -PathType Container) {
            $candidateHomes += Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue |
                Select-Object -ExpandProperty FullName
            $candidateHomes += $root
        }
    }
    $javaHome = $candidateHomes |
        Where-Object { Test-Java21 $_ } |
        Select-Object -Unique |
        Select-Object -First 1
    if (-not $javaHome) {
        throw 'Java 21 or newer is required for the Android release build. Install a JDK or set JAVA_HOME.'
    }
    $env:JAVA_HOME = $javaHome
    $env:Path = "$(Join-Path $javaHome 'bin');$env:Path"
}

function Invoke-LoggedCommand(
    [string]$filePath,
    [string[]]$arguments,
    [string]$workingDirectory,
    [string]$name,
    [switch]$Quiet
) {
    $stdoutPath = Join-Path $logDirectory "$name.stdout.log"
    $stderrPath = Join-Path $logDirectory "$name.stderr.log"
    [System.IO.File]::WriteAllText($stdoutPath, '')
    [System.IO.File]::WriteAllText($stderrPath, '')
    $process = Start-Process -FilePath $filePath -ArgumentList $arguments `
        -WorkingDirectory $workingDirectory -PassThru -Wait -WindowStyle Hidden `
        -RedirectStandardOutput $stdoutPath -RedirectStandardError $stderrPath
    if ($process.ExitCode -ne 0) {
        Write-Host "$name output (last 80 lines):" -ForegroundColor Red
        if (Test-Path $stdoutPath) { Get-Content -LiteralPath $stdoutPath -Tail 80 | ForEach-Object { Write-Host $_ -ForegroundColor Red } }
        if (Test-Path $stderrPath) { Get-Content -LiteralPath $stderrPath -Tail 80 | ForEach-Object { Write-Host $_ -ForegroundColor Red } }
        throw "$name failed with exit code $($process.ExitCode). Full logs: $logDirectory"
    }
    if (-not $Quiet) {
        if (Test-Path $stdoutPath) { Get-Content -LiteralPath $stdoutPath | ForEach-Object { if ($_.Trim()) { Write-Host $_ } } }
        if (Test-Path $stderrPath) { Get-Content -LiteralPath $stderrPath | ForEach-Object { if ($_.Trim()) { Write-Host $_ -ForegroundColor Yellow } } }
    }
}

$projectRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$logDirectory = Join-Path $env:TEMP 'somalux-release'
New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
$node = (Get-Command node.exe -ErrorAction Stop).Source
$npm = (Get-Command npm.cmd -ErrorAction Stop).Source
$npx = (Get-Command npx.cmd -ErrorAction Stop).Source
$publisher = Join-Path $PSScriptRoot 'publish-somalux-release.js'
$releaseBuilder = Join-Path $PSScriptRoot 'build-android-release.js'
$apkPath = Join-Path $projectRoot 'android\app\build\outputs\apk\release\app-release.apk'

Set-ReleaseJava
Push-Location $projectRoot
try {
    Invoke-LoggedCommand $node @($publisher, '--check') $projectRoot 'github-check' -Quiet
    Invoke-LoggedCommand $node @($releaseBuilder, '--check') $projectRoot 'signing-check' -Quiet

    $env:REACT_APP_ANDROID_BUILD = 'true'
    Remove-Item Env:CAPACITOR_DEV_SERVER_URL -ErrorAction SilentlyContinue
    Remove-Item Env:CAPACITOR_LIVE_RELOAD -ErrorAction SilentlyContinue
    Remove-Item Env:CAPACITOR_LIVE_RELOAD_URL -ErrorAction SilentlyContinue

    Write-Host "`nCreating an Optimized Production Build..." -ForegroundColor Cyan
    Invoke-LoggedCommand $npm @('run', 'build') $projectRoot 'frontend-build' -Quiet
    $frontendLog = Join-Path $logDirectory 'frontend-build.stdout.log'
    $frontendLines = @(Get-Content -LiteralPath $frontendLog -ErrorAction SilentlyContinue)
    $compileFailure = $frontendLines | Where-Object { $_ -match '^(Failed to compile\.?|Treating warnings as errors because process\.env\.CI = true\.)$' } | Select-Object -Last 1
    if ($compileFailure) {
        $frontendLines | Where-Object { $_.Trim() } | ForEach-Object { Write-Host $_ -ForegroundColor Red }
        throw "Optimized frontend build did not compile cleanly. Full logs: $logDirectory"
    }
    $warningIndex = -1
    for ($index = 0; $index -lt $frontendLines.Count; $index++) {
        if ($frontendLines[$index] -match '^Compiled with warnings\.?$') {
            $warningIndex = $index
        }
    }
    if ($warningIndex -ge 0) {
        Write-Host 'Compiled with warnings.' -ForegroundColor Yellow
        for ($index = $warningIndex + 1; $index -lt $frontendLines.Count; $index++) {
            if ($frontendLines[$index] -match '^File sizes after gzip:') { break }
            if ($frontendLines[$index].Trim()) { Write-Host $frontendLines[$index] -ForegroundColor Yellow }
        }
    }
    elseif ($frontendLines | Where-Object { $_ -match '^Compiled successfully\.?$' } | Select-Object -Last 1) {
        Write-Host 'Compiled successfully.'
    }

    Write-Host "`nSyncing the Capacitor Android project..." -ForegroundColor Green
    Invoke-LoggedCommand $npx @('cap', 'sync', 'android') $projectRoot 'capacitor-sync' -Quiet
    Write-Host 'Capacitor sync successful.'

    Write-Host "`nBuilding the signed Android release APK..." -ForegroundColor Green
    $buildStartedAt = Get-Date
    Invoke-LoggedCommand $node @($releaseBuilder) $projectRoot 'android-release' -Quiet
    if (-not (Test-Path -LiteralPath $apkPath -PathType Leaf)) {
        throw "Signed release APK was not generated at $apkPath."
    }
    $elapsedSeconds = [int]((Get-Date) - $buildStartedAt).TotalSeconds
    $duration = if ($elapsedSeconds -ge 60) {
        '{0}m {1}s' -f [math]::Floor($elapsedSeconds / 60), ($elapsedSeconds % 60)
    }
    else {
        "${elapsedSeconds}s"
    }
    Write-Host "`nBUILD SUCCESSFUL in $duration" -ForegroundColor Green
    Write-Host "Release APK built successfully: $apkPath"

    Write-Host ''
    & $node $publisher $apkPath
    if ($LASTEXITCODE -ne 0) {
        throw "Release APK installation or GitHub publishing failed with exit code $LASTEXITCODE."
    }
}
finally {
    Pop-Location
}
