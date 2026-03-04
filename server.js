// Custom Next.js server with node-cron scheduler
// Run with: node server.js   (NOT `next start`)
const { createServer } = require('http');
const { parse } = require('url');
const next = require('next');
const cron = require('node-cron');
const path = require('path');

// Load env vars from .env.local
require('dotenv').config({ path: path.join(__dirname, '.env.local') });

const dev = process.env.NODE_ENV !== 'production';
const hostname = 'localhost';
const port = parseInt(process.env.PORT || '3000', 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
    createServer(async (req, res) => {
        try {
            const parsedUrl = parse(req.url, true);
            await handle(req, res, parsedUrl);
        } catch (err) {
            console.error('Error occurred handling', req.url, err);
            res.statusCode = 500;
            res.end('internal server error');
        }
    }).listen(port, () => {
        console.log(`> Lead Generator running on http://${hostname}:${port}`);
        console.log(`> Environment: ${dev ? 'development' : 'production'}`);
    });

    // ─── Nightly Cron ────────────────────────────────────────────────
    // "0 23 * * *" = 11 PM every day in system local time (set TZ=Asia/Kolkata)
    // On Windows, set the TZ env var before running: $env:TZ="Asia/Kolkata"; node server.js
    // Or add TZ=Asia/Kolkata to your .env.local
    const cronExpression = '0 23 * * *'; // 23:00 local time

    cron.schedule(cronExpression, async () => {
        console.log(`\n[CRON] Starting nightly email job at ${new Date().toISOString()}`);
        try {
            // Dynamically import the compiled emailJob
            const { runEmailJob } = await import('./lib/emailJob.js');
            const result = await runEmailJob();
            console.log('[CRON] Job complete:', JSON.stringify(result, null, 2));
        } catch (err) {
            console.error('[CRON] Job failed:', err);
        }
    }, {
        timezone: 'Asia/Kolkata',
    });

    console.log('> Nightly cron scheduled: 23:00 IST (Asia/Kolkata)');
});
