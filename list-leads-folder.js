require('dotenv').config({ path: '.env.local' });
const { google } = require('googleapis');

const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
);
oauth2Client.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN });

const drive = google.drive({ version: 'v3', auth: oauth2Client });

async function listFolderContents() {
    console.log('\n--- Searching for Folder "leads" ---');
    const folderRes = await drive.files.list({
        q: "name = 'leads' and mimeType = 'application/vnd.google-apps.folder' and trashed = false",
        fields: 'files(id, name)',
    });

    const folders = folderRes.data.files;
    if (!folders || folders.length === 0) {
        console.log('Folder "leads" NOT found.');
        return;
    }

    const folderId = folders[0].id;
    console.log(`Folder Found: [${folders[0].name}] | ID: [${folderId}]`);

    console.log(`\n--- Listing ALL files inside "leads" folder ---`);
    const fileRes = await drive.files.list({
        q: `'${folderId}' in parents and trashed = false`,
        fields: 'files(id, name, mimeType)',
    });

    const files = fileRes.data.files;
    if (!files || files.length === 0) {
        console.log('No files found in the "leads" folder.');
    } else {
        files.forEach(f => console.log(`- [${f.name}] | ID: [${f.id}] | Type: [${f.mimeType}]`));
    }
}

listFolderContents().catch(err => console.error('Error:', err.message));
