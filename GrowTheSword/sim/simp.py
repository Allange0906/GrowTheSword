import random, statistics, math
from sim2 import P, STATES, W
def curve(base=100,a=1.32,b=.055,tier=1.7):
    p=[base]
    for n in range(1,21):
        r=a+b*(n-1)
        if n in (4,8,12,16): r*=tier
        p.append(p[-1]*r)
    return p
PR=curve()
JUMP=[(2,.6),(3,.25),(4,.1),(5,.05)]
def appraise(rng):
    r=rng.random()
    if r<.05: return rng.uniform(2,3)
    if r<.13: return rng.uniform(.4,.6)
    return math.exp(rng.gauss(-.0162,.18))
DR=lambda n:0 if n<5 else .02 if n<10 else .06 if n<15 else .2
CR=lambda n:0 if n>=14 else .10 if n<10 else .05
def play(rng,budget,cfg):
    c,tf,qp=cfg['c'],cfg['tf'],cfg.get('quick',400)
    cost=lambda n:max(10,round(PR[n]*c))
    lvl=0;gold=3000;best=0;tickets=0;t=0;peak=0;shards=0;SN=cfg.get('shard',99);SF=cfg.get('sfrom',10)
    while t<budget:
        t+=1
        st=rng.choices(STATES,W)[0]; name,_,sm,dm,cm,slm=st
        if lvl>=10 and name=="ember": continue
        if lvl>=15 and name=="overheat": continue
        if lvl==0 and gold>=qp: gold-=qp; lvl=5; t+=2; continue
        cc=cost(lvl)*cm
        if lvl>=15 and tickets==0 and shards>=SN: shards-=SN; tickets=1
        if lvl>=15 and tickets==0 and gold>=PR[lvl]*tf+cc: gold-=PR[lvl]*tf; tickets=1
        if gold<cc:
            if lvl==0: gold+=50; continue
            gold+=PR[lvl]*slm*appraise(rng); lvl=0; continue
        gold-=cc
        if rng.random()<min(.99,P[lvl]*sm):
            up=1
            if rng.random()<CR(lvl)*(3 if name=='black' else 1.5 if name=='blue' else 1):
                r=rng.random();a=0
                for j,p in JUMP:
                    a+=p
                    if r<a: up=j;break
                up=max(1,min(up,15-lvl))
            lvl=min(20,lvl+up); best=max(best,lvl)
            if lvl==20: return 20,gold
        else:
            if lvl<5: continue
            if rng.random()<DR(lvl)*dm:
                if tickets and lvl>=15: tickets-=1
                else:
                    if lvl>=SF: shards+=1
                    lvl=0
            elif lvl>=15 or rng.random()<(.30 if lvl<10 else .45): lvl-=1
        peak=max(peak,gold)
    return best,gold
def run(cfg,seeds=5,secs=(5,10)):
    c=[];g=[]
    for s in range(seeds):
        rng=random.Random(11000+s); r=[]
        for i in range(500):
            sec=rng.uniform(*secs); r.append(play(rng,int(5*3600/sec),cfg))
        c.append(sum(1 for x in r if x[0]>=20)); g.append(statistics.median(x[1] for x in r))
    return dict(p20=round(statistics.mean(c),1),rng=(min(c),max(c)),gold_median=round(statistics.mean(g)))
if __name__=='__main__':
    for c in (.03,.05,.08):
        for tf in (.25,):
            print(f'강화비=원가×{c}, 방지권=원가×{tf}',run(dict(c=c,tf=tf)),flush=True)
