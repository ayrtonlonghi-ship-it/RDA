from pathlib import Path
from zipfile import ZipFile
import csv
import xml.etree.ElementTree as ET

base = Path('test-results')
with ZipFile(base / 'escala-15000.xlsx') as book:
    assert book.testzip() is None
    workbook = ET.fromstring(book.read('xl/workbook.xml'))
    assert len(workbook.find('{*}sheets')) == 43
    assert list(workbook.find('{*}sheets'))[-1].get('name') == 'Lançamentos'

    def value(sheet, cell):
        root = ET.fromstring(book.read(f'xl/worksheets/sheet{sheet}.xml'))
        return int(root.findtext(f'.//{{*}}c[@r="{cell}"]/{{*}}v'))

    assert value(33, 'I51') == 30000
    assert value(33, 'I52') == 15000
    assert value(33, 'I55') == 45000
    assert all(value(day + 1, 'I55') == 1500 for day in range(1, 31))
    with book.open('xl/worksheets/sheet43.xml') as sheet:
        count = 0
        for _, node in ET.iterparse(sheet, events=('end',)):
            if node.tag.endswith('}row'):
                count += 1
            node.clear()
    assert count == 15001

with (base / 'escala-15000.csv').open(encoding='utf-8-sig', newline='') as source:
    assert sum(1 for _ in csv.reader(source, delimiter=';')) == 15001

print('XLSX e CSV de escala validados. 43 abas, 15.000 lançamentos e 45.000 autuações.')
