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

## Status

- readingorders.com: checked against real reading order pages.
- batcave.biz: **not verified**. The dropdown is auto-detected. If detection fails, set
  `INPUT_SELECTOR` / `RESULT_SELECTOR` in `batcave.js`.

The reading order page only shows cover dates, so when several series share a name the newest one
that fits the date is chosen. "Added" means a matching result was clicked. Check the folder afterwards.
Only issues currently shown on the reading order page are saved (mind the page's filter tabs).
