# comic-order-bridge

Chrome extension (Manifest V3) that copies a reading order from readingorders.com into a folder on batcave.biz.

## Setup

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select this folder.

After editing a file, click the reload icon on the extension card, then reload the page.

## Use

1. On a readingorders.com reading order, click **Send to BatCave**.
2. On batcave.biz, open a folder under My Folders and click **Auto-Add (X)**.
3. Keep the tab open until the summary appears, then add any "not found" issues by hand.

The extension popup shows the queue and can clear it.

## Status: selectors not verified

Not yet tried against the real sites. Rows and dropdown results are auto-detected.
If detection fails, set `ROW_SELECTOR` in `readingorders.js` or
`INPUT_SELECTOR` / `RESULT_SELECTOR` in `batcave.js`.

"Added" means a matching result was clicked. Check the folder afterwards.
Only issues currently rendered on the reading order page are saved.
