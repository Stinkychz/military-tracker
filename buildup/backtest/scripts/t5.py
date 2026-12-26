from t3 import *
import t2
z=np.load('t3.npz');X,y,tr,te=z['X'],z['y'],z['tr'],z['te'];S=pd.read_pickle('t3.pkl')
V=np.array([f.vec(a,b,d) for a,b,d in S[['a','b','d']].itertuples(index=False)]);i=lambda *n:[NAMES.index(k) for k in n]
def go(n,Z):
    m=make_pipeline(StandardScaler(),LogisticRegression()).fit(Z[tr],y[tr]);p=m.predict_proba(Z[te])[:,1];rep(y[te],p,n);print('   ',m[-1].coef_.round(2))
A=X[:,[0,4]]
go('track+alerts',A);go('+academic threats',X[:,[0,2,4]]);go('+gdelt ult',np.c_[A,V[:,i('ab30_ult')]]);go('+gdelt thr',np.c_[A,V[:,i('ab30_thr')]]);go('+gdelt thr+ult+surge',np.c_[A,V[:,i('ab30_ult','ab30_thr')],V[:,i('ab30_thr')]-V[:,i('ab365_thr')]])
ty=X[:,2]>0;print('AUC of gdelt share for spotting an academic-coded threat (test yrs)',roc_auc_score(ty[te],V[te][:,i('ab30_ult')[0]]))
# blend calibration on T2
D=t2.load();sg={(c['id'],pd.Timestamp(a['date'])):a['signals'] for fn in ['us-1990-2003','us-2004-2022','us-2023-2026','non-us'] for c in json.load(open(t2.B+fn+'.json')) for a in c['assess']}
XX=np.array([[math.log(l),math.log1p(sg[i_,t]['deadline']),math.log1p(sg[i_,t]['air']+sg[i_,t]['naval']+sg[i_,t]['ground'])] for i_,t,l in D[['id','t','last']].itertuples(index=False)])
m=LogisticRegression().fit(X[:,[0,2,4]],y);print('final',m.coef_.tolist(),m.intercept_.tolist());m4=LogisticRegression().fit(X[tr][:,[0,2,4]],y[tr])
q=m.predict_proba(XX)[:,1];r=(q+D.old.values)/2;b0=t2.loco(D,[])
print('blend since 2015 (nothing in training)',[round(t2.br(D[k],v[k]),3) for k in [(D.t>='2015').values] for v in (r,q,D.old.values,b0)],D[D.t>='2015'].id.nunique())
r4=(m4.predict_proba(XX)[:,1]+D.old.values)/2;k=(D.t>='2005').values;print('trained to 2004, cases from 2005: blend,new,old,avg',[round(t2.br(D[k],v[k]),3) for v in (r4,m4.predict_proba(XX)[:,1],D.old.values,b0)],D[k].id.nunique())
for lo,hi in((0,.1),(.1,.2),(.2,.3),(.3,.4),(.4,.5),(.5,.6),(.6,.7),(.7,1.01)):
    k=((r>=lo)&(r<hi))
    if k.any():print(lo,hi,'n',k.sum(),'cases',D.id[k].nunique(),'said %.2f true %.2f'%(r[k].mean(),D.y[k].mean()))
Y1=D.y==1;print('blend@.5 hit',((r>=.5)&Y1).sum(),'false',((r>=.5)&~Y1).sum(),'missed',((r<.5)&Y1).sum(),'| @.4',((r>=.4)&Y1).sum(),((r>=.4)&~Y1).sum(),((r<.4)&Y1).sum())
D['new']=q;D['blend']=r;D.to_csv('predictions-v2.csv',index=False)
def cuba(t,a,w,l=9999):
    n=1/(1+math.exp(-(m.intercept_[0]+m.coef_[0]@[math.log(l),math.log1p(t),math.log1p(a)])));o=1/(1+math.exp(1.4-w));return round(n,3),round(o,3),round((n+o)/2,3)
for t,a,w in((0,0,0),(0,1,.7),(1,1,.7),(1,1,1.5),(2,1,1.5),(0,1,0)):print('Cuba threats',t,'moves',a,cuba(t,a,w))
