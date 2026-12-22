import {mkdir,writeFile} from 'node:fs/promises';
import {passwordHash,randomSecret} from '../server/password.mjs';

const [re,name,email,scope='local'] = process.argv.slice(2);
if (!/^\d{6}-[0-9A-Z]$/.test(re ?? '') || !name || name.trim().length < 5 ||
    !/^[^\s@]+@policiamilitar\.sp\.gov\.br$/i.test(email ?? '') || !/^[a-z0-9-]+$/.test(scope)) {
  console.error('Uso: node scripts/create-admin.mjs RE "Nome completo" email-institucional [identificador]');
  process.exit(1);
}
const password = randomSecret();
const id = crypto.randomUUID();
const sql = value => "'"+String(value).replaceAll("'","''")+"'";
const now = new Date().toISOString();
const expires = Date.now()+48*3600000;
const values = [id,re,name.trim(),email.toLowerCase(),await passwordHash(password),now,now].map(sql);
const [officer,registration,fullName,contact,hash,created,updated] = values;
const dir = 'private/'+scope;
await mkdir(dir,{recursive:true,mode:0o700});
await writeFile(dir+'/admin.json',JSON.stringify({re,password,expiresAt:new Date(expires).toISOString()},null,2),{flag:'wx',mode:0o600});
await writeFile(dir+'/bootstrap.sql',`INSERT INTO officers(id,re,name,email,company,team,role,password_hash,password_expires,created_at,updated_at,is_owner,is_primary_owner)
SELECT ${officer},${registration},${fullName},${contact},'2ª Cia','ADM','Administrador',${hash},${expires},${created},${updated},1,1
WHERE NOT EXISTS (SELECT 1 FROM officers);
INSERT INTO audit_logs(actor_id,action,subject_id)
SELECT id,'officer.bootstrap',id FROM officers WHERE id=${officer};
`,{flag:'wx',mode:0o600});
console.log('Arquivos criados em '+dir+'. Abra admin.json em ambiente privado. O SQL aplica-se apenas a um banco ainda sem cadastros.');
