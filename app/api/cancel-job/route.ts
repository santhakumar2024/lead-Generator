import { NextResponse } from 'next/server';
import { cancelJob } from '@/lib/emailJob';

export async function POST() {
    cancelJob();
    return NextResponse.json({ message: 'Cancellation signal sent.' });
}
