import random, statistics, sys
P=[0.95,0.90,0.85,0.80,0.75,0.70,0.65,0.60,0.55,0.50,0.45,0.40,0.36,0.33,0.30,0.28,0.26,0.25,0.25,0.25]
def price(n): return 100*1.5**n
def cost(n): return round(30*1.32**n)
STATES=[("ember",0.20,0.75,0.0,0.5,1.20),("steady",0.35,1.0,1.0,1.0,1.0),("blaze",0.25,1.12,1.0,1.3,1.0),
        ("overheat",0.12,1.25,2.0,1.0,0.85),("blue",0.04,1.40,1.0,2.0,1.30),("black",0.04,0.85,0.5,1.0,1.0)]
W=[s[1] for s in STATES]

def play(rng,budget,cfg):
    lvl=0;gold=3000;best=0;shards=0;fails=0
    t=0
    while t<budget:
        t+=1
        st=rng.choices(STATES,W)[0]; _,_,sm,dm,cm,slm=st
        if lvl>=10 and st[0]=="ember": continue
        if lvl>=15 and st[0]=="overheat": continue
        # quick forge 0->5
        if cfg.get("quick") and lvl==0 and gold>=cfg["quick"]:
            gold-=cfg["quick"]; lvl=5; t+=2; continue
        c=cost(lvl)*cm
        # protection ticket
        protect=False
        if cfg.get("prot") and lvl>=cfg.get("prot_from",17):
            pc=price(lvl)*cfg["prot"]
            if gold>=pc+c: gold-=pc; protect=True
            elif cfg.get("shard_cost") and shards>=cfg["shard_cost"]: shards-=cfg["shard_cost"]; protect=True
        if gold<c:
            if lvl==0: gold+=50; continue
            gold+=price(lvl)*slm; lvl=0; continue
        gold-=c
        bonus=0
        if cfg.get("pity"): bonus=min(cfg["pity"]*fails,cfg.get("pity_cap",0.1))
        if rng.random()<min(0.99,P[lvl]*sm+bonus):
            lvl+=1; fails=0; best=max(best,lvl)
            if lvl==20: return 20
        else:
            fails+=1
            if lvl<5: pass
            elif lvl<15: lvl-=1
            else:
                if rng.random()<0.15*dm:
                    if protect: pass
                    else:
                        lvl=0; shards+=1
    return best

def run(cfg,seeds=8):
    c=[]
    for s in range(seeds):
        rng=random.Random(1000+s); r=[]
        for i in range(500):
            secs=rng.uniform(5,10); r.append(play(rng,int(5*3600/secs),cfg))
        c.append(sum(1 for x in r if x>=20))
    return statistics.mean(c),min(c),max(c)

if __name__=="__main__":
    cfgs={
     "base":{},
     "quick600":{"quick":600},
     "prot50%_17+":{"prot":0.5,"prot_from":17},
     "prot30%_17+":{"prot":0.3,"prot_from":17},
     "prot50%_15+":{"prot":0.5,"prot_from":15},
     "pity1%cap5":{"pity":0.01,"pity_cap":0.05},
     "shard3":{"shard_cost":3,"prot":99,"prot_from":15},
    }
    for k,v in cfgs.items(): print(k,run(v),flush=True)
