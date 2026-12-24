'use client';
import {useEffect,useRef} from 'react';
import * as T from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';

// Every garment is an independently exported, pre-fitted scene in body coordinates.
export default function FittedView({files,title,onReady}:{files:string[];title:string;onReady:()=>void}){
  const canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const node=canvas.current!;
    let closed=false;
    const scene=new T.Scene();
    const cleanup:Array<()=>void>=[];
    function release(root:T.Object3D){
      root.traverse(o=>{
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
      closed=true;
      release(scene);
      cleanup.reverse().forEach(fn=>fn());
      node.style.visibility='hidden';
    }
    async function start(){
      const controller=new AbortController();
      cleanup.push(()=>controller.abort());
      const data=await Promise.all(files.map(async url=>{
        const r=await fetch(url,{signal:controller.signal});
        if(!r.ok)throw Error();
        return r.arrayBuffer();
      }));
      if(closed)return;
      const loader=new GLTFLoader();
      for(const buffer of data){
        const model=await loader.parseAsync(buffer,'');
        if(closed){release(model.scene);return;}
        scene.add(model.scene);
        if(new T.Box3().setFromObject(model.scene).isEmpty())throw Error();
      }
      const renderer=new T.WebGLRenderer({canvas:node,antialias:true,alpha:true});
      cleanup.push(()=>renderer.dispose());
      renderer.setPixelRatio(Math.min(devicePixelRatio,2));
      renderer.toneMapping=T.ACESFilmicToneMapping;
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
      orbit.target.copy(center);orbit.enablePan=false;
      cleanup.push(()=>orbit.dispose());
      const draw=()=>renderer.render(scene,camera);
      function resize(){
        const w=node.clientWidth,h=node.clientHeight;
        if(!w||!h)return;
        renderer.setSize(w,h,false);
        camera.aspect=w/h;camera.updateProjectionMatrix();
        const z=Math.max(size.y,size.x/camera.aspect)*1.85+size.z/2;
        camera.position.copy(center).add(new T.Vector3(0,0,z));
        orbit.minDistance=z*.15;orbit.maxDistance=z*2;orbit.update();draw();
      }
      orbit.addEventListener('change',draw);
      const observer=new ResizeObserver(resize);observer.observe(node);
      cleanup.push(()=>observer.disconnect());
      resize();node.style.visibility="visible";onReady();
    }
    start().catch(dispose);
    return dispose;
  },[files,onReady]);
  return <canvas style={{visibility:"hidden"}} ref={canvas} aria-label={title}/>;
}
