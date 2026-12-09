"""Valida CSVs normalizados e prepara uma importação offline sem abrir conexão."""
import argparse
import csv
from datetime import date, datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import re
import sys
import unicodedata
from uuid import UUID, uuid5

COMPANIES = {'1ª Cia', '2ª Cia', '3ª Cia', '4ª Cia', 'PTT', 'EM'}
SHIFTS = {'Matutino', 'Vespertino', 'Noturno'}
NAMESPACE = UUID('556c9748-4170-4742-b01b-804e59171052')
SCHEMA = (Path(__file__).resolve().parent.parent / 'web' / 'schema.js').read_text(encoding='utf8')
METRICS = set(re.findall(r'^\s*((?:r\d+\w*|op_\w+)):\s*\{\s*id:', SCHEMA, re.M))
OPERATIONS = set(re.findall(r'^\s*"([^"]+)":\s*\{\s*name:',SCHEMA,re.M))
LAUNCH_FIELDS = ('startTime','endTime','location','area','osNumber','notes','idEscala','atividade','pelotao','nome','origem','protocolo')

def read_rows(file, delimiter, required):
    with file.open(encoding='utf-8-sig', newline='') as inp:
        rows = csv.DictReader(inp, delimiter=delimiter)
        if not rows.fieldnames or not set(required).issubset(rows.fieldnames):
            raise ValueError(f'CSV sem as colunas obrigatórias: {", ".join(required)}')
        if len(set(rows.fieldnames)) != len(rows.fieldnames):
            raise ValueError('O cabeçalho contém colunas duplicadas.')
        for row in rows:
            yield rows.line_num, row

def text(row, key, required=True):
    value = (row.get(key) or '').strip()
    if required and not value:
        raise ValueError('campo obrigatório: '+key)
    return value

def normalize_re(value):
    value = value.strip().upper()
    result = re.fullmatch(r'(\d{6})-?([0-9A-Z])',value)
    if not result:
        raise ValueError('RE sem formato válido')
    return '-'.join(result.groups())

def text_search(value):
    return ''.join(ch for ch in unicodedata.normalize('NFD',value).lower() if not unicodedata.combining(ch))

def validate_date(value):
    if '/' in value:
        return datetime.strptime(value,'%d/%m/%Y').date().isoformat()
    return date.fromisoformat(value).isoformat()

