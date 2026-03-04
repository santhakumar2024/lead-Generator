import nodemailer from 'nodemailer';
import * as XLSX from 'xlsx';
import * as fs from 'fs';
import * as path from 'path';
import {
    findFileInDrive,
    downloadFileFromDrive,
    uploadFileToDrive,
} from './driveClient';

export interface Lead {
    Name: string;
    Company: string;
    Role: string;
    Email: string;
    Subject: string;
    'Email Body': string;
    Status: string;
}

export interface JobResult {
    timestamp: string;
    total: number;
    pending: number;
    sent: number;
    failed: number;
    errors: string[];
}

const LOG_FILE = path.join(process.cwd(), 'data', 'job_logs.json');

// Ensure data directory exists
function ensureDataDir() {
    const dir = path.join(process.cwd(), 'data');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

export function readLogs(): JobResult[] {
    ensureDataDir();
    if (!fs.existsSync(LOG_FILE)) return [];
    try {
        return JSON.parse(fs.readFileSync(LOG_FILE, 'utf-8'));
    } catch {
        return [];
    }
}

function appendLog(result: JobResult) {
    ensureDataDir();
    const logs = readLogs();
    logs.unshift(result); // newest first
    const trimmed = logs.slice(0, 50); // keep last 50 runs
    fs.writeFileSync(LOG_FILE, JSON.stringify(trimmed, null, 2));
}

/**
 * Creates a Nodemailer transporter using Hostinger SMTP credentials.
 */
function createTransporter() {
    return nodemailer.createTransport({
        host: process.env.SMTP_HOST || 'smtp.hostinger.com',
        port: parseInt(process.env.SMTP_PORT || '465'),
        secure: process.env.SMTP_SECURE === 'true',
        auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS,
        },
    });
}

/**
 * Internal helper to normalize lead keys (ensure Status exists regardless of casing in Excel)
 */
function normalizeLeads(rawLeads: any[]): Lead[] {
    return rawLeads.map(l => {
        // Find if they have 'status' or 'Status' or 'STATUS'
        const statusKey = Object.keys(l).find(k => k.toLowerCase() === 'status');
        const statusValue = statusKey ? l[statusKey] : '';

        return {
            ...l,
            Status: String(statusValue || '').trim()
        } as Lead;
    });
}

// Global state for job cancellation
let isCancelled = false;

export function cancelJob() {
    isCancelled = true;
}

/**
 * Core automation job:
 * 1. Download XLSX from Google Drive
 * 2. Find pending leads
 * 3. Send emails
 * 4. Mark sent → completed, failed → failed
 * 5. Upload updated XLSX back to Google Drive
 */
export async function runEmailJob(targetEmails?: string[]): Promise<JobResult> {
    isCancelled = false; // Reset cancellation state
    const now = new Date().toISOString();
    const result: JobResult = {
        timestamp: now,
        total: 0,
        pending: 0,
        sent: 0,
        failed: 0,
        errors: [],
    };

    const fileName = process.env.GOOGLE_DRIVE_FILE_NAME || 'leads.xlsx';

    // 1. Find file in Drive
    let fileId: string | null = null;
    try {
        fileId = await findFileInDrive(fileName);
        if (!fileId) throw new Error(`File "${fileName}" not found in Google Drive.`);
    } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        result.errors.push(`Drive lookup failed: ${msg}`);
        appendLog(result);
        return result;
    }

    // 2. Download File
    let buffer: Buffer;
    try {
        buffer = await downloadFileFromDrive(fileId);
    } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        result.errors.push(`Drive download failed: ${msg}`);
        appendLog(result);
        return result;
    }

    // 3. Parse XLSX
    let leads: Lead[];
    let workbook: XLSX.WorkBook;
    try {
        workbook = XLSX.read(buffer, { type: 'buffer' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const rawLeads = XLSX.utils.sheet_to_json(worksheet);
        leads = normalizeLeads(rawLeads);
    } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        result.errors.push(`XLSX parse failed: ${msg}`);
        appendLog(result);
        return result;
    }

    result.total = leads.length;
    const pendingLeads = leads.filter(
        (l) => {
            const isPending = (l.Status || '').toLowerCase() === 'pending';
            if (targetEmails && targetEmails.length > 0) {
                return isPending && targetEmails.includes(l.Email);
            }
            return isPending;
        }
    );
    result.pending = pendingLeads.length;

    if (pendingLeads.length === 0) {
        result.errors.push('No pending leads found.');
        appendLog(result);
        return result;
    }

    // 4. Send emails
    const transporter = createTransporter();

    for (const lead of leads) {
        if (isCancelled) {
            result.errors.push('Job was cancelled by user.');
            break;
        }

        const currentStatus = (lead.Status || '').toLowerCase();
        if (currentStatus !== 'pending') continue;

        // If targetEmails provided, only send to those
        if (targetEmails && targetEmails.length > 0 && !targetEmails.includes(lead.Email)) {
            continue;
        }

        try {
            const body = lead['Email Body'] || '';
            const htmlBody = body.replace(/\r?\n/g, '<br />');

            await transporter.sendMail({
                from: `"${process.env.SMTP_FROM_NAME || 'LeadGen'}" <${process.env.SMTP_USER}>`,
                to: lead.Email,
                subject: lead.Subject,
                text: body,
                html: `
                    <div style="font-family: inherit; line-height: 1.5; color: #333;">
                        ${htmlBody}
                    </div>
                `,
            });
            lead.Status = 'completed';
            result.sent++;
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            lead.Status = 'failed';
            result.failed++;
            result.errors.push(`${lead.Email}: ${msg}`);
        }
    }

    // 5. Generate updated XLSX and upload
    try {
        const firstSheetName = workbook.SheetNames[0];
        // When writing back, ensure we use 'Status' as the header name if it was missing
        const newWorksheet = XLSX.utils.json_to_sheet(leads);
        workbook.Sheets[firstSheetName] = newWorksheet;
        const updatedBuffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
        await uploadFileToDrive(fileName, updatedBuffer, fileId);
    } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        result.errors.push(`Drive upload failed: ${msg}`);
    }

    appendLog(result);
    return result;
}

/**
 * Fetches current XLSX from Drive and returns parsed leads + stats.
 */
export async function fetchLeadsFromDrive(): Promise<{
    leads: Lead[];
    stats: { total: number; pending: number; completed: number; failed: number };
}> {
    const fileName = process.env.GOOGLE_DRIVE_FILE_NAME || 'leads.xlsx';
    try {
        const fileId = await findFileInDrive(fileName);
        if (!fileId) {
            return { leads: [], stats: { total: 0, pending: 0, completed: 0, failed: 0 } };
        }
        const buffer = await downloadFileFromDrive(fileId);
        const workbook = XLSX.read(buffer, { type: 'buffer' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const rawLeads = XLSX.utils.sheet_to_json(worksheet);
        const leads = normalizeLeads(rawLeads);

        const stats = {
            total: leads.length,
            pending: leads.filter((l) => (l.Status || '').toLowerCase() === 'pending').length,
            completed: leads.filter((l) => (l.Status || '').toLowerCase() === 'completed').length,
            failed: leads.filter((l) => (l.Status || '').toLowerCase() === 'failed').length,
        };

        return { leads, stats };
    } catch (err) {
        console.error('Error fetching leads:', err);
        return { leads: [], stats: { total: 0, pending: 0, completed: 0, failed: 0 } };
    }
}

