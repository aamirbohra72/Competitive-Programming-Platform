import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    { error: 'Dynamic narration is not configured. The visualizer uses its authored step captions.' },
    { status: 503 },
  );
}
