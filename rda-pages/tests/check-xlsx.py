from pathlib import Path
from zipfile import ZipFile
import xml.etree.ElementTree as ET

base = Path('test-results')

def check(path,sheets, detail):
    with ZipFile(path) as book:
        assert book.testzip() is None
        workbook = ET.fromstring(book.read('xl/workbook.xml'))
        assert len(workbook.find('{*}sheets')) == sheets
        tabs = list(workbook.find('{*}sheets'))
        assert tabs[-1].attrib['name'] == 'Lançamentos'
        assert len({tab.get('sheetId') for tab in tabs}) == len(tabs)
        for name in book.namelist():
            if name.endswith(('.xml','.rels')):
                ET.fromstring(book.read(name))
        root = ET.fromstring(book.read(f'xl/worksheets/sheet{detail}.xml'))
        assert root.find('{*}autoFilter') is not None

def read_sheet(path, idx):
    with ZipFile(path) as book:
        root = ET.fromstring(book.read(f'xl/worksheets/sheet{idx}.xml'))
    return root, {cell.attrib['r']:cell for cell in root.iterfind('.//{*}c')}

daily = base/'diaria.xlsx'
monthly = base/'mensal.xlsx'
check(daily,16,25)
check(monthly,34,43)
for kind in ('btl','em','1cia','3cia','4cia','ctt'):
    check(base/f'diaria-{kind}.xlsx',16,25)
daily_sheet,cells = read_sheet(daily,1)
assert cells['E51'].findtext('{*}f') == 'SUM(C51:D51)'
assert float(cells['E51'].findtext('{*}v')) == 11
assert float(cells['D51'].findtext('{*}v')) == 5
assert cells['B1'].findtext('.//{*}t') == 'DATA: 18/02/2026'
expected_bo = 'L12 · T-FICTÍCIA · 00013 · DP FICTÍCIO · BO FICTÍCIO'
for row in (132, 133):
    assert cells[f'B{row}'].findtext('.//{*}t') == expected_bo
    for col in 'CDE':
        assert cells.get(f'{col}{row}') is None or cells[f'{col}{row}'].findtext('.//{*}t') is None
with ZipFile(daily) as book:
    styles = ET.fromstring(book.read('xl/styles.xml')).find('{*}cellXfs')
    assert len(styles) == int(styles.get('count'))
    assert styles[int(cells['B132'].get('s'))].find('{*}alignment').get('wrapText') == '1'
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
assert float(cells['H51'].findtext('{*}v')) == 16
_,cells = read_sheet(monthly,19)
assert float(cells['D51'].findtext('{*}v')) == 11
assert cells['B132'].findtext('.//{*}t') == expected_bo
assert cells['B183'].findtext('.//{*}t') == expected_bo
assert float(cells['H51'].findtext('{*}v')) == 16
_, cells = read_sheet(base/'diaria-btl.xlsx',1)
assert [int(cells[col+'51'].findtext('{*}v')) for col in ('H','R','S','T','W')] == [11,7,9,16,27]
_, cells = read_sheet(base/'diaria-btl.xlsx',3)
assert [int(cells[col+'10'].findtext('{*}v')) for col in ('N','AG','AL','AM')] == [5,9,9,14]
_, cells = read_sheet(base/'diaria-em.xlsx',1)
assert [int(cells[col+'51'].findtext('{*}v')) for col in ('H','T','W')] == [0,16,16]
overflow = base/'diaria-bo-volume.xlsx'
with ZipFile(overflow) as book:
    assert book.testzip() is None
    names = [sheet.get('name') for sheet in ET.fromstring(book.read('xl/workbook.xml')).find('{*}sheets')]
    assert names[-2:] == ['BO e BOPM','Lançamentos']
_,full_bo = read_sheet(overflow,26)
assert full_bo['C601'].findtext('.//{*}t') == 'L12 · OCORRÊNCIA-599'
check(base/'amostra-3200.xlsx',34,43)
print('XLSX: CRC, XML, estrutura, células mescladas, BO, MECS e fórmulas e valores do resumo conferidos.')
