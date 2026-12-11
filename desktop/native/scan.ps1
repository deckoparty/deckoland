# Read-only Windows UI Automation. This process only exists during an opted-in walk.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$ae = [Windows.Automation.AutomationElement]
$scope = [Windows.Automation.TreeScope]
$any = [Windows.Automation.Condition]::TrueCondition
$desktop = $ae::RootElement
$deckoPid = [int]$env:DECKOLAND_DESKTOP_PID
$shell = New-Object -ComObject Shell.Application
$folder = $shell.NameSpace(0)
function Box($r) {
  if (-not $r.IsEmpty -and $r.Width -ge 1 -and $r.Height -ge 1) {
    @{ x = [int]$r.X; y = [int]$r.Y; w = [int]$r.Width; h = [int]$r.Height }
  }
}
while ($true) {
  $icons = @(); $windows = @(); $taskbar = $null
  try {
    $paths = @{}
    foreach ($item in ($folder.Items() | Select-Object -First 512)) {
      try {
        if ($paths.ContainsKey($item.Name)) { $paths[$item.Name] = $null; continue }
        $paths[$item.Name] = $null
        if ($item.IsLink) {
          $link = $item.GetLink
          if (-not $link.Arguments) { $paths[$item.Name] = [string]$link.Path }
        } elseif (-not $item.IsFolder) { $paths[$item.Name] = [string]$item.Path }
      } catch {}
    }
    foreach ($node in ($desktop.FindAll($scope::Children, $any) | Select-Object -First 160)) {
      try {
        $c = $node.Current
        if ($c.IsOffscreen -or $c.ProcessId -eq $deckoPid) { continue }
        if ($c.ClassName -eq 'Shell_TrayWnd') { $taskbar = Box $c.BoundingRectangle; continue }
        if ($c.ClassName -eq 'Shell_SecondaryTrayWnd') { continue }
        if ($c.ClassName -in @('Progman','WorkerW')) {
          $list = $node.FindFirst($scope::Descendants,
            [Windows.Automation.PropertyCondition]::new($ae::ClassNameProperty, 'SysListView32'))
          if ($null -eq $list) { continue }
          foreach ($icon in ($list.FindAll($scope::Children, $any) | Select-Object -First 160)) {
            try {
              $i = $icon.Current
              if ($i.IsOffscreen -or -not $i.Name) { continue }
              $box = Box $i.BoundingRectangle
              if ($null -eq $box) { continue }
              $box.name = $i.Name.Substring(0, [Math]::Min(160, $i.Name.Length))
              $box.exe = $paths[$i.Name]
              $icons += $box
            } catch {}
          }
          continue
        }
        if ($c.ControlType -ne [Windows.Automation.ControlType]::Window -or -not $c.Name) { continue }
        $box = Box $c.BoundingRectangle
        if ($null -eq $box -or $box.w -lt 80 -or $box.h -lt 40) { continue }
        $box.title = $c.Name.Substring(0, [Math]::Min(160, $c.Name.Length))
        $box.id = [string]$c.NativeWindowHandle
        $windows += $box
      } catch {}
    }
  } catch {}
  $sample = @{ icons = @($icons | Select-Object -First 160); windows = $windows; taskbar = $taskbar }
  [Console]::Out.WriteLine(($sample | ConvertTo-Json -Compress -Depth 5))
  [Console]::Out.Flush()
  Start-Sleep -Seconds 3
}
