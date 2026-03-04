import { NextResponse } from 'next/server';
import { runEmailJob } from '@/lib/emailJob';

export async function POST(req: Request) {
    try {
        const body = await req.json().catch(() => ({}));
        const emails = body.emails as string[] | undefined;
        const result = await runEmailJob(emails);
        return NextResponse.json(result);
    } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}
