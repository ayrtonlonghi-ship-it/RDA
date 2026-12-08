const AUTH_WINDOW = 120000;
const PM_ADDRESS = /^[a-z0-9._%+-]+@policiamilitar\.sp\.gov\.br$/i;

function autorizarEnvio() {
  console.log('Cota de envio disponível',MailApp.getRemainingDailyQuota());
}

function resposta_(sent) {
  return ContentService.createTextOutput(JSON.stringify({sent})).setMimeType(ContentService.MimeType.JSON);
}

function assinatura_(key, body) {
  return Utilities.computeHmacSha256Signature(body,key,Utilities.Charset.UTF_8)
    .map(byte => ((byte+256)%256).toString(16).padStart(2,'0')).join('');
}

function assinaturaIgual_(expected,supplied) {
  let difference = 0;
  for (let i=0; i<expected.length; i++) difference |= expected.charCodeAt(i) ^ supplied.charCodeAt(i);
  return difference === 0;
}

function registrarEnvio_(props,nonce,issuedAt) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return false;
  try {
    const replayKey = 'replay:'+nonce;
    if (props.getProperty(replayKey)) return false;
    const now = Date.now();
    for (const [name,expiry] of Object.entries(props.getProperties())) {
      if (name.startsWith('replay:') && Number(expiry) < now) props.deleteProperty(name);
    }
    props.setProperty(replayKey,String(issuedAt+AUTH_WINDOW));
    return true;
  } finally {
    lock.releaseLock();
  }
}

function doPost(event) {
  try {
    if (!event.postData || event.postData.contents.length > 1500) return resposta_(false);
    const props = PropertiesService.getScriptProperties();
    const secret = props.getProperty('RDA_MAIL_KEY');
    if (!/^[a-f0-9]{64}$/.test(secret || '')) return resposta_(false);
    const {body,signature} = JSON.parse(event.postData.contents);
    if (typeof body !== 'string' || !/^[a-f0-9]{64}$/.test(signature || '') ||
      !assinaturaIgual_(assinatura_(secret,body),signature)) return resposta_(false);
    const {to,code,issuedAt,nonce} = JSON.parse(body);
    if (!PM_ADDRESS.test(to || '') || !/^[A-F0-9]{10}$/.test(code || '') ||
      !/^[a-f0-9-]{36}$/.test(nonce || '') || !Number.isSafeInteger(issuedAt) ||
      Math.abs(Date.now()-issuedAt) > AUTH_WINDOW) return resposta_(false);
    if (MailApp.getRemainingDailyQuota() < 1 || !registrarEnvio_(props,nonce,issuedAt)) return resposta_(false);
    MailApp.sendEmail({
      to, subject:'Código para redefinir a senha do RDA', name:'RDA | 1º BPTran',
      body:'Seu código para redefinir a senha do RDA é '+code+
        '.\n\nDigite o código no site https://rda-6dx.pages.dev/. Ele vale por 10 minutos e pode ser usado uma vez.'+
        '\n\nSe você não solicitou a recuperação, ignore esta mensagem.'
    });
    return resposta_(true);
  } catch {
    console.warn('A solicitação de envio não foi concluída.');
    return resposta_(false);
  }
}
