import origins from '@/lib/insider-origin.json';
import { isEmailConfigured } from '@/lib/email';
export { OPTIONS, POST } from '../route';

export function GET(){
  return Response.json({signup:isEmailConfigured()},{headers:{
    'Access-Control-Allow-Origin':origins.showroom,
    'Cache-Control':'no-store',
  }});
}
