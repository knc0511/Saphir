# RailRa

RailRa is a Discord bot focused on structured runtime logging and log-setting management.

## Run Modes

### Development

```bash
npm run dev
```

- Uses `nodemon`
- Prints plain text logs only
- No TUI
- No console clear

### Production

```bash
npm start
```

or

```bash
node dist/index.js
```

- Uses the production entrypoint
- Prints the dashboard-style runtime console
- Console clear is enabled

## Entry Points

- `index.js`: root runtime mode resolver
- `dist/index.js`: production launcher
- `src/app/bootstrap.js`: bot bootstrap and runtime output selection

## Notes

- `npm run dev` is the development entrypoint.
- `npm start` is the production entrypoint.
- Environment variables are loaded from `.env`.
- `TOKEN` must be set before starting the bot.
