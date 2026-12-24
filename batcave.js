(() => {
  const INPUT_SELECTOR = 'input[placeholder*="Find a title to add" i]';
  // CSS selector matching ONE dropdown result. The default covers common autocomplete markup.
  const RESULT_SELECTOR = [
    '[role="option"]',
    '[class*="autocomplete" i] li', '[class*="autocomplete" i] > div',
    '[class*="suggest" i] li', '[class*="suggest" i] > div', '[class*="suggest" i] > a',
    '[class*="dropdown" i] li', '[class*="dropdown" i] > div', '[class*="dropdown" i] > a',
    '[class*="result" i] li', '[class*="result" i] > div', '[class*="result" i] > a',
  ].join(',');
  const WAIT_MS = 2000;
  const SETTLE_MS = 300;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // ---- matching ----

  const normalizeSeries = (s) => s
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\bvol(?:ume|\.)?\s*\d+/g, ' ')
    .replace(/\bannual\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^the /, '');

  // "001" -> "1", while "1.1" stays distinct from "1".
  const normalizeIssue = (s) => s.toLowerCase().replace(/^(-?)0+(?=\d)/, '$1');

  function parseResult(text) {
    const flat = text.replace(/\s+/g, ' ').trim();
    const year = flat.match(/\(\s*((?:19|20)\d{2})\b[^)]*\)/);
    const noParens = flat.replace(/\([^)]*\)/g, ' ');
    const issue = noParens.match(/#\s*(-?\d+(?:\.\d+)?[a-z]?|½)|\bannual\s+(\d+)\b/i);
    if (!issue) return null;
    const end = issue[1] ? issue.index : issue.index + 'annual'.length;
    return {
      series: noParens.slice(0, end),
      year: year ? year[1] : '',
      issue: issue[1] || issue[2],
    };
  }

  // Returns the one confident match, or null when there is none or it is ambiguous.
  function pickMatch(wanted, elements) {
    const annual = /\bannual\b/i;
    const matches = elements.filter((el) => {
      const found = parseResult(el.textContent);
      return found
        && annual.test(found.series) === annual.test(wanted.series)
        && normalizeSeries(found.series) === normalizeSeries(wanted.series)
        && normalizeIssue(found.issue) === normalizeIssue(wanted.issue)
        && (!wanted.year || !found.year || found.year === wanted.year);
    });
    // Nested wrappers of one result count once: keep the innermost.
    const inner = matches.filter((el) => !matches.some((other) => other !== el && el.contains(other)));
    const exactYear = inner.filter((el) => wanted.year && parseResult(el.textContent).year === wanted.year);
    const best = exactYear.length ? exactYear : inner;
    return best.length === 1 ? best[0] : null;
  }

  // ---- page interaction ----

  const isVisible = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const visibleResults = () => [...document.querySelectorAll(RESULT_SELECTOR)].filter(isVisible);

  function type(input, value) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    input.focus();
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
  }

  async function search(input, query, wanted) {
    type(input, '');
    await sleep(SETTLE_MS);
    // Anything already on screen is page content, not a result of this query.
    const before = new Map(visibleResults().map((el) => [el, el.textContent]));
    type(input, query);

    const start = Date.now();
    let last = '';
    let changedAt = start;
    let fresh = [];
    while (Date.now() - start < WAIT_MS) {
      await sleep(100);
      fresh = visibleResults().filter((el) => before.get(el) !== el.textContent);
      const signature = fresh.map((el) => el.textContent).join('|');
      if (signature !== last) {
        last = signature;
        changedAt = Date.now();
      } else if (fresh.length && Date.now() - changedAt >= SETTLE_MS && pickMatch(wanted, fresh)) {
        break;
      }
    }
    return pickMatch(wanted, fresh);
  }

  async function addIssue(item) {
    const queries = [`${item.series} #${item.issue}`, item.series];
    for (const query of queries) {
      const input = document.querySelector(INPUT_SELECTOR); // re-query: the page may re-render it
      if (!input) return false;
      const match = await search(input, query, item);
      if (!match) continue;
      const target = match.querySelector('button, a, [role="button"]') || match;
      target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      target.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      target.click();
      await sleep(800);
      return true;
    }
    return false;
  }

  // ---- UI ----

  let running = false;

  async function run(button, report) {
    const { queue = [] } = await chrome.storage.local.get('queue');
    running = true;
    button.disabled = true;
    report.textContent = '';
    let added = 0;
    const notFound = [];
    try {
      for (const [index, item] of queue.entries()) {
        button.textContent = `Adding ${index + 1}/${queue.length}...`;
        if (await addIssue(item)) added++;
        else notFound.push(item);
      }
      const input = document.querySelector(INPUT_SELECTOR);
      if (input) type(input, '');
    } finally {
      running = false;
      button.disabled = false;
      button.textContent = `Auto-Add (${queue.length})`;
      const lines = [`Added ${added} of ${queue.length}.`];
      if (notFound.length) lines.push('Not found, add manually:', ...notFound.map((i) => `- ${i.raw}`));
      report.textContent = lines.join('\n');
    }
  }

  async function refresh() {
    if (running) return;
    const input = document.querySelector(INPUT_SELECTOR);
    const { queue = [] } = await chrome.storage.local.get('queue');
    let box = document.getElementById('cob-box');
    if (!input || !queue.length) {
      box?.remove();
      return;
    }
    if (!box) {
      box = document.createElement('div');
      box.id = 'cob-box';
      const button = document.createElement('button');
      button.type = 'button';
      button.style.cssText = 'margin:4px 0;padding:6px 12px;cursor:pointer;color:#000;background:#ffd54a;border:1px solid #000;border-radius:4px';
      const report = document.createElement('div');
      report.style.cssText = 'white-space:pre-wrap;max-height:200px;overflow:auto';
      button.addEventListener('click', () => run(button, report));
      box.append(button, report);
      input.after(box);
    }
    const label = `Auto-Add (${queue.length})`;
    const button = box.querySelector('button');
    if (button.textContent !== label) button.textContent = label; // avoid re-triggering the observer
  }

  let timer;
  new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(refresh, 300);
  }).observe(document.body, { childList: true, subtree: true });
  chrome.storage.onChanged.addListener(refresh);
  refresh();
})();
