import { availableRooms, exhibits, fabrics, bags } from '../../components/showroom/departments';

describe('live showroom', () => {
  it('maps all department models to real department slugs without promoting empty listings', () => {
    const depts = exhibits.map(([slug], i) => ({ slug, name: slug, is_live: i % 2 === 0 }));
    const rooms = availableRooms([...depts].reverse());
    expect(rooms).toHaveLength(15);
    expect(new Set(rooms.map(r => r.slug)).size).toBe(15);
    expect(new Set(rooms.map(r => r.kind)).size).toBe(15);
    expect(rooms.map(r => r.is_live)).toEqual(depts.map(d => d.is_live));
    expect(rooms[0].slug).toBe('fashion');
    expect(rooms[0].kind).toBe(0);
  });

  it('never invents a missing department or a destination for a parked entry', () => {
    expect(availableRooms([])).toEqual([]);
    const subset = availableRooms([
      {slug:'__parked-legacy__',name:'Parked',is_live:true},
      {slug:'electronics',name:'Electronics',is_live:false},
    ]);
    expect(subset).toHaveLength(1);
    expect(subset[0]).toMatchObject({kind:50,slug:'electronics',is_live:false});
  });

  it('offers forty distinct fashion combinations including removal of the bag', () => {
    const looks = fabrics.flatMap(([,fabric]) => bags.flatMap(([,bag]) =>
      ['maxi','midi'].map(hem => [fabric,bag,hem].join('/'))));
    expect(new Set(looks).size).toBe(fabrics.length * bags.length * 2);
    expect(bags.some(([,color])=>!color)).toBe(true);
  });
});
