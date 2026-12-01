// HU-020 · Registro presencial: pestañas, validación de placa por tipo y envío a /api/staff/*
(() => {
  const root = document.getElementById('staffRegister');
  if (!root) return;

  const feedback = document.getElementById('staffFeedback');
  const tabs = root.querySelectorAll('[data-tab]');
  const panels = { account: document.getElementById('panelAccount'), temporary: document.getElementById('panelTemporary') };

  const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function showFeedback(html, type = 'success') {
    const styles = {
      success: 'border-success/40 bg-success/10 text-success',
      error: 'border-danger/40 bg-danger/10 text-danger',
      info: 'border-warning/40 bg-warning/10 text-ink'
    };
    feedback.className = `rounded-xl border px-4 py-3 text-sm font-medium ${styles[type]}`;
    feedback.innerHTML = html;
    feedback.hidden = false;
    feedback.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function selectTab(name) {
    tabs.forEach((tab) => {
      const on = tab.dataset.tab === name;
      tab.classList.toggle('active', on);
      tab.setAttribute('aria-selected', String(on));
    });
    Object.entries(panels).forEach(([key, panel]) => { panel.hidden = key !== name; });
    feedback.hidden = true;
  }
  tabs.forEach((tab) => tab.addEventListener('click', () => selectTab(tab.dataset.tab)));
  selectTab(root.dataset.initialTab === 'temporary' ? 'temporary' : 'account');

  // Misma regla de placa por tipo que el servidor (src/utils/vehicleTypes.js)
  const plateOk = (type, plate) => (type === 'Bicycle'
    ? /^[A-Z0-9]{4,12}$/.test(plate)
    : type === 'Motorcycle' || type === 'Other'
      ? /^[A-Z]{3}\d{2}[A-Z0-9]$/.test(plate)
      : /^[A-Z]{3}\d{3}$/.test(plate));

  root.querySelectorAll('form').forEach((form) => {
    const type = form.querySelector('[data-plate-type]');
    const plate = form.querySelector('[data-plate-input]');
    const label = form.querySelector('[data-plate-label]');
    const sync = () => {
      label.textContent = type.value === 'Bicycle' ? 'Bicycle serial' : 'Plate';
      plate.placeholder = type.value === 'Bicycle' ? 'SERIAL123' : type.value === 'Motorcycle' ? 'ABC12D' : 'ABC123';
    };
    type.addEventListener('change', sync);
    plate.addEventListener('input', () => { plate.value = plate.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
    form.addEventListener('reset', () => setTimeout(sync, 0));
    sync();
  });

  async function post(url, body) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'The request could not be completed. Please try again.');
    return data;
  }

  async function withBusy(form, task) {
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await task();
    } catch (err) {
      showFeedback(escapeHtml(err.message), 'error');
    } finally {
      button.disabled = false;
    }
  }

  // ----- Cuenta normal -----
  const accountForm = document.getElementById('accountForm');
  accountForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(accountForm));
    if (!data.fullName.trim() || !data.email.trim()) return showFeedback('Please complete the name and the email.', 'error');
    if (!plateOk(data.vehicleType, data.plate)) return showFeedback('License plate format not recognized.', 'error');
    if (data.channel !== 'email' && !data.phone.trim()) {
      return showFeedback('Enter the mobile number to send the link by SMS or WhatsApp.', 'error');
    }
    withBusy(accountForm, async () => {
      const result = await post('/api/staff/users', data);
      let html = `<i class="fas fa-circle-check mr-1"></i>${escapeHtml(result.message)}`;
      if (result.delivery && result.delivery.simulated && result.delivery.demoLink) {
        html += `<div class="mt-2 text-ink font-normal">Demo mode (Twilio not configured): <a class="underline font-semibold text-primary break-all" href="${escapeHtml(result.delivery.demoLink)}" target="_blank" rel="noopener">open the activation link</a></div>`;
      }
      showFeedback(html, result.delivery && result.delivery.failed ? 'info' : 'success');
      accountForm.reset();
    });
  });

  // ----- Usuario temporal -----
  const temporaryForm = document.getElementById('temporaryForm');
  const startNow = document.getElementById('startNow');
  const startFields = document.getElementById('startFields');
  const syncStart = () => {
    startFields.hidden = !startNow.checked;
    startFields.querySelectorAll('select').forEach((s) => { s.disabled = !startNow.checked; });
  };
  startNow.addEventListener('change', syncStart);
  temporaryForm.addEventListener('reset', () => setTimeout(() => { startNow.checked = true; syncStart(); hint.textContent = ''; }, 0));
  syncStart();

  // Si la placa ya fue de un temporal, se sugiere su celular; si es de un usuario registrado, se avisa
  const tempPlate = document.getElementById('tempPlate');
  const tempPhone = document.getElementById('tempPhone');
  const hint = document.getElementById('tempPlateHint');
  tempPlate.addEventListener('change', async () => {
    hint.textContent = '';
    if (tempPlate.value.length < 4) return;
    try {
      const response = await fetch(`/api/staff/temporary/${encodeURIComponent(tempPlate.value)}`);
      if (!response.ok) return;
      const data = await response.json();
      if (data.status === 'temporary') {
        hint.textContent = 'This plate was here before as a temporary user. Its account will be reactivated.';
        if (!tempPhone.value) tempPhone.value = data.phone;
      } else if (data.status === 'registered') {
        hint.textContent = 'This plate belongs to a registered user: they can park from their own account.';
      }
    } catch {
      // Sin conexión: el servidor valida al guardar
    }
  });

  temporaryForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(temporaryForm));
    if (!plateOk(data.vehicleType, data.plate)) return showFeedback('License plate format not recognized.', 'error');
    if (!data.phone.trim()) return showFeedback('Please enter a valid mobile number (for example 300 123 4567).', 'error');
    if (!startNow.checked) { delete data.zone; delete data.hours; data.notify = 'none'; }
    withBusy(temporaryForm, async () => {
      const result = await post('/api/staff/temporary', data);
      showFeedback(`<i class="fas fa-circle-check mr-1"></i>${escapeHtml(result.message)}`);
      temporaryForm.reset();
    });
  });
})();
