import {getAuthUser} from '@/lib/auth';
import {ensureDbReady} from '@/lib/init';
import getDb from '@/lib/db';
import {priorityAudit} from '@/lib/priority-audit';

export async function GET(){
  ensureDbReady();
  const user=await getAuthUser();
  if(!user || !(user.permissions.all || (user.permissions.analytics && user.permissions.products)))
    return Response.json({error:'Unauthorized'},{status:401});
  return Response.json(priorityAudit(getDb()),{headers:{'Cache-Control':'private, no-store'}});
}
