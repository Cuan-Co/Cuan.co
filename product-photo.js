'use strict';

(() => {
  const bucketName = 'catalog-item-images';
  const fallbackSoapPhoto = 'assets/sabun.png';
  const maxImageBytes = 3 * 1024 * 1024;
  const allowedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
  const backend = window.POSBackend;
  if (!backend?.client) return;

  const client = backend.client;
  const storage = client.storage.from(bucketName);
  const originalLoadBusiness = backend.loadBusiness;
  const originalSaveItem = backend.saveItem;
  let loadedItems = [];

  function showImageToast(message, type = 'error') {
    const container = document.getElementById('toasts');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.append(toast);
    window.setTimeout(() => toast.remove(), 3500);
  }

  function isSoap(name) {
    return /\bsabun\b/i.test(name || '');
  }

  function photoFor(item) {
    if (item?.imageUrl) return item.imageUrl;
    return isSoap(item?.name) ? fallbackSoapPhoto : '';
  }

  function makeImage(src, className, alt) {
    const image = document.createElement('img');
    image.className = className;
    image.src = src;
    image.alt = alt;
    return image;
  }

  function decorateCatalog(root) {
    root.querySelectorAll('.itemcard').forEach(card => {
      const name = card.querySelector('.itemname')?.textContent.trim() || '';
      const item = loadedItems.find(candidate => candidate.id === card.dataset.product);
      const src = photoFor(item || { name });
      const placeholder = card.querySelector('span.symbol');
      if (src && placeholder) placeholder.replaceWith(makeImage(src, 'symbol symbol-photo', `Foto ${name}`));
    });

    root.querySelectorAll('tr[data-row]').forEach(row => {
      const cell = row.querySelector('td:first-child');
      const name = cell?.querySelector('b')?.textContent.trim() || '';
      const code = cell?.querySelector('.subcell')?.textContent.split('·')[0].trim() || '';
      const item = loadedItems.find(candidate => candidate.code === code)
        || loadedItems.find(candidate => candidate.name === name);
      const src = photoFor(item || { name });
      if (!cell || !src || cell.querySelector('.catalog-photo')) return;

      const identity = document.createElement('div');
      identity.className = 'itemidentity';
      const details = document.createElement('div');
      while (cell.firstChild) details.append(cell.firstChild);
      identity.append(makeImage(src, 'catalog-photo', `Foto ${name}`), details);
      cell.append(identity);
    });
  }

  function addImagePicker(root) {
    const form = root.querySelector('#itemform');
    if (!form || form.querySelector('.product-image-field')) return;

    const item = loadedItems.find(candidate => candidate.id === form.dataset.id);
    const initialPhoto = photoFor(item);
    const field = document.createElement('div');
    field.className = 'formgroup product-image-field';

    const label = document.createElement('label');
    label.htmlFor = 'productImage';
    label.textContent = 'Gambar produk';

    const preview = document.createElement('img');
    preview.className = 'product-image-preview';
    preview.alt = item ? `Pratinjau foto ${item.name}` : 'Pratinjau gambar produk';
    preview.hidden = !initialPhoto;
    if (initialPhoto) preview.src = initialPhoto;

    const input = document.createElement('input');
    input.className = 'input';
    input.id = 'productImage';
    input.name = 'productImage';
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp';

    const help = document.createElement('div');
    help.className = 'hint';
    help.textContent = 'Pilih JPG, PNG, atau WebP. Ukuran maksimal 3 MB.';

    field.append(label, preview, input, help);

    let removeCheckbox = null;
    if (item?.imagePath) {
      const removeLabel = document.createElement('label');
      removeLabel.className = 'product-image-remove';
      removeCheckbox = document.createElement('input');
      removeCheckbox.type = 'checkbox';
      removeCheckbox.name = 'removeImage';
      removeLabel.append(removeCheckbox, document.createTextNode('Hapus gambar tersimpan'));
      field.append(removeLabel);
      removeCheckbox.addEventListener('change', () => {
        preview.hidden = removeCheckbox.checked && !input.files?.length;
        if (!removeCheckbox.checked && !input.files?.length && initialPhoto) preview.src = initialPhoto;
      });
    }

    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) return;
      if (!allowedImageTypes.has(file.type)) {
        input.value = '';
        showImageToast('Gunakan file JPG, PNG, atau WebP.');
        return;
      }
      if (file.size > maxImageBytes) {
        input.value = '';
        showImageToast('Ukuran gambar melebihi 3 MB.');
        return;
      }
      if (removeCheckbox) removeCheckbox.checked = false;
      const objectUrl = URL.createObjectURL(file);
      preview.onload = () => URL.revokeObjectURL(objectUrl);
      preview.onerror = () => URL.revokeObjectURL(objectUrl);
      preview.src = objectUrl;
      preview.hidden = false;
    });

    const stockFields = form.querySelector('#stockfields');
    if (stockFields) stockFields.after(field);
    else form.querySelector('.modalbody')?.append(field);
  }

  window.POSBackend = Object.freeze({
    ...backend,
    loadBusiness: async businessId => {
      const response = await originalLoadBusiness(businessId);
      loadedItems = response.data?.items || [];
      const paths = loadedItems.map(item => item.imagePath).filter(Boolean);
      let signed = { data: [] };
      if (paths.length) {
        try {
          signed = await storage.createSignedUrls(paths, 86400);
          if (signed.error) console.warn('Tautan foto produk belum dapat dibuat.', signed.error);
        } catch (error) {
          console.warn('Tautan foto produk belum dapat dibuat.', error);
        }
      }
      const urls = new Map((signed.data || []).map(file => [file.path, file.signedUrl]));
      loadedItems.forEach(item => { item.imageUrl = urls.get(item.imagePath) || ''; });
      return response;
    },
    saveItem: async (businessId, next, previous) => {
      const form = document.getElementById('itemform');
      const file = form?.querySelector('[name="productImage"]')?.files?.[0] || null;
      const removeImage = !!form?.querySelector('[name="removeImage"]')?.checked;
      if (file && (!allowedImageTypes.has(file.type) || file.size > maxImageBytes)) {
        throw new Error('Pilih gambar JPG, PNG, atau WebP dengan ukuran maksimal 3 MB.');
      }

      const itemId = await originalSaveItem(businessId, next, previous);
      const oldPath = previous?.imagePath || '';
      let newPath = oldPath;
      let uploadedPath = '';

      if (file) {
        const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
        const path = `${businessId}/${itemId}/${crypto.randomUUID()}.${extension}`;
        let upload;
        try {
          upload = await storage.upload(path, file, {
            cacheControl: '31536000', contentType: file.type, upsert: false
          });
        } catch (error) {
          window.setTimeout(() => showImageToast(`Item tersimpan, tetapi gambar gagal diunggah: ${error.message}`), 0);
          return itemId;
        }
        if (upload.error) {
          window.setTimeout(() => showImageToast(`Item tersimpan, tetapi gambar gagal diunggah: ${upload.error.message}`), 0);
          return itemId;
        }
        uploadedPath = path;
        newPath = path;
      } else if (removeImage && oldPath) {
        newPath = '';
      }

      if (newPath !== oldPath) {
        try {
          const update = await client.from('catalog_items')
            .update({ image_path: newPath || null })
            .eq('business_id', businessId).eq('id', itemId);
          if (update.error) throw update.error;
        } catch (error) {
          if (uploadedPath) {
            try { await storage.remove([uploadedPath]); }
            catch (cleanupError) { console.warn('Gambar yang gagal disimpan belum dapat dibersihkan.', cleanupError); }
          }
          window.setTimeout(() => showImageToast(`Item tersimpan, tetapi perubahan gambar gagal: ${error.message}`), 0);
          return itemId;
        }
        if (oldPath) {
          try {
            const removal = await storage.remove([oldPath]);
            if (removal.error) console.warn('Gambar produk lama belum dapat dibersihkan.', removal.error);
          } catch (error) {
            console.warn('Gambar produk lama belum dapat dibersihkan.', error);
          }
        }
      }
      return itemId;
    }
  });

  const appRoot = document.getElementById('app');
  const modalRoot = document.getElementById('modal');
  if (appRoot) {
    const appObserver = new MutationObserver(() => decorateCatalog(appRoot));
    appObserver.observe(appRoot, { childList: true, subtree: true });
    decorateCatalog(appRoot);
  }
  if (modalRoot) {
    const modalObserver = new MutationObserver(() => addImagePicker(modalRoot));
    modalObserver.observe(modalRoot, { childList: true, subtree: true });
    addImagePicker(modalRoot);
  }
})();
