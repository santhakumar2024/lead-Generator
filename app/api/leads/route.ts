import { NextResponse } from 'next/server';
import { fetchLeadsFromDrive } from '@/lib/emailJob';

export async function GET() {
    try {
        const data = await fetchLeadsFromDrive();
        return NextResponse.json(data);
    } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}
