// public/js/HU-000.js
// HU-000 · Home de Tech Parking.
// El mapa es real (OpenStreetMap) con parqueaderos ficticios y espacios libres reales
// (/api/public/zones). El simulador y el resto de la página siguen siendo una demo.

(() => {
  const RATE_PER_HOUR = Number(document.body.dataset.rate) || 2000;
  const START_MINUTES = 8 * 60; // la demo siempre arranca a las 8:00 AM
  const REMINDER_BEFORE = 10;   // aviso 10 minutos antes de terminar
  const RING_LENGTH = 565.5;    // 2 · π · 90
  const RING_MAX_MINUTES = 24 * 60; // el anillo se llena con 24 h

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  const formatCop = (value) => `$${Math.round(value).toLocaleString('es-CO')}`;

  // ---------- Aviso flotante ----------
  const toast = $('#demoToast');
  let toastTimer;
  const showToast = (message) => {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.remove('opacity-0', 'translate-y-2');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.add('opacity-0', 'translate-y-2'), 2600);
  };

  // ---------- Menú móvil ----------
  const menuButton = $('#menuButton');
  const mobileMenu = $('#mobileMenu');
  const setMenu = (open) => {
    if (!menuButton || !mobileMenu) return;
    menuButton.setAttribute('aria-expanded', String(open));
    menuButton.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    $('[data-menu-icon="open"]', menuButton).classList.toggle('hidden', open);
    $('[data-menu-icon="close"]', menuButton).classList.toggle('hidden', !open);
    mobileMenu.classList.toggle('opacity-0', !open);
    mobileMenu.classList.toggle('-translate-y-2', !open);
    mobileMenu.classList.toggle('pointer-events-none', !open);
  };
  menuButton?.addEventListener('click', () => setMenu(menuButton.getAttribute('aria-expanded') !== 'true'));
  $$('[data-menu-link]').forEach((link) => link.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });

  // ---------- Navegación activa (escritorio) ----------
  const navLinks = $$('[data-nav-link]');
  const setActiveNav = (hash) => {
    navLinks.forEach((link) => {
      const active = link.getAttribute('href') === hash;
      link.classList.toggle('bg-tp-pale', active);
      link.classList.toggle('text-tp-blue', active);
      link.classList.toggle('text-tp-navy', !active);
    });
  };
  if ('IntersectionObserver' in window && navLinks.length) {
    const sections = navLinks.map((l) => $(l.getAttribute('href'))).filter(Boolean);
    const spy = new IntersectionObserver((entries) => {
      entries.forEach((entry) => { if (entry.isIntersecting) setActiveNav(`#${entry.target.id}`); });
    }, { rootMargin: '-45% 0px -50% 0px' });
    sections.forEach((s) => spy.observe(s));
  }

  // ---------- Mapa real (OpenStreetMap + Leaflet) ----------
  // Parqueaderos ficticios de Pereira y Dosquebradas; los espacios libres son los reales de cada zona.
  // Al elegir uno y el tiempo, "Park here" lleva al registro (/signup?zone=A&hours=2) y, después de
  // verificar la cuenta e iniciar sesión, se abre "Start parking" con esa zona y ese tiempo.
  const panel = $('#zonePanel');
  const mapEl = $('#landingMap');
  const parkButton = $('#navigateButton');
  const signInLink = $('#parkSignIn');
  const badgeStyles = {
    plenty: { text: 'Plenty of space', cls: 'bg-[#dcfce7] text-[#166534]', dot: 'bg-[#16a34a]' },
    few: { text: 'Filling up', cls: 'bg-[#ffedd5] text-[#9a3412]', dot: 'bg-[#ea580c]' },
    full: { text: 'Full', cls: 'bg-[#fee2e2] text-[#991b1b]', dot: 'bg-[#b91c1c]' },
    closed: { text: 'Closed now', cls: 'bg-[#e5e7eb] text-[#374151]', dot: 'bg-[#6b7280]' }
  };
  const allBadgeClasses = Object.values(badgeStyles).flatMap((b) => b.cls.split(' '));
  const statusOf = (lot) => (!lot.isOpen ? 'closed' : lot.free === 0 ? 'full' : lot.free <= 5 ? 'few' : 'plenty');
  let lots = [];
  let markersByZone = {};
  let selected = null;
  let hours = 1;
  let map = null;

  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Marcador compacto (P + espacios libres); el seleccionado se pinta oscuro y su nombre sale en el panel
  const markerIcon = (lot, active) => window.L.divIcon({
    className: '',
    // Tamaño fijo: la caja clicable coincide con lo que se ve (no tapa a los marcadores vecinos)
    iconSize: [92, 50],
    iconAnchor: [46, 50],
    html: `<div class="flex size-full flex-col items-center justify-end gap-1 cursor-pointer">
      <span class="flex items-center gap-1.5 whitespace-nowrap rounded-[10px] px-2 py-1 text-xs font-semibold shadow-md ${active ? 'bg-tp-navy text-white' : 'bg-white text-tp-navy'}">
        <span class="grid size-5 place-items-center rounded-md text-[11px] font-bold text-white ${badgeStyles[statusOf(lot)].dot}">P</span>${lot.isOpen ? `${lot.free} free` : 'closed'}</span>
      <span class="size-4 rounded-full border-[3px] border-white shadow ${badgeStyles[statusOf(lot)].dot} ${active ? 'tp-pulse' : ''}"></span>
    </div>`
  });

  const estimate = (lot) => {
    if (!lot) return '–';
    // Igual que el servidor: 12 h = 75 % de 24 h; por horas nunca más que el día
    const total = hours === 24 ? lot.ratePerDay
      : hours === 12 && lot.ratePerDay ? Math.round(lot.ratePerDay * 0.75 / 100) * 100
        : Math.min(lot.ratePerHour * hours, lot.ratePerDay || Infinity);
    return `${formatCop(total)} COP`;
  };

  const updateParkLinks = () => {
    if (!parkButton || !selected) return;
    const query = `?zone=${selected.zone}&hours=${hours}`;
    const blocked = !selected.isOpen || selected.free === 0;
    parkButton.href = `/signup${query}`;
    if (blocked) parkButton.setAttribute('aria-disabled', 'true');
    else parkButton.removeAttribute('aria-disabled');
    if (signInLink) signInLink.href = `/login${query}`;
    $('[data-navigate-label]', panel).textContent = blocked
      ? (selected.isOpen ? 'No free spaces right now' : 'Closed right now')
      : `Park here · ${hours} h`;
    $('[data-zone-estimate]', panel).textContent = estimate(selected);
  };

  const selectLot = (zone, { fly = false } = {}) => {
    const lot = lots.find((l) => l.zone === zone);
    if (!lot || !panel) return;
    selected = lot;
    Object.entries(markersByZone).forEach(([code, marker]) => {
      const item = lots.find((l) => l.zone === code);
      marker.setIcon(markerIcon(item, code === zone));
      marker.setZIndexOffset(code === zone ? 1000 : 0);
    });
    if (fly && map) map.flyTo([lot.lat, lot.lng], 16, { duration: 0.6 });

    panel.classList.add('opacity-60');
    setTimeout(() => panel.classList.remove('opacity-60'), 150);
    $('[data-zone-code]', panel).textContent = ` · ZONE ${lot.zone}`;
    $('[data-zone-name]', panel).textContent = lot.name;
    $('[data-zone-address]', panel).textContent = `${lot.address} · ${lot.city}`;
    $('[data-zone-free]', panel).textContent = lot.isOpen ? lot.free : 0;
    $('[data-zone-class]', panel).textContent = lot.classLabel;
    $('[data-zone-rate]', panel).textContent = `${formatCop(lot.ratePerHour)} / h`;
    $('[data-zone-hours]', panel).textContent = lot.scheduleText;
    const status = statusOf(lot);
    const badge = $('[data-zone-badge]', panel);
    badge.classList.remove(...allBadgeClasses);
    badge.classList.add(...badgeStyles[status].cls.split(' '));
    badge.textContent = badgeStyles[status].text;
    $('[data-zone-tip]', panel).textContent = {
      plenty: 'Good pick: plenty of room right now. Choose your time and park.',
      few: 'Only a few spaces left. Go now or pick another parking lot.',
      full: 'No free spaces right now. Try a nearby parking lot.',
      closed: `This parking lot is closed now. Service hours: ${lot.scheduleText}.`
    }[status];
    updateParkLinks();
  };

  // Tiempo elegido
  $('#durationChips')?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-hours]');
    if (!chip) return;
    hours = Number(chip.dataset.hours);
    $$('[data-hours]').forEach((c) => {
      const on = c === chip;
      c.setAttribute('aria-checked', String(on));
      c.classList.toggle('border-tp-blue', on);
      c.classList.toggle('bg-tp-pale', on);
      c.classList.toggle('text-tp-blue', on);
      c.classList.toggle('border-tp-line', !on);
      c.classList.toggle('bg-white', !on);
      c.classList.toggle('text-tp-navy', !on);
    });
    updateParkLinks();
  });

  // Buscador: por nombre, dirección o ciudad; si no hay coincidencia, el que tenga más espacios
  $('#searchForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!lots.length) return;
    const text = $('#destination').value.trim().toLowerCase();
    const normalize = (v) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const match = text && lots.find((l) => normalize(`${l.name} ${l.address} ${l.city}`).includes(normalize(text)));
    const best = match || [...lots].filter((l) => l.isOpen).sort((a, b) => b.free - a.free)[0] || lots[0];
    selectLot(best.zone, { fly: true });
    showToast(match ? `${best.name}: ${best.free} free spaces.` : `No parking lot found for "${text}". ${best.name} has the most free spaces.`);
  });

  async function loadLots() {
    try {
      const response = await fetch('/api/public/zones', { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error();
      lots = (await response.json()).lots || [];
    } catch {
      $('[data-zone-name]', panel).textContent = 'Live availability unavailable';
      $('[data-zone-tip]', panel).textContent = 'We could not load the parking lots. Please try again in a moment.';
      parkButton?.setAttribute('aria-disabled', 'true');
      return;
    }
    if (!lots.length) return;

    // Cuadro que cubre Pereira y Dosquebradas
    const bounds = window.L.latLngBounds(lots.map((l) => [l.lat, l.lng]));
    lots.forEach((lot) => {
      const marker = window.L.marker([lot.lat, lot.lng], { icon: markerIcon(lot, false), keyboard: true, title: lot.name })
        .addTo(map)
        .on('click', () => selectLot(lot.zone));
      markersByZone[lot.zone] = marker;
    });
    // En pantallas angostas se centra en el centro de Pereira para que los marcadores no se tapen;
    // Dosquebradas queda a un desplazamiento (o con el buscador)
    if (mapEl.clientWidth < 640) map.setView([4.8112, -75.6935], 15);
    else map.fitBounds(bounds, { padding: [70, 40] });
    const firstOpen = lots.find((l) => l.isOpen && l.free > 0) || lots[0];
    selectLot(firstOpen.zone);
  }

  function initMap() {
    if (!mapEl || !window.L) {
      if (panel) $('[data-zone-tip]', panel).textContent = 'The map could not be loaded. Check your internet connection.';
      return;
    }
    map = window.L.map(mapEl, { scrollWheelZoom: false, zoomControl: true }).setView([4.8143, -75.6946], 14);
    window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);
    map.zoomControl.setPosition('bottomright');
    loadLots();
  }
  // Leaflet se carga con defer antes que este archivo
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initMap);
  else initMap();

  // ---------- Carrusel del día (móvil) ----------
  const carousel = $('#dayCarousel');
  const dots = $$('[data-dot-index]');
  const setDot = (index) => {
    dots.forEach((dot, i) => {
      const on = i === index;
      dot.classList.toggle('w-5', on);
      dot.classList.toggle('bg-tp-blue', on);
      dot.classList.toggle('w-[6px]', !on);
      dot.classList.toggle('bg-tp-border', !on);
    });
  };
  if (carousel) {
    const cards = $$('article', carousel);
    let ticking = false;
    carousel.addEventListener('scroll', () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const left = carousel.scrollLeft;
        let index = 0;
        cards.forEach((card, i) => { if (Math.abs(card.offsetLeft - carousel.offsetLeft - 20 - left) < Math.abs(cards[index].offsetLeft - carousel.offsetLeft - 20 - left)) index = i; });
        if (left + carousel.clientWidth >= carousel.scrollWidth - 2) index = cards.length - 1;
        setDot(index);
        ticking = false;
      });
    }, { passive: true });
    dots.forEach((dot) => dot.addEventListener('click', () => {
      const card = cards[Number(dot.dataset.dotIndex)];
      carousel.scrollTo({ left: card.offsetLeft - carousel.offsetLeft - 20, behavior: 'smooth' });
    }));
  }

  // ---------- Simulador de duración ----------
  const formatClock = (minutes) => {
    const nextDay = minutes >= 24 * 60 ? 'Tomorrow ' : '';
    const h24 = Math.floor(minutes / 60) % 24;
    const m = minutes % 60;
    const h12 = h24 % 12 || 12;
    return `${nextDay}${h12}:${String(m).padStart(2, '0')} ${h24 < 12 ? 'AM' : 'PM'}`;
  };
  const formatDuration = (minutes) => {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    if (!h) return `${m} min`;
    return m ? `${h} h ${m}` : `${h} h`;
  };
  const ring = $('#simRing');
  const durationButtons = $$('#durationButtons [data-minutes]');
  const setDuration = (minutes) => {
    durationButtons.forEach((btn) => {
      const on = Number(btn.dataset.minutes) === minutes;
      btn.setAttribute('aria-checked', String(on));
      btn.classList.toggle('bg-white', on);
      btn.classList.toggle('text-tp-navy', on);
      btn.classList.toggle('border-white', on);
      btn.classList.toggle('text-white', !on);
      btn.classList.toggle('border-white/35', !on);
      btn.classList.toggle('hover:border-white/70', !on);
    });
    const end = START_MINUTES + minutes;
    $('[data-sim="start"]').textContent = formatClock(START_MINUTES);
    $('[data-sim="reminder"]').textContent = formatClock(Math.max(START_MINUTES, end - REMINDER_BEFORE));
    $('[data-sim="end"]').textContent = formatClock(end);
    $('[data-sim="duration"]').textContent = formatDuration(minutes);
    // Igual que el servidor: 24 h = 10 × la hora, 12 h = 75 % de 24 h, por horas nunca más que el día
    const day = RATE_PER_HOUR * 10;
    const hours = minutes / 60;
    const cost = hours === 12 ? Math.round(day * 0.75 / 100) * 100 : Math.min(RATE_PER_HOUR * hours, day);
    $('[data-sim="cost"]').textContent = `${formatCop(RATE_PER_HOUR)} / h · total ${formatCop(cost)}`;
    if (ring) ring.style.strokeDashoffset = String(RING_LENGTH * (1 - Math.min(minutes, RING_MAX_MINUTES) / RING_MAX_MINUTES));
  };
  durationButtons.forEach((btn) => btn.addEventListener('click', () => setDuration(Number(btn.dataset.minutes))));
  // Flechas del teclado dentro del grupo de tiempos
  $('#durationButtons')?.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const i = durationButtons.findIndex((b) => b.getAttribute('aria-checked') === 'true');
    const next = durationButtons[(i + (e.key === 'ArrowRight' ? 1 : -1) + durationButtons.length) % durationButtons.length];
    next.focus();
    setDuration(Number(next.dataset.minutes));
  });

  // ---------- Comparación (pestañas móviles) ----------
  const compareTabs = $$('[data-compare-tab]');
  compareTabs.forEach((tab) => tab.addEventListener('click', () => {
    const which = tab.dataset.compareTab;
    compareTabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.classList.toggle('bg-white', on);
    });
    $$('[data-compare-card]').forEach((card) => card.classList.toggle('hidden', card.dataset.compareCard !== which));
  }));

  // ---------- Garaje ----------
  const plates = $$('[data-plate]');
  plates.forEach((plate) => plate.addEventListener('click', () => {
    plates.forEach((p) => {
      const on = p === plate;
      p.setAttribute('aria-pressed', String(on));
      p.classList.toggle('border-2', on);
      p.classList.toggle('border-tp-blue', on);
      p.classList.toggle('bg-tp-pale', on);
      p.classList.toggle('border-0', !on);
      p.classList.toggle('border-transparent', !on);
      p.classList.toggle('bg-tp-tile', !on);
      const state = $('[data-plate-state]', p);
      state.textContent = on ? 'Active' : 'Saved';
      state.classList.toggle('font-semibold', on);
      state.classList.toggle('text-tp-blue', on);
      state.classList.toggle('text-tp-soft', !on);
    });
  }));

  // ---------- Alerta ----------
  const alertBadge = $('#alertBadge');
  let extended = false;
  alertBadge?.addEventListener('click', () => {
    extended = !extended;
    $('[data-alert-text]', alertBadge).textContent = extended ? 'Extended +30 min' : '10 min left';
    $('[data-alert-extra]', alertBadge).textContent = extended ? ' · Undo?' : ' · Extend?';
    alertBadge.classList.toggle('bg-[#fff7ed]', !extended);
    alertBadge.classList.toggle('text-[#9a3412]', !extended);
    alertBadge.classList.toggle('bg-[#dcfce7]', extended);
    alertBadge.classList.toggle('text-[#166534]', extended);
  });

  // ---------- Enlaces del pie (aún sin página) ----------
  $$('[data-demo-link]').forEach((link) => link.addEventListener('click', (e) => {
    e.preventDefault();
    showToast(`${link.textContent.trim()} page coming soon.`);
  }));
})();
