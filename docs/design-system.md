# Design system: FreelanceOS v2

Calm and rounded: white cards on a soft lavender-grey ground, one glossy black pill for what is current or what to do next,
and colour kept for the few things that need to be seen first. Light and dark themes.

The full system (brand book, every token, ten components with live previews) is published as the **FreelanceOS** design
system artifact. This page is the summary for working in the code.

## One source

- `apps/web/design/tokens.json` holds every token (colours per theme, type, spacing, radius, shadows). The published design
  system reads the same file.
- `node apps/web/design/build-tokens.mjs` writes `apps/web/src/app/tokens.css` (CSS variables; dark mode follows the system
  setting until the person picks one in the top bar).
- `apps/web/src/app/globals.css` maps the variables to Tailwind (`bg-card`, `text-muted`, `bg-lilac-50`, `rounded-card`,
  `shadow-card`…) and keeps the app's older names (`paper`, `stat`, `accent`, `ok`/`warn`/`info`) pointing at the new tokens.

## Principles

1. **One black pill per view.** The current page, the selected tab and the primary action share one shape (`.btn-ink`).
2. **Cards, not lines.** Content sits in `Card` (`rounded-card`, `shadow-card`) on `surface`; never a card inside a card.
3. **Colour means something.** Lilac is information and links, rose is money or dates needing attention, amber is waiting,
   mint is settled. Gradients only for the Urgent, Due and Low priority tags and at most two dashboard widgets.
4. **Round everything you touch.** Buttons, tabs, tags, chips, avatars and search are pills; fields 14px; cards 22px.
5. **Words carry the state.** Every coloured thing also says what it means.

## Building blocks (`apps/web/src/components/ui.tsx`)

| Component | Use |
|---|---|
| `Button`, `btnPrimary`, `btnSecondary` | Pill buttons; one primary per view |
| `IconButton` | Round icon-only button; `label` is required |
| `Card`, `CardHead` | The unit of every screen; head with icon bubble, title, actions |
| `Badge` | Soft state tags: neutral, success (mint), warn (amber), info (lilac), danger |
| `PriorityTag` | Gradient pills: `urgent`, `due`, `calm` |
| `Chip` | Round counts beside labels; inverts inside a black pill |
| `PillTabs`, `tabPill`, `tabList` | Pill tabs, selected one black |
| `Avatar`, `AvatarStack` | Initials with a colour fixed per name |
| `Widget` | Gradient dashboard card (`lilac`, `rose`, `amber`) |
| `Input`, `Select`, `Textarea`, `Field` | Sunken fields, label above, hint or error below |

Every text pair passes 4.5:1 in both themes (the gradient pills measured at their lighter end). Focus is a 2px `focus` ring.
