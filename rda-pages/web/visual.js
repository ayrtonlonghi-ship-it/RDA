// Presentation only: mirror existing calculated values; no API calls or state changes.
document.querySelectorAll('[data-mirror]').forEach(target => {
  const source = document.getElementById(target.dataset.mirror);
  if (!source) return;
  const sync = () => { target.textContent = source.textContent; };
  sync();
  new MutationObserver(sync).observe(source, {childList:true,characterData:true,subtree:true});
});

const hero = document.querySelector(".rda-hero");
const slides = ["Relatório Diário de Atividades", "Resumo mensal das atividades", "Lançamentos e indicadores"];
const heroLabel = hero.querySelector(".rda-hero-copy > span");
const controls = document.createElement("div");
controls.className = "rda-carousel-controls";
controls.innerHTML = '<button type="button" aria-label="Slide anterior">‹</button>' +
  slides.map((_, i) => '<button type="button" aria-label="Slide ' + (i + 1) + '">' + (i + 1) + '</button>').join("") +
  '<button type="button" aria-label="Próximo slide">›</button>';
hero.append(controls);
const buttons = [...controls.querySelectorAll("button")];
let slide = 0;
function showSlide(index) {
  slide = (index + slides.length) % slides.length;
  heroLabel.textContent = slides[slide];
  buttons.slice(1, -1).forEach((button, i) => button.setAttribute("aria-pressed", String(i === slide)));
}
buttons[0].onclick = () => showSlide(slide - 1);
buttons.at(-1).onclick = () => showSlide(slide + 1);
buttons.slice(1, -1).forEach((button, i) => { button.onclick = () => showSlide(i); });
showSlide(0);
setInterval(() => {
  if (hero.offsetWidth && !hero.matches(":hover, :focus-within") && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    showSlide(slide + 1);
  }
}, 6000);
