import Database from 'better-sqlite3';
import {getJob,saveJob} from '../bulk-jobs';
import {providerStatus} from '../discovery/provider';
import {recoverMissedSchedule} from '../discovery/recovery';
import {backfillEverything} from '../discovery/backfill-runner';

const mockDb=new Database(':memory:');
jest.mock('../db',()=>({__esModule:true,default:()=>mockDb}));
jest.mock('../discovery/provider',()=>({providerStatus:jest.fn()}));
jest.mock('../discovery/backfill-runner',()=>({backfillEverything:jest.fn()}));
afterAll(()=>mockDb.close());
beforeEach(()=>{
  jest.resetAllMocks();
  jest.mocked(providerStatus).mockReturnValue({hasKey:true,keySource:'env',active:{provider:'remote',model:'test',remote:true}});
  saveJob('text-index',{state:{busyUntil:0,resumeAfter:0,recoveryAfter:0,lastRunAt:null}});
});
test('only one worker covers a missed schedule and the claim survives a restart',async()=>{
  const now=Date.now();
  expect(await Promise.all([recoverMissedSchedule(now),recoverMissedSchedule(now)])).toEqual([true,false]);
  expect(backfillEverything).toHaveBeenCalledTimes(1);
  expect(backfillEverything).toHaveBeenCalledWith({budgetMs:15000,textOnly:true});
  expect(Number(getJob('text-index').state.recoveryAfter)).toBeGreaterThan(now);
  expect(await recoverMissedSchedule(now+60000)).toBe(false);
  expect(await recoverMissedSchedule(now+36*60000)).toBe(true);
});
test('manual runs, provider delays and a missing key suppress extra requests',async()=>{
  const now=Date.now();
  saveJob('text-index',{state:{busyUntil:now+5000}});
  expect(await recoverMissedSchedule(now)).toBe(false);
  saveJob('text-index',{state:{busyUntil:0,resumeAfter:now+7200000}});
  expect(await recoverMissedSchedule(now)).toBe(false);
  saveJob('text-index',{state:{resumeAfter:0,lastRunAt:new Date(now-60000).toISOString()}});
  expect(await recoverMissedSchedule(now)).toBe(false);
  jest.mocked(providerStatus).mockReturnValue({hasKey:false,keySource:'none',active:{provider:'local',model:'test',remote:false}});
  expect(await recoverMissedSchedule(now+3600000)).toBe(false);
  expect(backfillEverything).not.toHaveBeenCalled();
});
