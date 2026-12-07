from pathlib import Path
from zipfile import ZipFile
import xml.etree.ElementTree as ET

base = Path('test-results')

def check(path,sheets):
    with ZipFile(path) as book:
        assert book.testzip() is None
        workbook = ET.fromstring(book.read('xl/workbook.xml'))
        assert len(workbook.find('{*}sheets')) == sheets
        assert list(workbook.find('{*}sheets'))[-1].attrib['name'] == 'Lançamentos'
        for name in book.namelist():
            if name.endswith(('.xml','.rels')):
                ET.fromstring(book.read(name))
        root = ET.fromstring(book.read(f'xl/worksheets/sheet{sheets}.xml'))
        assert root.find('{*}autoFilter') is not None

def read_sheet(path, idx):
    with ZipFile(path) as book:
        root = ET.fromstring(book.read(f'xl/worksheets/sheet{idx}.xml'))
    return root, {cell.attrib['r']:cell for cell in root.iterfind('.//{*}c')}

daily = base/'diaria.xlsx'
monthly = base/'mensal.xlsx'
check(daily,25)
check(monthly,43)
daily_sheet,cells = read_sheet(daily,1)
assert cells['E51'].findtext('{*}f') == 'SUM(C51:D51)'
assert float(cells['E51'].findtext('{*}v')) == 11
assert float(cells['D51'].findtext('{*}v')) == 5
assert cells['B1'].findtext('.//{*}t') == 'DATA: 18/02/2026'
assert any(c.findtext('.//{*}t') == 'BO FICTÍCIO' for c in cells.values())
rda_template = Path('templates/RDA_MODELO_2CIA.xlsx')
source,_ = read_sheet(rda_template,1)
assert [m.attrib for m in source.findall('.//{*}mergeCell')] == [m.attrib for m in daily_sheet.findall('.//{*}mergeCell')]
_,mecs = read_sheet(daily,3)
assert mecs['C3'].findtext('.//{*}t') == 'Local fictício'
assert float(mecs['C10'].findtext('{*}v')) == 5
assert float(mecs['H10'].findtext('{*}v')) == 5
_,cells = read_sheet(monthly,33)
assert cells['D51'].findtext('{*}f') == "SUM('01:31'!D51)"
assert float(cells['D51'].findtext('{*}v')) == 11
_,cells = read_sheet(monthly,19)
assert float(cells['D51'].findtext('{*}v')) == 11
for file,sheets in [('preview-diaria.xlsx',25),('preview-mensal.xlsx',43),('amostra-3200.xlsx',43)]:
    path = base/file
    if path.exists():
        check(path,sheets)
print('XLSX: CRC, XML, estrutura, células mescladas, BO, MECS e fórmulas e valores do resumo conferidos.')
