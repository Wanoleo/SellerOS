$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'mobile-build-proxy.ps1')
$taskFixture = Join-Path (Split-Path -Parent $PSScriptRoot) ('.local\proxy-test-' + [Guid]::NewGuid().ToString('N') + '.properties')
New-Item -ItemType Directory -Path (Split-Path -Parent $taskFixture) -Force | Out-Null
try {
    $taskBlock = @(
        'systemProp.https.proxyHost=127.0.0.1',
        'systemProp.https.proxyPort=49194',
        'systemProp.http.proxyHost=127.0.0.1',
        'systemProp.http.proxyPort=49194',
        'systemProp.http.nonProxyHosts=localhost|127.*|[::1]'
    ) -join "`n"
    foreach ($taskNewline in @("`n", "`r`n")) {
        $taskContents = "org.gradle.workers.max=2`n$taskBlock`n# Keep this setting`n"
        $taskContents = $taskContents.Replace("`n", $taskNewline)
        [IO.File]::WriteAllText($taskFixture, $taskContents)
        if (-not (Remove-LegacyMobileBuildProxy $taskFixture)) { throw 'Legacy proxy was not removed.' }
        $taskExpected = "org.gradle.workers.max=2${taskNewline}# Keep this setting${taskNewline}"
        if ([IO.File]::ReadAllText($taskFixture) -cne $taskExpected) { throw 'Unrelated settings changed.' }
        if (Remove-LegacyMobileBuildProxy $taskFixture) { throw 'Cleanup is not idempotent.' }
    }
    $taskCustom = $taskBlock.Replace('127.0.0.1', 'proxy.example.test')
    [IO.File]::WriteAllText($taskFixture, $taskCustom)
    if (Remove-LegacyMobileBuildProxy $taskFixture) { throw 'A custom proxy was removed.' }
    if ([IO.File]::ReadAllText($taskFixture) -cne $taskCustom) { throw 'Custom proxy changed.' }
    if (@(Get-MobileBuildProxyArguments '').Count -ne 0) { throw 'Absent proxy should produce no flags.' }
    $taskArguments = @(Get-MobileBuildProxyArguments 'http://127.0.0.1:54321')
    if ($taskArguments.Count -ne 4 -or $taskArguments[1] -ne '-Dhttps.proxyPort=54321') { throw 'Proxy flags are incorrect.' }
    foreach ($taskInvalid in @('http://user:pass@proxy.example.test:1234', 'https://proxy.example.test', 'http://proxy.example.test/path')) {
        $taskRejected = $false
        try { Get-MobileBuildProxyArguments $taskInvalid | Out-Null } catch { $taskRejected = $true }
        if (-not $taskRejected) { throw 'Unsafe proxy configuration was accepted.' }
    }
    Write-Output 'Proxy regression checks passed: legacy cleanup, line endings, preservation, idempotence, ephemeral flags and invalid configuration.'
} finally {
    if (Test-Path -LiteralPath $taskFixture) { Remove-Item -LiteralPath $taskFixture }
}
