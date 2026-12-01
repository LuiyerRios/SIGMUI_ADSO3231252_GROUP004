// HU-023 · El empleado confirma que el vehículo salió y libera el espacio
(() => {
  const page = document.getElementById('overduePage');
  if (!page) return;
  const feedback = document.getElementById('overdueFeedback');
  const show = (text, ok) => {
    feedback.className = `rounded-xl border px-4 py-3 text-sm font-medium ${ok ? 'border-success/40 bg-success/10 text-success' : 'border-danger/40 bg-danger/10 text-danger'}`;
    feedback.textContent = text;
    feedback.hidden = false;
  };
  page.addEventListener('click', async (event) => {
    const btn = event.target.closest('[data-release]');
    if (!btn) return;
    const { release: id, plate, space } = btn.dataset;
    if (!window.confirm(`Confirm that ${plate} left ${space}? The space will be free for other drivers.`)) return;
    btn.disabled = true;
    try {
      const response = await fetch(`/api/employee/sessions/${id}/release`, { method: 'POST' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'The space could not be released. Please try again.');
      document.querySelector(`[data-row="${id}"]`)?.remove();
      show(`✓ ${space} is free now (${plate}).`, true);
    } catch (err) {
      show(err.message, false);
      btn.disabled = false;
    }
  });
})();
