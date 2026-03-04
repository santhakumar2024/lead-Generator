// ─── Google OAuth2 Refresh Token Generator (Auto-capture) ────────────────────
// Starts a local server on port 4000 to auto-capture the OAuth callback.
// Run: node get-token.js
// Then just open the URL in your browser and click Allow — token prints automatically!

const { google } = require('googleapis');
const http = require('http');
const url = require('url');

const CLIENT_ID = '547997150458-ulgj12ofejie2h8gpg53v387la79oou1.apps.googleusercontent.com';
const CLIENT_SECRET = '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';
const REDIRECT_URI = 'http://localhost:4000';

const oauth2Client = new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);

const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: ['https://www.googleapis.com/auth/drive'],
});

// Start local server to catch the redirect
const server = http.createServer(async (req, res) => {
    const query = url.parse(req.url, true).query;

    if (!query.code) {
        res.writeHead(400);
        res.end('No code found in request.');
        return;
    }

    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`
    <html><body style="font-family:sans-serif;padding:40px;background:#0d1117;color:#e6edf3;">
      <h2>✅ Authorization successful!</h2>
      <p>Check your terminal for the <strong>GOOGLE_REFRESH_TOKEN</strong>.</p>
      <p style="color:#8b949e;">You can close this tab.</p>
    </body></html>
  `);

    server.close();

    try {
        const { tokens } = await oauth2Client.getToken(query.code);
        console.log('\n✅ Success! Copy the line below into your .env.local:\n');
        console.log('══════════════════════════════════════════════════════════════');
        console.log('GOOGLE_REFRESH_TOKEN=' + tokens.refresh_token);
        console.log('══════════════════════════════════════════════════════════════\n');
        if (!tokens.refresh_token) {
            console.warn('⚠️  No refresh_token returned.');
            console.warn('   Go to https://myaccount.google.com/permissions');
            console.warn('   Remove this app, then run: node get-token.js again.\n');
        }
        process.exit(0);
    } catch (err) {
        console.error('\n❌ Error exchanging code:', err.message, '\n');
        process.exit(1);
    }
});

server.listen(4000, () => {
    console.log('\n══════════════════════════════════════════════════════════════');
    console.log('  Listening on http://localhost:4000 ...');
    console.log('══════════════════════════════════════════════════════════════');
    console.log('\n  STEP 1 — Open this URL in your browser:\n');
    console.log('  ' + authUrl + '\n');
    console.log('  STEP 2 — Sign in with your Google account and click Allow.');
    console.log('  STEP 3 — The token will appear here automatically!\n');
    console.log('══════════════════════════════════════════════════════════════\n');
});
