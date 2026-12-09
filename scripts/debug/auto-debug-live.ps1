$utf8OutputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = $utf8OutputEncoding
$OutputEncoding = $utf8OutputEncoding
$ErrorActionPreference = 'Stop'

trap {
    $errorMark = [char]0x274C
    Write-Host "$errorMark $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

function Write-Stage([string]$label, [switch]$NoGap, [string]$GreenSuffix) {
    $titleCaseLabel = (Get-Culture).TextInfo.ToTitleCase($label.ToLowerInvariant())
    $prefix = if ($NoGap) { '' } else { "`n" }
    if ($GreenSuffix) {
        $whitePrefix = "$prefix$($titleCaseLabel.Substring(0, $titleCaseLabel.Length - $GreenSuffix.Length))"
        Write-Host $whitePrefix -ForegroundColor White -NoNewline
        Write-Host $GreenSuffix -ForegroundColor Green
        return
    }
    Write-Host "$prefix$titleCaseLabel" -ForegroundColor Green
}

function Write-Ok([string]$message) {
    $checkMark = [char]0x2705
    Write-Host "$checkMark $message"
}

function Write-Info([string]$message) {
    Write-Host "[INFO] $message"
}

function Get-AndroidSdkRoot {
    $projectRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
    $androidDir = Join-Path $projectRoot 'android'
    $candidates = @(
        $env:ANDROID_SDK_ROOT,
        $env:ANDROID_HOME,
        $(if ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }),
        (Join-Path $HOME 'AppData\Local\Android\Sdk')
    ) | Where-Object { $_ }

    foreach ($candidate in $candidates) {
        $adbCandidate = Join-Path $candidate 'platform-tools\adb.exe'
        if (Test-Path $adbCandidate) {
            return $candidate
        }
    }

    foreach ($candidate in $candidates) {
        if (Test-Path $candidate) {
            return $candidate
        }
    }

    return $null
}

