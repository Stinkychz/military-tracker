import warnings;warnings.filterwarnings('ignore')
from train import *
z=np.load('train.npz');X,y,dd=z['X'],z['y'],z['d'];R=pd.read_pickle('trainR.pkl')
yr=1990+dd/365.25; tr=dd<d0('2002-10-01');va=yr>=2003
A={}
for (a,b),v in Y.items(): A.setdefault(a,[]).append((b,v))
def track(a,b,d):
    v=Y.get((a,b),np.array([])); n=lambda w:np.searchsorted(v,d+1)-np.searchsorted(v,d-w)
    v1,v5=n(365),n(1825); last=d-v[np.searchsorted(v,d+1)-1] if np.searchsorted(v,d+1) else 9999
    oth=sum(1 for q,w in A.get(a,[]) if q!=b and np.searchsorted(w,d+1)>np.searchsorted(w,d-1825))
    return [np.log1p(v1),np.log1p(v5),np.log(max(last,7)),np.log1p(oth),np.log1p(n(90))]
if __name__=='__main__':
    T=np.array([track(a,b,d) for a,b,d in R[['a','b','d']].itertuples(index=False)]);np.save('T.npy',T)
    i=lambda *n:[NAMES.index(k) for k in n]
    sm=X[:,i('ab30_ult','ab30_post','ab30_force','ab365_force','ba30_force','ab30_coop','ab30_thr','ab7_ult')]
    rel=np.c_[X[:,i('ab30_thr','ab30_post','ab30_force')]-X[:,i('ab365_thr','ab365_post','ab365_force')]]
    P={}
    for n,Z in {'track':T,'track1':T[:,[2]],'track+small':np.c_[T,sm],'track+rel':np.c_[T,rel],'track+small+rel':np.c_[T,sm,rel]}.items():
        for mn,m in dict(lr=make_pipeline(StandardScaler(),LogisticRegression(C=.01,max_iter=3000)),hgb=HG(max_iter=100,learning_rate=.05,max_leaf_nodes=5,min_samples_leaf=300,l2_regularization=20)).items():
            m.fit(Z[tr],y[tr]);p=m.predict_proba(Z[va])[:,1];P[n,mn]=p;rep(y[va],p,n+' '+mn)
            if mn=='lr':print('   ',m[-1].coef_.round(2))
