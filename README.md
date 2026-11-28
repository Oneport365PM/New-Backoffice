# OnePort 365 Backoffice — prototype

Clickable HTML prototype of the OnePort 365 Backoffice, built to match the look and behaviour of the live product. All data is fictional demo data held in memory, and reloading the page resets it.

## Modules (in rail order)

| Module | Route | Based on |
|---|---|---|
| CRM | `#crm` | CRM Deals prototype, plus Pipeline & Deals (companies, contacts, activity) |
| Rates | `#rates` | New draft, modelled on the live Rates screen |
| User Management | `#users` | New draft |
| Shipments | `#shipments` | Freight Operations Workspace |
| RFQ | `#rfq` | CRM Deals prototype |
| Quotes | `#quotes` | CRM Deals prototype, plus the customer Portal quote flow |
| Expense & Payables | `#expenses` | ProPay prototype |
| Leadership View | `#leadership` | Freight Operations Workspace (Key SLA Milestones) |

## Structure

```
css/base.css        design tokens + shared components (rail, top bar, cards, tables, chips, forms)
js/core.js          window.OP runtime: router, modal/drawer/menu/toast, formatting, icons, permissions
js/data.js          shared linked sample data: company → deal → RFQ → quote → shipment
modules/<key>.js    one file per module, registers itself with OP.register(...)
modules/<key>.css   module styles, every selector scoped with the module prefix
index.src.html      shell template
build.sh            inlines everything into dist/index.html (a single self-contained file)
```

## Build & view

```bash
./build.sh
```

Then open `dist/index.html` in a browser. It needs no server and no dependencies apart from Google Fonts.

## Conventions

- **Routes:** hash routes use `#<module>--<part>--<part>`, for example `#crm--deal--OP-26-11-023`. Build them with `OP.link(...)` and navigate with `OP.go(...)`.
- **Styling:** modules use the base.css components and tokens. Module CSS is prefixed: `crm-`, `rt-`, `um-`, `sh-`, `rq-`, `qt-`, `ex-`, `ld-`.
- **Permissions:** roles and permissions live in `js/data.js`. Gate actions with `OP.can('perm')`. To test as another role, open the avatar menu and choose "Switch demo user".
