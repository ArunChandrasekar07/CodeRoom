// Independent reference solutions (written separately from the Python generator in scripts/).
const R = String.raw;

export const SOLUTIONS = {
  "two-sum": {
    javascript: R`const L=require("fs").readFileSync(0,"utf8").split("\n");
const a=L[1].trim().split(/\s+/).map(Number),t=Number(L[2]);const m=new Map();
for(let i=0;i<a.length;i++){if(m.has(t-a[i])){console.log(m.get(t-a[i])+" "+i);break;}m.set(a[i],i);}`,
    typescript: R`const L:string[]=require("fs").readFileSync(0,"utf8").split("\n");
const a:number[]=L[1].trim().split(/\s+/).map(Number);const t:number=Number(L[2]);const m=new Map<number,number>();
for(let i=0;i<a.length;i++){const j=m.get(t-a[i]);if(j!==undefined){console.log(j+" "+i);break;}m.set(a[i],i);}`,
    python: R`import sys
d=sys.stdin.read().split("\n");a=list(map(int,d[1].split()));t=int(d[2]);m={}
for i,x in enumerate(a):
    if t-x in m:
        print(m[t-x],i);break
    m[x]=i`,
    java: R`import java.io.*;import java.util.*;
public class Main{public static void main(String[] x)throws IOException{BufferedReader br=new BufferedReader(new InputStreamReader(System.in));int n=Integer.parseInt(br.readLine().trim());StringTokenizer st=new StringTokenizer(br.readLine());long[] a=new long[n];for(int i=0;i<n;i++)a[i]=Long.parseLong(st.nextToken());long t=Long.parseLong(br.readLine().trim());HashMap<Long,Integer> m=new HashMap<>();for(int i=0;i<n;i++){Integer j=m.get(t-a[i]);if(j!=null){System.out.println(j+" "+i);return;}m.put(a[i],i);}}}`,
    cpp: R`#include <bits/stdc++.h>
using namespace std;int main(){int n;scanf("%d",&n);vector<long long>a(n);for(auto&x:a)scanf("%lld",&x);long long t;scanf("%lld",&t);unordered_map<long long,int>m;for(int i=0;i<n;i++){auto it=m.find(t-a[i]);if(it!=m.end()){printf("%d %d\n",it->second,i);return 0;}m[a[i]]=i;}}`,
  },
  "valid-parentheses": {
    javascript: R`const s=require("fs").readFileSync(0,"utf8").split("\n")[0].trim();
const m={")":"(","]":"[","}":"{"};const st=[];let ok=true;
for(const c of s){if(m[c]){if(st.pop()!==m[c]){ok=false;break;}}else st.push(c);}
console.log(ok&&st.length===0?"true":"false");`,
    python: R`s=input().strip();m={")":"(","]":"[","}":"{"};st=[];ok=True
for c in s:
    if c in m:
        if not st or st.pop()!=m[c]:
            ok=False;break
    else:
        st.append(c)
print("true" if ok and not st else "false")`,
    java: R`import java.io.*;import java.util.*;
public class Main{public static void main(String[] x)throws IOException{String s=new BufferedReader(new InputStreamReader(System.in)).readLine().trim();char[] st=new char[s.length()+1];int top=0;boolean ok=true;for(char c:s.toCharArray()){if(c=='('||c=='['||c=='{')st[top++]=c;else{if(top==0){ok=false;break;}char o=st[--top];if((c==')'&&o!='(')||(c==']'&&o!='[')||(c=='}'&&o!='{')){ok=false;break;}}}System.out.println(ok&&top==0?"true":"false");}}`,
    cpp: R`#include <bits/stdc++.h>
using namespace std;int main(){string s;cin>>s;string st;bool ok=true;for(char c:s){if(c=='('||c=='['||c=='{')st+=c;else{if(st.empty()){ok=false;break;}char o=st.back();st.pop_back();if((c==')'&&o!='(')||(c==']'&&o!='[')||(c=='}'&&o!='{')){ok=false;break;}}}puts(ok&&st.empty()?"true":"false");}`,
  },
  "merge-intervals": {
    javascript: R`const L=require("fs").readFileSync(0,"utf8").split("\n");const n=Number(L[0]);
const a=[];for(let i=1;i<=n;i++)a.push(L[i].trim().split(/\s+/).map(Number));
a.sort((x,y)=>x[0]-y[0]||x[1]-y[1]);const out=[a[0].slice()];
for(let i=1;i<a.length;i++){const l=out[out.length-1];if(a[i][0]<=l[1])l[1]=Math.max(l[1],a[i][1]);else out.push(a[i].slice());}
console.log(out.map(x=>x[0]+" "+x[1]).join("\n"));`,
    python: R`import sys
d=sys.stdin.read().split("\n");n=int(d[0]);a=sorted(tuple(map(int,d[i].split())) for i in range(1,n+1));out=[list(a[0])]
for s,e in a[1:]:
    if s<=out[-1][1]:
        out[-1][1]=max(out[-1][1],e)
    else:
        out.append([s,e])
print("\n".join(f"{s} {e}" for s,e in out))`,
    java: R`import java.io.*;import java.util.*;
public class Main{public static void main(String[] x)throws IOException{BufferedReader br=new BufferedReader(new InputStreamReader(System.in));int n=Integer.parseInt(br.readLine().trim());long[][] a=new long[n][2];for(int i=0;i<n;i++){StringTokenizer st=new StringTokenizer(br.readLine());a[i][0]=Long.parseLong(st.nextToken());a[i][1]=Long.parseLong(st.nextToken());}Arrays.sort(a,(p,q)->p[0]!=q[0]?Long.compare(p[0],q[0]):Long.compare(p[1],q[1]));StringBuilder sb=new StringBuilder();long cs=a[0][0],ce=a[0][1];for(int i=1;i<n;i++){if(a[i][0]<=ce)ce=Math.max(ce,a[i][1]);else{sb.append(cs).append(' ').append(ce).append('\n');cs=a[i][0];ce=a[i][1];}}sb.append(cs).append(' ').append(ce).append('\n');System.out.print(sb);}}`,
    cpp: R`#include <bits/stdc++.h>
using namespace std;int main(){int n;scanf("%d",&n);vector<pair<long long,long long>>a(n);for(auto&p:a)scanf("%lld %lld",&p.first,&p.second);sort(a.begin(),a.end());long long cs=a[0].first,ce=a[0].second;for(int i=1;i<n;i++){if(a[i].first<=ce)ce=max(ce,a[i].second);else{printf("%lld %lld\n",cs,ce);cs=a[i].first;ce=a[i].second;}}printf("%lld %lld\n",cs,ce);}`,
  },
  "longest-substring": {
    javascript: R`const s=require("fs").readFileSync(0,"utf8").split("\n")[0].trim();
const last=new Map();let st=0,best=0;
for(let i=0;i<s.length;i++){const c=s[i];if(last.has(c)&&last.get(c)>=st)st=last.get(c)+1;last.set(c,i);best=Math.max(best,i-st+1);}
console.log(best);`,
    python: R`s=input().strip();last={};st=0;best=0
for i,c in enumerate(s):
    if c in last and last[c]>=st:
        st=last[c]+1
    last[c]=i
    best=max(best,i-st+1)
print(best)`,
    java: R`import java.io.*;import java.util.*;
public class Main{public static void main(String[] x)throws IOException{String s=new BufferedReader(new InputStreamReader(System.in)).readLine().trim();int[] last=new int[128];Arrays.fill(last,-1);int st=0,best=0;for(int i=0;i<s.length();i++){char c=s.charAt(i);if(last[c]>=st)st=last[c]+1;last[c]=i;best=Math.max(best,i-st+1);}System.out.println(best);}}`,
    cpp: R`#include <bits/stdc++.h>
using namespace std;int main(){string s;cin>>s;int last[256];fill(last,last+256,-1);int st=0,best=0;for(int i=0;i<(int)s.size();i++){unsigned char c=s[i];if(last[c]>=st)st=last[c]+1;last[c]=i;best=max(best,i-st+1);}printf("%d\n",best);}`,
  },
  "number-of-islands": {
    javascript: R`const L=require("fs").readFileSync(0,"utf8").split("\n");const [R,C]=L[0].trim().split(/\s+/).map(Number);
const g=L.slice(1,1+R).map(r=>r.trim().split(""));let cnt=0;
for(let i=0;i<R;i++)for(let j=0;j<C;j++){if(g[i][j]==="1"){cnt++;const st=[[i,j]];g[i][j]="0";
while(st.length){const [x,y]=st.pop();for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const nx=x+dx,ny=y+dy;if(nx>=0&&ny>=0&&nx<R&&ny<C&&g[nx][ny]==="1"){g[nx][ny]="0";st.push([nx,ny]);}}}}}
console.log(cnt);`,
    python: R`import sys
d=sys.stdin.read().split("\n");R,C=map(int,d[0].split());g=[list(d[i].strip()) for i in range(1,R+1)];cnt=0
for i in range(R):
    for j in range(C):
        if g[i][j]=="1":
            cnt+=1;g[i][j]="0";st=[(i,j)]
            while st:
                x,y=st.pop()
                for dx,dy in((1,0),(-1,0),(0,1),(0,-1)):
                    nx,ny=x+dx,y+dy
                    if 0<=nx<R and 0<=ny<C and g[nx][ny]=="1":
                        g[nx][ny]="0";st.append((nx,ny))
print(cnt)`,
    java: R`import java.io.*;import java.util.*;
public class Main{public static void main(String[] x)throws IOException{BufferedReader br=new BufferedReader(new InputStreamReader(System.in));StringTokenizer t=new StringTokenizer(br.readLine());int R=Integer.parseInt(t.nextToken());char[][] g=new char[R][];for(int i=0;i<R;i++)g[i]=br.readLine().trim().toCharArray();int C=g[0].length,cnt=0;int[] stack=new int[R*C+1];int[] dx={1,-1,0,0},dy={0,0,1,-1};for(int i=0;i<R;i++)for(int j=0;j<C;j++){if(g[i][j]=='1'){cnt++;g[i][j]='0';int sp=0;stack[sp++]=i*C+j;while(sp>0){int v=stack[--sp];int px=v/C,py=v%C;for(int d=0;d<4;d++){int nx=px+dx[d],ny=py+dy[d];if(nx>=0&&ny>=0&&nx<R&&ny<C&&g[nx][ny]=='1'){g[nx][ny]='0';stack[sp++]=nx*C+ny;}}}}}System.out.println(cnt);}}`,
    cpp: R`#include <bits/stdc++.h>
using namespace std;int main(){int R,C;cin>>R>>C;vector<string>g(R);for(auto&r:g)cin>>r;int cnt=0;int dx[]={1,-1,0,0},dy[]={0,0,1,-1};for(int i=0;i<R;i++)for(int j=0;j<C;j++)if(g[i][j]=='1'){cnt++;g[i][j]='0';vector<int>st{i*C+j};while(!st.empty()){int v=st.back();st.pop_back();int x=v/C,y=v%C;for(int d=0;d<4;d++){int nx=x+dx[d],ny=y+dy[d];if(nx>=0&&ny>=0&&nx<R&&ny<C&&g[nx][ny]=='1'){g[nx][ny]='0';st.push_back(nx*C+ny);}}}}printf("%d\n",cnt);}`,
  },
};
