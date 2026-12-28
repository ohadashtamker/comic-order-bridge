# comic-order-bridge

Chrome extension (Manifest V3) that copies a reading order from readingorders.com or comicbookreadingorders.com into a folder on batcave.biz.

## Setup

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select this folder.

After editing a file, click the reload icon on the extension card, then reload the page.

## Use

1. On a reading order page of either site, click **Send to BatCave**.
2. On batcave.biz, open a folder under My Folders and click **Auto-Add (X)**.
3. Keep the tab open until the summary appears, then add any "not found" issues by hand.

The extension popup shows the queue and can clear it.

To add only part of an order, open the extension popup before `Auto-Add` and untick issues or
whole chapters. Shift-click ticks or unticks a range.

## Status

- readingorders.com: checked against real reading order pages.
- comicbookreadingorders.com: built from its open reading orders. Member-only lists work only if
  your Patreon membership shows them; the button appears once the list is visible.
- batcave.biz: checked with the Age of Ultron order (25 issues, added in reading order).
  `Auto-Add` searches each series, opens its **Issues** list and adds single issues. The site names
  some issues unusually, so check the "Not found" list and the hint under each entry.

The reading order page only shows cover dates, so when several series share a name the newest one
that fits the date is chosen. "Added" means the matching "+ Add" button was clicked. Check the folder afterwards.
Only issues currently shown on the reading order page are saved (mind the page's filter tabs).
