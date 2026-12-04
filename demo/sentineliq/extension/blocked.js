(() => {
  const params = new URLSearchParams(location.search);
  const dest = params.get('url') || '';
  const verdict = params.get('verdict') || 'MALICIOUS';
  const risk = params.get('risk') || '';
  const cls = params.get('class') || '';
  const explanation = params.get('explanation') || '';
  const action = params.get('action') || '';

  const $ = (id) => document.getElementById(id);
  $('meta').textContent = [verdict, cls && `model class: ${cls}`, risk !== '' && `risk ${risk}`]
    .filter(Boolean)
    .join(' · ');
  $('dest').textContent = dest || '(unknown destination)';
  $('expl').textContent = explanation || 'The V3 URL model scored this address as malicious.';
  $('action').textContent = action || '';

  $('back').addEventListener('click', () => {
    if (history.length > 1) history.back();
    else location.href = 'https://www.google.com/';
  });

  const confirm = $('confirm');
  const go = $('go');
  let seconds = 5;
  let timer = null;

  function tick() {
    go.textContent = seconds > 0 ? `Proceed in ${seconds}…` : 'Proceed anyway';
    go.disabled = !(confirm.checked && seconds <= 0);
  }

  function startCountdown() {
    clearInterval(timer);
    seconds = 5;
    tick();
    timer = setInterval(() => {
      seconds -= 1;
      if (seconds <= 0) clearInterval(timer);
      tick();
    }, 1000);
  }

  confirm.addEventListener('change', () => {
    if (confirm.checked) startCountdown();
    else {
      clearInterval(timer);
      seconds = 5;
      tick();
    }
  });
  tick();

  go.addEventListener('click', async () => {
    if (go.disabled || !dest) return;
    go.disabled = true;
    const tab = await chrome.tabs.getCurrent().catch(() => null);
    chrome.runtime.sendMessage(
      { type: 'WHITELIST_AND_NAVIGATE', url: dest, tabId: tab?.id },
      (res) => {
        if (chrome.runtime.lastError || !res?.ok) {
          go.disabled = false;
          go.textContent = 'Could not allow — try again';
        }
      },
    );
  });
})();
