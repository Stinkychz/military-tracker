import warnings;warnings.filterwarnings('ignore')
import pandas as pd,numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
use=['conflict_new_id','conflict_name','dyad_name','type_of_violence','date_start','date_end','best','gwnob']
g=pd.concat([pd.read_csv('/tmp/lab/ged/GEDEvent_v26_1.csv',usecols=use,low_memory=False),pd.read_csv('/tmp/lab/c_26_01_26_09.csv',usecols=use,low_memory=False)])
o=pd.read_csv('/tmp/lab/c_26_0_10.csv',usecols=use,low_memory=False);g=pd.concat([g,o[o.date_start>='2026-10-01']])
g=g[g.type_of_violence==1];g['d']=(pd.to_datetime(g.date_end.str[:10])-pd.Timestamp('1989-01-01')).dt.days
g.to_pickle('g.pkl');N=int(g.d.max())+1
D0=lambda s:(pd.Timestamp(s)-pd.Timestamp('1989-01-01')).days
def series(x):
    v=np.zeros(N+400);np.add.at(v,x.d.values,x.best.values);return np.r_[0,np.cumsum(v)]
LAG=56
def feat(c,t,inter):
    k=t-LAG;s=lambda a,b:c[b]-c[max(a,0)]
    d90,d30,d365=s(k-90,k),s(k-30,k),s(k-365,k);act=np.mean([s(k-30*(i+1),k-30*i)>0 for i in range(12)])
    return [np.log1p(d90),np.log1p(3*d30),np.log1p(d365),act,inter],d90,d365
def cls(n,d90):
    b=max(d90,25);r=n/b;return 0 if r<.1 else 1 if r<.5 else 2 if r<=2 else 3
if __name__=='__main__':
    S={i:(series(x),int(x.gwnob.notna().mean()>.5)) for i,x in g.groupby('conflict_new_id')}
    R=[]
    for t in pd.date_range('1990-06-01','2025-10-01',freq='MS'):
        t_=(t-pd.Timestamp('1989-01-01')).days
        for i,(c,it) in S.items():
            f,d90,d365=feat(c,t_,it)
            if d365>=25:R.append((i,t,cls(c[t_+91]-c[t_+1],d90),d90,*f))
    R=pd.DataFrame(R,columns=['i','t','y','d90','a','b','c','act','inter']);X=R[['a','b','c','act','inter']].values;y=R.y.values
    tr=(R.t<='2010-12-01').values;te=(R.t>='2012-01-01').values
    P0=np.bincount(y[tr],minlength=4)/tr.sum();m=make_pipeline(StandardScaler(),LogisticRegression(max_iter=2000)).fit(X[tr],y[tr]);p=m.predict_proba(X[te]);O=np.eye(4)[y[te]]
    b0=((P0-O)**2).sum(1);b1=((p-O)**2).sum(1);print('rows',tr.sum(),te.sum(),'shares',P0.round(3),'test shares',O.mean(0).round(3),'Brier shares %.3f model %.3f'%(b0.mean(),b1.mean()))
    dl=pd.Series(b0-b1).groupby(R.i[te].values).agg(['sum','size']).values;r=np.random.default_rng(0);bs=[(lambda z:z[:,0].sum()/z[:,1].sum())(dl[r.integers(0,len(dl),len(dl))]) for _ in range(3000)];print('gain CI',np.percentile(bs,[2.5,97.5]).round(3),'top pick right',(p.argmax(1)==y[te]).mean().round(3),'v',(P0.argmax()==y[te]).mean().round(3))
    for k in range(4):
        for lo,hi in((0,.1),(.1,.2),(.2,.35),(.35,.5),(.5,.7),(.7,1)):
            z=(p[:,k]>=lo)&(p[:,k]<hi)
            if z.sum()>30:print(k,lo,hi,z.sum(),'said %.2f true %.2f'%(p[z,k].mean(),O[z,k].mean()))
    M=make_pipeline(StandardScaler(),LogisticRegression(max_iter=2000)).fit(X,y);sc,l=M[0],M[1]
    import json;coef=(l.coef_/sc.scale_);ic=l.intercept_-(coef*sc.mean_).sum(1);json.dump(dict(coef=coef.round(4).tolist(),intercept=ic.round(4).tolist(),n=len(R),shares=(np.bincount(y)/len(y)).round(3).tolist()),open('war.json','w'));print(open('war.json').read())
    T=D0('2026-12-26');MP={'ukraine':'Russia .*Ukraine','iran':'Government of Iran - Government of Israel','yemen-saudi':'Yemen \(North Yemen\) - Forces of the Pres','lebanon':'Hezbollah','gaza':'Israel - (Hamas|PIJ)','sudan':'Sudan - SFA','drc':'DR Congo.*(AFC|FRN|CRP|M23)','afghanistan-pakistan':'Afghanistan - Government of Pakistan','pakistan-insurgencies':'Pakistan - (TTP|BRAS|IMP|IS|BLA)','ethiopia':'Ethiopia - ','myanmar':'Myanmar','lake-chad':'(Nigeria|Chad|Niger|Cameroon) .*(IS|JAS)$','sahel':'(Mali|Burkina Faso|Niger) - (JNIM|IS|FLA)','somalia':'Somalia - ','south-sudan':'South Sudan - ','mozambique':'Mozambique - ','syria':'Syria','haiti':'Haiti','colombia':'Colombia'}
    for k,rx in MP.items():
        x=g[g.dyad_name.str.contains(rx,regex=True)&(g.d>D0('2024-01-01'))];f,d90,d365=feat(series(x),T,int(k in('ukraine','iran','afghanistan-pakistan')))
        print(f'{k:22s} d90 {d90:6.0f} d365 {d365:7.0f}',M.predict_proba([f])[0].round(2),x.dyad_name.unique()[:6])
