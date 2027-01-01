// Hostinger Node.js cron, using the existing server-only env-file.
// Do not print the cron secret, SMTP credentials, or customer information.
const secret=process.env.CRON_SECRET;
if(!secret){console.error('Insider Letter: cron secret not configured');process.exit(1)}
try {
  const response=await fetch('https://alayainsider.com/api/cron/insider',{
    method:'POST',headers:{'x-cron-secret':secret},
    redirect:'error',signal:AbortSignal.timeout(50000),
  });
  if(!response.ok){console.error('Insider Letter cron HTTP',response.status);process.exitCode=1}
  else{
    const {sent,failed}=await response.json();
    if(!Number.isInteger(sent)||!Number.isInteger(failed))throw Error('Unexpected result');
    console.log(JSON.stringify({ok:true,sent,failed}));
  }
}catch{console.error('Insider Letter cron request failed');process.exitCode=1}
