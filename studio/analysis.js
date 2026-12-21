'use strict';
// Estimates based on per-band spectral flux and weighted pitch classes. No network.
const N=4096,hop=256,re=new Float32Array(N),im=new Float32Array(N);
const win=Float32Array.from({length:N},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/N));
function fft(x,start){
 for(let i=0,j=0;i<N;i++){
  re[j]=x[start+i]*win[i];im[j]=0;
  let bit=N>>1;while(j&bit){j^=bit;bit>>=1}j|=bit
 }
 for(let step=2;step<=N;step*=2){
  let a=Math.cos(-2*Math.PI/step),b=Math.sin(-2*Math.PI/step);
  for(let i=0;i<N;i+=step){
   let c=1,s=0;
   for(let j=i;j<i+step/2;j++){
    let k=j+step/2,t=c*re[k]-s*im[k],u=c*im[k]+s*re[k];re[k]=re[j]-t;im[k]=im[j]-u;re[j]+=t;im[j]+=u;
    let z=c*a-s*b;s=s*a+c*b;c=z
   }
  }
 }
}
function tonic(ch){
 const major=[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88],minor=[6.33,2.68,3.52,5.38,2.6,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
 const names='C C♯ D E♭ E F F♯ G A♭ A B♭ B'.split(' ');let best=.34,key='';
 for(const model of [major,minor])for(let i=0;i<12;i++){
  let m=model.reduce((a,b)=>a+b)/12,c=ch.reduce((a,b)=>a+b)/12,d=0,v=0,f=0;
  for(let j=0;j<12;j++){
   let a=model[j]-m,b=ch[(j+i)%12]-c;d+=a*b;v+=a*a;f+=b*b
  }
  let corr=d/Math.sqrt(v*f);if(corr>best){best=corr;key=names[i]+(model===minor?' minor':' major')}
 }
 return key
}
onmessage=({data:{x,sr}})=>{
 const band=Math.min(N/2-1,Math.round(4000*N/sr)),last=new Float32Array(band),mag=new Float32Array(band),ch=Array(12).fill(0),on=[];
 for(let s=0;s+N<=x.length;s+=hop){
  fft(x,s);let flux=0;
  for(let i=14;i<band;i++){
   let z=Math.sqrt(re[i]*re[i]+im[i]*im[i]);mag[i]=z;
   flux+=Math.max(0,Math.log(1+z)-Math.log(1+last[i]));last[i]=z
  }
  on.push(flux);
  for(let i=24;i<Math.min(band-1,N*1120/sr);i++){
   if(mag[i]<.08||mag[i]<mag[i-1]||mag[i]<=mag[i+1])continue;
   const d=.5*(mag[i-1]-mag[i+1])/(mag[i-1]+mag[i+1]-2*mag[i]);
   const k=Math.round(69+12*Math.log2((i+d)*sr/N/440));ch[(k+120)%12]+=mag[i]**1.35
  }
 }
 let bpm=0,best=.14;
 if(x.length/sr>=5){
  const tail=on.slice(1),avg=tail.reduce((a,b)=>a+b,0)/tail.length,env=tail.map(v=>v-avg);
  function corr(l){let a=0,b=0,c=0;for(let i=l;i<env.length;i++){a+=env[i]*env[i-l];b+=env[i]**2;c+=env[i-l]**2}return a/(Math.sqrt(b*c)||1)}
  for(let i=62;i<=182;i++){
   const l=60*sr/hop/i;
   const score=(corr(Math.round(l))+.43*corr(Math.round(2*l))+.28*corr(Math.round(3*l))+.14*corr(Math.round(4*l)))*(1-.22*Math.abs(Math.log2(i/105)));
   if(score>best){best=score;bpm=i}
  }
 }
 postMessage({key:tonic(ch),bpm})
}
