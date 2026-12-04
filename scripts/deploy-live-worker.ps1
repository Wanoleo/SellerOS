<#!
Run from the existing Google Cloud SDK Shell using PowerShell.
Builds the API, creates/updates a scheduled tenant-scoped worker, and updates the API image.
It reuses existing Secret Manager bindings; it never reads or prints secret values.
#>
[CmdletBinding()]
param(
    [ValidatePattern('^[a-z][a-z0-9-]{4,61}[a-z0-9]$')]
    [string]$ProjectId = 'calcium-petal-480717-v4',
    [string]$Region = 'asia-south1',
    # Set only after the owner reviews the linked account and approves its charges.
    [ValidatePattern('^billingAccounts/[A-Fa-f0-9]{6}-[A-Fa-f0-9]{6}-[A-Fa-f0-9]{6}$')]
    [string]$ReviewedBillingAccount = 'billingAccounts/01DEF7-AC792F-BFF6AE',
    [ValidatePattern('^[A-Za-z0-9_-]{1,128}$')]
    [string]$SellerId = 'selleros-demo',
    [ValidatePattern('^$|^[A-Za-z0-9_-]{1,128}$')]
    [string]$ActorUid = '',
    [ValidatePattern('^$|^[a-f0-9-]{36}$')]
    [string]$BuildId = '',
    [switch]$DeployWeb
)
$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $taskRoot
$taskGcloudCommand = Get-Command gcloud.cmd -ErrorAction SilentlyContinue
$script:TaskGcloud = if ($taskGcloudCommand) { $taskGcloudCommand.Source } else {
    'C:\Program Files (x86)\Google\Cloud SDK\google-cloud-sdk\bin\gcloud.cmd'
}
if (-not (Test-Path -LiteralPath $script:TaskGcloud)) { throw 'Google Cloud CLI is missing.' }

function Invoke-TaskGcloud {
    param([string[]]$Arguments)
    $taskOutput = & $script:TaskGcloud @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Google Cloud command failed: $($Arguments[0]) $($Arguments[1]). Stop and review the CLI error." }
    return $taskOutput
}
function Get-TaskGcloudJson {
    param([string[]]$Arguments)
    $taskJson = @(Invoke-TaskGcloud -Arguments ($Arguments + @('--format=json', '--quiet'))) -join "`n"
    return ($taskJson | ConvertFrom-Json)
}
. (Join-Path $PSScriptRoot 'firestore-index-preflight.ps1')

Write-Host 'Checking billing and the existing API configuration...'
$taskBilling = Get-TaskGcloudJson @('billing', 'projects', 'describe', $ProjectId)
if (-not $taskBilling.billingEnabled) { throw 'Project billing is not enabled.' }
if ($taskBilling.billingAccountName -ne $ReviewedBillingAccount) {
    throw 'The linked billing account does not match -ReviewedBillingAccount. Inspect billing, obtain owner approval for charges, then pass that exact account. No build or deployment has started.'
}
$taskService = Get-TaskGcloudJson @('run', 'services', 'describe', 'selleros-api', "--region=$Region", "--project=$ProjectId")
$taskRuntimeAccount = $taskService.spec.template.spec.serviceAccountName
if (-not $taskRuntimeAccount -or -not $taskRuntimeAccount.EndsWith("@$ProjectId.iam.gserviceaccount.com")) {
    throw 'An explicit project-owned runtime service account is required.'
}
$taskContainer = $taskService.spec.template.spec.containers[0]
$taskOldImage = $taskContainer.image
$taskEnvironment = [ordered]@{}
$taskSecretBindings = @()
$taskAllowedValues = @('APP_ENV', 'FIREBASE_PROJECT_ID', 'EVIDENCE_BUCKET', 'ALLOWED_ORIGINS', 'LLM_MODE', 'SIGNED_URL_SERVICE_ACCOUNT')
foreach ($taskVariable in $taskContainer.env) {
    if ($taskVariable.name -in @('REFERENCE_HMAC_KEY_HEX', 'CUSTOMER_DATA_KEY')) {
        $taskRef = $taskVariable.valueFrom.secretKeyRef
        if (-not $taskRef.name -or -not $taskRef.key) { throw 'Runtime keys must already be Secret Manager references.' }
        $taskSecretBindings += "$($taskVariable.name)=$($taskRef.name):$($taskRef.key)"
    } elseif ($taskVariable.name -in $taskAllowedValues) {
        $taskEnvironment[$taskVariable.name] = [string]$taskVariable.value
    }
}
if ($taskSecretBindings.Count -ne 2) { throw 'Both existing encryption/reference secret bindings are required.' }
foreach ($taskRequired in @('APP_ENV', 'FIREBASE_PROJECT_ID', 'EVIDENCE_BUCKET', 'ALLOWED_ORIGINS', 'LLM_MODE')) {
    if (-not $taskEnvironment.Contains($taskRequired) -or -not $taskEnvironment[$taskRequired]) { throw "Missing existing setting: $taskRequired" }
}
if ($taskEnvironment['APP_ENV'] -ne 'production' -or $taskEnvironment['FIREBASE_PROJECT_ID'] -ne $ProjectId) {
    throw 'Existing deployment must be the selected production project.'
}

