let queue = [];
let boxes = []; // one checkbox per queue item
let headers = []; // { box, tally, from, to } per chapter
let lastClicked = null;

function checkbox(className, text) {
  const label = document.createElement('label');
  label.className = className;
  const box = document.createElement('input');
  box.type = 'checkbox';
  label.append(box, text);
  return [label, box];
}

// Ticks issues from..to (exclusive), saves, and updates the other controls.
async function select(from, to, on) {
  for (let i = from; i < to; i++) queue[i].off = !on;
  update();
  await chrome.storage.local.set({ queue });
}

function update() {
  boxes.forEach((box, i) => (box.checked = !queue[i].off));
  for (const { box, tally, from, to } of headers) {
    const ticked = queue.slice(from, to).filter((item) => !item.off).length;
    box.checked = ticked === to - from;
    box.indeterminate = ticked > 0 && ticked < to - from;
    tally.textContent = `${ticked}/${to - from}`;
  }
  const selected = queue.filter((item) => !item.off).length;
  document.getElementById('count').textContent = queue.length ? `${selected} of ${queue.length} selected` : '';
  document.getElementById('progress').style.width = `${queue.length ? (100 * selected) / queue.length : 0}%`;
  for (const el of document.querySelectorAll('.actions, .bar, footer')) el.hidden = !queue.length;
}

async function render() {
  const stored = await chrome.storage.local.get(['queue', 'queueTitle']);
  queue = stored.queue || [];
  boxes = [];
  headers = [];
  lastClicked = null;
  const rows = [];
  queue.forEach((item, index) => {
    if (item.section && item.section !== queue[index - 1]?.section) {
      let to = index + 1;
      while (queue[to]?.section === item.section) to++;
      const [label, box] = checkbox('section', item.section);
      box.addEventListener('change', () => select(index, to, box.checked));
      const tally = document.createElement('small');
      label.append(tally);
      headers.push({ box, tally, from: index, to });
      rows.push(label);
    }
    const [label, box] = checkbox(item.section ? 'issue' : '', item.raw);
    box.addEventListener('click', (event) => {
      // Shift-click applies the same tick to everything since the last click.
      const other = event.shiftKey && lastClicked !== null ? lastClicked : index;
      lastClicked = index;
      select(Math.min(index, other), Math.max(index, other) + 1, box.checked);
    });
    boxes.push(box);
    rows.push(label);
  });
  if (!queue.length) {
    const empty = document.createElement('div');
    empty.id = 'empty';
    empty.textContent = 'No list yet. Open a reading order and click "Send to BatCave".';
    rows.push(empty);
  }
  document.getElementById('title').textContent = stored.queueTitle || 'No reading order';
  document.getElementById('list').replaceChildren(...rows);
  update();
}

document.getElementById('all').addEventListener('click', () => select(0, queue.length, true));
document.getElementById('none').addEventListener('click', () => select(0, queue.length, false));
document.getElementById('clear').addEventListener('click', async () => {
  await chrome.storage.local.clear();
  render();
});

render();
