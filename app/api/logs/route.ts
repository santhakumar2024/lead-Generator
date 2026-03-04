import { NextResponse } from 'next/server';
import { readLogs } from '@/lib/emailJob';

export async function GET() {
    try {
        const logs = readLogs();
        return NextResponse.json(logs);
    } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}
