import { categories, gifts } from './catalogo.js';

const catalog = document.querySelector('#catalogo');
const catalogToggle = document.querySelector('#explorar');
const catalogTitle = document.querySelector('#titulo-catalogo');
const changeNotice = document.querySelector('#aviso-cambio');
const cartButton = document.querySelector('#abrir-carrito');
const cartCount = document.querySelector('#carrito-conteo');
const filters = document.querySelector('#filtros');
const grid = document.querySelector('#regalos');
const count = document.querySelector('#conteo');
const dialog = document.querySelector('#ventana');
const panel = document.querySelector('#ventana-contenido');
const categoryLabels = new Map(categories);
const giftIndex = new Map(gifts.map((gift) => [gift.id, gift]));
const unauthenticated = { authenticated: false, giftId: null };
let session = unauthenticated;
let sessionVersion = 0;
let selectedCategory = 'todos';
let opener;

function gallery(gift, className, isDetail = false) {
  const photos = gift.photos.map((photo, index) => {
    const image = String(photo).padStart(2, '0');
    const alt = isDetail ? gift.title + (gift.photos.length > 1 ? `, foto ${index + 1}` : '') : '';
    return `<img src="assets/regalo-${image}.webp" alt="${alt}" ${isDetail ? '' : 'loading="lazy"'} decoding="async">`;
  }).join('');
  return `<div class="photo-gallery ${className}" style="--photo-columns: ${gift.photos.length}">${photos}</div>`;
}

function card(gift) {
  return `<article class="gift-card">
    ${gallery(gift, 'card-gallery')}
    <div class="card-body">
      <p class="card-category">${categoryLabels.get(gift.category)}</p>
      <h3 id="obsequio-${gift.id}">${gift.title}</h3>
      <button class="button button-outline card-button" type="button" data-gift="${gift.id}" aria-describedby="obsequio-${gift.id}">Ver obsequio</button>
    </div>
  </article>`;
}

function renderCatalog() {
  const visible = selectedCategory === 'todos' ? gifts : gifts.filter((gift) => gift.category === selectedCategory);
  for (const filter of filters.querySelectorAll('button')) {
    filter.setAttribute('aria-pressed', String(filter.dataset.category === selectedCategory));
  }
  grid.innerHTML = visible.map(card).join('');
  count.textContent = visible.length === 1 ? '1 obsequio' : `${visible.length} obsequios`;
}

function setCatalogOpen(open) {
  catalog.hidden = !open;
  catalogToggle.setAttribute('aria-expanded', String(open));
  catalogToggle.textContent = open ? 'Ocultar obsequios' : 'Explorar obsequios';
  if (open) {
    renderCatalog();
    catalogTitle.focus({ preventScroll: true });
    catalog.scrollIntoView({ block: 'start' });
  }
}

function setSession(next) {
  sessionVersion += 1;
  session = next;
  const hasGift = giftIndex.has(next.giftId);
  cartCount.hidden = !hasGift;
  cartButton.setAttribute('aria-label', hasGift ? 'Carrito, 1 obsequio' : 'Carrito');
}

async function api(input) {
  try {
    const response = await fetch('/api/obsequio', input ? {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    } : { cache: 'no-store' });
    const data = await response.json();
    return { ...data, ok: response.ok, status: response.status };
  } catch {
    return { ok: false, message: 'El registro no está disponible en este momento. Vuelve a intentar.' };
  }
}

