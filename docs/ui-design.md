# UI design decision

Decided on 8 Dec 2026, from two rounds of throwaway prototypes of the Account detail screen.
Each prototype had real data and all the states: filters, empty, passive account, form errors.

## Chosen: "Mint"

Light and fresh, dense where it matters.

- **Structure:** a dense, sortable movements table (from the "Ledger" direction).
  It's a tool for bank staff who use it many times a day.
- **Balance card:** a large light-lime card (`lime-soft`) at the top of the account page.
  It holds the customer name, the status, the balance, the in/out totals for this month and
  the money actions. Decoration: one bright lime circle and thin rings, purely visual.
- **Primary action:** dark forest-green button with lime text (`forest` / `lime`).
  Secondary: white buttons with a soft shadow. Shape: fully rounded (pills).
- **Type filter:** chips (All / Deposits / Withdrawals / Transfers). Dates and amounts are inputs.
- **Font:** Geist (self-hosted, `@fontsource-variable/geist`). Numbers use `tabular-nums`.
- **Text color:** a dark green-grey (`ink`), never pure black.

## Color tokens (oklch, in `web/src/index.css`)

| Token                | Value                                             | Used for                                   |
| -------------------- | ------------------------------------------------- | ------------------------------------------ |
| `bg`                 | `oklch(0.982 0.006 130)`                          | page background                            |
| `panel`              | `oklch(1 0 0)`                                    | cards, header                              |
| `hover`              | `oklch(0.972 0.012 130)`                          | row and button hover                       |
| `ink`                | `oklch(0.23 0.03 150)`                            | text                                       |
| `muted`              | `oklch(0.5 0.022 150)`                            | secondary text                             |
| `line` / `field`     | `ink` at 8% / 16%                                 | dividers / input borders                   |
| `lime`               | `oklch(0.9 0.18 128)`                             | brand: chips, highlights, text on `forest` |
| `lime-soft`          | `oklch(0.962 0.055 126)`                          | balance card, active navigation            |
| `lime-ink`           | `oklch(0.29 0.07 136)`                            | text on lime surfaces                      |
| `forest`             | `oklch(0.32 0.065 152)`                           | primary buttons                            |
| `green` / `green-bg` | `oklch(0.47 0.12 148)` / `oklch(0.955 0.045 148)` | money in                                   |
| `warn*`, `danger`    | amber / red                                       | passive account, errors                    |

Rules:

- Lime is never used for text on white: it's too light to read. Text on lime is `lime-ink`.
- Money coming in is a deeper `green`, not lime, so it can't be confused with a button.
- Focus rings are neutral dark grey, never brand colored.

## Rejected

- **Ledger** (slate and blue, dense): clear but forgettable; looks like every admin panel.
- **Statement** (warm paper, serif, statement grouped by day): calm, but too sparse for a
  daily tool, and the filters were hidden behind a click.
- **Vault** (dark hero card, lime accent): the lime was liked, but the big black areas felt
  heavy and dark.
- **Pulse** (balance chart next to the balance): the most "alive", but the chart belongs on the
  Reports page; on the account page it pushed the table down.
- **Split** (side panel with an account "bank card"): useful, but the table got narrow on
  laptops and long descriptions were cut off.
