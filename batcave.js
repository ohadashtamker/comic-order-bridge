(() => {
  // The folder search returns whole series ("Superman (2023)"). Each result has an "Issues"
  // button that opens a filterable list. Labels seen there: "Superman (2023-) #19",
  // "Superman (2023-) #Annual 2026 - Year One Thousand", "Superman/Batman Issue #15",
  // "Superman/Batman _Annual 1".
  const INPUT_SELECTOR = 'input[placeholder*="Find a title to add" i]';
  const RESULTS_SELECTOR = '.folder-add__results';
  const ITEM_SELECTOR = '.folder-add__item';
  const COUNT_SELECTOR = '.folder-add__count'; // "Found: 30"
  const TITLE_SELECTOR = '.folder-add__link';
  const TOGGLE_SELECTOR = '.folder-issues__toggle';
  const FILTER_SELECTOR = '.folder-issues__filter';
  const ROW_SELECTOR = '.folder-issues__row';
  const ROW_TITLE_SELECTOR = '.folder-issues__title';
  const ROW_ADD_SELECTOR = '.folder-issues__add';
  const WAIT_MS = 6000;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // Polls until `read` returns something truthy, or gives up.
  async function waitFor(read, timeout = WAIT_MS) {
    const end = Date.now() + timeout;
    let value = read();
    while (!value && Date.now() < end) {
      await sleep(100);
      value = read();
    }
    return value;
  }

  // ---- matching ----

  // "Red Hood vs. The Joker" and "The Joker vs. Red Hood" are one title.
  const sortSides = (s) => s.replace(/(^|:\s*)([^:]+?)\s+vs\.?\s+([^:(]+)/i, (match, start, a, b) =>
    start + [a, b].map((side) => side.trim().replace(/^the /i, '').toLowerCase()).sort().join(' vs '));

  const normalizeSeries = (s) => sortSides(s)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\bvol(?:ume|\.)?\s*\d+/g, ' ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^the /, '');

  // "001" -> "1" and "5 AU" -> "5au", while "1.1" stays distinct from "1".
  const normalizeIssue = (s) => s.toLowerCase()
    .replace(/[\s.](?=[a-z])/g, '')
    .replace(/^(-?)0+(?=\d)/, '$1');

  // Tie-ins that batcave lists under the plain number ("#14AU" is "Issue #14"). Add only checked
  // ones: elsewhere "#5" and "#5 AU" can be different comics.
  const PLAIN_NUMBER = ['avengers assemble #14au', 'avengers assemble #15au'];

  // Where a queued issue may live on batcave, most specific first.
  function targets({ series, issue }) {
    // "Ultimate Comics Thor" is also known as "Ultimate Thor".
    const short = series.replace(/^(Ultimate) Comics /i, '$1 ');
    if (short !== series) {
      return [series, short].map((name) => ({ name, issue, annual: false }));
    }
    if (PLAIN_NUMBER.includes(`${series} #${issue}`.toLowerCase())) {
      return [issue, issue.replace(/au$/i, '')].map((number) => ({ name: series, issue: number, annual: false }));
    }
    const annual = series.match(/^(.*?)(?:\s+((?:19|20)\d{2}))?\s+Annual$/i);
    if (!annual) return [{ name: series, issue, annual: false }];
    const [, parent, annualYear] = annual;
    return [
      { name: series, issue, annual: false }, // the annual listed as its own title
      // "2025 Annual #1" may only match "_Annual 2025": "_Annual 1" could be another year's.
      { name: parent, issue: annualYear || issue, annual: true },
    ];
  }

  // A title's year is the year the series started; ours is the cover year. The series must have
  // started by then (+1 for early cover dates), and recently enough to have reached this issue.
  // Annuals are exempt from "recently enough": their numbers say nothing about the series' age.
  // Returns the series to try, best first.
  function pickSeries(name, wanted, annual, slack) {
    const last = +(wanted.lastYear || wanted.year);
    const earliest = annual ? 0 : wanted.year - Math.ceil((parseFloat(wanted.issue) || 1) / 12) - 1;
    const matches = [...document.querySelectorAll(ITEM_SELECTOR)].flatMap((item) => {
      const title = item.querySelector(TITLE_SELECTOR)?.textContent.trim().match(/^(.*?)\s*(?:\((\d{4})[^)]*\))?$/);
      if (!title || normalizeSeries(title[1]) !== normalizeSeries(name)) return [];
      const year = +title[2] || 0;
      const fits = !year || !wanted.year || (year >= earliest && year <= last + slack);
      return fits ? [{ item, year }] : [];
    });
    // Among relaunches that fit, take the most recent one that had started by the cover date.
    const started = matches.filter((m) => m.year <= last);
    const pool = started.length ? started : matches;
    const newestFirst = [...pool].sort((a, b) => b.year - a.year);
    if (!newestFirst.length || newestFirst[0].year === newestFirst[1]?.year) return []; // ambiguous
    // High numbers are often an older series' numbering ("Amazing Spider-Man #529" is in the
    // 1963 run, not the 1999 one), so older runs are tried too. Low numbers are not: too risky.
    const tries = parseFloat(wanted.issue) >= 100 ? newestFirst : newestFirst.slice(0, 1);
    return tries.map((m) => m.item);
  }

  function parseIssueLabel(label) {
    const text = label.replace(/\s+/g, ' ').trim()
      .replace(/\s*[([]([a-z]{2,3})[)\]]/gi, '$1') // "#4 (AU)" -> "#4AU"
      .replace(/\s*\((?:19|20)\d{2}[^)]*\)\s*$/, '') // trailing "(2013)"
      .replace(/\b(?:Issue\s+#?|No\.\s*)(?=\d)/i, '#') // "Issue 5", "No. 5"
      .replace(/#\s*1\/2\b/, '#½')
      .replace(/(\d[a-z]{0,3})(?:\s*:\s.*|\s+[-–—]\s.*)$/i, '$1'); // subtitle
    const annual = text.match(/[#_]\s*Annual\s*#?\s*(\d+)$/i);
    if (annual) return { annual: true, issue: annual[1] };
    const regular = text.match(/#\s*(-?\d+(?:\.\d+)?(?:[\s.]?[a-z]{1,3})?|½)$/i);
    return regular && { annual: false, issue: regular[1] };
  }

  // The "+ Add" button of the wanted issue inside an opened series.
  function findIssueButton(wrapper, target) {
    const rows = [...wrapper.querySelectorAll(ROW_SELECTOR)];
    // A one-shot is listed as a single "Ultron Full" entry instead of "#1".
    const title = rows[0]?.querySelector(ROW_TITLE_SELECTOR)?.textContent.trim();
    if (rows.length === 1 && !target.annual && parseInt(target.issue, 10) === 1 && /\sFull$/i.test(title)) {
      return rows[0].querySelector(ROW_ADD_SELECTOR);
    }
    const row = rows.find((candidate) => {
      const found = parseIssueLabel(candidate.querySelector(ROW_TITLE_SELECTOR)?.textContent || '');
      return found
        && found.annual === target.annual
        && normalizeIssue(found.issue) === normalizeIssue(target.issue);
    });
    return row?.querySelector(ROW_ADD_SELECTOR);
  }

  // ---- page interaction ----

  function type(input, value) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // The site only searches on Enter or a click on its search button.
  function submitSearch(input) {
    const button = input.parentElement.querySelector('button.btn--ghost');
    if (button) return button.click();
    const enter = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true };
    for (const name of ['keydown', 'keypress', 'keyup']) input.dispatchEvent(new KeyboardEvent(name, enter));
  }

  let searched = ''; // name whose results are on screen

  async function search(name) {
    if (searched === name && document.querySelector(ITEM_SELECTOR)) return;
    // Close the old results first, so they are not mistaken for the new ones.
    document.querySelector(`${RESULTS_SELECTOR} .folder-add__close`)?.click();
    await waitFor(() => !document.querySelector(ITEM_SELECTOR), 1000);
    const input = document.querySelector(INPUT_SELECTOR); // re-query: the page may re-render it
    if (!input) return;
    type(input, name);
    submitSearch(input);
    searched = name;
    await waitFor(() => document.querySelector(ITEM_SELECTOR)
      || /\b0$/.test(document.querySelector(COUNT_SELECTOR)?.textContent.trim()));
    await sleep(300);
  }

  async function openIssues(item) {
    const toggle = item.querySelector(TOGGLE_SELECTOR);
    if (!toggle) return false;
    if (toggle.getAttribute('aria-expanded') !== 'true') toggle.click();
    // Wait for the rows: short lists have no filter box.
    return Boolean(await waitFor(() => item.parentElement.querySelector(ROW_SELECTOR)));
  }

  // Other spellings to search for. Matching stays strict, so a broader search is safe.
  function queries(name) {
    return [...new Set([
      name,
      / & /.test(name) ? name.replace(/ & /g, ' and ') : name.replace(/ and /gi, ' & '),
      name.replace(/['’]/g, ''),
      name.replace(/^the /i, ''),
      name.split(':')[0],
      name.replace(/[^\p{L}\p{N}&]+/gu, ' ').trim(),
    ])];
  }

  const textsOf = (root, selector) => [...root.querySelectorAll(selector)].map((el) => el.textContent.trim());

  // Opens one series and clicks the issue's "+ Add". Returns { added } or { hint }.
  async function addFrom(item, target) {
    if (!await openIssues(item)) return { hint: `could not open ${item.querySelector(TITLE_SELECTOR).textContent.trim()}` };
    const wrapper = item.parentElement;
    // Filter by the digits only: the site may write the suffix differently ("5 AU").
    const filter = wrapper.querySelector(FILTER_SELECTOR);
    if (filter) {
      type(filter, target.issue.match(/^-?[\d.]*\d/)?.[0] ?? target.issue);
      await sleep(400);
    }
    const button = await waitFor(() => findIssueButton(wrapper, target), 2000);
    if (!button) {
      const labels = textsOf(wrapper, ROW_TITLE_SELECTOR);
      const number = parseInt(target.issue, 10);
      const close = labels.filter((l) => new RegExp(`(^|\\D)${number}(\\D|$)`).test(l.replace(/\((?:19|20)\d{2}[^)]*\)/, '')));
      const has = (close.length ? close : labels).slice(0, 4).join('; ') || 'no issues';
      return { hint: `${item.querySelector(TITLE_SELECTOR).textContent.trim()} has: ${has}` };
    }
    // "Added" or a disabled button means it is in the folder already.
    if (!button.disabled && !/added/i.test(button.textContent)) {
      button.click();
      await sleep(900);
    }
    return { added: true };
  }

  // Returns { added: true }, or { hint } saying what the site showed instead.
  async function addIssue(wanted) {
    let hint = 'search showed no series';
    for (const target of targets(wanted)) {
      // First only series that had started by the cover date, under every spelling. A series
      // dated the following year is the last resort: it is often a relaunch.
      for (const slack of [0, 1]) {
        for (const query of queries(target.name)) {
          await search(query);
          const items = pickSeries(target.name, wanted, target.annual, slack);
          for (const item of items) {
            const result = await addFrom(item, target);
            if (result.added) return result;
            hint = result.hint;
          }
          if (!items.length) {
            const word = normalizeSeries(target.name).split(' ')[0];
            const close = textsOf(document, `${ITEM_SELECTOR} ${TITLE_SELECTOR}`)
              .filter((t) => normalizeSeries(t).includes(word));
            if (close.length) hint = `no matching series, site has: ${close.slice(0, 4).join('; ')}`;
          }
        }
      }
    }
    return { hint };
  }

  // ---- UI ----

  // Issues unticked in the popup carry `off`.
  async function selectedQueue() {
    const { queue = [] } = await chrome.storage.local.get('queue');
    return queue.filter((item) => !item.off);
  }

  let running = false;

  async function run(button, report) {
    if (!chrome.runtime?.id) {
      report.textContent = 'The extension was reloaded. Refresh the page (F5).';
      return;
    }
    const queue = await selectedQueue();
    running = true;
    searched = '';
    button.disabled = true;
    report.textContent = '';
    report.style.padding = '0 12px'; // no empty card while there is nothing to report
    const track = document.getElementById('cob-bar');
    const progress = (done) => (track.firstChild.style.width = `${(100 * done) / queue.length}%`);
    progress(0);
    track.style.display = 'block';
    let added = 0;
    const notFound = [];
    try {
      for (const [index, wanted] of queue.entries()) {
        button.textContent = `Adding ${index + 1}/${queue.length}...`;
        const result = await addIssue(wanted);
        if (result.added) added++;
        else notFound.push({ ...wanted, hint: result.hint });
        progress(index + 1);
      }
    } finally {
      running = false;
      button.disabled = false;
      button.textContent = `Auto-Add (${queue.length})`;
      const lines = [`Added ${added} of ${queue.length}.`];
      if (notFound.length) lines.push('Not found, add manually:', ...notFound.map((i) => `- ${i.raw}\n    (${i.hint})`));
      report.style.padding = '8px 12px';
      report.textContent = lines.join('\n');
    }
  }

  async function refresh() {
    if (running) return;
    // Reloading the extension orphans this script: stop, and leave the page to the new one.
    if (!chrome.runtime?.id) {
      observer.disconnect();
      document.getElementById('cob-box')?.remove();
      return;
    }
    const input = document.querySelector(INPUT_SELECTOR);
    const queue = await selectedQueue();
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
      button.style.cssText = 'margin:4px 0;padding:9px 16px;cursor:pointer;color:#14161c;background:#ffb02e;border:0;border-radius:8px;font:700 13px system-ui,sans-serif;box-shadow:0 2px 6px rgba(0,0,0,.35)';
      const report = document.createElement('div');
      report.style.cssText = 'white-space:pre-wrap;max-height:200px;overflow:auto;margin-top:6px;padding:0 12px;border-radius:8px;background:#1e212a;color:#eceef3;font:13px/1.5 system-ui,sans-serif';
      const track = document.createElement('div');
      track.id = 'cob-bar';
      track.style.cssText = 'display:none;height:4px;margin-top:6px;border-radius:2px;overflow:hidden;background:#2c303c';
      const fill = document.createElement('i');
      fill.style.cssText = 'display:block;height:100%;width:0;background:#ffb02e;transition:width .3s';
      track.append(fill);
      button.addEventListener('click', () => run(button, report));
      box.append(button, track, report);
      (input.closest('.folder-add__row') || input).after(box);
    }
    const label = `Auto-Add (${queue.length})`;
    const button = box.querySelector('button');
    if (button.textContent !== label) button.textContent = label; // avoid re-triggering the observer
  }

  let timer;
  const observer = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(refresh, 300);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  chrome.storage.onChanged.addListener(refresh);
  refresh();
})();
