async function render() {
  const { queue = [], queueTitle = '' } = await chrome.storage.local.get(['queue', 'queueTitle']);
  document.getElementById('title').textContent = queueTitle;
  document.getElementById('count').textContent = `${queue.length} issue${queue.length === 1 ? '' : 's'} queued`;
  document.getElementById('list').replaceChildren(...queue.map((item) => {
    const li = document.createElement('li');
    li.textContent = item.raw;
    return li;
  }));
}

document.getElementById('clear').addEventListener('click', async () => {
  await chrome.storage.local.clear();
  render();
});

render();
