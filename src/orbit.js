// Build the same Schwarzschild ray table as the Cycles material. The three
// channels store the first three equator crossings. Units: shadow radii.
function traceOrbits() {
  const n=3072,h=768, dh=Math.PI/h, K=Math.sqrt(27);
  const lut=new Float32Array(n*(h+1)*4), esc=new Float32Array(n*4);
  const A=Math.atan(3);
  for(let x=0;x<n;x++){
    const b=1+Math.tan((x+.5)/n*(A+Math.PI/2)-A)/3;
    let u=0, p=1/(K*b), done=false, val=1;
    const id=4*x;
    for(let i=0; i<=3*h || (!done && i<5*h);i++){
      if(i<=3*h){
        const j=Math.floor(i/h), y=i%h;
        if(j<3) lut[4*n*y+id+j]=val;
        if(!y && j) lut[4*n*h+id+j-1]=val;
      }
      if(done) continue;
      const k1=u*(3*u-1), q=u+.5*dh*p, k2=q*(3*q-1);
      const r=q+.25*dh*dh*k1, k3=r*(3*r-1), v=u+dh*(p+.5*dh*k2), k4=v*(3*v-1);
      const un=u+dh*(p+dh*(k1+k2+k3)/6);
      p+=dh*(k1+2*k2+2*k3+k4)/6;
      if(un<=0){
        const a=(i+u/(u-un))*dh;
        esc[id]=Math.cos(a); esc[id+1]=Math.sin(a); esc[id+2]=1;
        done=true; val=1;
      }else if(un>=.55){
        done=true; val=0;
      }else{
        val=Math.min(1,Math.max(0,Math.log(1/(un*K*.4))/Math.log(40)));
      }
      u=un;
    }
  }
  return {n,h,lut,esc};
}
async function loadGas(){
  const raw=atob(document.getElementById('gasdata').textContent.trim());
  const b=new Uint8Array(raw.length);
  for(let i=0;i<b.length;i++)b[i]=raw.charCodeAt(i);
  const decoded=new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'));
  const a=new Uint8Array(await new Response(decoded).arrayBuffer());
  if(a.length!==2048*2304)throw Error('Radiance data incomplete');
  for(let i=0;i<a.length;i++)if(i&2047)a[i]+=a[i-1];
  return a;
}
