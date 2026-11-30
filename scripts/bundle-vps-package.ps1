$sourceDir = "c:\Users\mutya\Documents\apps\commander"
$zipPath = "c:\Users\mutya\Documents\apps\commander\commander-vps.zip"

if (Test-Path $zipPath) {
    Remove-Item $zipPath -Force
}

$filesToInclude = @(
    "package.json",
    ".env.example",
    "server.js",
    "db.js",
    "public",
    "nginx",
    "scripts"
)

# Create a temp folder for clean staging
$tempDir = Join-Path $env:TEMP "commander_staging_$(Get-Random)"
New-Item -ItemType Directory -Path $tempDir | Out-Null

try {
    foreach ($item in $filesToInclude) {
        $src = Join-Path $sourceDir $item
        if (Test-Path $src) {
            Copy-Item -Path $src -Destination $tempDir -Recurse -Force
        }
    }
    
    # Ensure data directory exists
    New-Item -ItemType Directory -Path (Join-Path $tempDir "data") -Force | Out-Null

    Compress-Archive -Path "$tempDir\*" -DestinationPath $zipPath -Force
    Write-Host "Created clean VPS deploy zip: $zipPath"
} finally {
    if (Test-Path $tempDir) {
        Remove-Item $tempDir -Recurse -Force
    }
}
