const recoveryMessage = 'Se houver um cadastro ativo com e-mail confirmado, um código será enviado.';
const invalidRecoveryCode = 'Código inválido ou vencido. Confira o código ou solicite outro.';

function recoveryConfigured(env) {
  return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(env.RDA_MAIL_URL || '') &&
    /^[a-f0-9]{64}$/.test(env.RDA_MAIL_KEY || '');
}

async function recoverySignature(secret, text) {
  const key = await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(text)));
  return Array.from(bytes,byte => byte.toString(16).padStart(2,'0')).join('');
}

async function sendRecoveryMail(env, to, code) {
  const body = JSON.stringify({to,code,issuedAt:Date.now(),nonce:crypto.randomUUID()});
  const signature = await recoverySignature(env.RDA_MAIL_KEY,body);
  const response = await fetch(env.RDA_MAIL_URL,{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({body,signature}),signal:AbortSignal.timeout(20000)
  });
  if (!response.ok || !(await response.json()).sent) throw new Error('Falha no envio do código.');
}

async function queueRecoveryMail(db, request, env, re) {
  const officer = await db.prepare(`SELECT id,recovery_email FROM officers WHERE re=? AND active=1
    AND email=recovery_email`).bind(re).first();
  if (!officer || !EMAIL.test(officer.recovery_email)) return;
  const now = Date.now();
  const code = Array.from(crypto.getRandomValues(new Uint8Array(5)),byte => byte.toString(16).padStart(2,'0')).join('').toUpperCase();
  const codeHash = await fingerprint(request,env,'password-recovery:'+officer.id+':'+code);
  const inserted = await db.prepare(`INSERT INTO password_recovery(officer_id,code_hash,requested_at,expires_at)
    SELECT id,?,?,? FROM officers WHERE id=? AND re=? AND active=1 AND email=? AND recovery_email=?
    ON CONFLICT(officer_id) DO UPDATE SET code_hash=excluded.code_hash,
      requested_at=excluded.requested_at,expires_at=excluded.expires_at
    WHERE password_recovery.requested_at<=? RETURNING officer_id`)
    .bind(codeHash,now,now+10*60000,officer.id,re,officer.recovery_email,officer.recovery_email,now-60000).first();
  if (!inserted) return;
  try {
    await limit(db,request,env,'recovery-mails',80,1440,'rda-mail-global');
    await sendRecoveryMail(env,officer.recovery_email,code);
  } catch {
    await db.prepare('DELETE FROM password_recovery WHERE officer_id=? AND code_hash=?').bind(officer.id,codeHash).run();
    console.warn('O envio de um código de recuperação não foi confirmado.');
  }
}

async function requestPasswordRecovery(db,p,request,env,ctx) {
  if (!recoveryConfigured(env)) throw new ApiFault('A recuperação por e-mail está indisponível. Tente novamente mais tarde.',503);
  const re = normalizeRe(p.re);
  await limit(db,request,env,'recovery-request-ip',120,15);
  if (RE.test(re)) {
    await limit(db,request,env,'recovery-request-re',3,30,re);
    ctx.waitUntil(queueRecoveryMail(db,request,env,re).catch(() => {
      console.warn('A recuperação por e-mail não pôde ser processada.');
    }));
  }
  return ok({available:true,message:recoveryMessage});
}

async function confirmPasswordRecovery(db,p,request,env) {
  if (!recoveryConfigured(env)) throw new ApiFault('A recuperação por e-mail está indisponível. Tente novamente mais tarde.',503);
  const re = normalizeRe(p.re);
  const code = trim(p.code,10).toUpperCase();
  await limit(db,request,env,'recovery-confirm-ip',120,15);
  await limit(db,request,env,'recovery-confirm-re',8,15,RE.test(re) ? re : 'invalid');
  if (!/^[a-fA-F0-9]{10}$/.test(String(p.code ?? '').trim()) || !RE.test(re)) throw new ApiFault(invalidRecoveryCode);
  if (!validPassword(p.newPassword)) throw new ApiFault(passwordRule);
  if (normalizeRe(p.newPassword) === re) throw new ApiFault('Escolha uma senha diferente do seu RE.');
  if (p.newPassword !== p.confirmPassword) throw new ApiFault('As senhas não conferem.');
  const officer = await db.prepare('SELECT id FROM officers WHERE re=? AND active=1').bind(re).first();
  const now = Date.now();
  const codeHash = await fingerprint(request,env,'password-recovery:'+(officer?.id || 'invalid')+':'+code);
  if (!officer || !await db.prepare('SELECT 1 FROM password_recovery WHERE officer_id=? AND code_hash=? AND expires_at>?')
    .bind(officer.id,codeHash,now).first()) throw new ApiFault(invalidRecoveryCode);
  const hash = await passwordHash(p.newPassword);
  const [result] = await db.batch([
    db.prepare(`UPDATE officers SET password_hash=?,must_change_password=0,password_expires=NULL,updated_at=?,initial_re_password=0
      WHERE id=? AND re=? AND active=1 AND recovery_email=email AND EXISTS(
        SELECT 1 FROM password_recovery WHERE officer_id=officers.id AND code_hash=? AND expires_at>?
      ) RETURNING id`)
      .bind(hash,new Date().toISOString(),officer.id,re,codeHash,Date.now()),
    db.prepare(`UPDATE sessions SET revoked_at=? WHERE officer_id=? AND revoked_at IS NULL
      AND EXISTS(SELECT 1 FROM officers WHERE id=? AND password_hash=?)`).bind(now,officer.id,officer.id,hash),
    db.prepare(`INSERT INTO audit_logs(actor_id,action,subject_id)
      SELECT id,'officer.password.recover',id FROM officers WHERE id=? AND password_hash=?`).bind(officer.id,hash)
  ]);
  if (!result.results.length) throw new ApiFault(invalidRecoveryCode);
  return ok();
}
