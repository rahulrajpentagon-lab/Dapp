const categories = [
  ['suspected_underage', 'Suspected underage user'],
  ['child_grooming', 'Child grooming'],
  ['child_exploitation', 'Child sexual abuse and exploitation'],
  ['inappropriate_content', 'Inappropriate content'],
];

export function openReport(send, onReported, messageId) {
  if (document.querySelector('.ix-safety-dialog')) return;
  if (!document.querySelector('link[href="/css/child-safety.css"]')) {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/css/child-safety.css';
    document.head.append(css);
  }
  const dialog = document.createElement('dialog');
  dialog.className = 'ix-safety-dialog';
  dialog.setAttribute('aria-labelledby', 'ix-report-heading');
  dialog.innerHTML = '<form><h2 id="ix-report-heading"></h2><label>Reason <select name="reason" required><option value="">Choose a reason</option></select></label><label>Details (optional) <textarea name="details" maxlength="1000"></textarea></label><p>Do not attach, download, or share suspected child sexual abuse material.</p><p role="status"></p><footer><button type="button">Cancel</button><button type="submit">Submit report</button></footer></form>';
  const form = dialog.querySelector('form');
  const status = dialog.querySelector('[role="status"]');
  const heading = dialog.querySelector('h2');
  const cancel = dialog.querySelector('button[type="button"]');
  const submit = dialog.querySelector('button[type="submit"]');
  heading.textContent = messageId ? 'Report message' : 'Report member';
  for (const [value, label] of categories) {
    form.elements.reason.add(new Option(label, value));
  }
  cancel.onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.addEventListener('cancel', (event) => {
    if (submit.disabled) event.preventDefault();
  });
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    const data = new FormData(form);
    submit.disabled = cancel.disabled = true;
    status.textContent = 'Sending report…';
    try {
      const result = await send({
        reason: data.get('reason'),
        details: String(data.get('details') || '').trim(),
        messageId,
      });
      status.textContent = result.reference ? 'Report #' + result.reference + ' submitted.' : 'Report submitted.';
    } catch {
      status.textContent = 'Could not send the report. Try again or email info@ixoya.com.';
      submit.disabled = cancel.disabled = false;
      return;
    }
    onReported?.();
    cancel.disabled = false;
    cancel.textContent = 'Done';
    submit.hidden = true;
  };
  document.body.append(dialog);
  dialog.showModal();
}
