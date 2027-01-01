# Support Ticket Dashboard

A React + TypeScript dashboard for viewing and managing support tickets stored in a UiPath Data Fabric entity. Sign in with UiPath OAuth to explore ticket trends, find delayed work, and review or create tickets.

## Screenshots

These screenshots show the full sign-in flow, dashboard sections, ticket list, and new-ticket form using synthetic demo data.

### Sign in

![Support Ticket Dashboard sign-in screen](<./screenshots/sign in.png>)

### Dashboard overview

![Dashboard overview](./screenshots/dashboard1.png)

### Dashboard analytics

![Dashboard analytics](./screenshots/dashboard2.png)

### Ticket list

![Ticket list](./screenshots/dashboard3.png)

### New ticket

![New-ticket form](<./screenshots/new ticket.png>)

## Features

- UiPath OAuth sign-in
- Ticket search, filtering, and detailed record views
- At-a-glance ticket metrics and charts
- Create tickets and view supported attachments

## Requirements

- Node.js 18 or newer
- A UiPath External Application configured as a **non-confidential** app
- Read/write access to the relevant Data Fabric entity

## Quick start

```bash
npm install
```

Copy `.env.example` to `.env.local`, then fill in the values for your UiPath organization and Tickets entity:

```env
VITE_UIPATH_CLIENT_ID=your-client-id
VITE_UIPATH_ORG=your-org-url-name
VITE_UIPATH_TENANT=your-tenant-name
VITE_UIPATH_ENTITY_ID=your-tickets-entity-id
VITE_UIPATH_SCOPE=DataFabric.Data.Read DataFabric.Data.Write DataFabric.Schema.Read
```

These `VITE_` values are included in the client-side app bundle. Do not put passwords, client secrets, access tokens, or other secrets in them.

In UiPath Admin, register `http://localhost:5173` as a redirect URI and grant the app the required Data Fabric scopes. Add the deployed app URL as a redirect URI when deploying.

```bash
npm run dev
npm run build
```

The development server runs at [http://localhost:5173](http://localhost:5173).

## Configure ticket fields

`src/config.ts` contains `FIELD_MAP`, which maps dashboard columns to candidate field names. Adjust it if your entity uses different names. Attachment fields are detected from the entity schema.
