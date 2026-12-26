import numpy as np,pandas as pd,datetime as D
from feats import *
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import HistGradientBoostingClassifier as HG
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
from sklearn.metrics import roc_auc_score
d0=lambda t:(pd.Timestamp(t)-pd.Timestamp('1990-01-01')).days
f=F(); L=pd.read_pickle('labels.pkl'); L['d']=[d0(t) for t in L.t]
Y={k:np.sort(g.d.values) for k,g in L.groupby(['a','b'])}
def outcome(a,b,d,h=90):  # force on days d+1..d+h, as the assessment uses news through day d-1
    v=Y.get((a,b)); 
    if v is None: return 0
    i,j=np.searchsorted(v,[d+1,d+h+1]); return int(j>i)
def past(a,b,d):
    v=Y.get((a,b)); 
    if v is None: return 0
    i,j=np.searchsorted(v,[d-365,d+1]); return int(j>i)
ISO={x for k in Y for x in k}
# countries only: drop regions/organisations by keeping codes that appear in a country list
import json
CTY=set(open('iso3.txt').read().split())
def mondays(y0,y1):
    s=pd.date_range(f'{y0}-01-01',f'{y1}-12-31',freq='W-MON'); return [d0(x) for x in s]
prs=[p for p in f.pairs if p[0] in CTY and p[1] in CTY]
def sample(y0,y1,last='2014-10-01'):
    R=[]
    # monthly counts of codes 13,15,17 for all pairs, vectorised per pair
    M=np.array(mondays(y0,y1)); M=M[M<d0(last)] if last else M
    S=np.zeros((len(prs),len(M)),dtype=np.float32)
    for i,p in enumerate(prs):
        d,c=f.p[p]; k=c[:,0]+c[:,2]+c[:,3]; S[i]=k[np.searchsorted(d,M)]-k[np.searchsorted(d,M-30)]
    for j,d in enumerate(M):
        o=np.argsort(-S[:,j])[:25]
        for i in o:
            if S[i,j]>=3: R.append((*prs[i],int(d)))
    return pd.DataFrame(R,columns=['a','b','d'])
def fill(R):
    X=np.array([f.vec(a,b,d) for a,b,d in R[['a','b','d']].itertuples(index=False)])
    R['y']=[outcome(a,b,d) for a,b,d in R[['a','b','d']].itertuples(index=False)]; R['past']=[past(a,b,d) for a,b,d in R[['a','b','d']].itertuples(index=False)]
    return X
def models(): 
    return dict(lr=make_pipeline(StandardScaler(),LogisticRegression(C=.02,max_iter=3000)),
      hgb=HG(max_iter=150,learning_rate=.04,max_leaf_nodes=8,min_samples_leaf=200,l2_regularization=10))
def rep(y,q,n): print(f'{n:18s} Brier {np.mean((q-y)**2):.4f} AUC {roc_auc_score(y,q):.3f} mean {q.mean():.3f}/{y.mean():.3f}')
if __name__=='__main__':
    R=sample(1993,2009); X=fill(R); y=R.y.values; yr=np.array([(pd.Timestamp('1990-01-01')+pd.Timedelta(days=int(d))).year for d in R.d])
    print(len(R),y.mean(),R.groupby(['a','b']).size().sort_values(ascending=False).head(12).to_dict())
    # gap of 90 days between train and validation
    tr=(R.d.values<d0('2002-10-01'));va=yr>=2003
    pr=lambda m:(y[tr&(R.past.values==1)].mean(),y[tr&(R.past.values==0)].mean())
    a,b=pr(0); rep(y[va],np.full(va.sum(),y[tr].mean()),'average');rep(y[va],np.where(R.past.values[va]==1,a,b),'fought last year')
    for n,m in models().items(): m.fit(X[tr],y[tr]);rep(y[va],m.predict_proba(X[va])[:,1],n)
    np.savez('train.npz',X=X,y=y,d=R.d.values,past=R.past.values);R.to_pickle('trainR.pkl')
