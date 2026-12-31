// põe um ícone (e um texto) num botão; só mexe quando muda
export function label(el, name, text = '') {
  const key = name + '|' + text;
  if (el.dataset.icon === key && el.firstElementChild) return;
  el.dataset.icon = key;
  const img = Object.assign(new Image(), { src: `icons/${name}.svg`, alt: '', className: text ? 'ic' : 'ic solo' });
  el.replaceChildren(img, text);
}
