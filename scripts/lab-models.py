"""Remove metadados de autoria e exemplos operacionais das cópias de laboratório."""
from pathlib import Path
import re
from zipfile import ZipFile

root = Path(__file__).resolve().parent.parent
output = root / 'private' / 'modelos-laboratorio'
output.mkdir(parents=True, exist_ok=True)
for file in sorted((root / 'templates').glob('*.xlsx')):
    with ZipFile(file) as original, ZipFile(output / file.name, 'w') as cleaned:
        strings = original.read('xl/sharedStrings.xml').decode()
        removed = set()
        if 'MENSAL' not in file.name:
            for number in range(2, 16):
                sheet = original.read(f'xl/worksheets/sheet{number}.xml').decode()
                removed.update(map(int, re.findall(r'<c r="[C-H][345]"[^>]* t="s"[^>]*><v>(\d+)</v></c>',sheet)))
        counter = iter(range(10000))
        def adjust(entry):
            idx = next(counter)
            if idx not in removed:
                return entry.group()
            text = ''.join(re.findall(r'<t(?: [^>]*)?>(.*?)</t>',entry.group(),flags=re.S)).strip()
            if text.upper() in {'ENDEREÇO','BATALHÃO E CPA','HORÁRIO','ÁREA DA CIA'} or text.startswith('Total'):
                return entry.group()
            return '<si><t></t></si>'
        strings = re.sub(r'<si>.*?</si>',adjust,strings,flags=re.S)
        for info in original.infolist():
            data = original.read(info)
            if info.filename == 'xl/sharedStrings.xml':
                data = strings.encode()
            if info.filename == 'docProps/core.xml':
                data = re.sub(rb'<(?:dc:creator|cp:lastModifiedBy)>.*?</(?:dc:creator|cp:lastModifiedBy)>',b'',data,flags=re.S)
            cleaned.writestr(info,data)
print('Cópias de laboratório geradas em private/modelos-laboratorio.')
