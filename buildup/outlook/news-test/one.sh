f=$1; o=/tmp/n/geo/${f%.zip}.tsv; [ -s $o ] && exit
t=$(mktemp -p /tmp/n XXXX.z); curl -sf --retry 4 -o $t https://data.gdeltproject.org/events/$f || { echo fail $f; rm -f $t; exit; }
day=$(echo $f | grep -oE '^[0-9]{8}' || echo 0); lo=0; [ $day != 0 ] && lo=$(date -d "$day -30 days" +%Y%m%d)
unzip -p $t | mawk -F'\t' -v OFS='\t' -v day=$day -v lo=$lo 'NF>=57{ if(day>0){ if($2<lo)next; d=day } else d=$2; T[d]++; if($52!=""){ if($29>=18&&$29<=20){k=d OFS $52; n[k]++; m[k]+=$34; if($50>=3)c[k]++} } }
END{for(d in T)print d,"TOT",T[d],0,0; for(k in n)print k,n[k],m[k],c[k]+0}' > $o; rm -f $t
