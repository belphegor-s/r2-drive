import { GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { NextResponse } from 'next/server';
import { r2Client } from '@/lib/r2/client';
import { requireAuth } from '@/lib/r2/guard';
import { isInsideRoot } from '@/lib/r2/keys';
import { resolveScope } from '@/lib/r2/scope';
import { Resend } from 'resend';
import { formatFileName } from '@/utils/formatFileName';
import { shareLinkEmail } from '@/lib/email/shareLink';

const resend = new Resend(process.env.RESEND_API_KEY);
const fromEmail = 'Ayush Sharma <hello@ayushsharma.me>';

const MIN_EXPIRY = 30; // 30 seconds (keep as is)
const MAX_EXPIRY = 604800; // 7 days (instead of 3600 = 1 hour)

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function POST(req) {
  const { error: authError } = await requireAuth(req);
  if (authError) return authError;

  try {
    const { key, expiry, emails } = await req.json();

    if (!key || typeof expiry !== 'number') {
      return NextResponse.json({ message: 'Invalid request. Key and expiry required.' }, { status: 400 });
    }

    if (!isInsideRoot(key, resolveScope('private').rootPrefix)) {
      return NextResponse.json({ message: 'Invalid key.' }, { status: 400 });
    }

    if (expiry < MIN_EXPIRY || expiry > MAX_EXPIRY) {
      return NextResponse.json(
        {
          message: `Expiry must be between ${MIN_EXPIRY} seconds and ${MAX_EXPIRY} seconds (7 days).`,
        },
        { status: 400 },
      );
    }

    if (emails && (!Array.isArray(emails) || emails.some((email) => !isValidEmail(email)))) {
      return NextResponse.json({ message: 'Invalid email(s) provided.' }, { status: 400 });
    }

    const command = new GetObjectCommand({
      Bucket: process.env.R2_PRIVATE_BUCKET_NAME,
      Key: key,
    });

    const url = await getSignedUrl(r2Client, command, {
      expiresIn: expiry,
    });

    if (emails?.length > 0) {
      const fileName = formatFileName(key, 'private');

      const { data, error } = await resend.emails.send({
        from: fromEmail,
        to: emails,
        ...shareLinkEmail({ fileName, url, expiry }),
      });

      if (error) {
        console.error('Resend Error:', error);
        // The link itself is fine, so return it and let the dialog report the email.
        return NextResponse.json({ url, emailError: 'The email was not sent. Copy the link and share it yourself.' });
      }

      console.log('Resend Success:', data);
    }

    return NextResponse.json({ url, ...(emails?.length > 0 && { message: `Your download link has been sent to ${emails.join(', ')}.` }) });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ message: 'Failed to generate URL' }, { status: 500 });
  }
}
