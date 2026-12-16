/** Starts the Farm Manager API (routes are in app.js). */
import * as store from './store.js'
import { createApp } from './app.js'
import { aiReady } from './diagnose.js'

const PORT = Number(process.env.X_ZOHO_CATALYST_LISTEN_PORT || process.env.PORT || 4600)
await store.load()
createApp().listen(PORT, () => console.log(`[farm] API on http://localhost:${PORT} · storage=${store.backend()} · ai=${aiReady()}`))