function Set-AndroidLocalProperties {
    $androidDir = Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'android'
    $sdkRoot = Get-AndroidSdkRoot
    if (-not $sdkRoot) {
        return
    }

    $env:ANDROID_HOME = $sdkRoot
    $env:ANDROID_SDK_ROOT = $sdkRoot

    $localPropertiesPath = Join-Path $androidDir 'local.properties'
    $lines = @()
    if (Test-Path $localPropertiesPath) {
        $lines = @(Get-Content -LiteralPath $localPropertiesPath -ErrorAction SilentlyContinue)
    }
    $lines = @($lines | Where-Object { $_ -notmatch '^sdk\.dir=' })
    $escapedSdkRoot = $sdkRoot.Replace('\', '\\')
    $lines += "sdk.dir=$escapedSdkRoot"
    $lines | Set-Content -LiteralPath $localPropertiesPath -Encoding UTF8
}

function Write-AndroidLogLine([string]$line) {
    if ($line -match '^(?<prefix>✅+ Debug APK built: )(?<path>.+)$') {
        Write-Host $matches.prefix -NoNewline
        $escape = [char]27
        [Console]::Write("$escape[4:1m$($matches.path)$escape[0m`r`n")
        return
    }

    switch ($line.Trim()) {
        'Configuring Capacitor Live Reload' { Write-Host $line -ForegroundColor Green; return }
        'Building Android Debug APK' {
            Write-Host ''
            Write-Host $line -ForegroundColor Green
            return
        }
        'Installing Debug Apk' {
            Write-Host ''
            Write-Host $line -ForegroundColor Cyan
            return
        }
        'Restarting App In Live-Debug Mode' {
            Write-Host $line -ForegroundColor Green
            return
        }
        { $_ -like 'Still working on *' } { Write-Host $line -ForegroundColor DarkCyan; return }
        'Success' { Write-Host $line -ForegroundColor Cyan; return }
        'APK installed successfully' {
            Write-Host 'APK installed ' -NoNewline
            Write-Host 'successfully' -ForegroundColor Cyan
            Write-Host ''
            return
        }
        default { Write-Host $line }
    }
}

function Write-AndroidBuildProgress([int]$percentage) {
    $width = 24
    $filled = [Math]::Floor(($percentage / 100) * $width)
    $bar = ('=' * [Math]::Max(0, $filled - 1)) + '>' + (' ' * ($width - $filled))
    Write-Host "`r$([char]27)[2K[$bar] $percentage%" -NoNewline
}

function Invoke-AndroidRunner(
    [string]$runnerPath,
    [string]$stdoutPath,
    [string]$stderrPath,
    [string]$progressPath,
    [string]$exitCodePath
) {
    [System.IO.File]::WriteAllText($stdoutPath, '')
    [System.IO.File]::WriteAllText($stderrPath, '')
    [System.IO.File]::WriteAllText($progressPath, '')
    [System.IO.File]::WriteAllText($exitCodePath, '')
    $env:SOMALUX_ANDROID_PROGRESS_FILE = $progressPath
    $env:SOMALUX_ANDROID_EXIT_FILE = $exitCodePath
    $runnerProcess = Start-Process -FilePath $nodeCommand.Source `
        -ArgumentList "`"$runnerPath`"" `
        -WorkingDirectory $projectRoot `
        -PassThru `
        -WindowStyle Hidden `
        -RedirectStandardOutput $stdoutPath `
        -RedirectStandardError $stderrPath
    $stdoutLineCount = 0
    $stderrLineCount = 0
    $lastProgress = -1
    $progressVisible = $false

    while (-not $runnerProcess.HasExited) {
        $stdoutLines = @(Get-Content -LiteralPath $stdoutPath -Encoding UTF8 -ErrorAction SilentlyContinue)
        while ($stdoutLineCount -lt $stdoutLines.Count) {
            $line = $stdoutLines[$stdoutLineCount]
            $stdoutLineCount++
            if (-not [string]::IsNullOrWhiteSpace($line)) {
                if ($progressVisible) {
                    Write-Host ''
                    $progressVisible = $false
                }
                Write-AndroidLogLine $line
            }
        }

        $stderrLines = @(Get-Content -LiteralPath $stderrPath -Encoding UTF8 -ErrorAction SilentlyContinue)
        while ($stderrLineCount -lt $stderrLines.Count) {
            $line = $stderrLines[$stderrLineCount]
            $stderrLineCount++
            if (-not [string]::IsNullOrWhiteSpace($line)) {
                if ($progressVisible) {
                    Write-Host ''
                    $progressVisible = $false
                }
                Write-Host $line -ForegroundColor Red
            }
        }

        $progressValue = Get-Content -LiteralPath $progressPath -Raw -ErrorAction SilentlyContinue
        $parsedProgress = 0
        if ([int]::TryParse(($progressValue -as [string]).Trim(), [ref]$parsedProgress) -and
            $parsedProgress -ne $lastProgress) {
            Write-AndroidBuildProgress $parsedProgress
            $lastProgress = $parsedProgress
            $progressVisible = $true
        }
        Start-Sleep -Milliseconds 100
        $runnerProcess.Refresh()
    }

    $runnerProcess.WaitForExit()
    $runnerProcess.Refresh()
    $stdoutLines = @(Get-Content -LiteralPath $stdoutPath -Encoding UTF8 -ErrorAction SilentlyContinue)
    while ($stdoutLineCount -lt $stdoutLines.Count) {
        $line = $stdoutLines[$stdoutLineCount]
        $stdoutLineCount++
        if (-not [string]::IsNullOrWhiteSpace($line)) {
            if ($progressVisible) {
                Write-Host ''
                $progressVisible = $false
            }
            Write-AndroidLogLine $line
        }
    }
    $stderrLines = @(Get-Content -LiteralPath $stderrPath -Encoding UTF8 -ErrorAction SilentlyContinue)
    while ($stderrLineCount -lt $stderrLines.Count) {
        $line = $stderrLines[$stderrLineCount]
        $stderrLineCount++
        if (-not [string]::IsNullOrWhiteSpace($line)) {
            if ($progressVisible) {
                Write-Host ''
                $progressVisible = $false
            }
            Write-Host $line -ForegroundColor Red
        }
    }
    if ($progressVisible) { Write-Host '' }
    $exitCodeText = Get-Content -LiteralPath $exitCodePath -Raw -ErrorAction SilentlyContinue
    $exitCode = 1
    if (-not [int]::TryParse(($exitCodeText -as [string]).Trim(), [ref]$exitCode)) {
        Remove-Item Env:SOMALUX_ANDROID_PROGRESS_FILE -ErrorAction SilentlyContinue
        Remove-Item Env:SOMALUX_ANDROID_EXIT_FILE -ErrorAction SilentlyContinue
        throw 'Android runner exited without reporting its completion status.'
    }
    Remove-Item Env:SOMALUX_ANDROID_PROGRESS_FILE -ErrorAction SilentlyContinue
    Remove-Item Env:SOMALUX_ANDROID_EXIT_FILE -ErrorAction SilentlyContinue
    return $exitCode
}

function Test-ReactDevBundle([string]$url) {
    try {
        $response = Invoke-WebRequest -Uri "$url/static/js/bundle.js" -Method Head -UseBasicParsing -TimeoutSec 3
        return $response.StatusCode -eq 200 -and
            $response.Headers['Content-Type'] -like 'application/javascript*' -and
            [long]$response.Headers['Content-Length'] -gt 0
    }
    catch {
        return $false
    }
}

function Get-ReactCompilationStatus([string]$line) {
    $plainLine = $line -replace '\x1b\[[0-?]*[ -/]*[@-~]', ''
    if ($plainLine -match '^(?:Compiled successfully!?|webpack compiled successfully)\s*$') { return 'Compiled successfully!' }
    if ($plainLine -match '^(?:Compiled with warnings\.?|webpack compiled with \d+ warnings?)\s*$') { return 'Compiled with warnings.' }
    if ($plainLine -match '^(?:Failed to compile\.?|webpack compiled with \d+ errors?)\s*$') { return 'Failed to compile.' }
    return $null
}

function New-ReactCompilation([bool]$draw = $true) {
    return @{
        Status = 'Compiling...'
        Lines = @()
        InProgress = $false
        SuppressWebpackDetails = $false
        Draw = $draw
        OriginSaved = $false
        OriginRow = $null
        RenderedLineCount = 0
    }
}

function Update-ReactCompilation([hashtable]$compilation, [string[]]$lines) {
    foreach ($line in $lines) {
        $plainLine = $line -replace '\x1b\[[0-?]*[ -/]*[@-~]', ''
        if ($plainLine -match '^Compiling\.{3}\s*$') {
            $compilation.Status = 'Compiling...'
            $compilation.Lines = @()
            $compilation.InProgress = $true
            $compilation.SuppressWebpackDetails = $false
            if ($compilation.Draw) { Write-ReactCompilation $compilation }
            continue
        }

        $status = Get-ReactCompilationStatus $line
        if ($status) {
            $isWebpackSummary = $plainLine -match '^webpack compiled'
            $previousStatus = $compilation.Status
            $compilation.Status = $status
            if ($isWebpackSummary) {
                $compilation.InProgress = $false
                $compilation.SuppressWebpackDetails = $false
                $redraw = $previousStatus -ne $status -or
                    $compilation.Lines.Count -gt 0 -or
                    $compilation.RenderedStatus -ne $status
            }
            elseif ($status -eq 'Compiled with warnings.' -or $status -eq 'Failed to compile.') {
                $compilation.InProgress = $true
                $redraw = $false
            }
            else {
                $compilation.InProgress = $false
                $redraw = $false
                $compilation.Lines = @()
            }
            if ($redraw -and $compilation.Draw) { Write-ReactCompilation $compilation }
            continue
        }

        if ($compilation.InProgress -and $plainLine -match '^ERROR in ') {
            if ($compilation.Lines.Count -gt 0 -or $plainLine -match 'node_modules') {
                $compilation.SuppressWebpackDetails = $true
                continue
            }
        }
        if ($compilation.SuppressWebpackDetails -or $plainLine -match 'node_modules') {
            continue
        }
        if ($compilation.InProgress -and $plainLine.Trim()) {
            if (-not ($compilation.Lines -ccontains $line)) {
                $compilation.Lines += $line
            }
        }
    }
}

function Write-ReactCompilation([hashtable]$compilation) {
    $escape = [char]27
    $renderedLines = @($compilation.Status) + @($compilation.Lines)
    $ansiColor = switch ($compilation.Status) {
        'Compiled successfully!' { '32' }
        'Compiled with warnings.' { '33' }
        'Failed to compile.' { '31' }
        default { '33' }
    }

    if (-not [Console]::IsOutputRedirected) {
        $width = [Math]::Max(20, [Console]::WindowWidth - 1)
        if ($null -eq $compilation.OriginRow) {
            $compilation.OriginRow = [Console]::CursorTop
        }

        $clearRows = [Math]::Max($compilation.RenderedLineCount, $renderedLines.Count)
        $endRow = [Math]::Min([Console]::BufferHeight - 1, [int]$compilation.OriginRow + $clearRows - 1)
        for ($row = [int]$compilation.OriginRow; $row -le $endRow; $row++) {
            [Console]::SetCursorPosition(0, $row)
            [Console]::Write("$escape[2K")
        }
        for ($index = 0; $index -lt $renderedLines.Count; $index++) {
            $row = [int]$compilation.OriginRow + $index
            if ($row -ge [Console]::BufferHeight) { break }
            $plainLine = $renderedLines[$index] -replace '\x1b\[[0-?]*[ -/]*[@-~]', ''
            if ($plainLine.Length -gt $width) { $plainLine = $plainLine.Substring(0, $width) }
            [Console]::SetCursorPosition(0, $row)
            if ($index -eq 0) {
                [Console]::Write("$escape[${ansiColor}m$plainLine$escape[0m")
            }
            else {
                [Console]::Write($plainLine)
            }
        }
    }
    else {
        if (-not $compilation.OriginSaved) {
            [Console]::Write("$escape" + '7')
            $compilation.OriginSaved = $true
        }
        [Console]::Write("$escape" + '8' + "$escape[J")
        [Console]::Write("$escape[${ansiColor}m$($renderedLines[0])$escape[0m")
        foreach ($line in $compilation.Lines) {
            [Console]::Write("`r`n$line")
        }
    }
    $compilation.RenderedLineCount = $renderedLines.Count
    $compilation.RenderedStatus = $compilation.Status
}

function Get-LatestReactCompilation([string]$logPath) {
    $compilation = New-ReactCompilation $false
    if (Test-Path -LiteralPath $logPath) {
        $lines = @(Get-Content -LiteralPath $logPath -Tail 5000)
        Update-ReactCompilation $compilation $lines
    }
    return $compilation
}

function Read-ReactLogLines([string]$logPath, [ref]$position, [ref]$pendingLine) {
    if (-not (Test-Path -LiteralPath $logPath)) { return @() }

    $stream = [System.IO.File]::Open(
        $logPath,
        [System.IO.FileMode]::Open,
        [System.IO.FileAccess]::Read,
        [System.IO.FileShare]::ReadWrite
    )
    try {
        if ($stream.Length -lt $position.Value) {
            $position.Value = 0
            $pendingLine.Value = ''
        }
        if ($stream.Length -eq $position.Value) { return @() }

        $stream.Position = $position.Value
        $reader = [System.IO.StreamReader]::new($stream, [System.Text.Encoding]::UTF8, $true, 1024, $true)
        try {
            $newContent = $reader.ReadToEnd()
            $position.Value = $stream.Position
        }
        finally {
            $reader.Dispose()
        }
    }
    finally {
        $stream.Dispose()
    }

    $content = $pendingLine.Value + $newContent
    $lines = [regex]::Split($content, '\r\n|\n|\r')
    if ($content -match '(?:\r\n|\n|\r)$') {
        $pendingLine.Value = ''
    }
    else {
        $pendingLine.Value = $lines[-1]
    }
    $completeLines = @()
    for ($index = 0; $index -lt ($lines.Count - 1); $index++) {
        $completeLines += $lines[$index]
    }
    return $completeLines
}

function Get-ProcessTree([int]$rootProcessId, [object[]]$processes) {
    $tree = New-Object System.Collections.ArrayList
    $queue = New-Object System.Collections.Queue
    $seen = @{}
    $queue.Enqueue($rootProcessId)

    while ($queue.Count -gt 0) {
        $parentId = [int]$queue.Dequeue()
        if ($seen.ContainsKey($parentId)) {
            continue
        }
        $seen[$parentId] = $true

        foreach ($child in $processes) {
            if ([int]$child.ParentProcessId -eq $parentId) {
                [void]$tree.Add($child)
                $queue.Enqueue([int]$child.ProcessId)
            }
        }
    }

    return $tree.ToArray()
}

function Stop-ProjectService([int]$port, [string]$serviceName, [string]$expectedCommand) {
    $listenerIds = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess -Unique)
    if ($listenerIds.Count -eq 0) {
        return
    }

    $processes = @(Get-CimInstance Win32_Process)
    foreach ($listenerId in $listenerIds) {
        $listener = $processes | Where-Object { [int]$_.ProcessId -eq [int]$listenerId } | Select-Object -First 1
        $serviceRoot = $listener
        while ($serviceRoot -and ([string]$serviceRoot.CommandLine).IndexOf($expectedCommand, [System.StringComparison]::OrdinalIgnoreCase) -lt 0) {
            $parentId = [int]$serviceRoot.ParentProcessId
            $serviceRoot = $processes | Where-Object { [int]$_.ProcessId -eq $parentId } | Select-Object -First 1
        }

        if (-not $serviceRoot) {
            throw "Port $port is occupied by a process that is not this SomaLux $serviceName. Close the other service before running npm start."
        }

        $descendants = @(Get-ProcessTree -rootProcessId ([int]$serviceRoot.ProcessId) -processes $processes)
        [array]::Reverse($descendants)
        foreach ($process in $descendants) {
            Stop-Process -Id ([int]$process.ProcessId) -Force -ErrorAction SilentlyContinue
        }
        Stop-Process -Id ([int]$serviceRoot.ProcessId) -Force -ErrorAction SilentlyContinue
    }

    $deadline = (Get-Date).AddSeconds(10)
    while ((Get-Date) -lt $deadline) {
        if (-not (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)) {
            return
        }
        Start-Sleep -Milliseconds 250
    }

    throw "The previous SomaLux $serviceName did not release port $port."
}

