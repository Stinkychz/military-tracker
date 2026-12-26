from t3 import *
import t2
z=np.load('t3.npz');X,y,tr,te=z['X'],z['y'],z['tr'],z['te'];S=pd.read_pickle('t3.pkl')
def fit(c,k): return LogisticRegression(C=1).fit(X[k][:,c],y[k])
g=(S.a+S.b).values[te];u=np.unique(g);ix=[np.where(g==k)[0] for k in u];rng=np.random.default_rng(0)
def bt(p,q):
    dl=(p-y[te])**2-(q-y[te])**2;s=np.array([(dl[i].sum(),len(i)) for i in ix]);b=[(lambda z:z[:,0].sum()/z[:,1].sum())(s[rng.integers(0,len(u),len(u))]) for _ in range(3000)];return dl.mean().round(4),np.percentile(b,[2.5,97.5]).round(4)
P={}
for n,c in {'track':[0],'track+threats+alerts':[0,2,4]}.items():
    m=fit(c,tr);P[n]=m.predict_proba(X[te][:,c])[:,1];rep(y[te],P[n],n);print(m.coef_.round(3),m.intercept_.round(3))
avg=np.full(te.sum(),y[tr].mean());f=P['track+threats+alerts'];print('v avg',bt(avg,f),'v track',bt(P['track'],f))
for lo,hi in((0,.05),(.05,.15),(.15,.3),(.3,.5),(.5,.7),(.7,1.01)):
    k=(f>=lo)&(f<hi);print(lo,hi,k.sum(),len(set(g[k])),'said %.2f true %.2f'%(f[k].mean(),y[te][k].mean()) if k.any() else '')
print('hits',((f>=.5)&(y[te]==1)).sum(),'false',((f>=.5)&(y[te]==0)).sum(),'missed',((f<.5)&(y[te]==1)).sum())
# T2 as is
D=t2.load();raw=[]
for fn in ['us-1990-2003','us-2004-2022','us-2023-2026','non-us']:
    for c in json.load(open(t2.B+fn+'.json')):
        for a in c['assess']: raw.append((c['id'],pd.Timestamp(a['date']),a['signals']))
sg={(i,t):s for i,t,s in raw};c=[0,2,4]
XX=np.array([[math.log(l),math.log1p(sg[i,t]['deadline']),math.log1p(sg[i,t]['air']+sg[i,t]['naval']+sg[i,t]['ground'])] for i,t,l in D[['id','t','last']].itertuples(index=False)])
for nm,k in(('trained to 2004',tr),('trained on all',np.ones(len(y),bool))):
    m=fit(c,k);q=m.predict_proba(XX)[:,1];print(nm,m.coef_.round(3),m.intercept_.round(3),'T2 as-is',round(t2.br(D,q),3),'AUC %.2f'%roc_auc_score(D.y,q),'gain v m1',t2.boot(D,D.old.values,q),'v avg',t2.boot(D,t2.loco(D,[]),q),'mean',q.mean().round(2),D.y.mean().round(2))
r=(q+D.old.values)/2;print('exploratory: mean of new and method1',round(t2.br(D,r),3),'AUC %.2f'%roc_auc_score(D.y,r),t2.boot(D,D.old.values,r),t2.boot(D,t2.loco(D,[]),r))
v=Y.get(('USA','CUB'),[]);print('US-Cuba last force',[str(pd.Timestamp('1990-01-01')+pd.Timedelta(days=int(x)))[:10] for x in v][-4:], 'iran',[str(pd.Timestamp('1990-01-01')+pd.Timedelta(days=int(x)))[:10] for x in Y['USA','IRN']][-3:])
