import sys;sys.path.insert(0,'/tmp/n')
from hist import *
def build2(g):
    R=[]
    for i,x in g.groupby('conflict_new_id'):
        dd=np.bincount(x.d,weights=x.best,minlength=NN);c=np.r_[0,np.cumsum(dd)];h=np.r_[0,np.cumsum(dd>0)];on=np.where(dd>0)[0];it=int(x.gwnob.notna().mean()>.5)
        for mi,t in enumerate(pd.date_range('1991-01-01','2026-09-01',freq='MS')):
            t_=D0(t);k=D0((t-pd.DateOffset(months=1+mi%2))-pd.Timedelta(days=1))+1;s=lambda v,a,b:v[max(b,0)]-v[max(a,0)]
            if s(c,k-365,k)<25:continue
            last=on[on<k][-1]
            R.append((i,t,it,np.log1p(k-1-last),np.log1p(s(h,k-30,k)),np.log1p(s(h,k-90,k)),np.log1p(s(h,k-365,k)),np.log1p(s(c,k-90,k)),np.log1p(s(c,k-365,k)),(t_-k)/30,s(h,k-90,k),int(s(h,t_-30,t_)>0),int(s(h,t_+1,t_+31)>0),int(s(h,t_+1,t_+91)>0),int(s(h,t_+1,t_+31)>=8)))
    return pd.DataFrame(R,columns='i t inter since h30 h90 h365 d90 d365 lag n90 fresh y30 y90 y8'.split())
g=ucdp();R=build2(g);R.to_pickle('/tmp/n/att.pkl');A=['inter','since','h30','h90','h365','d90','d365','lag'];R['q']=pd.cut(R.n90,[-1,0,2,9,999],labels=False)
te=R[(R.t>='2012-01-01')&(R.t<='2026-08-01')].reset_index(drop=True);U=np.unique(te.i);ix=[np.where(te.i.values==i)[0] for i in U];rg=np.random.default_rng(1);W=rg.integers(0,len(U),(4000,len(U)))
def ci(d):a=np.array([d[j].sum() for j in ix]);n=np.array([len(j) for j in ix]);return np.percentile(a[W].sum(1)/n[W].sum(1),[2.5,97.5]).round(4)
for Y,L in(('y30',31),('y90',91),('y8',31)):
    P={k:np.zeros(len(te)) for k in('rate1','rate2','A','B')}
    for yr in range(2012,2027):
        q=(te.t.dt.year==yr).values;tr=R[R.t<=pd.Timestamp(yr,1,1)-pd.Timedelta(days=L+3)];P['rate1'][q]=tr[Y].mean();P['rate2'][q]=te.q[q].map(tr.groupby('q')[Y].mean())
        for k,cc in(('A',A),('B',A+['fresh'])):P[k][q]=mk(1).fit(tr[cc],tr[Y]).predict_proba(te.loc[q,cc])[:,1]
    y=te[Y].values;e={k:2*(v-y)**2 for k,v in P.items()};print('\n',Y,'share',y.mean().round(3),{k:round(v.mean(),4) for k,v in e.items()},'A v rate2',ci(e['rate2']-e['A']),'B v A',ci(e['A']-e['B']))
    for k in('A','B'):
        b=np.digitize(P[k],np.arange(.1,1,.1));print(k,[(round(P[k][b==j].mean(),2),round(y[b==j].mean(),2),int((b==j).sum())) for j in np.unique(b)])
    m=((te.n90>=1)&(te.n90<=9)).values;print('few-attack rows like Iran',m.sum(),{k:round(v[m].mean(),4) for k,v in e.items()},'share',y[m].mean().round(2),'inter only share',y[m&(te.inter==1)].mean().round(2),(m&(te.inter==1)).sum())
