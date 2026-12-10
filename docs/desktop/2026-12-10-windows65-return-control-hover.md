# Windows 6.0.65 — return control revealed under the pointer

[Windows diagnostic run 48508152711, attempt 1](https://github.com/jeep-jim/OSMINOG/actions/runs/48508152711) used execution 34e6c0dbb59c9b071c6d48fb437a8b23261d60ec and runtime e8760b8ab4bb0fcb03e12eee15e7a78f2df3af80. Evidence archive 16385197995 (SHA-256 0f2fd3de045836bc5bbaa7e65d8c07f4e328307cfbed0d260688db641840a3e3) records all four positive and three negative native menu cases passed. The same installed WRITE failed during the first room-capacity image request.

## Evidence and inference

The growth-1 record in room-capacity65.json shows a trusted click on #new-tab at screen (60,24), client (56,20). The view changed from grid to classic. The button moved from x=42 to x=225.078125. The element under the original pointer became an unnamed SVG path. The refusal note in this record, notebook-write.json and the job log reports another window on the Mouse process (PID 7112, thread 3524, HWND 655986, class Chrome_WidgetWin_1). Its entire 226 × 25 rectangle at screen (70,39) overlapped the client, offset (+10,+15) from the pointer. No room-capacity image was saved.

The return button appears before the tab strip when classic view opens (mouse/index.html and mouse/browser.js). At client width 1200 the Windows left inset 8, private control 28 and gap 6 put its left edge at x=42. The border 1 and padding 9 put its 17-pixel SVG at x=52 through 68 (windows.css, mouse-635-controls.css, refinements.css, workspace-view.css). The center line is y=20. chrome-icons-ui.js installs the grid path there. These facts support a tooltip from the newly revealed return button. The record did not capture the path parent or the role of the overlapping HWND.

## Change and verification

Only on Windows, a newly shown #return-to-grid waits for nonzero pointer movement over the button before enabling its native title. The visible text and accessible name remain localized throughout. Repeated view updates preserve the pending state. Movement restores the current localized name as the title. Hiding the button clears the handler. This leaves the plus, tab labels, actions, layout, native input, captures and rejection checks intact.

The added test executes the existing syncView function with a simulated DOM. The original runtime immediately returned the Russian title. The proposed version passes the new case, including locale change, redisplay, zero and nonzero movement, macOS and Linux. The existing extension-grid suite still has six failures on both versions. Its VM extracts extensions.js run() without the surrounding statePending declaration. Whole results are 9 passed / 7 failed before and 10 passed / 6 failed after. These local results do not establish native success. Another installed run must verify the placement and original capture criteria.
