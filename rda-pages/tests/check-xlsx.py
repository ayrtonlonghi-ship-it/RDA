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

for key, subtotal, total, turn, truck in [('2CIA','D','E','F','H'),('BTL','G','W','J','N')]:
    path = base/f'visibilidade-{key}.xlsx'
    _, report = read_sheet(path,1)
    assert report[subtotal+'9'].findtext('{*}f') == f'SUM(DEJEM!{turn}33,DELEGADA!{turn}33)'
    assert int(report[subtotal+'9'].findtext('{*}v')) == 7
    assert int(report[total+'9'].findtext('{*}v')) == 9
    for tab, expected in [(13,3),(14,4)]:
        _, shifts = read_sheet(path,tab)
        assert int(shifts[turn+'33'].findtext('{*}v')) == expected
    _, operation = read_sheet(path,6)
    for row, expected in [(15,5),(16,6),(17,7)]:
        assert int(operation[truck+str(row)].findtext('{*}v')) == expected
        assert report[subtotal+str(row+42)].findtext('{*}f') == f"'CAMINHÃO'!{truck}{row}"
        assert int(report[total+str(row+42)].findtext('{*}v')) == expected
_, totals = read_sheet(base/'visibilidade-MENSAL.xlsx',33)
assert [int(totals['D'+str(r)].findtext('{*}v')) for r in (9,57,58,59)] == [9,5,6,7]

_, report = read_sheet(base/'caminhoes.xlsx',1)
_, trucks = read_sheet(base/'caminhoes.xlsx',6)
for index, (source, dest) in enumerate(zip(['H','N','T','Z','AF','AL'],'DGJMPS')):
    for line, row, first in [(10,51,1),(15,57,11),(16,58,21),(17,59,31),(18,62,41),(24,40,51),(33,32,61)]:
        cell = report[dest+str(row)]
        assert f"'CAMINHÃO'!{source}{line}" in cell.findtext('{*}f')
        assert int(cell.findtext('{*}v')) == int(trucks[source+str(line)].findtext('{*}v')) == first+index
        assert int(report['W'+str(row)].findtext('{*}v')) == sum(range(first,first+6))

_, cia = read_sheet(base/'pontos-2CIA.xlsx',1)
_, btl = read_sheet(base/'pontos-BTL.xlsx',1)
assert [int(cia[c+'9'].findtext('{*}v')) for c in 'CDE'] == [15,15,30]
assert [int(btl[c+'9'].findtext('{*}v')) for c in 'UVW'] == [80,53,133]
for tab in (19,33):
    _, monthly_cells = read_sheet(base/'pontos-MENSAL.xlsx',tab)
    assert [int(monthly_cells[c+'9'].findtext('{*}v')) for c in 'CDEFGHI'] == [35,30,22,26,15,5,133]
    assert int(monthly_cells['E59'].findtext('{*}v')) == 33

# A single shift with an OS must contribute once to each consolidated result.
for model, tab, col in [('2CIA',1,'E'),('BTL',1,'H'),('BTL',1,'W'),('MENSAL',32,'D'),('MENSAL',33,'I')]:
    _, result = read_sheet(base/f'os-{model}.xlsx',tab)
    assert [int(result[col+row].findtext('{*}v')) for row in ('61','46','55')] == [35,18,8]
_, regular = read_sheet(base/'os-2CIA.xlsx',1)
assert [int(regular[c+'61'].findtext('{*}v')) for c in 'CD'] == [20,15]
assert "'OS - Ordens de Serviço'!I6" in regular['D61'].findtext('{*}f')
_, os_cells = read_sheet(base/'os-2CIA.xlsx',12)
assert os_cells['C3'].findtext('.//{*}t') == '680/03/25'
assert int(os_cells['I6'].findtext('{*}v')) == 15
