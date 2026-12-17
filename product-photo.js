'use strict';

(() => {
  const soapImage = 'assets/sabun.png';
  const isSoap = name => /\bsabun\b/i.test(name || '');

  function addSoapPhotos(root) {
    root.querySelectorAll('.itemcard').forEach(card => {
      const name = card.querySelector('.itemname')?.textContent.trim() || '';
      const placeholder = card.querySelector('.symbol');
      if (!placeholder || !isSoap(name)) return;

      const image = document.createElement('img');
      image.className = 'symbol symbol-photo';
      image.src = soapImage;
      image.alt = `Foto ${name}`;
      placeholder.replaceWith(image);
    });

    root.querySelectorAll('[data-row]').forEach(row => {
      const cell = row.querySelector('td:first-child');
      const name = cell?.querySelector('b')?.textContent.trim() || '';
      if (!cell || cell.querySelector('.catalog-photo') || !isSoap(name)) return;

      const image = document.createElement('img');
      image.className = 'catalog-photo';
      image.src = soapImage;
      image.alt = `Foto ${name}`;

      const identity = document.createElement('div');
      identity.className = 'itemidentity';
      const details = document.createElement('div');
      while (cell.firstChild) details.append(cell.firstChild);
      identity.append(image, details);
      cell.append(identity);
    });
  }

  const root = document.getElementById('app');
  if (!root) return;

  const observer = new MutationObserver(() => addSoapPhotos(root));
  observer.observe(root, { childList: true, subtree: true });
  addSoapPhotos(root);
})();
