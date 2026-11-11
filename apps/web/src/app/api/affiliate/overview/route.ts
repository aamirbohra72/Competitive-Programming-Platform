import { NextRequest, NextResponse } from 'next/server';
import { AFFILIATE_QUERY_KEY } from '@/data/affiliate';

export async function GET(req: NextRequest) {
  const publicUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '');
  const origin =
    publicUrl ||
    (req.headers.get('x-forwarded-host') && req.headers.get('x-forwarded-proto')
      ? `${req.headers.get('x-forwarded-proto')}://${req.headers.get('x-forwarded-host')}`
      : req.nextUrl.origin);

  return NextResponse.json({
    enabled: false,
    message: 'Affiliate tracking is not configured. Sales and commissions are not currently recorded.',
    siteOrigin: origin,
    queryKey: AFFILIATE_QUERY_KEY,
  });
}
