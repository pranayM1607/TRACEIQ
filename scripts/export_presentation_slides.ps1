$pptxPath = "C:\Users\prana\Desktop\final year project\TRACEIQ\reports\first-review\TraceIQ_First_Review_Presentation.pptx"
$outputDir = "C:\Users\prana\Desktop\final year project\TRACEIQ\reports\first-review\slides_preview"

if (!(Test-Path $outputDir)) {
    New-Item -ItemType Directory -Path $outputDir -Force | Out-Null
}

$pptApp = $null
$presentation = $null

try {
    $pptApp = New-Object -ComObject PowerPoint.Application
    # Open presentation in read-write mode (ReadOnly = msoFalse)
    # Open(FileName, ReadOnly, Untitled, WithWindow)
    $presentation = $pptApp.Presentations.Open($pptxPath, [Microsoft.Office.Core.MsoTriState]::msoFalse, [Microsoft.Office.Core.MsoTriState]::msoFalse, [Microsoft.Office.Core.MsoTriState]::msoFalse)
    
    $slideCount = $presentation.Slides.Count
    Write-Host "Presentation opened. Slide count: $slideCount"

    for ($i = 1; $i -le $slideCount; $i++) {
        $slide = $presentation.Slides.Item($i)
        
        # Apply smooth slide transition (Fade - 1025 / ppEffectFade)
        # Duration: 0.5s, AdvanceOnClick = True
        $slide.SlideShowTransition.EntryEffect = 1025
        $slide.SlideShowTransition.Duration = 0.5
        $slide.SlideShowTransition.AdvanceOnClick = [Microsoft.Office.Core.MsoTriState]::msoTrue
        
        $outImg = Join-Path $outputDir ("slide_{0:D2}.png" -f $i)
        # Export slide with 1920x1080 resolution
        $slide.Export($outImg, "PNG", 1920, 1080)
        Write-Host "Exported slide $i to $outImg"
    }
    
    # Save presentation with transitions applied
    $presentation.Save()
    Write-Host "ALL SLIDES CONFIGURED WITH FADE TRANSITIONS & EXPORTED SUCCESSFULLY"
} catch {
    Write-Host "ERROR: $($_.Exception.Message)"
} finally {
    if ($presentation -ne $null) {
        $presentation.Close()
        [System.Runtime.InteropServices.Marshal]::ReleaseComObject($presentation) | Out-Null
    }
    if ($pptApp -ne $null) {
        $pptApp.Quit()
        [System.Runtime.InteropServices.Marshal]::ReleaseComObject($pptApp) | Out-Null
    }
    [System.GC]::Collect()
    [System.GC]::WaitForPendingFinalizers()
}
