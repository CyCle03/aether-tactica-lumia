# LumiA. Worlds 제출용 ZIP 패키징 스크립트
# index.html이 최상위 루트에 위치하도록 dist/aether-tactica-lumia.zip을 생성합니다.

$root = Split-Path $PSScriptRoot -Parent
$distDir = Join-Path $root 'dist'
$zipPath = Join-Path $distDir 'aether-tactica-lumia.zip'

if (!(Test-Path $distDir)) { New-Item -ItemType Directory -Path $distDir -Force | Out-Null }
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }

Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($zipPath, 'Create')

$includePaths = @('index.html', 'css', 'js', 'assets')
foreach ($item in $includePaths) {
    $full = Join-Path $root $item
    if (Test-Path $full -PathType Leaf) {
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $full, $item) | Out-Null
    } elseif (Test-Path $full -PathType Container) {
        Get-ChildItem $full -File -Recurse | ForEach-Object {
            $rel = $_.FullName.Substring($root.Length + 1) -replace '\\', '/'
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $rel) | Out-Null
        }
    }
}

$zip.Dispose()
Write-Host "Built LumiA. Worlds submission package: $zipPath"
