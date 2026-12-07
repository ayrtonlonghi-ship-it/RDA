import csv
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile

def write_csv(file,rows):
    with file.open('w',encoding='utf8',newline='') as stream:
        writer = csv.DictWriter(stream,fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)

with tempfile.TemporaryDirectory() as directory:
    root = Path(directory)
    officers = root/'policiais.csv'
    launches = root/'lancamentos.csv'
    write_csv(officers,[dict(re='900994-0',name='CADASTRO FICTÍCIO',company='2ª Cia',team='ADM',
        email='exemplo@policiamilitar.sp.gov.br',password='COLUNA IGNORADA')])
    row = dict(id='HIST-001',date='18/02/2026',re='900994-0',responsavelNome='CADASTRO FICTÍCIO',
        company='2ª Cia',team='ADM',operation='RDA',shift='Matutino',createdAt='2026-02-18T08:00:00-03:00',
        values='{"r51":3}')
    write_csv(launches,[row])
    command = [sys.executable,'scripts/preparar-migracao.py','--policiais',str(officers),'--lancamentos',str(launches),'--saida']
    subprocess.run(command+[str(root/'ok')],check=True)
    sql = (root/'ok/importar.sql').read_text(encoding='utf8')
    assert 'COLUNA IGNORADA' not in sql
    d1 = sqlite3.connect(':memory:')
    d1.execute('PRAGMA foreign_keys=ON')
    for path in sorted(Path('migrations').glob('*.sql')):
        d1.executescript(path.read_text(encoding='utf8'))
    d1.executescript(sql)
    assert not d1.execute('PRAGMA foreign_key_check').fetchall()
    assert d1.execute("SELECT json_extract(data,'$.legacyId') FROM launches").fetchone()[0] == 'HIST-001'
    assert d1.execute("SELECT sum(json_extract(data,'$.values.r51')) FROM launches WHERE deleted=0").fetchone()[0] == 3
    assert d1.execute('SELECT password_hash FROM officers').fetchone()[0] == '!'
    write_csv(launches,[row,row,{**row,'id':'HIST-002','date':'30/02/2026'}])
    result = subprocess.run(command+[str(root/'erro')],check=False)
    report = json.loads((root/'erro/relatorio.json').read_text(encoding='utf8'))
    assert result.returncode == 2 and len(report['rejeitados']) == 2 and not (root/'erro/importar.sql').exists()
print('CSV → SQL: importação fictícia, rejeição de duplicidade/data inválida e descarte de senha confirmados.')
