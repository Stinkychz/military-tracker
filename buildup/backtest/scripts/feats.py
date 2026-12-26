import pandas as pd,numpy as np,glob,subprocess,os,re
from labels import FOLD
C=['thr','ult','post','coer','force','dem','coop','all']
def build():
    fs=sorted(glob.glob('/tmp/g/agg/*.gz')); ch=[fs[i::4] for i in range(4)]
    ps=[subprocess.Popen(['bash','/tmp/v2/reduce.sh']+c,stdout=open(f'/tmp/v2/r{i}.tsv','w')) for i,c in enumerate(ch)]
    [p.wait() for p in ps]
    d=pd.concat([pd.read_csv(f'/tmp/v2/r{i}.tsv',sep='\t',header=None,names=['d','a','b']+C,dtype={'a':str,'b':str},keep_default_na=False) for i in range(4)])
    d['a']=d.a.replace(FOLD);d['b']=d.b.replace(FOLD)
    d['d']=(pd.to_datetime(d.d.astype(str),format='%Y%m%d')-pd.Timestamp('1990-01-01')).dt.days
    d=d[(d.a!=d.b)|(d.a=='TOT')]
    d=d.groupby(['d','a','b'],as_index=False)[C].sum(); d.to_pickle('/tmp/v2/daily.pkl'); return d
class F:
    def __init__(s):
        d=pd.read_pickle('/tmp/v2/daily.pkl'); t=d[d.a=='TOT'];s.N=int(d.d.max())+2
        s.tot=np.zeros(s.N);s.tot[t.d]=t['all'];s.ct=np.r_[0,np.cumsum(s.tot)]
        d=d[d.a!='TOT'];s.p={}
        for (a,b),g in d.groupby(['a','b'],sort=False): s.p[a,b]=(g.d.values,np.vstack([np.zeros(8),np.cumsum(g[C].values,0)]))
        s.pairs=list(s.p)
    def cnt(s,a,b,d0,d1): # events on days d0..d1-1
        if (a,b) not in s.p: return np.zeros(8)
        d,c=s.p[a,b]; i,j=np.searchsorted(d,[d0,d1]); return c[j]-c[i]
    def vec(s,a,b,d): # everything before day d ends: uses days <= d-1
        o=[]
        for w in (7,30,365):
            tt=max(s.ct[d]-s.ct[max(0,d-w)],1)
            for x,y in ((a,b),(b,a)): o+=list(np.log1p(s.cnt(x,y,d-w,d)*1e5/tt)[[0,1,2,3,4,5,6]])
        return np.array(o)
NAMES=[f'{dr}{w}_{c}' for w in (7,30,365) for dr in ('ab','ba') for c in C[:7]]
if __name__=='__main__':
    d=build();print(len(d));t=d[d.a=='TOT'];y=1990+t.d//365.25;print(t.groupby(y)['all'].agg(['sum','size']).to_string())
