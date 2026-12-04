# Pure comparison helper; no credentials, network requests, or cloud mutations.
function Assert-TaskFirestoreIndexes {
    param(
        [Parameter(Mandatory)]$Manifest,
        [AllowEmptyCollection()][object[]]$Deployed = @(),
        [Parameter(Mandatory)][string]$ProjectId
    )
    $taskProblems = @()
    foreach ($taskRequiredIndex in $Manifest.indexes) {
        $taskExpectedFields = @($taskRequiredIndex.fields | ForEach-Object {
            "$($_.fieldPath):$($_.order):$($_.arrayConfig)"
        }) -join '|'
        $taskMatches = @($Deployed | Where-Object {
            # Firestore appends __name__ automatically to composite indexes.
            $taskActualFields = @($_.fields | Where-Object { $_.fieldPath -ne '__name__' } | ForEach-Object {
                "$($_.fieldPath):$($_.order):$($_.arrayConfig)"
            }) -join '|'
            $taskGroup = ($_.name -split '/collectionGroups/')[1] -split '/'
            $taskGroup[0] -eq $taskRequiredIndex.collectionGroup -and
                $_.queryScope -eq $taskRequiredIndex.queryScope -and
                $taskActualFields -eq $taskExpectedFields
        })
        if (-not @($taskMatches | Where-Object { $_.state -eq 'READY' }).Count) {
            $taskState = if ($taskMatches.Count) { ($taskMatches.state -join ',') } else { 'MISSING' }
            $taskProblems += "$($taskRequiredIndex.collectionGroup) [$taskExpectedFields]: $taskState"
        }
    }
    if ($taskProblems.Count) {
        throw ("Required Firestore indexes are not ready:`n" + ($taskProblems -join "`n") +
            "`nFrom the project folder run: firebase deploy --only firestore:indexes --config api/firebase.json --project $ProjectId" +
            "`nKeep unrelated existing indexes if prompted. Wait until index builds finish, then rerun with the same -BuildId.")
    }
}