if (-not $ActorUid) {
    Write-Host "Looking up the existing owner membership for seller '$SellerId'..."
    $taskAccessToken = @(Invoke-TaskGcloud @('auth', 'print-access-token', '--quiet')) -join ''
    try {
        $taskMembersUrl = "https://firestore.googleapis.com/v1/projects/$ProjectId/databases/(default)/documents/sellers/$SellerId/members?pageSize=100"
        $taskMembers = Invoke-RestMethod -Uri $taskMembersUrl -Headers @{ Authorization = "Bearer $taskAccessToken" } -TimeoutSec 15
        $taskOwners = @($taskMembers.documents | Where-Object { $_.fields.role.stringValue -eq 'owner' })
        if ($taskMembers.nextPageToken -or $taskOwners.Count -ne 1) {
            throw 'Provide -ActorUid explicitly when owner membership is missing, ambiguous, or paginated.'
        }
        $ActorUid = ($taskOwners[0].name -split '/')[-1]
    } finally { $taskAccessToken = $null }
}
if ($ActorUid -notmatch '^[A-Za-z0-9_-]{1,128}$') { throw 'Invalid worker member UID.' }

Write-Host 'Checking required Firestore indexes are deployed and READY...'
$taskIndexManifest = Get-Content -LiteralPath (Join-Path $taskRoot 'api/firestore.indexes.json') -Raw | ConvertFrom-Json
$taskDeployedIndexes = @(Get-TaskGcloudJson @('firestore', 'indexes', 'composite', 'list', '--database=(default)', "--project=$ProjectId"))
Assert-TaskFirestoreIndexes -Manifest $taskIndexManifest -Deployed $taskDeployedIndexes -ProjectId $ProjectId

Write-Host 'Running the backend verification gate...'
& .\.venv\Scripts\python.exe scripts/project.py verify
if ($LASTEXITCODE -ne 0) { throw 'Backend verification failed. No build or deployment performed.' }

Write-Host 'Enabling the required model and scheduler APIs...'
Invoke-TaskGcloud @('services', 'enable', 'aiplatform.googleapis.com', 'cloudscheduler.googleapis.com', "--project=$ProjectId", '--quiet') | Out-Host
Invoke-TaskGcloud @('projects', 'add-iam-policy-binding', $ProjectId, "--member=serviceAccount:$taskRuntimeAccount", '--role=roles/aiplatform.user', '--condition=None', '--quiet', '--format=none') | Out-Host

