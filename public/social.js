// Conversa, reações rápidas e fila/torneio da mesa em rede
const $ = id => document.getElementById(id);
let send = () => {}, timer = 0;
const el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });

export function initSocial(sender) {
  send = sender;
  $('chatbtn').onclick = () => { $('chat').hidden = !$('chat').hidden; if (!$('chat').hidden) $('say').focus(); };
  $('chatform').onsubmit = e => { e.preventDefault(); const text = $('say').value.trim(); if (text) send({ type: 'chat', text }); $('say').value = ''; };
  for (const b of $('reactions').children) b.onclick = () => send({ type: 'chat', text: b.textContent });
  $('linebtn').onclick = () => send({ type: 'line' });
  $('cupbtn').onclick = () => send({ type: 'cup' });
  addEventListener('keydown', e => {
    if (e.key === 'Escape') $('chat').hidden = true;
    else if (e.key.toLowerCase() === 't' && !$('chatbtn').hidden && !/INPUT|SELECT/.test(e.target.tagName)) { e.preventDefault(); $('chat').hidden = false; $('say').focus(); }
  });
}
export function socialRoom(on) {
  $('chatbtn').hidden = !on;
  if (!on) { $('chat').hidden = true; $('chatlog').replaceChildren(); $('toast').textContent = ''; }
}
export function chatMessage(name, text) {
  const line = el('p', `${name}: ${text}`);
  $('chatlog').append(line);
  while ($('chatlog').children.length > 40) $('chatlog').firstChild.remove();
  $('chatlog').scrollTop = 1e6;
  $('toast').textContent = line.textContent; // aparece mesmo com a conversa fechada
  clearTimeout(timer); timer = setTimeout(() => { $('toast').textContent = ''; }, 4000);
}
export function tableInfo({ line = [], cup = '', cupRoom = false }, seated) {
  $('line').textContent = cup || (cupRoom ? 'Sala de torneio: quem está aqui compete' : line.length ? `Próximos: ${line.join(', ')}` : 'Ninguém na fila');
  $('linebtn').hidden = seated || !!cup || cupRoom;
  $('cupbtn').hidden = !cupRoom || !seated || (!!cup && !cup.startsWith('Campeão'));
  if (cupRoom) $('chatbtn').textContent = 'Torneio e conversa (T)';
}