function Wait-ForBackend([System.Diagnostics.Process]$process, [string]$url, [int]$timeoutSeconds) {
    $deadline = (Get-Date).AddSeconds($timeoutSeconds)
    $lastError = 'No health response received.'
    while ((Get-Date) -lt $deadline) {
        if ($process.HasExited) {
            throw "SomaLux backend exited before becoming available (exit code $($process.ExitCode)). See $backendStdout and $backendStderr."
        }
        try {
            $health = Invoke-RestMethod -Uri $url -TimeoutSec 3
            if ($health.ok -and $health.service -eq 'SomaLux backend') {
                return
            }
            $lastError = 'The backend root endpoint did not identify the SomaLux backend.'
        }
        catch {
            $lastError = $_.Exception.Message
        }
        Start-Sleep -Milliseconds 500
    }
    throw "SomaLux backend did not become healthy at $url. $lastError"
}

function Wait-ForFrontend([System.Diagnostics.Process]$process, [string]$url, [int]$timeoutSeconds) {
    $deadline = (Get-Date).AddSeconds($timeoutSeconds)
    $lastError = 'No frontend response received.'
    while ((Get-Date) -lt $deadline) {
        if ($process.HasExited) {
            throw "SomaLux frontend exited before becoming available (exit code $($process.ExitCode)). See $frontendStdout and $frontendStderr."
        }
        try {
            $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 3
            if ($response.StatusCode -eq 200 -and $response.Content.Contains('<div id="root">')) {
                return
            }
            $lastError = 'The response was not the SomaLux React app.'
        }
        catch {
            $lastError = $_.Exception.Message
        }
        Start-Sleep -Milliseconds 500
    }
    throw "SomaLux frontend did not become available at $url. $lastError"
}

$projectRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$frontendPort = 3000
$backendPort = 5000
$liveHost = '127.0.0.1'
$serverUrl = "http://${liveHost}:$frontendPort"
$backendUrl = "http://localhost:$backendPort"
$backendHealthUrl = "http://${liveHost}:$backendPort/"
$backendEntry = Join-Path $projectRoot 'backend\index.js'
$frontendEntry = Join-Path $projectRoot 'node_modules\react-scripts\scripts\start.js'
$logDirectory = Join-Path $env:TEMP 'somalux-debug-live'
New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
$backendStdout = Join-Path $logDirectory 'backend.stdout.log'
$backendStderr = Join-Path $logDirectory 'backend.stderr.log'
$frontendStdout = Join-Path $logDirectory 'frontend.stdout.log'
$frontendStderr = Join-Path $logDirectory 'frontend.stderr.log'
$androidStdout = Join-Path $logDirectory 'android.stdout.log'
$androidToolsLog = Join-Path $logDirectory 'android-tools.log'

$sdkRoots = @($env:ANDROID_HOME, $env:ANDROID_SDK_ROOT, "$env:LOCALAPPDATA\Android\Sdk") | Where-Object { $_ }
$adb = $null
$androidSdkRoot = $null
foreach ($sdkRoot in $sdkRoots) {
    $candidate = Join-Path $sdkRoot 'platform-tools\adb.exe'
    if (Test-Path $candidate) {
        $adb = $candidate
        $androidSdkRoot = $sdkRoot
        break
    }
}
if (-not $adb) {
    $adbCommand = Get-Command adb.exe -ErrorAction SilentlyContinue
    if ($adbCommand) {
        $adb = $adbCommand.Source
    }
}
if (-not $adb) {
    throw 'Android Debug Bridge (adb) was not found. Install Android platform-tools or set ANDROID_HOME.'
}
if (-not $androidSdkRoot) {
    $androidSdkRoot = Split-Path (Split-Path $adb -Parent) -Parent
}
$env:ANDROID_HOME = $androidSdkRoot
$env:ANDROID_SDK_ROOT = $androidSdkRoot
Set-AndroidLocalProperties

$nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $nodeCommand) {
    throw 'node.exe was not found. Install Node.js or add it to PATH.'
}
$npmCommand = (Get-Command npm.cmd -ErrorAction SilentlyContinue).Source
if (-not $npmCommand) {
    throw 'npm.cmd was not found. Install Node.js or add it to PATH.'
}
$npxCommand = (Get-Command npx.cmd -ErrorAction SilentlyContinue).Source
if (-not $npxCommand) {
    throw 'npx.cmd was not found. Install Node.js or add it to PATH.'
}
$jdkDirectory = "$env:LOCALAPPDATA\Programs\Eclipse Adoptium"
$jdk21 = Get-ChildItem $jdkDirectory -Directory -Filter 'jdk-21*' -ErrorAction SilentlyContinue |
    Sort-Object Name -Descending |
    Select-Object -First 1
$javaHome = if ($jdk21) { $jdk21.FullName } else { $env:JAVA_HOME }
if (-not $javaHome -or -not (Test-Path (Join-Path $javaHome 'bin\java.exe'))) {
    $javaCommand = Get-Command java.exe -ErrorAction SilentlyContinue
    if ($javaCommand) {
        $javaHome = Split-Path (Split-Path $javaCommand.Source -Parent) -Parent
    } else {
        $javaHome = $null
    }
}
if (-not $javaHome -or -not (Test-Path (Join-Path $javaHome 'bin\java.exe'))) {
    throw 'A JDK was not found. Install Java 21 or later, or set JAVA_HOME before running npm start.'
}
$env:JAVA_HOME = $javaHome
$env:PATH = "$(Join-Path $javaHome 'bin');$env:PATH"
if (-not (Test-Path $backendEntry)) {
    throw "SomaLux backend entry point was not found at $backendEntry."
}
if (-not (Test-Path $frontendEntry)) {
    throw "React Scripts was not found at $frontendEntry. Install project dependencies before running npm start."
}

