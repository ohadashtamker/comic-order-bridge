(() => {
  // Each entry on the site is a card: a header line with the cover date, then an <h3> title
  // such as "Superman #19-23", "X-Men #19, #22" or "Batman/Superman: World's Finest 2025 Annual #1".
  const BUTTON_ID = 'cob-send';
  const LIST_HEADING = 'Issue-by-Issue Reading Order';
  // Numbers may carry a suffix: "12.1", "14AU", "10AI".
  const NUMBER = '\\d+(?:\\.\\d+)?(?:\\.?[A-Za-z]{1,3})?';
  const PART = `#?${NUMBER}(?:\\s*[-–]\\s*#?${NUMBER})?`;
  const TITLE_RE = new RegExp(`^(.+?)\\s*(#${NUMBER}(?:\\s*[-–]\\s*#?${NUMBER})?(?:\\s*,\\s*${PART})*)\\s*$`);

  const clean = (s) => s.replace(/\s+/g, ' ').trim();

  // "#1-2, #5" -> ["1", "2", "5"]
  function expandNumbers(list) {
    return list.split(',').flatMap((part) => {
      const [from, to] = part.replace(/[#\s]/g, '').split(/[-–]/);
      if (!to || !Number.isInteger(+from) || !Number.isInteger(+to) || +to < +from) {
        return to ? [from, to] : [from];
      }
      return Array.from({ length: to - from + 1 }, (_, i) => String(+from + i));
    });
  }

  // Cards with their title element and cover years, e.g. "NOV 2024-APR 2025".
  function findCards() {
    return [...document.querySelectorAll('h3')].flatMap((title) => {
      const match = clean(title.textContent).match(TITLE_RE);
      const years = title.previousElementSibling?.textContent.match(/(?:19|20)\d{2}/g);
      return match && years ? [{ title, series: match[1], numbers: match[2], years }] : [];
    });
  }

  // `year` and `lastYear` are cover-date years, not the year the series started.
  function parseCards() {
    const seen = new Set();
    return findCards().flatMap(({ series, numbers, years }) =>
      expandNumbers(numbers).map((issue) => (
        { raw: `${series} #${issue}`, series, year: years[0], lastYear: years.at(-1), issue }
      ))
    ).filter((item) => {
      const key = `${item.raw}|${item.year}`;
      return !seen.has(key) && seen.add(key);
    });
  }

  async function send(button) {
    const queue = parseCards();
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
    const cards = findCards();
    if (!cards.length) return;
    const heading = [...document.querySelectorAll('h2, h3')].find((h) => clean(h.textContent) === LIST_HEADING);

    const button = document.createElement('button');
    button.id = BUTTON_ID;
    button.type = 'button';
    button.textContent = 'Send to BatCave';
    button.style.cssText = 'display:block;margin:8px 0;padding:9px 16px;cursor:pointer;color:#14161c;background:#ffb02e;border:0;border-radius:8px;font:700 13px system-ui,sans-serif;box-shadow:0 2px 6px rgba(0,0,0,.35)';
    button.addEventListener('click', () => send(button));
    if (heading) heading.after(button);
    else cards[0].title.parentElement.before(button);
  }

  // The list may render after page load or change on in-app navigation.
  let timer;
  new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(inject, 300);
  }).observe(document.body, { childList: true, subtree: true });
  // Delayed so the page can finish rendering before we add to it.
  timer = setTimeout(inject, 1000);
})();
