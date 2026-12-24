(() => {
  // CSS selector matching ONE issue row. Leave empty to auto-detect rows by text.
  const ROW_SELECTOR = '';
  const BUTTON_ID = 'cob-send';

  const ISSUE_RE = /#\s*(-?\d+(?:\.\d+)?[A-Za-z]?|½)|\bAnnual\s+(\d+)\b/i;
  const YEAR_RE = /\(\s*((?:19|20)\d{2})\b[^)]*\)|\b(?:19|20)\d{2}\b(?=\s*$)/;

  const clean = (s) => s.replace(/\s+/g, ' ').trim();

  function parseIssue(text) {
    const raw = clean(text).replace(/^\d+[.)]\s+/, '');
    const match = raw.match(ISSUE_RE);
    if (!match) return null;
    // "X-Men Annual 2": keep "Annual" as part of the series name.
    const end = match[1] ? match.index : match.index + 'Annual'.length;
    const series = clean(
      raw.slice(0, end)
        .replace(/\([^)]*\)/g, '')
        .replace(/\bvol(?:ume|\.)?\s*\d+/i, '')
    ).replace(/[\s:,\-–]+$/, '');
    if (!series) return null;
    const year = raw.match(YEAR_RE);
    return { raw, series, year: year ? year[1] || year[0] : '', issue: match[1] || match[2] };
  }

  // Innermost elements whose text reads as a single issue.
  function findRows() {
    if (ROW_SELECTOR) return [...document.querySelectorAll(ROW_SELECTOR)];
    const isIssue = (el) => {
      const text = el.textContent;
      return text.length < 200 && (text.match(/#/g) || []).length <= 1 && parseIssue(text) !== null;
    };
    const matches = [...document.body.querySelectorAll('li, tr, td, div, p, a, span, h2, h3, h4, h5')]
      .filter((el) => el.id !== BUTTON_ID && !el.closest('nav, header, footer') && isIssue(el));
    const set = new Set(matches);
    const outer = new Set();
    for (const el of matches) {
      for (let p = el.parentElement; p; p = p.parentElement) if (set.has(p)) outer.add(p);
    }
    return matches.filter((el) => !outer.has(el));
  }

  function parseRows() {
    const seen = new Set();
    const issues = [];
    for (const row of findRows()) {
      const item = parseIssue(row.textContent);
      if (!item) continue;
      // The year may sit in a sibling element of the title.
      for (let p = row.parentElement; !item.year && p && p.textContent.length < 250; p = p.parentElement) {
        if ((p.textContent.match(/#/g) || []).length > 1) break;
        item.year = p.textContent.match(/\(\s*((?:19|20)\d{2})\b/)?.[1] || '';
      }
      const key = `${item.series}|${item.year}|${item.issue}`.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        issues.push(item);
      }
    }
    return issues;
  }

  async function send(button) {
    const queue = parseRows();
    if (!queue.length) {
      button.textContent = 'No issues found';
    } else {
      const heading = document.querySelector('h1')?.textContent || document.title;
      try {
        await chrome.storage.local.set({ queue, queueTitle: clean(heading) });
        button.textContent = `Saved ${queue.length} issue${queue.length === 1 ? '' : 's'}`;
      } catch (error) {
        console.error('comic-order-bridge:', error);
        button.textContent = 'Save failed, reload the page';
      }
    }
    setTimeout(() => (button.textContent = 'Send to BatCave'), 3000);
  }

  function inject() {
    if (document.getElementById(BUTTON_ID)) return;
    const rows = findRows();
    if (rows.length < 2) return;
    const first = rows[0];
    const list = first.closest('table, ul, ol') || first.parentElement;

    const button = document.createElement('button');
    button.id = BUTTON_ID;
    button.type = 'button';
    button.textContent = 'Send to BatCave';
    button.style.cssText = 'display:block;margin:8px 0;padding:6px 12px;cursor:pointer;color:#000;background:#ffd54a;border:1px solid #000;border-radius:4px';
    button.addEventListener('click', () => send(button));
    list.before(button);
  }

  // The list may render after page load or change on in-app navigation.
  let timer;
  new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(inject, 300);
  }).observe(document.body, { childList: true, subtree: true });
  inject();
})();
