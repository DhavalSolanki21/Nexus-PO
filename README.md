# Nexus Operations

A browser-based prototype for Nexus Engitech's purchase order and inventory release workflow.

## Run it

Open `index.html` in a modern browser. No build step or account is required. The workspace stores records in that browser's local storage. Use **Export records** to download a JSON backup before clearing browser data or moving to another computer.

## Included

- Purchase order creation and status tracking
- Bulk ordered quantities with partial releases and remaining-balance calculations
- Release history linked to each purchase order
- Printable release slips and draft invoice records
- Search across orders and generated documents
- JSON export of orders, releases, and document records

## Scope notes

This prototype is a single-browser workspace. It does not provide cloud storage, shared team access, authentication, server backups, Miracle integration, or a production database. Those require deployment and a backend. Invoices are draft records: the source proposal does not specify line-item pricing, tax treatment, currency, weights, export parties, shipping terms, or numbering rules. Confirm those fields and review existing invoice and chit samples before using generated documents operationally.

The user interface is based on the attached business-understanding proposal. Sample orders were not added; the workspace starts empty.