def timestamp(value):
    value = datetime.fromisoformat(value)
    if not value.tzinfo:
        raise ValueError('data e hora exige fuso ou deslocamento no CSV')
    return value.astimezone(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')

def insert(table, columns, values):
    def quote(value):
        if value is None:
            return 'NULL'
        if isinstance(value,int):
            return str(value)
        if '\0' in value:
            raise ValueError('campo contém caractere nulo')
        return "'"+value.replace("'","''")+"'"
    return 'INSERT INTO '+table+'('+','.join(columns)+') VALUES('+','.join(map(quote,values))+');'

def prepare(args):
    outputs = []
    rejected = []
    people = {}
    historic_ids = set()
    public_keys = set()
    monthly = {}
    try:
        for line,row in read_rows(args.policiais,args.delimitador,('re','name','company','team','email')):
            try:
                re_value = normalize_re(text(row,'re'))
                if re_value in people:
                    raise ValueError('RE duplicado')
                company = text(row,'company')
                team = text(row,'team')
                email = text(row,'email').lower()
                if company not in COMPANIES or not re.fullmatch(r'[^@\s]+@policiamilitar\.sp\.gov\.br',email):
                    raise ValueError('companhia ou e-mail institucional inválido')
                name = text(row,'name')
                if len(name) < 5:
                    raise ValueError('nome incompleto')
                active_value = (text(row,'active',False) or '0').lower()
                if active_value not in {'0','1','true','false'}:
                    raise ValueError('status ativo inválido')
                active = int(active_value in {'1','true'})
                officer_id = str(uuid5(NAMESPACE,'officer:'+re_value))
                stamp = timestamp(text(row,'createdAt',False) or datetime.now(timezone.utc).isoformat())
                outputs.append(insert('officers',('id','re','name','company','team','email','war_name','rank','role',
                    'active','password_hash','must_change_password','created_at','updated_at'),
                    (officer_id,re_value,name,company,team,email,text(row,'warName',False),text(row,'rank',False),
                     'Policial',active,'!',1,stamp,stamp)))
                people[re_value] = officer_id
            except (TypeError,ValueError) as error:
                rejected.append({'origem':'policiais','linha':line,'motivo':str(error)})
        for line,row in read_rows(args.lancamentos,args.delimitador,
                                  ('id','date','re','responsavelNome','company','team','operation','shift','createdAt')):
            try:
                legacy = text(row,'id')
                if legacy in historic_ids:
                    raise ValueError('ID histórico duplicado')
                current = str(uuid5(NAMESPACE,'launch:'+legacy))
                re_value = normalize_re(text(row,'re'))
                day = validate_date(text(row,'date'))
                company = text(row,'company')
                activity = text(row,'operation')
                shift = text(row,'shift')
                if company not in COMPANIES or activity not in OPERATIONS or shift not in SHIFTS:
                    raise ValueError('companhia, atividade ou turno inválido')
                created = timestamp(text(row,'createdAt'))
                updated = timestamp(text(row,'updatedAt',False) or created)
                if updated < created:
                    raise ValueError('alteração anterior à inclusão')
                record = {key:text(row,key,False) for key in LAUNCH_FIELDS}
                record.update(id=current,legacyId=legacy, date=day,company=company,operation=activity,
                              shift=shift,team=text(row,'team'), responsavelRe=re_value,
                              responsavelNome=text(row,'responsavelNome'),createdAt=created,updatedAt=updated)
                record['version'] = int(text(row,'version',False) or 1)
                if record['version'] < 1:
                    raise ValueError('versão inválida')
                supplied = text(row,'values',False)
                values = json.loads(supplied) if supplied else {}
                if not isinstance(values,dict):
                    raise ValueError('indicadores devem ser um objeto JSON')
                for metric in METRICS:
                    raw = text(row,metric,False)
                    if raw:
                        if metric in values:
                            raise ValueError('indicador duplicado entre JSON e coluna')
                        values[metric] = float(raw.replace(',','.'))
                for metric,val in values.items():
                    if metric not in METRICS or type(val) not in {int,float} or not 0 <= val <= 1000000:
                        raise ValueError('indicador desconhecido ou inválido')
                    if metric not in {'r111','r112','r113','r114kg'} and val != int(val):
                        raise ValueError('indicador inteiro contém casas decimais')
                record['values'] = values
                bos = json.loads(text(row,'bo',False) or '[]')
                if not isinstance(bos,list) or any(not isinstance(bo,dict) or any(k not in
                    {'vehicle','ticket','nature','station','bopc'} or not isinstance(v,str) for k,v in bo.items()) for bo in bos):
                    raise ValueError('ocorrências devem ser uma lista de objetos com campos de BO/BOPM')
                record['bo'] = bos
                key = None
                officer = people.get(re_value)
                if record['idEscala']:
                    key = json.dumps([re_value,record['idEscala'].upper()],ensure_ascii=False,separators=(',',':'))
                    if key in public_keys:
                        raise ValueError('RE e escala duplicados')
                    record['idEscala'] = record['idEscala'].upper()
                    record['re'] = re_value
                    record['origem'] = 'SEM_LOGIN'
                    officer = None
                if not officer and not key:
                    raise ValueError('lançamento interno sem policial correspondente')
                flag = text(row,'deleted',False).lower() or '0'
                if flag not in {'0','1','true','false'}:
                    raise ValueError('exclusão lógica inválida')
                deleted = int(flag in {'1','true'})
                editor = text(row,'updatedByRe',False)
                actor = people.get(normalize_re(editor)) if editor else None
                if editor and not actor:
                    raise ValueError('responsável pela alteração sem cadastro correspondente')
                search = text_search(' '.join(record[key] for key in
                    ('responsavelNome','responsavelRe','team','operation','location','area','notes')))
                outputs.append(insert('launches',('id','day','re','public_key','data','officer_id','updated_at','updated_by','search_text','deleted'),
                    (current,day,re_value,key,json.dumps(record,ensure_ascii=False,allow_nan=False,separators=(',',':')),
                    officer,updated,actor,search,deleted)))
                historic_ids.add(legacy)
                if key:
                    public_keys.add(key)
                if not deleted:
                    bucket = monthly.setdefault(day[:7]+' / '+company,{'lancamentos':0,'autuacoes':0})
                    bucket['lancamentos'] += 1
                    bucket['autuacoes'] += sum(values.get(k,0) for k in ('r51','r52','r53','r54'))
            except (TypeError,ValueError,OverflowError) as error:
                rejected.append({'origem':'lançamentos','linha':line,'motivo':str(error) if not isinstance(error,json.JSONDecodeError) else 'JSON inválido'})
    except ValueError as error:
        rejected.append({'origem':'cabeçalho','motivo':str(error)})
    args.saida.mkdir(parents=True,exist_ok=False)
    report = {'aceitos':{'policiais':len(people),'lancamentos':len(historic_ids)},'rejeitados':rejected,
              'totais_ativos':monthly,'sha256':{file.name:sha256(file.read_bytes()).hexdigest()
                for file in (args.policiais,args.lancamentos)}}
    (args.saida/'relatorio.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
    if rejected:
        print(f'Importação bloqueada. {len(rejected)} rejeição(ões) no relatório.',file=sys.stderr)
        return 2
    (args.saida/'importar.sql').write_text('\n'.join(outputs)+'\n',encoding='utf8')
    print('Arquivos preparados. Confira o relatório antes de aplicar o SQL.')
    return 0

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--policiais',required=True,type=Path)
    parser.add_argument('--lancamentos',required=True,type=Path)
    parser.add_argument('--delimitador',choices=[',',';'],default=',')
    parser.add_argument('--saida',required=True,type=Path)
    raise SystemExit(prepare(parser.parse_args()))

