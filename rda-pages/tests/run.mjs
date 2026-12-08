import {spawnSync} from 'node:child_process';
import {readdirSync} from 'node:fs';

function run(command,args) {
  const child = spawnSync(command,args,{stdio:'inherit'});
  if (child.error) throw child.error;
  if (child.status !== 0) process.exit(child.status || 1);
}
const js = process.execPath;
run(js,['build.mjs']);
for (const directory of ['web','server']) {
  for (const name of readdirSync(directory).filter(name => /\.(mjs|js)$/.test(name))) {
    run(js,['--check',directory+'/'+name]);
  }
}
run(js,['--check','pages-dist/_worker.js']);
run(js,['--test','tests/integration.test.mjs','tests/recovery.test.mjs']);
const python = process.env.RDA_PYTHON || 'python';
run(python,['tests/check-migration.py']);
run(python,['tests/check-xlsx.py']);