Write-Host "`nSomaLux Android Live-Debug Startup" -ForegroundColor Cyan
Write-Stage 'Checking Android Tools And Device'
& $adb start-server
if ($LASTEXITCODE -ne 0) {
    throw 'Unable to start Android Debug Bridge.'
}
$deviceOutput = @(& $adb devices)
if ($LASTEXITCODE -ne 0) {
    throw 'Unable to list Android devices.'
}
$devices = @(
    foreach ($line in $deviceOutput) {
        if ("$line" -match '^\s*(\S+)\s+device\s*$') {
            $matches[1]
        }
    }
)
$deviceSelector = $env:ANDROID_DEVICE_SERIAL
if ($deviceSelector) {
    if ($devices -notcontains $deviceSelector) {
        throw "Configured Android device '$deviceSelector' is not connected and ready."
    }
} elseif ($devices.Count -eq 1) {
    $deviceSelector = $devices[0]
} elseif ($devices.Count -gt 1) {
    throw "Multiple Android devices are connected. Set ANDROID_DEVICE_SERIAL to one of: $($devices -join ', ')."
} else {
    throw 'No authorized Android device is connected. Connect a device, enable USB debugging, and accept its authorization prompt.'
}
$env:ANDROID_SERIAL = $deviceSelector
Write-Ok "Android device ready: $deviceSelector"