if (-not $BuildId) {
    Write-Host 'Submitting the backend-only container build...'
    $BuildId = (@(Invoke-TaskGcloud @('builds', 'submit', '.', '--config=cloudbuild.yaml', "--region=$Region", "--project=$ProjectId", '--async', '--format=value(id)', '--quiet')) -join '').Trim()
}
if ($BuildId -notmatch '^[a-f0-9-]{36}$') { throw 'A valid Cloud Build ID was not returned.' }
Write-Host "Build ID: $BuildId (reuse with -BuildId if a later setup step needs retrying)."
$taskBuildDeadline = [DateTimeOffset]::UtcNow.AddMinutes(20)
do {
    $taskBuild = Get-TaskGcloudJson @('builds', 'describe', $BuildId, "--region=$Region", "--project=$ProjectId")
    if ($taskBuild.status -eq 'SUCCESS') { break }
    if ($taskBuild.status -notin @('QUEUED', 'WORKING', 'PENDING')) { throw "Build failed: $($taskBuild.status)" }
    if ([DateTimeOffset]::UtcNow -gt $taskBuildDeadline) { throw 'Build wait timed out; check Cloud Build before resubmitting.' }
    Start-Sleep -Seconds 3
} while ($true)
$taskBuiltImage = $taskBuild.results.images[0]
if ($taskBuiltImage.digest -notmatch '^sha256:[a-f0-9]{64}$') { throw 'Build did not produce a verified image digest.' }
$taskImage = ($taskBuiltImage.name -replace ':[^/:]+$', '') + '@' + $taskBuiltImage.digest
if (-not $taskImage.StartsWith("$Region-docker.pkg.dev/$ProjectId/selleros/api@")) { throw 'Unexpected build image repository.' }

$taskEnvironment['DEMO_ENABLED'] = 'false'
$taskEnvironment['PRIVACY_ERASURE_ENABLED'] = 'false'
$taskEnvironment['AI_ENABLED'] = 'true'
$taskEnvironment['CHAT_SIMULATOR_ENABLED'] = 'true'
$taskEnvironment['CHAT_SIMULATOR_SELLER_ID'] = $SellerId
$taskEnvironment['AI_MODEL'] = 'gemini-3.5-flash-lite'
$taskEnvironment['AI_LOCATION'] = 'global'
$taskEnvironment['AI_DAILY_CALLS'] = '30'
New-Item -ItemType Directory -Path .local -Force | Out-Null
$taskEnvFile = Join-Path $taskRoot '.local/worker-runtime-env.json'
# A JSON/YAML file preserves ALLOWED_ORIGINS quotes through Windows cmd/gcloud.
# It contains only non-secret settings; secret values are never fetched.
[System.IO.File]::WriteAllText($taskEnvFile, ($taskEnvironment | ConvertTo-Json), (New-Object System.Text.UTF8Encoding($false)))
$taskWorker = 'selleros-worker'
$taskReceipt = [ordered]@{ project = $ProjectId; seller = $SellerId; previousImage = $taskOldImage; image = $taskImage; buildId = $BuildId; worker = $taskWorker; scheduler = 'selleros-worker-tick'; atUtc = [DateTimeOffset]::UtcNow.ToString('o') }
$taskReceipt | ConvertTo-Json | Set-Content -LiteralPath .local/live-worker-deployment.json -Encoding UTF8
Write-Host 'Deploying the tenant-scoped worker (30 model attempts per seller per UTC day)...'
Invoke-TaskGcloud @(
    'run', 'jobs', 'deploy', $taskWorker, "--project=$ProjectId", "--region=$Region",
    "--image=$taskImage", "--service-account=$taskRuntimeAccount", '--command=python',
    "--args=-m,api.worker,--environment,production,--seller-id,$SellerId,--actor-uid,$ActorUid,--drain,--max-seconds,45",
    "--env-vars-file=$taskEnvFile", ('--set-secrets=' + ($taskSecretBindings -join ',')),
    '--tasks=1', '--parallelism=1', '--max-retries=0', '--task-timeout=90s', '--cpu=1', '--memory=512Mi', '--quiet'
) | Out-Host
Invoke-TaskGcloud @('run', 'jobs', 'execute', $taskWorker, "--project=$ProjectId", "--region=$Region", '--wait', '--quiet') | Out-Host

