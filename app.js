import { categories, gifts } from './catalogo.js';

const catalog = document.querySelector('#catalogo');
const catalogToggle = document.querySelector('#explorar');
const catalogTitle = document.querySelector('#titulo-catalogo');
const changeNotice = document.querySelector('#aviso-cambio');
const grid = document.querySelector('#regalos');
const filters = document.querySelector('#filtros');
const search = document.querySelector('#buscar');
const count = document.querySelector('#conteo');
const empty = document.querySelector('#sin-resultados');
const dialog = document.querySelector('#ventana');
const panel = document.querySelector('#ventana-contenido');
const cartButton = document.querySelector('#abrir-carrito');
const cartCount = document.querySelector('#carrito-conteo');
const categoryLabels = new Map(categories);
const giftIndex = new Map(gifts.map((gift) => [gift.id, gift]));
const demoIds = ['0000000001', '0000000002', '0000000003'];
const demoChoices = new Map();
const cartKey = 'aso-inec-navidad-2026-demo:carrito';
let selectedCategory = 'todos';
let opener;
let activeCartId;
let changingId;

function normalize(text) {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

function gallery(gift, className, isDetail = false) {
  const photos = gift.photos.map((photo, index) => {
    const image = String(photo).padStart(2, '0');
    const alt = isDetail ? [gift.title, gift.photos.length > 1 ? `foto ${index + 1}` : ''].filter(Boolean).join(', ') : '';

    return `<img src="assets/regalo-${image}.webp" alt="${alt}" ${isDetail ? '' : 'loading="lazy"'} decoding="async">`;
  }).join('');

  return `<div class="photo-gallery ${className}" style="--photo-columns: ${gift.photos.length}">${photos}</div>`;
}

function card(gift) {
  return `<article class="gift-card">
    ${gallery(gift, 'card-gallery')}
    <div class="card-body">
      <p class="card-category">${categoryLabels.get(gift.category)}</p>
      <h3 id="regalo-${gift.id}">${gift.title}</h3>
      <button class="button button-outline card-button" type="button" data-gift="${gift.id}" aria-describedby="regalo-${gift.id}">Ver regalo</button>
    </div>
  </article>`;
}

function renderCatalog() {
  const terms = normalize(search.value).split(/\s+/).filter(Boolean);
  const visible = gifts.filter((gift) => {
    const matchesCategory = selectedCategory === 'todos' || gift.category === selectedCategory;
    const searchable = normalize([gift.title, categoryLabels.get(gift.category), ...(gift.items || [])].join(' '));
    return matchesCategory && terms.every((term) => searchable.includes(term));
  });

  for (const filter of filters.querySelectorAll('button')) {
    filter.setAttribute('aria-pressed', String(filter.dataset.category === selectedCategory));
  }

  grid.innerHTML = visible.map(card).join('');
  count.textContent = visible.length === 1 ? '1 regalo' : `${visible.length} regalos`;
  empty.hidden = visible.length > 0;
}

function setCatalogOpen(opening) {
  catalog.hidden = !opening;
  catalogToggle.setAttribute('aria-expanded', String(opening));
  catalogToggle.textContent = opening ? 'Ocultar regalos' : 'Explorar regalos';
  if (opening) {
    renderCatalog();
    catalogTitle.focus({ preventScroll: true });
    catalog.scrollIntoView({ block: 'start' });
  }
}

function setChangingId(id) {
  changingId = id;
  changeNotice.hidden = !id;
}

function renderPanel(markup) {
  panel.innerHTML = markup;
  if (!dialog.open) {
    opener = document.activeElement;
    dialog.showModal();
  }
  dialog.scrollTop = 0;
  panel.querySelector('h2').focus({ preventScroll: true });
}

function showGift(gift) {
  const items = gift.items
    ? `<ul class="gift-items">${gift.items.map((item) => `<li>${item}</li>`).join('')}</ul>`
    : '';
  const current = changingId ? findChoice(changingId) : undefined;
  const sameGift = current?.id === gift.id;
  renderPanel(`
    <p class="dialog-kicker">${categoryLabels.get(gift.category)}</p>
    <h2 id="ventana-titulo" tabindex="-1">${gift.title}</h2>
    ${gallery(gift, 'dialog-gallery', true)}
    ${items}
    <button class="button ${sameGift ? 'button-outline' : 'button-green'}" type="button" id="elegir" ${sameGift ? 'disabled' : ''}>${sameGift ? 'Este es tu regalo actual' : 'Elegir este regalo'}</button>
  `);
  panel.querySelector('#elegir').addEventListener('click', () => {
    if (current) showChangeConfirmation(changingId, current, gift);
    else showConfirmation(gift);
  });
}

function choiceKey(id) {
  return `aso-inec-navidad-2026-demo:${id}`;
}

function findChoice(id) {
  if (demoChoices.has(id)) return demoChoices.get(id);
  try {
    return giftIndex.get(Number(localStorage.getItem(choiceKey(id))));
  } catch {
    return undefined;
  }
}

function storeChoice(id, gift) {
  try {
    localStorage.setItem(choiceKey(id), String(gift.id));
    demoChoices.delete(id);
  } catch {
    demoChoices.set(id, gift);
  }
}

function getCartSelection() {
  let id = activeCartId;
  try {
    id ||= localStorage.getItem(cartKey);
  } catch {
    // The in-memory selection is available when storage is disabled.
  }
  const latestFirst = [...demoIds].reverse();
  const candidates = demoIds.includes(id) ? [id, ...latestFirst.filter((item) => item !== id)] : latestFirst;
  for (const candidate of candidates) {
    const gift = findChoice(candidate);
    if (gift) return { id: candidate, gift };
  }
  return undefined;
}

function updateCartCount() {
  const hasGift = Boolean(getCartSelection());
  cartCount.hidden = !hasGift;
  cartButton.setAttribute('aria-label', hasGift ? 'Carrito, 1 regalo' : 'Carrito');
}

function rememberCart(id) {
  activeCartId = id;
  try {
    localStorage.setItem(cartKey, id);
  } catch {
    // The current page can still display the selection.
  }
  updateCartCount();
}

function showCart() {
  const selection = getCartSelection();
  const gift = selection?.gift;
  renderPanel(`
    <h2 id="ventana-titulo" tabindex="-1">Tu carrito</h2>
    ${gift ? `
      <h3 class="cart-gift-title">${gift.title}</h3>
      ${gallery(gift, 'dialog-gallery', true)}
      <p class="dialog-text">Su elección quedó registrada.</p>
    ` : '<p class="dialog-text">Su carrito está vacío. Aquí verá su regalo cuando confirme su elección.</p>'}
    <div class="dialog-actions">
      <button class="button ${gift ? 'button-outline' : 'button-green'}" type="button" id="cerrar-carrito">Cerrar carrito</button>
      ${gift ? '<button class="button button-green" type="button" id="cambiar-regalo">Cambiar regalo</button>' : ''}
    </div>
  `);
  panel.querySelector('#cerrar-carrito').addEventListener('click', () => dialog.close());
  if (selection) {
    panel.querySelector('#cambiar-regalo').addEventListener('click', () => {
      setChangingId(selection.id);
      search.value = '';
      selectedCategory = 'todos';
      opener = null;
      dialog.close();
      setCatalogOpen(true);
    });
  }
}

function showChangeConfirmation(id, current, gift) {
  renderPanel(`
    <h2 id="ventana-titulo" tabindex="-1">Confirme el cambio de regalo</h2>
    <dl class="replacement-summary">
      <dt>Regalo actual</dt>
      <dd class="selected-gift">${current.title}</dd>
      <dt>Nuevo regalo</dt>
      <dd class="selected-gift">${gift.title}</dd>
    </dl>
    <div class="dialog-actions">
      <button class="button button-outline" type="button" id="mantener-regalo">Mantener mi regalo</button>
      <button class="button button-green" type="button" id="confirmar-cambio">Confirmar cambio</button>
    </div>
  `);
  panel.querySelector('#mantener-regalo').addEventListener('click', () => {
    setChangingId(undefined);
    dialog.close();
  });
  panel.querySelector('#confirmar-cambio').addEventListener('click', () => {
    storeChoice(id, gift);
    rememberCart(id);
    setChangingId(undefined);
    showResult(gift, 'changed');
  });
}

function showConfirmation(gift) {
  renderPanel(`
    <h2 id="ventana-titulo" tabindex="-1">Confirme su elección</h2>
    <p class="selected-gift">${gift.title}</p>
    <form id="confirmar-form" novalidate>
      <label class="cedula-label" for="cedula">Número de cédula</label>
      <input class="cedula-input" type="text" id="cedula" inputmode="numeric" autocomplete="off" maxlength="10" spellcheck="false" aria-describedby="demo-tip error-cedula">
      <p class="form-error" id="error-cedula" role="alert" hidden></p>
      <div class="demo-tip" id="demo-tip">
        <span>Vista de prueba.</span>
        <button class="demo-button" id="demo-id" type="button">Usar cédula de prueba</button>
      </div>
      <div class="dialog-actions">
        <button class="button button-outline" type="button" id="volver">Volver al regalo</button>
        <button class="button button-green" type="submit">Confirmar elección</button>
      </div>
    </form>
  `);
  const form = panel.querySelector('#confirmar-form');
  const input = panel.querySelector('#cedula');
  const error = panel.querySelector('#error-cedula');
  const resetError = () => {
    error.hidden = true;
    input.removeAttribute('aria-invalid');
  };

  input.addEventListener('input', resetError);
  panel.querySelector('#demo-id').addEventListener('click', () => {
    input.value = demoIds.find((id) => !findChoice(id)) || demoIds[0];
    resetError();
    input.focus();
  });
  panel.querySelector('#volver').addEventListener('click', () => showGift(gift));

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const id = input.value.trim();
    if (!/^\d{10}$/.test(id) || !demoIds.includes(id)) {
      error.textContent = /^\d{10}$/.test(id)
        ? 'Esta cédula no está habilitada. Usa «Usar cédula de prueba».'
        : 'Ingrese los 10 dígitos de una cédula de prueba.';
      error.hidden = false;
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return;
    }

    const previous = findChoice(id);
    if (!previous) storeChoice(id, gift);
    rememberCart(id);
    showResult(previous || gift, previous ? 'existing' : 'new');
  });
}