Write-Stage 'Connecting Device To Local Servers'
& $adb -s $deviceSelector reverse "tcp:$frontendPort" "tcp:$frontendPort"
if ($LASTEXITCODE -ne 0) {
    throw "Unable to forward frontend port $frontendPort to Android device $deviceSelector."
}
& $adb -s $deviceSelector reverse "tcp:$backendPort" "tcp:$backendPort"
if ($LASTEXITCODE -ne 0) {
    throw "Unable to forward backend port $backendPort to Android device $deviceSelector."
}
$reverseRules = (@(& $adb -s $deviceSelector reverse --list) -join "`n")
if ($LASTEXITCODE -ne 0 -or $reverseRules -notmatch "tcp:$frontendPort\s+tcp:$frontendPort" -or $reverseRules -notmatch "tcp:$backendPort\s+tcp:$backendPort") {
    throw "ADB reverse tunnels for ports $frontendPort and $backendPort could not be verified."
}
Write-Ok "Device can reach frontend :$frontendPort and backend :$backendPort"

Set-Location $projectRoot
$env:REACT_APP_ANDROID_BUILD = 'true'
$env:CAPACITOR_LIVE_RELOAD = 'true'
$env:CAPACITOR_LIVE_RELOAD_HOST = $liveHost
$env:CAPACITOR_LIVE_RELOAD_URL = $serverUrl
$env:REACT_APP_API_URL = $backendUrl

Write-Stage 'Starting Backend' -NoGap -GreenSuffix 'Backend'
Stop-ProjectService -Port $backendPort -ServiceName 'backend' -ExpectedCommand $backendEntry
$env:PORT = "$backendPort"
$env:BACKEND_PORT = "$backendPort"
[System.IO.File]::WriteAllText($backendStdout, '')
[System.IO.File]::WriteAllText($backendStderr, '')
$backendProcess = Start-Process -FilePath $nodeCommand.Source -ArgumentList "`"$backendEntry`"" -WorkingDirectory (Join-Path $projectRoot 'backend') -PassThru -WindowStyle Hidden -RedirectStandardOutput $backendStdout -RedirectStandardError $backendStderr
Wait-ForBackend -Process $backendProcess -Url $backendHealthUrl -TimeoutSeconds 60

Write-Stage 'Starting Frontend' -NoGap -GreenSuffix 'Frontend'
Stop-ProjectService -Port $frontendPort -ServiceName 'frontend' -ExpectedCommand $frontendEntry
$env:PORT = "$frontendPort"
$env:HOST = '0.0.0.0'
$env:BROWSER = 'none'
[System.IO.File]::WriteAllText($frontendStdout, '')
[System.IO.File]::WriteAllText($frontendStderr, '')
$frontendProcess = Start-Process -FilePath $nodeCommand.Source -ArgumentList "`"$frontendEntry`"" -WorkingDirectory $projectRoot -PassThru -WindowStyle Hidden -RedirectStandardOutput $frontendStdout -RedirectStandardError $frontendStderr
$frontendDeadline = (Get-Date).AddSeconds(180)
$frontendReady = $false
while ((Get-Date) -lt $frontendDeadline) {
    if (Test-ReactDevBundle $serverUrl) {
        $frontendReady = $true
        break
    }
    if ($frontendProcess.HasExited) {
        throw "SomaLux frontend exited before becoming available (exit code $($frontendProcess.ExitCode)). See $frontendStdout and $frontendStderr."
    }
    Start-Sleep -Milliseconds 500
}
if (-not $frontendReady) {
    throw "SomaLux frontend did not serve a compiled React development bundle at $serverUrl. See $frontendStdout and $frontendStderr."
}
Write-Host "`nUsing Live Web App" -ForegroundColor Cyan
Write-Host "Frontend changes are served live from $serverUrl"
Write-Host "Live reload enabled: $serverUrl ($deviceSelector)"
$androidRunner = Join-Path $projectRoot 'scripts\debug\android-debug-live.js'
if (-not (Test-Path $androidRunner)) {
    throw "SomaLux Android debug runner was not found at $androidRunner."
}

