#version 300 es
precision highp float;
precision highp sampler2D;
precision highp sampler3D;
in vec2 uv;
out vec4 pixel;
uniform sampler2D orbitMap,escapeMap,plasma;
uniform sampler3D grains;
uniform vec3 eye,rightV,upV;
uniform vec2 span,center;
uniform float time,px,hemi;
const float TAU=6.28318530718;
const float PI=3.14159265359;
float sat(float a){return clamp(a,0.,1.);}
vec4 sampleTable(sampler2D tx,vec2 p){
#ifdef MANUAL
    vec2 size=vec2(textureSize(tx,0)),pos=clamp(p*size-.5,vec2(0.),size-1.);
    vec2 f=fract(pos);
    ivec2 a=ivec2(pos),b=min(a+1,ivec2(size)-1);
    return mix(mix(texelFetch(tx,a,0),texelFetch(tx,ivec2(b.x,a.y),0),f.x),
               mix(texelFetch(tx,ivec2(a.x,b.y),0),texelFetch(tx,b,0),f.x),f.y);
#else
    return texture(tx,p);
#endif
}
float field(vec3 p){return textureLod(grains,p/96.,0.).r-.5;}
float fbm(vec3 p){
    float n=field(p)*.73;
    p=p.yzx*2.09+vec3(17.,9.,4.);
    n+=field(p)*.40;
    p=p.zxy*2.03+vec3(5.,1.,17.);
    n+=field(p)*.25;
    n+=field(p*2.05)*.15+field(p*4.17)*.094;
    return n;
}
vec3 hash33(vec3 x){
  vec3 p=fract(x*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yxz+33.33);
  return fract((p.xxy+p.yxx)*p.zyx);
}
vec3 stars(vec3 d,float scale,float radius,float power,float aa){
    vec3 p=d*scale,h=hash33(floor(p)+.235);
    vec3 off=fract(p)-(.19+.62*h);
    float s=min(1.,aa*scale);
    float r2=radius*radius+.19*s*s;
    float spark=exp(-dot(off,off)*1.65/r2)*radius*radius/r2;
    float m=fract(128.37*(h.x+h.z+.612*h.y));
    vec3 tint=mix(vec3(.64,.8,1.14),vec3(1.26,1.,.74),h.z);
    return tint*power*spark*(.008+pow(m,7.));
}
vec3 sky(vec3 d,float aa){
    float faint=fbm(d*7.);
    vec3 w=d+.125*vec3(faint,field(d*8.),field(d*6.+7.));
    float cloud=fbm(w*14.);
    float dust=fbm(w*52.+cloud*.85);
    float lane=dot(d,vec3(.43,.06,1.))+.045+.42*cloud+.065*dust;
    float band=exp(-27.*lane*lane);
    float f=pow(sat(.37+.98*cloud+.31*dust),3.1)*(.046+band);
    vec3 neb=mix(vec3(.046,.097,.182),vec3(.18,.145,.112),sat(.27+dust*.78));
    vec3 mist=neb*f*1.43+vec3(.00023,.00039,.00083);
    return mist+stars(d,86.,.069,4.9,aa)+stars(d,185.,.101,1.5,aa)+stars(d,348.,.094,.51,aa);
}
float gas(float a,float r,float ph,float lod){
    float u=a+ph*exp(-4.2*r);
    return (exp2(17.1141*textureLod(plasma,vec2(u,(r-.125)/.75),lod).r)-1.)/512.;
}
vec3 disk(vec2 angle,float r,float offset,float blend,float dr,float da){
    if(r<.127||r>.83)return vec3(0.);
    float lod=clamp(log2(max(1.,max(da*2048.,dr*3072.)))-.92,0.,5.);
    float a=angle.x+offset;
    float v=gas(a,r,.31+2.17*time,lod);
    float u=gas(a,r,.31+2.17*(time-1.),lod);
    float lum=mix(v,u,blend);
    float rad=.4*exp(3.68887945*r);
    float T=clamp(pow(1.32/rad,.59)*(.73+.16*log(max(.012,lum*.245*pow(rad/.91,2.64)))),.085,1.22);
    vec3 color=vec3(1.,.165+.49*T+.05*T*T*T,.036+.13*T+.297*T*T*T);
    return lum*color;
}
float opacity(float r){
    return smoothstep(.135,.21,r)*(1.-smoothstep(.49,.785,r));
}
vec3 sheet(vec3 xy,float dt){
    float x=xy.x,y=xy.y,z=xy.z;
    float roll=fbm(vec3(x+dt,y*4.5,z*8.)*2.2);
    float dy=y+.073*roll;
    vec3 p=vec3(x+.84*dt,dy*4.6,z);
    float lace=fbm(p*6.8);
    float grit=fbm((p-vec3(.12*dt,0.,0.))*30.);
    float h=abs(dy+.6*z+.023*lace);
    float a=h/(.09+.049*smoothstep(.86,3.6,abs(x)));
    float v=exp(1.01*(lace*3.2+roll*3.4+grit*1.85)-2.55*a);
    float c=.7*exp(-1.65*a);
    return vec3(1.,.35+.65*c,.084+.68*c)*v;
}
vec3 atmosphere(vec3 p,float blend){
    if(abs(p.z)>.26||abs(p.y)>.95||abs(p.x)>8.)return vec3(0.);
    float edge=(1.-.975*smoothstep(.65,5.85,abs(p.x)))*(1.-smoothstep(4.,8.,abs(p.x)));
    float amp=3.22*(1.-smoothstep(.035,.26,abs(p.z)))*edge*(.92+.25*smoothstep(-2.,1.,p.x));
    return amp*mix(sheet(p,4.95*time),sheet(p,4.95*(time-1.)),blend);
}
void main(){
    vec2 q=(uv-.5-center)*span;
    float radius=max(length(q),.000001);
    vec3 offset=q.x*rightV+q.y*upV;
    float dist=86.;
    vec3 w=normalize(eye-offset/dist);
    vec3 d=normalize(offset+eye*(radius*radius/dist)+rightV*1e-8);
    float b=radius*inversesqrt(1.+radius*radius/(dist*dist));
    float angle=atan(w.z*hemi,-d.z*hemi);
    if(angle<0.)angle+=TAU;
    // The crossing at the observer moves across the boundary between tables.
    float lookupAngle=angle>PI?angle-PI:angle;
    vec3 pos=w*cos(angle)+d*sin(angle);
    float az=.5+atan(pos.y,pos.x)/TAU;
    float idx=(atan(3.*(b-1.))+1.24904577)/2.8198421;
    vec3 r=sampleTable(orbitMap,vec2(idx,(lookupAngle*(768./PI)+.5)/769.)).xyz;
    if(angle>PI)r=vec3(r.yz,1.);
    vec3 e=sampleTable(escapeMap,vec2(idx,.5)).xyz;
    vec3 ray=normalize(w*e.x+d*e.y+w*1e-7);
    float width=max(length(dFdx(ray)),length(dFdy(ray)));
    float dop=d.y*w.x-d.x*w.y;
    float front=cos(angle);
    float weight=.5-.5*cos(time*PI);
    vec3 dr=fwidth(r);
    float da=length(fwidth(pos.xy))/TAU;
    vec2 an=vec2(az,angle);
    vec3 top=disk(an,r.x,0.,weight,dr.x,da);
    vec3 low=disk(an,r.y,.5,weight,dr.y,da);
    vec3 fine=disk(an,r.z,0.,weight,dr.z,da);
    float op=opacity(r.x);
    float f=(.33+1.76*smoothstep(-.94,.45,front))*(1.-.87*smoothstep(.34,.75,r.x));
    float g=.115*(1.-.925*smoothstep(.27,.675,r.y))*(1.-.995*op);
    float side=smoothstep(0.,.04,abs(eye.z));
    f=mix(mix(.214*(1.-.9*smoothstep(.3,.71,r.x)),f,smoothstep(-.92,.05,front)),f,side);
    g=mix(.214*(1.-.9*smoothstep(.3,.71,r.y))*(1.-.995*op),g,side);
    vec3 light=(top*f+low*g+fine*.18)*.62*(1.+dop*.46*vec3(.42,.72,.98));
    if(e.z>.001)light+=sky(ray,width)*e.z*(1.-.97*max(op,opacity(r.y)));
    float delta=abs(b-1.002);
    float line=1.14*(1.-smoothstep(.0004,.0034+px*.45,delta))*min(1.,.005/px)+.064*(1.-smoothstep(0.,.024,delta));
    light+=.21*line*vec3(1.,.64,.33);
    light+=atmosphere(vec3(b*dop,b*d.z,w.z),weight);
    // Logarithmic encoding retains HDR highlights on low-precision buffers.
    pixel=vec4(log2(1.+min(light,vec3(180.))*32.)/13.,1.);
}