$taskSchedulerAccount = "selleros-worker-trigger@$ProjectId.iam.gserviceaccount.com"
$taskAccounts = @(Get-TaskGcloudJson @('iam', 'service-accounts', 'list', "--project=$ProjectId", "--filter=email=$taskSchedulerAccount"))
if ($taskAccounts.Count -eq 0) {
    Invoke-TaskGcloud @('iam', 'service-accounts', 'create', 'selleros-worker-trigger', '--display-name=SellerOS worker trigger', "--project=$ProjectId", '--quiet') | Out-Host
}
Invoke-TaskGcloud @('run', 'jobs', 'add-iam-policy-binding', $taskWorker, "--project=$ProjectId", "--region=$Region", "--member=serviceAccount:$taskSchedulerAccount", '--role=roles/run.invoker', '--quiet', '--format=none') | Out-Host
$taskScheduleName = 'selleros-worker-tick'
$taskSchedules = @(Get-TaskGcloudJson @('scheduler', 'jobs', 'list', "--project=$ProjectId", "--location=$Region", "--filter=name:$taskScheduleName"))
$taskScheduleAction = if ($taskSchedules.Count -gt 0) { 'update' } else { 'create' }
$taskScheduleHeaders = if ($taskScheduleAction -eq 'update') { '--update-headers=Content-Type=application/json' } else { '--headers=Content-Type=application/json' }
Invoke-TaskGcloud @(
    'scheduler', 'jobs', $taskScheduleAction, 'http', $taskScheduleName,
    "--project=$ProjectId", "--location=$Region", '--schedule=* * * * *', '--time-zone=Etc/UTC',
    "--uri=https://run.googleapis.com/v2/projects/$ProjectId/locations/$Region/jobs/${taskWorker}:run",
    '--http-method=POST', '--message-body={}', $taskScheduleHeaders,
    "--oauth-service-account-email=$taskSchedulerAccount", '--oauth-token-scope=https://www.googleapis.com/auth/cloud-platform',
    '--max-retry-attempts=0', '--attempt-deadline=30s', '--quiet'
) | Out-Host

Write-Host 'Updating the API to the reviewed image; provider calls run only in the worker...'
Invoke-TaskGcloud @('run', 'services', 'update', 'selleros-api', "--project=$ProjectId", "--region=$Region", "--image=$taskImage", "--update-env-vars=AI_ENABLED=false,CHAT_SIMULATOR_ENABLED=true,CHAT_SIMULATOR_SELLER_ID=$SellerId", '--quiet') | Out-Host
if ($DeployWeb) {
    & npm.cmd --prefix web run verify
    if ($LASTEXITCODE -ne 0) { throw 'Web verification failed; Hosting was not updated.' }
    & firebase.cmd deploy --only hosting --project $ProjectId --config firebase.json
    if ($LASTEXITCODE -ne 0) { throw 'Hosting deploy failed; check Firebase CLI output.' }
}
# Use the project-number endpoint printed by Cloud Run, rather than the hashed
# status.url captured before deployment (which may fail local DNS resolution).
$taskProject = Get-TaskGcloudJson @('projects', 'describe', $ProjectId)
if ([string]$taskProject.projectNumber -notmatch '^[0-9]+$') { throw 'Could not resolve the project number for the API health URL.' }
$taskHealthUrl = "https://selleros-api-$($taskProject.projectNumber).$Region.run.app/health"
try {
    $taskHealth = Invoke-RestMethod -Uri $taskHealthUrl -TimeoutSec 20
} catch {
    throw "Cloud deployment completed, but health verification failed at $taskHealthUrl. Check this endpoint directly before redeploying. Scheduler is already enabled. $($_.Exception.Message)"
}
if ($taskHealth.status -ne 'ok') { throw 'API health check failed; review rollback information in .local/live-worker-deployment.json.' }
Write-Host 'Deployment and health check completed. Live extraction accuracy still needs a synthetic receipt smoke test.'
Write-Host "Pause the recurring worker when testing finishes: gcloud scheduler jobs pause $taskScheduleName --location=$Region --project=$ProjectId"