Push-Location $projectRoot
try {
    $env:SOMALUX_ANDROID_TOOLS_LOG = $androidToolsLog
    [System.IO.File]::WriteAllText($androidToolsLog, '')
    $androidStderr = Join-Path $logDirectory 'android.stderr.log'
    $androidProgress = Join-Path $logDirectory 'android-build-progress.txt'
    $androidRunnerExitCode = Join-Path $logDirectory 'android-runner.exit'
    $androidExitCode = Invoke-AndroidRunner $androidRunner $androidStdout $androidStderr $androidProgress $androidRunnerExitCode
    if ($androidExitCode -ne 0) {
        throw "SomaLux Android debug build/install failed with exit code $androidExitCode. Logs: $logDirectory"
    }
}
finally {
    Pop-Location
}

Write-Stage 'Opening Desktop Web App' -NoGap
Start-Process -FilePath $serverUrl
Write-Ok "Desktop web app opened at $serverUrl"

Write-Host "`nSomaLux Live Debug Ready" -ForegroundColor Cyan
Write-Host ("  {0,-10} {1}" -f 'Device', $deviceSelector)
Write-Host ("  {0,-10} {1}" -f 'Frontend', $serverUrl)
Write-Host ("  {0,-10} {1}" -f 'Backend', $backendUrl)
Write-Host ("  {0,-10} {1}" -f 'Logs', $logDirectory)
Write-Ok 'React hot reload is active in the Android app; save a source change to see it update'
Write-Host ''

$reactCompilation = Get-LatestReactCompilation $frontendStdout
$logPosition = (Get-Item -LiteralPath $frontendStdout).Length
$pendingLogLine = ''
Write-Host 'React development server:' -ForegroundColor Cyan
$escape = [char]27
$reactCompilation.Draw = $true
Write-ReactCompilation $reactCompilation

$lastFrontendCheck = Get-Date
$frontendUnavailableSince = $null
while ($true) {
    $newLines = Read-ReactLogLines $frontendStdout ([ref]$logPosition) ([ref]$pendingLogLine)
    if ($newLines.Count -gt 0) {
        Update-ReactCompilation $reactCompilation $newLines
    }

    if (((Get-Date) - $lastFrontendCheck).TotalSeconds -ge 2) {
        $lastFrontendCheck = Get-Date
        $isCompileInProgress = $reactCompilation.Status -eq 'Compiling...'
        $isCompileFailure = $reactCompilation.Status -eq 'Failed to compile.'

        if ($isCompileInProgress -or $isCompileFailure) {
            $frontendUnavailableSince = $null
        }
        elseif (Test-ReactDevBundle $serverUrl) {
            $frontendUnavailableSince = $null
        } elseif (-not $frontendUnavailableSince) {
            $frontendUnavailableSince = Get-Date
        } elseif (((Get-Date) - $frontendUnavailableSince).TotalSeconds -ge 30) {
            throw "SomaLux React development bundle is no longer available at $serverUrl; check $frontendStdout and $frontendStderr."
        }
    }
    Start-Sleep -Milliseconds 250
}
