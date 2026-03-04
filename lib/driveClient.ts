import { google } from 'googleapis';

/**
 * Returns an authenticated Google Drive API client using OAuth2 refresh token.
 */
export function getDriveClient() {
  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
  );
  oauth2Client.setCredentials({
    refresh_token: process.env.GOOGLE_REFRESH_TOKEN,
  });
  return google.drive({ version: 'v3', auth: oauth2Client });
}

/**
 * Find a file in Google Drive by exact name.
 * Optionally restrict search to a specific folder.
 */
export async function findFileInDrive(fileName: string): Promise<string | null> {
  const drive = getDriveClient();
  const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID;

  let query = `name = '${fileName}' and trashed = false`;
  if (folderId) {
    query += ` and '${folderId}' in parents`;
  }

  const res = await drive.files.list({
    q: query,
    fields: 'files(id, name)',
    spaces: 'drive',
  });

  const files = res.data.files;
  if (!files || files.length === 0) return null;
  return files[0].id!;
}

/**
 * Download a file from Google Drive by its file ID.
 * Automatically exports Google Sheets as XLSX.
 */
export async function downloadFileFromDrive(fileId: string): Promise<Buffer> {
  const drive = getDriveClient();

  // First, check the MIME type
  const fileInfo = await drive.files.get({ fileId, fields: 'mimeType' });
  const mimeType = fileInfo.data.mimeType;

  if (mimeType === 'application/vnd.google-apps.spreadsheet') {
    // Export Google Sheets as XLSX
    const res = await drive.files.export(
      { fileId, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      { responseType: 'arraybuffer' }
    );
    return Buffer.from(res.data as ArrayBuffer);
  } else {
    // Download regular files as media
    const res = await drive.files.get(
      { fileId, alt: 'media' },
      { responseType: 'arraybuffer' }
    );
    return Buffer.from(res.data as ArrayBuffer);
  }
}

/**
 * Upload (replace) a file in Google Drive.
 * If fileId provided, it updates the existing file.
 * Otherwise creates a new file.
 */
export async function uploadFileToDrive(
  fileName: string,
  content: string | Buffer,
  existingFileId?: string | null
): Promise<string> {
  const drive = getDriveClient();
  const { Readable } = await import('stream');
  const body = Readable.from([content]);
  const excelMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  if (existingFileId) {
    // Check if it's a Google Sheet
    const fileInfo = await drive.files.get({ fileId: existingFileId, fields: 'mimeType' });
    const currentMime = fileInfo.data.mimeType;

    if (currentMime === 'application/vnd.google-apps.spreadsheet') {
      // Update Google Sheet by uploading Excel content (Drive converts it)
      await drive.files.update({
        fileId: existingFileId,
        media: { mimeType: excelMime, body },
      });
    } else {
      // Update regular file
      await drive.files.update({
        fileId: existingFileId,
        media: { mimeType: excelMime, body },
      });
    }
    return existingFileId;
  } else {
    // Create new file
    const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID;
    const requestBody: Record<string, unknown> = { name: fileName, mimeType: excelMime };
    if (folderId) requestBody.parents = [folderId];

    const res = await drive.files.create({
      requestBody,
      media: { mimeType: excelMime, body },
      fields: 'id',
    });
    return res.data.id!;
  }
}