function showResult(gift, status) {
  const titles = {
    new: 'Su elección quedó registrada',
    existing: 'Ya registró una elección',
    changed: 'Cambió su regalo',
  };
  const descriptions = {
    new: 'Gracias por probar el catálogo navideño de la Asociación de Empleados del INEC.',
    existing: 'Cada cédula tiene una sola elección. Puede cambiarla desde el carrito.',
    changed: 'Su nuevo regalo ya aparece en el carrito.',
  };
  renderPanel(`
    <div class="success-symbol" aria-hidden="true">✓</div>
    <h2 id="ventana-titulo" tabindex="-1">${titles[status]}</h2>
    <p class="selected-gift">${gift.title}</p>
    <p class="dialog-text">${descriptions[status]} Esta elección es de prueba.</p>
    <div class="dialog-actions">
      <button class="button button-outline" type="button" id="volver-catalogo">Volver al catálogo</button>
      <button class="button button-green" type="button" id="ver-carrito">Ver carrito</button>
    </div>
  `);
  panel.querySelector('#volver-catalogo').addEventListener('click', () => dialog.close());
  panel.querySelector('#ver-carrito').addEventListener('click', showCart);
}

function showGuide() {
  renderPanel(`
    <h2 id="ventana-titulo" tabindex="-1">Cómo elegir su regalo</h2>
    <ol class="guide-steps">
      <li>Explore el catálogo y abra el regalo que le guste.</li>
      <li>Pulsa <strong>Elegir este regalo</strong>.</li>
      <li>Ingrese su cédula y confirme su elección.</li>
    </ol>
    <p class="dialog-text">La entrega se realizará personalmente en las oficinas del INEC de Quito. Corresponde un regalo por persona.</p>
    <p class="dialog-text">Feliz Navidad les desea la ASO INEC.</p>
    <button class="button button-green" type="button" id="cerrar-guia">Entendido</button>
  `);
  panel.querySelector('#cerrar-guia').addEventListener('click', () => dialog.close());
}

filters.innerHTML = categories.map(([key, label]) =>
  `<button class="filter" type="button" data-category="${key}" aria-pressed="false">${label}</button>`
).join('');

catalogToggle.addEventListener('click', () => setCatalogOpen(catalog.hidden));
document.querySelector('#cancelar-cambio').addEventListener('click', () => {
  setChangingId(undefined);
  catalogTitle.focus({ preventScroll: true });
});

filters.addEventListener('click', (event) => {
  const filter = event.target.closest('[data-category]');
  if (!filter) return;
  selectedCategory = filter.dataset.category;
  renderCatalog();
});

search.addEventListener('input', renderCatalog);
document.querySelector('#limpiar').addEventListener('click', () => {
  search.value = '';
  selectedCategory = 'todos';
  renderCatalog();
  search.focus();
});

grid.addEventListener('click', (event) => {
  const button = event.target.closest('[data-gift]');
  if (button) showGift(giftIndex.get(Number(button.dataset.gift)));
});

document.querySelector('[data-open-guide]').addEventListener('click', showGuide);
cartButton.addEventListener('click', showCart);
dialog.querySelector('.dialog-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => opener?.focus({ preventScroll: true }));
updateCartCount();
