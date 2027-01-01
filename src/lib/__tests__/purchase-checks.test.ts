import {purchaseChecks,retailerEvidence} from '../purchase-checks';

test('specific checks are not applied to accessory titles',()=>{
 expect(purchaseChecks('Marshall Kilburn III Portable Bluetooth Speaker')?.topic).toBe('Portable audio');
 expect(purchaseChecks('Air Fryer - 14L')?.items.join(' ')).toContain('basket');
 expect(purchaseChecks('iPhone 17 Pro')?.items.join(' ')).toContain('protocol');
 expect(purchaseChecks('Front load washing machine')?.items.join(' ')).toContain('detergent');
 for(const item of ['Case for iPhone','Laptop sleeve','Washing machine stand','Air fryer liners','Eyeliner remover','Linen shirt'])expect(purchaseChecks(item)).toBeNull();
});
test('only recent successful checks can support stock and price claims',()=>{
 const checked_at='2026-12-31T10:00:00Z',now=Date.parse(checked_at);
 const product={current_price:80,previous_price:90,currency:'INR'};
 const row={last_result:'ok',last_availability:'in_stock',last_price:80,previous_price:90,checked_at,changed_at:checked_at,currency:'INR'};
 expect(retailerEvidence(row,product,now)?.reduced).toBe(true);
 for(const patch of [{last_result:'failed'},{last_availability:'out_of_stock'},{checked_at:'bad'},{checked_at:'2026-12-30T09:59:00Z'},{checked_at:'2027-01-05'}])expect(retailerEvidence({...row,...patch},product,now)).toBeNull();
 for(const patch of [{currency:'USD'},{previous_price:75},{last_price:60},{changed_at:'2025-01-01'},{changed_at:'2027-01-02'}])expect(retailerEvidence({...row,...patch},product,now)?.reduced).toBe(false);
});