async function refreshSession() {
  const version = sessionVersion;
  const result = await api();
  if (version === sessionVersion && result.ok) setSession(result);
  return result;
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

function onButton(selector, listener) {
  panel.querySelector(selector).addEventListener('click', listener);
}

function showGift(gift) {
  const items = gift.items
    ? `<ul class="gift-items">${gift.items.map((item) => `<li>${item}</li>`).join('')}</ul>`
    : '';
  renderPanel(`
    <p class="dialog-kicker">${categoryLabels.get(gift.category)}</p>
    <h2 id="ventana-titulo" tabindex="-1">${gift.title}</h2>
    ${gallery(gift, 'dialog-gallery', true)}
    ${items}
    <button class="button button-green" type="button" id="elegir">Elegir este obsequio</button>
  `);
  onButton('#elegir', () => {
    if (session.authenticated) showConfirmation(gift);
    else showLogin(gift);
  });
}

function showLogin(gift) {
  renderPanel(`
    <h2 id="ventana-titulo" tabindex="-1">Identifícate como socio</h2>
    <p class="dialog-text">Ingresa la cédula que registraste en la Asociación.</p>
    <form id="autenticar">
      <label class="cedula-label" for="cedula">Número de cédula</label>
      <input class="cedula-input" type="text" name="cedula" id="cedula" inputmode="numeric" maxlength="10" autocomplete="off" required>
      <p class="form-error status-message" role="alert"></p>
      <div class="dialog-actions">
        <button class="button button-outline" type="button" id="volver">Volver</button>
        <button class="button button-green" type="submit">Continuar</button>
      </div>
    </form>
  `);
  onButton('#volver', () => gift ? showGift(gift) : renderCart());
  const form = panel.querySelector('#autenticar');
  const error = form.querySelector('[role="alert"]');
  form.addEventListener('input', () => { error.textContent = ''; });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = event.submitter || form.querySelector('[type="submit"]');
    if (button.disabled) return;
    button.disabled = true;
    error.textContent = '';
    const fields = new FormData(form);
    const result = await api({ action: 'login', cedula: fields.get('cedula') });
    if (result.ok) setSession(result);
    if (!dialog.open || !form.isConnected) return;
    button.disabled = false;
    if (!result.ok) {
      error.textContent = result.message;
      return;
    }
    if (gift) showConfirmation(gift);
    else renderCart();
  });
}

function showConfirmation(gift) {
  const previous = giftIndex.get(session.giftId);
  if (previous?.id === gift.id) {
    showResult('Este ya es tu obsequio', gift);
    return;
  }
  const revision = session.revision;
  renderPanel(`
    <h2 id="ventana-titulo" tabindex="-1">${previous ? 'Confirma el cambio de obsequio' : 'Confirma tu elección'}</h2>
    ${previous ? `<dl class="replacement-summary">
      <dt>Obsequio actual</dt><dd class="selected-gift">${previous.title}</dd>
      <dt>Nuevo obsequio</dt><dd class="selected-gift">${gift.title}</dd>
    </dl>` : `<p class="selected-gift">${gift.title}</p>`}
    <p class="form-error status-message" role="alert"></p>
    <div class="dialog-actions">
      <button class="button button-outline" type="button" id="mantener">${previous ? 'Mantener mi obsequio' : 'Volver al obsequio'}</button>
      <button class="button button-green" type="button" id="guardar">${previous ? 'Confirmar cambio' : 'Confirmar elección'}</button>
    </div>
  `);
  onButton('#mantener', () => {
    if (previous) {
      changeNotice.hidden = true;
      dialog.close();
    } else {
      showGift(gift);
    }
  });
  onButton('#guardar', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    const error = panel.querySelector('[role="alert"]');
    error.textContent = '';
    const result = await api({ action: 'save', giftId: gift.id, revision });
    if (result.ok || result.status === 409) setSession(result);
    if (result.status === 401) setSession(unauthenticated);
    if (result.ok) changeNotice.hidden = true;
    if (!dialog.open || !button.isConnected) return;
    button.disabled = false;
    if (result.ok) {
      showResult(previous ? 'Cambiaste tu obsequio' : 'Tu elección quedó registrada', gift);
    } else if (result.status === 409) {
      renderCart('La elección ya cambió. Revisa tu obsequio actual.');
    } else if (result.status === 401) {
      showLogin(gift);
    } else {
      error.textContent = result.message;
    }
  });
}

function showResult(title, gift) {
  renderPanel(`
    <div class="success-symbol" aria-hidden="true">✓</div>
    <h2 id="ventana-titulo" tabindex="-1">${title}</h2>
    <p class="selected-gift">${gift.title}</p>
    <div class="dialog-actions">
      <button class="button button-outline" type="button" id="volver-catalogo">Volver al catálogo</button>
      <button class="button button-green" type="button" id="ver-carrito">Ver carrito</button>
    </div>
  `);
  onButton('#volver-catalogo', () => dialog.close());
  onButton('#ver-carrito', showCart);
}

