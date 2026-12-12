import random,math,sys,json
from simp import PR,STATES,W,P,JUMP,appraise,DR,CR
def play(rng,budget,cfg):
    ratio=cfg['r'];tf=cfg.get('tf',2.0);buy=cfg.get('buy',True);hi=cfg.get('hi',1.0)
    cost=lambda n:max(10,round(PR[n]*ratio(n)))
    lvl=0;gold=3000;best=0;tickets=0;t=0;shards=0;SN=5;SF=15;forced=[];broke=0;spent=0
    while t<budget:
        t+=1
        st=rng.choices(STATES,W)[0]; name,_,sm,dm,cm,slm=st
        if lvl>=10 and name=="ember": continue
        if lvl>=15 and name=="overheat": continue
        if lvl<5 and best>=5: lvl=5; t+=1; continue
        cc=cost(lvl)*cm
        if lvl>=15 and tickets==0 and shards>=SN: shards-=SN; tickets=1
        if buy and lvl>=15 and tickets==0 and gold>=PR[lvl]*tf+cc: gold-=PR[lvl]*tf; tickets=1
        if gold<cc:
            if lvl==0: gold+=50; continue
            forced.append(lvl); gold+=PR[lvl]*slm*appraise(rng); lvl=0; continue
        gold-=cc; spent+=1
        if rng.random()<min(.99,P[lvl]*sm*(hi if lvl>=15 else 1)):
            up=1
            if rng.random()<CR(lvl)*(3 if name=='black' else 1.5 if name=='blue' else 1):
                r=rng.random();a=0
                for j,p in JUMP:
                    a+=p
                    if r<a: up=j;break
                up=max(1,min(up,15-lvl))
            lvl=min(20,lvl+up); best=max(best,lvl)
            if lvl==20: return dict(best=20,forced=forced)
        else:
            if lvl<5: continue
            if rng.random()<DR(lvl)*dm:
                if tickets and lvl>=15: tickets-=1
                else:
                    if lvl>=SF: shards+=1
                    lvl=0
            elif lvl>=15 or rng.random()<(.30 if lvl<10 else .45): lvl-=1
    return dict(best=best,forced=forced)
CFG2={
 'flat10':lambda n:.10,
 'taper':lambda n:.03 if n<10 else .05 if n<15 else .10,
 'taper2':lambda n:.03 if n<10 else .06 if n<15 else .12,
 'taper3':lambda n:.03 if n<10 else .05 if n<15 else .14,
 'taper4':lambda n:.02 if n<10 else .04 if n<15 else .15,
 'flat5':lambda n:.05,
}
CFG={
 'A_2-3-8':dict(r=lambda n:.02 if n<10 else .03 if n<15 else .08),
 'B_1-2-6_nobuy':dict(r=lambda n:.01 if n<10 else .02 if n<15 else .06,buy=False),
 'C_1-2-4_nobuy_hi90':dict(r=lambda n:.01 if n<10 else .02 if n<15 else .04,buy=False,hi=.9),
 'E80':dict(r=lambda n:.01 if n<10 else .02 if n<15 else .05,buy=False,hi=.8),
 'E70':dict(r=lambda n:.01 if n<10 else .02 if n<15 else .05,buy=False,hi=.7),
 'D_1-2-10':dict(r=lambda n:.01 if n<10 else .02 if n<15 else .10),
}
name=sys.argv[1];seeds=2
p20=[];allf=[];bests=[]
for s in range(seeds):
    rng=random.Random(11000+s);c=0
    for i in range(500):
        sec=rng.uniform(5,10);r=play(rng,int(5*3600/sec),CFG[name])
        c+=r['best']==20;allf+=r['forced'];bests.append(r['best'])
    p20.append(c)
bests.sort();n=len(bests)
fh=[sum(1 for f in allf if a<=f<=b)/(seeds*500) for a,b in [(5,9),(10,14),(15,19)]]
print(json.dumps(dict(name=name,p20=sum(p20)/seeds,rng=[min(p20),max(p20)],forced_per_player=round(len(allf)/(seeds*500),1),forced_by_tier=[round(x,1) for x in fh],best_median=bests[n//2],best_p90=bests[int(n*.9)],reach15=round(sum(b>=15 for b in bests)/n*100,1),reach12=round(sum(b>=12 for b in bests)/n*100,1)),ensure_ascii=False),flush=True)
