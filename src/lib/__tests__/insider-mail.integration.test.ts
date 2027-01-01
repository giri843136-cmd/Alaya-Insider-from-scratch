/** @jest-environment node */
import { execFileSync } from 'node:child_process';

test('Insider Letter consent, delivery, unsubscribe, retry and rolling quota against SQLite', () => {
  const output=execFileSync(process.execPath,['scripts/test-insider-mail.mjs'],{
    cwd:process.cwd(),encoding:'utf8',timeout:20000,
    env:{...process.env,INSIDER_MAIL_DAILY_LIMIT:'250'},
  });
  expect(output).toContain('rolling quota tests');
},25000);
