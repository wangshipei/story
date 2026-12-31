// RGB24 in/out. Exposure-integrated rain streaks at three distances from the
// camera, with hand-placed holdouts for the awning, actors and umbrella.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <random>
#include <vector>

using namespace std;
constexpr int W=1920, H=804, N=W*H;
using Frame=vector<unsigned char>;
float ramp(float a,float b,float x){
    float t=clamp((x-a)/(b-a),0.f,1.f);
    return t*t*(3-2*t);
}
float mask(int shot,float x,float y){
    switch(shot){
        case 1:return 1-ramp(.07f,.14f,x+.18f*y);
        case 2:return .28f*ramp(.87f,.95f,x);
        case 3:return ramp(.16f,.22f,x)*(1-ramp(.50f,.57f,x)+ramp(.84f,.90f,x))
                     *ramp(.19f,.28f,y+(.5f-x)*.4f);
        case 4:return ramp(.15f,.21f,x)*(1-ramp(.55f,.59f,x)+ramp(.73f,.77f,x));
        case 6:return (1-ramp(.10f,.18f,x)+ramp(.73f,.78f,x))*ramp(.15f,.25f,y);
        case 7:return ramp(.68f,.74f,x);
        case 8:return .9f;
        case 11:return .47f*ramp(.42f,.5f,x)*(1-ramp(.25f,.52f,y));
        case 12:return .3f*ramp(.40f,.48f,x)*(1-ramp(.05f,.17f,y));
        case 14:return .52f*(1-ramp(.05f,.17f,x)+ramp(.88f,.97f,x));
        case 15:return .47f*(1-ramp(.12f,.23f,x)+ramp(.4f,.46f,x)*(1-ramp(.50f,.54f,x))+ramp(.81f,.95f,x));
        case 17:return 1-ramp(.15f,.24f,x+.29f*y);
        case 18:return .45f*ramp(.94f,.99f,x);
        case 19:return ramp(.20f,.27f,x)*((1-ramp(.29f,.36f,x))
                    +ramp(.33f,.39f,x)*(1-ramp(.52f,.57f,x))*ramp(.37f,.44f,y)
                    +ramp(.86f,.93f,x)*ramp(.23f,.29f,y));
        case 20:return ramp(.18f,.26f,x-.16f*max(0.f,y-.62f))
                    *(.94f+.47f*ramp(.67f,.90f,x));
        case 21:return .85f;
        case 29:return .12f+.84f*ramp(.49f,.63f,x-.08f*y);
        case 30:return .09f+.59f*ramp(.76f,.89f,x-.13f*y);
        default:return 0;
    }
}
struct Drop {float x,y,velocity,slope,width,alpha;};
int main(int argc,char** argv){
    if(argc!=3)return 2;
    const int shot=atoi(argv[1]),frames=atoi(argv[2]);
    mt19937 rng(914280+shot);
    uniform_real_distribution<float> rand01(0,1);
    vector<Drop> drops;
    Frame base(3*N), out(3*N);
    vector<float> area(N), rain(N), axis(N);
    if(fread(base.data(),1,3*N,stdin)!=3*N)return 1;
    for(int i=0;i<N;i++){
        float x=(i%W)/(float)W,y=(i/W)/(float)H;
        area[i]=mask(shot,x,y);
        axis[i]=x+.32f*(y-.5f);
    }
    for(int d=0;d<3;d++) {
        float velocity=950*(1<<d);
        int count=(shot==20?1500:900)/(1<<(2*d));
        for(int j=0;j<count;j++){
            drops.push_back({rand01(rng)*(W+300),rand01(rng)*(H+300),
                velocity*(.85f+.3f*rand01(rng)),
                (shot==8?-.31f:-.08f)+.05f*rand01(rng),
                .8f+.45f*d+.33f*rand01(rng),
                (.022f+.14f*powf(rand01(rng),3))*(shot==8?.65f:1.f)});
        }
    }
    for(int frame=0;frame<frames;frame++){
        fill(rain.begin(),rain.end(),0.f);
        float t=frame/24.f;
        for(auto &p:drops){
            float len=p.velocity/48.f;
            p.y+=p.velocity/24.f;
            p.x+=p.slope*p.velocity/24.f;
            if(p.y>H+175){p.y-=H+300;p.x=rand01(rng)*(W+300);}
            for(int y=max(0,(int)(p.y-len));y<min(H,(int)p.y);y++){
                float u=(p.y-y)/len, x=p.x+(y-p.y)*p.slope;
                float opacity=p.alpha*min(1.f,6*min(u,1-u));
                for(int j=max(0,(int)x-2);j<=min(W-1,(int)x+2);j++){
                    rain[y*W+j]+=opacity*max(0.f,1-abs(x-j)/p.width);
                }
            }
        }
        float breath=1.f+.015f*sinf(1.91f*t)+.009f*sinf(3.77f*t);
        float sweep=-.33f+.49f*t;
        float flash=ramp(2.73f,2.965f,t);
        for(int i=0;i<N;i++){
            float opacity=rain[i]*area[i];
            float light=1.f,fog=0.f;
            if(shot==20){
                light=1.f+area[i]*(breath-1.f);
            }else if(shot==7){
                float beam=ramp(-.38f,.04f,sweep-axis[i]);
                light=.38f+beam*.68f+.43f*ramp(1.88f,2.95f,t);
                fog=.025f*beam+.8f*flash;
            }else if(shot==8){
                fog=.34f*(1-ramp(0,.24f,t));
                light=1-.64f*ramp(2.7f,4.f,t);
            }
            for(int c=0;c<3;c++){
                float src=base[3*i+c]*light;
                src+=(194+14*c-src)*opacity;
                src+=(245+5*c-src)*fog;
                out[3*i+c]=(unsigned char)clamp(src+.5f,0.f,255.f);
            }
        }
        if(fwrite(out.data(),1,3*N,stdout)!=3*N)return 3;
    }
}
