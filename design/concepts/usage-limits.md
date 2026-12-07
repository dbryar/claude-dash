# Concept: Usage limits

Part of `claude-dash`'s design. See [`../README.md`](../README.md) for how this folder is used.

## Purpose

Show how much of the plan's usage limits has been used, so you can see from the board that you are about to be cut off, and when the limit resets, without running `/usage` in a session. Claude Code meters a subscription in a five-hour window and a seven-day window, and stops every session when either is used up.

## Boundaries

**Owns:**

- `statusline.ts`, a status-line command for Claude Code that saves the `rate_limits` part of its input to the usage snapshot, and prints nothing.
- The usage snapshot file, `~/Library/Caches/session-board/usage.json`: its format, when it is rewritten, and writing it atomically.
- `~/Library/Caches/session-board/seen.json`, the status each session had at its last status-line run.
- Reading the snapshot for the server and reducing it to the `usage` field of `/api/sessions`.
- Registering the status-line command in `~/.claude/settings.json` on install, and removing it on uninstall, only when it is this project's command.

**Does not own:**

- The numbers. They are the Anthropic API's, passed on by Claude Code. This concept never calls the API and never reads credentials.
- When the status line runs, which is Claude Code's choice (see the decisions below).
- Drawing the meter, owned by [Dashboard UI](dashboard-ui.md).
- Serving the field, owned by [HTTP API](http-api.md).
- Running `install.sh`, owned by [Service supervision](service-supervision.md).

## Interactions

| Interacts with | Nature of the interaction | Status |
| --- | --- | --- |
| Claude Code (external) | Runs `statusline.ts` with its status-line JSON on stdin, which carries `rate_limits`, on its own redraws and every 60 s | `implemented` |
| Session registry (external) | `statusline.ts` reads the running session's `status` from `~/.claude/sessions/<pid>.json`, matched by `session_id` | `implemented` |
| [HTTP API](http-api.md) | Reads the snapshot on each `/api/sessions` request and adds `usage` | `implemented` |
| [Service supervision](service-supervision.md) | `install.sh` registers the status-line command, and `--uninstall` removes it | `implemented` |

## Design decisions

- **The status line is the only local source.** The five-hour and seven-day percentages are not written to any file under `~/.claude`. Claude Code reads them from the API's response headers and hands them only to a status-line command, as `rate_limits.five_hour` and `rate_limits.seven_day` (present in 2.1.337; `rate_limits_available` is false, and `rate_limits` null, for API keys, Bedrock and Vertex). Calling the API's usage endpoint ourselves would mean reading the OAuth token from the keychain, which this project does not do.
- **No request to Anthropic is added.** In 2.1.337 the status line's `rate_limits` is filled from what Claude Code keeps in memory from the rate-limit headers of its normal model requests. The status line does not call `/api/oauth/usage`; the only fetch near it is for usage-credit spend under a gateway sign-in, which this setup does not use. `statusline.ts` makes no network request at all.
- **Rewritten on a cadence, not on every redraw.** Claude Code redraws the status line many times a turn. The snapshot is rewritten only when: there is none yet; either window is at 90 % or more and a figure has changed, because near the limit every change matters; the snapshot is 5 minutes old or older; or the running session's registry status has gone from `busy` to `idle`, `waiting` or `shell` since its previous run, because a finished turn is when usage has just moved and when you look at the board. Every other run reads stdin, decides, and exits without writing.
- **A 60-second `refreshInterval`.** Claude Code may not redraw the status line after the registry turns idle, so without a timer a finished turn could go unseen until the next one. With `refreshInterval: 60`, an idle session reruns the command once a minute. Each rerun is local: it reads memory Claude Code already holds and makes no request.
- **The command prints nothing.** You have no status line today. An empty one keeps the terminal looking as it does now.
- **It does not take over someone else's status line.** If `statusLine` is already set to another command, `install.sh` leaves it, and says that the meter needs `statusline.ts` to be called from that command, with the same stdin. Because the command prints nothing, it can sit in front of another status line (`tee >(bun statusline.ts) | other-command`) without changing what that line shows.
- **One snapshot, last write wins.** Every session that redraws its status line rewrites the file. All sessions on this machine share one account, so every write carries the same limits, and the newest one is the most accurate.
- **The snapshot lives in `~/Library/Caches`, not the repository.** It changes many times a minute. Keeping it out of the repository keeps it out of git and away from the watchdog's watched paths.
- **Written atomically**, to a temporary file in the same folder and then renamed, so the server never reads half a file.
- **Only the two plan windows, read defensively.** The snapshot keeps `five_hour` and `seven_day` as given. The server reads a percentage from `used_percentage`, or `utilization` when that is missing, and the reset time from `resets_at` as Unix seconds or an ISO 8601 string. Both spellings appear in the 2.1.337 binary, and this is internal data (see the design index). A window whose percentage is missing or not a number is left out.
- **The data is only as fresh as the last status-line redraw.** Claude Code redraws it when a session's conversation changes, so with no session running the snapshot ages. The board shows the snapshot's age, and treats a window whose reset time has passed as reset rather than showing its old percentage.
- **Colour follows thresholds the board sets.** Below 75 % is normal, 75 % or more is a warning, and 90 % or more is critical. Claude Code warns at similar points. The thresholds are the board's own, because the status-line input carries no severity.

