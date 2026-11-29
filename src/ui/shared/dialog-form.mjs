let nextFieldWarningId = 0;

export function setDialogError(dialog, error) {
  const feedback = dialog.querySelector('.form-error');
  feedback.textContent = error?.message || '';
  feedback.hidden = !error;
}

export function bindDialogForm(dialog, submit) {
  const form = dialog.querySelector('form');
  const submitButton = form.querySelector('[type="submit"]');
  const warning = document.createElement('span');
  warning.id = `field-warning-${++nextFieldWarningId}`;
  warning.className = 'field-warning warning-message';
  warning.setAttribute('role', 'alert');
  form.noValidate = true;

  let invalidField, previousInvalid, previousDescription;
  let pending = false;

  function clearFieldWarning() {
    if (!invalidField) return;
    for (const [attribute, previous] of [
      ['aria-invalid', previousInvalid],
      ['aria-describedby', previousDescription],
    ]) {
      if (previous === null) invalidField.removeAttribute(attribute);
      else invalidField.setAttribute(attribute, previous);
    }
    warning.remove();
    invalidField = null;
  }

  function showFieldWarning(field) {
    invalidField = field;
    previousInvalid = field.getAttribute('aria-invalid');
    previousDescription = field.getAttribute('aria-describedby');
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', [previousDescription, warning.id].filter(Boolean).join(' '));
    const label = field.closest('label') || field;
    (label.closest('.paired') || label).after(warning);
    warning.textContent = field.validationMessage;
    field.focus();
  }

  function updateFieldWarning() {
    if (!invalidField) return;
    if (!invalidField.willValidate || invalidField.validity.valid) clearFieldWarning();
    else warning.textContent = invalidField.validationMessage;
  }

  form.addEventListener('input', updateFieldWarning);
  form.addEventListener('change', updateFieldWarning);
  dialog.addEventListener('close', clearFieldWarning);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (pending) return;
    setDialogError(dialog, null);
    clearFieldWarning();
    const invalid = Array.from(form.elements).find((field) => field.willValidate && !field.validity.valid);
    if (invalid) {
      showFieldWarning(invalid);
      return;
    }
    pending = submitButton.disabled = true;
    try {
      await submit(form);
      dialog.close();
    } catch (error) {
      setDialogError(dialog, error);
    } finally {
      pending = submitButton.disabled = false;
    }
  });
  dialog.addEventListener('cancel', (event) => {
    if (pending) event.preventDefault();
  });
  for (const button of form.querySelectorAll('[data-close]')) {
    button.addEventListener('click', () => {
      if (!pending) dialog.close();
    });
  }
}
