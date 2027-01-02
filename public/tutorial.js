// passo a passo curto na primeira partida neste PC; dá para pular e rever em Controles
const STEPS = [
  ['Onde pôr a branca', 'Na saída e depois de uma falta, clique ou arraste a branca dentro da área marcada, atrás da linha.'],
  ['A tacada', 'Segure o botão esquerdo, puxe o mouse para trás e empurre para a frente. Quanto mais rápido o empurrão, mais forte.'],
  ['Mira e efeito', 'Arraste com o botão direito (ou use A e D) para mirar. No canto, escolha onde o taco bate na branca.'],
  ['Giz', 'Clique com o botão direito no giz, na borda da mesa, e aperte G para passar. Sem giz o taco espirra mais.'],
  ['Pelo bar', 'V muda a vista, F levanta para andar e Esc abre o menu.'],
];
let box = null, at = 0;
function draw() {
  const [title, text] = STEPS[at];
  box.querySelector('b').textContent = title;
  box.querySelector('.th span').textContent = `Passo ${at + 1} de ${STEPS.length}`;
  box.querySelector('p').textContent = text;
  box.querySelector('[data-next]').textContent = at === STEPS.length - 1 ? 'Jogar' : 'Próximo';
}
function close() { box.hidden = true; localStorage.tutorial = '1'; }
export function show(again = false) {
  if (!again && localStorage.tutorial) return;
  if (!box) {
    box = Object.assign(document.createElement('div'), { id: 'tutorial', className: 'box' });
    box.innerHTML = '<div class="th"><b></b><span></span></div><p></p><div class="acts"><button type="button" data-skip>Pular</button><button type="button" data-next class="primary"></button></div>';
    box.querySelector('[data-next]').onclick = () => { if (++at < STEPS.length) draw(); else close(); };
    box.querySelector('[data-skip]').onclick = close;
    document.body.append(box);
  }
  at = 0; box.hidden = false; draw();
}
export const hide = () => { if (box) box.hidden = true; }; // saiu da partida sem terminar: mostra de novo na próxima
