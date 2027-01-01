import { verifyCronSecret } from '@/lib/cron-auth';
import { ensureDbReady } from '@/lib/init';
import { isEmailConfigured } from '@/lib/email';
import { deliverLetters, retryConfirmations } from '@/lib/insider-mail';

export async function POST(request:Request){
  if(!verifyCronSecret(request.headers))return Response.json({error:'Unauthorized'},{status:401});
  if(!isEmailConfigured())return Response.json({error:'SMTP unavailable'},{status:503});
  ensureDbReady();
  await retryConfirmations();
  return Response.json(await deliverLetters());
}