## Acceptance criteria

1. Given status-line JSON on stdin with `rate_limits` holding `five_hour` or `seven_day`, and one of the conditions in criterion 1a, then `statusline.ts` writes `{"capturedAt": <Unix ms>, "five_hour": ..., "seven_day": ...}` to the snapshot file and prints nothing. The two windows are copied as given.
1a. The snapshot is rewritten when, and only when: there is no readable snapshot; or either window's `used_percentage`, in the input or in the snapshot, is 90 or more and either window differs from the snapshot (so the drop when a window resets is written at once); or the snapshot's `capturedAt` is 5 minutes old or older; or the registry entry whose `sessionId` is the input's `session_id` has `status` `idle`, `waiting` or `shell` and `seen.json` recorded `busy` for that session.
1b. Each run records the session's registry status in `seen.json` when it differs from what is recorded there, keeping at most the 50 most recent sessions. A session with no registry entry is not recorded.
1c. `statusline.ts` makes no network request.
2. Given stdin that is not JSON, or JSON whose `rate_limits` is null or absent, then the snapshot is left as it was and the command prints nothing and exits 0.
3. The snapshot is written to a temporary file in the same folder and renamed into place. The folder is created if missing.
4. `statusline.ts` finishes within 200 ms and never writes to stderr on success, so the terminal is not slowed or marked.
5. Given a snapshot, then `/api/sessions` carries `usage: {"capturedAt": <ISO 8601>, "fiveHour"?: {"percent": <0-100>, "resetsAt"?: <ISO 8601>}, "sevenDay"?: {...}}`. `percent` is taken from `used_percentage`, or from `utilization` when `used_percentage` is absent. `resetsAt` is taken from `resets_at`, read as Unix seconds when a number and as ISO 8601 when a string.
6. Given no snapshot file, or one that cannot be read or parsed, or one holding neither window, then `usage` is null.
7. Given `install.sh` and no `statusLine` in `~/.claude/settings.json`, then it sets `statusLine` to `{"type": "command", "command": "<bun path> <repo>/statusline.ts", "refreshInterval": 60}` and keeps every other setting unchanged.
8. Given `install.sh` and a `statusLine` that is already this project's command, then it is rewritten with the current paths. Given any other `statusLine`, then it is left unchanged and `install.sh` prints how to chain `statusline.ts`.
9. Given `install.sh --uninstall`, then `statusLine` is removed only if it is this project's command.
10. Given `~/.claude/settings.json` is not valid JSON, then `install.sh` leaves it unchanged and says so, and still installs the agents.

## Known implementation gaps

- No automated tests. Checked by hand on 07-12-2026 on Claude Code 2.1.337: criteria 1 to 3 and 1a to 1b by feeding `statusline.ts` made-up input with a made-up registry under a throwaway home folder (first write, no write while busy and fresh, write on busy to idle, write on every change at 90 % or more, the drop from 95 % to 3 % written at once, write at 5 minutes old, nothing written or printed for invalid input or null `rate_limits`); criteria 7 to 10 against a throwaway `settings.json` (absent, ours, someone else's, invalid, missing file).
- The first real snapshot, taken within seconds of installing, held `five_hour` and `seven_day` with `used_percentage` (whole numbers) and `resets_at` (Unix seconds), as criterion 5 expects. `utilization` and ISO 8601 reset times are read too but have not been seen.
- "This project's command" (criteria 8 and 9) is recognised as a command ending in `/statusline.ts`. A status line of someone else's that happens to end that way would be treated as ours.
- Per-model weekly windows (`seven_day_opus`, `seven_day_sonnet`, `model_scoped`) and usage-credit spend are not shown.

## Change history

Recorded in [`../changelog.md`](../changelog.md).
