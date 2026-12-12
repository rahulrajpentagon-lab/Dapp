// Shared by the retained registration component and its recovery checks.
function ixoyaReadRegistrationDraft(storage, key, defaults, user, token, getSteps) {
  let draft = null;
  try { draft = JSON.parse(storage.getItem(key) || 'null'); } catch {}
  const email = typeof user?.email === 'string' ? user.email.trim().toLowerCase() : '';
  const authenticated = Boolean(token && email);
  const savedEmail = typeof draft?.form?.email === 'string' ? draft.form.email.trim().toLowerCase() : '';
  const form = {...defaults};
  if (draft?.form && (!authenticated || savedEmail === email)) {
    for (const [key, value] of Object.entries(draft.form)) {
      if (!(key in defaults)) continue;
      const initial = defaults[key];
      if (Array.isArray(initial)) {
        if (Array.isArray(value)) form[key] = value.filter(item => key === 'maskLayouts' ? item && typeof item === 'object' && !Array.isArray(item) : typeof item === 'string');
      } else if (initial === null) {
        if (value === null || typeof value === 'boolean' || typeof value === 'string') form[key] = value;
      } else if (typeof initial === 'object') {
        if (value && typeof value === 'object' && !Array.isArray(value)) form[key] = {...initial, ...value};
      } else if (typeof initial === typeof value && (typeof value !== 'number' || Number.isFinite(value))) form[key] = value;
    }
  }
  if (authenticated) form.email = email;
  const steps = getSteps(form.gender);
  const firstProfile = Math.max(0, steps.findIndex(step => step.key === 'gender'));
  let step = Number.isInteger(draft?.stepIndex) && (!authenticated || savedEmail === email) ? draft.stepIndex : 0;
  step = Math.min(Math.max(step, 0), Math.max(steps.length - 1, 0));
  if (authenticated) step = Math.max(firstProfile, step);
  else step = Math.min(step, savedEmail ? Math.max(0, steps.findIndex(item => item.key === 'code')) : 0);
  return {form, stepIndex: step, verifiedEmail: authenticated};
}

function ixoyaSaveRegistrationDraft(storage, key, draft) {
  // OTPs are credentials; the verified session, rather than a cached code, resumes onboarding.
  const payload = {form: draft.form, stepIndex: draft.stepIndex, verifiedEmail: Boolean(draft.verifiedEmail)};
  try { storage.setItem(key, JSON.stringify(payload)); return true; } catch {}
  // Large inline photos can exhaust localStorage. Preserve the remaining fields.
  try {
    storage.setItem(key, JSON.stringify({...payload, form: {...draft.form, photos: [], photosChoice: 'add'}}));
    return true;
  } catch { return false; }
}