function renderCart(notice = '') {
  const gift = giftIndex.get(session.giftId);
  renderPanel(`
    <h2 id="ventana-titulo" tabindex="-1">Tu carrito</h2>
    ${gift ? `<h3 class="cart-gift-title">${gift.title}</h3>
      ${gallery(gift, 'dialog-gallery', true)}
      <p class="dialog-text">Tu elección está registrada.</p>`
      : '<p class="dialog-text">Aquí verás tu obsequio después de confirmar tu elección.</p>'}
    <p class="form-error status-message" role="alert"></p>
    <div class="dialog-actions">
      <button class="button button-outline" type="button" id="cerrar-carrito">Cerrar carrito</button>
      ${gift ? '<button class="button button-green" type="button" id="cambiar">Cambiar obsequio</button>' : ''}
      ${session.authenticated ? '<button class="button button-outline" type="button" id="salir">Cerrar sesión</button>'
      : '<button class="button button-green" type="button" id="identificarme">Identificarme</button>'}
    </div>
  `);
  const message = panel.querySelector('[role="alert"]');
  message.textContent = notice;
  onButton('#cerrar-carrito', () => dialog.close());
  if (gift) {
    onButton('#cambiar', () => {
      changeNotice.hidden = false;
      selectedCategory = 'todos';
      opener = null;
      dialog.close();
      setCatalogOpen(true);
    });
  }
  if (session.authenticated) {
    onButton('#salir', async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      const result = await api({ action: 'logout' });
      if (result.ok) {
        setSession(unauthenticated);
        changeNotice.hidden = true;
      }
      if (!dialog.open || !button.isConnected) return;
      if (result.ok) renderCart();
      else {
        button.disabled = false;
        message.textContent = result.message;
      }
    });
  } else {
    onButton('#identificarme', () => showLogin());
  }
}

async function showCart() {
  renderPanel('<h2 id="ventana-titulo" tabindex="-1">Tu carrito</h2><p id="cargando-carrito" role="status">Consultando tu elección…</p>');
  const pending = panel.querySelector('#cargando-carrito');
  const result = await refreshSession();
  if (dialog.open && pending.isConnected) renderCart(result.ok ? '' : result.message);
}

function showGuide() {
  renderPanel(`
    <h2 id="ventana-titulo" tabindex="-1">Cómo elegir tu obsequio</h2>
    <ol class="guide-steps">
      <li>Explora el catálogo y pulsa <strong>Elegir este obsequio</strong>.</li>
      <li>Ingresa tu número de cédula.</li>
      <li>Confirma tu elección. Puedes consultarla o cambiarla desde el carrito.</li>
    </ol>
    <p class="dialog-text">La entrega se realizará personalmente en las oficinas del INEC en Quito. Corresponde a un regalo por persona.</p>
    <p class="dialog-text">Feliz Navidad les desea la ASO - INEC.</p>
    <button class="button button-green" type="button" id="cerrar-guia">Entendido</button>
  `);
  onButton('#cerrar-guia', () => dialog.close());
}

filters.innerHTML = categories.map(([key, label]) =>
  `<button class="filter" type="button" data-category="${key}" aria-pressed="false">${label}</button>`
).join('');

catalogToggle.addEventListener('click', () => setCatalogOpen(catalog.hidden));
document.querySelector('#cancelar-cambio').addEventListener('click', () => {
  changeNotice.hidden = true;
  catalogTitle.focus({ preventScroll: true });
});
filters.addEventListener('click', (event) => {
  const filter = event.target.closest('[data-category]');
  if (!filter) return;
  selectedCategory = filter.dataset.category;
  renderCatalog();
});
grid.addEventListener('click', (event) => {
  const button = event.target.closest('[data-gift]');
  if (button) showGift(giftIndex.get(Number(button.dataset.gift)));
});
document.querySelector('[data-open-guide]').addEventListener('click', showGuide);
cartButton.addEventListener('click', showCart);
dialog.querySelector('.dialog-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => opener?.focus({ preventScroll: true }));
refreshSession();
