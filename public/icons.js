// põe um ícone (e um texto) num botão; só mexe quando muda
export function label(el, name, text = '') {
  const key = name + '|' + text;
  if (el.dataset.icon === key && el.firstElementChild) return;
  el.dataset.icon = key;
  const img = Object.assign(new Image(), { src: `icons/${name}.svg`, alt: '', className: text ? 'ic' : 'ic solo' });
  const key_ = /^(.*) \((\w)\)$/.exec(text); // atalho entre parênteses vira tecla desenhada
  if (key_) el.replaceChildren(img, key_[1], Object.assign(document.createElement('kbd'), { textContent: key_[2] }));
  else el.replaceChildren(img, text);
}
