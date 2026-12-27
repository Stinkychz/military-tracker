# Chosen on 2003-2010: average of logistic (C=.1) and trees (15 leaves, 150 rounds, min 60), both fitted on fresh and late rows. Run once.
import sys;sys.path.insert(0,'/tmp/n')
from hist import *
R=pd.read_pickle('/tmp/n/HR.pkl');F=pd.read_pickle('/tmp/n/HF.pkl');ys=range(2012,2027);te=R[(R.t>='2012-01-01')&(R.t<='2026-08-01')].reset_index(drop=True);y=te.y.values;RF=pd.concat([R,F]).sort_values('t')
p0=roll(F,te,BASE,mk,ys);L=roll(RF,te,BASE+X,lambda:mk(.1),ys);G=roll(RF,te,BASE+X,lambda:hg(n=150,l=15,m=60),ys);p1=(L+G)/2
np.savez('/tmp/n/hf.npz',p0=p0,L=L,G=G,y=y)
e0,e1=br(p0,y),br(p1,y);ids=te.i.values;U=np.unique(ids);ix=[np.where(ids==i)[0] for i in U];rg=np.random.default_rng(1);d=e0-e1
a=np.array([d[j].sum() for j in ix]);n=np.array([len(j) for j in ix]);w=rg.integers(0,len(U),(4000,len(U)))
print(len(te),len(U),'H0',e0.mean(),'new',e1.mean(),'gain',d.mean(),np.percentile(a[w].sum(1)/n[w].sum(1),[2.5,97.5]),'| log only',br(L,y).mean(),'trees',br(G,y).mean())
for k,p in(('H0',p0),('new',p1)):
    m=p.max(1);h=p.argmax(1)==y;b=pd.cut(m,[0,.4,.5,.6,.7,1]);o=pd.DataFrame(dict(b=b,m=m,h=h)).groupby('b',observed=True).agg(said=('m','mean'),came=('h','mean'),n=('h','size'));print(k,'hit',h.mean());print(o.round(3).to_string())
    f=p.ravel();o1=np.eye(4)[y].ravel();q=np.digitize(f,np.arange(.05,1,.05));print('calibration error',sum(abs(f[q==j].mean()-o1[q==j].mean())*(q==j).mean() for j in np.unique(q)))
print(pd.DataFrame(dict(y=te.t.dt.year,d=d)).groupby('y').d.mean().round(3).to_dict())
