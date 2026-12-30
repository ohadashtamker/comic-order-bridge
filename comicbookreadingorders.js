(() => {
  // Rows look like: <li class="issue"> <span class="issue-title">Fantastic Four Vol. 4 #5AU</span>
  // <span class="year">(2013)</span>. Member-only lists are built the same way once they unlock.
  // <li class="evrow"> is a card linking to an event whose issues belong at that spot.
  const ROW_SELECTOR = 'ol.issues li.issue';
  const ALL_ROWS_SELECTOR = 'ol.issues li.issue, ol.issues li.evrow, ol.issues li.section';
  const BUTTON_ID = 'cob-send';

  const clean = (s) => s.replace(/\s+/g, ' ').trim();

  function parseIssue(title, yearText) {
    const raw = clean(title || '');
    const match = raw.match(/^(.+?)\s*#\s*(\S+)$/);
    if (!match) return null;
    const series = clean(match[1].replace(/\bVol\.\s*\d+/i, ''));
    const year = String(yearText || '').match(/\d{4}/)?.[0] || '';
    return { raw, series, year, lastYear: year, issue: match[2] };
  }

  // A page row as { title, year, essential }, a chapter { heading } or an event card { url, label }.
  function readRow(row) {
    if (row.matches('.section')) return { heading: clean(row.textContent) };
    if (row.matches('.evrow')) {
      const link = row.querySelector('.ev-main a[href]');
      return link ? { url: new URL(link.getAttribute('href'), location.href).href, label: clean(link.textContent) } : {};
    }
    return {
      // The first text node only: a hidden "(limited series)" may follow the title.
      title: row.querySelector('.issue-title')?.firstChild?.textContent,
      year: row.querySelector('.year')?.textContent,
      essential: row.hasAttribute('data-essential'),
    };
  }

  // The rows of another reading order, or null when this visitor cannot see them.
  async function loadEvent(url) {
    const response = await fetch(url);
    if (!response.ok) return null;
    const page = new DOMParser().parseFromString(await response.text(), 'text/html');
    const rows = [...page.querySelectorAll(ALL_ROWS_SELECTOR)];
    if (rows.length) return rows.map(readRow);
    // A member-only list: ask the site the same way its own page does. It refuses non-members.
    const slug = page.querySelector('[data-locked-order]')?.dataset.lockedOrder;
    if (!slug) return null;
    const answer = await fetch(`/api/orders/${encodeURIComponent(slug)}`);
    if (!answer.ok) return null;
    const { items } = await answer.json();
    return items.map((item) => {
      if (item.type === 'heading') return { heading: clean(item.text) };
      return item.event ? { url: new URL(item.url, location.href).href, label: item.label } : item;
    });
  }

  // Turns rows into queue entries, putting each event's issues where its card was.
  // `section` is the chapter the popup groups them under.
  async function collect(rows, essential, result, visited, section = '') {
    for (const row of rows) {
      if (row.heading) {
        section = row.heading;
      } else if (row.url) {
        if (visited.has(row.url)) continue;
        visited.add(row.url);
        const inner = await loadEvent(row.url).catch(() => null);
        if (inner) await collect(inner, essential, result, visited, row.label);
        else result.missing.push(row.label);
      } else if (!essential || row.essential) {
        const item = parseIssue(row.title, row.year);
        if (!item) result.skipped++;
        else if (!result.queue.some((other) => other.raw === item.raw && other.year === item.year)) {
          result.queue.push(section ? { ...item, section } : item);
        }
      }
    }
    return result;
  }

  async function send(button) {
    button.disabled = true;
    button.textContent = 'Reading the list...';
    // Follow the page's "Essential issues only" switch.
    const essential = document.querySelector('[data-essential-toggle]')?.checked;
    const rows = [...document.querySelectorAll(ALL_ROWS_SELECTOR)].map(readRow);
    let message = 'No issues found';
    try {
      const { queue, missing, skipped } = await collect(
        rows, essential, { queue: [], missing: [], skipped: 0 }, new Set([location.href]));
      if (queue.length) {
        const heading = document.querySelector('h1')?.firstChild?.textContent || document.title;
        await chrome.storage.local.set({ queue, queueTitle: clean(heading) });
        message = `Saved ${queue.length} issue${queue.length === 1 ? '' : 's'}`
          + (skipped ? ` (${skipped} skipped, no number)` : '')
          + (missing.length ? `. Events NOT included: ${missing.join(', ')}` : '');
      }
    } catch (error) {
      console.error('comic-order-bridge:', error);
      message = 'Save failed, reload the page';
    }
    button.textContent = message;
    button.disabled = false;
    // A warning about missing events stays until the next click.
    if (!message.includes('NOT included')) setTimeout(() => (button.textContent = 'Send to BatCave'), 3000);
  }

  function inject() {
    if (document.getElementById(BUTTON_ID)) return;
    const list = document.querySelector(ROW_SELECTOR)?.closest('ol');
    if (!list) return;
    const button = document.createElement('button');
    button.id = BUTTON_ID;
    button.type = 'button';
    button.textContent = 'Send to BatCave';
    button.style.cssText = 'display:block;margin:8px;padding:9px 16px;cursor:pointer;color:#14161c;background:#ffb02e;border:0;border-radius:8px;font:700 13px system-ui,sans-serif;box-shadow:0 2px 6px rgba(0,0,0,.35)';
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
