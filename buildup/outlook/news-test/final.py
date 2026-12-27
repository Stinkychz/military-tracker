exec(open('/tmp/n/fit.py').read())
g=ucdp();T,C=news();R=rows(g,T,C);F=rows(g,T,C,fixed=1);R.to_pickle('/tmp/n/R.pkl');F.to_pickle('/tmp/n/F.pkl')
N=['r','rs','rb'];tr=R[(R.t<'2011-01-01')];f0=F[F.t<'2011-01-01'];te=R[(R.t>='2012-01-01')&(R.t<='2026-08-01')].copy();y=te.y.values
print(len(te),te.i.nunique(),'missing news',te.miss.mean())
p={'V0':cap(mk().fit(f0[BASE],f0.y).predict_proba(te[BASE])),'V1':cap(mk().fit(tr[BASE],tr.y).predict_proba(te[BASE])),'V2':cap(mk().fit(tr[BASE+N],tr.y).predict_proba(te[BASE+N]))}
e={k:br(v,y) for k,v in p.items()};q=np.bincount(tr.y,minlength=4)/len(tr);e['usual']=br(np.tile(q,(len(te),1)),y)
for k,v in e.items():print(k,round(v.mean(),4))
ids=te.i.values;u=np.unique(ids);ix={i:np.where(ids==i)[0] for i in u};rg=np.random.default_rng(1)
def ci(d):
    a=np.array([d[ix[i]].sum() for i in u]);n=np.array([len(ix[i]) for i in u]);w=rg.integers(0,len(u),(4000,len(u)));return np.percentile(a[w].sum(1)/n[w].sum(1),[2.5,97.5]).round(4)
for a,b in (('V0','V2'),('V0','V1'),('V1','V2')):print(a,'-',b,round((e[a]-e[b]).mean(),4),ci(e[a]-e[b]))
m=(p['V0'].argmax(1)<=1)&(te.r.values>=np.log(2));print('key rows',m.sum(),{k:round(v[m].mean(),4) for k,v in e.items()},'outcomes',np.bincount(y[m],minlength=4),'V0 mean',p['V0'][m].mean(0).round(2),'V2',p['V2'][m].mean(0).round(2))
for k in ('V0','V1','V2'):
  print(k,'calib',[(round(p[k][:,j].mean(),3),round((y==j).mean(),3)) for j in range(4)])
for a,b in (('all','2012'),):
  h=(p['V0'].argmax(1)==y);print('V0 lagged top pick right',h.mean(),'said',p['V0'].max(1).mean())
FF=F[(F.t>='2012-01-01')&(F.t<='2026-08-01')];pp=cap(mk().fit(f0[BASE],f0.y).predict_proba(FF[BASE]));print('fresh records: err',br(pp,FF.y.values).mean(),'hit',(pp.argmax(1)==FF.y.values).mean())
