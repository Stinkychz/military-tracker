f=$1; o=agg/${f%.zip}.tsv.gz; [ -s $o ] && exit
t=$(mktemp -p /tmp/g XXXX.z); curl -sf --retry 4 -o $t https://data.gdeltproject.org/events/$f || { echo fail $f; rm -f $t; exit; }
unzip -p $t | mawk -F'\t' -v OFS='\t' '
NF>=57{ d=(NF>=58 && $57 ~ /^20[0-9]{6}$/)?$57:$2; if(NF>=57 && $57 ~ /^(19|20)[0-9][0-9][0-9][0-9][0-9][0-9]$/) d2=$57; 
 if(length($57)==8 && $57>=20130401){d=$57; q=d-$2; if(q>100 && !(substr(d,5,2)=="01"&&q<8900)){next}} else d=$2;
 t[d]++; if($8!=""&&$18!=""&&$8!=$18){k=d OFS $8 OFS $18 OFS substr($27,1,4); n[k]++; m[k]+=$32}}
END{for(d in t)print d,"TOT","TOT","0",t[d],0; for(k in n)print k,n[k],m[k]}' | gzip -1 > $o; rm -f $t
