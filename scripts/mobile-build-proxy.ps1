function Remove-LegacyMobileBuildProxy([string]$PropertiesPath) {
    if (-not (Test-Path -LiteralPath $PropertiesPath)) { return $false }
    $taskText = [IO.File]::ReadAllText($PropertiesPath)
    # Recognize only the exact loopback block written by the old APK builder.
    # Preserve every unrelated Gradle setting and any user-configured proxy.
    $taskPattern = '(?m)^systemProp\.https\.proxyHost=(?<host>127\.0\.0\.1|localhost)\r?\n' +
        'systemProp\.https\.proxyPort=(?<port>\d+)\r?\n' +
        'systemProp\.http\.proxyHost=\k<host>\r?\n' +
        'systemProp\.http\.proxyPort=\k<port>\r?\n' +
        'systemProp\.http\.nonProxyHosts=localhost\|127\.\*\|\[::1\](?:\r?\n|$)'
    $taskUpdated = [regex]::Replace($taskText, $taskPattern, '')
    if ($taskUpdated -eq $taskText) { return $false }
    [IO.File]::WriteAllText($PropertiesPath, $taskUpdated, (New-Object Text.UTF8Encoding($false)))
    return $true
}

function Get-MobileBuildProxyArguments([string]$ProxyUrl) {
    if (-not $ProxyUrl) { return }
    $taskProxy = [Uri]$ProxyUrl
    if (-not $taskProxy.IsAbsoluteUri -or $taskProxy.Scheme -ne 'http' -or $taskProxy.UserInfo -or
        $taskProxy.Query -or $taskProxy.Fragment -or $taskProxy.AbsolutePath -ne '/') {
        throw 'Configure authenticated or non-HTTP proxies separately; proxy credentials will not be copied into build settings.'
    }
    # Invocation-scoped flags reach Gradle's daemon without persisting a port.
    "-Dhttps.proxyHost=$($taskProxy.Host)"
    "-Dhttps.proxyPort=$($taskProxy.Port)"
    "-Dhttp.proxyHost=$($taskProxy.Host)"
    "-Dhttp.proxyPort=$($taskProxy.Port)"
}
