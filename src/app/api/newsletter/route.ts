import { requestLetter } from '@/lib/insider-mail';
import { isEmailConfigured } from '@/lib/email';
import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { rateLimit, getClientIP } from "@/lib/rate-limit";
import { getAuthUser } from '@/lib/auth';
import { v4 as uuid } from 'uuid';
import { readJsonBody, validateNewsletter } from '@/lib/form-validation';
import { isDuplicateNewsletterEmailError } from '@/lib/newsletter-errors';

export async function GET(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !user.permissions.all) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = getDb();
  const url = new URL(req.url);
  const page = Math.max(1, Number.parseInt(url.searchParams.get('page') || '1', 10) || 1);
  const requestedLimit = Number.parseInt(url.searchParams.get('limit') || '50', 10) || 50;
  const limit = Math.min(200, Math.max(1, requestedLimit));
  const offset = (page - 1) * limit;

  const total = (db.prepare('SELECT COUNT(*) as cnt FROM newsletter_subscribers').get() as any).cnt;
  const subscribers = db.prepare('SELECT * FROM newsletter_subscribers ORDER BY subscribed_at DESC LIMIT ? OFFSET ?').all(limit, offset);

  return NextResponse.json({ subscribers, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
}

async function subscribe(req: NextRequest) {
  ensureDbReady();
  const rl = rateLimit(`newsletter:${getClientIP(req)}`, 5, 60000);
  if (!rl.allowed) return NextResponse.json({ error: "Too many requests. Please try again later." }, { status: 429, headers: { 'Retry-After': '60' } });

  // A malformed body is the client's problem (400), never a 500.
  const parsed = await readJsonBody(req);
  if (!parsed.ok) {
    return NextResponse.json({ error: 'We could not read that request. Please try again.' }, { status: 400 });
  }

  // Trim, lower-case and validate BEFORE the database is touched — the same
  // address in any casing is the same subscriber (2026-11-19 audit defect).
  const validated = validateNewsletter(parsed.body);
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: validated.status });
  }
  const { email, firstName, source } = validated.value;

  if(!isEmailConfigured())return NextResponse.json({error:'Email signup is temporarily unavailable. Please try again later.'},{status:503});
  const db=getDb();
  const accepted=()=>NextResponse.json({message:'If you are new, check your inbox to confirm your email. Existing subscriptions stay active.'});
  try {
    let reader=db.prepare('SELECT id FROM newsletter_subscribers WHERE email=?').get(email) as {id:string}|undefined;
    if(!reader){
      const id=uuid();
      try {
        db.prepare('INSERT INTO newsletter_subscribers (id,email,first_name,source,is_active) VALUES (?,?,?,?,0)').run(id,email,firstName,source);
        reader={id};
      }catch(error){
        if (isDuplicateNewsletterEmailError(error)) return accepted();
        throw error;
      }
    }
    if(!await requestLetter(reader.id))return NextResponse.json({error:'Confirmation email could not be sent. Please try again later.'},{status:503});
    return accepted();
  } catch {
    return NextResponse.json({error:'We could not save your subscription. Please try again.'},{status:503});
  }
}

const showroom='https://alaya-insider-showroom-7m3.observantember1025.chatgpt.site';
const cors={'Access-Control-Allow-Origin':showroom,'Access-Control-Allow-Methods':'POST, OPTIONS',
  'Access-Control-Allow-Headers':'Content-Type, X-Alaya-Signup','Vary':'Origin'};
export function OPTIONS(){return new NextResponse(null,{status:204,headers:cors})}
export async function POST(req:NextRequest){
  const response=await subscribe(req);
  if(req.headers.get('origin')===showroom)for(const [k,v] of Object.entries(cors))response.headers.set(k,v);
  return response;
}
