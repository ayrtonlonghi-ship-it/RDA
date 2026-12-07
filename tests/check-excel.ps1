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
      $value = if ($count -eq 25) { $book.Worksheets.Item(1).Range('E51').Value2 } else { $book.Worksheets.Item(33).Range('D51').Value2 }
      if ($value -ne 11) { throw "Indicador divergente após abrir $path." }
      Write-Output "Excel abriu $path com $count abas e total de 11 autuações."
    } finally { $book.Close($false) }
  }
} finally {
  $excel.Quit()
  [void][Runtime.InteropServices.Marshal]::ReleaseComObject($excel)
}
