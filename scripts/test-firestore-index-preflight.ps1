$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'firestore-index-preflight.ps1')
$taskManifest = Get-Content -LiteralPath (Join-Path $PSScriptRoot '../api/firestore.indexes.json') -Raw | ConvertFrom-Json
$taskReady = @($taskManifest.indexes | ForEach-Object {
    [pscustomobject]@{
        name = "projects/test/databases/(default)/collectionGroups/$($_.collectionGroup)/indexes/example"
        queryScope = $_.queryScope
        fields = @($_.fields) + @([pscustomobject]@{fieldPath = '__name__'; order = 'ASCENDING'})
        state = 'READY'
    }
})
Assert-TaskFirestoreIndexes -Manifest $taskManifest -Deployed $taskReady -ProjectId 'test-project'
function Expect-TaskIndexFailure {
    param([object[]]$Indexes, [string]$Expected)
    $taskCaught = $false
    try { Assert-TaskFirestoreIndexes -Manifest $taskManifest -Deployed $Indexes -ProjectId 'test-project' }
    catch {
        $taskCaught = $true
        if ($_.Exception.Message -notlike "*$Expected*") { throw }
    }
    if (-not $taskCaught) { throw "Expected failure: $Expected" }
}
Expect-TaskIndexFailure -Indexes @() -Expected 'MISSING'
$taskReady[0].state = 'CREATING'
Expect-TaskIndexFailure -Indexes $taskReady -Expected 'CREATING'
$taskReady[0].state = 'READY'
$taskReady[0].queryScope = 'COLLECTION_GROUP'
Expect-TaskIndexFailure -Indexes $taskReady -Expected 'MISSING'
$taskReady[0].queryScope = 'COLLECTION'
$taskReady[0].fields[0] = [pscustomobject]@{fieldPath = 'wrong_field'; order = 'ASCENDING'}
Expect-TaskIndexFailure -Indexes $taskReady -Expected 'MISSING'
Write-Host 'Firestore index preflight: 5 cases passed (offline).'
