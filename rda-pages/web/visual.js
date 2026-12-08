// Presentation only: mirror existing calculated values; no API calls or state changes.
document.querySelectorAll('[data-mirror]').forEach(target => {
  const source = document.getElementById(target.dataset.mirror);
  if (!source) return;
  const sync = () => { target.textContent = source.textContent; };
  sync();
  new MutationObserver(sync).observe(source, {childList:true,characterData:true,subtree:true});
});
