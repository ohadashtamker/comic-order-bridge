(() => {
  // Rows look like: <li class="issue"> <span class="issue-title">Fantastic Four Vol. 4 #5AU</span>
  // <span class="year">(2013)</span>. Member-only lists are built the same way once they unlock.
  const ROW_SELECTOR = 'ol.issues li.issue';
  const BUTTON_ID = 'cob-send';

  const clean = (s) => s.replace(/\s+/g, ' ').trim();

  function parseRow(row) {
    // The first text node only: a hidden "(limited series)" may follow the title.
    const raw = clean(row.querySelector('.issue-title')?.firstChild?.textContent || '');
    const match = raw.match(/^(.+?)\s*#\s*(\S+)$/);
    if (!match) return null;
    const series = clean(match[1].replace(/\bVol\.\s*\d+/i, ''));
    const year = row.querySelector('.year')?.textContent.match(/\d{4}/)?.[0] || '';
    return { raw, series, year, lastYear: year, issue: match[2] };
  }

  async function send(button) {
    // Follow the page's "Essential issues only" switch.
    const essential = document.querySelector('[data-essential-toggle]')?.checked;
    const rows = [...document.querySelectorAll(ROW_SELECTOR)]
      .filter((row) => !essential || row.hasAttribute('data-essential'));
    const queue = rows.map(parseRow).filter(Boolean);
    const skipped = rows.length - queue.length;
    if (!queue.length) {
      button.textContent = 'No issues found';
    } else {
      const heading = document.querySelector('h1')?.firstChild?.textContent || document.title;
      try {
        await chrome.storage.local.set({ queue, queueTitle: clean(heading) });
        button.textContent = `Saved ${queue.length} issue${queue.length === 1 ? '' : 's'}`
          + (skipped ? ` (${skipped} skipped, no number)` : '');
      } catch (error) {
        console.error('comic-order-bridge:', error);
        button.textContent = 'Save failed, reload the page';
      }
    }
    setTimeout(() => (button.textContent = 'Send to BatCave'), 3000);
  }

  function inject() {
    if (document.getElementById(BUTTON_ID)) return;
    const list = document.querySelector(ROW_SELECTOR)?.closest('ol');
    if (!list) return;
    const button = document.createElement('button');
    button.id = BUTTON_ID;
    button.type = 'button';
    button.textContent = 'Send to BatCave';
    button.style.cssText = 'display:block;margin:8px;padding:6px 12px;cursor:pointer;color:#000;background:#ffd54a;border:1px solid #000;border-radius:4px';
    button.addEventListener('click', () => send(button));
    list.before(button);
  }

  // Member-only lists appear after the page has loaded.
  let timer;
  new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(inject, 300);
  }).observe(document.body, { childList: true, subtree: true });
  inject();
})();
