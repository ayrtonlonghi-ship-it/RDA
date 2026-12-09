param([string[]]$Files = @('test-results/diaria.xlsx','test-results/mensal.xlsx'))
$ErrorActionPreference = 'Stop'
$excel = New-Object -ComObject Excel.Application
try {
  $excel.Visible = $false
  $excel.DisplayAlerts = $false
  $excel.EnableEvents = $false
  $excel.AutomationSecurity = 3
  foreach ($path in $Files) {
    $absolute = (Resolve-Path -LiteralPath $path).Path
    $book = $excel.Workbooks.Open($absolute, 0, $true)
    try {
      $count = $book.Worksheets.Count
      $range = switch -Wildcard ([IO.Path]::GetFileName($path)) {
        '*-btl.xlsx' { 'W51'; break }
        '*-em.xlsx' { 'T51'; break }
        'diaria.xlsx' { 'E51'; break }
        'mensal.xlsx' { 'D51'; break }
      }
      $expected = switch ($range) { 'W51' {27} 'T51' {16} default {11} }
      $sheet = if ($count -eq 34) { 'Total' } else { 'RDA' }
      if ($range -and ($book.Worksheets.Item($sheet).Range($range).Value2 -ne $expected)) {
        throw "Indicador divergente após abrir $path."
      }
      Write-Output "Excel abriu $path com $count abas."
    } finally { $book.Close($false) }
  }
} finally {
  $excel.Quit()
  [void][Runtime.InteropServices.Marshal]::ReleaseComObject($excel)
}
