exec(open('/tmp/n/fit.py').read())
import os
from sklearn.ensemble import HistGradientBoostingClassifier as H
u=['conflict_new_id','type_of_violence','date_end','best','country']
def allv():
    P=[pd.read_csv('/tmp/lab/ged/GEDEvent_v26_1.csv',usecols=u,low_memory=False)]
    for f,a,b in(('c_26_01_26_09.csv','2026-01-01','2026-09-31'),('c_26_0_10.csv','2026-10-01','2026-10-32'),('c11.csv','2026-11-01','2026-11-31')):
        x=pd.read_csv('/tmp/lab/'+f,usecols=u,low_memory=False);d=x.date_end.str[:10];P.append(x[(d>=a)&(d<=b)])
    g=pd.concat(P);g['d']=(pd.to_datetime(g.date_end.str[:10])-pd.Timestamp('1989-01-01')).dt.days;return g
def build(g,A,fixed=None):
    cs=lambda x:np.r_[0,np.cumsum(np.bincount(x.d,weights=x.best,minlength=NN))]
    CT={c:cs(x) for c,x in A.groupby('country')};R=[]
    for i,x in g.groupby('conflict_new_id'):
        c=cs(x);it=int(x.gwnob.notna().mean()>.5);first=x.d.min();xd=x.d.values;xc=x.country.values
        for mi,t in enumerate(pd.date_range('1991-01-01','2026-09-01',freq='MS')):
            t_=D0(t);k=t_-fixed if fixed is not None else D0((t-pd.DateOffset(months=1+mi%2))-pd.Timedelta(days=1))+1
            s=lambda a,b:c[max(b,0)]-c[max(a,0)]
            d365=s(k-365,k)
            if d365<25:continue
            d90,d30=s(k-90,k),s(k-30,k);mo=np.array([s(k-30*(j+1),k-30*j) for j in range(12)])
            pk=max(s(k-90*(j+1),k-90*j) for j in range(20));w=(xd>=k-365)&(xd<k);v=pd.Series(xc[w]).value_counts();z=CT[v.index[0]]
            R.append((i,t,cls(c[t_+91]-c[t_+1],d90),d90,np.log1p(d90),np.log1p(3*d30),np.log1p(d365),(mo>0).mean(),it,
              np.log1p(s(k-730,k)),np.log1p(s(k-1826,k)),np.log1p(pk)-np.log1p(d90),np.log1p(mo).std(),np.log1p(d90)-np.log1p(s(k-180,k-90)),np.log1p((k-first)/365),np.log1p(max(z[k]-z[max(k-90,0)]-d90,0)),np.log1p(max(z[k]-z[max(k-365,0)]-d365,0))))
    R=pd.DataFrame(R,columns='i t y d90 a b c act inter d2 d5 pk sd ch age oc ocy'.split())
    R['big']=np.maximum(R.a-np.log1p(1000),0);R['drop']=np.maximum(R.c-R.a-1.5,0);R['small']=np.maximum(np.log1p(25)-R.a,0);return R
X=['d2','d5','pk','sd','ch','age','oc','ocy']
hg=lambda lr=.03,n=150,l=15,m=60:H(learning_rate=lr,max_iter=n,max_leaf_nodes=l,min_samples_leaf=m,l2_regularization=5,random_state=0)
def roll(src,te,cols,mkf,ys):
    P=np.zeros((len(te),4))
    for Y in ys:
        q=(te.t.dt.year==Y).values;tr=src[src.t<=pd.Timestamp(Y,1,1)-pd.Timedelta(days=95)];P[q]=mkf().fit(tr[cols],tr.y).predict_proba(te.loc[q,cols])
    return cap(P)
if __name__=='__main__':
    g=ucdp();A=allv();R=build(g,A);F=build(g,A,1);R.to_pickle('/tmp/n/HR.pkl');F.to_pickle('/tmp/n/HF.pkl')
    ys=range(2003,2011);te=R[R.t.dt.year.isin(ys)];y=te.y.values;p0=roll(F,te,BASE,mk,ys);print('H0',br(p0,y).mean())
    RF=pd.concat([R,F]).sort_values('t')
    for nm,src in(('fresh',F),('late',R),('both',RF)):
        L=roll(src,te,BASE+X,lambda:mk(.1),ys);print(nm,'log+hist',round(br(L,y).mean(),4))
        for ls,ml,n in((7,100,100),(15,60,150)):
            G=roll(src,te,BASE+X,lambda:hg(n=n,l=ls,m=ml),ys);print(nm,'trees',ls,round(br(G,y).mean(),4),'avg H0',round(br((G+p0)/2,y).mean(),4),'avg log',round(br((G+L)/2,y).mean(),4),'all3',round(br((G+L+p0)/3,y).mean(),4))
