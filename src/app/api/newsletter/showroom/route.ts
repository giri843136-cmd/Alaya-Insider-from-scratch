import { isEmailConfigured } from '@/lib/email';
export { OPTIONS, POST } from '../route';

export function GET(){
  return Response.json({signup:isEmailConfigured()},{headers:{
    'Access-Control-Allow-Origin':'https://alaya-insider-showroom-7m3.observantember1025.chatgpt.site',
    'Cache-Control':'no-store',
  }});
}
