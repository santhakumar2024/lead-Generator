// Lists specifically Excel and CSV files on Google Drive to find the EXACT name.
// Run: node list-drive-files.js

require('dotenv').config({ path: '.env.local' });
const { google } = require('googleapis');

const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
);
oauth2Client.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN });

const drive = google.drive({ version: 'v3', auth: oauth2Client });

async function listFiles() {
    console.log('\nSearching for Excel and CSV files in your Google Drive...\n');
    const res = await drive.files.list({
        q: "trashed=false and (mimeType='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' or mimeType='text/csv' or mimeType='application/vnd.google-apps.spreadsheet')",
        fields: 'files(id, name, mimeType, modifiedTime)',
        orderBy: 'modifiedTime desc',
        pageSize: 30,
    });

    const files = res.data.files;
    if (!files || files.length === 0) {
        console.log('No relevant files found.');
        return;
    }

    console.log('--- START LIST ---');
    files.forEach(f => {
        let typeStr = 'OTHER';
        if (f.mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') typeStr = 'XLSX (Excel)';
        else if (f.mimeType === 'text/csv') typeStr = 'CSV (Text)';
        else if (f.mimeType === 'application/vnd.google-apps.spreadsheet') typeStr = 'GOOGLE SHEET (Native)';

        console.log(`FILE_NAME: [${f.name}] | TYPE: [${typeStr}] | ID: [${f.id}]`);
    });
    console.log('--- END LIST ---');
}

listFiles().catch(err => console.error('Error:', err.message));
