import {shoes,upper,lower,swatches,type Piece,type Role} from './wardrobe';

export type StyleModel={
  male:boolean;short:boolean;color:string;trouser:string;bag:string;jewels:boolean;
  shoe?:string;trainers?:boolean;watch?:boolean;bracelet?:boolean;earrings?:boolean;metal?:string;
  hem?:number;shape?:number;bottom?:string;kurta?:boolean;belt?:string;
};
export function previewFor(pieces:Piece[],male:boolean){
  const by=(...roles:Role[])=>pieces.find(p=>roles.includes(p.role));
  const colour=(p:Piece|undefined,fallback:string)=>p?.shade&&swatches[p.shade]||fallback;
  const top=by(...upper),bottom=by(...lower),dress=by('dress'),kurta=by('ethnic','kurta');
  const main=dress||kurta||top;
  if(!main||by('layer','set','sari')||/\b(lehenga|jumpsuit|sharara|dhoti)\b/i.test(main.name))return null;
  if(male&&(main.role!=='shirt'||!bottom||bottom.role==='skirt'))return null;
  if(!male&&!dress&&!kurta&&bottom?.role!=='skirt')return null;
  const hemName=bottom?.role==='skirt'?bottom.name:main.name;
  const hem=kurta?0.39:/\bmini\b/i.test(hemName)?0.61:/\b(knee|above knee)\b/i.test(hemName)?0.44:/\bmidi\b/i.test(hemName)?0.24:0;
  const shape=kurta?0.36:/\b(bodycon|pencil|sheath|straight)\b/i.test(hemName)?0.56:/\b(flared|tiered|a-line)\b/i.test(hemName)?-0.18:0;
  const hand=by('bag','clutch'),wrist=by('watch','bracelet'),neck=by('pendant'),ear=by('earrings');
  const metal=[ear,wrist,neck].some(p=>p?.shade==='silver')?'#c5c9ce':'#dfa951';
  const model:StyleModel={
    male,short:hem>0,color:colour(main,'#ffffff'),hem,shape,kurta:!!kurta,
    bottom:bottom?.role==='skirt'?colour(bottom,'#727981'):undefined,
    trouser:colour(bottom,kurta?colour(main,'#f4ebd9'):'#59473a'),
    trainers:!!by('trainer'),shoe:colour(by(...shoes),'#543b30'),bag:hand?colour(hand,'#865735'):'',
    watch:!!by('watch'),bracelet:!!by('bracelet'),jewels:!!neck,earrings:!!ear,metal,
    belt:by('belt')?colour(by('belt'),'#3e2c26'):undefined,
  };
  return model;
}
