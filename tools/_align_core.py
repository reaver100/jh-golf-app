"""사용자가 카카오지도에 표시해 보낸 그림을, 내가 저장해둔 카카오 기준지도에 맞춘다.
   둘 다 같은 카카오 렌더링이고 북쪽이 위라서 배율+평행이동만 찾으면 된다."""
from PIL import Image
import numpy as np, math, collections, sys

BASE='/tmp/kakao_all.png'
MPP=1.5244; MLAT=111320.0; MLNG=111320*math.cos(37.993*math.pi/180)
LAT0,LNG0=37.9995,127.3720

def gray(im): return np.array(im.convert('L')).astype(np.float32)

def mask_marks(im):
    a=np.array(im.convert('RGB')).astype(int); R,G,B=a[:,:,0],a[:,:,1],a[:,:,2]
    red=(R>120)&(R-G>60)&(R-B>60)
    blue=(B>100)&(B-R>50)&(B-G>40)
    return red,blue

def blobs(mask,minsz=150):
    H,W=mask.shape; seen=np.zeros_like(mask,bool); out=[]
    for y in range(H):
        for x in range(W):
            if mask[y,x] and not seen[y,x]:
                q=collections.deque([(y,x)]); seen[y,x]=True; pts=[]
                while q:
                    cy,cx=q.popleft(); pts.append((cy,cx))
                    for dy in(-2,-1,0,1,2):
                        for dx in(-2,-1,0,1,2):
                            ny,nx=cy+dy,cx+dx
                            if 0<=ny<H and 0<=nx<W and mask[ny,nx] and not seen[ny,nx]:
                                seen[ny,nx]=True; q.append((ny,nx))
                if len(pts)>=minsz:
                    ys=[p[0] for p in pts]; xs=[p[1] for p in pts]
                    out.append((sum(xs)/len(xs),sum(ys)/len(ys),len(pts)))
    return out

def ncc_best(small,big):
    """small을 big 안에서 찾아 최적 위치와 점수를 돌려준다(정규화 상관)."""
    s=small-small.mean(); b=big
    sh,sw=s.shape; H,W=b.shape
    if sh>H or sw>W: return None
    # 적분영상으로 평균/분산
    ii=np.cumsum(np.cumsum(b,0),1); ii2=np.cumsum(np.cumsum(b*b,0),1)
    def box(I,y,x,h,w):
        a=I[y+h-1,x+w-1]
        a-=I[y-1,x+w-1] if y>0 else 0
        a-=I[y+h-1,x-1] if x>0 else 0
        a+=I[y-1,x-1] if y>0 and x>0 else 0
        return a
    best=(-2,0,0)
    f=np.fft.rfft2(b); g=np.fft.rfft2(s[::-1,::-1],b.shape)
    corr=np.fft.irfft2(f*g,b.shape)
    n=sh*sw
    for y in range(0,H-sh+1,1):
        for x in range(0,W-sw+1,1):
            c=corr[y+sh-1,x+sw-1]
            su=box(ii,y,x,sh,sw); su2=box(ii2,y,x,sh,sw)
            var=su2-su*su/n
            if var<=1e-3: continue
            v=c/ (math.sqrt(var)*math.sqrt((s*s).sum()))
            if v>best[0]: best=(v,x,y)
    return best

def align(user_png, scales=None, sub=4):
    base=Image.open(BASE); u=Image.open(user_png)
    red,blue=mask_marks(u)
    ua=np.array(u.convert('RGB')).astype(float)
    # 표시(빨강/파랑)를 주변색으로 지워서 매칭을 방해하지 않게
    m=(red|blue)
    clean=np.array(u.convert('RGB'))
    clean[m]=[200,220,200]
    uc=Image.fromarray(clean)
    bg=gray(base); best=None
    if scales is None: scales=[x/100 for x in range(70,181,2)]
    for sc in scales:
        w=int(uc.width*sc); h=int(uc.height*sc)
        if w<60 or h<60 or w>bg.shape[1] or h>bg.shape[0]: continue
        sm=gray(uc.resize((w,h),Image.LANCZOS))
        r=ncc_best(sm[::sub,::sub]*1.0, bg[::sub,::sub]*1.0)
        if r and (best is None or r[0]>best[0]): best=(r[0],sc,r[1]*sub,r[2]*sub)
    return best, blobs(red), blobs(blue)

def to_ll(px,py,sc,ox,oy):
    bx=ox+px*sc; by=oy+py*sc
    return (LAT0-by*MPP/MLAT, LNG0+bx*MPP/MLNG)
