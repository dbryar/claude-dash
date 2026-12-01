# Concept: Session closing

Part of `claude-dash`'s design. See [`../README.md`](../README.md) for how this folder is used.

## Purpose

Close a session you no longer need from the dashboard: stop its Claude Code process and close its Terminal tab, so the window count comes down while the conversation stays resumable from the closed column.

## Boundaries

**Owns:**

- Checking that the target is a live Claude Code process belonging to that session.
- Requiring confirmation for any session that is not idle.
- Stopping the process and everything it started, then closing its Terminal tab.

**Does not own:**

- Who may call it, owned by [HTTP API](http-api.md).
- The close button and the confirmation dialog, owned by [Dashboard UI](dashboard-ui.md).
- Listing the session afterwards, which [Session discovery](session-discovery.md) does from the transcript Claude Code leaves on disk.

## Interactions

| Interacts with | Nature of the interaction | Status |
| --- | --- | --- |
| [HTTP API](http-api.md) | Receives a session id and whether the user confirmed; returns success or a reason for refusal | `implemented` |
| Claude Code session registry (external) | Reads the session's `pid` and `status` | `implemented` |
| [Transcript digest](transcript-digest.md) and [Attention classification](attention-classification.md) | Decide whether the session is idle, which decides whether confirmation is needed | `implemented` |
| The session's process group (external) | `SIGTERM` to the group `claude` leads, then `SIGKILL` to it if `claude` has not exited after 5 seconds | `implemented` |
| macOS Terminal (external) | `osascript terminal.applescript close`: closes the session's tab, once it holds only `login` and a shell | `implemented` |
| [Session discovery](session-discovery.md) | Lists the stopped session under `closed` on the next refresh | `implemented` |

## Design decisions

- **Confirmation is enforced by the server, not just the page.** A session that is waiting on you or working may be mid-task or holding an answer you have not read. The server refuses to close it unless the request says the user confirmed. Idle sessions close without asking.
- **SIGTERM first.** Claude Code saves its state and removes its registry entry when asked to stop; `SIGKILL` is the fallback for a process that does not exit within 5 seconds. Either way the transcript stays on disk, so `claude --resume` still works.
- **Stop the process group, not just `claude`.** The shell starts `claude` as a job, so `claude` leads its own process group, and everything it starts joins that group: MCP servers (`npm exec`, `node`), `caffeinate` while it works, and background tasks. Measured 01-12-2026 on 2.1.333: on three live sessions every child shared `claude`'s group id. Signalling only `claude` left its children to exit in their own time, and any still on the tab when it was checked kept the tab open. The group is signalled only when its id equals the verified `claude` pid, so nothing outside the session is touched. A background task the session started is stopped with it.
- **Only kill what is verifiably the session.** The `pid` must be in the registry under that session id, be running, and still be the process that registry entry recorded, checked against its `procStart`. A reused `pid` belonging to something else is refused. The check is by recorded start time, not by process name: Claude Code rewrites its own process name, so a background job reports `claude bg-spare`, and an earlier name-based check refused to close such a session. The session id is resolved through the same rule [Session discovery](session-discovery.md) lists sessions with — live, a `claude` process, newest entry for that id — so the card's close button and the process that is stopped cannot disagree. The name check is kept here as well, so this concept's refusal does not depend on how resolution is implemented.
- **Close the tab once the shell is all that is left, and never by typing `exit`.** After the group stops, the server waits up to 3 seconds for the tab's processes to be only `login` and a shell, because the shell can briefly run a program of its own as the job ends. Anything else still there after that leaves the tab open. Typing `exit` is not used: it ends the shell, but the tab only closes if the Terminal profile's "When the shell exits" setting says so, and its default leaves `[Process completed]` on screen. Closing the tab ends the shell as well, whatever the profile says.
- **Terminal's scripting lists each tab as a window of its own**, with one tab, even when several tabs share a real window. Closing that window closes only its tab; the real window's other tabs stay open. A real window with one tab closes, which is the same thing. Should Terminal ever list the tab alongside others, closing would take them too, so the tab is then left open and the response says so. Measured 01-12-2026 by opening a second tab with Cmd-T and closing it from AppleScript.
- **The closed column opens after a close**, so you see the session arrive there.
- **A closed window lingers in AppleScript.** Straight after `close`, Terminal still lists the window, with no tabs and `visible` false. Anything counting windows must count visible ones. Measured on 16-11-2026.

## Acceptance criteria

1. Given a live idle session, when it is closed without confirmation, then its `claude` process receives `SIGTERM` and exits, and the request succeeds.
2. Given a live session waiting on you or working, when it is closed without confirmation, then nothing happens and the request is refused as needing confirmation; with confirmation, it is closed as in criterion 1.
3. Given the process has not exited 5 seconds after `SIGTERM`, then it receives `SIGKILL`.
4. Given a session id that is not in the registry, or whose `pid` is not running, then nothing happens and the request is refused as not found.
5. Given the `pid` no longer holds the process the registry recorded, judged as in [Session discovery](session-discovery.md) criteria 3 to 5, then nothing is signalled and the request is refused. A session whose process reports a name other than `claude`, such as a background job reporting `claude bg-spare`, is still closable.
6. Given the process has exited and its tab holds only `login` and a shell, then the tab is closed and the shell ends. Other tabs in the same window stay open. Nothing is typed into the tab.
6a. Given `claude` leads a process group, then the group is signalled with `SIGTERM`, and with `SIGKILL` if `claude` has not exited after 5 seconds, so its children (MCP servers, `caffeinate`, background tasks) stop with it. Given `claude` does not lead its group, then only `claude` is signalled.
6b. Given something besides `login` and a shell is still on the tab when `claude` has exited, then the tab is checked again for up to 3 seconds before it is judged busy.
7. Given the tab holds anything besides `login` and a shell 3 seconds after the process exits, then the tab is left open and the response says what is still running.
8. Given the process ran without a Terminal tab, then the process is still stopped and the response says the window could not be found.
9. After a successful close, the session's transcript is kept (Claude Code appends its own exit records as it stops, a few hundred bytes), and the session appears under `closed` on the next refresh, provided it meets the closed-list rules in [Session discovery](session-discovery.md).

## Known implementation gaps

- A session closed within moments of starting may have a transcript too small for the closed list (under 2,000 bytes) and so not appear there.
- No automated tests cover these criteria yet. On 01-12-2026 criteria 1 and 6 were checked against a disposable session started with Cmd-T as a second tab of a scratch window: the session's tab closed and the window's other tab stayed open. On 16-11-2026 criteria 1, 2, 4, 6 and 9 were checked by hand through the running service against four disposable sessions in their own windows, and the API's refusals (no origin, unknown session, bad `confirmed`, missing confirmation) left the target running.

## Change history

Recorded in [`../changelog.md`](../changelog.md).
