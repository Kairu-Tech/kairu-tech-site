
(()=>{
const head=document.querySelector('header'),steps=document.querySelector('.steps'),phases=[...document.querySelectorAll('.phase')];
function update(){
 const line=steps.getBoundingClientRect().bottom+Math.min(innerHeight*.25,180);
 let current=0;
 phases.forEach((s,i)=>{const y=s.getBoundingClientRect().top;if(y<line)current=i;if(y<innerHeight*.95)s.classList.remove('waiting')});
 if(scrollY+innerHeight>=document.documentElement.scrollHeight-3)current=2;
 Array.from(steps.children).forEach((a,i)=>i===current?a.setAttribute('aria-current','step'):a.removeAttribute('aria-current'))
}
new ResizeObserver(()=>{document.documentElement.style.setProperty('--bar',head.offsetHeight+'px');update()}).observe(head);
phases.slice(1).forEach(p=>p.classList.add('waiting'));update();addEventListener('scroll',update,{passive:true});addEventListener('resize',update)
})();


document.querySelectorAll('.views').forEach(g=>g.querySelectorAll('button').forEach(b=>b.onclick=()=>{
 const img=g.querySelector('.view');img.src=b.querySelector('img').src;img.alt=b.dataset.caption;
 g.querySelector('figcaption').textContent=img.alt;
 g.querySelectorAll('button').forEach(t=>t.setAttribute('aria-pressed',String(t===b)))
}))

const gallery = document.querySelector('#disenar .views');
const play = document.querySelector('#tour');
const choices = gallery.querySelector('.choices');
const items = [...choices.children];
[1,2,0,3,4].forEach(i => choices.append(items[i]));
const english = document.documentElement.lang === 'en';
let timer, position = 0, automatic = false;
function pause(reset = false) {
  clearInterval(timer);
  timer = null;
  if (reset) position = 0;
  play.textContent = position
    ? (english ? '▷ Resume tour' : '▷ Reanudar recorrido')
    : (english ? '▷ Start tour' : '▷ Iniciar recorrido');
}
function advance() {
  if (position === items.length) return pause(true);
  automatic = true;
  choices.children[position++].click();
  automatic = false;
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    gallery.querySelector('.view').animate([{opacity:.4},{opacity:1}],400);
  }
}
choices.addEventListener('click', () => { if (!automatic) pause(true); });
play.onclick = () => {
  if (timer) return pause();
  play.textContent = english ? 'Ⅱ Pause tour' : 'Ⅱ Pausar recorrido';
  if (!position) advance();
  timer = setInterval(advance,2900);
};
document.addEventListener('visibilitychange', () => { if (document.hidden && timer) pause(); });
