# all agg -> day a b threat ultim post coer force dem coop all
zcat "$@" | mawk -F'\t' -v OFS='\t' '$2=="TOT"{t[$1]+=$5;next}{r=substr($4,1,2);x=substr($4,1,3);k=$1 OFS $2 OFS $3;n=$5;A[k]+=n
if(r=="13")T[k]+=n; if(x=="138"||x=="139")U[k]+=n; if(r=="15")P[k]+=n; if(r=="17")C[k]+=n; if(r=="18"||r=="19"||r=="20")F[k]+=n; if(r=="10")D[k]+=n; if(r=="03"||r=="04"||r=="05")O[k]+=n}
END{for(d in t)print d,"TOT","TOT",0,0,0,0,0,0,0,t[d]; for(k in A)print k,T[k]+0,U[k]+0,P[k]+0,C[k]+0,F[k]+0,D[k]+0,O[k]+0,A[k]}'
