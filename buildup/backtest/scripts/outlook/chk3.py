import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open('chk2.py').read())
def cap(p): 
    p=p.copy();z=p[:,3]>.3;p[z,:3]*=(.7/(1-p[z,3]))[:,None];p[z,3]=.3;return p
c,f=ms['+bends']
for n,A,B in(('DEV',a,b),('TEST',tr,te)):
    p=f().fit(R[c][A],y[A]).predict_proba(R[c][B]);q=cap(p);o=np.eye(4)[y[B]];s=np.bincount(y[A],minlength=4)/A.sum();print(n,'plain %.4f capped %.4f shares %.4f top %.3f'%(sc(p,B),sc(q,B),((s-o)**2).sum(1).mean(),(q.argmax(1)==y[B]).mean()))
    if n=='TEST':
        d=((s-o)**2).sum(1)-((q-o)**2).sum(1);dl=pd.Series(d).groupby(R.i[B].values).agg(['sum','size']).values;r=np.random.default_rng(0);print('CI',np.percentile([(lambda z:z[:,0].sum()/z[:,1].sum())(dl[r.integers(0,len(dl),len(dl))]) for _ in range(3000)],[2.5,97.5]).round(3))
        t=q.max(1)
        for lo,hi in((0,.4),(.4,.5),(.5,.6),(.6,.7),(.7,1.01)):
            z=(t>=lo)&(t<hi);print('top pick',lo,int(z.sum()),t[z].mean().round(2),(q[z].argmax(1)==y[B][z]).mean().round(2))
