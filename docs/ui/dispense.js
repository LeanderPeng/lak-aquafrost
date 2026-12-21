// 出料动效只接收时间与出水进度，不产生设备状态。
const iceSheets=['cubes','shards'].map(name=>{
 const img=new Image()
 img.src='assets/'+name+'.webp'
 return img
})
function createFlow(canvas,kind,hot){
 const ctx=canvas.getContext('2d')
 const {sin,cos,PI,min,max,abs,floor,sqrt}=Math
 const water=kind==='water',snow=kind==='snow',cx=138
 const clamp=x=>min(1,max(0,x))
 const light=hot?'255,210,155':'151,220,255'
 const accent=hot?'255,146,58':'0,152,238'
 const color=(rgb,a)=>'rgba('+rgb+','+a+')'
 const white=a=>color('240,250,255',a)
 let seed=2784
 const rand=()=>{seed=seed*16807%2147483647;return seed/2147483647}
 function oval(x,y,w,h,fill,stroke){
  ctx.beginPath();ctx.ellipse(x,y,w,h,0,0,2*PI)
  if(fill){ctx.fillStyle=fill;ctx.fill()}
  if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=.7;ctx.stroke()}
 }
 function glow(x,y,w,h,c){
  ctx.save();ctx.translate(x,y);ctx.scale(w,h)
  const glow=ctx.createRadialGradient(0,0,0,0,0,1)
  glow.addColorStop(0,c);glow.addColorStop(1,'transparent')
  ctx.fillStyle=glow;ctx.fillRect(-1,-1,2,2);ctx.restore()
 }
 // 以固定发射间隔生成各颗粒，位置由经过时间计算，丢帧时不拖长运动。
 function falling(t,tail){
  const sheet=iceSheets[snow?1:0]
  if(!sheet.naturalWidth)return
  const cell=sheet.naturalWidth/8,step=snow?.012:.057
  const latest=floor((t-tail)/step)
  for(let i=max(0,Math.floor((t-1.15)/step));i<=latest;i++){
   const life=t-i*step
   seed=(i*7919+54)%2147483646+1
   const lane=((i*5+floor(i/7))%7)/6-.5
   const x=cx+lane*(snow?164:149)+(rand()-.5)*38+(rand()-.5)*life*32
   const y=-56+life*(245+rand()*94)+life*life*510
   if(y>542)continue
   const size=snow?13+rand()**1.36*48:70+rand()*41
   const spin=(i%2?1:-1)*life*(snow?1.9:1.25)
   const frame=floor(64*(rand()+spin*.44+1))%64
   ctx.save()
   ctx.translate(x,y);ctx.rotate(spin+rand()*PI)
   ctx.scale(size/98,(size/98)*(snow?.56+rand()*.58:.86+rand()*.22))
   ctx.globalAlpha=.77+rand()*.23
   ctx.drawImage(sheet,(frame%8)*cell,(frame>>3)*cell,cell,cell,-49,-49,98,98)
   ctx.restore()
  }
 }
 // 圆柱水束两侧的高光来自法线变化。各层噪声向下平移，形成折射纹理。
 const noise=water&&Float32Array.from({length:65536},()=>rand()-.5)
 const mix=(a,b,r)=>a+(b-a)*r
 function n(x,y){
  const ix=floor(x),iy=floor(y),i=iy*257+ix
  const a=x-ix,b=y-iy,u=a*a*(3-2*a),v=b*b*(3-2*b)
  return mix(mix(noise[i&65535],noise[(i+1)&65535],u),mix(noise[(i+257)&65535],noise[(i+258)&65535],u),v)
 }
 const strip=document.createElement('canvas')
 strip.width=132;strip.height=480
 const sc=water&&strip.getContext('2d'),pixels=water&&sc.createImageData(132,480)
 const peak=x=>1/(1+x*x)
 function jet(t,head,foot,hit){
  const start=max(0,floor(head)),end=min(480,Math.ceil(foot))
  if(start>=end)return
  const data=pixels.data
  data.fill(0)
  for(let y=start;y<end;y++){
   const a=y-.00032*y*y-434*t,b=y-295*t
   const shift=12*n(2,a/138)+7*n(1,b/71)
   const endGap=min(head>0?y-start:100,!hit&&foot<480?end-y:100)
   const cap=clamp(endGap/73)
   const width=(44-11*y/480+8*n(12,b/65)+3*n(6,a/22))*sqrt(cap*(2-cap))
   if(width<.5)continue
   for(let x=10;x<122;x++){
    const r=(x-66-shift)/width
    if(abs(r)>1.1)continue
    const m=n(x*.086,a/57),detail=n(x*.28,b*.039),grain=n(x*.62,a/7)
    const u=r+m*.102+detail*.037+grain*.014
    if(abs(u)>1)continue
    const v=u+m*.26+detail*.096+grain*.028+.13*n(r*4,b*.012)
    const distortion=n(x*.103+v,b/36+4*detail)
    const lum=.028+peak((v+.83)*8)*.36+peak((v-.66)*12)*.77+
      peak((v+.56)*41)*.7+peak((v-.82)*49)*.8+peak((v+.22)*13)*.16+
      peak((v+.24+distortion*.8)*23)*.22+peak((abs(u)-.97)*31)*.86+
      peak((v-.14+distortion*.77)*24)*.42+detail*.056
    const l=clamp(lum),j=(y*132+x)*4
    data[j]=255*l*(hot?1.15:.42+l*.53)
    data[j+1]=255*l*(hot?.79+l*.19:1.07)
    data[j+2]=255*l*(hot?.47+l*.44:1.30)
    data[j+3]=255*clamp((1-abs(u))*29)
   }
  }
  sc.putImageData(pixels,0,0)
  ctx.drawImage(strip,cx-66,0)
 }
 const drops=Array.from({length:76},()=>[rand(),rand(),rand(),rand()])
 function surface(level,time,force){
  const wave=(x,k)=>level+sin(x*.023+time*3+k)*5+sin(x*.045-time*4+k)*2.7+
   sin(x*.094-time*6)*1.4+Math.exp(-((x-cx)**2)/4500)*(10+6*sin(x*.21+time*8))*force
  const depth=max(0,480-level)
  ctx.save()
  for(let k=1;k>=0;k--){
   ctx.beginPath()
   for(let x=-2;x<=482;x+=2)ctx.lineTo(x,wave(x,k*2.3)-k*6)
   const g=ctx.createLinearGradient(0,level,0,level+max(68,depth))
   g.addColorStop(0,color(light,k?.42:.81))
   g.addColorStop(.07,color(accent,.64))
   g.addColorStop(.4,hot?'#412413':'#07355a')
   g.addColorStop(1,hot?'#1e0d02':'#011322')
   ctx.strokeStyle=color(light,k?.3:.98);ctx.lineWidth=k?1:2;ctx.stroke()
   ctx.lineTo(482,510);ctx.lineTo(-2,510);ctx.closePath();ctx.fillStyle=g;ctx.fill()
  }
  ctx.clip()
  glow(cx,level+12,105,130,color(light,.76*force))
  for(const [a,b,c,d] of drops){
   const v=(b+time*(.25+.47*d))%1
   const x=a*465+8*sin(v*7+3*a),y=480-v*depth,r=.7+c*c*3.4
   oval(x,y,r,r*1.12,color(accent,.15),color(light,.49))
   oval(x-.21*r,y-.5*r,.48*r,.31*r,white(.83))
  }
  ctx.restore()
  if(!force)return
  glow(cx,level,70,24,white(.67*force))
  for(const [a,b,c,d] of drops){
   const u=(a+time*(1.32+d))%1
   const x=cx+(b-.5)*(58+157*u),y=level+4-(25+62*c)*4*u*(1-u)*force
   const r=.75+c*c*2.6
   oval(x,y,r,r*(1+abs(1-2*u)),color(light,.46*force),white(force*.66))
  }
 }
 return (t,tail,ratio,reduced)=>{
  ctx.setTransform(1.5,0,0,1.5,0,0)
  ctx.clearRect(0,0,480,480)
  if(t<=0&&!reduced)return
  if(!water){
   falling(reduced?1.62:t,reduced?0:tail)
   return
  }
  const time=reduced?1:t
  const level=ratio===null?490:480-455*clamp(ratio)
  const head=reduced?0:tail*(1170+tail*780)
  const foot=min(level+8,time*(1100+time*890))
  jet(time,head,foot,foot>=level)
  if(foot>head){
   if(head>0||foot<level&&foot<480){
    const closing=head>0
    for(let i=0;i<7;i++){
     const [a,b,c]=drops[i]
     const y=closing?head-82*a:foot+56*a
     oval(cx+(b-.5)*42,y,1+4*c,2+8*c,color(light,.53),white(.78))
    }
   }
   for(const [a,b,c,d] of drops.slice(0,28)){
    const u=(b+time*(1.2+d*.4))%1,y=480*(u*.6+u*u*.4)
    if(y>foot||y<head)continue
    const x=cx+(a>.5?1:-1)*(44+c*54+u*8)
    oval(x,y,d*2+.45,d*3+1,white(.21+c*.37),color(light,.58))
   }
  }
  if(ratio!==null&&ratio>0&&foot>=level)surface(level,time,clamp((foot-head)/40))
 }
}
