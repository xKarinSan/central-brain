# Central Brain sign-in (Chrome extension)

Google refuses to sign in inside the app's browser tabs. This extension passes a site's login from
your own Chrome to the app instead ([plan 11](../../docs/plans/complete/11-chrome-sign-in.md)).

## Install (once)

1. Open `chrome://extensions` in Chrome and turn on **Developer mode**.
2. Click **Load unpacked** and pick this folder (`extension/chrome`).

## Use

1. In an app browser tab, open the site and click **Sign in via Chrome**. The page opens in Chrome
   and the app shows a code like `51234-ABCD-EFGH` and copies it.
2. Sign in to the site in Chrome (Google works there).
3. With that tab in front, click the extension (the code is filled in from the clipboard; type it
   if not) and press **Send login to Central Brain**. Chrome asks once for permission to read that
   site's cookies.
4. The app comes to the front and the tab reloads signed in.

## Notes

- Only the active tab's site is read, and only when you press the button. Cookies of other sites
  (such as google.com) are not sent, and the app drops them if they are.
- The app only listens for a few minutes, on `127.0.0.1`, and the code works once.
- The login lives in the app's memory only. After the app restarts, send it again.
