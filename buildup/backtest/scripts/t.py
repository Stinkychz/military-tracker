import warnings;warnings.filterwarnings('ignore')
import sys,json,math
from train import *
from labels import G
sys.path.insert(0,'/tmp/v2')
from sizes import SZ
m=pd.read_csv('/tmp/lab/mb/MIDB 5.0.csv');ex=[]
for _,g in m[m.styear>=1946].groupby('dispnum'):
    for r in g[g.hostlev>=4].itertuples():
        for s in g[g.sidea!=r.sidea].itertuples():
            if r.endyear<1993 and r.endmon>0: ex.append((G.get(r.stabb,r.stabb),G.get(s.stabb,s.stabb),pd.Timestamp(r.endyear,r.endmon,min(max(r.endday,1),28))))
ex+=[(a,b,pd.Timestamp(t)) for a,b,t in json.load(open('extra-force.json'))['events']]
for a,b,t in ex:
    k=(a,b);Y[k]=np.sort(np.r_[Y.get(k,np.array([],int)),d0(t)])
def last(a,b,d):
    v=Y.get((a,b),np.array([]));j=np.searchsorted(v,d+1);return min(max(d-v[j-1],7),9999) if j else 9999
if __name__=='__main__':
    R=pd.read_pickle('trainR.pkl');ln=lambda R:np.log([last(a,b,d) for a,b,d in R[['a','b','d']].itertuples(index=False)]).reshape(-1,1)
    x=ln(R);tm=LogisticRegression().fit(x,R.y);print('track',tm.intercept_,tm.coef_,'n',len(R))
    # T1
    T=sample(2010,2014);T=T[T.d<d0('2014-10-01')];fill(T);y=T.y.values;print('T1 n',len(T))
    a=R.y[R.past==1].mean();b=R.y[R.past==0].mean()
    p=tm.predict_proba(ln(T))[:,1];q0=np.full(len(T),R.y.mean());q1=np.where(T.past==1,a,b)
    rep(y,q0,'average');rep(y,q1,'fought last year');rep(y,p,'track')
    g=(T.a+T.b).values;u=np.unique(g);ix={k:np.where(g==k)[0] for k in u};rng=np.random.default_rng(0)
    for nm,q in(('avg',q0),('last year',q1)):
        dl=(q-y)**2-(p-y)**2;S=np.array([(dl[ix[k]].sum(),len(ix[k])) for k in u])
        bs=[(lambda s:s[:,0].sum()/s[:,1].sum())(S[rng.integers(0,len(u),len(u))]) for _ in range(3000)];print('gain over',nm,dl.mean().round(4),np.percentile(bs,[2.5,97.5]).round(4))
    for lo,hi in((0,.02),(.02,.05),(.05,.1),(.1,.2),(.2,.4),(.4,.6),(.6,1)):
        k=(p>=lo)&(p<hi); 
        if k.sum():print(f'{lo}-{hi} n{k.sum()} said {p[k].mean():.2f} true {y[k].mean():.2f}')
    json.dump(dict(b0=float(tm.intercept_[0]),b1=float(tm.coef_[0][0])),open('track.json','w'))
