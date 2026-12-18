param([string]$Deck, [string]$OutDir)
# Export every slide of $Deck to PNG (1600 px wide) through PowerPoint, without showing the window.
$Deck = (Resolve-Path $Deck).Path
New-Item -ItemType Directory -Force $OutDir | Out-Null
$OutDir = (Resolve-Path $OutDir).Path
Get-ChildItem $OutDir -Filter 'slide-*.png' | Remove-Item -Force
$app = New-Object -ComObject PowerPoint.Application
try {
    $pres = $app.Presentations.Open($Deck, $true, $false, $false)  # read-only, no window
    $i = 0
    foreach ($s in $pres.Slides) {
        $i++
        $s.Export((Join-Path $OutDir ("slide-{0:D2}.png" -f $i)), 'PNG', 1600, 900)
    }
    $pres.Close()
    "exported $i slides"
} finally {
    $app.Quit()
    [System.Runtime.InteropServices.Marshal]::ReleaseComObject($app) | Out-Null
}
