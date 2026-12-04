param([switch]$SkipChecks, [string]$SdkPath, [switch]$ValidateOnly, [string]$SigningDirectory, [switch]$Offline)
$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path -Parent $PSScriptRoot
$taskMobile = Join-Path $taskRoot 'mobile'
$taskSigning = Join-Path $env:LOCALAPPDATA 'SellerOS\signing'
if ($SigningDirectory) { $taskSigning = [IO.Path]::GetFullPath($SigningDirectory) }
$taskOutput = Join-Path $taskRoot '.local\artifacts'
function Invoke-Checked([string]$Executable, [string[]]$Arguments) {
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Build step failed: $Executable (exit $LASTEXITCODE). No APK success is claimed." }
}
if (-not (Test-Path -LiteralPath (Join-Path $taskMobile '.env.production.local'))) { throw 'Mobile production configuration is missing. See mobile/ANDROID_BUILD.md.' }
if (-not $env:JAVA_HOME) {
    $taskJdk = Get-ChildItem -LiteralPath 'C:\Program Files\Microsoft' -Directory -Filter 'jdk-21*' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($taskJdk) { $env:JAVA_HOME = $taskJdk.FullName }
}
if (-not $env:JAVA_HOME -or -not (Test-Path -LiteralPath (Join-Path $env:JAVA_HOME 'bin\java.exe'))) { throw 'Install JDK 21 or set JAVA_HOME to an existing installation.' }
if ($SdkPath) { $env:ANDROID_HOME = $SdkPath }
if (-not $env:ANDROID_HOME) {
    $taskSdkCandidates = @(
        $env:ANDROID_SDK_ROOT,
        (Join-Path $env:LOCALAPPDATA 'Android\Sdk'),
        (Join-Path $env:USERPROFILE 'AppData\Local\Android\Sdk')
    )
    $env:ANDROID_HOME = $taskSdkCandidates | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
}
if (-not (Test-Path -LiteralPath $env:ANDROID_HOME)) { throw 'Android SDK is missing. Install it through Android Studio.' }
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
$env:GRADLE_USER_HOME = Join-Path $taskRoot '.local\gradle'
. (Join-Path $PSScriptRoot 'mobile-build-proxy.ps1')
if (Remove-LegacyMobileBuildProxy (Join-Path $env:GRADLE_USER_HOME 'gradle.properties')) {
    Write-Output 'Removed the previous APK builder temporary proxy settings.'
}
$taskProxyArguments = @(Get-MobileBuildProxyArguments $env:HTTPS_PROXY)
$taskOriginalJavaOpts = $env:JAVA_OPTS
$env:CI = '1'
Push-Location $taskMobile
try {
    if ($taskProxyArguments.Count) {
        # Wrapper download uses JAVA_OPTS; daemon downloads use the CLI flags below.
        # Neither is persisted to disk. TLS verification remains enabled.
        $env:JAVA_OPTS = ($taskOriginalJavaOpts + ' ' + ($taskProxyArguments -join ' ')).Trim()
    }
    if (-not $SkipChecks -and -not $ValidateOnly) {
        $env:NODE_ENV = 'test'
        Invoke-Checked 'npm.cmd' @('run', 'verify')
    }
    $env:NODE_ENV = 'production'
    $taskProfile = @{}
    foreach ($taskLine in (Get-Content -LiteralPath '.env.production.local')) {
        if ($taskLine -match '^\s*(EXPO_PUBLIC_[A-Z0-9_]+)\s*=(.*)$') {
            $taskProfile[$Matches[1]] = $Matches[2].Trim().Trim('"').Trim("'")
        }
    }
    if ($taskProfile['EXPO_PUBLIC_APP_MODE'] -ne 'api' -or $taskProfile['EXPO_PUBLIC_FIREBASE_USE_EMULATOR'] -ne 'false') { throw 'APK profile must use API mode and disable Firebase emulators.' }
    $taskApiOrigin = [Uri]$taskProfile['EXPO_PUBLIC_API_BASE_URL']
    if (-not $taskApiOrigin.IsAbsoluteUri -or $taskApiOrigin.Scheme -ne 'https' -or $taskApiOrigin.UserInfo -or $taskApiOrigin.Query -or $taskApiOrigin.Fragment -or $taskApiOrigin.AbsolutePath -ne '/') { throw 'Production API must be an HTTPS origin.' }
    $taskProject = $taskProfile['EXPO_PUBLIC_FIREBASE_PROJECT_ID']
    if (-not $taskProject -or $taskProfile['EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN'] -ne "$taskProject.firebaseapp.com") { throw 'Firebase project/domain mismatch.' }
    if ($taskProfile.ContainsKey('EXPO_PUBLIC_FIREBASE_API_KEY')) { throw 'Remove the static Firebase key from this profile. The app fetches its public configuration from Firebase Hosting.' }
    foreach ($taskName in @('EXPO_PUBLIC_APP_MODE', 'EXPO_PUBLIC_API_BASE_URL', 'EXPO_PUBLIC_DEFAULT_SELLER_ID', 'EXPO_PUBLIC_FIREBASE_PROJECT_ID', 'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN', 'EXPO_PUBLIC_FIREBASE_USE_EMULATOR')) {
        if (-not $taskProfile[$taskName]) { throw "Missing production setting: $taskName" }
        [Environment]::SetEnvironmentVariable($taskName, $taskProfile[$taskName], 'Process')
    }
    Remove-Item Env:EXPO_PUBLIC_FIREBASE_API_KEY -ErrorAction SilentlyContinue
    $env:EXPO_NO_TELEMETRY = '1'
    if ($ValidateOnly) { Write-Output 'Production profile and Android toolchain locations validated. No APK was built.'; return }
    if (-not (Test-Path -LiteralPath 'android\gradlew.bat')) { Invoke-Checked 'npx.cmd' @('expo', 'prebuild', '--platform', 'android', '--no-install') }
    $taskWrapperProperties = Join-Path $taskMobile 'android\gradle\wrapper\gradle-wrapper.properties'
    $taskWrapperText = (Get-Content -LiteralPath $taskWrapperProperties -Raw) -replace 'networkTimeout=\d+', 'networkTimeout=60000'
    [IO.File]::WriteAllText($taskWrapperProperties, $taskWrapperText, (New-Object Text.UTF8Encoding($false)))
    if (-not ((Get-Content -LiteralPath 'android\app\build.gradle' -Raw).Contains('signingConfig signingConfigs.internalRelease'))) { throw 'Internal signing configuration is missing. Run npx expo prebuild --platform android --no-install first.' }
    # Download/validate the wrapper before creating private signing material.
    Push-Location 'android'
    try { Invoke-Checked '.\gradlew.bat' (@('--version') + $taskProxyArguments) } finally { Pop-Location }
    New-Item -ItemType Directory -Force $taskSigning, $taskOutput | Out-Null
    $taskSecretFile = Join-Path $taskSigning 'signing.json'
    $taskStore = Join-Path $taskSigning 'selleros-internal.jks'
    if (-not (Test-Path -LiteralPath $taskSecretFile)) {
        if (Test-Path -LiteralPath $taskStore) { throw 'Existing keystore has no signing metadata. Restore signing.json; do not overwrite this key.' }
        $taskRandom = New-Object byte[] 36
        $taskGenerator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
        try { $taskGenerator.GetBytes($taskRandom) } finally { $taskGenerator.Dispose() }
        $taskPassword = [Convert]::ToBase64String($taskRandom)
        @{ password = $taskPassword; alias = 'selleros-internal' } | ConvertTo-Json | Set-Content -LiteralPath $taskSecretFile -Encoding utf8
    }
    $taskCredentials = Get-Content -LiteralPath $taskSecretFile -Raw | ConvertFrom-Json
    $env:SELLEROS_KEYSTORE_PASSWORD = $taskCredentials.password
    $env:SELLEROS_KEY_ALIAS = $taskCredentials.alias
    $env:SELLEROS_KEYSTORE_PATH = $taskStore
    if (-not (Test-Path -LiteralPath $taskStore)) {
        Invoke-Checked (Join-Path $env:JAVA_HOME 'bin\keytool.exe') @('-genkeypair', '-keystore', $taskStore, '-storepass:env', 'SELLEROS_KEYSTORE_PASSWORD', '-keypass:env', 'SELLEROS_KEYSTORE_PASSWORD', '-alias', $env:SELLEROS_KEY_ALIAS, '-keyalg', 'RSA', '-keysize', '3072', '-validity', '3650', '-dname', 'CN=SellerOS Internal, O=SellerOS, C=PK')
    }
    ('sdk.dir=' + $env:ANDROID_HOME.Replace('\', '/')) | Set-Content -LiteralPath 'android\local.properties' -Encoding ascii
    Push-Location 'android'
    # Expo defaults to 1024, beyond Windows Ninja's 260-character path limit.
    # CMake hashes long object names when the full path exceeds this budget.
    $taskGradleArguments = @(':app:assembleRelease', '--no-daemon', '--max-workers=2', '-PreactNativeArchitectures=arm64-v8a,armeabi-v7a', '-Pexpo.android.cmakeObjectPathMax=250') + $taskProxyArguments
    if ($Offline) { $taskGradleArguments += '--offline' }
    try { Invoke-Checked '.\gradlew.bat' $taskGradleArguments } finally { Pop-Location }
    $taskApk = Join-Path $taskMobile 'android\app\build\outputs\apk\release\app-release.apk'
    if (-not (Test-Path -LiteralPath $taskApk)) { throw 'Gradle returned without an APK artifact.' }
    $taskResult = Join-Path $taskOutput 'SellerOS-internal.apk'
    Copy-Item -LiteralPath $taskApk -Destination $taskResult -Force
    Get-FileHash -LiteralPath $taskResult -Algorithm SHA256 | Format-List Algorithm, Hash, Path
    Write-Output "APK created: $taskResult"
    Write-Output "Back up private signing material in $taskSigning. This is an internal build, not a Play Store release."
} finally {
    $env:JAVA_OPTS = $taskOriginalJavaOpts
    Remove-Item Env:SELLEROS_KEYSTORE_PASSWORD -ErrorAction SilentlyContinue
    Remove-Item Env:SELLEROS_KEY_ALIAS -ErrorAction SilentlyContinue
    Remove-Item Env:SELLEROS_KEYSTORE_PATH -ErrorAction SilentlyContinue
    Pop-Location
}
