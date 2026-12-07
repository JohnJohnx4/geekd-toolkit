document.querySelectorAll('input[type="number"]').forEach((input) => {
  input.placeholder = '0';
  if (!input.inputMode) input.inputMode = input.step === 'any' || Number(input.step || 1) % 1 !== 0 ? 'decimal' : 'numeric';
  if (input.value !== '' && Number(input.value) === 0) input.value = '';
});
document.addEventListener('focusin', (event) => {
  const input = event.target;
  if (input instanceof HTMLInputElement && input.type === 'number' && input.value !== '' && Number(input.value) === 0) input.value = '';
});
