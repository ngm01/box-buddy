# Button-style audit (2026-12-04)

Applied 2026-12-14: 8px corners app-wide (`$button-border-radius`), no upper case (`app.scss`), and the five roles below. Plain `<button>`s were left as they are.

## What's in use

There are **74 `q-btn`s in 36 different prop combinations**, plus 17 plain `<button>`s
in 5 files (`AccountPage`, `ScanPage`, `MobileBottomNav`, and two add-items
desktop components).

The inconsistencies that show:

1. **Main actions look three different ways.**
   - Default raised: `color="primary"` with a shadow, on 9 buttons (Account
     forms, Login, Signup, Forgot password, ...).
   - `unelevated color="primary"`: 7 buttons.
   - `unelevated no-caps color="primary"`: 3 buttons.
2. **Upper case vs. normal case is mixed.** Quasar uppercases labels by
   default. About half the buttons add `no-caps`, so "SAVE" and "Save" can sit
   on neighbouring screens.
3. **Destructive confirms differ.**
   - `flat color="negative"`: Log out and Delete account dialogs.
   - `unelevated color="negative"`: Delete box and Delete item.
   - `flat dense no-caps color="negative"`: Scan results.
4. **Cancel buttons differ.** They are `flat` with no colour (7), `flat
   color="primary"` (6), or `flat color="grey-7"` (1).
5. **Icon-only buttons are mostly consistent.** They use `flat round dense`,
   but colours vary (none, `grey-6`, `primary`) and so do sizes (default,
   `sm`, custom).

## Proposed conventions (5 roles)

| Role | Props | Use for |
| --- | --- | --- |
| **Primary** | `unelevated color="primary"` | The one main action on a screen or dialog: Save, Create box, Sign in, Buy |
| **Secondary** | `outline color="primary"` | Other useful actions next to the primary one: Download PNG, Retake |
| **Cancel / tertiary** | `flat color="grey-8"` | Cancel, Close, Skip, text links |
| **Destructive** | `unelevated color="negative"` in the confirm dialog; red outline (the Account page style) for the button that opens it | Delete box, item or account; Log out |
| **Icon** | `flat round dense color="grey-7"` + `aria-label` | Close (×), edit, delete-row, menu |

The following apply to every role:

- **No upper case anywhere.** Add one global rule, `.q-btn { text-transform: none; }`, in
  `app.scss`, then drop every per-button `no-caps`.
- **Leave sizes at the default.** Use `size` only for the camera shutter and
  the other full-screen scan controls.
- **Plain `<button>`s stay where they are custom on purpose.** That covers
  the bottom nav, the scan pane and the Account page's red outline buttons.
  Turn the rest into `q-btn`s.

## Next step

Approve the table above, or change it. The restyle then takes about 1–1.5 hours: one
commit, with before and after screenshots of the Account page, box list, box
page, QR dialog, add-items flow and scan pages.
