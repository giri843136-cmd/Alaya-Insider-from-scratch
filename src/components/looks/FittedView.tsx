'use client';
import {useEffect,useRef} from 'react';
import * as T from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';

import {readFabric,type Fabric} from './textile';
import {clothing,type Piece} from '@/lib/wardrobe';
import {applyStyle} from './style-forms';

// A complete fitted set takes precedence. Style forms stay mounted across changes.
export default function FittedView({files,title,onReady,onFailure,stylePieces,male,lite=false}:{lite?:boolean;files:string[];title:string;onReady:()=>void;onFailure:()=>void;stylePieces?:Piece[];male:boolean}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const apply=useRef<((pieces:Piece[])=>void)|null>(null);
  const latest=useRef(stylePieces);
  useEffect(()=>{
    if(stylePieces&&latest.current?.length===stylePieces.length&&
       stylePieces.every((piece,i)=>latest.current?.[i]===piece))return;
    latest.current=stylePieces;
    if(stylePieces)apply.current?.(stylePieces);
  },[stylePieces]);
  useEffect(()=>{
    const node=canvas.current!;
    let closed=false;
    const scene=new T.Scene();
    const cleanup:Array<()=>void>=[];
    function release(root:T.Object3D){
      root.traverse(o=>{
        if(o instanceof T.SkinnedMesh)o.skeleton.dispose();
        if(o instanceof T.Mesh){
          o.geometry.dispose();
          for(const m of [o.material].flat()){
            for(const t of Object.values(m))if(t instanceof T.Texture)t.dispose();
            m.dispose();
          }
        }
      });
    }
    function dispose(){
      if(closed)return;
      closed=true;apply.current=null;
      release(scene);
      cleanup.reverse().forEach(fn=>fn());
      node.style.visibility='hidden';
    }
    async function start(){
      if(!node.getContext('webgl2',{antialias:true,alpha:true}))throw Error('WebGL unavailable');
      const fail=()=>{if(!closed){dispose();onFailure();}};
      node.addEventListener('webglcontextlost',fail);
      cleanup.push(()=>node.removeEventListener('webglcontextlost',fail));
      const controller=new AbortController();
      cleanup.push(()=>controller.abort());
      const mobile=lite||window.innerWidth<760||(navigator as Navigator & {connection?:{saveData?:boolean}}).connection?.saveData;
      const lightBody='/studio/bordeaux/Bordeaux-Lite.glb?v=r5';
      const detailedBody='/studio/bordeaux/Bordeaux-R5-Pro.glb.gz';
      const urls=files.length?files:male?[]:[mobile||typeof DecompressionStream==='undefined'?lightBody:detailedBody];
      async function download(url:string){
        const r=await fetch(url,{signal:controller.signal});
        if(!r.ok)throw Error();
        const bytes=await r.arrayBuffer();
        // CDNs may already have expanded the transfer.
        if(url.endsWith('.gz') && new Uint8Array(bytes)[0]===0x1f){
          const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
          return new Response(stream).arrayBuffer();
        }
        return bytes;
      }
      const data=await Promise.all(urls.map(async url=>{
        try{return await download(url);}
        catch(error){
          if(closed||url!==detailedBody)throw error;
          return download(lightBody);
        }
      }));
      if(closed)return;
      const loader=new GLTFLoader();
      // Use the browser's image decoder for embedded textures. ImageBitmapLoader
      // fetches blob URLs as network connections blocked by the storefront CSP.
      loader.register(parser=>{
        parser.textureLoader=new T.TextureLoader(parser.options.manager);
        return {name:'ALAYA_embedded_photos'};
      });
      for(const buffer of data){
        const model=await loader.parseAsync(buffer,'');
        if(closed){release(model.scene);return;}
        scene.add(model.scene);
        if(new T.Box3().setFromObject(model.scene).isEmpty())throw Error();
      }
      const body=new T.Group();
      for(const child of [...scene.children])body.add(child);
      scene.add(body);
      let props:T.Group|undefined;
      // Piece objects are stable during accessory swaps. Reuse the measured
      // fabric and only refit if the same clothing is still on screen.
      const fabrics=new Map<Piece,Fabric>();
      const pending=new Map<Piece,AbortController>();
      cleanup.push(()=>{pending.forEach(c=>c.abort());pending.clear();fabrics.clear();});
      function rebuild(pieces:Piece[]){
        if(props){body.remove(props);release(props);}
        props=applyStyle(body,pieces,male,fabrics);
      }
      function style(pieces:Piece[]){
        for(const [piece,c] of pending)if(!pieces.includes(piece)){c.abort();pending.delete(piece);}
        for(const piece of fabrics.keys())if(!pieces.includes(piece))fabrics.delete(piece);
        rebuild(pieces);
        for(const piece of pieces){
          if(!clothing.includes(piece.role)||pending.has(piece)||fabrics.has(piece))continue;
          const c=new AbortController();
          pending.set(piece,c);
          void readFabric(piece,c.signal).catch(()=>null).then(fabric=>{
            if(closed||c.signal.aborted||!latest.current?.includes(piece))return;
            pending.delete(piece);
            if(!fabric)return;
            fabrics.set(piece,fabric);
            try{rebuild(latest.current);draw();}catch{fail();}
          });
        }
      }
      if(latest.current)style(latest.current);
      const renderer=new T.WebGLRenderer({canvas:node,antialias:true,alpha:true});
      cleanup.push(()=>renderer.dispose());
      renderer.setPixelRatio(Math.min(devicePixelRatio,mobile?1.5:2));
      renderer.toneMapping=T.ACESFilmicToneMapping;
      // Keep satin highlights below clipping on the studio rig.
      if(!files.length&&!male)renderer.toneMappingExposure=.76;
      const samples=renderer.capabilities.getMaxAnisotropy();
      body.traverse(obj=>{
        if(!(obj instanceof T.Mesh))return;
        for(const material of Array.isArray(obj.material)?obj.material:[obj.material]){
          for(const map of [material.map,material.normalMap,material.roughnessMap]){
            if(map)map.anisotropy=samples;
          }
        }
      });
      const room=new RoomEnvironment(),gen=new T.PMREMGenerator(renderer);
      const light=gen.fromScene(room);
      room.dispose();gen.dispose();scene.environment=light.texture;
      cleanup.push(()=>light.dispose());
      const key=new T.DirectionalLight(0xfff4e8,2.4);
      key.position.set(3,5,4);scene.add(key);
      const bounds=new T.Box3().setFromObject(scene);
      const center=bounds.getCenter(new T.Vector3()), size=bounds.getSize(new T.Vector3());
      const camera=new T.PerspectiveCamera(32,1,.005,100);
      const orbit=new OrbitControls(camera,node);
      orbit.target.copy(center);
      orbit.enablePan=true;orbit.zoomToCursor=true;
      cleanup.push(()=>orbit.dispose());
      const draw=()=>renderer.render(scene,camera);
      if(latest.current)apply.current=pieces=>{try{style(pieces);draw();}catch{fail();}};
      // Raycast against the current selection, including replacement accessories.
      function focusItem(event:MouseEvent){
        const rect=node.getBoundingClientRect();
        const ray=new T.Raycaster();
        ray.setFromCamera(new T.Vector2(2*(event.clientX-rect.left)/rect.width-1,1-2*(event.clientY-rect.top)/rect.height),camera);
        const hit=ray.intersectObject(body,true).find(h=>h.object.visible);
        if(!hit){resize();return;}
        const direction=camera.position.clone().sub(orbit.target).normalize();
        orbit.target.copy(hit.point);
        camera.position.copy(hit.point).addScaledVector(direction,orbit.minDistance*1.45);
        orbit.update();draw();
      }
      node.addEventListener('dblclick',focusItem);
      cleanup.push(()=>node.removeEventListener('dblclick',focusItem));
      function keys(event:KeyboardEvent){
        if(event.key==='Home'){resize();return;}
        if(!['ArrowLeft','ArrowRight','+','-'].includes(event.key))return;
        event.preventDefault();
        const offset=camera.position.clone().sub(orbit.target);
        if(event.key==='+'||event.key==='-')offset.multiplyScalar(event.key==='+'?.8:1.25);
        else offset.applyAxisAngle(new T.Vector3(0,1,0),event.key==='ArrowLeft'?-.25:.25);
        camera.position.copy(orbit.target).add(offset);orbit.update();draw();
      }
      node.addEventListener('keydown',keys);
      cleanup.push(()=>node.removeEventListener('keydown',keys));
      function resize(){
        const w=node.clientWidth,h=node.clientHeight;
        if(!w||!h)return;
        renderer.setSize(w,h,false);
        camera.aspect=w/h;camera.updateProjectionMatrix();
        const z=Math.max(size.y,size.x/camera.aspect)*1.84+size.z/2;
        orbit.target.copy(center);
        camera.position.copy(center).add(new T.Vector3(0,0,z));
        orbit.minDistance=z*.15;orbit.maxDistance=z*2;orbit.update();draw();
      }
      orbit.addEventListener('change',draw);
      const observer=new ResizeObserver(resize);observer.observe(node);
      cleanup.push(()=>observer.disconnect());
      resize();node.style.visibility="visible";onReady();
    }
    start().catch(()=>{if(!closed){dispose();onFailure();}});
    return dispose;
  },[files,onReady,onFailure,male,lite]);
  return <canvas tabIndex={0} aria-description="Drag to rotate, pinch to zoom, double-click a detail to focus. Use arrows to rotate, plus and minus to zoom, Home to reset." style={{visibility:"hidden"}} ref={canvas} aria-label={title}/>;
}
