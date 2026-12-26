import warnings;warnings.filterwarnings('ignore')
from train import *
z=np.load('train.npz');X,y,dd,ps=z['X'],z['y'],z['d'],z['past'];R=pd.read_pickle('trainR.pkl')
yr=1990+dd/365.25; tr=dd<d0('2002-10-01');va=yr>=2003
i=lambda *n:[NAMES.index(k) for k in n]
def surge(X): # last week and month against the yearly pace
    P=[]
    for dr in('ab','ba'):
        for c in ('thr','ult','post','coer','force'):
            e=np.expm1(X[:,i(f'{dr}365_{c}')[0]])
            for w in (7,30): P.append(np.log1p(np.expm1(X[:,i(f'{dr}{w}_{c}')[0]]))-np.log1p(e))
    return np.array(P).T
hist=np.c_[ps]
sets={'past only':np.c_[ps],'news+past':np.c_[X,ps],'news+surge+past':np.c_[X,surge(X),ps],
 'force hist only':X[:,i('ab365_force','ba365_force')],
 'small':np.c_[X[:,i('ab30_ult','ab30_post','ab30_force','ab365_force','ba30_force','ab30_coop')],ps]}
for n,Z in sets.items():
    for mn,m in dict(lr=make_pipeline(StandardScaler(),LogisticRegression(C=.01,max_iter=3000)),hgb=models()['hgb'],
        ).items():
        m.fit(Z[tr],y[tr]);rep(y[va],m.predict_proba(Z[va])[:,1],n+' '+mn)
        if n=='small' and mn=='lr': print(m[-1].coef_.round(2))
# how does it do where it matters: pairs that had not fought in the past year
for q in (0,1): print('past',q,'n',(va&(ps==q)).sum(),'rate',y[va&(ps==q)].mean())
Z=sets['news+past'];m=models()['hgb'].fit(Z[tr],y[tr]);p=m.predict_proba(Z)[:,1]
for q in (0,1):
    k=va&(ps==q);rep(y[k],p[k],f'hgb past={q}');rep(y[k],np.full(k.sum(),y[tr&(ps==q)].mean()),' avg')
